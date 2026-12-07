import { TabLinks } from "@/app/tab-links";

const tabs = (gameId: string) => [
  { href: `/nba/${gameId}`, label: "Prediction & value" },
  { href: `/nba/${gameId}/lineups`, label: "Lineups & projection" },
  { href: `/nba/${gameId}/matchups`, label: "Positional matchups" },
];

/** Tab bar for a game page. Awaits params, so render inside <Suspense>. */
export async function GameTabs({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  return (
    <div className="mt-6">
      <TabLinks tabs={tabs(gameId)} />
    </div>
  );
}

export function GameTabsFallback() {
  return (
    <div className="mt-6 h-10 border-b border-black/5 dark:border-white/10" />
  );
}
