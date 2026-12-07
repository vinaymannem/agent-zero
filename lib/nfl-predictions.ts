import { getKv } from "./kv";
import {
  loadSchedule,
  predictWeek,
  type NflGamePrediction,
  type NflWeekPredictions,
} from "./nfl-model";

export const NFL_SEASON = 2026;

export type StoredNflGame = NflGamePrediction & {
  season: number;
  throughWeek: number;
  generatedAt: string;
};

const toStored = (p: NflWeekPredictions, g: NflGamePrediction): StoredNflGame => ({
  ...g,
  season: p.season,
  throughWeek: p.throughWeek,
  generatedAt: p.generatedAt,
});

async function save(preds: NflWeekPredictions): Promise<void> {
  const kv = getKv();
  await kv.set(`nfl:week:${preds.season}:${preds.week}`, preds);
  for (const g of preds.games) await kv.set(`nfl:game:${g.espnId}`, toStored(preds, g));
}

/** Runs the model for a week (default: the upcoming one) and stores every game, keyed by ESPN id. */
export async function runNflPredictions(week?: number): Promise<NflWeekPredictions> {
  const preds = await predictWeek(NFL_SEASON, week);
  await save(preds);
  return preds;
}

/**
 * The stored prediction for a game, or — if there isn't one yet — runs the model for
 * that game's week right now (plays through the prior week only) and stores the
 * results. Storage is best-effort here, so the page still gets a prediction if
 * saving fails.
 */
export async function getOrRunNflGamePrediction(
  espnId: string,
): Promise<{ prediction: StoredNflGame | null; ranNow: boolean }> {
  const stored = await Promise.resolve()
    .then(() => getKv().get<StoredNflGame>(`nfl:game:${espnId}`))
    .catch(() => null);
  if (stored) return { prediction: stored, ranNow: false };

  const game = (await loadSchedule(NFL_SEASON)).find((g) => g.espnId === espnId);
  if (!game || game.week < 2) return { prediction: null, ranNow: false }; // week 1: no prior plays
  const preds = await predictWeek(NFL_SEASON, game.week);
  await save(preds).catch(() => {});
  const g = preds.games.find((x) => x.espnId === espnId);
  return { prediction: g ? toStored(preds, g) : null, ranNow: true };
}
