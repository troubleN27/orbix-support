import { NextResponse } from "next/server";

import { hasCronSecret } from "@/lib/request-auth";

export const maxDuration = 60;

/**
 * Daily refresh of the guest panel data (SPEC-guest 5), called by Vercel Cron
 * with `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function GET(request: Request) {
  if (!hasCronSecret(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const { resetGuestData } = await import("@/lib/guest/reset");
    const summary = await resetGuestData();
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Guest reset failed: ${reason}`);
    return NextResponse.json({ error: "reset_failed" }, { status: 500 });
  }
}
