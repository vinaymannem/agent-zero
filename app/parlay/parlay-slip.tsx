"use client";

import { useState } from "react";
import { quote } from "@/lib/parlay-math";
import { useParlay } from "./parlay-context";

const am = (n: number) => (n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`);
const pct = (p: number) => `${(p * 100).toFixed(p < 0.1 ? 2 : 1)}%`;
const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(2)}`;

/** Floating parlay slip: legs, combined odds, payout, and model value. */
export function ParlaySlip() {
  const { legs, leagues, models, remove, clear } = useParlay();
  const [open, setOpen] = useState(true);
  const [stake, setStake] = useState("10");
  if (legs.length === 0) return null;

  const q = quote(legs, models);
  const s = Math.max(0, Number(stake) || 0);
  const verdict =
    q.ev === null ? null : q.ev >= 0.05 ? "value" : q.ev > 0 ? "lean" : "none";

  return (
    <aside className="fixed bottom-4 right-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-black/10 bg-white/95 shadow-2xl backdrop-blur dark:border-white/15 dark:bg-zinc-950/95">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="font-semibold">
          {leagues.join(" + ")} Parlay{" "}
          <span className="text-sm font-normal text-zinc-500">
            · {legs.length} leg{legs.length === 1 ? "" : "s"}
            {legs.length > 0 && ` · ${am(q.american)}`}
          </span>
        </span>
        <span className="text-zinc-400">{open ? "▾" : "▴"}</span>
      </button>

      {open && (
        <div className="border-t border-black/5 px-4 pb-4 pt-3 text-sm dark:border-white/10">
          <ul className="max-h-56 space-y-2 overflow-y-auto">
            {legs.map((l, i) => (
              <li
                key={`${l.gameId}:${l.market}`}
                className="flex items-center gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{l.label}</div>
                  <div className="text-xs text-zinc-500">
                    {leagues.length > 1 && `${l.league} · `}
                    {l.matchup} · {l.market}
                  </div>
                </div>
                <div className="text-right font-mono text-xs tabular-nums">
                  <div>{am(l.odds)}</div>
                  <div className="text-zinc-500">
                    {q.legProbs[i] === null
                      ? "model —"
                      : `model ${pct(q.legProbs[i]!)}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => remove(l)}
                  className="text-zinc-400 hover:text-red-500"
                  aria-label={`Remove ${l.label}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>

          {legs.length > 0 && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-black/5 pt-3 dark:border-white/10">
                <Row
                  label="Combined odds"
                  value={`${am(q.american)} (${q.decimal.toFixed(2)}x)`}
                />
                <Row label="Book's implied" value={pct(q.impliedProb)} />
                <Row
                  label="Model hit chance"
                  value={q.modelProb === null ? "—" : pct(q.modelProb)}
                />
                <Row
                  label="Fair odds"
                  value={q.fairAmerican === null ? "—" : am(q.fairAmerican)}
                />
              </div>

              <label className="mt-3 flex items-center justify-between gap-3">
                <span className="text-zinc-500">Stake</span>
                <span className="flex items-center gap-1 rounded-lg border border-black/10 px-2 py-1 dark:border-white/15">
                  $
                  <input
                    inputMode="decimal"
                    value={stake}
                    onChange={(e) =>
                      setStake(e.target.value.replace(/[^0-9.]/g, ""))
                    }
                    className="w-20 bg-transparent text-right font-mono outline-none"
                  />
                </span>
              </label>
              <div className="mt-2 flex justify-between">
                <span className="text-zinc-500">Pays</span>
                <span className="font-mono font-semibold">
                  {money(s * q.decimal)}{" "}
                  <span className="text-xs font-normal text-zinc-500">
                    ({money(s * (q.decimal - 1))} profit)
                  </span>
                </span>
              </div>

              <div
                className={`mt-3 rounded-xl px-3 py-2.5 ${
                  verdict === "value"
                    ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                    : verdict === "lean"
                      ? "bg-amber-400/15 text-amber-800 dark:text-amber-300"
                      : verdict === "none"
                        ? "bg-red-500/10 text-red-700 dark:text-red-400"
                        : "bg-black/5 text-zinc-500 dark:bg-white/10"
                }`}
              >
                {q.ev === null ? (
                  <span className="text-xs">
                    Model numbers aren&apos;t loaded for every leg yet — open
                    the games list so they can load, then the value appears
                    here.
                  </span>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between">
                      <span className="font-semibold">
                        {verdict === "value"
                          ? "Value"
                          : verdict === "lean"
                            ? "Slight value"
                            : "No value"}
                      </span>
                      <span className="font-mono font-semibold">
                        {q.ev >= 0 ? "+" : "−"}
                        {Math.abs(q.ev * 100).toFixed(1)}% EV
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs opacity-80">
                      Expected {q.ev >= 0 ? "profit" : "loss"}{" "}
                      {money(Math.abs(q.ev * s))} on {money(s)} · model{" "}
                      {pct(q.modelProb!)} vs book {pct(q.impliedProb)}
                    </div>
                  </>
                )}
              </div>

              {q.sameGame && (
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                  Same-game legs are correlated (e.g. a team&apos;s spread and
                  moneyline), so the combined chance is less reliable — books
                  also price same-game parlays differently.
                </p>
              )}
              <p className="mt-2 text-[11px] leading-4 text-zinc-500">
                Hit chance multiplies each leg&apos;s model probability (treated
                as independent). Our models are simpler than the market, so
                treat value as a guide.
              </p>
              <button
                type="button"
                onClick={clear}
                className="mt-3 w-full rounded-lg border border-black/10 py-1.5 text-xs text-zinc-500 hover:text-foreground dark:border-white/15"
              >
                Clear parlay
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <span className="text-zinc-500">{label}</span>
      <span className="text-right font-mono font-semibold tabular-nums">
        {value}
      </span>
    </>
  );
}
