// Writes sample tracked bets to .data/bets.json for local viz (gitignored).
// Usage: node scripts/seed-bets.mjs   (overwrites .data/bets.json)
import { mkdirSync, writeFileSync } from "node:fs";

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");

const NBA = ["BOS","NYK","MIL","DEN","LAL","GS","PHX","MIA","DAL","OKC","MIN","CLE","PHI","SAC"];
const NFL = ["KC","BUF","PHI","DET","BAL","SF","DAL","GB","MIN","HOU","LAC","SEA"];
const profit = (o) => (o < 0 ? 100 / -o : o / 100);

function makeBets(league, date, n, pending) {
  const teams = league === "NBA" ? NBA : NFL;
  const out = [];
  for (let i = 0; i < n; i++) {
    const [a, h] = [...teams].sort(() => rnd() - 0.5);
    const market = pick(["Spread", "Total", "Moneyline"]);
    const side = market === "Total" ? pick(["over", "under"]) : pick(["home", "away"]);
    const line = market === "Moneyline" ? undefined : market === "Total" ? 210 + Math.round(rnd() * 20) + 0.5 : -(1 + Math.round(rnd() * 9)) + 0.5;
    const odds = market === "Moneyline" ? pick([-180, -130, 110, 150, 220]) : pick([-115, -110, -105]);
    const gameId = `${league}${date}${i}`;
    const ev = +(0.02 + rnd() * 0.12).toFixed(3);
    const bet = {
      league, id: `${gameId}:${market}`, date, gameId, matchup: `${a} @ ${h}`,
      startTime: `${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T${String(23 + (i % 2) ).padStart(2,"0")}:${pick(["00","30"])}:00Z`,
      market, side, line, odds,
      label: market === "Total" ? `${side === "over" ? "Over" : "Under"} ${line}` : market === "Spread" ? `${side === "home" ? h : a} ${line}` : `${side === "home" ? h : a} ML`,
      verdict: ev > 0.06 ? "value" : "lean",
      modelProb: +(0.52 + rnd() * 0.1).toFixed(3), ev,
      projected: { away: 105 + Math.round(rnd() * 15), home: 105 + Math.round(rnd() * 15) },
      recordedAt: `${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}T22:00:00Z`,
    };
    if (!pending) {
      const r = rnd();
      bet.result = r < 0.52 ? "win" : r < 0.97 ? "loss" : "push";
      bet.profit = bet.result === "win" ? +profit(odds).toFixed(4) : bet.result === "loss" ? -1 : 0;
      bet.final = { away: 98 + Math.round(rnd() * 30), home: 98 + Math.round(rnd() * 30) };
    }
    out.push(bet);
  }
  return out;
}

const all = {};
const today = new Date("2026-12-11T12:00:00Z");
for (let i = 0; i < 12; i++) {
  const d = new Date(today - i * 864e5);
  const date = ymd(d);
  all[date] = makeBets("NBA", date, 2 + Math.floor(rnd() * 5), i === 0);
  if (d.getUTCDay() === 3) all[date].push(...makeBets("NFL", date, 4, i === 0));
}
mkdirSync(".data", { recursive: true });
writeFileSync(".data/bets.json", JSON.stringify(all, null, 2));
console.log(`Wrote ${Object.values(all).flat().length} bets across ${Object.keys(all).length} days`);
