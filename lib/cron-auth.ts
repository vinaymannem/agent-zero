/**
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Locally (no
 * CRON_SECRET, not on Vercel) requests are allowed so you can trigger by hand.
 */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return !process.env.VERCEL;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}
