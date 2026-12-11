"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { League, TrackedBet } from "@/lib/bets";

const units = (u: number) => `${u >= 0 ? "+" : "−"}${Math.abs(u).toFixed(2)}u`;

const pnlColor = (u: number | undefined) =>
  u === undefined
    ? "text-zinc-400"
    : u > 0
      ? "text-emerald-600 dark:text-emerald-400"
      : u < 0
        ? "text-red-600 dark:text-red-400"
        : "";

const fmtDate = (d: string, weekday = false) =>
  new Date(
    `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T12:00:00Z`,
  ).toLocaleDateString("en-US", {
    ...(weekday && { weekday: "short" }),
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

type Day = {
  date: string;
  pnl: number;
  graded: number;
  count: number;
};

export function BetTable({
  bets,
  league,
}: {
  bets: TrackedBet[];
  league: League;
}) {
  const days = useMemo<Day[]>(() => {
    const map = new Map<string, Day>();
    for (const b of bets) {
      const d = map.get(b.date) ?? {
        date: b.date,
        pnl: 0,
        graded: 0,
        count: 0,
      };
      d.count++;
      if (b.result) {
        d.graded++;
        d.pnl += b.profit ?? 0;
      }
      map.set(b.date, d);
    }
    // Newest first, matching the table order.
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [bets]);

  const [selected, setSelected] = useState<string | null>(days[0]?.date ?? null);

  const sorted = useMemo(
    () =>
      bets
        .filter((b) => selected === null || b.date === selected)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) ||
            a.startTime.localeCompare(b.startTime),
        ),
    [bets, selected],
  );

  return (
    <>
      <div className="mt-5 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]">
        <DayChip
          active={selected === null}
          onClick={() => setSelected(null)}
          label="All days"
          sub={() => `${bets.length} bets`}
        />
        {days.map((d) => (
          <DayChip
            key={d.date}
            active={selected === d.date}
            onClick={() => setSelected(d.date)}
            label={fmtDate(d.date, true)}
            sub={(active) =>
              d.graded === 0 ? (
                <span className={active ? "opacity-70" : "text-zinc-400"}>
                  Pending
                </span>
              ) : (
                <span
                  className={
                    active
                      ? d.pnl > 0
                        ? "text-emerald-300 dark:text-emerald-600"
                        : d.pnl < 0
                          ? "text-red-300 dark:text-red-600"
                          : ""
                      : pnlColor(d.pnl)
                  }
                >
                  {units(d.pnl)}
                  {d.graded < d.count && <span className="opacity-60">*</span>}
                </span>
              )
            }
          />
        ))}
      </div>

      <div className="mt-3 overflow-x-auto surface-3d rounded-2xl border border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-black/5 text-[10px] uppercase tracking-wide text-zinc-500 dark:border-white/10">
            <tr className="text-right">
              {selected === null && (
                <th className="px-5 py-3 text-left font-medium">Date</th>
              )}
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
                {selected === null && (
                  <td className="px-5 py-3 text-left text-zinc-500">
                    {fmtDate(b.date)}
                  </td>
                )}
                <td className="px-3 py-3 text-left">
                  <Link
                    href={`/${league.toLowerCase()}/${b.gameId}`}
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
                <td className={`px-5 py-3 font-mono ${pnlColor(b.profit)}`}>
                  {b.profit === undefined ? "—" : units(b.profit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function DayChip({
  active,
  onClick,
  label,
  sub,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  sub: (active: boolean) => ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex shrink-0 flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors ${
        active
          ? "border-zinc-900 bg-zinc-900 text-white shadow-md dark:border-white dark:bg-white dark:text-zinc-900"
          : "border-black/5 bg-white hover:border-black/20 dark:border-white/10 dark:bg-zinc-950 dark:hover:border-white/30"
      }`}
    >
      <span className="text-xs font-medium whitespace-nowrap">{label}</span>
      <span className="font-mono text-sm font-semibold tabular-nums whitespace-nowrap">
        {sub(active)}
      </span>
    </button>
  );
}
