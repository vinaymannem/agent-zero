import { Suspense } from "react";
import Image from "next/image";
import {
  blendPpg,
  getCourtSplits,
  getPeriodShare,
  getPlayerScoring,
  type Court,
  type CourtSplits,
  type Period,
  type Starter,
  type TeamDetail,
} from "@/lib/nba";
import {
  CardsSkeleton,
  LoadError,
  PredictionBox,
  ScorePrediction,
  StatusBadge,
  loadGame,
  loadPeriod,
  periodLong,
} from "../shared";

export default function MatchupsTab({
  params,
  searchParams,
}: PageProps<"/nba/[gameId]/matchups">) {
  return (
    <Suspense fallback={<CardsSkeleton />}>
      <Matchups params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Matchups({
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
  const { away, home } = game;
  const scope = period === "full" ? "all games" : `${period.toUpperCase()} only`;

  return (
    <>
      <section className="mt-4">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-base font-semibold tracking-tight">
            Frontcourt &amp; backcourt
          </h2>
          <span className="text-xs text-zinc-500">
            Offense vs. opposing defense · this season, {scope}
          </span>
        </div>
        <Suspense
          fallback={
            <div className="grid gap-3 md:grid-cols-2">
              <div className="h-48 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
              <div className="h-48 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
            </div>
          }
        >
          <CourtMatchups away={away} home={home} period={period} />
        </Suspense>
      </section>

      <section className="mt-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-base font-semibold tracking-tight">
            Starters head to head
          </h2>
          <span className="text-xs text-zinc-500">
            Projected starters by position
            {period !== "full" &&
              ` · scaled to each player's ${period.toUpperCase()} scoring share`}
          </span>
        </div>
        <div className="overflow-hidden surface-3d rounded-2xl border border-black/5 bg-white dark:border-white/10 dark:bg-zinc-950">
          <div className="grid grid-cols-[1fr_3rem_1fr] items-center gap-4 border-b border-black/5 px-5 py-3 text-xs dark:border-white/10">
            <TeamHead team={away} period={period} />
            <span />
            <TeamHead team={home} period={period} alignRight />
          </div>
          <ul className="divide-y divide-black/5 dark:divide-white/10">
            {away.lineup.map((a, i) => {
              const h = home.lineup[i];
              return (
                <li
                  key={a.position}
                  className="grid grid-cols-[1fr_3rem_1fr] items-center gap-4 px-4 py-2.5"
                >
                  <Suspense fallback={<Side starter={a} />}>
                    <ScoredSide
                      starter={a}
                      team={away}
                      opponent={home}
                      period={period}
                    />
                  </Suspense>
                  <span className="text-center font-mono text-xs text-zinc-500">
                    {a.position}
                  </span>
                  <Suspense fallback={<Side starter={h} alignRight />}>
                    <ScoredSide
                      starter={h}
                      team={home}
                      opponent={away}
                      period={period}
                      alignRight
                    />
                  </Suspense>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </>
  );
}

async function CourtMatchups({
  away,
  home,
  period,
}: {
  away: TeamDetail;
  home: TeamDetail;
  period: Period;
}) {
  let a: CourtSplits, h: CourtSplits;
  try {
    [a, h] = await Promise.all([
      getCourtSplits(away.id, period),
      getCourtSplits(home.id, period),
    ]);
  } catch {
    return <LoadError />;
  }
  const courts: { court: Court; label: string; positions: string }[] = [
    { court: "front", label: "Frontcourt", positions: "Forwards & centers" },
    { court: "back", label: "Backcourt", positions: "Guards" },
  ];
  // Predicted points = expected frontcourt + expected backcourt, where each
  // expected value is the mean of what the offense scores and the defense allows.
  const expected = (off: CourtSplits, def: CourtSplits, court: Court) =>
    (off.scored[court] + def.allowed[court]) / 2;
  const side = (team: TeamDetail, off: CourtSplits, def: CourtSplits) => {
    const front = expected(off, def, "front");
    const back = expected(off, def, "back");
    return {
      team,
      points: front + back,
      detail: `Frontcourt ${front.toFixed(1)} + backcourt ${back.toFixed(1)}`,
    };
  };

  return (
    <>
      <div className="grid gap-3 md:grid-cols-2">
        {courts.map(({ court, label, positions }) => (
          <div
            key={court}
            className="surface-3d rounded-2xl border border-black/5 bg-white p-4 dark:border-white/10 dark:bg-zinc-950"
          >
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="font-semibold">{label}</h3>
              <span className="text-xs text-zinc-500">{positions}</span>
            </div>
            <div className="mb-1 grid grid-cols-[1fr_4.5rem_4.5rem_4.5rem] gap-2 text-right text-[10px] uppercase tracking-wide text-zinc-500">
              <span className="text-left">Offense vs defense</span>
              <span>Scores</span>
              <span>Allows</span>
              <span className="text-emerald-600 dark:text-emerald-400">
                Expected
              </span>
            </div>
            <ul className="divide-y divide-black/5 dark:divide-white/10">
              <CourtRow
                offense={away}
                off={a}
                defense={home}
                def={h}
                court={court}
              />
              <CourtRow
                offense={home}
                off={h}
                defense={away}
                def={a}
                court={court}
              />
            </ul>
          </div>
        ))}
      </div>
      <PredictionBox
        title={`Projected ${periodLong(period).toLowerCase()} score · frontcourt + backcourt expected`}
      >
        <ScorePrediction away={side(away, a, h)} home={side(home, h, a)} />
      </PredictionBox>
    </>
  );
}

function CourtRow({
  offense,
  off,
  defense,
  def,
  court,
}: {
  offense: TeamDetail;
  off: CourtSplits;
  defense: TeamDetail;
  def: CourtSplits;
  court: Court;
}) {
  const scores = off.scored[court];
  const allows = def.allowed[court];
  const expected = (scores + allows) / 2;
  const edge = expected - scores;
  return (
    <li className="grid grid-cols-[1fr_4.5rem_4.5rem_4.5rem] items-center gap-2 py-3 text-right">
      <div className="flex min-w-0 items-center gap-2 text-left text-sm">
        {offense.logo && (
          <Image
            src={offense.logo}
            alt=""
            width={20}
            height={20}
            className="h-5 w-5"
          />
        )}
        <span className="font-semibold">{offense.abbr}</span>
        <span className="text-zinc-400">vs</span>
        {defense.logo && (
          <Image
            src={defense.logo}
            alt=""
            width={20}
            height={20}
            className="h-5 w-5"
          />
        )}
        <span className="font-semibold">{defense.abbr}</span>
      </div>
      <Num
        value={scores}
        sub={`${off.games} GP`}
        title={`${offense.abbr} ${court}court points per game`}
      />
      <Num
        value={allows}
        sub={`${def.games} GP`}
        title={`${court}court points per game ${defense.abbr} allows`}
      />
      <div title="Average of what the offense scores and what the defense allows">
        <div className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
          {expected.toFixed(1)}
        </div>
        <div
          className={`text-[10px] tabular-nums ${
            Math.abs(edge) < 0.05
              ? "text-zinc-500"
              : edge > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-red-600 dark:text-red-400"
          }`}
        >
          {edge >= 0 ? "+" : "−"}
          {Math.abs(edge).toFixed(1)} vs avg
        </div>
      </div>
    </li>
  );
}

function Num({
  value,
  sub,
  title,
}: {
  value: number;
  sub: string;
  title: string;
}) {
  return (
    <div title={title}>
      <div className="font-mono tabular-nums">{value.toFixed(1)}</div>
      <div className="text-[10px] text-zinc-500">{sub}</div>
    </div>
  );
}

function TeamHead({
  team,
  period,
  alignRight,
}: {
  team: TeamDetail;
  period: Period;
  alignRight?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-2 ${alignRight ? "flex-row-reverse" : ""}`}
    >
      {team.logo && (
        <Image
          src={team.logo}
          alt=""
          width={20}
          height={20}
          className="h-5 w-5"
        />
      )}
      <span className="font-semibold">{team.abbr}</span>
      <span className="ml-auto mr-auto" />
      <span className="uppercase tracking-wide text-zinc-500">
        {period === "full" ? "" : `${period.toUpperCase()} `}Season · Blend
      </span>
    </div>
  );
}

async function ScoredSide({
  starter,
  team,
  opponent,
  period,
  alignRight,
}: {
  starter: Starter;
  team: TeamDetail;
  opponent: TeamDetail;
  period: Period;
  alignRight?: boolean;
}) {
  const [stats, share] = starter.playerId
    ? await Promise.all([
        getPlayerScoring(starter.playerId, opponent.abbr),
        getPeriodShare(team.id, starter.playerId, period),
      ]).catch(() => [null, 1] as const)
    : [null, 1];
  const scale = (v: number | null | undefined) =>
    v === null || v === undefined ? null : v * share;
  return (
    <Side
      starter={starter}
      alignRight={alignRight}
      season={scale(stats?.seasonPpg)}
      blend={stats ? scale(blendPpg(stats).value) : null}
    />
  );
}

function Side({
  starter,
  alignRight,
  season,
  blend,
}: {
  starter?: Starter;
  alignRight?: boolean;
  season?: number | null;
  blend?: number | null;
}) {
  if (!starter) return <span />;
  const fmt = (v?: number | null) =>
    v === undefined ? "…" : v === null ? "—" : v.toFixed(1);
  return (
    <div
      className={`flex items-center gap-4 ${alignRight ? "flex-row-reverse text-right" : ""}`}
    >
      <div className="min-w-0 flex-1">
        <div
          className={`flex items-center gap-2 ${alignRight ? "justify-end" : ""}`}
        >
          <span className="truncate font-medium">{starter.name}</span>
          {starter.injury && <StatusBadge injury={starter.injury} />}
        </div>
        {starter.replaces && (
          <div className="text-xs text-zinc-500">
            In for {starter.replaces.name}
          </div>
        )}
      </div>
      <div
        className={`flex gap-3 font-mono tabular-nums ${alignRight ? "flex-row-reverse" : ""}`}
      >
        <span className="w-10 text-right text-zinc-500">{fmt(season)}</span>
        <span className="w-10 text-right font-semibold text-emerald-600 dark:text-emerald-400">
          {fmt(blend)}
        </span>
      </div>
    </div>
  );
}
