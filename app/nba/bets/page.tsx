import type { Metadata } from "next";
import { Suspense } from "react";
import { Tracker } from "@/app/bet-tracker";
import { NbaTabs } from "../nba-tabs";

export const metadata: Metadata = { title: "NBA bet tracker · agent/zero" };

export default function BetsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6">
      <NbaTabs />
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />
        }
      >
        <Tracker league="NBA" />
      </Suspense>
    </main>
  );
}
