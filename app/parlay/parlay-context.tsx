"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  legKey,
  type GameModel,
  type League,
  type Leg,
} from "@/lib/parlay-math";

type Ctx = {
  legs: Leg[];
  /** Leagues in the slip (NBA and NFL legs can be combined). */
  leagues: League[];
  models: Record<string, GameModel | undefined>;
  isSelected: (leg: Leg) => boolean;
  toggle: (leg: Leg) => void;
  remove: (leg: Leg) => void;
  clear: () => void;
  registerModel: (league: League, gameId: string, model: GameModel) => void;
};

const ParlayContext = createContext<Ctx | null>(null);
const STORAGE_KEY = "agent-zero:parlay";

export function ParlayProvider({ children }: { children: React.ReactNode }) {
  const [legs, setLegs] = useState<Leg[]>([]);
  const [models, setModels] = useState<Record<string, GameModel | undefined>>(
    {},
  );

  // Restore the slip after navigation / reload — legs plus the model numbers for
  // their games, so legs from a league page you're not on still get priced.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (Array.isArray(saved?.legs)) {
        /* eslint-disable react-hooks/set-state-in-effect -- one-time hydration from storage */
        setLegs(saved.legs);
        setModels((cur) => ({ ...saved.models, ...cur }));
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {}
  }, []);
  useEffect(() => {
    const keep = new Set(legs.map((l) => `${l.league}:${l.gameId}`));
    const legModels = Object.fromEntries(
      Object.entries(models).filter(([k]) => keep.has(k)),
    );
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ legs, models: legModels }),
    );
  }, [legs, models]);

  const leagues = useMemo(
    () => [...new Set(legs.map((l) => l.league))].sort(),
    [legs],
  );

  const toggle = useCallback((leg: Leg) => {
    setLegs((cur) => {
      const same = cur.find((l) => legKey(l) === legKey(leg));
      if (same && same.side === leg.side && same.line === leg.line) {
        return cur.filter((l) => l !== same); // clicking a selected box removes it
      }
      // One side per market per game: picking the other side replaces it.
      return [...cur.filter((l) => legKey(l) !== legKey(leg)), leg];
    });
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      legs,
      leagues,
      models,
      isSelected: (leg) =>
        legs.some(
          (l) =>
            legKey(l) === legKey(leg) &&
            l.side === leg.side &&
            l.line === leg.line,
        ),
      toggle,
      remove: (leg) => setLegs((cur) => cur.filter((l) => l !== leg)),
      clear: () => {
        setLegs([]);
      },
      registerModel: (lg, gameId, model) =>
        setModels((cur) => {
          const k = `${lg}:${gameId}`;
          const prev = cur[k];
          if (
            prev &&
            prev.margin === model.margin &&
            prev.total === model.total
          )
            return cur;
          return { ...cur, [k]: model };
        }),
    }),
    [legs, leagues, models, toggle],
  );

  return (
    <ParlayContext.Provider value={value}>{children}</ParlayContext.Provider>
  );
}

export function useParlay(): Ctx {
  const ctx = useContext(ParlayContext);
  if (!ctx) throw new Error("useParlay must be used inside <ParlayProvider>");
  return ctx;
}
