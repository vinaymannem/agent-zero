import { GameTabLinks, PeriodToggle } from "./period-toggle";

const tabs = (gameId: string) => [
  { href: `/nba/${gameId}`, label: "Prediction & value" },
  { href: `/nba/${gameId}/lineups`, label: "Lineups & projection" },
  { href: `/nba/${gameId}/matchups`, label: "Positional matchups" },
];

/** Tab bar and period switch for a game page. Reads the URL, so render inside <Suspense>. */
export async function GameTabs({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  return (
    <div className="mt-4">
      <GameTabLinks tabs={tabs(gameId)} />
      <div className="mt-4">
        <PeriodToggle />
      </div>
    </div>
  );
}

export function GameTabsFallback() {
  return (
    <div className="mt-4">
      <div className="h-10 border-b border-black/5 dark:border-white/10" />
      <div className="mt-4 h-9" />
    </div>
  );
}
