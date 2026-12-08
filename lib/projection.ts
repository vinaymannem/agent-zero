import {
  blendPpg,
  getBenchPpg,
  getCourtSplits,
  getPeriodShare,
  getQuarterSplits,
  getPlayerScoring,
  type GameDetail,
  type GameLines,
  type Period,
  type TeamDetail,
} from "./nba";

// ---------------------------------------------------------------------------
// Score projections
// ---------------------------------------------------------------------------

export type LineupProjection = {
  total: number;
  starters: number;
  bench: number | null;
  /** Inputs (starters + bench) that failed to load; the total is low by that much. */
  missing: number;
};

/** A starter's blend PPG scaled to the period by their share of points scored in it. */
export async function starterPeriodPpg(
  team: TeamDetail,
  playerId: string,
  opponent: TeamDetail,
  period: Period,
): Promise<number | null> {
  const [stats, share] = await Promise.all([
    getPlayerScoring(playerId, opponent.abbr),
    getPeriodShare(team.id, playerId, period),
  ]);
  const blend = blendPpg(stats).value;
  return blend === null ? null : blend * share;
}

/** Starters' blend PPG + bench PPG (home or road split), for the period. */
export async function lineupProjection(
  team: TeamDetail,
  opponent: TeamDetail,
  period: Period = "full",
): Promise<LineupProjection> {
  const [blends, bench] = await Promise.all([
    Promise.all(
      team.lineup.map((s) =>
        s.playerId
          ? starterPeriodPpg(team, s.playerId, opponent, period).catch(
              () => null,
            )
          : null,
      ),
    ),
    getBenchPpg(team.id, team.side, period)
      .then((b) => b.ppg)
      .catch(() => null),
  ]);
  const known = blends.filter((b): b is number => b !== null);
  const starters = known.reduce((a, b) => a + b, 0);
  return {
    starters,
    bench,
    total: starters + (bench ?? 0),
    missing: team.lineup.length - known.length + (bench === null ? 1 : 0),
  };
}

export type CourtProjection = { total: number; front: number; back: number };

/** Expected frontcourt + backcourt points: mean of what each unit scores and what the defense allows. */
export async function courtProjections(
  away: TeamDetail,
  home: TeamDetail,
  period: Period = "full",
): Promise<{ away: CourtProjection; home: CourtProjection }> {
  const [a, h] = await Promise.all([
    getCourtSplits(away.id, period),
    getCourtSplits(home.id, period),
  ]);
  const side = (off: typeof a, def: typeof a): CourtProjection => {
    const front = (off.scored.front + def.allowed.front) / 2;
    const back = (off.scored.back + def.allowed.back) / 2;
    return { front, back, total: front + back };
  };
  return { away: side(a, h), home: side(h, a) };
}

export type FinalProjection = {
  away: number;
  home: number;
  lineup?: { away: LineupProjection; home: LineupProjection };
  court?: { away: CourtProjection; home: CourtProjection };
  /** Which models fed the final number. */
  sources: ("lineup" | "court")[];
};

/**
 * Final score: average of the lineup model and the court model for each team.
 * A lineup projection with missing inputs is dropped (it would be too low);
 * if only one model loads, that one is used alone.
 */
export async function finalProjection(
  game: GameDetail,
  period: Period = "full",
): Promise<FinalProjection | null> {
  const { away, home } = game;
  const [lineup, court] = await Promise.all([
    Promise.all([
      lineupProjection(away, home, period),
      lineupProjection(home, away, period),
    ])
      .then(([a, h]) => ({ away: a, home: h }))
      .catch(() => undefined),
    courtProjections(away, home, period).catch(() => undefined),
  ]);
  const lineupOk =
    lineup && lineup.away.missing === 0 && lineup.home.missing === 0;

  const models: { away: number; home: number }[] = [];
  const sources: FinalProjection["sources"] = [];
  if (lineupOk) {
    models.push({ away: lineup.away.total, home: lineup.home.total });
    sources.push("lineup");
  }
  if (court) {
    models.push({ away: court.away.total, home: court.home.total });
    sources.push("court");
  }
  if (models.length === 0) return null;
  const avg = (k: "away" | "home") =>
    models.reduce((n, m) => n + m[k], 0) / models.length;
  return { away: avg("away"), home: avg("home"), lineup, court, sources };
}

// ---------------------------------------------------------------------------
// Game flow: projected points per quarter for each team
// ---------------------------------------------------------------------------

export type GameFlow = {
  /** Projected points in Q1..Q4. */
  away: number[];
  home: number[];
  /** Quarter index (0-3) where each team's edge over its opponent is largest. */
  awayPeak: number;
  homePeak: number;
  /** Games of play-by-play behind each team's shape. */
  games: { away: number; home: number };
};

/**
 * Each quarter's expected points = mean of what the offense scores and the
 * opposing defense allows in that quarter (this season's play-by-play). When
 * the final projection is known, each team's quarters are rescaled to sum to it
 * so the flow matches the headline score (for 1Q / 1H, the first `quarters` quarters
 * are scaled to that period's projection).
 */
export async function gameFlow(
  away: TeamDetail,
  home: TeamDetail,
  finalScore?: { away: number; home: number },
  /** How many quarters to cover: 4 = full game, 2 = first half, 1 = first quarter. */
  quarters = 4,
): Promise<GameFlow | null> {
  const [a, h] = await Promise.all([
    getQuarterSplits(away.id),
    getQuarterSplits(home.id),
  ]);
  if (!a.games || !h.games) return null;
  const shape = (off: typeof a, def: typeof a, target?: number) => {
    const q = off.scored
      .slice(0, quarters)
      .map((v, i) => (v + def.allowed[i]) / 2);
    const sum = q.reduce((x, y) => x + y, 0);
    return target && sum ? q.map((v) => (v * target) / sum) : q;
  };
  const awayQ = shape(a, h, finalScore?.away);
  const homeQ = shape(h, a, finalScore?.home);
  const peak = (mine: number[], theirs: number[]) =>
    mine.reduce(
      (best, v, i) => (v - theirs[i] > mine[best] - theirs[best] ? i : best),
      0,
    );
  return {
    away: awayQ,
    home: homeQ,
    awayPeak: peak(awayQ, homeQ),
    homePeak: peak(homeQ, awayQ),
    games: { away: a.games, home: h.games },
  };
}

// ---------------------------------------------------------------------------
// Confidence: how many independent signals agree on the same winner
// ---------------------------------------------------------------------------

export type Side = "home" | "away";
export type ConfidenceTier = "medium" | "high" | "max";
export type Confidence = {
  side: Side;
  /** Signals backing `side`. */
  agree: number;
  /** Signals that voted at all (the rest abstained: missing data or too close to call). */
  voted: number;
  tier: ConfidenceTier;
  /** Each signal's vote (null = abstained). */
  votes: { signal: string; side: Side | null }[];
};

/** Starters head to head: whoever wins more of the five position matchups (projected PPG). */
export async function starterVote(
  game: GameDetail,
  period: Period = "full",
): Promise<Side | null> {
  const ppg = (team: TeamDetail, opp: TeamDetail, i: number) => {
    const id = team.lineup[i]?.playerId;
    return id
      ? starterPeriodPpg(team, id, opp, period).catch(() => null)
      : Promise.resolve(null);
  };
  const results = await Promise.all(
    game.away.lineup.map(async (_, i) => {
      const [a, h] = await Promise.all([
        ppg(game.away, game.home, i),
        ppg(game.home, game.away, i),
      ]);
      return a === null || h === null ? null : h - a;
    }),
  );
  const known = results.filter((d): d is number => d !== null);
  if (known.length < 3) return null;
  const homeWins = known.filter((d) => d > 0).length;
  const awayWins = known.filter((d) => d < 0).length;
  return homeWins === awayWins ? null : homeWins > awayWins ? "home" : "away";
}

/**
 * Five signals vote for a winner: Elo (blended win chance), lineup projection,
 * frontcourt matchup, backcourt matchup, and starters-by-position. The side most
 * signals back wins; 3 agreeing = medium, 4 = high, all 5 = max. A tie, or fewer
 * than 3 agreeing, gets no rating.
 */
export function confidence(
  proj: FinalProjection,
  starters: Side | null,
  eloHomeProb: number | undefined,
): Confidence | null {
  const POINTS_EDGE = 0.5; // closer than this abstains
  const ELO_EDGE = 0.02;
  const byPoints = (home: number, away: number): Side | null =>
    Math.abs(home - away) < POINTS_EDGE ? null : home > away ? "home" : "away";
  const lineupOk =
    proj.lineup &&
    proj.lineup.away.missing === 0 &&
    proj.lineup.home.missing === 0;
  const votes: Confidence["votes"] = [
    {
      signal: "Elo",
      side:
        eloHomeProb === undefined || Math.abs(eloHomeProb - 0.5) < ELO_EDGE
          ? null
          : eloHomeProb > 0.5
            ? "home"
            : "away",
    },
    {
      signal: "Lineup",
      side: lineupOk
        ? byPoints(proj.lineup!.home.total, proj.lineup!.away.total)
        : null,
    },
    {
      signal: "Frontcourt",
      side: proj.court
        ? byPoints(proj.court.home.front, proj.court.away.front)
        : null,
    },
    {
      signal: "Backcourt",
      side: proj.court
        ? byPoints(proj.court.home.back, proj.court.away.back)
        : null,
    },
    { signal: "Starters", side: starters },
  ];
  const home = votes.filter((v) => v.side === "home").length;
  const away = votes.filter((v) => v.side === "away").length;
  const agree = Math.max(home, away);
  if (home === away || agree < 3) return null;
  return {
    side: home > away ? "home" : "away",
    agree,
    voted: home + away,
    tier: agree >= 5 ? "max" : agree === 4 ? "high" : "medium",
    votes,
  };
}

// ---------------------------------------------------------------------------
// Betting value
// ---------------------------------------------------------------------------

/**
 * Typical spread of real NBA results around a point estimate. Used to turn a
 * projected margin/total into a probability. Rough league-wide figures; our
 * simple model is less accurate than the market, so treat probabilities as
 * optimistic.
 */
export const MARGIN_SD = 12;
export const TOTAL_SD = 17;

/** Share of a full game each period covers. */
const PERIOD_FRACTION: Record<Period, number> = {
  full: 1,
  "1h": 0.5,
  "1q": 0.25,
};

/**
 * Spread of results for a period. Scoring is roughly a sum of independent
 * possessions, so the spread shrinks with the square root of game length.
 */
export function periodSd(period: Period) {
  const f = Math.sqrt(PERIOD_FRACTION[period]);
  return { margin: MARGIN_SD * f, total: TOTAL_SD * f };
}
/** EV (per $1 staked) needed to call a bet "value". */
export const VALUE_THRESHOLD = 0.03;

/** Standard normal CDF (Abramowitz–Stegun erf approximation). */
function phi(z: number): number {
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

/** American odds → probability needed to break even. */
export function impliedProb(american: number): number {
  return american < 0 ? -american / (-american + 100) : 100 / (american + 100);
}

/** Expected profit per $1 staked. `lose` defaults to 1 − win (no push). */
function ev(win: number, american: number, lose = 1 - win): number {
  const profit = american < 0 ? 100 / -american : american / 100;
  return win * profit - lose;
}

export type Pick = {
  label: string; // "NO +3.5", "Over 231.5", "GS ML"
  side: "home" | "away" | "over" | "under";
  /** Spread for the picked side, or the total. Absent for moneyline. */
  line?: number;
  odds: number;
  modelProb: number;
  impliedProb: number;
  ev: number;
};

export type MarketValue = {
  market: "Spread" | "Total" | "Moneyline";
  /** Model's view in the market's units, e.g. "NO by 1.2" or "229.4". */
  model: string;
  /** Model minus market, in points (spread/total only), from the best pick's side. */
  edgePts?: number;
  best: Pick;
  other: Pick;
  verdict: "value" | "lean" | "none";
};

function verdict(e: number): MarketValue["verdict"] {
  return e >= VALUE_THRESHOLD ? "value" : e > 0 ? "lean" : "none";
}

function rank(a: Pick, b: Pick): [Pick, Pick] {
  return a.ev >= b.ev ? [a, b] : [b, a];
}

const fmtLine = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function valueAnalysis(
  game: GameDetail,
  proj: FinalProjection,
  lines: GameLines,
  period: Period = "full",
): MarketValue[] {
  const { away, home } = game;
  const sd = periodSd(period);
  const margin = proj.home - proj.away; // + = home wins by
  const total = proj.home + proj.away;
  const marginText =
    Math.abs(margin) < 0.05
      ? "Even"
      : `${margin > 0 ? home.abbr : away.abbr} by ${Math.abs(margin).toFixed(1)}`;
  const out: MarketValue[] = [];

  if (lines.homeSpread !== undefined) {
    const hs = lines.homeSpread;
    const hOdds = lines.homeSpreadOdds ?? -110;
    const aOdds = lines.awaySpreadOdds ?? -110;
    const pHome = phi((margin + hs) / sd.margin); // home covers if margin + spread > 0
    const homePick: Pick = {
      label: `${home.abbr} ${fmtLine(hs)}`,
      side: "home",
      line: hs,
      odds: hOdds,
      modelProb: pHome,
      impliedProb: impliedProb(hOdds),
      ev: ev(pHome, hOdds),
    };
    const awayPick: Pick = {
      label: `${away.abbr} ${fmtLine(-hs)}`,
      side: "away",
      line: -hs,
      odds: aOdds,
      modelProb: 1 - pHome,
      impliedProb: impliedProb(aOdds),
      ev: ev(1 - pHome, aOdds),
    };
    const [best, other] = rank(homePick, awayPick);
    const homeEdge = margin + hs; // points of cushion for the home side
    out.push({
      market: "Spread",
      model: marginText,
      edgePts: best === homePick ? homeEdge : -homeEdge,
      best,
      other,
      verdict: verdict(best.ev),
    });
  }

  if (lines.total !== undefined) {
    const t = lines.total;
    const oOdds = lines.overOdds ?? -110;
    const uOdds = lines.underOdds ?? -110;
    const pOver = phi((total - t) / sd.total);
    const over: Pick = {
      label: `Over ${t}`,
      side: "over",
      line: t,
      odds: oOdds,
      modelProb: pOver,
      impliedProb: impliedProb(oOdds),
      ev: ev(pOver, oOdds),
    };
    const under: Pick = {
      label: `Under ${t}`,
      side: "under",
      line: t,
      odds: uOdds,
      modelProb: 1 - pOver,
      impliedProb: impliedProb(uOdds),
      ev: ev(1 - pOver, uOdds),
    };
    const [best, other] = rank(over, under);
    out.push({
      market: "Total",
      model: total.toFixed(1),
      edgePts: best === over ? total - t : t - total,
      best,
      other,
      verdict: verdict(best.ev),
    });
  }

  if (lines.homeMoneyline !== undefined && lines.awayMoneyline !== undefined) {
    // Full games go to overtime. A quarter or half can end tied, which pushes a
    // 2-way moneyline: P(win by 1+) uses a ±0.5 continuity correction.
    const tieGap = period === "full" ? 0 : 0.5;
    const pHome = phi((margin - tieGap) / sd.margin);
    const pAway = phi((-margin - tieGap) / sd.margin);
    // Model % is the chance of winning given the bet doesn't push, which is
    // what the break-even probability compares against.
    const homePick: Pick = {
      label: `${home.abbr} ML`,
      side: "home",
      odds: lines.homeMoneyline,
      modelProb: pHome / (pHome + pAway),
      impliedProb: impliedProb(lines.homeMoneyline),
      ev: ev(pHome, lines.homeMoneyline, pAway),
    };
    const awayPick: Pick = {
      label: `${away.abbr} ML`,
      side: "away",
      odds: lines.awayMoneyline,
      modelProb: pAway / (pHome + pAway),
      impliedProb: impliedProb(lines.awayMoneyline),
      ev: ev(pAway, lines.awayMoneyline, pHome),
    };
    const [best, other] = rank(homePick, awayPick);
    out.push({
      market: "Moneyline",
      model: marginText,
      best,
      other,
      verdict: verdict(best.ev),
    });
  }

  return out;
}

/** Profit in units for a 1-unit stake at American odds. */
export function unitProfit(american: number): number {
  return american < 0 ? 100 / -american : american / 100;
}
