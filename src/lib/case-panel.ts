import type { CaseReminder } from "@/lib/case-reminders";
import type { CaseStage, ModeratorStageTarget } from "@/lib/case-stage";
import type { CaseEventView, CaseFilingView } from "@/lib/case-view";

/** What GET /api/issues/:slug/case returns. */
export interface CaseResponse {
  ok: true;
  issueId: string;
  stage: CaseStage | null;
  stageLabel: string;
  viewer: { owner: boolean; staff: boolean };
  canFile: boolean;
  moves: ModeratorStageTarget[];
  filing: CaseFilingView | null;
  events: CaseEventView[];
  reminders: CaseReminder[];
}

/**
 * Which view the case panel shows.
 *
 * file      - the citizen can choose an office, review a draft and save a filing
 * tracking  - the case is filed and waiting for a reply
 * not_ready - the citizen's case has not been made ready to file yet
 * needs_info- a moderator asked the citizen for more
 * progress  - read-only progress, for everyone else and for later stages
 * hidden    - nothing to show
 */
export type PanelMode = "hidden" | "progress" | "not_ready" | "needs_info" | "file" | "tracking";

export function casePanelMode(data: Pick<CaseResponse, "stage" | "viewer" | "canFile">): PanelMode {
  if (!data.viewer.owner) return data.stage ? "progress" : "hidden";
  if (data.canFile) return "file";
  switch (data.stage) {
    case null:
    case "in_review":
      return "not_ready";
    case "needs_info":
      return "needs_info";
    case "filed":
    case "awaiting_reply":
      return "tracking";
    default:
      return "progress";
  }
}

/** Moderators need the panel even on a case that has no stage yet, so they can start it. */
export function shouldShowPanel(data: Pick<CaseResponse, "stage" | "viewer" | "canFile" | "moves">): boolean {
  return casePanelMode(data) !== "hidden" || (data.viewer.staff && data.moves.length > 0);
}

/** The most recent thing a moderator asked the citizen to add. */
export function latestNeedsInfoNote(events: readonly CaseEventView[]): string {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (events[index].toStage === "needs_info" && events[index].note) return events[index].note;
  }
  return "";
}
