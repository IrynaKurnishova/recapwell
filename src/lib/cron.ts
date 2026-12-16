import { timingSafeEqual } from "node:crypto";

/**
 * Vercel Cron calls the route with `Authorization: Bearer <CRON_SECRET>` when the project has a
 * CRON_SECRET env var. Without a configured secret every request is rejected, so the route is
 * never an open door.
 */
export function isAuthorizedCron(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
