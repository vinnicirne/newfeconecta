import { timingSafeEqual } from 'node:crypto';

export function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!secret || !bearer) return false;

  const expected = Buffer.from(secret);
  const actual = Buffer.from(bearer);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
