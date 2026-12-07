/** Parlay math shared by server and client. Odds are American. */

export type League = "NBA" | "NFL";
export type Market = "Spread" | "Total" | "Moneyline";
export type Side = "home" | "away" | "over" | "under";

/** What our model thinks of a game: point estimates and their typical error. */
export type GameModel = {
  margin: number; // home − away
  total: number;
  marginSd: number;
  totalSd: number;
};

export type Leg = {
  league: League;
  gameId: string;
  matchup: string; // "MIA @ IND"
  market: Market;
  side: Side;
  line?: number; // picked side's spread, or the total
  odds: number;
  label: string; // "MIA +1.5", "Over 236.5", "MIA ML"
};

export const legKey = (l: Pick<Leg, "league" | "gameId" | "market">) =>
  `${l.league}:${l.gameId}:${l.market}`;

export function americanToDecimal(a: number): number {
  return a >= 0 ? 1 + a / 100 : 1 + 100 / -a;
}

export function decimalToAmerican(d: number): number {
  return d >= 2 ? (d - 1) * 100 : -100 / (d - 1);
}

/** Parses "-110", "+120", "EVEN", "PK" → number (null if not a price). */
export function parseOdds(s?: string | null): number | null {
  if (!s) return null;
  if (/^even$/i.test(s.trim())) return 100;
  const n = Number(s.replace("+", ""));
  return Number.isFinite(n) && n !== 0 ? n : null;
}

/** Parses a spread like "-1.5" / "+3" / "PK" → number. */
export function parseLine(s?: string | null): number | null {
  if (!s) return null;
  if (/^(pk|pick|even)$/i.test(s.trim())) return 0;
  const n = Number(s.replace("+", "").replace(/^[ou]/, ""));
  return Number.isFinite(n) ? n : null;
}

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

/** Model probability that a leg wins, at the exact line on the card. */
export function legProbability(leg: Leg, m: GameModel): number | null {
  if (leg.market === "Moneyline") {
    const pHome = phi(m.margin / m.marginSd);
    return leg.side === "home" ? pHome : leg.side === "away" ? 1 - pHome : null;
  }
  if (leg.line === undefined) return null;
  if (leg.market === "Spread") {
    // Picked side covers if its margin + its spread > 0.
    const sideMargin = leg.side === "home" ? m.margin : -m.margin;
    return phi((sideMargin + leg.line) / m.marginSd);
  }
  const pOver = phi((m.total - leg.line) / m.totalSd);
  return leg.side === "over" ? pOver : leg.side === "under" ? 1 - pOver : null;
}

export type ParlayQuote = {
  decimal: number;
  american: number;
  impliedProb: number; // what the price says
  modelProb: number | null; // product of leg probabilities (assumes independence)
  fairAmerican: number | null;
  ev: number | null; // expected profit per $1
  sameGame: boolean; // 2+ legs from one game → correlated, independence overstates/understates
  legProbs: (number | null)[];
};

export function quote(
  legs: Leg[],
  models: Record<string, GameModel | undefined>,
): ParlayQuote {
  const decimal = legs.reduce((d, l) => d * americanToDecimal(l.odds), 1);
  const legProbs = legs.map((l) => {
    const m = models[`${l.league}:${l.gameId}`];
    return m ? legProbability(l, m) : null;
  });
  const modelProb = legProbs.every((p) => p !== null)
    ? legProbs.reduce((a, p) => a * (p as number), 1)
    : null;
  const games = legs.map((l) => `${l.league}:${l.gameId}`);
  return {
    decimal,
    american: decimalToAmerican(decimal),
    impliedProb: 1 / decimal,
    modelProb,
    fairAmerican:
      modelProb && modelProb > 0 && modelProb < 1
        ? decimalToAmerican(1 / modelProb)
        : null,
    ev: modelProb === null ? null : modelProb * decimal - 1,
    sameGame: new Set(games).size < games.length,
    legProbs,
  };
}
