"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { cn } from "@/lib/utils";

interface FilingFormProps {
  slug: string;
  onSuccess: () => void;
  className?: string;
}

export function FilingForm({ slug, onSuccess, className }: FilingFormProps) {
  const t = useTranslations("casePanel");

  const [portalName, setPortalName] = useState("");
  const [channel, setChannel] = useState<"online" | "in_person" | "post" | "helpline">("online");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [filedAt, setFiledAt] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const res = await fetch(`/api/issues/${slug}/filing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portalName, channel, referenceNumber, filedAt }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || t("saveFailed"));
        return;
      }

      onSuccess();
    } catch {
      setError(t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <form onSubmit={handleSubmit} className={cn("space-y-4", className)}>
      <h4 className="font-semibold text-slate-900 dark:text-white">{t("fileHeading")}</h4>
      <p className="text-sm text-slate-600 dark:text-slate-400">{t("fileIntro")}</p>

      <div className="space-y-3">
        <div>
          <label htmlFor="portalName" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t("portalLabel")}
          </label>
          <input
            id="portalName"
            type="text"
            required
            value={portalName}
            onChange={(e) => setPortalName(e.target.value)}
            placeholder={t("portalHelp")}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <div>
          <label htmlFor="channel" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t("channelLabel")}
          </label>
          <select
            id="channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value as typeof channel)}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="online">{t("channel.online")}</option>
            <option value="in_person">{t("channel.in_person")}</option>
            <option value="post">{t("channel.post")}</option>
            <option value="helpline">{t("channel.helpline")}</option>
          </select>
        </div>

        <div>
          <label htmlFor="referenceNumber" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t("referenceLabel")}
          </label>
          <input
            id="referenceNumber"
            type="text"
            required
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder={t("referenceHelp")}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <div>
          <label htmlFor="filedAt" className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {t("filedAtLabel")}
          </label>
          <input
            id="filedAt"
            type="date"
            required
            value={filedAt}
            onChange={(e) => setFiledAt(e.target.value)}
            max={today}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50/40 p-3 dark:border-red-900/30 dark:bg-red-950/20">
          <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className={cn(
          "inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors",
          saving
            ? "cursor-not-allowed bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            : "bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-600",
        )}
      >
        {saving ? t("saving") : t("save")}
      </button>
    </form>
  );
}
