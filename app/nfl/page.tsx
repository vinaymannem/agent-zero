import type { Metadata } from "next";
import { Suspense } from "react";
import { getNflWeek } from "@/lib/nfl";
import type { Game } from "@/lib/nba";
import { GameCard } from "../nba/game-card";

export const metadata: Metadata = {
  title: "NFL · agent/zero",
};

export default function NflPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <Suspense fallback={<WeekSkeleton />}>
        <CurrentWeek />
      </Suspense>
    </main>
  );
}

async function CurrentWeek() {
  let week;
  try {
    week = await getNflWeek();
  } catch {
    return (
      <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-400">
        Couldn&apos;t load this week&apos;s games. Try refreshing in a minute.
      </p>
    );
  }

  const days = groupByDay(week.games);

  return (
    <>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{week.label}</h1>
        <span className="text-sm text-zinc-500">
          {week.games.length} {week.games.length === 1 ? "game" : "games"}
        </span>
      </div>

      {week.games.length === 0 ? (
        <p className="rounded-lg border border-black/5 p-8 text-center text-zinc-500 dark:border-white/10">
          No NFL games this week.
        </p>
      ) : (
        <div className="space-y-8">
          {days.map(([day, games]) => (
            <section key={day}>
              <h2 className="mb-3 text-sm font-medium text-zinc-500">{day}</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {games.map((g) => (
                  <GameCard key={g.id} game={g} href={`/nfl/${g.id}`} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {week.byes.length > 0 && (
        <p className="mt-8 text-sm text-zinc-500">
          On bye: {week.byes.join(", ")}
        </p>
      )}
    </>
  );
}

/** Groups games by kickoff day in US Eastern time ("Sunday, December 6"). */
function groupByDay(games: Game[]): [string, Game[]][] {
  const fmt = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "America/New_York",
  });
  const groups = new Map<string, Game[]>();
  for (const g of games) {
    const day = fmt.format(new Date(g.startTime));
    groups.set(day, [...(groups.get(day) ?? []), g]);
  }
  return [...groups];
}

function WeekSkeleton() {
  return (
    <>
      <div className="mb-6 h-8 w-48 animate-pulse rounded bg-black/5 dark:bg-white/10" />
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className="h-44 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10"
          />
        ))}
      </div>
    </>
  );
}
