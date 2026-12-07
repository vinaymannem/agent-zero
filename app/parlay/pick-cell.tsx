"use client";

import { useEffect } from "react";
import { legProbability, type GameModel, type Leg } from "@/lib/parlay-math";
import { useParlay } from "./parlay-context";

type Verdict = "value" | "lean";

const TINT: Record<Verdict, string> = {
  value:
    "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-400",
  lean: "bg-amber-400/20 text-amber-700 ring-1 ring-amber-400/50 dark:text-amber-300",
};

/**
 * One line cell on a game card (spread / total / moneyline). Clicking adds or
 * removes it from the parlay slip. Value/lean picks keep their green/yellow tint.
 */
export function PickCell({
  value,
  odds,
  verdict,
  leg,
  model,
  className,
}: {
  value?: string;
  odds?: string;
  verdict?: Verdict;
  /** Absent when the cell has no bettable price. */
  leg?: Leg;
  model?: GameModel;
  className: string;
}) {
  const { isSelected, toggle, registerModel } = useParlay();
  useEffect(() => {
    if (leg && model) registerModel(leg.league, leg.gameId, model);
  }, [leg, model, registerModel]);

  const box = `flex h-11 flex-col items-end justify-center rounded-md px-1.5 text-right font-mono tabular-nums ${className}`;
  const content = (
    <>
      <div className={verdict ? "font-semibold" : ""}>{value ?? "—"}</div>
      {odds && (
        <div className={`text-xs ${verdict ? "" : "text-zinc-500"}`}>
          {odds}
        </div>
      )}
    </>
  );
  if (!leg)
    return (
      <div className={`${box} ${verdict ? TINT[verdict] : ""}`}>{content}</div>
    );

  const selected = isSelected(leg);
  const p = model ? legProbability(leg, model) : null;
  const title = [
    verdict ? (verdict === "value" ? "Value bet" : "Lean") : null,
    p !== null ? `Model ${(p * 100).toFixed(1)}%` : null,
    selected ? "Remove from parlay" : "Add to parlay",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault(); // the card itself links to the game page
        e.stopPropagation();
        toggle(leg);
      }}
      aria-pressed={selected}
      title={title}
      className={`${box} relative z-10 cursor-pointer transition-[box-shadow,background-color] ${
        verdict ? TINT[verdict] : "hover:bg-black/5 dark:hover:bg-white/10"
      } ${selected ? "!ring-2 !ring-sky-500 shadow-sm" : ""}`}
    >
      {content}
    </button>
  );
}
