import assert from "node:assert/strict";
import { test } from "node:test";

test("incident queue requires a reviewer and commits each decision once", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.APPWRITE_API_KEY;
  const clerkPath = require.resolve("@clerk/nextjs/server");
  const rolePath = require.resolve("@/lib/role-lookup");
  const originalClerk = require.cache[clerkPath];
  const originalRole = require.cache[rolePath];
  process.env.APPWRITE_API_KEY = "synthetic-test-key";
  let userId: string | null = null;
  let role = "citizen";
  let status = "pending_review";
  let visibility = "moderated";
  let commitFails = false;
  let staged: Array<{ action: string; collectionId: string; data: Record<string, unknown> }> = [];
  const committed: string[] = [];
  require.cache[clerkPath] = { exports: { auth: async () => ({ userId }), currentUser: async () => ({ id: userId }) } } as NodeModule;
  require.cache[rolePath] = { exports: { getUserRole: async () => role } } as NodeModule;
  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      const collection = url.pathname.split("/collections/")[1]?.split("/")[0] ?? "";
      if (url.pathname.endsWith("/databases/transactions") && init?.method === "POST") {
        return Response.json({ $id: "synthetic-transaction" }, { status: 201 });
      }
      if (url.pathname.endsWith("/databases/transactions/synthetic-transaction/operations")) {
        staged = (JSON.parse(String(init?.body)) as { operations: typeof staged }).operations;
        return Response.json({ operations: staged });
      }
      if (url.pathname.endsWith("/databases/transactions/synthetic-transaction") && init?.method === "PATCH") {
        const body = JSON.parse(String(init?.body)) as { commit?: boolean };
        if (body.commit && commitFails) return Response.json({ message: "Synthetic commit outage" }, { status: 503 });
        if (body.commit) {
          for (const operation of staged) {
            committed.push(`${operation.collectionId}:${operation.action}`);
            if (operation.collectionId === "reports") {
              status = String(operation.data.status);
              visibility = String(operation.data.visibility);
            }
          }
        }
        staged = [];
        return Response.json({ $id: "synthetic-transaction" });
      }
      if (init?.method === "PATCH" || init?.method === "POST") throw new Error("Unexpected write outside the review transaction");
      if (collection === "reports" && url.pathname.endsWith("synthetic-report")) {
        return Response.json({ $id: "synthetic-report", status, visibility, created_by: "synthetic-owner" });
      }
      return Response.json({ documents: collection === "reports" && status === "pending_review"
        ? [{ $id: "synthetic-report", status, title: "Private synthetic incident", private_note: "must not leak" }] : [] });
    };
    const { GET, POST } = await import("./route");
    const get = () => GET(new Request("https://example.test/api/admin/reports"));
    const post = () => POST(new Request("https://example.test/api/admin/reports", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId: "synthetic-report", action: "approve" }),
    }));
    assert.equal((await get()).status, 401);
    assert.equal((await post()).status, 401);
    userId = "synthetic-citizen";
    assert.equal((await get()).status, 403);
    assert.equal((await post()).status, 403);
    userId = "synthetic-reviewer";
    role = "moderator";
    const queue = await get();
    assert.equal(queue.status, 200);
    assert.doesNotMatch(await queue.text(), /private_note|must not leak/);
    commitFails = true;
    assert.equal((await post()).status, 503);
    assert.equal(status, "pending_review");
    assert.deepEqual(committed, []);
    commitFails = false;
    const approved = await post();
    assert.equal(approved.status, 200);
    assert.equal((await approved.json()).newStatus, "under_investigation");
    assert.equal(visibility, "restricted");
    assert.deepEqual(committed, ["reports:update", "moderation_logs:create"]);
    assert.equal((await post()).status, 409);
    assert.deepEqual(committed, ["reports:update", "moderation_logs:create"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.APPWRITE_API_KEY;
    else process.env.APPWRITE_API_KEY = originalKey;
    if (originalClerk) require.cache[clerkPath] = originalClerk;
    else delete require.cache[clerkPath];
    if (originalRole) require.cache[rolePath] = originalRole;
    else delete require.cache[rolePath];
  }
});
