import { Suspense } from "react";
import {
  blendPpg,
  getBenchPpg,
  getPlayerScoring,
  type TeamDetail,
} from "@/lib/nba";
import { lineupProjection, type LineupProjection } from "@/lib/projection";
import {
  CardsSkeleton,
  LoadError,
  PredictionBox,
  ScorePrediction,
  Stat,
  StatusBadge,
  TeamLabel,
  loadGame,
} from "../shared";

export default function LineupsTab({
  params,
}: PageProps<"/nba/[gameId]/lineups">) {
  return (
    <Suspense fallback={<CardsSkeleton />}>
      <Lineups params={params} />
    </Suspense>
  );
}

async function Lineups({ params }: { params: Promise<{ gameId: string }> }) {
  const game = await loadGame(params);
  if (!game) return <LoadError />;

  return (
    <>
      <section className="mt-6">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold tracking-tight">
            Projected starting lineups
          </h2>
          <span className="text-xs text-zinc-500">
            Depth chart adjusted for injuries
          </span>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <LineupCard team={game.away} opponent={game.home} />
          <LineupCard team={game.home} opponent={game.away} />
        </div>
        <PredictionBox title="Projected final score · starters' blend + bench">
          <Suspense
            fallback={
              <div className="h-8 w-72 animate-pulse rounded bg-black/5 dark:bg-white/10" />
            }
          >
            <ProjectedFinal away={game.away} home={game.home} />
          </Suspense>
        </PredictionBox>
      </section>

      <section className="mt-8">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">
          Injury report
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <InjuryCard team={game.away} />
          <InjuryCard team={game.home} />
        </div>
      </section>
    </>
  );
}

function LineupCard({
  team,
  opponent,
}: {
  team: TeamDetail;
  opponent: TeamDetail;
}) {
  return (
    <div className="rounded-2xl border border-black/5 bg-white p-5 dark:border-white/10 dark:bg-zinc-950">
      <div className="flex items-start justify-between">
        <TeamLabel team={team} />
        <div className="flex gap-3 text-right text-[10px] uppercase leading-tight tracking-wide text-zinc-500">
          <span className="w-14">
            PPG
            <br />
            this season
          </span>
          <span className="w-16">
            PPG vs {opponent.abbr}
            <br />
            weighted
          </span>
          <span className="w-14 text-emerald-600 dark:text-emerald-400">
            Blend
            <br />
            avg of both
          </span>
        </div>
      </div>
      <ul className="divide-y divide-black/5 dark:divide-white/10">
        {team.lineup.map((s) => (
          <li key={s.position} className="flex items-center gap-3 py-3">
            <span className="w-8 font-mono text-xs text-zinc-500">
              {s.position}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{s.name}</span>
                {s.injury && <StatusBadge injury={s.injury} />}
              </div>
              {s.replaces && (
                <div className="text-xs text-zinc-500">
                  In for {s.replaces.name}
                  {s.replaces.injury?.detail &&
                    ` (${s.replaces.injury.detail})`}
                </div>
              )}
            </div>
            {s.playerId && (
              <Suspense
                fallback={
                  <span className="h-8 w-[13rem] animate-pulse rounded bg-black/5 dark:bg-white/10" />
                }
              >
                <PlayerPpg playerId={s.playerId} opponent={opponent.abbr} />
              </Suspense>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between rounded-xl bg-black/[.03] px-3 py-2.5 dark:bg-white/[.04]">
        <span className="text-sm">
          Bench PPG
          <span className="ml-1.5 text-xs text-zinc-500">
            {team.side === "home" ? "home games" : "road games"} · this season
          </span>
        </span>
        <Suspense
          fallback={
            <span className="h-8 w-12 animate-pulse rounded bg-black/5 dark:bg-white/10" />
          }
        >
          <BenchPpg team={team} />
        </Suspense>
      </div>
    </div>
  );
}

async function ProjectedFinal({
  away,
  home,
}: {
  away: TeamDetail;
  home: TeamDetail;
}) {
  const [a, h] = await Promise.all([
    lineupProjection(away, home),
    lineupProjection(home, away),
  ]);
  const missing = a.missing + h.missing;
  const side = (team: TeamDetail, p: LineupProjection) => ({
    team,
    points: p.total,
    detail: `Starters ${p.starters.toFixed(1)} + bench ${p.bench === null ? "—" : p.bench.toFixed(1)}`,
  });
  return (
    <ScorePrediction
      away={side(away, a)}
      home={side(home, h)}
      warning={
        missing
          ? `${missing} input${missing === 1 ? "" : "s"} couldn't load, so the projection is low.`
          : undefined
      }
    />
  );
}

async function BenchPpg({ team }: { team: TeamDetail }) {
  let stats;
  try {
    stats = await getBenchPpg(team.id, team.side);
  } catch {
    return (
      <span className="text-xs text-zinc-400" title="Couldn't load bench stats">
        —
      </span>
    );
  }
  return (
    <div className="w-14 text-right">
      <div className="font-mono text-base font-semibold tabular-nums">
        {stats.ppg === null ? "—" : stats.ppg.toFixed(1)}
      </div>
      <div className="text-[10px] text-zinc-500">
        {stats.games} {stats.games === 1 ? "game" : "games"}
      </div>
    </div>
  );
}

async function PlayerPpg({
  playerId,
  opponent,
}: {
  playerId: string;
  opponent: string;
}) {
  let stats;
  try {
    stats = await getPlayerScoring(playerId, opponent);
  } catch {
    return (
      <span className="text-xs text-zinc-400" title="Couldn't load stats">
        —
      </span>
    );
  }
  const vsTitle =
    stats.careerPpg === null
      ? `No regular-season games vs ${opponent}`
      : `Each season counts half as much as the one after it. Unweighted career avg: ${stats.careerPpg.toFixed(1)} PPG`;
  const { value: blend, sources } = blendPpg(stats);
  const blendSub = sources === 2 ? "avg" : sources === 1 ? "1 source" : "";
  const blendTitle =
    sources === 2
      ? "Average of this season's PPG and weighted PPG vs " + opponent
      : stats.seasonPpg !== null
        ? `No history vs ${opponent}; showing this season's PPG`
        : stats.ppg !== null
          ? `No games this season; showing weighted PPG vs ${opponent}`
          : undefined;
  return (
    <div className="flex gap-3 text-right">
      <Stat
        value={stats.seasonPpg}
        sub={`${stats.seasonGp} GP`}
        className="w-14"
      />
      <Stat
        value={stats.ppg}
        sub={`${stats.gp} ${stats.gp === 1 ? "game" : "games"}`}
        title={vsTitle}
        className="w-16 cursor-help"
      />
      <Stat
        value={blend}
        sub={blendSub}
        title={blendTitle}
        className="w-14 cursor-help text-emerald-600 dark:text-emerald-400"
      />
    </div>
  );
}

function InjuryCard({ team }: { team: TeamDetail }) {
  return (
    <div className="rounded-2xl border border-black/5 bg-white p-5 dark:border-white/10 dark:bg-zinc-950">
      <TeamLabel team={team} />
      {team.injuries.length === 0 ? (
        <p className="py-3 text-sm text-zinc-500">No reported injuries.</p>
      ) : (
        <ul className="divide-y divide-black/5 dark:divide-white/10">
          {team.injuries.map((i) => (
            <li
              key={i.playerId}
              className="flex items-center gap-3 py-3 text-sm"
            >
              <span className="w-8 font-mono text-xs text-zinc-500">
                {i.position}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">
                {i.name}
              </span>
              <span className="text-zinc-500">{i.detail}</span>
              <StatusBadge injury={i} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
