/** Slice of the game a projection covers. */
export type Period = "full" | "1q" | "1h";
export const PERIODS: { id: Period; label: string; long: string }[] = [
  { id: "full", label: "Full Game", long: "Final" },
  { id: "1q", label: "1Q", long: "1st quarter" },
  { id: "1h", label: "1H", long: "1st half" },
];
/** Quarters counted for each period (full game includes overtime). */
export const PERIOD_QUARTERS: Record<Period, number> = {
  full: Infinity,
  "1q": 1,
  "1h": 2,
};

export function parsePeriod(v: unknown): Period {
  return v === "1q" || v === "1h" ? v : "full";
}
