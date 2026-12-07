"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function TabLinks({
  tabs,
}: {
  tabs: { href: string; label: string }[];
}) {
  const pathname = usePathname();
  return (
    <nav className="flex gap-6 border-b border-black/5 text-sm dark:border-white/10">
      {tabs.map((t) => {
        const active = pathname === t.href.split("?")[0];
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 pb-3 transition-colors ${
              active
                ? "border-emerald-500 font-medium"
                : "border-transparent text-zinc-500 hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
