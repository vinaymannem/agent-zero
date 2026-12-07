import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";
import { getGameDetail, getGames, todayET } from "./nba";
import {
  finalProjection,
  unitProfit,
  valueAnalysis,
  type MarketValue,
} from "./projection";
import { loadSchedule, nflPicks, type NflWeekPredictions } from "./nfl-model";

const NFL_SEASON = 2026;

// ---------------------------------------------------------------------------
// Tracked bets: recorded daily at 6pm ET, graded after games go final.
// Stake is always 1 unit at the odds captured when recorded.
// ---------------------------------------------------------------------------

export type BetResult = "win" | "loss" | "push";

export type League = "NBA" | "NFL";

export type TrackedBet = {
  /** Missing on bets recorded before NFL tracking existed — those are NBA. */
  league?: League;
  id: string; // `${gameId}:${market}`
  date: string; // YYYYMMDD (ET)
  gameId: string;
  matchup: string; // "GS @ NO"
  startTime: string;
  market: MarketValue["market"];
  side: "home" | "away" | "over" | "under";
  line?: number;
  odds: number;
  label: string;
  verdict: "value" | "lean";
  modelProb: number;
  ev: number;
  projected: { away: number; home: number };
  recordedAt: string;
  final?: { away: number; home: number };
  result?: BetResult;
  profit?: number; // units
};

// --- storage --------------------------------------------------------------
// Upstash Redis on Vercel (env vars are added by the Vercel ↔ Upstash
// integration). Locally without those vars, falls back to .data/bets.json.

type Store = {
  getDay(date: string): Promise<TrackedBet[]>;
  setDay(date: string, bets: TrackedBet[]): Promise<void>;
  days(): Promise<string[]>;
};

function redisStore(): Store | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const redis = new Redis({ url, token });
  return {
    async getDay(date) {
      return (await redis.get<TrackedBet[]>(`bets:${date}`)) ?? [];
    },
    async setDay(date, bets) {
      await redis.set(`bets:${date}`, bets);
      await redis.sadd("bets:days", date);
    },
    async days() {
      return ((await redis.smembers("bets:days")) as string[]).sort().reverse();
    },
  };
}

const FILE = path.join(process.cwd(), ".data", "bets.json");

function fileStore(): Store {
  const read = async (): Promise<Record<string, TrackedBet[]>> => {
    try {
      return JSON.parse(await fs.readFile(FILE, "utf8"));
    } catch {
      return {};
    }
  };
  return {
    async getDay(date) {
      return (await read())[date] ?? [];
    },
    async setDay(date, bets) {
      const all = await read();
      all[date] = bets;
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(FILE, JSON.stringify(all, null, 2));
    },
    async days() {
      return Object.keys(await read())
        .sort()
        .reverse();
    },
  };
}

export class StorageNotConfigured extends Error {}

export function getStore(): Store {
  const redis = redisStore();
  if (redis) return redis;
  if (process.env.VERCEL) {
    throw new StorageNotConfigured(
      "No Redis configured. Add Upstash Redis to this project in the Vercel dashboard (Storage tab).",
    );
  }
  return fileStore();
}

// --- record ---------------------------------------------------------------

export type RecordSummary = {
  date: string;
  games: number;
  recorded: number;
  skipped: { gameId: string; reason: string }[];
};

/** Records every value/lean pick for today's not-yet-started games. Safe to re-run. */
export async function recordTodaysBets(): Promise<RecordSummary> {
  const store = getStore();
  const date = todayET();
  const games = await getGames(date);
  const existing = await store.getDay(date);
  const byId = new Map(existing.map((b) => [b.id, b]));
  const skipped: RecordSummary["skipped"] = [];
  const now = new Date().toISOString();

  for (const g of games) {
    if (g.state !== "pre") {
      skipped.push({ gameId: g.id, reason: "already started" });
      continue;
    }
    try {
      const game = await getGameDetail(g.id);
      if (!game?.lines) {
        skipped.push({ gameId: g.id, reason: "no lines" });
        continue;
      }
      const proj = await finalProjection(game);
      if (!proj) {
        skipped.push({ gameId: g.id, reason: "projection failed" });
        continue;
      }
      for (const m of valueAnalysis(game, proj, game.lines)) {
        if (m.verdict === "none") continue;
        const id = `${g.id}:${m.market}`;
        if (byId.has(id)) continue; // keep the first recorded price
        byId.set(id, {
          league: "NBA",
          id,
          date,
          gameId: g.id,
          matchup: `${game.away.abbr} @ ${game.home.abbr}`,
          startTime: game.startTime,
          market: m.market,
          side: m.best.side,
          line: m.best.line,
          odds: m.best.odds,
          label: m.best.label,
          verdict: m.verdict,
          modelProb: m.best.modelProb,
          ev: m.best.ev,
          projected: { away: proj.away, home: proj.home },
          recordedAt: now,
        });
      }
    } catch (e) {
      skipped.push({
        gameId: g.id,
        reason: e instanceof Error ? e.message : "error",
      });
    }
  }

  const bets = [...byId.values()];
  await store.setDay(date, bets);
  return {
    date,
    games: games.length,
    recorded: bets.length - existing.length,
    skipped,
  };
}

// --- grade ----------------------------------------------------------------

export function gradeBet(
  bet: TrackedBet,
  final: { away: number; home: number },
): TrackedBet {
  const margin = final.home - final.away;
  const total = final.home + final.away;
  let score: number; // > 0 win, < 0 loss, 0 push
  if (bet.market === "Spread") {
    const sideMargin = bet.side === "home" ? margin : -margin;
    score = sideMargin + (bet.line ?? 0);
  } else if (bet.market === "Total") {
    score =
      bet.side === "over" ? total - (bet.line ?? 0) : (bet.line ?? 0) - total;
  } else {
    score = bet.side === "home" ? margin : -margin;
  }
  const result: BetResult = score > 0 ? "win" : score < 0 ? "loss" : "push";
  const profit =
    result === "win" ? unitProfit(bet.odds) : result === "loss" ? -1 : 0;
  return { ...bet, final, result, profit };
}

/** Grades ungraded bets from the last `lookbackDays` whose games are final. */
export async function gradeOpenBets(lookbackDays = 14) {
  const store = getStore();
  const days = (await store.days()).slice(0, lookbackDays);
  let graded = 0;
  let open = 0;
  for (const date of days) {
    const bets = await store.getDay(date);
    if (bets.every((b) => b.result)) continue;
    // NBA: one scoreboard call per day gives every final score.
    // NFL: nflverse's schedule has every final, keyed by ESPN id.
    const open_ = bets.filter((b) => !b.result);
    const finals = new Map<string, { away: number; home: number }>();
    if (open_.some((b) => b.league === "NFL")) {
      nflFinals ??= loadNflFinals();
      for (const [id, f] of await nflFinals) finals.set(id, f);
    }
    if (open_.some((b) => (b.league ?? "NBA") === "NBA")) {
      for (const g of await getGames(date)) {
        if (
          g.state === "post" &&
          g.home.score !== undefined &&
          g.away.score !== undefined
        )
          finals.set(g.id, { away: g.away.score, home: g.home.score });
      }
    }
    let changed = false;
    const next = bets.map((b) => {
      if (b.result) return b;
      const f = finals.get(b.gameId);
      if (!f) {
        open++;
        return b;
      }
      graded++;
      changed = true;
      return gradeBet(b, f);
    });
    if (changed) await store.setDay(date, next);
  }
  nflFinals = undefined; // refetch next run
  return { graded, open };
}

let nflFinals: Promise<Map<string, { away: number; home: number }>> | undefined;

async function loadNflFinals() {
  const sched = await loadSchedule(NFL_SEASON);
  return new Map(
    sched
      .filter(
        (g) =>
          g.homeScore !== null && g.awayScore !== null && g.result !== null,
      )
      .map((g) => [g.espnId, { away: g.awayScore!, home: g.homeScore! }]),
  );
}

/**
 * Records the NFL model's spread and total picks for a week (run by the Wednesday
 * job, at the schedule's current lines). Value = spread gap ≥ 3 / total gap ≥ 5;
 * anything smaller is a Lean. Games that already have a result are skipped, and a
 * pick already recorded keeps its first price.
 */
export async function recordNflBets(preds: NflWeekPredictions) {
  const store = getStore();
  const now = new Date().toISOString();
  const byDate = new Map<string, TrackedBet[]>();
  for (const g of preds.games) {
    if (g.played) continue;
    const date = g.gameday.replaceAll("-", "");
    for (const pick of nflPicks(g)) {
      const list = byDate.get(date) ?? [];
      list.push({
        league: "NFL",
        id: `${g.espnId}:${pick.market}`,
        date,
        gameId: g.espnId,
        matchup: `${g.away.team} @ ${g.home.team}`,
        startTime: g.gameday,
        market: pick.market,
        side: pick.side,
        line: pick.line,
        odds: pick.odds,
        label: pick.label,
        verdict: pick.verdict,
        modelProb: pick.modelProb,
        ev: pick.modelProb * unitProfit(pick.odds) - (1 - pick.modelProb),
        projected: { away: g.away.points, home: g.home.points },
        recordedAt: now,
      });
      byDate.set(date, list);
    }
  }
  let recorded = 0;
  for (const [date, bets] of byDate) {
    const existing = await store.getDay(date);
    const ids = new Set(existing.map((b) => b.id));
    const fresh = bets.filter((b) => !ids.has(b.id));
    if (fresh.length) await store.setDay(date, [...existing, ...fresh]);
    recorded += fresh.length;
  }
  return { recorded };
}

// --- read -----------------------------------------------------------------

export const leagueOf = (b: TrackedBet): League => b.league ?? "NBA";

export async function getAllBets(): Promise<TrackedBet[]> {
  const store = getStore();
  const days = await store.days();
  return (await Promise.all(days.map((d) => store.getDay(d)))).flat();
}
