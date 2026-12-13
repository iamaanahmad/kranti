import assert from "node:assert/strict";
import { test } from "node:test";

test("private incident reads allow only the creator or a marked reviewer", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.APPWRITE_API_KEY;
  const clerkPath = require.resolve("@clerk/nextjs/server");
  const rolePath = require.resolve("@/lib/role-lookup");
  const originalClerk = require.cache[clerkPath];
  const originalRole = require.cache[rolePath];
  process.env.APPWRITE_API_KEY = "synthetic-test-key";
  let userId: string | null = null;
  let role = "citizen";
  require.cache[clerkPath] = { exports: { auth: async () => ({ userId }), currentUser: async () => ({ id: userId }) } } as NodeModule;
  require.cache[rolePath] = { exports: { getUserRole: async () => role } } as NodeModule;
  try {
    globalThis.fetch = async () => Response.json({
      $id: "synthetic-report", created_by: "synthetic-owner", title: "Private synthetic incident",
      description: "A synthetic case with no real people or places.", status: "pending_review",
      private_note: "must not leak", evidence_url: "must not leak",
    });
    const { GET } = await import("./route");
    const request = () => GET(new Request("https://example.test/api/reports/synthetic-report"), { params: Promise.resolve({ id: "synthetic-report" }) });
    const guest = await request();
    assert.equal(guest.status, 404);
    assert.doesNotMatch(await guest.text(), /Private synthetic incident/);
    userId = "synthetic-owner";
    const creator = await request();
    assert.equal(creator.status, 200);
    assert.equal((await creator.json()).report.title, "Private synthetic incident");
    userId = "synthetic-stranger";
    assert.equal((await request()).status, 404);
    userId = "synthetic-reviewer";
    role = "moderator";
    const reviewer = await request();
    assert.equal(reviewer.status, 200);
    const responseText = await reviewer.text();
    assert.doesNotMatch(responseText, /private_note|evidence_url|created_by|must not leak/);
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
