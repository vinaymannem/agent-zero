"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { leagueIcons } from "./sport-icons";

const tabs = [
  { href: "/", label: "Home" },
  { href: "/nba", label: "NBA" },
  { href: "/nfl", label: "NFL" },
];

/** Tabs with the current route highlighted. Reads the URL, so render inside <Suspense>. */
export function SiteNav() {
  return <NavTabs pathname={usePathname()} />;
}

/** Same tabs with nothing highlighted — the Suspense fallback for dynamic routes. */
export function NavTabs({ pathname }: { pathname?: string }) {
  return (
    <nav className="flex gap-1 rounded-full border border-black/5 bg-black/[.03] p-1 text-sm shadow-inner dark:border-white/10 dark:bg-white/[.04]">
      {tabs.map((t) => {
        const active =
          pathname !== undefined &&
          (t.href === "/" ? pathname === "/" : pathname.startsWith(t.href));
        const Icon = leagueIcons[t.href as keyof typeof leagueIcons];
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-colors ${
              active
                ? "bg-white font-medium shadow-[0_2px_0_rgb(0_0_0/0.1),0_6px_12px_rgb(0_0_0/0.1)] dark:bg-white/10"
                : "text-zinc-500 hover:text-foreground"
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
