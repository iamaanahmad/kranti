import assert from "node:assert/strict";
import test from "node:test";

import { availableModeratorMoves } from "./case-stage";
import { filingInputSchema, stageChangeSchema } from "./case-filing";

const now = new Date("2026-12-01T10:00:00Z");
const valid = {
  portalName: "Hamara Bihar Hamari Sadak app",
  channel: "online",
  referenceNumber: "  RWD/MBN  2026-77 ",
  filedAt: "2026-11-28",
};

test("a good filing is accepted and the reference number is kept as copied, with spacing tidied", () => {
  const parsed = filingInputSchema(now).safeParse({ ...valid, authorityId: "office-1" });
  assert.equal(parsed.success, true);
  if (!parsed.success) return;
  assert.equal(parsed.data.referenceNumber, "RWD/MBN 2026-77");
  assert.equal(parsed.data.authorityId, "office-1");
});

test("the office is optional, because no verified office may exist yet", () => {
  assert.equal(filingInputSchema(now).safeParse(valid).success, true);
});

test("a bad reference number is refused with a message", () => {
  for (const bad of ["", "12", "ABCDEFGH", "<script>1234", "1".repeat(65)]) {
    const result = filingInputSchema(now).safeParse({ ...valid, referenceNumber: bad });
    assert.equal(result.success, false, bad);
    if (!result.success) assert.ok(result.error.issues.some((issue) => issue.path[0] === "referenceNumber" && issue.message.length > 10), bad);
  }
});

test("the filing date must be real, not in the future, and not years old", () => {
  for (const bad of ["2026-12-02", "2027-01-01", "2026-02-30", "28-11-2026", "yesterday", "", "2023-11-30"]) {
    assert.equal(filingInputSchema(now).safeParse({ ...valid, filedAt: bad }).success, false, bad);
  }
  for (const good of ["2026-12-01", "2026-11-28", "2023-12-02"]) {
    assert.equal(filingInputSchema(now).safeParse({ ...valid, filedAt: good }).success, true, good);
  }
});

test("today in India is allowed even when it is still yesterday in UTC", () => {
  const lateUtc = new Date("2026-11-30T20:00:00Z");
  assert.equal(filingInputSchema(lateUtc).safeParse({ ...valid, filedAt: "2026-12-01" }).success, true);
  assert.equal(filingInputSchema(lateUtc).safeParse({ ...valid, filedAt: "2026-12-02" }).success, false);
});

test("the portal name and channel are checked", () => {
  assert.equal(filingInputSchema(now).safeParse({ ...valid, portalName: "ab" }).success, false);
  assert.equal(filingInputSchema(now).safeParse({ ...valid, portalName: "x".repeat(81) }).success, false);
  assert.equal(filingInputSchema(now).safeParse({ ...valid, portalName: "Portal\u0000name" }).success, false);
  assert.equal(filingInputSchema(now).safeParse({ ...valid, channel: "fax" }).success, false);
  assert.equal(filingInputSchema(now).safeParse({ ...valid, authorityId: "../etc" }).success, false);
});

test("a stage change needs the right note", () => {
  assert.equal(stageChangeSchema.safeParse({ issueId: "case-1", to: "ready_to_file" }).success, true);
  assert.equal(stageChangeSchema.safeParse({ issueId: "case-1", to: "needs_info" }).success, false, "the citizen must be told what to add");
  assert.equal(stageChangeSchema.safeParse({ issueId: "case-1", to: "needs_info", publicNote: "Please add a clearer photo." }).success, true);
  assert.equal(stageChangeSchema.safeParse({ issueId: "case-1", to: "withdrawn_duplicate" }).success, false, "a reason is recorded");
  assert.equal(stageChangeSchema.safeParse({ issueId: "case-1", to: "withdrawn_duplicate", privateNote: "Duplicate of case-2." }).success, true);
});

test("only moves the app supports can be requested", () => {
  for (const to of ["verified_resolved", "filed", "awaiting_reply", "closed_no_action", "in_review", "x"]) {
    assert.equal(stageChangeSchema.safeParse({ issueId: "case-1", to }).success, false, to);
  }
  assert.equal(stageChangeSchema.safeParse({ issueId: "../x", to: "ready_to_file" }).success, false);
});

test("a moderator can only mark a public case ready to file", () => {
  assert.deepEqual(availableModeratorMoves(null, true), ["ready_to_file"]);
  assert.deepEqual(availableModeratorMoves(null, false), [], "a case still waiting for review cannot enter the filing loop");
  assert.deepEqual(availableModeratorMoves("ready_to_file", true), ["needs_info", "withdrawn_duplicate"]);
  assert.deepEqual(availableModeratorMoves("filed", true), ["withdrawn_duplicate"]);
  assert.deepEqual(availableModeratorMoves("withdrawn_duplicate", true), []);
  assert.deepEqual(availableModeratorMoves("verified_resolved", true), [], "resolution is never changed from here");
});
