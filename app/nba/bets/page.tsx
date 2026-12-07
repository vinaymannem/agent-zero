import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { StorageNotConfigured, getAllBets, type TrackedBet } from "@/lib/bets";
import { NbaTabs } from "../nba-tabs";

export const metadata: Metadata = { title: "Bet tracker · agent/zero" };

export default function BetsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <NbaTabs />
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        }
      >
        <Tracker />
      </Suspense>
    </main>
  );
}

async function Tracker() {
  await connection(); // always read the latest from storage
  let bets: TrackedBet[];
  try {
    bets = await getAllBets();
  } catch (e) {
    return (
      <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
        {e instanceof StorageNotConfigured
          ? e.message
          : "Couldn't load tracked bets."}
      </p>
    );
  }

  return (
    <>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Bet tracker</h1>
        <span className="text-xs text-zinc-500">
          Recorded daily at 6pm ET · 1 unit per bet
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Summary
          title="Value bets"
          bets={bets.filter((b) => b.verdict === "value")}
          accent
        />
        <Summary
          title="Lean bets"
          bets={bets.filter((b) => b.verdict === "lean")}
        />
        <Summary title="All bets" bets={bets} />
      </div>

      {bets.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-black/5 p-8 text-center text-sm text-zinc-500 dark:border-white/10">
          No bets recorded yet. The first batch is saved at 6pm ET.
        </p>
      ) : (
        <BetTable bets={bets} />
      )}
    </>
  );
}

function stats(bets: TrackedBet[]) {
  const graded = bets.filter((b) => b.result);
  const w = graded.filter((b) => b.result === "win").length;
  const l = graded.filter((b) => b.result === "loss").length;
  const p = graded.filter((b) => b.result === "push").length;
  const pnl = graded.reduce((n, b) => n + (b.profit ?? 0), 0);
  return {
    w,
    l,
    p,
    pnl,
    roi: graded.length ? pnl / graded.length : null,
    open: bets.length - graded.length,
  };
}

const units = (u: number) => `${u >= 0 ? "+" : "−"}${Math.abs(u).toFixed(2)}u`;

function Summary({
  title,
  bets,
  accent,
}: {
  title: string;
  bets: TrackedBet[];
  accent?: boolean;
}) {
  const s = stats(bets);
  return (
    <div
      className={`rounded-2xl border p-5 ${
        accent
          ? "border-emerald-500/30 bg-emerald-500/10"
          : "border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950"
      }`}
    >
      <div className="text-xs uppercase tracking-wide text-zinc-500">
        {title}
      </div>
      <div
        className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${
          s.pnl > 0
            ? "text-emerald-600 dark:text-emerald-400"
            : s.pnl < 0
              ? "text-red-600 dark:text-red-400"
              : ""
        }`}
      >
        {units(s.pnl)}
      </div>
      <div className="mt-1 text-sm text-zinc-500">
        {s.w}-{s.l}
        {s.p ? `-${s.p}` : ""}
        {s.roi !== null && ` · ROI ${(s.roi * 100).toFixed(1)}%`}
        {s.open > 0 && ` · ${s.open} pending`}
      </div>
    </div>
  );
}

function BetTable({ bets }: { bets: TrackedBet[] }) {
  const sorted = [...bets].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || a.startTime.localeCompare(b.startTime),
  );
  const fmtDate = (d: string) =>
    new Date(
      `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T12:00:00Z`,
    ).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return (
    <div className="mt-8 overflow-x-auto rounded-2xl border border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="border-b border-black/5 text-[10px] uppercase tracking-wide text-zinc-500 dark:border-white/10">
          <tr className="text-right">
            <th className="px-5 py-3 text-left font-medium">Date</th>
            <th className="px-3 py-3 text-left font-medium">Game</th>
            <th className="px-3 py-3 text-left font-medium">Pick</th>
            <th className="px-3 py-3 text-left font-medium">Type</th>
            <th className="px-3 py-3 font-medium">EV / $1</th>
            <th className="px-3 py-3 font-medium">Final</th>
            <th className="px-3 py-3 font-medium">Result</th>
            <th className="px-5 py-3 font-medium">P&amp;L</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5 dark:divide-white/10">
          {sorted.map((b) => (
            <tr key={`${b.date}:${b.id}`} className="text-right tabular-nums">
              <td className="px-5 py-3 text-left text-zinc-500">
                {fmtDate(b.date)}
              </td>
              <td className="px-3 py-3 text-left">
                <Link
                  href={`/nba/${b.gameId}/value`}
                  className="hover:underline"
                >
                  {b.matchup}
                </Link>
              </td>
              <td className="px-3 py-3 text-left">
                <span className="font-medium">{b.label}</span>
                <span className="ml-1.5 font-mono text-xs text-zinc-500">
                  {b.odds > 0 ? `+${b.odds}` : b.odds}
                </span>
              </td>
              <td className="px-3 py-3 text-left">
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    b.verdict === "value"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {b.verdict}
                </span>
              </td>
              <td className="px-3 py-3 font-mono">
                {(b.ev >= 0 ? "+" : "") + b.ev.toFixed(3)}
              </td>
              <td className="px-3 py-3 font-mono text-zinc-500">
                {b.final ? `${b.final.away}–${b.final.home}` : "—"}
              </td>
              <td className="px-3 py-3 capitalize">
                {b.result ?? <span className="text-zinc-400">Pending</span>}
              </td>
              <td
                className={`px-5 py-3 font-mono ${
                  b.profit === undefined
                    ? "text-zinc-400"
                    : b.profit > 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : b.profit < 0
                        ? "text-red-600 dark:text-red-400"
                        : ""
                }`}
              >
                {b.profit === undefined ? "—" : units(b.profit)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
