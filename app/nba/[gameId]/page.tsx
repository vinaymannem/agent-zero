import { Suspense } from "react";
import {
  getPeriodLines,
  type GameDetail,
  type GameLines,
  type Period,
} from "@/lib/nba";
import {
  VALUE_THRESHOLD,
  finalProjection,
  periodSd,
  valueAnalysis,
  type FinalProjection,
  type MarketValue,
  type Pick,
} from "@/lib/projection";
import { GameFlowTracker } from "./game-flow";
import {
  LoadError,
  PredictionBox,
  ScorePrediction,
  loadGame,
  loadPeriod,
  periodLong,
} from "./shared";

export default function ValueTab({
  params,
  searchParams,
}: PageProps<"/nba/[gameId]">) {
  return (
    <Suspense
      fallback={
        <div className="mt-4 space-y-4">
          <div className="h-28 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
          <div className="h-64 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        </div>
      }
    >
      <Value params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Value({
  params,
  searchParams,
}: {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [game, period] = await Promise.all([
    loadGame(params),
    loadPeriod(searchParams),
  ]);
  if (!game) return <LoadError />;
  const [proj, lines] = await Promise.all([
    finalProjection(game, period),
    linesFor(game, period),
  ]);
  if (!proj) return <LoadError />;
  const label = periodLong(period);
  const sd = periodSd(period);

  return (
    <>
      <section className="mt-4">
        <h2 className="mb-1 text-base font-semibold tracking-tight">
          {label} score prediction
        </h2>
        <p className="mb-2 text-xs text-zinc-500">
          {sourceText(proj)}
          {period !== "full" && ` ${PERIOD_NOTE}`}
        </p>
        <PredictionBox title={`${label} projection`}>
          <ScorePrediction
            away={{
              team: game.away,
              points: proj.away,
              detail: detail(proj, "away"),
            }}
            home={{
              team: game.home,
              points: proj.home,
              detail: detail(proj, "home"),
            }}
          />
        </PredictionBox>
      </section>

      <section className="mt-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-base font-semibold tracking-tight">Bet value</h2>
          {lines && (
            <span className="text-xs text-zinc-500">
              vs {lines.provider} current {period === "full" ? "" : `${label} `}
              lines
            </span>
          )}
        </div>
        <ValueTable game={game} proj={proj} lines={lines} period={period} />
        <p className="mt-4 text-xs leading-5 text-zinc-500">
          Probabilities assume results land within a normal spread of ±
          {sd.margin.toFixed(1)} pts on the margin and ±{sd.total.toFixed(1)} on
          the total
          {period === "full"
            ? ""
            : " (full-game spread scaled by √ of game length)"}
          .
          {period !== "full" &&
            " A tied period pushes the moneyline, so its model % excludes ties."}
          &ldquo;Value&rdquo; means expected profit of at least{" "}
          {Math.round(VALUE_THRESHOLD * 100)}¢ per $1 after the book&apos;s vig.
          This is a simple stats model with no adjustment for pace, rest, or
          travel, and the market is usually sharper — treat flags as a starting
          point, not a bet slip.
        </p>
      </section>

      <Suspense
        fallback={
          <div className="mt-5 h-80 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        }
      >
        <GameFlowTracker game={game} proj={proj} period={period} />
      </Suspense>
    </>
  );
}

const PERIOD_NOTE =
  "Each starter's blend is scaled by the share of their points they score in this period, and bench and court numbers use only this period's points (from this season's play-by-play).";

/** Full-game lines come with the game; 1Q / 1H lines are a separate fetch. */
async function linesFor(
  game: GameDetail,
  period: Period,
): Promise<GameLines | undefined> {
  if (period === "full") return game.lines;
  try {
    return (await getPeriodLines(game.id, game.home.id))[period];
  } catch {
    return undefined;
  }
}

function sourceText(p: FinalProjection) {
  if (p.sources.length === 2)
    return "Average of the lineup model (starters' blend + bench) and the court model (frontcourt + backcourt).";
  if (p.sources[0] === "court")
    return "Court model only (frontcourt + backcourt) — lineup model inputs didn't fully load.";
  return "Lineup model only (starters' blend + bench) — court data didn't load.";
}

function detail(p: FinalProjection, side: "away" | "home") {
  const parts: string[] = [];
  if (p.sources.includes("lineup") && p.lineup)
    parts.push(`Lineup ${p.lineup[side].total.toFixed(1)}`);
  if (p.sources.includes("court") && p.court)
    parts.push(`Court ${p.court[side].total.toFixed(1)}`);
  return parts.join(" · ");
}

function ValueTable({
  game,
  proj,
  lines,
  period,
}: {
  game: GameDetail;
  proj: FinalProjection;
  lines?: GameLines;
  period: Period;
}) {
  if (!lines) {
    return (
      <p className="surface-3d rounded-2xl border border-black/5 bg-white p-4 text-sm text-zinc-500 dark:border-white/10 dark:bg-zinc-950">
        No sportsbook {period === "full" ? "" : `${periodLong(period)} `}lines
        posted for this game yet.
      </p>
    );
  }
  const rows = valueAnalysis(game, proj, lines, period);
  return (
    <div className="surface-3d overflow-x-auto rounded-2xl border border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="border-b border-black/5 text-[10px] uppercase tracking-wide text-zinc-500 dark:border-white/10">
          <tr className="text-right">
            <th className="px-5 py-3 text-left font-medium">Market</th>
            <th className="px-3 py-3 text-left font-medium">Model</th>
            <th className="px-3 py-3 text-left font-medium">Best side</th>
            <th className="px-3 py-3 font-medium">Edge</th>
            <th className="px-3 py-3 font-medium">Model %</th>
            <th className="px-3 py-3 font-medium">Break-even</th>
            <th className="px-3 py-3 font-medium">EV / $1</th>
            <th className="px-5 py-3 font-medium">Verdict</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5 dark:divide-white/10">
          {rows.map((r) => (
            <Row key={r.market} r={r} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

const pct = (p: number) => `${(p * 100).toFixed(1)}%`;
const odds = (o: number) => (o > 0 ? `+${o}` : `${o}`);
const money = (e: number) => `${e >= 0 ? "+" : "−"}$${Math.abs(e).toFixed(3)}`;

function Row({ r }: { r: MarketValue }) {
  const { best } = r;
  return (
    <tr className="text-right tabular-nums">
      <td className="px-4 py-2.5 text-left font-medium">{r.market}</td>
      <td className="px-3 py-4 text-left font-mono text-zinc-500">{r.model}</td>
      <td className="px-3 py-4 text-left" title={otherTitle(r.other)}>
        <span className="font-semibold">{best.label}</span>
        <span className="ml-1.5 font-mono text-xs text-zinc-500">
          {odds(best.odds)}
        </span>
      </td>
      <td className="px-3 py-4 font-mono">
        {r.edgePts === undefined
          ? "—"
          : `${r.edgePts >= 0 ? "+" : "−"}${Math.abs(r.edgePts).toFixed(1)}`}
      </td>
      <td className="px-3 py-4 font-mono">{pct(best.modelProb)}</td>
      <td className="px-3 py-4 font-mono text-zinc-500">
        {pct(best.impliedProb)}
      </td>
      <td
        className={`px-3 py-4 font-mono ${best.ev > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}
      >
        {money(best.ev)}
      </td>
      <td className="px-4 py-2.5">
        <Verdict v={r.verdict} />
      </td>
    </tr>
  );
}

function otherTitle(o: Pick) {
  return `Other side: ${o.label} ${odds(o.odds)} · model ${pct(o.modelProb)} · EV ${money(o.ev)}`;
}

function Verdict({ v }: { v: MarketValue["verdict"] }) {
  const map = {
    value: [
      "Value",
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
    ],
    lean: ["Lean", "bg-amber-500/15 text-amber-700 dark:text-amber-400"],
    none: ["No value", "bg-black/5 text-zinc-500 dark:bg-white/10"],
  } as const;
  const [label, cls] = map[v];
  return (
    <span
      className={`rounded px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${cls}`}
    >
      {label}
    </span>
  );
}
