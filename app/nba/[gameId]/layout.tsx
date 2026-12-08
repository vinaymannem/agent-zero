import { Suspense, ViewTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import type { TeamDetail } from "@/lib/nba";
import { LocalTime } from "../local-time";
import { GameTabs, GameTabsFallback } from "./game-tabs";
import { loadGame } from "./shared";

export default function GameLayout({
  params,
  children,
}: LayoutProps<"/nba/[gameId]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">
      <Link href="/nba" className="text-sm text-zinc-500 hover:text-foreground">
        ← Today&apos;s games
      </Link>
      <Suspense
        fallback={
          <div className="mt-4 h-36 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        }
      >
        <GameHeader params={params} />
      </Suspense>
      <Suspense fallback={<GameTabsFallback />}>
        <GameTabs params={params} />
      </Suspense>
      <ViewTransition enter="slide-up" default="none">
        {children}
      </ViewTransition>
    </main>
  );
}

async function GameHeader({ params }: { params: Promise<{ gameId: string }> }) {
  const game = await loadGame(params);
  if (!game) return null; // the tab content shows the error
  const showScore = game.state !== "pre";
  return (
    <ViewTransition name={`game-${game.id}`} share="morph" default="none">
      <header className="mt-4 surface-3d rounded-2xl border border-black/5 bg-white p-4 dark:border-white/10 dark:bg-zinc-950">
        <div className="mb-3 text-center text-xs text-zinc-500">
          {game.state === "pre" ? (
            <LocalTime iso={game.startTime} />
          ) : (
            <span
              className={game.state === "in" ? "font-medium text-red-500" : ""}
            >
              {game.statusText}
            </span>
          )}
          {game.venue && <> · {game.venue}</>}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <TeamHeader
            gameId={game.id}
            team={game.away}
            align="left"
            showScore={showScore}
          />
          <span className="text-sm text-zinc-400">@</span>
          <TeamHeader
            gameId={game.id}
            team={game.home}
            align="right"
            showScore={showScore}
          />
        </div>
      </header>
    </ViewTransition>
  );
}

function TeamHeader({
  gameId,
  team,
  align,
  showScore,
}: {
  gameId: string;
  team: TeamDetail;
  align: "left" | "right";
  showScore: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-4 ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      {team.logo && (
        <ViewTransition
          name={`logo-${gameId}-${team.abbr}`}
          share="morph"
          default="none"
        >
          <Image
            src={team.logo}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14"
          />
        </ViewTransition>
      )}
      <div className="min-w-0">
        <div className="truncate text-base font-semibold">{team.name}</div>
        {team.record && (
          <div className="text-sm text-zinc-500">{team.record}</div>
        )}
      </div>
      {showScore && (
        <span
          className={`font-mono text-3xl tabular-nums ${align === "right" ? "mr-auto" : "ml-auto"}`}
        >
          {team.score}
        </span>
      )}
    </div>
  );
}
