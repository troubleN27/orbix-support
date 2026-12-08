// Guest-mode rules that are shared by the server code and its tests (no server-only imports).

/** Better Auth endpoints that a guest may not call: email, password, profile and sessions. */
const GUEST_RESTRICTED_AUTH_PATHS = new Set([
  "/change-password",
  "/change-email",
  "/update-user",
  "/delete-user",
  "/set-password",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
]);

export function isGuestRestrictedAuthPath(path: string | undefined): boolean {
  return Boolean(path && GUEST_RESTRICTED_AUTH_PATHS.has(path));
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
