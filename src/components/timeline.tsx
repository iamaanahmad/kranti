"use client";
import { useTranslations } from "next-intl";

import type { CaseEventView } from "@/lib/case-view";

interface TimelineProps {
  events: CaseEventView[];
}

export function Timeline({ events }: TimelineProps) {
  const t = useTranslations("casePanel");

  if (events.length === 0) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/40 p-6 dark:border-slate-800 dark:bg-slate-900/40">
      <h3 className="font-semibold text-slate-900 dark:text-white">{t("timelineHeading")}</h3>

      {events.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("timelineEmpty")}</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {events.map((event) => (
            <li key={event.id} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div className="h-2 w-2 rounded-full bg-amber-500" />
                <div className="w-px flex-1 bg-slate-200 dark:bg-slate-700" />
              </div>
              <div className="min-w-0 flex-1 pb-3">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {event.toStageLabel || event.type}
                </p>
                {event.note && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{event.note}</p>
                )}
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                  {new Date(event.createdAt).toLocaleDateString()}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
