import assert from "node:assert/strict";
import { test } from "node:test";

import { createFakeAppwrite, mockSignIn } from "@/test-support/fake-appwrite";

test("a citizen saves a filing once, and it is saved together with its timeline", async () => {
  const originalKey = process.env.APPWRITE_API_KEY;
  process.env.APPWRITE_API_KEY = "synthetic-test-key";
  const sign = { userId: null as string | null, role: "citizen" };
  const restoreSignIn = mockSignIn(sign);
  const fake = createFakeAppwrite();
  fake.uniques.case_filings = [["case_id", "reference_number"]];
  const restoreFetch = fake.install();

  const issue = (id: string, slug: string, extra: Record<string, unknown> = {}) =>
    fake.seed("issues", { $id: id, slug, status: "open", created_by: "owner-1", state: "Bihar", district: "Madhubani", ...extra });
  issue("case-ready", "ready-case", { stage: "ready_to_file" });
  issue("case-unstaged", "unstaged-case");
  issue("case-done", "done-case", { stage: "awaiting_reply" });
  issue("case-pending", "pending-case", { status: "pending_review", stage: "ready_to_file" });
  issue("case-appeal", "appeal-case", { stage: "closed_no_action" });
  issue("case-conflict", "conflict-case", { stage: "ready_to_file" });
  fake.seed("case_filings", { $id: "earlier", case_id: "case-conflict", reference_number: "AB-1234" });

  const authority = (id: string, extra: Record<string, unknown> = {}) =>
    fake.seed("authorities", { $id: id, name: id, state: "Bihar", district: "Madhubani", active: true, ...extra });
  authority("office-live");
  authority("office-inactive", { active: false });
  authority("office-elsewhere", { district: "Patna" });

  const valid = { portalName: "Hamara Bihar Hamari Sadak app", channel: "online", referenceNumber: " RWD/MBN  2026-77 ", filedAt: "2026-11-28" };

  try {
    const { POST } = await import("./route");
    const post = (slug: string, body: unknown, raw?: string) =>
      POST(new Request(`https://example.test/api/issues/${slug}/filing`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: raw ?? JSON.stringify(body),
      }), { params: Promise.resolve({ slug }) });

    // Access and input.
    assert.equal((await post("ready-case", valid)).status, 401);
    sign.userId = "owner-1";
    assert.equal((await post("../etc", valid)).status, 404);
    assert.equal((await post("no-such-case", valid)).status, 404);
    const tooLarge = await post("ready-case", null, JSON.stringify({ ...valid, portalName: "x".repeat(9000) }));
    assert.equal(tooLarge.status, 413);
    const invalid = await post("ready-case", { ...valid, referenceNumber: "12", filedAt: "2999-01-01" });
    assert.equal(invalid.status, 400);
    const issues = (await invalid.json()).issues as Array<{ field: string }>;
    assert.deepEqual(issues.map((entry) => entry.field).sort(), ["filedAt", "referenceNumber"]);
    assert.equal(fake.committed.length, 0);

    // Only the person who reported the case can save its filing.
    sign.userId = "stranger";
    assert.equal((await post("ready-case", valid)).status, 403);
    assert.equal((await post("pending-case", valid)).status, 404, "an unreviewed case is not confirmed to exist");
    sign.userId = "owner-1";

    // The case must be ready to file, and public.
    for (const slug of ["unstaged-case", "done-case", "pending-case"]) {
      const response = await post(slug, valid);
      assert.equal(response.status, 409, slug);
      assert.match((await response.json()).error, /not ready to file/);
    }
    assert.equal(fake.committed.length, 0);

    // The office must be live and in the case's district.
    for (const authorityId of ["office-inactive", "office-elsewhere", "office-missing"]) {
      assert.equal((await post("ready-case", { ...valid, authorityId })).status, 400, authorityId);
    }
    assert.equal(fake.committed.length, 0);

    // A failed commit changes nothing.
    fake.failCommitWith = 503;
    const failed = await post("ready-case", { ...valid, authorityId: "office-live" });
    assert.equal(failed.status, 503);
    assert.doesNotMatch(JSON.stringify(await failed.json()), /Synthetic commit failure/);
    assert.equal(fake.get("issues", "case-ready")?.stage, "ready_to_file");
    assert.equal(fake.list("case_filings").length, 1, "only the seeded filing exists");
    assert.equal(fake.list("case_events").length, 0);
    fake.failCommitWith = null;

    // A good filing saves the record, the stage and both timeline entries in one transaction.
    const saved = await post("ready-case", { ...valid, authorityId: "office-live" });
    assert.equal(saved.status, 201);
    assert.deepEqual(fake.committed.map((write) => `${write.collection}:${write.action}`), [
      "case_filings:create", "issues:update", "case_events:create", "case_events:create",
    ]);
    const filing = fake.committed[0].data;
    assert.equal(filing.case_id, "case-ready");
    assert.equal(filing.authority_id, "office-live");
    assert.equal(filing.reference_number, "RWD/MBN 2026-77", "spacing is tidied, characters are kept");
    assert.equal(filing.filed_at, "2026-11-27T18:30:00.000Z", "the filing date is midnight in India");
    assert.equal(filing.created_by, "owner-1");
    assert.equal(fake.get("issues", "case-ready")?.stage, "awaiting_reply");
    const [filed, waiting] = [fake.committed[2].data, fake.committed[3].data];
    assert.deepEqual([filed.actor_role, filed.from_stage, filed.to_stage], ["citizen", "ready_to_file", "filed"]);
    assert.deepEqual([waiting.actor_role, waiting.from_stage, waiting.to_stage], ["system", "filed", "awaiting_reply"]);
    assert.ok(String(filed.created_at) < String(waiting.created_at), "events keep their order");
    assert.doesNotMatch(JSON.stringify([filed, waiting]), /RWD\/MBN|Hamara/, "the public timeline carries no reference number or portal text");
    assert.equal(fake.outsideWrites.length, 0, "every write went through the transaction");

    // Saving it again is refused, so a double click cannot add a second filing.
    const writes = fake.committed.length;
    assert.equal((await post("ready-case", { ...valid, referenceNumber: "OTHER-9999" })).status, 409);
    assert.equal(fake.committed.length, writes);

    // Without an office the filing is recorded as unconfirmed.
    const unconfirmed = await post("appeal-case", { ...valid, referenceNumber: "APPEAL-0001" });
    assert.equal(unconfirmed.status, 201, "a case closed with no action can be filed again as an appeal");
    assert.equal(fake.committed.at(-4)?.data.authority_id, "unconfirmed");

    // The same reference number cannot be saved twice for one case.
    const duplicate = await post("conflict-case", { ...valid, referenceNumber: "AB-1234" });
    assert.equal(duplicate.status, 409);
    assert.match((await duplicate.json()).error, /already saved/);
    assert.equal(fake.get("issues", "case-conflict")?.stage, "ready_to_file", "a conflict changes nothing");
  } finally {
    restoreFetch();
    restoreSignIn();
    if (originalKey === undefined) delete process.env.APPWRITE_API_KEY;
    else process.env.APPWRITE_API_KEY = originalKey;
  }
});
