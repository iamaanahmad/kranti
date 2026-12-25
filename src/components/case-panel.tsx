"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import useSWR from "swr";

import { casePanelMode, latestNeedsInfoNote, shouldShowPanel, type CaseResponse } from "@/lib/case-panel";
import { cn } from "@/lib/utils";

import { OfficePicker } from "./office-picker";
import { DraftViewer } from "./draft-viewer";
import { FilingForm } from "./filing-form";
import { TrackingView } from "./tracking-view";
import { Timeline } from "./timeline";
import { StaffControls } from "./staff-controls";

const fetcher = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json());

export function CasePanel({ slug }: { slug: string }) {
  const t = useTranslations("casePanel");
  const [showForm, setShowForm] = useState(false);

  const { data, error, isLoading, mutate } = useSWR<CaseResponse>(`/api/issues/${slug}/case`, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });

  if (isLoading) return null;
  if (error || !data?.ok) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50/40 p-6 dark:border-red-900/30 dark:bg-red-950/20">
        <p className="text-sm text-red-700 dark:text-red-300">{t("loadError")}</p>
        <button onClick={() => mutate()} className="mt-3 text-xs font-medium text-red-800 hover:underline dark:text-red-200">
          {t("retry")}
        </button>
      </div>
    );
  }

  if (!shouldShowPanel(data)) return null;

  const mode = casePanelMode(data);

  return (
    <div className="space-y-6">
      {mode === "progress" && data.stage && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/40 p-6 dark:border-slate-800 dark:bg-slate-900/40">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{t("progressTitle")}</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{data.stageLabel || t("stageNone")}</p>
        </div>
      )}

      {mode === "not_ready" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 dark:border-amber-900/30 dark:bg-amber-950/20">
          <p className="text-sm text-amber-800 dark:text-amber-200">{t("notReady")}</p>
        </div>
      )}

      {mode === "needs_info" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-6 dark:border-amber-900/30 dark:bg-amber-950/20">
          <h3 className="text-lg font-semibold text-amber-900 dark:text-amber-100">{t("needsInfoTitle")}</h3>
          <p className="mt-2 text-sm text-amber-800 dark:text-amber-200">{latestNeedsInfoNote(data.events) || t("needsInfoHint")}</p>
        </div>
      )}

      {(mode === "file" || (mode === "tracking" && showForm)) && (
        <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{t("title")}</h3>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{t("intro")}</p>

          <div className="mt-6 space-y-6">
            <OfficePicker state="Bihar" district="Madhubani" />
            <DraftViewer slug={slug} />
            <FilingForm slug={slug} onSuccess={() => setShowForm(false)} />
          </div>
        </div>
      )}

      {mode === "tracking" && !showForm && data.filing && (
        <TrackingView filing={data.filing} reminders={data.reminders} onEdit={() => setShowForm(true)} />
      )}

      <Timeline events={data.events} />

      {data.viewer.staff && <StaffControls issueId={data.issueId} stage={data.stage} moves={data.moves} onDone={mutate} />}
    </div>
  );
}
