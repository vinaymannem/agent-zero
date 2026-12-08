import type { Metadata } from "next";
import { promises as fs } from "node:fs";
import path from "node:path";
import { cacheLife } from "next/cache";
import { NbaTabs } from "../nba-tabs";
import { EloTable, type TeamElo } from "./elo-table";

export const metadata: Metadata = { title: "NBA Elo · agent/zero" };

type EloFile = {
  teams: Record<string, Omit<TeamElo, "team">>;
  games_processed?: number;
  last_date?: string;
};

async function loadElo(): Promise<EloFile | null> {
  "use cache";
  cacheLife("hours");
  try {
    const file = path.join(process.cwd(), "data", "nba_elo.json");
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

export default async function EloPage() {
  const data = await loadElo();
  const rows: TeamElo[] = data
    ? Object.entries(data.teams).map(([team, t]) => ({ team, ...t }))
    : [];

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">
      <NbaTabs />
      {rows.length === 0 ? (
        <p className="rounded-lg border border-black/10 p-4 text-sm text-zinc-500 dark:border-white/10">
          No Elo data yet. Run <code>python nba_model/nba_elo.py</code>.
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-zinc-500">
            {rows.length} teams · {data?.games_processed ?? 0} games through{" "}
            {data?.last_date}. Click a column to sort.
          </p>
          <EloTable rows={rows} />
        </>
      )}
    </main>
  );
}
