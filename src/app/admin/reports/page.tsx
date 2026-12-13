"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type IncidentReview = {
  $id: string;
  title: string;
  description: string;
  incidentType: string;
  incidentDate: string;
  state: string;
  district: string;
  landmark?: string;
};

export default function IncidentReviewsPage() {
  const [reports, setReports] = useState<IncidentReview[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [rejectId, setRejectId] = useState<string | null>(null);

  async function load(offset = 0) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/reports?offset=${offset}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load incident reviews.");
      if (!Array.isArray(data.reports)) throw new Error("Invalid review response.");
      setReports((old) => offset ? [...old, ...data.reports.filter((item: IncidentReview) => !old.some((report) => report.$id === item.$id))] : data.reports);
      setHasMore(data.hasMore === true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load incident reviews.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/admin/reports?offset=0", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Could not load incident reviews.");
        if (!Array.isArray(data.reports)) throw new Error("Invalid review response.");
        return data;
      })
      .then((data) => { if (!controller.signal.aborted) { setReports(data.reports); setHasMore(data.hasMore === true); } })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load incident reviews."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function review(reportId: string, action: "approve" | "reject") {
    setBusyId(reportId);
    setError("");
    try {
      const response = await fetch("/api/admin/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId, action, reason: action === "reject" ? reason : "Accepted for restricted review." }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not confirm this review. Refresh the list.");
      setReports((old) => old.filter((item) => item.$id !== reportId));
      setRejectId(null);
      setReason("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm this review.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f1ea] px-5 py-10 text-slate-950 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-3xl space-y-8">
        <Link href="/admin" className="text-sm text-slate-600 underline dark:text-slate-300">Back to issue reviews</Link>
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold">Incident reviews</h1>
          <p className="max-w-xl text-slate-600 dark:text-slate-300">Only marked moderators can see these reports. Accepting a report keeps it private.</p>
        </header>
        {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">{error} <button className="ml-2 underline" onClick={() => void load()}>Refresh</button></div>}
        {loading && reports.length === 0 && <p>Loading reviews...</p>}
        {!loading && !error && reports.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">No incidents await review.</p>}
        {reports.map((report) => (
          <article key={report.$id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{report.incidentType} · {report.district || report.state} · {report.incidentDate}</p>
            <h2 className="mt-2 text-xl font-semibold">{report.title}</h2>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-200">{report.description}</p>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Review here records a decision. It does not publish the report or its evidence.</p>
            <div className="mt-6 flex flex-wrap items-center gap-5">
              <button disabled={busyId !== null} onClick={() => void review(report.$id, "approve")} className="min-h-11 rounded-full bg-slate-950 px-5 text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-950">Accept for private review</button>
              <button disabled={busyId !== null} onClick={() => { setRejectId(report.$id); setReason(""); }} className="min-h-11 text-sm font-semibold text-rose-700 underline disabled:opacity-50 dark:text-rose-300">Reject report</button>
            </div>
            {rejectId === report.$id && <div className="mt-5 space-y-3">
              <label htmlFor={`reason-${report.$id}`} className="block text-sm font-medium">Reason for rejection</label>
              <textarea id={`reason-${report.$id}`} value={reason} onChange={(event) => setReason(event.target.value)} maxLength={2000} className="min-h-24 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-950" />
              <button disabled={!reason.trim() || busyId !== null} onClick={() => void review(report.$id, "reject")} className="min-h-11 rounded-full border border-rose-700 px-5 text-sm font-semibold text-rose-700 disabled:opacity-50">Confirm rejection</button>
            </div>}
          </article>
        ))}
        {hasMore && <button disabled={loading} onClick={() => void load(reports.length)} className="min-h-11 rounded-full border border-slate-300 px-5 text-sm font-semibold disabled:opacity-50">Load more</button>}
      </div>
    </main>
  );
}
