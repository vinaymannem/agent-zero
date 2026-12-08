import { promises as fs } from "node:fs";
import path from "node:path";
import { cacheLife } from "next/cache";

export type TeamElo = {
  home_elo: number;
  away_elo: number;
  front_elo: number;
  back_elo: number;
  games: number;
};

/** Ratings by ESPN team abbreviation, from data/nba_elo.json (refreshed daily by GitHub Actions). */
export async function getEloTeams(): Promise<Record<string, TeamElo>> {
  "use cache";
  cacheLife("hours");
  try {
    const file = path.join(process.cwd(), "data", "nba_elo.json");
    return JSON.parse(await fs.readFile(file, "utf8")).teams ?? {};
  } catch {
    return {};
  }
}

export type GameElo = { home: TeamElo; away: TeamElo };

export function gameElo(
  teams: Record<string, TeamElo>,
  homeAbbr: string,
  awayAbbr: string,
): GameElo | undefined {
  const home = teams[homeAbbr];
  const away = teams[awayAbbr];
  return home && away ? { home, away } : undefined;
}

const expected = (diff: number) => 1 / (1 + 10 ** (-diff / 400));

/** Same blend as nba_model/nba_elo.py: 50% venue, 25% frontcourt, 25% backcourt, plus half the home edge. */
export function eloHomeWinProb({ home, away }: GameElo): number {
  const diff =
    0.5 * (home.home_elo - away.away_elo) +
    0.25 * (home.front_elo - away.front_elo) +
    0.25 * (home.back_elo - away.back_elo) +
    35;
  return expected(diff);
}
