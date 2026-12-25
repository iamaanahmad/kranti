import assert from "node:assert/strict";
import test from "node:test";

import { maskReferenceNumber, shapeEvent, shapeFiling, sortEvents } from "./case-view";

const eventDocument = {
  $id: "event-1",
  case_id: "case-1",
  event_type: "stage_change",
  actor_id: "user_secret_id",
  actor_role: "moderator",
  from_stage: "ready_to_file",
  to_stage: "needs_info",
  public_note: "Please add a clearer photo.",
  private_note: "Reporter has filed twice before.",
  created_at: "2026-12-01T10:00:00.000Z",
  $permissions: [],
};

const filingDocument = {
  $id: "filing-1",
  case_id: "case-1",
  authority_id: "unconfirmed",
  portal_name: "Hamara Bihar Hamari Sadak app",
  reference_number: "RWD/MBN 2026-77",
  filed_at: "2026-11-27T18:30:00.000Z",
  channel: "online",
  receipt_file_id: "secret-file",
  created_by: "user_secret_id",
};

test("a reference number is masked down to its last four characters", () => {
  assert.equal(maskReferenceNumber("RWD/MBN 2026-77"), "••••6-77");
  assert.equal(maskReferenceNumber("123456"), "••••3456");
  assert.equal(maskReferenceNumber("1234"), "••••");
  for (const value of ["", null, undefined, 12345678, {}]) assert.equal(maskReferenceNumber(value), "••••");
});

test("the public and the citizen never see private notes or account ids", () => {
  for (const audience of ["public", "owner"] as const) {
    const event = shapeEvent(eventDocument, audience);
    assert.equal(event.note, "Please add a clearer photo.");
    assert.doesNotMatch(JSON.stringify(event), /user_secret_id|Reporter has filed|private|permissions|moderator/i, audience);
  }
});

test("staff also see who acted and the private note, but never an account id", () => {
  const event = shapeEvent(eventDocument, "staff");
  assert.equal(event.privateNote, "Reporter has filed twice before.");
  assert.equal(event.actorRole, "moderator");
  assert.doesNotMatch(JSON.stringify(event), /user_secret_id/);
});

test("stages are read safely and labelled", () => {
  const event = shapeEvent(eventDocument, "public");
  assert.equal(event.fromStage, "ready_to_file");
  assert.equal(event.toStage, "needs_info");
  assert.equal(event.toStageLabel, "Needs more information");
  const odd = shapeEvent({ ...eventDocument, to_stage: "resolved", from_stage: 5 }, "public");
  assert.equal(odd.toStage, null);
  assert.equal(odd.toStageLabel, "");
  assert.equal(odd.fromStage, null);
});

test("a public filing hides the reference number, the owner and staff see it", () => {
  const publicView = shapeFiling(filingDocument, "public");
  assert.equal(publicView.referenceNumber, "••••6-77");
  assert.equal(publicView.referenceMasked, true);
  assert.doesNotMatch(JSON.stringify(publicView), /RWD|secret-file|user_secret_id/);
  for (const audience of ["owner", "staff"] as const) {
    const view = shapeFiling(filingDocument, audience);
    assert.equal(view.referenceNumber, "RWD/MBN 2026-77");
    assert.equal(view.referenceMasked, false);
    assert.doesNotMatch(JSON.stringify(view), /secret-file|user_secret_id/, audience);
  }
});

test("odd stored values do not break the views", () => {
  const event = shapeEvent({ $id: 7, note: null, created_at: undefined }, "staff");
  assert.equal(event.id, "");
  assert.equal(event.createdAt, "");
  assert.equal(shapeFiling({ reference_number: 99 }, "public").referenceNumber, "••••");
});

test("events are returned in the order they happened", () => {
  const sorted = sortEvents([
    { ...shapeEvent({ ...eventDocument, $id: "b", created_at: "2026-12-02T00:00:00.000Z" }, "public") },
    { ...shapeEvent({ ...eventDocument, $id: "a", created_at: "2026-12-01T00:00:00.000Z" }, "public") },
    { ...shapeEvent({ ...eventDocument, $id: "c", created_at: "2026-12-01T00:00:00.000Z" }, "public") },
  ]);
  assert.deepEqual(sorted.map((event) => event.id), ["a", "c", "b"]);
});
