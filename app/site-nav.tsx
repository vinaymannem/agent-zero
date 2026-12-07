"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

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
    <nav className="flex gap-1 rounded-full border border-black/5 bg-black/[.03] p-1 text-sm dark:border-white/10 dark:bg-white/[.04]">
      {tabs.map((t) => {
        const active =
          pathname !== undefined &&
          (t.href === "/" ? pathname === "/" : pathname.startsWith(t.href));
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-4 py-1.5 transition-colors ${
              active
                ? "bg-white font-medium shadow-sm dark:bg-white/10"
                : "text-zinc-500 hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
