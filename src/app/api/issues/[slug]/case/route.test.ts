import assert from "node:assert/strict";
import { test } from "node:test";

import { createFakeAppwrite, mockSignIn } from "@/test-support/fake-appwrite";

test("the case view shows each person only what they may see", async () => {
  const originalKey = process.env.APPWRITE_API_KEY;
  process.env.APPWRITE_API_KEY = "synthetic-test-key";
  const sign = { userId: null as string | null, role: "citizen", authThrows: false };
  const restoreSignIn = mockSignIn(sign);
  const fake = createFakeAppwrite();
  const restoreFetch = fake.install();

  const filedAt = "2026-11-27T18:30:00.000Z";
  fake.seed("issues", { $id: "case-filed", slug: "filed-case", status: "open", created_by: "owner-1", stage: "awaiting_reply" });
  fake.seed("issues", { $id: "case-ready", slug: "ready-case", status: "open", created_by: "owner-1", stage: "ready_to_file" });
  fake.seed("issues", { $id: "case-pending", slug: "pending-case", status: "pending_review", created_by: "owner-1" });
  fake.seed("case_filings", {
    $id: "filing-1", case_id: "case-filed", authority_id: "unconfirmed", portal_name: "Synthetic road app",
    reference_number: "RWD/MBN 2026-77", filed_at: filedAt, channel: "online", receipt_file_id: "secret-file", created_by: "owner-1",
  });
  fake.seed("case_events", {
    $id: "event-2", case_id: "case-filed", event_type: "stage_change", actor_id: "system", actor_role: "system",
    from_stage: "filed", to_stage: "awaiting_reply", public_note: "Waiting for the office to reply.", created_at: "2026-11-28T00:00:00.002Z",
  });
  fake.seed("case_events", {
    $id: "event-1", case_id: "case-filed", event_type: "filed", actor_id: "owner-1", actor_role: "citizen",
    from_stage: "ready_to_file", to_stage: "filed", public_note: "The citizen filed this complaint with the office.",
    private_note: "Staff-only remark.", created_at: "2026-11-28T00:00:00.001Z",
  });

  try {
    const { GET } = await import("./route");
    const get = (slug: string) => GET(new Request(`https://example.test/api/issues/${slug}/case`), { params: Promise.resolve({ slug }) });

    // Signed out: the public view.
    const anonymous = await get("filed-case");
    assert.equal(anonymous.status, 200);
    assert.match(anonymous.headers.get("cache-control") ?? "", /no-store/);
    const publicBody = await anonymous.json();
    assert.deepEqual(publicBody.viewer, { owner: false, staff: false });
    assert.equal(publicBody.stage, "awaiting_reply");
    assert.equal(publicBody.stageLabel, "Awaiting reply");
    assert.equal(publicBody.filing.referenceNumber, "••••6-77");
    assert.equal(publicBody.filing.referenceMasked, true);
    assert.deepEqual(publicBody.events.map((event: { id: string }) => event.id), ["event-1", "event-2"], "events are in order");
    assert.deepEqual(publicBody.reminders, []);
    assert.deepEqual(publicBody.moves, []);
    assert.equal(publicBody.canFile, false);
    assert.doesNotMatch(JSON.stringify(publicBody), /RWD\/MBN|Staff-only|secret-file|owner-1|moderator/);

    // A signed-in stranger sees the same.
    sign.userId = "stranger";
    const stranger = await (await get("filed-case")).json();
    assert.deepEqual(stranger.viewer, { owner: false, staff: false });
    assert.equal(stranger.filing.referenceMasked, true);

    // The citizen who reported it sees the full reference number and reminders, but no staff notes.
    sign.userId = "owner-1";
    const owner = await (await get("filed-case")).json();
    assert.deepEqual(owner.viewer, { owner: true, staff: false });
    assert.equal(owner.filing.referenceNumber, "RWD/MBN 2026-77");
    assert.equal(owner.filing.referenceMasked, false);
    assert.deepEqual(owner.reminders.map((reminder: { day: number; dueOn: string }) => [reminder.day, reminder.dueOn]), [
      [7, "2026-12-05"], [15, "2026-12-13"], [30, "2026-12-28"],
    ]);
    assert.equal(owner.canFile, false, "a filed case cannot be filed again");
    assert.doesNotMatch(JSON.stringify(owner), /Staff-only|secret-file/);

    // A moderator sees private notes and the moves open to them.
    sign.userId = "moderator-1";
    sign.role = "moderator";
    const staff = await (await get("filed-case")).json();
    assert.deepEqual(staff.viewer, { owner: false, staff: true });
    assert.equal(staff.events[0].privateNote, "Staff-only remark.");
    assert.deepEqual(staff.moves, ["withdrawn_duplicate"]);
    assert.doesNotMatch(JSON.stringify(staff), /secret-file|"owner-1"/);

    // A case waiting to be filed shows the owner they can file it.
    sign.userId = "owner-1";
    sign.role = "citizen";
    const ready = await (await get("ready-case")).json();
    assert.equal(ready.canFile, true);
    assert.equal(ready.stage, "ready_to_file");
    assert.equal(ready.filing, null);
    assert.deepEqual(ready.reminders, []);

    // A case still waiting for review is hidden from everyone except its owner and staff.
    sign.userId = null;
    assert.equal((await get("pending-case")).status, 404);
    sign.userId = "stranger";
    assert.equal((await get("pending-case")).status, 404);
    sign.userId = "owner-1";
    const pendingOwner = await get("pending-case");
    assert.equal(pendingOwner.status, 200);
    assert.equal((await pendingOwner.json()).canFile, false, "an unreviewed case cannot be filed");
    sign.userId = "moderator-1";
    sign.role = "moderator";
    assert.equal((await get("pending-case")).status, 200);
    assert.deepEqual((await (await get("pending-case")).json()).moves, [], "an unreviewed case cannot enter the filing loop");

    // A sign-in outage lowers the view; it never raises it.
    sign.authThrows = true;
    const outage = await (await get("filed-case")).json();
    assert.deepEqual(outage.viewer, { owner: false, staff: false });
    assert.equal(outage.filing.referenceMasked, true);
    assert.equal((await get("pending-case")).status, 404);
    sign.authThrows = false;

    // Bad or unknown slugs are plain 404s, and the lookups are bounded.
    sign.userId = null;
    assert.equal((await get("../etc")).status, 404);
    assert.equal((await get("no-such-case")).status, 404);
    const caseReads = fake.listQueries.filter((read) => read.collection === "case_events" || read.collection === "case_filings");
    assert.ok(caseReads.length > 0);
    for (const read of caseReads) {
      assert.ok(read.queries.some((query) => query.method === "equal" && query.attribute === "case_id"), "reads are limited to one case");
      assert.ok(read.queries.some((query) => query.method === "limit"), "reads are bounded");
    }

    // A database outage is a 503 that leaks nothing.
    fake.failReads = true;
    const failed = await get("filed-case");
    assert.equal(failed.status, 503);
    assert.doesNotMatch(JSON.stringify(await failed.json()), /Synthetic read failure detail/);
  } finally {
    restoreFetch();
    restoreSignIn();
    if (originalKey === undefined) delete process.env.APPWRITE_API_KEY;
    else process.env.APPWRITE_API_KEY = originalKey;
  }
});
