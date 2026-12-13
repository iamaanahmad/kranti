import { auth, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";

import {
  appwriteDatabaseId, appwriteModerationLogsCollectionId,
  appwriteReportsCollectionId, getDocument, listDocuments, Query,
} from "@/lib/appwrite";
import { commitTransaction, describeAppwriteError } from "@/lib/appwrite-transaction";
import { getUserRole } from "@/lib/role-lookup";
import { verifiedPrimaryEmailForAccount } from "@/lib/account-sync";
import { readJsonWithLimit, RequestBodyTooLargeError } from "@/lib/limited-json";

export const runtime = "nodejs";

async function reviewerId(): Promise<{ userId: string | null; status: number }> {
  let userId: string | null;
  try { ({ userId } = await auth()); } catch { return { userId: null, status: 503 }; }
  if (!userId) return { userId: null, status: 401 };
  try {
    const role = await getUserRole(userId, null, undefined, async () => {
      const user = await currentUser();
      if (!user) throw new Error("Clerk user unavailable");
      return verifiedPrimaryEmailForAccount(user, userId);
    });
    return role === "admin" || role === "moderator"
      ? { userId, status: 200 } : { userId: null, status: 403 };
  } catch { return { userId: null, status: 503 }; }
}

function denied(status: number) {
  return NextResponse.json({ error: status === 401 ? "Unauthorized" : status === 403 ? "Forbidden" : "Unable to check reviewer access. Please try again." }, { status });
}

export async function GET(request: Request) {
  const reviewer = await reviewerId();
  if (!reviewer.userId) return denied(reviewer.status);
  const rawOffset = new URL(request.url).searchParams.get("offset") ?? "0";
  if (!/^(0|[1-9]\d*)$/.test(rawOffset) || Number(rawOffset) > 10000) {
    return NextResponse.json({ error: "Invalid offset" }, { status: 400 });
  }
  try {
    const response = await listDocuments(appwriteDatabaseId, appwriteReportsCollectionId, [
      Query.equal("status", ["pending_review"]), Query.orderDesc("created_at"),
      Query.limit(26), Query.offset(Number(rawOffset)),
    ]);
    const documents = (response as { documents?: Array<Record<string, unknown>> }).documents ?? [];
    const result = NextResponse.json({
      reports: documents.slice(0, 25).map((report) => ({
        $id: report.$id, title: report.title, description: report.description,
        incidentType: report.incident_type, incidentDate: report.incident_date,
        state: report.state, district: report.district, landmark: report.landmark,
        createdAt: report.created_at,
      })),
      hasMore: documents.length > 25,
    });
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  } catch (error) {
    console.error("Incident review queue failed:", describeAppwriteError(error));
    return NextResponse.json({ error: "Incident reviews could not load. Please try again." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const reviewer = await reviewerId();
  if (!reviewer.userId) return denied(reviewer.status);
  let body: { reportId?: unknown; action?: unknown; reason?: unknown };
  try {
    body = await readJsonWithLimit(request, 16 * 1024) as typeof body;
  } catch (error) {
    return NextResponse.json({ error: error instanceof RequestBodyTooLargeError ? "Review details are too large." : "Invalid JSON body" }, { status: error instanceof RequestBodyTooLargeError ? 413 : 400 });
  }
  const { reportId, action, reason } = body ?? {};
  if (typeof reportId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(reportId)
    || (action !== "approve" && action !== "reject") || (reason !== undefined && typeof reason !== "string")
    || (typeof reason === "string" && reason.length > 2000)) {
    return NextResponse.json({ error: "Invalid incident review" }, { status: 400 });
  }
  if (action === "reject" && (!reason || !reason.trim())) {
    return NextResponse.json({ error: "A rejection reason is required." }, { status: 400 });
  }
  let report: Record<string, unknown>;
  try {
    report = await getDocument(appwriteDatabaseId, appwriteReportsCollectionId, reportId) as Record<string, unknown>;
  } catch (error) {
    console.error("Incident review read failed:", describeAppwriteError(error));
    return NextResponse.json({ error: "Could not confirm the report status. Refresh before trying again." }, { status: 503 });
  }
  if (report.status !== "pending_review") {
    return NextResponse.json({ error: "This report is no longer awaiting review. Refresh the list." }, { status: 409 });
  }
  // Approval changes the review state only. Sensitive reports never become public here.
  const newStatus = action === "approve" ? "under_investigation" : "rejected";
  // A stable log ID also stops two reviewers racing to create separate audit records.
  const logId = `reportreview${createHash("sha256").update(reportId).digest("hex").slice(0, 20)}`;
  try {
    await commitTransaction([
      { action: "update", databaseId: appwriteDatabaseId, collectionId: appwriteReportsCollectionId, documentId: reportId, data: { status: newStatus, visibility: "restricted" } },
      { action: "create", databaseId: appwriteDatabaseId, collectionId: appwriteModerationLogsCollectionId, documentId: logId, data: {
        action, admin_id: reviewer.userId, content_id: reportId,
        reason: `Incident review: ${String(reason || "Accepted for restricted review.").trim()}`,
      } },
    ]);
  } catch (error) {
    console.error("Incident review transaction failed:", describeAppwriteError(error));
    return NextResponse.json({ error: "Could not confirm the review. Refresh the report before trying again." }, { status: 503 });
  }
  return NextResponse.json({ ok: true, reportId, newStatus });
}
