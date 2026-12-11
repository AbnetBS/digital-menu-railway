"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Loader2, RefreshCw, ThumbsDown } from "lucide-react";
import { OVERTIME_TYPE_LABELS, type OvertimeType } from "@/lib/attendance";

/**
 * OVERTIME CONFIRMATION (owner, Dec 2026): every overtime the system detected
 * or a person typed is listed here, under Payroll, so the manager can see who
 * worked overtime and decide: CONFIRM (added to this month's payroll) or
 * DECLINE (kept in the history, never paid).
 *
 * It uses the same decision the Decide deductions screen uses, so a press here
 * and a press there are one and the same record.
 */

interface OtEvent {
  memberId: number;
  memberName: string;
  date: string;
  dateEc: string;
  type: string;
  minutes: number;
  measuredMinutes?: number;
  status: "pending" | "approved" | "denied";
  overtimeType?: string;
  label?: string;
  decidedBy?: string;
}

/** The overtime rows of one Ethiopian month, from the same decisions the Decide screen reads. */
async function fetchOvertime(period: string): Promise<OtEvent[]> {
  const res = await fetch(`/api/attendance/decisions?period=${encodeURIComponent(period)}`, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || "Could not load overtime");
  return ((body.events || []) as OtEvent[]).filter((e) => e.type === "overtime");
}

const RATES: OvertimeType[] = ["holiday", "free_week", "shift", "night_shift"];

export default function OvertimeConfirmPanel({
  period,
  onChanged,
}: {
  period: string;
  /** Called after a press, so the Payroll amounts reload. */
  onChanged: () => void;
}) {
  const [events, setEvents] = useState<OtEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [filter, setFilter] = useState<"waiting" | "all">("waiting");
  const [rate, setRate] = useState<Record<string, OvertimeType>>({});
  const [msg, setMsg] = useState("");
  const [bad, setBad] = useState(false);

  const reload = useCallback(async () => {
    const list = await fetchOvertime(period);
    setEvents(list);
  }, [period]);

  const refresh = async () => {
    setLoading(true);
    setBad(false);
    setMsg("");
    try {
      await reload();
    } catch (e) {
      setBad(true);
      setMsg(e instanceof Error ? e.message : "Could not load overtime");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchOvertime(period)
      .then((list) => {
        if (!cancelled) setEvents(list);
      })
      .catch((e) => {
        if (cancelled) return;
        setBad(true);
        setMsg(e instanceof Error ? e.message : "Could not load overtime");
      });
    return () => {
      cancelled = true;
    };
  }, [period]);

  const shown = useMemo(
    () => events.filter((e) => (filter === "waiting" ? e.status === "pending" : true)),
    [events, filter]
  );
  const waiting = events.filter((e) => e.status === "pending").length;

  const decide = async (e: OtEvent, decision: "deduct" | "dont_deduct") => {
    const key = `${e.memberId}|${e.date}`;
    setBusyKey(key);
    setMsg("");
    setBad(false);
    try {
      const res = await fetch("/api/attendance/decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          period,
          memberId: e.memberId,
          date: e.date,
          type: "overtime",
          decision,
          // The measured hours, as the Decide screen sends them.
          minutes: e.measuredMinutes || e.minutes,
          overtimeType: rate[key] || (e.overtimeType as OvertimeType) || "shift",
          measuredType: e.overtimeType || null,
          shiftLabel: e.label,
          reason: decision === "dont_deduct" ? "Declined on the Payroll screen" : "",
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Could not save the decision");
      setMsg(
        decision === "deduct"
          ? `${e.memberName}: overtime confirmed. It is in this month's payroll.`
          : `${e.memberName}: overtime declined. It is kept in the history, not paid.`
      );
      await reload();
      onChanged();
    } catch (err) {
      setBad(true);
      setMsg(err instanceof Error ? err.message : "Could not save the decision");
    } finally {
      setBusyKey("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#2C1B17] border border-[#C9A227]/30 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="font-bold text-amber-100">Overtime confirmation</h3>
          <span className="text-[11px] text-stone-400">
            {waiting} waiting. Confirm adds the hours to this month&apos;s payroll; decline keeps them in the history, not paid.
          </span>
          <div className="ml-auto flex gap-1 bg-[#1C120F] rounded-xl p-1">
            {(["waiting", "all"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-black ${
                  filter === f ? "bg-[#C9A227] text-[#21130f]" : "text-stone-300"
                }`}
              >
                {f === "waiting" ? `Waiting (${waiting})` : "All overtime"}
              </button>
            ))}
          </div>
          <button onClick={() => void refresh()} className="p-2 rounded-xl bg-white/10 text-amber-200" aria-label="Refresh">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </button>
        </div>
        {msg && <p className={`text-xs font-bold ${bad ? "text-rose-300" : "text-emerald-300"}`}>{msg}</p>}
      </div>

      {shown.length === 0 ? (
        <p className="text-center text-sm font-bold text-stone-400 py-8">
          {filter === "waiting" ? "No overtime is waiting for a decision this month." : "No overtime in this month."}
        </p>
      ) : (
        <div className="space-y-2">
          {shown.map((e) => {
            const key = `${e.memberId}|${e.date}`;
            const busy = busyKey === key;
            const pending = e.status === "pending";
            const hours = ((e.measuredMinutes || e.minutes) / 60).toFixed(2);
            return (
              <div
                key={key}
                className={`flex flex-col gap-2 sm:flex-row sm:items-center rounded-xl border px-3 py-2.5 ${
                  pending ? "border-stone-700 bg-[#241714]" : "border-stone-800 bg-[#1C120F]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-amber-100 break-words">
                    {e.memberName} · {hours} h
                  </p>
                  <p className="text-[11px] font-bold text-stone-400 break-words">
                    {e.dateEc} E.C. · {e.label || "Overtime"}
                    {!pending && ` · ${e.status === "approved" ? "Confirmed" : "Declined"}`}
                    {e.decidedBy ? ` · by ${e.decidedBy}` : ""}
                  </p>
                </div>
                {pending ? (
                  <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
                    <select
                      value={rate[key] || (e.overtimeType as OvertimeType) || "shift"}
                      onChange={(ev) => setRate((p) => ({ ...p, [key]: ev.target.value as OvertimeType }))}
                      aria-label="Which rate pays"
                      className="bg-[#1C120F] border border-stone-700 rounded-lg px-2 py-2 text-[11px] font-bold text-amber-100"
                    >
                      {RATES.map((r) => (
                        <option key={r} value={r}>
                          {OVERTIME_TYPE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => void decide(e, "deduct")}
                      disabled={busy}
                      className="flex flex-1 sm:flex-none items-center justify-center gap-1 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-[11px] font-black px-3 py-2 rounded-lg"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Confirm
                    </button>
                    <button
                      onClick={() => void decide(e, "dont_deduct")}
                      disabled={busy}
                      className="flex flex-1 sm:flex-none items-center justify-center gap-1 bg-stone-700 hover:bg-stone-600 disabled:opacity-50 text-white text-[11px] font-black px-3 py-2 rounded-lg"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" /> Decline
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
