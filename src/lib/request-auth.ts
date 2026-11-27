import { createHash, timingSafeEqual } from "node:crypto";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** True when the request carries `Authorization: Bearer {CRON_SECRET}`. */
export function hasCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");
  if (!secret || !header?.startsWith("Bearer ")) return false;
  return safeEqual(header.slice("Bearer ".length), secret);
}

/**
 * Client IP as reported by the hosting proxy. On Vercel `x-real-ip` and the first
 * `x-forwarded-for` entry are set by the platform, not by the client.
 */
export function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

/** Salted hash of the IP, so the rate-limit table never stores the address itself. */
export function rateLimitKey(ip: string, salt = process.env.BETTER_AUTH_SECRET ?? ""): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
