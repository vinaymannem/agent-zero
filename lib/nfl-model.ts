/**
 * NFL EPA model — TypeScript port of nfl_model/{nfl_starter_pull,predict_matchups,nfl_elo}.py
 * so it can run in a Vercel cron. Keep the two in sync; the Python version is the
 * research/backtest tool.
 *
 * Ratings: recency-weighted EPA/play (3-week half-life) for pass and rush, offense and
 * defense. Prediction: each side's expected EPA = mean(own offense, opponent defense),
 * blended by the team's pass rate; points = 22.5 + EPA × 64; P(win) = Φ(margin / 13.5).
 */

const RELEASES = "https://github.com/nflverse/nflverse-data/releases/download";
export const HALF_LIFE_WEEKS = 3;
export const LEAGUE_PTS = 22.5;
export const PLAYS = 64;
export const MARGIN_SD = 13.5;
const ELITE = 8;
const WEAK = 25; // ranks 25–32 = bottom 8
const ELO_K = 20;
const ELO_HFA = 48;
const ELO_PER_PT = 25;

// ---------------------------------------------------------------------------
// Data loading (streamed: the play-by-play file is ~150 MB uncompressed)
// ---------------------------------------------------------------------------

type Play = {
  week: number;
  posteam: string;
  defteam: string;
  isPass: boolean;
  isRush: boolean;
  epa: number;
  success: number;
  inside: boolean;
  outside: boolean;
  atHome: boolean;
};

/** Minimal streaming CSV parser (RFC 4180 quoting) yielding rows as string arrays. */
async function* csvRows(
  stream: ReadableStream<string>,
): AsyncGenerator<string[]> {
  let field = "";
  let row: string[] = [];
  let quoted = false;
  let pendingQuote = false; // saw a quote inside a quoted field; next char decides
  const reader = stream.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length; i++) {
      const c = value[i];
      if (quoted) {
        if (pendingQuote) {
          pendingQuote = false;
          if (c === '"') {
            field += '"';
            continue;
          }
          quoted = false; // closing quote; fall through to handle c
        } else if (c === '"') {
          pendingQuote = true;
          continue;
        } else {
          field += c;
          continue;
        }
      }
      if (c === '"' && field === "") quoted = true;
      else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\n") {
        row.push(field);
        yield row;
        row = [];
        field = "";
      } else if (c !== "\r") field += c;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    yield row;
  }
}

async function fetchText(
  url: string,
  gzip: boolean,
): Promise<ReadableStream<string>> {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok || !res.body)
    throw new Error(`nflverse download failed (${res.status}): ${url}`);
  const bytes = gzip
    ? res.body.pipeThrough(new DecompressionStream("gzip"))
    : res.body;
  return bytes.pipeThrough(new TextDecoderStream());
}

async function loadPlays(season: number): Promise<Play[]> {
  const rows = csvRows(
    await fetchText(`${RELEASES}/pbp/play_by_play_${season}.csv.gz`, true),
  );
  const header = (await rows.next()).value as string[];
  const ix = Object.fromEntries(header.map((h, i) => [h, i]));
  const plays: Play[] = [];
  for await (const r of rows) {
    if (
      r[ix.season_type] !== "REG" ||
      !r[ix.posteam] ||
      r[ix.epa] === "" ||
      r[ix.epa] === "NA"
    )
      continue;
    const pass = r[ix.pass] === "1";
    const rush = r[ix.rush] === "1";
    if (!pass && !rush) continue;
    if (r[ix.qb_kneel] === "1" || r[ix.qb_spike] === "1") continue;
    const isRush = rush && !pass;
    const loc = r[ix.run_location];
    const gap = r[ix.run_gap];
    plays.push({
      week: Number(r[ix.week]),
      posteam: r[ix.posteam],
      defteam: r[ix.defteam],
      isPass: pass,
      isRush,
      epa: Number(r[ix.epa]),
      success: Number(r[ix.success]) || 0,
      inside: isRush && (loc === "middle" || gap === "guard"),
      outside: isRush && (gap === "tackle" || gap === "end"),
      atHome: r[ix.posteam] === r[ix.home_team],
    });
  }
  return plays;
}

export type ScheduleGame = {
  gameId: string; // nflverse id, e.g. 2026_14_MIN_NE
  espnId: string;
  week: number;
  gameday: string;
  away: string;
  home: string;
  neutral: boolean;
  result: number | null; // home − away
  homeScore: number | null;
  awayScore: number | null;
  spreadLine: number | null; // expected home margin (+ = home favored)
  totalLine: number | null;
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  overOdds: number | null;
  underOdds: number | null;
};

export async function loadSchedule(season: number): Promise<ScheduleGame[]> {
  const rows = csvRows(
    await fetchText(`${RELEASES}/schedules/games.csv`, false),
  );
  const header = (await rows.next()).value as string[];
  const ix = Object.fromEntries(header.map((h, i) => [h, i]));
  const num = (v: string) => (v === "" || v === "NA" ? null : Number(v));
  const out: ScheduleGame[] = [];
  for await (const r of rows) {
    if (Number(r[ix.season]) !== season || r[ix.game_type] !== "REG") continue;
    out.push({
      gameId: r[ix.game_id],
      espnId: r[ix.espn],
      week: Number(r[ix.week]),
      gameday: r[ix.gameday],
      away: r[ix.away_team],
      home: r[ix.home_team],
      neutral: r[ix.location] === "Neutral",
      result: num(r[ix.result]),
      homeScore: num(r[ix.home_score]),
      awayScore: num(r[ix.away_score]),
      spreadLine: num(r[ix.spread_line]),
      totalLine: num(r[ix.total_line]),
      homeSpreadOdds: num(r[ix.home_spread_odds]),
      awaySpreadOdds: num(r[ix.away_spread_odds]),
      overOdds: num(r[ix.over_odds]),
      underOdds: num(r[ix.under_odds]),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ratings
// ---------------------------------------------------------------------------

export type TeamRatings = {
  team: string;
  offPass: number;
  offRush: number;
  defPass: number; // EPA/play allowed (higher = worse defense)
  defRush: number;
  offEpa: number;
  defEpa: number;
  passRate: number;
  offInsideRun: number | null;
  offOutsideRun: number | null;
  defInsideRun: number | null;
  defOutsideRun: number | null;
  rankOffPass: number;
  rankOffRush: number;
  rankDefPass: number;
  rankDefRush: number;
};

function teamRatings(
  plays: Play[],
  throughWeek: number,
): Map<string, TeamRatings> {
  const ps = plays.filter((p) => p.week <= throughWeek);
  const w = (p: Play) => 0.5 ** ((throughWeek - p.week) / HALF_LIFE_WEEKS);
  const wmean = (xs: Play[]) => {
    let s = 0,
      n = 0;
    for (const p of xs) {
      const wi = w(p);
      s += wi * p.epa;
      n += wi;
    }
    return n ? s / n : null;
  };
  const teams = [...new Set(ps.map((p) => p.posteam))].sort();
  const base = teams.map((team) => {
    const off = ps.filter((p) => p.posteam === team);
    const def = ps.filter((p) => p.defteam === team);
    return {
      team,
      offPass: wmean(off.filter((p) => p.isPass)) ?? 0,
      offRush: wmean(off.filter((p) => p.isRush)) ?? 0,
      defPass: wmean(def.filter((p) => p.isPass)) ?? 0,
      defRush: wmean(def.filter((p) => p.isRush)) ?? 0,
      offEpa: wmean(off) ?? 0,
      defEpa: wmean(def) ?? 0,
      passRate: off.length
        ? off.filter((p) => p.isPass).length / off.length
        : 0.58,
      offInsideRun: wmean(off.filter((p) => p.inside)),
      offOutsideRun: wmean(off.filter((p) => p.outside)),
      defInsideRun: wmean(def.filter((p) => p.inside)),
      defOutsideRun: wmean(def.filter((p) => p.outside)),
    };
  });
  // Ranks, 1 = best (matches pandas rank with average ties, rounded down).
  const rank = (key: keyof (typeof base)[number], higherBetter: boolean) => {
    const vals = base.map((b) => b[key] as number);
    return vals.map((v) => {
      const better = vals.filter((x) => (higherBetter ? x > v : x < v)).length;
      const equal = vals.filter((x) => x === v).length;
      return Math.trunc(better + (equal + 1) / 2);
    });
  };
  const rop = rank("offPass", true),
    ror = rank("offRush", true),
    rdp = rank("defPass", false),
    rdr = rank("defRush", false);
  return new Map(
    base.map((b, i) => [
      b.team,
      {
        ...b,
        rankOffPass: rop[i],
        rankOffRush: ror[i],
        rankDefPass: rdp[i],
        rankDefRush: rdr[i],
      },
    ]),
  );
}

// ---------------------------------------------------------------------------
// Elo (second opinion)
// ---------------------------------------------------------------------------

function runElo(
  schedule: ScheduleGame[],
  throughWeek: number,
): Map<string, number> {
  const elo = new Map<string, number>();
  const games = schedule
    .filter((g) => g.week <= throughWeek && g.result !== null)
    .sort((a, b) => a.week - b.week || a.gameday.localeCompare(b.gameday));
  for (const g of games) {
    const h = elo.get(g.home) ?? 1500;
    const a = elo.get(g.away) ?? 1500;
    const diff = h + (g.neutral ? 0 : ELO_HFA) - a;
    const expH = 1 / (1 + 10 ** (-diff / 400));
    const r = g.result!;
    const s = r > 0 ? 1 : r < 0 ? 0 : 0.5;
    const winDiff = r > 0 ? diff : -diff;
    const mult = (Math.log(Math.abs(r) + 1) * 2.2) / (winDiff * 0.001 + 2.2);
    const delta = ELO_K * mult * (s - expH);
    elo.set(g.home, h + delta);
    elo.set(g.away, a - delta);
  }
  return elo;
}

// ---------------------------------------------------------------------------
// Prediction + rationale
// ---------------------------------------------------------------------------

function phi(z: number): number {
  // Abramowitz–Stegun erf approximation.
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export type SideBreakdown = {
  team: string;
  ratings: TeamRatings;
  /** mean(own pass offense, opponent pass defense) */
  expPassEpa: number;
  expRushEpa: number;
  /** pass-rate blend of the two */
  expEpa: number;
  points: number;
  mismatches: string[];
};

export type NflGamePrediction = {
  gameId: string;
  espnId: string;
  week: number;
  away: SideBreakdown;
  home: SideBreakdown;
  margin: number; // home − away
  total: number;
  pHome: number;
  spreadLine: number | null;
  totalLine: number | null;
  /** American odds for each side at the time of the run (nflverse schedule). */
  odds: { homeSpread: number; awaySpread: number; over: number; under: number };
  gameday: string; // YYYY-MM-DD
  /** The game already has a final result. */
  played: boolean;
  spreadEdge: number | null; // model margin − market margin (+ = likes home)
  totalEdge: number | null; // + = likes over
  elo: { away: number; home: number; spread: number; pHome: number };
};

export type NflWeekPredictions = {
  season: number;
  week: number;
  throughWeek: number;
  generatedAt: string;
  plays: number;
  games: NflGamePrediction[];
};

function side(team: string, r: TeamRatings, opp: TeamRatings): SideBreakdown {
  const expPassEpa = (r.offPass + opp.defPass) / 2;
  const expRushEpa = (r.offRush + opp.defRush) / 2;
  const expEpa = r.passRate * expPassEpa + (1 - r.passRate) * expRushEpa;
  const mismatches: string[] = [];
  if (r.rankOffPass <= ELITE && opp.rankDefPass >= WEAK)
    mismatches.push(
      `${team} pass offense (#${r.rankOffPass}) vs ${opp.team} pass defense (#${opp.rankDefPass})`,
    );
  if (r.rankOffRush <= ELITE && opp.rankDefRush >= WEAK)
    mismatches.push(
      `${team} rush offense (#${r.rankOffRush}) vs ${opp.team} rush defense (#${opp.rankDefRush})`,
    );
  return {
    team,
    ratings: r,
    expPassEpa,
    expRushEpa,
    expEpa,
    points: LEAGUE_PTS + expEpa * PLAYS,
    mismatches,
  };
}

/** The week to predict: the first week with no completed games. */
export function targetWeek(schedule: ScheduleGame[]): number | null {
  const weeks = [...new Set(schedule.map((g) => g.week))].sort((a, b) => a - b);
  return (
    weeks.find((w) =>
      schedule.filter((g) => g.week === w).every((g) => g.result === null),
    ) ?? null
  );
}

export async function predictWeek(
  season: number,
  week?: number,
): Promise<NflWeekPredictions> {
  const [plays, schedule] = await Promise.all([
    loadPlays(season),
    loadSchedule(season),
  ]);
  const wk = week ?? targetWeek(schedule);
  if (wk === null) throw new Error("No upcoming week found in the schedule");
  const through = wk - 1;
  const ratings = teamRatings(plays, through);
  const elo = runElo(schedule, through);

  const games: NflGamePrediction[] = [];
  for (const g of schedule.filter((x) => x.week === wk)) {
    const A = ratings.get(g.away);
    const H = ratings.get(g.home);
    if (!A || !H) continue;
    const away = side(g.away, A, H);
    const home = side(g.home, H, A);
    const margin = home.points - away.points;
    const total = home.points + away.points;
    const eA = elo.get(g.away) ?? 1500;
    const eH = elo.get(g.home) ?? 1500;
    const eloDiff = eH + (g.neutral ? 0 : ELO_HFA) - eA;
    games.push({
      gameId: g.gameId,
      espnId: g.espnId,
      week: wk,
      away,
      home,
      margin,
      total,
      pHome: phi(margin / MARGIN_SD),
      spreadLine: g.spreadLine,
      totalLine: g.totalLine,
      spreadEdge: g.spreadLine === null ? null : margin - g.spreadLine,
      totalEdge: g.totalLine === null ? null : total - g.totalLine,
      odds: {
        homeSpread: g.homeSpreadOdds ?? -110,
        awaySpread: g.awaySpreadOdds ?? -110,
        over: g.overOdds ?? -110,
        under: g.underOdds ?? -110,
      },
      gameday: g.gameday,
      played: g.result !== null,
      elo: {
        away: eA,
        home: eH,
        spread: eloDiff / ELO_PER_PT,
        pHome: 1 / (1 + 10 ** (-eloDiff / 400)),
      },
    });
  }
  return {
    season,
    week: wk,
    throughWeek: through,
    generatedAt: new Date().toISOString(),
    plays: plays.filter((p) => p.week <= through).length,
    games,
  };
}

// ---------------------------------------------------------------------------
// Bet verdicts: Value when the gap to the market is big enough, Lean below.
// ---------------------------------------------------------------------------

export const NFL_SPREAD_VALUE_GAP = 3;
export const NFL_TOTAL_VALUE_GAP = 5;

export type NflPick = {
  market: "Spread" | "Total";
  side: "home" | "away" | "over" | "under";
  /** Picked side's spread (e.g. +3.5) or the total. */
  line: number;
  odds: number;
  label: string; // "NE +5.5", "Over 39.5"
  gap: number; // points between model and market
  modelProb: number;
  verdict: "value" | "lean";
};

const fmtSpread = (n: number) =>
  Math.abs(n) < 0.05 ? "PK" : `${n > 0 ? "+" : "−"}${Math.abs(n)}`;

/** The model's spread and total leans for a game, each rated Value or Lean. */
export function nflPicks(p: NflGamePrediction): NflPick[] {
  const picks: NflPick[] = [];
  if (p.spreadLine !== null && p.spreadEdge !== null && p.spreadEdge !== 0) {
    const home = p.spreadEdge > 0;
    // spreadLine is the expected home margin, so the home side's line is its negative.
    const line = home ? -p.spreadLine : p.spreadLine;
    const team = home ? p.home.team : p.away.team;
    const pHomeCover = phi((p.margin - p.spreadLine) / MARGIN_SD);
    picks.push({
      market: "Spread",
      side: home ? "home" : "away",
      line,
      odds: home ? p.odds.homeSpread : p.odds.awaySpread,
      label: `${team} ${fmtSpread(line)}`,
      gap: Math.abs(p.spreadEdge),
      modelProb: home ? pHomeCover : 1 - pHomeCover,
      verdict:
        Math.abs(p.spreadEdge) >= NFL_SPREAD_VALUE_GAP ? "value" : "lean",
    });
  }
  if (p.totalLine !== null && p.totalEdge !== null && p.totalEdge !== 0) {
    const over = p.totalEdge > 0;
    // Same normal-error assumption as the margin, scaled for totals.
    const pOver = phi((p.total - p.totalLine) / MARGIN_SD);
    picks.push({
      market: "Total",
      side: over ? "over" : "under",
      line: p.totalLine,
      odds: over ? p.odds.over : p.odds.under,
      label: `${over ? "Over" : "Under"} ${p.totalLine}`,
      gap: Math.abs(p.totalEdge),
      modelProb: over ? pOver : 1 - pOver,
      verdict: Math.abs(p.totalEdge) >= NFL_TOTAL_VALUE_GAP ? "value" : "lean",
    });
  }
  return picks;
}
