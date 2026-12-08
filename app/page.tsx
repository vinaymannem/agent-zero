import Image from "next/image";
import Link from "next/link";
import hero from "@/public/hero.jpeg";
import { BasketballIcon, FootballIcon } from "./sport-icons";

export default function Home() {
  return (
    <main className="relative isolate flex flex-1 items-center justify-center overflow-hidden px-6">
      {/* grid backdrop */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(0_0_0/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(0_0_0/0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] dark:bg-[linear-gradient(to_right,rgb(255_255_255/0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.06)_1px,transparent_1px)]"
      />
      {/* glow */}
      <div
        aria-hidden
        className="absolute left-1/2 top-1/2 -z-10 h-[420px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/20 blur-[120px] dark:bg-emerald-500/15"
      />

      <div className="flex flex-col items-center py-20 text-center sm:py-24">
        <h1 className="font-mono text-6xl font-semibold tracking-tighter drop-shadow-[0_6px_0_rgb(0_0_0/0.10)] sm:text-8xl md:text-9xl dark:drop-shadow-[0_6px_0_rgb(16_185_129/0.25)]">
          <span className="bg-gradient-to-b from-zinc-900 to-zinc-500 bg-clip-text text-transparent dark:from-white dark:to-zinc-500">
            agent
          </span>
          <span className="text-emerald-500">/</span>
          <span className="bg-gradient-to-b from-zinc-900 to-zinc-500 bg-clip-text text-transparent dark:from-white dark:to-zinc-500">
            zero
          </span>
        </h1>

        <div className="mt-12 flex flex-wrap justify-center gap-3">
          {[
            { href: "/nba", label: "NBA", Icon: BasketballIcon },
            { href: "/nfl", label: "NFL", Icon: FootballIcon },
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="btn-3d group inline-flex items-center gap-2 rounded-full border border-black/10 px-6 py-3 text-sm font-medium dark:border-white/15"
            >
              <l.Icon className="h-4 w-4 text-emerald-500" />
              {l.label}
              <span className="transition-transform group-hover:translate-x-0.5">
                →
              </span>
            </Link>
          ))}
        </div>

        <div className="relative mt-16 w-full max-w-xl [perspective:1400px]">
          <div
            aria-hidden
            className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-emerald-500/20 blur-3xl"
          />
          <Image
            src={hero}
            alt="agent/zero — sports betting in a stadium suite"
            placeholder="blur"
            sizes="(min-width: 640px) 576px, 100vw"
            priority
            className="rounded-3xl border border-black/10 shadow-[0_30px_60px_-12px_rgb(0_0_0/0.35),0_18px_36px_-18px_rgb(16_185_129/0.4)] transition-transform duration-500 [transform:rotateX(8deg)_rotateY(-10deg)] hover:[transform:rotateX(0)_rotateY(0)_scale(1.02)] motion-reduce:transform-none dark:border-white/10"
          />
        </div>
      </div>
    </main>
  );
}
