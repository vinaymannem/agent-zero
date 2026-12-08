import { Suspense } from "react";
import { TabLinks } from "@/app/tab-links";

const tabs = [
  { href: "/nba", label: "Today's games" },
  { href: "/nba/elo", label: "Elo ratings" },
  { href: "/nba/bets", label: "Bet tracker" },
];

export function NbaTabs() {
  return (
    <div className="mb-3">
      <Suspense
        fallback={
          <div className="h-[37px] border-b border-black/5 dark:border-white/10" />
        }
      >
        <TabLinks tabs={tabs} />
      </Suspense>
    </div>
  );
}
