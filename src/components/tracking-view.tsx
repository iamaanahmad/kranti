"use client";
import { useTranslations } from "next-intl";

import type { CaseReminder } from "@/lib/case-reminders";
import type { CaseFilingView } from "@/lib/case-view";

interface TrackingViewProps {
  filing: CaseFilingView;
  reminders: CaseReminder[];
  onEdit: () => void;
}

export function TrackingView({ filing, reminders, onEdit }: TrackingViewProps) {
  const t = useTranslations("casePanel");

  return (
    <div className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
      <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{t("trackingHeading")}</h3>

      <div className="mt-4 space-y-2">
        <p className="text-sm text-slate-700 dark:text-slate-300">
          {t("filedWith", { portal: filing.portalName, date: filing.filedAt.slice(0, 10) })}
        </p>

        <p className="text-sm text-slate-600 dark:text-slate-400">
          {filing.referenceMasked ? t("referenceMasked") : t("referenceShown", { reference: filing.referenceNumber })}
        </p>
      </div>

      {reminders.length > 0 && (
        <div className="mt-6">
          <h4 className="font-semibold text-slate-900 dark:text-white">{t("remindersHeading")}</h4>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("remindersNote")}</p>

          <div className="mt-3 space-y-2">
            {reminders.map((reminder) => (
              <div
                key={reminder.day}
                className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900/30 dark:bg-amber-950/20"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-amber-900 dark:text-amber-100">
                    {t("reminderDay", { day: reminder.day })}
                  </span>
                  <span
                    className={
                      reminder.state === "overdue"
                        ? "text-xs font-medium text-red-600 dark:text-red-400"
                        : reminder.state === "due"
                          ? "text-xs font-medium text-amber-600 dark:text-amber-400"
                          : "text-xs text-slate-500 dark:text-slate-400"
                    }
                  >
                    {reminder.state === "overdue"
                      ? t("reminderOverdue")
                      : reminder.state === "due"
                        ? t("reminderDue")
                        : t("reminderUpcoming", { date: reminder.dueOn })}
                  </span>
                </div>
                <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">
                  {t(`reminder.${reminder.kind}`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={onEdit}
        className="mt-4 text-xs font-medium text-amber-700 hover:underline dark:text-amber-400"
      >
        Edit filing details
      </button>
    </div>
  );
}
