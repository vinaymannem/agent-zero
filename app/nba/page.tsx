import { Suspense } from "react";
import { connection } from "next/server";
import { getGameDetail, getGames, todayET, type Game } from "@/lib/nba";
import { finalProjection, valueAnalysis } from "@/lib/projection";
import { GameCard, type BetHighlights } from "./game-card";
import { NbaTabs } from "./nba-tabs";

export default function NbaPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <NbaTabs />
      <Suspense fallback={<GamesSkeleton />}>
        <TodaysGames />
      </Suspense>
    </main>
  );
}

async function TodaysGames() {
  await connection(); // "today" must be computed per request, not at build time
  const date = todayET();

  let games;
  try {
    games = await getGames(date);
  } catch {
    return (
      <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
        Couldn&apos;t load today&apos;s games. Try refreshing in a minute.
      </p>
    );
  }

  const pretty = new Date(
    `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T12:00:00Z`,
  ).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">
          Today&apos;s games
        </h1>
        <span className="text-sm text-zinc-500">
          {pretty} · {games.length} {games.length === 1 ? "game" : "games"}
        </span>
      </div>
      {games.length === 0 ? (
        <p className="rounded-lg border border-black/5 p-8 text-center text-zinc-500 dark:border-white/10">
          No NBA games scheduled today.
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {games.map((g) => (
            // Cards show right away; the bet highlight streams in once the
            // projection for that game is ready.
            <Suspense
              key={g.id}
              fallback={<GameCard game={g} href={`/nba/${g.id}`} />}
            >
              <RatedGameCard game={g} />
            </Suspense>
          ))}
        </div>
      )}
    </>
  );
}

async function RatedGameCard({ game }: { game: Game }) {
  return (
    <GameCard
      game={game}
      href={`/nba/${game.id}`}
      highlights={await bestBets(game)}
    />
  );
}

/** Same analysis as the game's Prediction & value tab; only for games not yet started. */
async function bestBets(game: Game): Promise<BetHighlights> {
  if (game.state !== "pre") return {};
  try {
    const detail = await getGameDetail(game.id);
    if (!detail?.lines) return {};
    const proj = await finalProjection(detail);
    if (!proj) return {};
    const out: BetHighlights = {};
    for (const m of valueAnalysis(detail, proj, detail.lines)) {
      if (m.verdict === "none") continue;
      const { side } = m.best;
      if (m.market === "Spread" && (side === "home" || side === "away"))
        out.spread = { side, verdict: m.verdict };
      if (m.market === "Moneyline" && (side === "home" || side === "away"))
        out.moneyline = { side, verdict: m.verdict };
      if (m.market === "Total" && (side === "over" || side === "under"))
        out.total = { side, verdict: m.verdict };
    }
    return out;
  } catch {
    return {}; // no highlights if the projection can't be computed
  }
}

function GamesSkeleton() {
  return (
    <>
      <div className="mb-6 h-8 w-48 animate-pulse rounded bg-black/5 dark:bg-white/10" />
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="h-44 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10"
          />
        ))}
      </div>
    </>
  );
}
