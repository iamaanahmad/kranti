"use client";
import { useTranslations } from "next-intl";
import useSWR from "swr";

import type { AuthorityPublic } from "@/lib/authority";
import { cn } from "@/lib/utils";

const fetcher = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json());

interface OfficePickerProps {
  state: string;
  district: string;
  className?: string;
}

export function OfficePicker({ state, district, className }: OfficePickerProps) {
  const t = useTranslations("casePanel");

  const { data, error, isLoading } = useSWR<{ ok: boolean; authorities: AuthorityPublic[] }>(
    `/api/authorities?state=${encodeURIComponent(state)}&district=${encodeURIComponent(district)}`,
    fetcher,
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );

  const offices = data?.ok ? data.authorities : [];
  const unconfirmed = offices.filter((office) => office.categories.includes("rural_roads") && !office.active);

  return (
    <div className={cn("space-y-3", className)}>
      <h4 className="font-semibold text-slate-900 dark:text-white">{t("officeHeading")}</h4>

      {isLoading && <p className="text-sm text-slate-600 dark:text-slate-400">{t("officeLoading")}</p>}

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-900/30 dark:bg-amber-950/20">
          <p className="text-sm text-amber-700 dark:text-amber-300">{t("officeError")}</p>
        </div>
      )}

      {!isLoading && !error && offices.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm text-slate-700 dark:text-slate-300">{t("officeNone")}</p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t("officeUnconfirmed")}</p>
        </div>
      )}

      {!isLoading && !error && offices.length > 0 && (
        <div className="space-y-2">
          {offices.map((office) => (
            <label
              key={office.id}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white/80 p-4 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/80 dark:hover:border-slate-700"
            >
              <input type="radio" name="authorityId" value={office.id} className="mt-0.5 h-4 w-4 shrink-0 accent-amber-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 dark:text-white">{office.name}</p>
                {office.email && (
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{office.email}</p>
                )}
                {office.verifiedAt && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                    {t("officeChecked", { date: office.verifiedAt })}
                  </p>
                )}
                {office.sourceUrl && (
                  <a
                    href={office.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-xs text-amber-700 hover:underline dark:text-amber-400"
                  >
                    {t("officeSource")} →
                  </a>
                )}
              </div>
            </label>
          ))}

          {unconfirmed.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{t("officeUnconfirmed")}</p>
          )}
        </div>
      )}
    </div>
  );
}
