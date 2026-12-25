import { z } from "zod";

import { authorityChannels } from "@/lib/authority";
import { addDays, isRealCalendarDate, todayInIndia } from "@/lib/india-date";
import { normalizeReferenceNumber } from "@/lib/reference-number";

/** The value saved when the citizen filed with an office Kranti has not verified. */
export const UNCONFIRMED_AUTHORITY = "unconfirmed";

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/;

/**
 * What a citizen saves after they file a complaint themselves. Kranti never files for them and
 * never sees their portal password. The reference number is stored as copied from the receipt.
 */
export function filingInputSchema(now: Date = new Date()) {
  return z.object({
    authorityId: z.string().regex(idPattern, "Choose an office from the list").optional(),
    portalName: z
      .string()
      .trim()
      .min(3, "Say where you filed, for example the portal or office name.")
      .max(80, "Keep the name within 80 characters.")
      .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), "Use plain text only."),
    channel: z.enum(authorityChannels),
    referenceNumber: z.string().transform((value, ctx) => {
      const result = normalizeReferenceNumber(value);
      if (!result.ok) {
        ctx.addIssue({ code: "custom", message: result.error });
        return z.NEVER;
      }
      return result.value;
    }),
    filedAt: z
      .string()
      .refine(isRealCalendarDate, "Use the date you filed, as YYYY-MM-DD.")
      .refine((value) => value <= todayInIndia(now), "The filing date cannot be in the future.")
      .refine((value) => value >= addDays(todayInIndia(now), -365 * 3), "That date is too long ago. Check it against the receipt."),
  });
}

export type FilingInput = z.infer<ReturnType<typeof filingInputSchema>>;

export const stageNotePattern = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** A moderator's stage change. The citizen sees the public note; the private note stays with staff. */
export const stageChangeSchema = z
  .object({
    issueId: z.string().regex(idPattern),
    to: z.enum(["ready_to_file", "needs_info", "withdrawn_duplicate"]),
    publicNote: z.string().trim().max(500).refine((value) => !stageNotePattern.test(value)).optional(),
    privateNote: z.string().trim().max(1000).refine((value) => !stageNotePattern.test(value)).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.to === "needs_info" && !value.publicNote) {
      ctx.addIssue({ code: "custom", path: ["publicNote"], message: "Tell the citizen what to add." });
    }
    if (value.to === "withdrawn_duplicate" && !value.privateNote) {
      ctx.addIssue({ code: "custom", path: ["privateNote"], message: "Record why this case is withdrawn." });
    }
  });

export type StageChangeInput = z.infer<typeof stageChangeSchema>;
