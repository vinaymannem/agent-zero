import Image from "next/image";
import { notFound } from "next/navigation";
import {
  PERIODS,
  getGameDetail,
  isOut,
  parsePeriod,
  type GameDetail,
  type Injury,
  type Period,
  type TeamDetail,
} from "@/lib/nba";

/**
 * Resolves the route's game: 404s if it doesn't exist, returns null if ESPN
 * fails. Cached, so the layout and each tab share one fetch.
 */
export async function loadGame(
  params: Promise<{ gameId: string }>,
): Promise<GameDetail | null> {
  const { gameId } = await params;
  if (!/^\d+$/.test(gameId)) notFound();
  let game;
  try {
    game = await getGameDetail(gameId);
  } catch {
    return null;
  }
  if (!game) notFound();
  return game;
}

/** The `?period=` the page was opened with (defaults to the full game). */
export async function loadPeriod(
  searchParams: Promise<Record<string, string | string[] | undefined>>,
): Promise<Period> {
  return parsePeriod((await searchParams).period);
}

/** "Final", "1st quarter", "1st half". */
export const periodLong = (p: Period) =>
  PERIODS.find((x) => x.id === p)!.long;

export function LoadError() {
  return (
    <p className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
      Couldn&apos;t load this game. Try refreshing in a minute.
    </p>
  );
}

export function TeamLabel({ team }: { team: TeamDetail }) {
  return (
    <div className="mb-2 flex items-center gap-2">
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
      <span className="text-xs uppercase tracking-wide text-zinc-500">
        {team.side}
      </span>
    </div>
  );
}

export function StatusBadge({ injury }: { injury: Injury }) {
  const out = isOut(injury);
  const stale = !out && injury.status === "Out";
  const label = out
    ? "Out"
    : stale
      ? (injury.designation ?? "GTD")
      : (injury.designation ?? injury.status);
  const title = stale
    ? `ESPN still lists Out${injury.designation ? ` (fantasy tag: ${injury.designation})` : ""}${injury.returnDate ? `; expected return ${injury.returnDate.slice(0, 10)}` : ""}`
    : injury.status;
  return (
    <span
      title={title}
      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
        out
          ? "bg-red-500/10 text-red-600 dark:text-red-400"
          : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
      }`}
    >
      {label}
    </span>
  );
}

export function Stat({
  value,
  sub,
  title,
  className,
}: {
  value: number | null;
  sub: string;
  title?: string;
  className: string;
}) {
  return (
    <div className={className} title={title}>
      <div className="font-mono text-base font-semibold tabular-nums">
        {value === null ? "—" : value.toFixed(1)}
      </div>
      <div className="text-[10px] text-zinc-500">{sub}</div>
    </div>
  );
}

export function CardsSkeleton() {
  return (
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <div className="h-72 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
      <div className="h-72 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
    </div>
  );
}

export type SideScore = { team: TeamDetail; points: number; detail: string };

/** One row: both teams' predicted points, the total and the margin. */
export function ScorePrediction({
  away,
  home,
  warning,
}: {
  away: SideScore;
  home: SideScore;
  warning?: string;
}) {
  const diff = home.points - away.points;
  const side = ({ team, points, detail }: SideScore) => (
    <div className="flex cursor-help items-center gap-3" title={detail}>
      {team.logo && (
        <Image
          src={team.logo}
          alt=""
          width={28}
          height={28}
          className="h-7 w-7"
        />
      )}
      <span className="font-semibold">{team.abbr}</span>
      <span className="font-mono text-2xl font-semibold tabular-nums">
        {points.toFixed(1)}
      </span>
    </div>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <div className="flex items-center gap-6">
        {side(away)}
        <span className="text-zinc-400">–</span>
        {side(home)}
      </div>
      <div className="flex gap-6 text-sm">
        <span>
          <span className="text-zinc-500">Total </span>
          <span className="font-mono font-semibold tabular-nums">
            {(away.points + home.points).toFixed(1)}
          </span>
        </span>
        <span>
          <span className="text-zinc-500">Margin </span>
          <span className="font-mono font-semibold tabular-nums">
            {Math.abs(diff) < 0.05
              ? "Even"
              : `${diff > 0 ? home.team.abbr : away.team.abbr} by ${Math.abs(diff).toFixed(1)}`}
          </span>
        </span>
      </div>
      {warning && (
        <p className="w-full text-xs text-amber-600 dark:text-amber-400">
          {warning}
        </p>
      )}
    </div>
  );
}

export function PredictionBox({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
      <div className="mb-3 text-xs uppercase tracking-wide text-zinc-500">
        {title}
      </div>
      {children}
    </div>
  );
}
