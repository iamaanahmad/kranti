import { readCaseStage, stageLabels, type CaseStage } from "@/lib/case-stage";

/**
 * Shapes case timeline and filing records for each audience, so private fields never reach
 * a public response by accident. Anything not listed here is dropped.
 *
 * owner  - the citizen who reported the case
 * staff  - a moderator or administrator
 * public - everyone else
 */
export type Audience = "owner" | "staff" | "public";

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

/** The last four characters of a reference number, so a public page cannot be used to look up the file. */
export function maskReferenceNumber(value: unknown): string {
  const compact = typeof value === "string" ? value.replace(/\s+/g, "") : "";
  return compact.length <= 4 ? "••••" : `••••${compact.slice(-4)}`;
}

export interface CaseEventView {
  id: string;
  type: string;
  fromStage: CaseStage | null;
  toStage: CaseStage | null;
  toStageLabel: string;
  note: string;
  createdAt: string;
  /** Staff only. */
  actorRole?: string;
  /** Staff only. */
  privateNote?: string;
}

export function shapeEvent(document: Record<string, unknown>, audience: Audience): CaseEventView {
  const toStage = readCaseStage(document.to_stage);
  const event: CaseEventView = {
    id: text(document.$id, 64),
    type: text(document.event_type, 64),
    fromStage: readCaseStage(document.from_stage),
    toStage,
    toStageLabel: toStage ? stageLabels[toStage] : "",
    note: text(document.public_note, 1000),
    createdAt: text(document.created_at, 40),
  };
  if (audience === "staff") {
    event.actorRole = text(document.actor_role, 32);
    event.privateNote = text(document.private_note, 2000);
  }
  return event;
}

export interface CaseFilingView {
  id: string;
  portalName: string;
  channel: string;
  filedAt: string;
  referenceNumber: string;
  /** "unconfirmed" means the citizen filed with an office Kranti has not verified. */
  authorityId: string;
  referenceMasked: boolean;
}

export function shapeFiling(document: Record<string, unknown>, audience: Audience): CaseFilingView {
  const masked = audience === "public";
  return {
    id: text(document.$id, 64),
    portalName: text(document.portal_name, 255),
    channel: text(document.channel, 64),
    filedAt: text(document.filed_at, 40),
    referenceNumber: masked ? maskReferenceNumber(document.reference_number) : text(document.reference_number, 64),
    authorityId: text(document.authority_id, 64),
    referenceMasked: masked,
  };
}

/** Events in the order they happened, whatever order the database returned them in. */
export function sortEvents(events: CaseEventView[]): CaseEventView[] {
  return [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
