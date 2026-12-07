import { StorageNotConfigured, gradeOpenBets } from "@/lib/bets";
import { cronAuthorized } from "@/lib/cron-auth";

export const maxDuration = 60;

/** Daily at 4am ET (vercel.json): grade bets whose games have finished. */
export async function GET(request: Request) {
  if (!cronAuthorized(request))
    return new Response("Unauthorized", { status: 401 });
  try {
    return Response.json(await gradeOpenBets());
  } catch (e) {
    const status = e instanceof StorageNotConfigured ? 503 : 500;
    return Response.json(
      { error: e instanceof Error ? e.message : "error" },
      { status },
    );
  }
}
