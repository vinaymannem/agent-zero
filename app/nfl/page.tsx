import type { Metadata } from "next";
import { Suspense } from "react";
import { getNflWeek } from "@/lib/nfl";
import { MARGIN_SD, nflPicks } from "@/lib/nfl-model";
import type { GameModel } from "@/lib/parlay-math";
import { getOrRunNflWeek } from "@/lib/nfl-predictions";
import type { Game } from "@/lib/nba";
import { GameCard, type BetHighlights } from "../nba/game-card";
import { NflTabs } from "./nfl-tabs";

export const metadata: Metadata = {
  title: "NFL · agent/zero",
};

export default function NflPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <NflTabs />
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
        // Cards render right away; Value/Lean highlights stream in once the
        // week's predictions load (stored, or computed on the spot).
        <Suspense fallback={<Days days={days} />}>
          <DaysWithPicks
            days={days}
            week={week.seasonType === 2 ? week.number : 0}
          />
        </Suspense>
      )}

      {week.byes.length > 0 && (
        <p className="mt-8 text-sm text-zinc-500">
          On bye: {week.byes.join(", ")}
        </p>
      )}
    </>
  );
}

function Days({
  days,
  highlights = {},
  models = {},
}: {
  days: [string, Game[]][];
  highlights?: Record<string, BetHighlights>;
  models?: Record<string, GameModel>;
}) {
  return (
    <div className="space-y-8">
      {days.map(([day, games]) => (
        <section key={day}>
          <h2 className="mb-3 text-sm font-medium text-zinc-500">{day}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {games.map((g) => (
              <GameCard
                key={g.id}
                game={g}
                href={`/nfl/${g.id}`}
                highlights={highlights[g.id]}
                league="NFL"
                model={models[g.id]}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Highlights the model's spread / total picks (green = Value, yellow = Lean) on games not yet started. */
async function DaysWithPicks({
  days,
  week,
}: {
  days: [string, Game[]][];
  week: number;
}) {
  const preds = await getOrRunNflWeek(week).catch(() => null);
  const upcoming = new Set(
    days.flatMap(([, gs]) =>
      gs.filter((g) => g.state === "pre").map((g) => g.id),
    ),
  );
  const highlights: Record<string, BetHighlights> = {};
  const models: Record<string, GameModel> = {};
  for (const p of preds?.games ?? []) {
    if (!upcoming.has(p.espnId)) continue;
    const h: BetHighlights = {};
    for (const pick of nflPicks(p)) {
      if (
        pick.market === "Spread" &&
        (pick.side === "home" || pick.side === "away")
      )
        h.spread = { side: pick.side, verdict: pick.verdict };
      if (
        pick.market === "Total" &&
        (pick.side === "over" || pick.side === "under")
      )
        h.total = { side: pick.side, verdict: pick.verdict };
    }
    highlights[p.espnId] = h;
    // Same error assumption the NFL model uses for both margin and total.
    models[p.espnId] = {
      margin: p.margin,
      total: p.total,
      marginSd: MARGIN_SD,
      totalSd: MARGIN_SD,
    };
  }
  return <Days days={days} highlights={highlights} models={models} />;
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
