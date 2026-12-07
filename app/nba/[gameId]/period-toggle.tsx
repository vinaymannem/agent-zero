"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { TabLinks } from "@/app/tab-links";
import { PERIODS, parsePeriod, type Period } from "@/lib/period";

function usePeriod(): Period {
  return parsePeriod(useSearchParams().get("period"));
}

const withPeriod = (href: string, period: Period) =>
  period === "full" ? href : `${href}?period=${period}`;

/** Game tabs that keep the selected period when switching tabs. Reads the URL, so render inside <Suspense>. */
export function GameTabLinks({
  tabs,
}: {
  tabs: { href: string; label: string }[];
}) {
  const period = usePeriod();
  return (
    <TabLinks
      tabs={tabs.map((t) => ({ ...t, href: withPeriod(t.href, period) }))}
    />
  );
}

/** Full Game / 1Q / 1H switch, stored in the `?period=` query param. */
export function PeriodToggle() {
  const pathname = usePathname();
  const period = usePeriod();
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs uppercase tracking-wide text-zinc-500">
        Period
      </span>
      <nav className="flex gap-1 rounded-full border border-black/5 bg-black/[.03] p-1 text-sm dark:border-white/10 dark:bg-white/[.04]">
        {PERIODS.map((p) => {
          const active = p.id === period;
          return (
            <Link
              key={p.id}
              href={withPeriod(pathname, p.id)}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={`rounded-full px-4 py-1 transition-colors ${
                active
                  ? "bg-white font-medium shadow-sm dark:bg-white/10"
                  : "text-zinc-500 hover:text-foreground"
              }`}
            >
              {p.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
