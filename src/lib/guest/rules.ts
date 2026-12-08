// Guest-mode rules that are shared by the server code and its tests (no server-only imports).

/**
 * The only Better Auth endpoints a signed-in guest may call. Everything else (email, password,
 * profile, listing or revoking sessions of the shared account, linked accounts) is refused, so
 * one visitor can never see or change what another visitor does.
 */
const GUEST_ALLOWED_AUTH_PATHS = new Set(["/get-session", "/sign-out", "/sign-in/email"]);

export function isGuestRestrictedAuthPath(path: string | undefined): boolean {
  return !path || !GUEST_ALLOWED_AUTH_PATHS.has(path);
}

/** At most this many guest sign-ins per IP per hour. */
export const GUEST_SIGN_IN_LIMIT = 30;

/** At most this many draft rewrites per day for the guest account (protects the Gemini quota). */
export const GUEST_REWRITE_LIMIT = 30;

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/** Key of the daily rewrite counter, by the store's calendar day. */
export function guestRewriteKey(now: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return `guest-rewrite:${day}`;
}

/** Guest mode is on when the guest account is configured (GUEST_EMAIL and GUEST_PASSWORD). */
export function isGuestModeEnabled(): boolean {
  return Boolean(process.env.GUEST_EMAIL && process.env.GUEST_PASSWORD);
}
