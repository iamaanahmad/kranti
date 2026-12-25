import assert from "node:assert/strict";
import test from "node:test";

import { caseStages, type CaseStage } from "./case-stage";
import { casePanelMode, latestNeedsInfoNote, shouldShowPanel, type CaseResponse } from "./case-panel";
import type { CaseEventView } from "./case-view";

const owner = { owner: true, staff: false };
const stranger = { owner: false, staff: false };
const staff = { owner: false, staff: true };

function mode(stage: CaseStage | null, viewer = owner, canFile = false) {
  return casePanelMode({ stage, viewer, canFile });
}

test("the citizen who can file sees the filing steps", () => {
  assert.equal(mode("ready_to_file", owner, true), "file");
  assert.equal(mode("closed_no_action", owner, true), "file", "a case closed with no action can be filed again as an appeal");
});

test("a citizen whose case is not ready is told so, or asked for more information", () => {
  assert.equal(mode(null), "not_ready");
  assert.equal(mode("in_review"), "not_ready");
  assert.equal(mode("needs_info"), "needs_info");
});

test("a filed case shows tracking, and later stages show progress", () => {
  assert.equal(mode("filed"), "tracking");
  assert.equal(mode("awaiting_reply"), "tracking");
  for (const stage of ["action_taken", "verified_resolved", "closed_no_action", "withdrawn_duplicate"] as const) {
    assert.equal(mode(stage), "progress", stage);
  }
});

test("everyone else sees progress only once a case has a stage", () => {
  for (const viewer of [stranger, staff]) {
    assert.equal(mode(null, viewer), "hidden");
    for (const stage of caseStages) assert.equal(mode(stage, viewer), "progress", `${stage}`);
  }
});

test("a stranger never gets the filing steps, even if the response said they could file", () => {
  assert.equal(mode("ready_to_file", stranger, true), "progress");
});

test("moderators get the panel on a case with no stage so they can start it", () => {
  const base = { stage: null, viewer: staff, canFile: false } as Pick<CaseResponse, "stage" | "viewer" | "canFile">;
  assert.equal(shouldShowPanel({ ...base, moves: [] }), false);
  assert.equal(shouldShowPanel({ ...base, moves: ["ready_to_file"] }), true);
  assert.equal(shouldShowPanel({ stage: null, viewer: stranger, canFile: false, moves: [] }), false);
  assert.equal(shouldShowPanel({ stage: "filed", viewer: stranger, canFile: false, moves: [] }), true);
});

test("the latest request for information is the one shown", () => {
  const event = (id: string, toStage: CaseEventView["toStage"], note: string): CaseEventView => ({
    id, type: "stage_change", fromStage: null, toStage, toStageLabel: "", note, createdAt: id,
  });
  assert.equal(latestNeedsInfoNote([]), "");
  assert.equal(latestNeedsInfoNote([event("1", "ready_to_file", "Moved.")]), "");
  assert.equal(
    latestNeedsInfoNote([event("1", "needs_info", "Add a photo."), event("2", "ready_to_file", "Moved."), event("3", "needs_info", "Add the date.")]),
    "Add the date.",
  );
  assert.equal(latestNeedsInfoNote([event("1", "needs_info", "")]), "", "an empty note is skipped");
});
