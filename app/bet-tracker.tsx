import { connection } from "next/server";
import { BetTable } from "@/app/bet-table";
import {
  StorageNotConfigured,
  getAllBets,
  leagueOf,
  type League,
  type TrackedBet,
} from "@/lib/bets";

export async function Tracker({ league }: { league: League }) {
  await connection(); // always read the latest from storage
  let bets: TrackedBet[];
  try {
    bets = (await getAllBets()).filter((b) => leagueOf(b) === league);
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
      <div className="mb-3 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Bet tracker</h1>
        <span className="text-xs text-zinc-500">
          {league === "NBA"
            ? "Recorded daily at 6pm ET"
            : "Recorded Wednesdays · Value = spread gap ≥ 3 or total gap ≥ 5"}{" "}
          · 1 unit per bet
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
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
        <p className="mt-5 rounded-2xl border border-black/5 p-8 text-center text-sm text-zinc-500 dark:border-white/10">
          No bets recorded yet.{" "}
          {league === "NBA"
            ? "The first batch is saved at 6pm ET."
            : "The first batch is saved by the Wednesday prediction run."}
        </p>
      ) : (
        <BetTable bets={bets} league={league} />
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
      className={`rounded-2xl border p-4 ${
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
