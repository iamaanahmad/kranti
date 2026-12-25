import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { ID } from "node-appwrite";

import {
  AppwriteRequestError,
  appwriteAuthoritiesCollectionId,
  appwriteCaseEventsCollectionId,
  appwriteCaseFilingsCollectionId,
  appwriteDatabaseId,
  appwriteIssuesCollectionId,
  getDocument,
  listDocuments,
  Query,
} from "@/lib/appwrite";
import { commitTransaction, describeAppwriteError } from "@/lib/appwrite-transaction";
import { filingInputSchema, UNCONFIRMED_AUTHORITY } from "@/lib/case-filing";
import { checkStageMove, readCaseStage } from "@/lib/case-stage";
import { indiaMidnightIso } from "@/lib/india-date";
import { readJsonWithLimit, RequestBodyTooLargeError } from "@/lib/limited-json";
import { isPublicIssueStatus } from "@/lib/public-issue-status";

export const runtime = "nodejs";

const slugPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,219}$/;

/**
 * POST /api/issues/:slug/filing
 *
 * The citizen who reported a case saves where they filed it and the reference number from the
 * receipt. Kranti never files for them. The filing, its timeline entries and the stage change
 * are saved together or not at all.
 */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  let userId: string | null;
  try {
    ({ userId } = await auth());
  } catch {
    return NextResponse.json({ error: "Unable to load your account. Please try again." }, { status: 503 });
  }
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slug } = await params;
  if (!slugPattern.test(slug)) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

  let body: unknown;
  try {
    body = await readJsonWithLimit(request, 8 * 1024);
  } catch (error) {
    const tooLarge = error instanceof RequestBodyTooLargeError;
    return NextResponse.json({ error: tooLarge ? "The details are too large." : "Invalid JSON body" }, { status: tooLarge ? 413 : 400 });
  }

  const parsed = filingInputSchema().safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check the details and try again.", issues: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })) },
      { status: 400 },
    );
  }
  const input = parsed.data;

  let issue: Record<string, unknown> | undefined;
  try {
    const found = await listDocuments(appwriteDatabaseId, appwriteIssuesCollectionId, [Query.equal("slug", [slug]), Query.limit(1)]);
    issue = (found as { documents?: Array<Record<string, unknown>> }).documents?.[0];
  } catch (error) {
    console.error("Filing issue lookup failed:", describeAppwriteError(error));
    return NextResponse.json({ error: "Could not load this case. Please try again." }, { status: 503 });
  }
  if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

  const isPublic = isPublicIssueStatus(issue.status);
  if (String(issue.created_by ?? issue.createdBy ?? "") !== userId) {
    // A case that is not public yet must not be confirmed to exist.
    return isPublic
      ? NextResponse.json({ error: "Only the person who reported this case can save its filing." }, { status: 403 })
      : NextResponse.json({ error: "Issue not found" }, { status: 404 });
  }

  const currentStage = readCaseStage(issue.stage);
  if (!isPublic || !checkStageMove(currentStage, "filed", "citizen").ok) {
    return NextResponse.json(
      { error: "This case is not ready to file yet. A Kranti moderator needs to mark it ready to file first." },
      { status: 409 },
    );
  }

  let authorityId = UNCONFIRMED_AUTHORITY;
  if (input.authorityId) {
    try {
      const authority = (await getDocument(appwriteDatabaseId, appwriteAuthoritiesCollectionId, input.authorityId)) as Record<string, unknown>;
      const sameDistrict = authority.state === issue.state && authority.district === issue.district;
      if (authority.active !== true || !sameDistrict) {
        return NextResponse.json({ error: "That office is not available for this case. Choose another or continue without one." }, { status: 400 });
      }
      authorityId = input.authorityId;
    } catch (error) {
      if (error instanceof AppwriteRequestError && error.status === 404) {
        return NextResponse.json({ error: "That office is not available for this case. Choose another or continue without one." }, { status: 400 });
      }
      console.error("Filing authority lookup failed:", describeAppwriteError(error));
      return NextResponse.json({ error: "Could not check that office. Please try again." }, { status: 503 });
    }
  }

  const issueId = String(issue.$id ?? "");
  const now = Date.now();
  const filedEvent = new Date(now).toISOString();
  const waitingEvent = new Date(now + 1).toISOString();

  try {
    await commitTransaction([
      {
        action: "create",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteCaseFilingsCollectionId,
        documentId: ID.unique(),
        data: {
          case_id: issueId,
          case_type: "issue",
          authority_id: authorityId,
          portal_name: input.portalName,
          reference_number: input.referenceNumber,
          filed_at: indiaMidnightIso(input.filedAt),
          channel: input.channel,
          created_by: userId,
          created_at: filedEvent,
        },
      },
      {
        action: "update",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteIssuesCollectionId,
        documentId: issueId,
        data: { stage: "awaiting_reply" },
      },
      {
        action: "create",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteCaseEventsCollectionId,
        documentId: ID.unique(),
        data: {
          case_id: issueId,
          event_type: "filed",
          actor_id: userId,
          actor_role: "citizen",
          from_stage: currentStage,
          to_stage: "filed",
          created_at: filedEvent,
        },
      },
      {
        action: "create",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteCaseEventsCollectionId,
        documentId: ID.unique(),
        data: {
          case_id: issueId,
          event_type: "stage_change",
          actor_id: "system",
          actor_role: "system",
          from_stage: "filed",
          to_stage: "awaiting_reply",
          created_at: waitingEvent,
        },
      },
    ]);
  } catch (error) {
    if (error instanceof AppwriteRequestError && error.status === 409) {
      return NextResponse.json({ error: "This reference number is already saved for this case." }, { status: 409 });
    }
    console.error("Filing save failed:", describeAppwriteError(error));
    return NextResponse.json(
      { error: "We couldn't confirm your filing was saved. Open the case and check before trying again." },
      { status: 503 },
    );
  }

  return NextResponse.json({ ok: true, stage: "awaiting_reply" }, { status: 201 });
}
