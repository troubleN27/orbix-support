import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { cache } from "react";

import { db } from "@/db";
import * as schema from "@/db/schema";
import { isGuestRestrictedAuthPath } from "@/lib/guest/rules";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
    // Panel users are created manually with `npm run create-admin` / `npm run guest:create`.
    disableSignUp: true,
  },
  user: {
    additionalFields: {
      locale: {
        type: ["ru", "en"],
        required: false,
        defaultValue: "ru",
        input: false,
      },
      role: {
        type: ["admin", "guest"],
        required: false,
        defaultValue: "admin",
        // Never settable from the client.
        input: false,
      },
    },
  },
  hooks: {
    // The guest account is shared: a guest may not change its email, password or sessions.
    before: createAuthMiddleware(async (ctx) => {
      if (!isGuestRestrictedAuthPath(ctx.path)) return;
      const session = await getSessionFromCtx<{ role?: string | null }>(ctx);
      if (session?.user.role === "guest") {
        throw new APIError("FORBIDDEN", { code: "GUEST_FORBIDDEN", message: "Not available in guest mode" });
      }
    }),
  },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
export type SessionUser = Session["user"];

/** Current session, read once per request. */
export const getSession = cache(async () =>
  auth.api.getSession({ headers: await headers() }),
);

/** The signed-in panel user, or null. Every Server Action starts with this check. */
export async function requireUser() {
  const session = await getSession();
  return session?.user ?? null;
}

/** True for the shared guest account of the panel. */
export function isGuest(user: { role?: string | null } | null | undefined): boolean {
  return user?.role === "guest";
}

/**
 * For actions a guest may not run: saving settings, Google Sheets, re-analysis, account changes.
 * The guest gets `guest_forbidden` (GUEST_FORBIDDEN in the guest-access SPEC).
 */
export async function requireAdmin(): Promise<
  { user: SessionUser; error?: undefined } | { user?: undefined; error: "unauthorized" | "guest_forbidden" }
> {
  const user = await requireUser();
  if (!user) return { error: "unauthorized" };
  if (isGuest(user)) return { error: "guest_forbidden" };
  return { user };
}
