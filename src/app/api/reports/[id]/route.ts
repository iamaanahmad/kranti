import { auth, currentUser } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

import { AppwriteRequestError, appwriteDatabaseId, appwriteReportsCollectionId, getDocument } from "@/lib/appwrite";
import { getUserRole } from "@/lib/role-lookup";
import { verifiedPrimaryEmailForAccount } from "@/lib/account-sync";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(id)) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  let userId: string | null = null;
  try {
    ({ userId } = await auth());
  } catch {
    return NextResponse.json({ error: "Unable to check access. Please try again." }, { status: 503 });
  }
  // Do not reveal whether a private incident exists to an unsigned visitor.
  if (!userId) return NextResponse.json({ error: "Report not found" }, { status: 404 });

  let report: Record<string, unknown>;
  try {
    report = await getDocument(appwriteDatabaseId, appwriteReportsCollectionId, id) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AppwriteRequestError && error.status === 404) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
    console.error("Incident report read failed:", error instanceof AppwriteRequestError ? `Appwrite status ${error.status}` : "Unexpected error");
    return NextResponse.json({ error: "Report could not load. Please try again." }, { status: 503 });
  }

  if (report.created_by !== userId) {
    let role: string;
    try {
      role = await getUserRole(userId, null, undefined, async () => {
        const user = await currentUser();
        if (!user) throw new Error("Clerk user unavailable");
        return verifiedPrimaryEmailForAccount(user, userId);
      });
    } catch {
      return NextResponse.json({ error: "Unable to check access. Please try again." }, { status: 503 });
    }
    if (role !== "admin" && role !== "moderator") {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
  }

  const response = NextResponse.json({ ok: true, report: {
    $id: report.$id,
    title: report.title,
    description: report.description,
    incidentType: report.incident_type,
    incidentDate: report.incident_date,
    state: report.state,
    district: report.district,
    landmark: report.landmark,
    status: report.status,
    createdAt: report.created_at,
  } });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
