"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ModeratorStageTarget } from "@/lib/case-stage";
import { cn } from "@/lib/utils";

interface StaffControlsProps {
  issueId: string;
  stage: string | null;
  moves: ModeratorStageTarget[];
  onDone: () => void;
}

export function StaffControls({ issueId, stage, moves, onDone }: StaffControlsProps) {
  const t = useTranslations("casePanel");

  const [to, setTo] = useState<ModeratorStageTarget | "">("");
  const [publicNote, setPublicNote] = useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (moves.length === 0) return null;

  const handleApply = async () => {
    if (!to) return;

    setError(null);
    setSaving(true);

    try {
      const res = await fetch("/api/admin/cases/stage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ issueId, to, publicNote, privateNote }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || t("staffFailed"));
        return;
      }

      setDone(true);
      onDone();
    } catch {
      setError(t("staffFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50/40 p-6 dark:border-red-900/30 dark:bg-red-950/20">
      <h3 className="font-semibold text-red-900 dark:text-red-100">{t("staffHeading")}</h3>
      <p className="mt-1 text-xs text-red-700 dark:text-red-300">Current stage: {stage || "none"}</p>

      <div className="mt-4 space-y-3">
        <div>
          <label className="text-xs font-medium text-red-800 dark:text-red-200">{t("staffMove")}</label>
          <select
            value={to}
            onChange={(e) => setTo(e.target.value as ModeratorStageTarget | "")}
            className="mt-1 w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm dark:border-red-800 dark:bg-slate-900"
          >
            <option value="">Select...</option>
            {moves.map((move) => (
              <option key={move} value={move}>
                {t(`move.${move}`)}
              </option>
            ))}
          </select>
        </div>

        {to === "needs_info" && (
          <div>
            <label className="text-xs font-medium text-red-800 dark:text-red-200">{t("staffPublicNote")}</label>
            <textarea
              value={publicNote}
              onChange={(e) => setPublicNote(e.target.value)}
              required
              rows={2}
              className="mt-1 w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm dark:border-red-800 dark:bg-slate-900"
            />
          </div>
        )}

        {to === "withdrawn_duplicate" && (
          <div>
            <label className="text-xs font-medium text-red-800 dark:text-red-200">{t("staffPrivateNote")}</label>
            <textarea
              value={privateNote}
              onChange={(e) => setPrivateNote(e.target.value)}
              required
              rows={2}
              className="mt-1 w-full rounded-md border border-red-200 bg-white px-3 py-2 text-sm dark:border-red-800 dark:bg-slate-900"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-md border border-red-300 bg-red-100/50 p-2 dark:border-red-900 dark:bg-red-950/30">
          <p className="text-xs text-red-700 dark:text-red-300">{error}</p>
        </div>
      )}

      {done ? (
        <p className="mt-4 text-sm font-medium text-green-700 dark:text-green-300">{t("staffDone")}</p>
      ) : (
        <button
          onClick={handleApply}
          disabled={saving || !to}
          className={cn(
            "mt-4 inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors",
            saving || !to
              ? "cursor-not-allowed bg-red-100 text-red-400 dark:bg-red-900/30 dark:text-red-500"
              : "bg-red-600 text-white hover:bg-red-700",
          )}
        >
          {saving ? t("staffApplying") : t("staffApply")}
        </button>
      )}
    </div>
  );
}
