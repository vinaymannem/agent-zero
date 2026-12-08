import { cacheLife } from "next/cache";
import { PERIOD_QUARTERS, type Period } from "./period";

// ESPN's public (unofficial, keyless) scoreboard endpoint. Includes DraftKings lines.
const SCOREBOARD_URL =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";

// ---------------------------------------------------------------------------
// ESPN fetch: caps concurrent requests and retries transient failures, since
// a cold game page fans out to dozens of box scores and season logs.
// ---------------------------------------------------------------------------

const MAX_CONCURRENT = 8;
let active = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export async function espnFetch(url: string, attempts = 3): Promise<Response> {
  for (let i = 1; ; i++) {
    try {
      const res = await withSlot(() =>
        fetch(url, { signal: AbortSignal.timeout(20_000) }),
      );
      if (res.status < 500 && res.status !== 429) return res;
      if (i >= attempts) return res;
    } catch (e) {
      if (i >= attempts) throw e;
    }
    await new Promise((r) => setTimeout(r, 300 * 2 ** (i - 1)));
  }
}

export type GameState = "pre" | "in" | "post";

export { PERIODS, parsePeriod, type Period } from "./period";

export type Team = {
  abbr: string;
  name: string;
  logo?: string;
  record?: string;
  score?: number;
};

export type Odds = {
  provider: string;
  spread?: {
    home?: string;
    away?: string;
    homeOdds?: string;
    awayOdds?: string;
  };
  total?: { line?: number; overOdds?: string; underOdds?: string };
  moneyline?: { home?: string; away?: string };
};

export type Game = {
  id: string;
  startTime: string; // ISO
  state: GameState;
  statusText: string;
  venue?: string;
  broadcasts: string[];
  home: Team;
  away: Team;
  odds?: Odds;
};

/** Today's date (YYYYMMDD) in US Eastern time — the NBA's schedule day. */
export function todayET(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts.replaceAll("-", "");
}

export async function getGames(date: string): Promise<Game[]> {
  "use cache";
  // Scores and lines move often; refresh roughly every minute.
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });

  const res = await espnFetch(`${SCOREBOARD_URL}?dates=${date}`);
  if (!res.ok) throw new Error(`ESPN scoreboard returned ${res.status}`);
  return parseScoreboard(await res.json());
}

/** Maps an ESPN scoreboard response (any league) to games with teams, status and lines. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseScoreboard(data: any): Game[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data.events ?? []).map((e: any): Game => {
    const c = e.competitions?.[0] ?? {};
    const team = (side: "home" | "away"): Team => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const t = c.competitors?.find((x: any) => x.homeAway === side) ?? {};
      return {
        abbr: t.team?.abbreviation ?? "TBD",
        name: t.team?.displayName ?? "TBD",
        logo: t.team?.logo,
        record: t.records?.find((r: { type: string }) => r.type === "total")
          ?.summary,
        score:
          t.score !== undefined && t.score !== "" ? Number(t.score) : undefined,
      };
    };

    const o = c.odds?.[0];
    const odds: Odds | undefined = o
      ? {
          provider: o.provider?.displayName ?? o.provider?.name ?? "Sportsbook",
          spread: {
            home: o.pointSpread?.home?.close?.line,
            away: o.pointSpread?.away?.close?.line,
            homeOdds: o.pointSpread?.home?.close?.odds,
            awayOdds: o.pointSpread?.away?.close?.odds,
          },
          total: {
            line: o.overUnder,
            overOdds: o.total?.over?.close?.odds,
            underOdds: o.total?.under?.close?.odds,
          },
          moneyline: {
            home: o.moneyline?.home?.close?.odds,
            away: o.moneyline?.away?.close?.odds,
          },
        }
      : undefined;

    return {
      id: e.id,
      startTime: e.date,
      state: e.status?.type?.state ?? "pre",
      statusText: e.status?.type?.shortDetail ?? "",
      venue: c.venue?.fullName,
      broadcasts: (c.broadcasts ?? []).flatMap(
        (b: { names?: string[] }) => b.names ?? [],
      ),
      home: team("home"),
      away: team("away"),
      odds,
    };
  });
}

// ---------------------------------------------------------------------------
// Game detail: injuries + projected starting lineups
// ---------------------------------------------------------------------------

const SUMMARY_URL =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary";
const TEAM_URL =
  "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams";

const POSITIONS = ["pg", "sg", "sf", "pf", "c"] as const;

export type Injury = {
  playerId: string;
  name: string;
  position?: string;
  status: string; // "Out", "Day-To-Day", ...
  designation?: string; // fantasy tag: "OUT", "GTD", ...
  detail?: string; // body part
  returnDate?: string;
  /**
   * Whether we treat the player as ruled out. ESPN often leaves a stale "Out"
   * status after the player is upgraded, so an "Out" listing whose fantasy tag
   * says GTD, or whose return date is on/before game day, counts as not out.
   */
  out: boolean;
};

export type Starter = {
  position: string; // PG, SG, ...
  playerId?: string;
  name: string;
  injury?: Injury; // set when the projected starter is questionable / GTD
  replaces?: { name: string; injury?: Injury }; // depth-chart starter who is out
};

export type TeamDetail = Team & {
  id: string;
  side: "home" | "away";
  lineup: Starter[];
  injuries: Injury[];
};

export type GameDetail = {
  id: string;
  startTime: string;
  state: GameState;
  statusText: string;
  venue?: string;
  away: TeamDetail;
  home: TeamDetail;
  lines?: GameLines;
};

/** Current sportsbook lines (American odds), from ESPN's pickcenter. */
export type GameLines = {
  provider: string;
  /** Home team's spread, e.g. +3.5 means home gets 3.5 points. */
  homeSpread?: number;
  homeSpreadOdds?: number;
  awaySpreadOdds?: number;
  total?: number;
  overOdds?: number;
  underOdds?: number;
  homeMoneyline?: number;
  awayMoneyline?: number;
};

const num = (v: unknown): number | undefined => {
  const n =
    typeof v === "number"
      ? v
      : parseFloat(String(v ?? "").replace(/^[ou]/, ""));
  return Number.isFinite(n) ? n : undefined;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseLines(pc: any): GameLines | undefined {
  if (!pc) return undefined;
  return {
    provider: pc.provider?.name ?? "Sportsbook",
    homeSpread: num(pc.pointSpread?.home?.close?.line),
    homeSpreadOdds: num(
      pc.pointSpread?.home?.close?.odds ?? pc.homeTeamOdds?.spreadOdds,
    ),
    awaySpreadOdds: num(
      pc.pointSpread?.away?.close?.odds ?? pc.awayTeamOdds?.spreadOdds,
    ),
    total: num(pc.overUnder ?? pc.total?.over?.close?.line),
    overOdds: num(pc.total?.over?.close?.odds ?? pc.overOdds),
    underOdds: num(pc.total?.under?.close?.odds ?? pc.underOdds),
    homeMoneyline: num(
      pc.moneyline?.home?.close?.odds ?? pc.homeTeamOdds?.moneyLine,
    ),
    awayMoneyline: num(
      pc.moneyline?.away?.close?.odds ?? pc.awayTeamOdds?.moneyLine,
    ),
  };
}

export function isOut(i?: Injury) {
  return i?.out ?? false;
}

/** YYYY-MM-DD of an ISO timestamp in US Eastern (the NBA's schedule date). */
function easternDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(new Date(iso));
}

function resolveOut(
  status: string,
  designation: string | undefined,
  returnDate: string | undefined,
  gameDate: string | undefined,
) {
  if (status !== "Out") return false;
  if (designation && designation !== "OUT") return false;
  if (returnDate && gameDate && returnDate.slice(0, 10) <= gameDate)
    return false;
  return true;
}

type DepthAthlete = { id: string; displayName: string };

async function getDepthChart(
  teamId: string,
): Promise<Record<string, DepthAthlete[]>> {
  "use cache";
  cacheLife("hours");
  const res = await espnFetch(`${TEAM_URL}/${teamId}/depthcharts`);
  if (!res.ok) throw new Error(`ESPN depth chart returned ${res.status}`);
  const data = await res.json();
  const positions = data.depthchart?.[0]?.positions ?? {};
  return Object.fromEntries(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Object.entries(positions).map(([pos, v]: [string, any]) => [
      pos,
      v.athletes ?? [],
    ]),
  );
}

/**
 * Projects a starting five: for each position take the highest player on the
 * depth chart who isn't ruled out and isn't already starting elsewhere.
 */
function projectLineup(
  depth: Record<string, DepthAthlete[]>,
  injuries: Injury[],
): Starter[] {
  const byId = new Map(injuries.map((i) => [i.playerId, i]));
  const used = new Set<string>();

  return POSITIONS.map((pos) => {
    const list = depth[pos] ?? [];
    const pick = list.find((a) => !used.has(a.id) && !isOut(byId.get(a.id)));
    const original = list[0];
    if (!pick) return { position: pos.toUpperCase(), name: "TBD" };
    used.add(pick.id);

    const origInjury = original ? byId.get(original.id) : undefined;
    return {
      position: pos.toUpperCase(),
      playerId: pick.id,
      name: pick.displayName,
      injury: byId.get(pick.id),
      replaces:
        original && original.id !== pick.id && isOut(origInjury)
          ? { name: original.displayName, injury: origInjury }
          : undefined,
    };
  });
}

export async function getGameDetail(
  eventId: string,
): Promise<GameDetail | null> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });

  const res = await espnFetch(
    `${SUMMARY_URL}?event=${encodeURIComponent(eventId)}`,
  );
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`ESPN summary returned ${res.status}`);
  const data = await res.json();
  const comp = data.header?.competitions?.[0];
  if (!comp) return null;

  const gameDate = comp.date ? easternDate(comp.date) : undefined;
  const injuriesByTeam = new Map<string, Injury[]>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (data.injuries ?? []).map((t: any) => [
      t.team?.id,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (t.injuries ?? []).map((i: any): Injury => {
        const designation = i.details?.fantasyStatus?.abbreviation;
        const returnDate = i.details?.returnDate;
        return {
          playerId: i.athlete?.id,
          name: i.athlete?.displayName,
          position: i.athlete?.position?.abbreviation,
          status: i.status,
          designation,
          detail: i.details?.type,
          returnDate,
          out: resolveOut(i.status, designation, returnDate, gameDate),
        };
      }),
    ]),
  );

  const build = async (side: "home" | "away"): Promise<TeamDetail> => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = comp.competitors.find((x: any) => x.homeAway === side);
    const id: string = c.team.id;
    const injuries = injuriesByTeam.get(id) ?? [];
    const depth = await getDepthChart(id);
    return {
      id,
      side,
      abbr: c.team.abbreviation,
      name: c.team.displayName,
      logo: c.team.logos?.find(
        (l: { rel: string[] }) =>
          l.rel.includes("scoreboard") && !l.rel.includes("dark"),
      )?.href,
      record: c.record?.find((r: { type: string }) => r.type === "total")
        ?.summary,
      score:
        c.score !== undefined && c.score !== "" ? Number(c.score) : undefined,
      lineup: projectLineup(depth, injuries),
      injuries,
    };
  };

  const [away, home] = await Promise.all([build("away"), build("home")]);
  return {
    id: eventId,
    startTime: comp.date,
    state: comp.status?.type?.state ?? "pre",
    statusText: comp.status?.type?.shortDetail ?? "",
    venue: data.gameInfo?.venue?.fullName,
    away,
    home,
    lines: parseLines(data.pickcenter?.[0]),
  };
}

// ---------------------------------------------------------------------------
// Player scoring: this season + history vs. a specific opponent
// ---------------------------------------------------------------------------
//
// Uses ESPN's per-season "splits" (regular season, totals). We tried per-game
// logs for finer-grained recency weighting, but ESPN's older game logs are
// missing whole matchups, so season totals are the reliable source.

const SPLITS_URL =
  "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes";

// Franchises whose ESPN abbreviation changed (relocations / renames).
const ABBR_ALIASES: Record<string, string[]> = {
  BKN: ["NJ"],
  NO: ["NOH", "NOK"],
  OKC: ["SEA"],
};

/** Each season back counts this fraction of the one after it (0.5 = 1-season half-life). */
export const SEASON_DECAY = 0.5;

type Totals = { gp: number; pts: number };

type SplitsResponse = {
  labels?: string[];
  filters?: { name: string; options?: { value: string }[] }[];
  splitCategories?: {
    name: string;
    splits?: {
      displayName?: string;
      abbreviation?: string;
      stats?: string[];
    }[];
  }[];
};

async function fetchSplits(
  athleteId: string,
  season?: string,
): Promise<SplitsResponse> {
  const qs = new URLSearchParams({ category: "total" });
  if (season) qs.set("season", season);
  const res = await espnFetch(`${SPLITS_URL}/${athleteId}/splits?${qs}`);
  if (!res.ok) throw new Error(`ESPN splits returned ${res.status}`);
  return res.json();
}

function totals(
  data: SplitsResponse,
  category: string,
  match: (s: { displayName?: string; abbreviation?: string }) => boolean,
): Totals {
  const labels = data.labels ?? [];
  const gpIdx = labels.indexOf("GP");
  const ptsIdx = labels.indexOf("PTS");
  return (data.splitCategories?.find((c) => c.name === category)?.splits ?? [])
    .filter(match)
    .reduce(
      (acc, s) => ({
        gp: acc.gp + (Number(s.stats?.[gpIdx]) || 0),
        pts: acc.pts + (Number(s.stats?.[ptsIdx]) || 0),
      }),
      { gp: 0, pts: 0 },
    );
}

function vsOpponent(data: SplitsResponse, oppAbbr: string): Totals {
  const abbrs = new Set(
    [oppAbbr, ...(ABBR_ALIASES[oppAbbr] ?? [])].map((a) => `vs ${a}`),
  );
  return totals(
    data,
    "byOpponent",
    (s) => !!s.abbreviation && abbrs.has(s.abbreviation),
  );
}

/** A completed season never changes, so cache it indefinitely. */
async function getPastSeasonVsOpp(
  athleteId: string,
  season: string,
  oppAbbr: string,
): Promise<Totals> {
  "use cache";
  cacheLife("max");
  return vsOpponent(await fetchSplits(athleteId, season), oppAbbr);
}

export type PlayerScoring = {
  /** Points per game this regular season. */
  seasonPpg: number | null;
  seasonGp: number;
  /** Games vs. the opponent, all seasons. */
  gp: number;
  /** PPG vs. the opponent, each season weighted SEASON_DECAY^(seasons ago). */
  ppg: number | null;
  /** Plain career PPG vs. the opponent, for comparison. */
  careerPpg: number | null;
};

export async function getPlayerScoring(
  athleteId: string,
  oppAbbr: string,
): Promise<PlayerScoring> {
  "use cache";
  cacheLife("hours");

  // The current-season response also lists every season the player has data for.
  const current = await fetchSplits(athleteId);
  const seasons =
    current.filters
      ?.find((f) => f.name === "season")
      ?.options?.map((o) => o.value) ?? [];
  const thisSeason = Number(seasons[0]);
  const past = seasons.slice(1); // seasons[0] is the current season, already fetched

  const season = totals(
    current,
    "split",
    (s) => s.displayName === "All Splits",
  );
  const bySeason = [
    { season: thisSeason, ...vsOpponent(current, oppAbbr) },
    ...(await Promise.all(
      past.map(async (s) => ({
        season: Number(s),
        ...(await getPastSeasonVsOpp(athleteId, s, oppAbbr)),
      })),
    )),
  ];

  let gp = 0,
    pts = 0,
    wGp = 0,
    wPts = 0;
  for (const r of bySeason) {
    const w = SEASON_DECAY ** (thisSeason - r.season);
    gp += r.gp;
    pts += r.pts;
    wGp += w * r.gp;
    wPts += w * r.pts;
  }
  return {
    seasonPpg: season.gp ? season.pts / season.gp : null,
    seasonGp: season.gp,
    gp,
    ppg: wGp ? wPts / wGp : null,
    careerPpg: gp ? pts / gp : null,
  };
}

// ---------------------------------------------------------------------------
// Bench scoring (season-to-date, split by home / road)
// ---------------------------------------------------------------------------

type ScheduledGame = { id: string; side: "home" | "away" };

/** This regular season's completed games for a team. */
async function getCompletedGames(teamId: string): Promise<ScheduledGame[]> {
  "use cache";
  cacheLife("hours");
  const res = await espnFetch(`${TEAM_URL}/${teamId}/schedule`);
  if (!res.ok) throw new Error(`ESPN schedule returned ${res.status}`);
  const data = await res.json();
  return (
    (data.events ?? [])
      .filter(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (e: any) =>
          e.seasonType?.type === 2 &&
          e.competitions?.[0]?.status?.type?.completed,
      )
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((e: any): ScheduledGame => {
        const me = e.competitions[0].competitors.find(
          (c: { id?: string; team?: { id: string } }) =>
            (c.team?.id ?? c.id) === teamId,
        );
        return { id: e.id, side: me?.homeAway };
      })
      .filter((g: ScheduledGame) => g.side === "home" || g.side === "away")
  );
}

type BoxPlayer = {
  id?: string;
  pts: number;
  /**
   * Points by period from play-by-play (index 0 = Q1, 4+ = overtime).
   * Absent when ESPN has no play-by-play for the game.
   */
  byPeriod?: number[];
  pos?: string;
  starter: boolean;
};

/** A player's points in the given period, or null if the game has no play-by-play. */
function periodPoints(p: BoxPlayer, period: Period): number | null {
  if (period === "full") return p.pts;
  if (!p.byPeriod) return null;
  return p.byPeriod
    .slice(0, PERIOD_QUARTERS[period])
    .reduce((a, b) => a + b, 0);
}

/** Per-team player lines from one finished game, keyed by team id. */
async function getBoxScore(
  eventId: string,
): Promise<Record<string, BoxPlayer[]>> {
  "use cache";
  cacheLife("max"); // finished box scores don't change
  const res = await espnFetch(`${SUMMARY_URL}?event=${eventId}`);
  if (!res.ok) throw new Error(`ESPN summary returned ${res.status}`);
  const data = await res.json();

  // Scorer is the first participant on a scoring play; this matches box-score PTS.
  const scoring: Record<string, number[]> | null = data.plays?.length
    ? {}
    : null;
  for (const play of data.plays ?? []) {
    const id = play.participants?.[0]?.athlete?.id;
    const q = Number(play.period?.number);
    if (!play.scoringPlay || !id || !(q >= 1) || !scoring) continue;
    const row = (scoring[id] ??= [0, 0, 0, 0]);
    row[q - 1] = (row[q - 1] ?? 0) + (Number(play.scoreValue) || 0);
  }

  const out: Record<string, BoxPlayer[]> = {};
  for (const team of data.boxscore?.players ?? []) {
    const stats = team.statistics?.[0];
    const ptsIdx: number = (stats?.names ?? stats?.labels ?? []).indexOf("PTS");
    if (!team.team?.id || !stats || ptsIdx < 0) continue;
    out[team.team.id] = (stats.athletes ?? []).map(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (a: any): BoxPlayer => {
        const id: string | undefined = a.athlete?.id;
        return {
          id,
          pts: Number(a.stats?.[ptsIdx]) || 0,
          byPeriod: scoring ? (id && scoring[id]) || [0, 0, 0, 0] : undefined,
          pos: a.athlete?.position?.abbreviation,
          starter: !!a.starter,
        };
      },
    );
  }
  return out;
}

/** Points scored by a team's non-starters in one finished game and period. */
async function getBenchPoints(
  eventId: string,
  teamId: string,
  period: Period,
): Promise<number | null> {
  const players = (await getBoxScore(eventId))[teamId];
  if (!players) return null;
  let sum = 0;
  for (const p of players) {
    if (p.starter) continue;
    const pts = periodPoints(p, period);
    if (pts === null) return null;
    sum += pts;
  }
  return sum;
}

export type BenchStats = {
  side: "home" | "away";
  games: number;
  ppg: number | null;
};

/** Bench points per game (in the period) this season in the team's home or road games. */
export async function getBenchPpg(
  teamId: string,
  side: "home" | "away",
  period: Period = "full",
): Promise<BenchStats> {
  "use cache";
  cacheLife("hours");
  const games = (await getCompletedGames(teamId)).filter(
    (g) => g.side === side,
  );
  const points = (
    await Promise.all(games.map((g) => getBenchPoints(g.id, teamId, period)))
  ).filter((p): p is number => p !== null);
  return {
    side,
    games: points.length,
    ppg: points.length
      ? points.reduce((a, b) => a + b, 0) / points.length
      : null,
  };
}

/**
 * Blend: mean of this season's PPG and the weighted PPG vs. the opponent.
 * If one is missing (e.g. never faced them), falls back to the other.
 */
export function blendPpg(s: PlayerScoring): {
  value: number | null;
  sources: number;
} {
  const parts = [s.seasonPpg, s.ppg].filter((v): v is number => v !== null);
  return {
    value: parts.length
      ? parts.reduce((a, b) => a + b, 0) / parts.length
      : null,
    sources: parts.length,
  };
}

// ---------------------------------------------------------------------------
// Frontcourt / backcourt scoring and defense (season-to-date)
// ---------------------------------------------------------------------------

/** ESPN box scores list players as G, F or C. */
export type Court = "front" | "back";
function courtOf(pos?: string): Court | null {
  if (pos === "G") return "back";
  if (pos === "F" || pos === "C") return "front";
  return null;
}

export type CourtSplits = {
  games: number;
  /** Points per game scored by this team's guards / forwards+centers. */
  scored: Record<Court, number>;
  /** Points per game allowed to opposing guards / forwards+centers. */
  allowed: Record<Court, number>;
};

export async function getCourtSplits(
  teamId: string,
  period: Period = "full",
): Promise<CourtSplits> {
  "use cache";
  cacheLife("hours");
  const games = await getCompletedGames(teamId);
  const boxes = await Promise.all(games.map((g) => getBoxScore(g.id)));

  const scored = { front: 0, back: 0 };
  const allowed = { front: 0, back: 0 };
  let n = 0;
  for (const box of boxes) {
    const mine = box[teamId];
    const oppId = Object.keys(box).find((id) => id !== teamId);
    const theirs = oppId ? box[oppId] : undefined;
    if (!mine || !theirs) continue;
    // Skip games without play-by-play when we need a partial period.
    if ([...mine, ...theirs].some((p) => periodPoints(p, period) === null))
      continue;
    n++;
    for (const p of mine) {
      const c = courtOf(p.pos);
      if (c) scored[c] += periodPoints(p, period)!;
    }
    for (const p of theirs) {
      const c = courtOf(p.pos);
      if (c) allowed[c] += periodPoints(p, period)!;
    }
  }
  const per = (x: Record<Court, number>) => ({
    front: n ? x.front / n : 0,
    back: n ? x.back / n : 0,
  });
  return { games: n, scored: per(scored), allowed: per(allowed) };
}

// ---------------------------------------------------------------------------
// Quarter-by-quarter scoring (game flow)
// ---------------------------------------------------------------------------

export type QuarterSplits = {
  /** Games with play-by-play that fed the averages. */
  games: number;
  /** Average points this team scores in Q1..Q4 (overtime excluded). */
  scored: number[];
  /** Average points opponents score against this team in Q1..Q4. */
  allowed: number[];
};

export async function getQuarterSplits(teamId: string): Promise<QuarterSplits> {
  "use cache";
  cacheLife("hours");
  const games = await getCompletedGames(teamId);
  const boxes = await Promise.all(games.map((g) => getBoxScore(g.id)));
  const scored = [0, 0, 0, 0];
  const allowed = [0, 0, 0, 0];
  let n = 0;
  for (const box of boxes) {
    const mine = box[teamId];
    const oppId = Object.keys(box).find((id) => id !== teamId);
    const theirs = oppId ? box[oppId] : undefined;
    if (!mine || !theirs) continue;
    if ([...mine, ...theirs].some((p) => !p.byPeriod)) continue;
    n++;
    for (let q = 0; q < 4; q++) {
      for (const p of mine) scored[q] += p.byPeriod![q] ?? 0;
      for (const p of theirs) allowed[q] += p.byPeriod![q] ?? 0;
    }
  }
  const avg = (x: number[]) => x.map((v) => (n ? v / n : 0));
  return { games: n, scored: avg(scored), allowed: avg(allowed) };
}

// ---------------------------------------------------------------------------
// Period scoring shares (what fraction of a player's points come in 1Q / 1H)
// ---------------------------------------------------------------------------

type PeriodTotals = Record<Period, number>;

type PeriodShares = {
  players: Record<string, PeriodTotals>;
  /** All starter appearances combined, the prior for players with little data. */
  starters: PeriodTotals;
};

async function getPeriodShares(teamId: string): Promise<PeriodShares> {
  "use cache";
  cacheLife("hours");
  const games = await getCompletedGames(teamId);
  const boxes = await Promise.all(games.map((g) => getBoxScore(g.id)));
  const players: Record<string, PeriodTotals> = {};
  const starters: PeriodTotals = { full: 0, "1q": 0, "1h": 0 };
  for (const box of boxes) {
    for (const p of box[teamId] ?? []) {
      if (!p.id || !p.byPeriod) continue;
      const row = (players[p.id] ??= { full: 0, "1q": 0, "1h": 0 });
      for (const period of ["full", "1q", "1h"] as const) {
        const pts = periodPoints(p, period)!;
        row[period] += pts;
        if (p.starter) starters[period] += pts;
      }
    }
  }
  return { players, starters };
}

/** Points of evidence the league-wide starter share is worth when shrinking a player's own share. */
const SHARE_PRIOR_PTS = 60;
/** Typical starter share if the team has no play-by-play at all. */
const DEFAULT_SHARE: Record<Period, number> = {
  full: 1,
  "1q": 0.27,
  "1h": 0.52,
};

/**
 * Fraction of a player's points that come in the period, from this season's
 * play-by-play for this team. Shrunk toward the team's starters as a whole so
 * a player with few games doesn't swing wildly.
 */
export async function getPeriodShare(
  teamId: string,
  playerId: string,
  period: Period,
): Promise<number> {
  if (period === "full") return 1;
  const { players, starters } = await getPeriodShares(teamId);
  const prior = starters.full
    ? starters[period] / starters.full
    : DEFAULT_SHARE[period];
  const p = players[playerId];
  if (!p) return prior;
  return (p[period] + SHARE_PRIOR_PTS * prior) / (p.full + SHARE_PRIOR_PTS);
}

// ---------------------------------------------------------------------------
// 1st quarter / 1st half lines (DraftKings, via ESPN's core odds API)
// ---------------------------------------------------------------------------

const CORE_URL =
  "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events";
const DRAFTKINGS_ID = "100";

const PERIOD_MARKET: Record<Exclude<Period, "full">, string> = {
  "1q": "1st Quarter",
  "1h": "1st Half",
};

type PropBet = {
  type?: { name?: string };
  team?: { $ref?: string };
  odds?: { american?: { value?: string }; total?: { value?: string } };
  current?: { target?: { value?: number } };
};

/** Spread / total / moneyline for the 1st quarter and 1st half, if posted. */
export async function getPeriodLines(
  eventId: string,
  homeTeamId: string,
): Promise<Partial<Record<Exclude<Period, "full">, GameLines>>> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 120, expire: 600 });

  const base = `${CORE_URL}/${eventId}/competitions/${eventId}/odds/${DRAFTKINGS_ID}/propBets?limit=1000`;
  const first = await espnFetch(base);
  if (first.status === 404) return {};
  if (!first.ok) throw new Error(`ESPN prop bets returned ${first.status}`);
  const page1 = await first.json();
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, (page1.pageCount ?? 1) - 1) }, (_, i) =>
      espnFetch(`${base}&page=${i + 2}`).then((r) =>
        r.ok ? r.json() : { items: [] },
      ),
    ),
  );
  const items: PropBet[] = [page1, ...rest].flatMap((p) => p.items ?? []);

  const teamId = (b: PropBet) => b.team?.$ref?.match(/\/teams\/(\d+)/)?.[1];
  const out: Partial<Record<Exclude<Period, "full">, GameLines>> = {};
  for (const [period, prefix] of Object.entries(PERIOD_MARKET) as [
    Exclude<Period, "full">,
    string,
  ][]) {
    const market = (kind: string) =>
      items.filter((b) => b.type?.name === `${prefix} ${kind}`);
    const lines: GameLines = { provider: "DraftKings" };

    const spread = market("Spread");
    const homeSpread = spread.find((b) => teamId(b) === homeTeamId);
    const awaySpread = spread.find((b) => b.team && teamId(b) !== homeTeamId);
    lines.homeSpread = num(homeSpread?.odds?.total?.value);
    lines.homeSpreadOdds = num(homeSpread?.odds?.american?.value);
    lines.awaySpreadOdds = num(awaySpread?.odds?.american?.value);

    // ESPN doesn't label the sides of a game total; they're listed over, then under.
    const [over, under] = market("Total");
    lines.total = num(over?.current?.target?.value ?? over?.odds?.total?.value);
    lines.overOdds = num(over?.odds?.american?.value);
    lines.underOdds = num(under?.odds?.american?.value);

    const ml = market("Moneyline");
    lines.homeMoneyline = num(
      ml.find((b) => teamId(b) === homeTeamId)?.odds?.american?.value,
    );
    lines.awayMoneyline = num(
      ml.find((b) => b.team && teamId(b) !== homeTeamId)?.odds?.american?.value,
    );

    if (
      lines.homeSpread !== undefined ||
      lines.total !== undefined ||
      lines.homeMoneyline !== undefined
    )
      out[period] = lines;
  }
  return out;
}
