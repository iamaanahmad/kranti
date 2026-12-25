import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

import {
  appwriteCaseEventsCollectionId,
  appwriteCaseFilingsCollectionId,
  appwriteDatabaseId,
  appwriteIssuesCollectionId,
  listDocuments,
  Query,
} from "@/lib/appwrite";
import { describeAppwriteError } from "@/lib/appwrite-transaction";
import { computeReminders } from "@/lib/case-reminders";
import { availableModeratorMoves, checkStageMove, readCaseStage, stageLabels } from "@/lib/case-stage";
import { shapeEvent, shapeFiling, sortEvents, type Audience } from "@/lib/case-view";
import { isPublicIssueStatus } from "@/lib/public-issue-status";
import { getUserRole } from "@/lib/role-lookup";

export const runtime = "nodejs";

const slugPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,219}$/;
const noStore = { "Cache-Control": "private, no-store, max-age=0" };

/**
 * GET /api/issues/:slug/case
 *
 * The filing record and timeline for one case. Everyone who can see the issue gets the public
 * view: the stage, public notes and a masked reference number. The citizen who reported it also
 * gets the full reference number and follow-up reminders. Moderators also see private notes and
 * which stage moves they can make.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!slugPattern.test(slug)) {
    return NextResponse.json({ error: "Issue not found" }, { status: 404, headers: noStore });
  }

  // A failed sign-in lookup lowers the view to the public one. It never raises it.
  let userId: string | null = null;
  try {
    ({ userId } = await auth());
  } catch {
    userId = null;
  }

  try {
    const issueQuery = await listDocuments(appwriteDatabaseId, appwriteIssuesCollectionId, [Query.equal("slug", [slug]), Query.limit(1)]);
    const issue = (issueQuery as { documents?: Array<Record<string, unknown>> }).documents?.[0];
    if (!issue) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404, headers: noStore });
    }

    const isPublic = isPublicIssueStatus(issue.status);
    const isOwner = Boolean(userId) && userId === String(issue.created_by ?? issue.createdBy ?? "");
    let isStaff = false;
    if (userId) {
      try {
        const role = await getUserRole(userId, null);
        isStaff = role === "admin" || role === "moderator";
      } catch {
        isStaff = false;
      }
    }

    if (!isPublic && !isOwner && !isStaff) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404, headers: noStore });
    }

    const audience: Audience = isStaff ? "staff" : isOwner ? "owner" : "public";
    const issueId = String(issue.$id ?? "");

    const [eventsResponse, filingsResponse] = await Promise.all([
      listDocuments(appwriteDatabaseId, appwriteCaseEventsCollectionId, [
        Query.equal("case_id", [issueId]),
        Query.orderAsc("created_at"),
        Query.limit(100),
      ]),
      listDocuments(appwriteDatabaseId, appwriteCaseFilingsCollectionId, [
        Query.equal("case_id", [issueId]),
        Query.orderDesc("$createdAt"),
        Query.limit(10),
      ]),
    ]);

    const events = sortEvents(
      ((eventsResponse as { documents?: Array<Record<string, unknown>> }).documents ?? []).map((document) => shapeEvent(document, audience)),
    );
    const filings = ((filingsResponse as { documents?: Array<Record<string, unknown>> }).documents ?? []).map((document) => shapeFiling(document, audience));
    const latestFiling = filings[0] ?? null;

    const stage = readCaseStage(issue.stage);
    const canSeeReminders = (isOwner || isStaff) && latestFiling && (stage === "awaiting_reply" || stage === "filed");

    return NextResponse.json(
      {
        ok: true,
        issueId,
        stage,
        stageLabel: stage ? stageLabels[stage] : "",
        viewer: { owner: isOwner, staff: isStaff },
        canFile: isOwner && isPublic && checkStageMove(stage, "filed", "citizen").ok,
        moves: isStaff ? availableModeratorMoves(stage, isPublic) : [],
        filing: latestFiling,
        events,
        reminders: canSeeReminders ? computeReminders(latestFiling.filedAt) : [],
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("Case view failed:", describeAppwriteError(error));
    return NextResponse.json({ error: "We could not load this case right now. Please try again." }, { status: 503, headers: noStore });
  }
}
