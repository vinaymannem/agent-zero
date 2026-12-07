import { StorageNotConfigured, recordTodaysBets } from "@/lib/bets";
import { cronAuthorized } from "@/lib/cron-auth";

// A full slate fans out to many ESPN requests.
export const maxDuration = 300;

/** Daily at 6pm ET (vercel.json): record today's value and lean bets. */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json(await recordTodaysBets());
  } catch (e) {
    const status = e instanceof StorageNotConfigured ? 503 : 500;
    return Response.json(
      { error: e instanceof Error ? e.message : "error" },
      { status },
    );
  }
}
