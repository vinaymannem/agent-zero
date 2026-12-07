import { cronAuthorized } from "@/lib/cron-auth";
import { StorageNotConfigured, recordNflBets } from "@/lib/bets";
import { KvNotConfigured } from "@/lib/kv";
import { runNflPredictions } from "@/lib/nfl-predictions";

// Downloads and parses the season's play-by-play (~150 MB uncompressed).
export const maxDuration = 300;

/**
 * Wednesdays (vercel.json): predict the upcoming NFL week from nflverse data through
 * the last completed week, and record its Value / Lean picks in the bet tracker. `?week=N` overrides the week (manual runs).
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response("Unauthorized", { status: 401 });
  const w = new URL(request.url).searchParams.get("week");
  try {
    const p = await runNflPredictions(w ? Number(w) : undefined);
    // Record the week's Value / Lean picks in the bet tracker.
    const { recorded } = await recordNflBets(p);
    return Response.json({
      season: p.season,
      week: p.week,
      throughWeek: p.throughWeek,
      plays: p.plays,
      games: p.games.length,
      generatedAt: p.generatedAt,
      betsRecorded: recorded,
    });
  } catch (e) {
    const status =
      e instanceof KvNotConfigured || e instanceof StorageNotConfigured
        ? 503
        : 500;
    return Response.json(
      { error: e instanceof Error ? e.message : "error" },
      { status },
    );
  }
}
