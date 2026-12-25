import { NextResponse } from "next/server";
import { ID } from "node-appwrite";

import {
  appwriteCaseEventsCollectionId,
  appwriteDatabaseId,
  appwriteIssuesCollectionId,
  appwriteModerationLogsCollectionId,
  getDocument,
} from "@/lib/appwrite";
import { commitTransaction, describeAppwriteError } from "@/lib/appwrite-transaction";
import { stageChangeSchema } from "@/lib/case-filing";
import { checkStageMove, readCaseStage } from "@/lib/case-stage";
import { readJsonWithLimit, RequestBodyTooLargeError } from "@/lib/limited-json";
import { createNotification } from "@/lib/notifications";
import { isPublicIssueStatus } from "@/lib/public-issue-status";
import { requireStaff, staffDeniedMessage } from "@/lib/staff-access";

export const runtime = "nodejs";

/** The moderation log action recorded for each stage move. */
const logAction = { ready_to_file: "approve", needs_info: "flag", withdrawn_duplicate: "hide" } as const;

const citizenMessage = {
  ready_to_file: "Your case is ready to file. Open it to choose an office and prepare your complaint.",
  needs_info: "A moderator needs more information on your case. Open it to see what to add.",
  withdrawn_duplicate: "Your case was closed as a duplicate or withdrawn. Open it for details.",
} as const;

/**
 * POST /api/admin/cases/stage
 *
 * A moderator moves a case through the filing loop. The stage change, its timeline entry and its
 * moderation log are saved together or not at all. Resolution is never set from here.
 */
export async function POST(request: Request) {
  const access = await requireStaff();
  if (!access.ok) return NextResponse.json({ error: staffDeniedMessage(access.status) }, { status: access.status });

  let body: unknown;
  try {
    body = await readJsonWithLimit(request, 8 * 1024);
  } catch (error) {
    const tooLarge = error instanceof RequestBodyTooLargeError;
    return NextResponse.json({ error: tooLarge ? "The details are too large." : "Invalid JSON body" }, { status: tooLarge ? 413 : 400 });
  }

  const parsed = stageChangeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check the details and try again.", issues: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })) },
      { status: 400 },
    );
  }
  const { issueId, to, publicNote, privateNote } = parsed.data;

  let issue: Record<string, unknown>;
  try {
    issue = (await getDocument(appwriteDatabaseId, appwriteIssuesCollectionId, issueId)) as Record<string, unknown>;
  } catch (error) {
    const notFound = (error as { status?: number })?.status === 404;
    if (!notFound) console.error("Stage change read failed:", describeAppwriteError(error));
    return NextResponse.json(
      { error: notFound ? "Issue not found" : "Could not confirm the case. Refresh before trying again." },
      { status: notFound ? 404 : 503 },
    );
  }

  const from = readCaseStage(issue.stage);
  const move = checkStageMove(from, to, "moderator");
  if (!move.ok) {
    return NextResponse.json({ error: `${move.reason} Refresh the case and check its stage.` }, { status: 409 });
  }
  if (to === "ready_to_file" && !isPublicIssueStatus(issue.status)) {
    return NextResponse.json({ error: "Approve this issue before making it ready to file." }, { status: 409 });
  }

  const createdAt = new Date().toISOString();
  const logId = `log${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`.slice(0, 32);
  try {
    await commitTransaction([
      {
        action: "update",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteIssuesCollectionId,
        documentId: issueId,
        data: { stage: to },
      },
      {
        action: "create",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteCaseEventsCollectionId,
        documentId: ID.unique(),
        data: {
          case_id: issueId,
          event_type: "stage_change",
          actor_id: access.userId,
          actor_role: access.role,
          from_stage: from,
          to_stage: to,
          // Only a note a person wrote is stored. The screen shows the stage name in the reader's language.
          ...(publicNote ? { public_note: publicNote } : {}),
          ...(privateNote ? { private_note: privateNote } : {}),
          created_at: createdAt,
        },
      },
      {
        action: "create",
        databaseId: appwriteDatabaseId,
        collectionId: appwriteModerationLogsCollectionId,
        documentId: logId,
        data: {
          action: logAction[to],
          admin_id: access.userId,
          content_id: issueId,
          content_type: "case",
          reason: `Case stage: ${from ?? "published"} to ${to}.${privateNote ? ` ${privateNote}` : ""}`,
        },
      },
    ]);
  } catch (error) {
    console.error("Stage change failed:", describeAppwriteError(error));
    return NextResponse.json({ error: "Could not confirm the change. Refresh the case and check its stage before trying again." }, { status: 503 });
  }

  // The change is complete even if the citizen's alert cannot be saved.
  let notificationSaved: boolean | null = null;
  const creatorId = typeof issue.created_by === "string" ? issue.created_by : "";
  if (creatorId) {
    try {
      notificationSaved = await createNotification({
        userId: creatorId,
        type: "moderation",
        title: "Your case was updated",
        message: citizenMessage[to],
        link: typeof issue.slug === "string" ? `/issues/${encodeURIComponent(issue.slug)}` : undefined,
      });
    } catch {
      notificationSaved = false;
      console.error("Stage change alert failed");
    }
  }

  return NextResponse.json({ ok: true, issueId, stage: to, notificationSaved });
}
