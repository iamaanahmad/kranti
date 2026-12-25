import assert from "node:assert/strict";
import { test } from "node:test";

import { createFakeAppwrite, mockSignIn } from "@/test-support/fake-appwrite";

test("moderators move a case through the filing loop, and every move keeps its records", async () => {
  const originalKey = process.env.APPWRITE_API_KEY;
  process.env.APPWRITE_API_KEY = "synthetic-test-key";
  const sign = { userId: null as string | null, role: "citizen" };
  const restoreSignIn = mockSignIn(sign);
  const fake = createFakeAppwrite();
  const restoreFetch = fake.install();

  const issue = (id: string, extra: Record<string, unknown> = {}) =>
    fake.seed("issues", { $id: id, slug: `${id}-slug`, status: "open", created_by: "owner-1", ...extra });
  issue("case-new");
  issue("case-pending", { status: "pending_review" });
  issue("case-ready", { stage: "ready_to_file" });
  issue("case-waiting", { stage: "awaiting_reply" });
  issue("case-resolved", { stage: "verified_resolved" });

  try {
    const { POST } = await import("./route");
    const post = (body: unknown) =>
      POST(new Request("https://example.test/api/admin/cases/stage", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }));

    // Access.
    assert.equal((await post({ issueId: "case-new", to: "ready_to_file" })).status, 401);
    sign.userId = "citizen-1";
    assert.equal((await post({ issueId: "case-new", to: "ready_to_file" })).status, 403);
    sign.userId = "moderator-1";
    sign.role = "moderator";

    // Input: only the moves the app supports, with the right notes.
    for (const body of [
      { issueId: "case-new", to: "verified_resolved" },
      { issueId: "case-new", to: "filed" },
      { issueId: "case-new", to: "needs_info" },
      { issueId: "case-ready", to: "withdrawn_duplicate" },
      { issueId: "../x", to: "ready_to_file" },
      { to: "ready_to_file" },
    ]) {
      assert.equal((await post(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await post({ issueId: "no-such-case", to: "ready_to_file" })).status, 404);
    assert.equal(fake.committed.length, 0);

    // A case that is not allowed to move there is refused, and nothing is written.
    assert.equal((await post({ issueId: "case-pending", to: "ready_to_file" })).status, 409, "approve it first");
    assert.equal((await post({ issueId: "case-ready", to: "ready_to_file" })).status, 409, "already there");
    assert.equal((await post({ issueId: "case-waiting", to: "needs_info", publicNote: "Add a photo." })).status, 409);
    assert.equal((await post({ issueId: "case-resolved", to: "withdrawn_duplicate", privateNote: "Reason recorded." })).status, 409);
    assert.equal(fake.committed.length, 0);
    assert.equal(fake.outsideWrites.length, 0);

    // A failed commit changes nothing and sends no alert.
    fake.failCommitWith = 503;
    const failed = await post({ issueId: "case-new", to: "ready_to_file" });
    assert.equal(failed.status, 503);
    assert.doesNotMatch(JSON.stringify(await failed.json()), /Synthetic commit failure/);
    assert.equal(fake.get("issues", "case-new")?.stage, undefined);
    assert.equal(fake.outsideWrites.length, 0, "no alert for a change that did not happen");
    fake.failCommitWith = null;

    // Making a published case ready to file saves the stage, the timeline entry and the log together.
    const ready = await post({ issueId: "case-new", to: "ready_to_file" });
    assert.equal(ready.status, 200);
    assert.deepEqual(fake.committed.map((write) => `${write.collection}:${write.action}`), [
      "issues:update", "case_events:create", "moderation_logs:create",
    ]);
    assert.equal(fake.get("issues", "case-new")?.stage, "ready_to_file");
    const [, event, log] = fake.committed;
    assert.deepEqual([event.data.actor_role, event.data.from_stage, event.data.to_stage], ["moderator", null, "ready_to_file"]);
    assert.equal(event.data.actor_id, "moderator-1");
    assert.equal("public_note" in event.data, false, "no machine-written note is stored; the screen shows the stage name");
    assert.equal("private_note" in event.data, false);
    assert.deepEqual([log.data.action, log.data.content_type, log.data.content_id, log.data.admin_id], ["approve", "case", "case-new", "moderator-1"]);

    // The citizen is told, outside the transaction.
    const alert = fake.list("notifications")[0];
    assert.equal(alert.user_id, "owner-1");
    assert.equal(alert.link, "/issues/case-new-slug");
    assert.match(String(alert.message), /ready to file/);
    assert.equal((await (await post({ issueId: "case-ready", to: "needs_info", publicNote: "Please add a clearer photo of the road." })).json()).notificationSaved, true);

    // Asking for information shows the citizen's note publicly, and keeps staff notes private.
    const asked = fake.committed.filter((write) => write.collection === "case_events").at(-1)!;
    assert.equal(asked.data.public_note, "Please add a clearer photo of the road.");
    assert.equal(fake.get("issues", "case-ready")?.stage, "needs_info");

    // A withdrawal records its reason privately, in the event and in the log.
    const withdrawn = await post({ issueId: "case-waiting", to: "withdrawn_duplicate", privateNote: "Duplicate of case-ready." });
    assert.equal(withdrawn.status, 200);
    const withdrawEvent = fake.committed.filter((write) => write.collection === "case_events").at(-1)!;
    assert.equal(withdrawEvent.data.private_note, "Duplicate of case-ready.");
    assert.equal("public_note" in withdrawEvent.data, false, "the public note never carries the private reason");
    const withdrawLog = fake.committed.filter((write) => write.collection === "moderation_logs").at(-1)!;
    assert.equal(withdrawLog.data.action, "hide");
    assert.match(String(withdrawLog.data.reason), /Duplicate of case-ready/);

    // A failed alert does not undo a completed change.
    fake.failCreateIn.add("notifications");
    const quiet = await post({ issueId: "case-ready", to: "withdrawn_duplicate", privateNote: "Spam submission." });
    assert.equal(quiet.status, 200);
    assert.equal((await quiet.json()).notificationSaved, false);
    assert.equal(fake.get("issues", "case-ready")?.stage, "withdrawn_duplicate");
    assert.equal((await post({ issueId: "case-pending", to: "withdrawn_duplicate", privateNote: "Not allowed from here." })).status, 409, "a case with no stage can only be made ready to file");
  } finally {
    restoreFetch();
    restoreSignIn();
    if (originalKey === undefined) delete process.env.APPWRITE_API_KEY;
    else process.env.APPWRITE_API_KEY = originalKey;
  }
});
