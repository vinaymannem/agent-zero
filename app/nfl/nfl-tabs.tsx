import { Suspense } from "react";
import { TabLinks } from "@/app/tab-links";

const tabs = [
  { href: "/nfl", label: "This week's games" },
  { href: "/nfl/bets", label: "Bet tracker" },
];

export function NflTabs() {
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
