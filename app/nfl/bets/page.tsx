import type { Metadata } from "next";
import { Suspense } from "react";
import { Tracker } from "@/app/bet-tracker";
import { NflTabs } from "../nfl-tabs";

export const metadata: Metadata = { title: "NFL bet tracker · agent/zero" };

export default function BetsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <NflTabs />
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        }
      >
        <Tracker league="NFL" />
      </Suspense>
    </main>
  );
}
