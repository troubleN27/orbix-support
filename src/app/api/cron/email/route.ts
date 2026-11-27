import { NextResponse } from "next/server";

import { processUnreadEmails } from "@/lib/channels/email";
import { hasCronSecret } from "@/lib/request-auth";

// Reading the mailbox and saving up to 20 emails can take a while.
export const maxDuration = 60;

/**
 * Scheduled mailbox check (SPEC 4.5), called every 5 minutes by an external scheduler.
 * The database is touched only for new emails, so Neon can stay asleep between checks.
 */
export async function POST(request: Request) {
  if (!hasCronSecret(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const summary = await processUnreadEmails(async (message) => {
      // Imported lazily so an empty mailbox never loads the pipeline or the database client.
      const { ingest } = await import("@/lib/pipeline/ingest");
      await ingest(message);
    });
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Mailbox check failed: ${reason}`);
    return NextResponse.json({ error: "mailbox_unavailable" }, { status: 502 });
  }
}
