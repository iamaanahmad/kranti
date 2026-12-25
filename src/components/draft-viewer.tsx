"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { cn } from "@/lib/utils";

interface DraftViewerProps {
  slug: string;
  className?: string;
}

export function DraftViewer({ slug, className }: DraftViewerProps) {
  const t = useTranslations("casePanel");
  const locale = useLocale();
  const [lang, setLang] = useState<"en" | "hi">(locale === "hi" ? "hi" : "en");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const draft = generateDraft(slug, lang);

  const handleCopy = async () => {
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-slate-900 dark:text-white">{t("draftHeading")}</h4>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-600 dark:text-slate-400">{t("draftLanguage")}</label>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as "en" | "hi")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="en">{t("langEn")}</option>
            <option value="hi">{t("langHi")}</option>
          </select>
        </div>
      </div>

      <p className="text-sm text-slate-600 dark:text-slate-400">{t("draftIntro")}</p>

      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">{t("yourName")}</label>
          <input
            type="text"
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            placeholder="[ADD: Your name]"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">{t("yourContact")}</label>
          <input
            type="text"
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            placeholder="[ADD: Phone number or address]"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">{t("dateNoticed")}</label>
          <input
            type="text"
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            placeholder="[ADD: Date the problem started]"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">{t("relief")}</label>
          <textarea
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            rows={2}
            placeholder="[ADD: What you want the office to do]"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-900/40">
        <pre className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-300">{draft}</pre>
      </div>

      <button
        onClick={handleCopy}
        className={cn(
          "inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors",
          copied
            ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200"
            : "bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-100 dark:hover:bg-amber-900/50",
        )}
      >
        {copied ? t("copied") : copyError ? t("copyFailed") : t("copy")}
      </button>
    </div>
  );
}

function generateDraft(slug: string, lang: "en" | "hi"): string {
  if (lang === "hi") {
    return `शिकायत पत्र

विषय: ग्रामीण सड़क की दुर्वस्था

महोदय,

मैं [ADD: आपका नाम], [ADD: पता/फ़ोन], आपके अधिक्षण क्षेत्र का एक निवासी हूँ। मैं [ADD: तिथि] से [ADD: स्थान] पर ग्रामीण सड़क की दुर्वस्था की सूचना दे रहा/रही हूँ।

समस्या का विवरण:
[ADD: समस्या का विवरण - गड्ढे, टूटी सड़क, जलभराव आदि]

यह स्थिति [ADD: कब से] से है और [ADD: कितने लोग प्रभावित हैं] को प्रभावित कर रही है।

मैं अनुरोध करता/करती हूँ कि कृपया:
[ADD: आप क्या कराना चाहते हैं]

संलग्न साक्ष्य: तस्वीरें और विवरण https://www.kranti.org.in/issues/${slug} पर उपलब्ध हैं।

भवदीय,
[ADD: नाम]
[ADD: तिथि]`;
  }

  return `Complaint Letter

Subject: Poor condition of rural road

Sir/Madam,

I, [ADD: Your name], [ADD: address/phone], am a resident of your jurisdiction. I am reporting the poor condition of a rural road at [ADD: location] since [ADD: date].

Description of the problem:
[ADD: Describe the problem - potholes, broken road, waterlogging, etc.]

This condition has persisted since [ADD: how long] and affects [ADD: how many people].

I request that you:
[ADD: What you want the office to do]

Attached evidence: Photos and details are available at https://www.kranti.org.in/issues/${slug}

Yours faithfully,
[ADD: Your name]
[ADD: Date]`;
}
