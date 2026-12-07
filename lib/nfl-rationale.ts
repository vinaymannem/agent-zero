import {
  LEAGUE_PTS,
  PLAYS,
  type NflGamePrediction,
  type SideBreakdown,
} from "./nfl-model";

const f2 = (x: number) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(3);
const f1 = (x: number) => Math.abs(x).toFixed(1);
const ord = (n: number) => `#${n}`;

type UnitMatchup = {
  offense: string;
  defense: string;
  unit: "pass" | "rush";
  offEpa: number;
  defEpa: number;
  offRank: number;
  defRank: number;
  expected: number;
};

function units(p: NflGamePrediction): UnitMatchup[] {
  const mk = (
    o: SideBreakdown,
    d: SideBreakdown,
    unit: "pass" | "rush",
  ): UnitMatchup => ({
    offense: o.team,
    defense: d.team,
    unit,
    offEpa: unit === "pass" ? o.ratings.offPass : o.ratings.offRush,
    defEpa: unit === "pass" ? d.ratings.defPass : d.ratings.defRush,
    offRank: unit === "pass" ? o.ratings.rankOffPass : o.ratings.rankOffRush,
    defRank: unit === "pass" ? d.ratings.rankDefPass : d.ratings.rankDefRush,
    expected: unit === "pass" ? o.expPassEpa : o.expRushEpa,
  });
  return [
    mk(p.away, p.home, "pass"),
    mk(p.away, p.home, "rush"),
    mk(p.home, p.away, "pass"),
    mk(p.home, p.away, "rush"),
  ];
}

/** Plain-language reasons behind a prediction, most important first. */
export function rationale(p: NflGamePrediction): string[] {
  const out: string[] = [];
  const homeFav = p.margin >= 0;
  const fav = homeFav ? p.home : p.away;
  const dog = homeFav ? p.away : p.home;

  out.push(
    `The model has ${fav.team} by ${f1(p.margin)} because ${fav.team}'s offense projects ${f2(fav.expEpa)} EPA per play ` +
      `against ${dog.team}'s defense, versus ${f2(dog.expEpa)} for ${dog.team} — ` +
      `${f1((fav.expEpa - dog.expEpa) * PLAYS)} points over ${PLAYS} plays.`,
  );

  // Biggest positive and negative unit matchups.
  const u = units(p).sort((a, b) => b.expected - a.expected);
  const best = u[0];
  const worst = u[u.length - 1];
  out.push(
    `Best matchup on the field: ${best.offense}'s ${best.unit} offense (${ord(best.offRank)}, ${f2(best.offEpa)}) ` +
      `against ${best.defense}'s ${best.unit} defense (${ord(best.defRank)}, allows ${f2(best.defEpa)}) → ${f2(best.expected)} EPA/play.`,
  );
  out.push(
    `Toughest: ${worst.offense}'s ${worst.unit} offense (${ord(worst.offRank)}, ${f2(worst.offEpa)}) ` +
      `against ${worst.defense}'s ${worst.unit} defense (${ord(worst.defRank)}, allows ${f2(worst.defEpa)}) → ${f2(worst.expected)} EPA/play.`,
  );

  // Pass-rate tilt: which phase a team leans on.
  for (const s of [p.away, p.home]) {
    const pr = s.ratings.passRate;
    if (pr >= 0.62 || pr <= 0.52) {
      const leans = pr >= 0.62 ? "pass-heavy" : "run-heavy";
      const phase = pr >= 0.62 ? s.expPassEpa : s.expRushEpa;
      out.push(
        `${s.team} is ${leans} (${Math.round(pr * 100)}% pass), so its ${pr >= 0.62 ? "passing" : "running"} matchup (${f2(phase)}) drives most of its projection.`,
      );
    }
  }

  for (const m of [...p.away.mismatches, ...p.home.mismatches])
    out.push(`ELITE vs WEAK: ${m}.`);

  const eloFavHome = p.elo.spread >= 0;
  const eloFav = eloFavHome ? p.home.team : p.away.team;
  const agrees = eloFavHome === homeFav;
  out.push(
    `Elo second opinion: ${eloFav} by ${f1(p.elo.spread)} — ${agrees ? "agrees with" : "disagrees with"} the EPA model on the winner.`,
  );

  if (p.spreadLine !== null && p.spreadEdge !== null) {
    const mktFav = p.spreadLine >= 0 ? p.home.team : p.away.team;
    const lean = p.spreadEdge >= 0 ? p.home.team : p.away.team;
    // spreadLine is the expected home margin, so the home side's line is its negative.
    const leanLine = p.spreadEdge >= 0 ? -p.spreadLine : p.spreadLine;
    out.push(
      `Market has ${mktFav} by ${f1(p.spreadLine)}. The model is ${f1(p.spreadEdge)} points more bullish on ${lean}, ` +
        `so it leans ${lean} ${spreadText(leanLine)}.`,
    );
  }
  if (p.totalLine !== null && p.totalEdge !== null) {
    out.push(
      `Total: model ${p.total.toFixed(1)} vs market ${p.totalLine} — leans ${p.totalEdge >= 0 ? "over" : "under"} by ${f1(p.totalEdge)}.`,
    );
  }
  return out;
}

export function pointsFormula(s: SideBreakdown): string {
  return `${LEAGUE_PTS} + ${s.expEpa.toFixed(3)} × ${PLAYS} = ${s.points.toFixed(1)}`;
}

/** +3.5 / −3.5 / PK */
export function spreadText(n: number): string {
  if (Math.abs(n) < 0.05) return "PK";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`;
}
