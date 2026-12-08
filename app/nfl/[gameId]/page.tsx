import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getNflGameHeader, type NflTeamHeader } from "@/lib/nfl";
import {
  LEAGUE_PTS,
  PLAYS,
  nflPicks,
  type SideBreakdown,
} from "@/lib/nfl-model";
import {
  getOrRunNflGamePrediction,
  type StoredNflGame,
} from "@/lib/nfl-predictions";
import { pointsFormula, rationale, spreadText } from "@/lib/nfl-rationale";
import { LocalTime } from "@/app/nba/local-time";

export default function NflGamePage({ params }: PageProps<"/nfl/[gameId]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">
      <Link href="/nfl" className="text-sm text-zinc-500 hover:text-foreground">
        ← This week&apos;s games
      </Link>
      <Suspense
        fallback={
          <div className="mt-4 h-96 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        }
      >
        <Game params={params} />
      </Suspense>
    </main>
  );
}

const card =
  "surface-3d rounded-2xl border border-black/5 bg-white p-4 dark:border-white/10 dark:bg-zinc-950";
const epa = (x: number | null) =>
  x === null ? "—" : (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(3);

async function Game({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  if (!/^\d+$/.test(gameId)) notFound();

  let header, pred: StoredNflGame | null;
  try {
    // No stored prediction yet → runs the model for this game's week now
    // (plays through the prior week only), so the first load is slower.
    [header, { prediction: pred }] = await Promise.all([
      getNflGameHeader(gameId),
      getOrRunNflGamePrediction(gameId),
    ]);
  } catch (e) {
    return (
      <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-400">
        {e instanceof Error ? e.message : "Couldn't load this game."}
      </p>
    );
  }
  if (!header) notFound();

  return (
    <>
      <Header header={header} />
      {pred ? (
        <Prediction pred={pred} header={header} />
      ) : (
        <p className={`${card} mt-4 text-sm text-zinc-500`}>
          No prediction available: this game isn&apos;t in the regular-season
          schedule, or it&apos;s Week 1 with no earlier plays to rate teams on.
        </p>
      )}
    </>
  );
}

function Header({
  header,
}: {
  header: NonNullable<Awaited<ReturnType<typeof getNflGameHeader>>>;
}) {
  const showScore = header.state !== "pre";
  const side = (t: NflTeamHeader, right?: boolean) => (
    <div
      className={`flex items-center gap-4 ${right ? "flex-row-reverse text-right" : ""}`}
    >
      {t.logo && (
        <Image
          src={t.logo}
          alt=""
          width={56}
          height={56}
          className="h-14 w-14"
        />
      )}
      <div className="min-w-0">
        <div className="truncate text-base font-semibold">{t.name}</div>
        {t.record && <div className="text-sm text-zinc-500">{t.record}</div>}
      </div>
      {showScore && (
        <span
          className={`font-mono text-3xl tabular-nums ${right ? "mr-auto" : "ml-auto"}`}
        >
          {t.score}
        </span>
      )}
    </div>
  );
  return (
    <header className={`${card} mt-4 p-4`}>
      <div className="mb-3 text-center text-xs text-zinc-500">
        {header.state === "pre" ? (
          <LocalTime iso={header.startTime} />
        ) : (
          header.statusText
        )}
        {header.venue && <> · {header.venue}</>}
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        {side(header.away)}
        <span className="text-sm text-zinc-400">@</span>
        {side(header.home, true)}
      </div>
    </header>
  );
}

function Prediction({
  pred,
  header,
}: {
  pred: StoredNflGame;
  header: NonNullable<Awaited<ReturnType<typeof getNflGameHeader>>>;
}) {
  const { away, home } = pred;
  const fav = pred.margin >= 0 ? home : away;
  const pFav = pred.margin >= 0 ? pred.pHome : 1 - pred.pHome;
  return (
    <>
      <section className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <div className="mb-3 text-xs uppercase tracking-wide text-zinc-500">
          Model prediction
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <div className="flex items-center gap-6 font-mono text-xl font-semibold tabular-nums">
            <span>
              <span className="mr-2 font-sans text-base">{away.team}</span>
              {away.points.toFixed(1)}
            </span>
            <span className="text-zinc-400">–</span>
            <span>
              <span className="mr-2 font-sans text-base">{home.team}</span>
              {home.points.toFixed(1)}
            </span>
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <Stat
              label="Winner"
              value={`${fav.team} (${Math.round(pFav * 100)}%)`}
            />
            <Stat
              label="Margin"
              value={`${fav.team} by ${Math.abs(pred.margin).toFixed(1)}`}
            />
            <Stat label="Total" value={pred.total.toFixed(1)} />
          </div>
        </div>
      </section>

      <section className="mt-4 grid gap-3 md:grid-cols-2">
        <MarketCard
          title="Spread"
          verdict={nflPicks(pred).find((x) => x.market === "Spread")?.verdict}
          market={
            pred.spreadLine === null
              ? "—"
              : `${pred.spreadLine >= 0 ? home.team : away.team} ${spreadText(-Math.abs(pred.spreadLine))}`
          }
          model={`${fav.team} ${spreadText(-Math.abs(pred.margin))}`}
          edge={pred.spreadEdge}
          lean={
            pred.spreadEdge === null || pred.spreadLine === null
              ? undefined
              : pred.spreadEdge >= 0
                ? `${home.team} ${spreadText(-pred.spreadLine)}`
                : `${away.team} ${spreadText(pred.spreadLine)}`
          }
        />
        <MarketCard
          title="Total"
          verdict={nflPicks(pred).find((x) => x.market === "Total")?.verdict}
          market={pred.totalLine === null ? "—" : String(pred.totalLine)}
          model={pred.total.toFixed(1)}
          edge={pred.totalEdge}
          lean={
            pred.totalEdge === null || pred.totalLine === null
              ? undefined
              : `${pred.totalEdge >= 0 ? "Over" : "Under"} ${pred.totalLine}`
          }
        />
      </section>

      <section className="mt-5">
        <h2 className="mb-3 text-base font-semibold tracking-tight">Why</h2>
        <ul className={`${card} space-y-2.5 text-sm leading-6`}>
          {rationale(pred).map((r, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
              <span>{r}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-5">
        <h2 className="mb-1 text-base font-semibold tracking-tight">
          How the score is built
        </h2>
        <p className="mb-3 text-xs text-zinc-500">
          Each offense meets the opposing defense halfway (EPA per play,
          recency-weighted with a 3-week half-life), blended by the team&apos;s
          pass rate. Points = {LEAGUE_PTS} + EPA × {PLAYS} plays.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <Breakdown s={away} opp={home} logo={header.away.logo} />
          <Breakdown s={home} opp={away} logo={header.home.logo} />
        </div>
      </section>

      <p className="mt-4 text-xs leading-5 text-zinc-500">
        Ratings use plays through Week {pred.throughWeek}; generated{" "}
        {new Date(pred.generatedAt).toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "America/New_York",
          timeZoneName: "short",
        })}
        . In backtests this model picks winners better than it beats the spread
        — treat leans as information, not bets.
      </p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <span className="text-zinc-500">{label} </span>
      <span className="font-mono font-semibold tabular-nums">{value}</span>
    </span>
  );
}

function MarketCard({
  title,
  market,
  model,
  edge,
  lean,
  verdict,
}: {
  title: string;
  market: string;
  model: string;
  edge: number | null;
  lean?: string;
  verdict?: "value" | "lean";
}) {
  const ring =
    verdict === "value"
      ? "ring-1 ring-emerald-500/50"
      : verdict === "lean"
        ? "ring-1 ring-amber-400/60"
        : "";
  return (
    <div className={`${card} ${ring}`}>
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-semibold">{title}</h3>
        {lean && edge !== null && (
          <span className="flex items-center gap-2 text-sm">
            {verdict && (
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  verdict === "value"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                }`}
              >
                {verdict}
              </span>
            )}
            <span className="font-semibold">{lean}</span>
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <Cell label="Market" value={market} />
        <Cell label="Model" value={model} />
        <Cell
          label="Gap"
          value={edge === null ? "—" : `${Math.abs(edge).toFixed(1)} pts`}
        />
      </div>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div className="font-mono tabular-nums">{value}</div>
    </div>
  );
}

function Breakdown({
  s,
  opp,
  logo,
}: {
  s: SideBreakdown;
  opp: SideBreakdown;
  logo?: string;
}) {
  const r = s.ratings;
  const o = opp.ratings;
  const row = (
    label: string,
    off: string,
    offRank: number | null,
    def: string,
    defRank: number | null,
    exp: string,
  ) => (
    <tr className="text-right tabular-nums">
      <td className="py-2 text-left">{label}</td>
      <td className="py-2 font-mono">
        {off}
        {offRank !== null && (
          <span className="ml-1 text-xs text-zinc-500">#{offRank}</span>
        )}
      </td>
      <td className="py-2 font-mono">
        {def}
        {defRank !== null && (
          <span className="ml-1 text-xs text-zinc-500">#{defRank}</span>
        )}
      </td>
      <td className="py-2 font-mono font-semibold">{exp}</td>
    </tr>
  );
  return (
    <div className={card}>
      <div className="mb-2 flex items-center gap-2">
        {logo && (
          <Image src={logo} alt="" width={20} height={20} className="h-5 w-5" />
        )}
        <span className="font-semibold">{s.team} offense</span>
        <span className="text-xs text-zinc-500">vs {opp.team} defense</span>
      </div>
      <table className="w-full text-sm">
        <thead className="text-[10px] uppercase tracking-wide text-zinc-500">
          <tr className="text-right">
            <th className="py-1 text-left font-medium">EPA / play</th>
            <th className="py-1 font-medium">{s.team} O</th>
            <th className="py-1 font-medium">{opp.team} D allows</th>
            <th className="py-1 font-medium">Expected</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5 dark:divide-white/10">
          {row(
            "Pass",
            epa(r.offPass),
            r.rankOffPass,
            epa(o.defPass),
            o.rankDefPass,
            epa(s.expPassEpa),
          )}
          {row(
            "Rush",
            epa(r.offRush),
            r.rankOffRush,
            epa(o.defRush),
            o.rankDefRush,
            epa(s.expRushEpa),
          )}
          {row(
            "Inside run",
            epa(r.offInsideRun),
            null,
            epa(o.defInsideRun),
            null,
            "",
          )}
          {row(
            "Outside run",
            epa(r.offOutsideRun),
            null,
            epa(o.defOutsideRun),
            null,
            "",
          )}
        </tbody>
      </table>
      <div className="mt-3 space-y-1 border-t border-black/5 pt-3 text-sm dark:border-white/10">
        <div className="flex justify-between">
          <span className="text-zinc-500">Pass rate</span>
          <span className="font-mono">{Math.round(r.passRate * 100)}%</span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-500">Blended EPA / play</span>
          <span className="font-mono">{epa(s.expEpa)}</span>
        </div>
        <div className="flex justify-between font-semibold">
          <span>Points</span>
          <span className="font-mono">{pointsFormula(s)}</span>
        </div>
      </div>
    </div>
  );
}
