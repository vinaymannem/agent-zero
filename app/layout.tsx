import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { NavTabs, SiteNav } from "./site-nav";
import { ParlayProvider } from "./parlay/parlay-context";
import { ParlaySlip } from "./parlay/parlay-slip";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "agent/zero",
  description: "agent/zero",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-zinc-50 dark:bg-black">
        <header className="sticky top-0 z-20 border-b border-black/5 bg-white/70 backdrop-blur-md dark:border-white/10 dark:bg-black/60">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5 sm:px-6">
            <Link
              href="/"
              className="font-mono text-base font-semibold tracking-tight"
            >
              agent<span className="text-emerald-500">/</span>zero
            </Link>
            <Suspense fallback={<NavTabs />}>
              <SiteNav />
            </Suspense>
          </div>
        </header>
        <ParlayProvider>
          {children}
          <ParlaySlip />
        </ParlayProvider>
      </body>
    </html>
  );
}
