"use client";

import Image from "next/image";
import { useState } from "react";

export type TeamElo = {
  team: string;
  home_elo: number;
  away_elo: number;
  front_elo: number;
  back_elo: number;
  games: number;
};

const COLUMNS = [
  { key: "home_elo", label: "Home" },
  { key: "away_elo", label: "Away" },
  { key: "front_elo", label: "Frontcourt" },
  { key: "back_elo", label: "Backcourt" },
] as const;

type SortKey = (typeof COLUMNS)[number]["key"] | "team";

export function EloTable({ rows }: { rows: TeamElo[] }) {
  const [sort, setSort] = useState<SortKey>("home_elo");
  const [asc, setAsc] = useState(false);

  const sorted = [...rows].sort((a, b) => {
    const d =
      sort === "team" ? a.team.localeCompare(b.team) : a[sort] - b[sort];
    return asc ? d : -d;
  });

  function pick(key: SortKey) {
    if (key === sort) setAsc(!asc);
    else {
      setSort(key);
      setAsc(key === "team");
    }
  }

  // Per-column range, so each cell can be shaded from weakest (red) to strongest (green).
  const range = Object.fromEntries(
    COLUMNS.map((c) => {
      const v = rows.map((r) => r[c.key]);
      return [c.key, [Math.min(...v), Math.max(...v)] as const];
    }),
  );
  function heat(key: (typeof COLUMNS)[number]["key"], value: number) {
    const [lo, hi] = range[key];
    const t = hi === lo ? 0.5 : (value - lo) / (hi - lo);
    return t >= 0.5
      ? `rgb(16 185 129 / ${((t - 0.5) * 0.4).toFixed(3)})`
      : `rgb(244 63 94 / ${((0.5 - t) * 0.3).toFixed(3)})`;
  }

  const arrow = (key: SortKey) => (key === sort ? (asc ? " ▲" : " ▼") : "");

  return (
    <div className="overflow-x-auto surface-3d rounded-2xl border border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950">
      <table className="w-full text-sm">
        <thead className="bg-black/[0.03] text-left text-xs uppercase tracking-wider text-zinc-500 dark:bg-white/5">
          <tr>
            <th className="px-4 py-3 font-medium">#</th>
            <th
              className="cursor-pointer select-none px-4 py-3 font-medium"
              onClick={() => pick("team")}
            >
              Team{arrow("team")}
            </th>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                className={`cursor-pointer select-none px-4 py-3 text-right font-medium ${
                  sort === c.key ? "text-foreground" : ""
                }`}
                onClick={() => pick(c.key)}
              >
                {c.label}
                {arrow(c.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr
              key={r.team}
              className="border-t border-black/5 transition-colors hover:bg-emerald-500/5 dark:border-white/10"
            >
              <td className="px-4 py-2 text-zinc-500">{i + 1}</td>
              <td className="px-4 py-2 font-medium">
                <span className="flex items-center gap-2.5">
                  <Image
                    src={`https://a.espncdn.com/i/teamlogos/nba/500/${r.team.toLowerCase()}.png`}
                    alt=""
                    width={24}
                    height={24}
                    className="h-6 w-6 object-contain"
                  />
                  {r.team}
                </span>
              </td>
              {COLUMNS.map((c) => (
                <td
                  key={c.key}
                  style={{ backgroundColor: heat(c.key, r[c.key]) }}
                  className={`px-4 py-2 text-right font-mono tabular-nums ${
                    sort === c.key ? "font-semibold" : ""
                  }`}
                >
                  {Math.round(r[c.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
