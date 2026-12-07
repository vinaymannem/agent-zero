import Image from "next/image";
import Link from "next/link";
import type { Game, Team } from "@/lib/nba";
import { LocalTime } from "./local-time";

export function GameCard({ game }: { game: Game }) {
  const { home, away, odds, state } = game;
  const showScore = state !== "pre";

  return (
    <Link
      href={`/nba/${game.id}`}
      className="block rounded-2xl border border-black/5 bg-white p-5 transition-colors hover:border-emerald-500/40 dark:border-white/10 dark:bg-zinc-950"
    >
      <div className="mb-4 flex items-center justify-between text-xs">
        <Status game={game} />
        <span className="truncate pl-4 text-zinc-500">
          {game.broadcasts.slice(0, 2).join(" · ")}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-4 gap-y-3 text-sm">
        <span className="text-xs uppercase tracking-wide text-zinc-500">Team</span>
        <span className="w-16 text-right text-xs uppercase tracking-wide text-zinc-500">Spread</span>
        <span className="w-16 text-right text-xs uppercase tracking-wide text-zinc-500">Total</span>
        <span className="w-12 text-right text-xs uppercase tracking-wide text-zinc-500">ML</span>

        <TeamRow
          team={away}
          showScore={showScore}
          winning={showScore && (away.score ?? 0) > (home.score ?? 0)}
          spread={odds?.spread?.away}
          spreadOdds={odds?.spread?.awayOdds}
          total={odds?.total?.line ? `o${odds.total.line}` : undefined}
          totalOdds={odds?.total?.overOdds}
          ml={odds?.moneyline?.away}
        />
        <TeamRow
          team={home}
          showScore={showScore}
          winning={showScore && (home.score ?? 0) > (away.score ?? 0)}
          spread={odds?.spread?.home}
          spreadOdds={odds?.spread?.homeOdds}
          total={odds?.total?.line ? `u${odds.total.line}` : undefined}
          totalOdds={odds?.total?.underOdds}
          ml={odds?.moneyline?.home}
        />
      </div>

      <div className="mt-4 flex justify-between text-xs text-zinc-500">
        <span className="truncate">{game.venue}</span>
        {odds && <span className="pl-4">Lines: {odds.provider}</span>}
      </div>
    </Link>
  );
}

function Status({ game }: { game: Game }) {
  if (game.state === "in") {
    return (
      <span className="flex items-center gap-1.5 font-medium text-red-500">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
        {game.statusText}
      </span>
    );
  }
  if (game.state === "post") {
    return <span className="font-medium text-zinc-500">{game.statusText}</span>;
  }
  return (
    <span className="font-medium">
      <LocalTime iso={game.startTime} />
    </span>
  );
}

function TeamRow(props: {
  team: Team;
  showScore: boolean;
  winning: boolean;
  spread?: string;
  spreadOdds?: string;
  total?: string;
  totalOdds?: string;
  ml?: string;
}) {
  const { team } = props;
  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        {team.logo ? (
          <Image src={team.logo} alt="" width={32} height={32} className="h-8 w-8" />
        ) : (
          <div className="h-8 w-8 rounded-full bg-black/5 dark:bg-white/10" />
        )}
        <div className="min-w-0">
          <div className="truncate font-medium">{team.name}</div>
          {team.record && <div className="text-xs text-zinc-500">{team.record}</div>}
        </div>
        {props.showScore && (
          <span
            className={`ml-auto pl-2 font-mono text-lg tabular-nums ${
              props.winning ? "font-semibold" : "text-zinc-500"
            }`}
          >
            {team.score}
          </span>
        )}
      </div>
      <Line value={props.spread} odds={props.spreadOdds} className="w-16" />
      <Line value={props.total} odds={props.totalOdds} className="w-16" />
      <Line value={props.ml} className="w-12" />
    </>
  );
}

function Line({ value, odds, className }: { value?: string; odds?: string; className: string }) {
  return (
    <div className={`text-right font-mono tabular-nums ${className}`}>
      <div>{value ?? "—"}</div>
      {odds && <div className="text-xs text-zinc-500">{odds}</div>}
    </div>
  );
}
