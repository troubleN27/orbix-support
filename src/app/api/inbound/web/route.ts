import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";
import { z } from "zod";

import { getTranslator } from "@/i18n/translator";
import { ingest } from "@/lib/pipeline/ingest";
import { normalizeOrderNumber } from "@/lib/pipeline/orders";
import { takeRateLimit } from "@/lib/rate-limit";
import { clientIp, hasCronSecret, rateLimitKey } from "@/lib/request-auth";
import { supportRequestSchema } from "@/lib/validations/support";

/** Website support form (SPEC 4.3). */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = supportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid", fields: z.flattenError(parsed.error).fieldErrors },
      { status: 400 },
    );
  }
  const data = parsed.data;

  // Honeypot filled in: pretend success, store nothing.
  if (data.website) return NextResponse.json({ ok: true, number: null });

  // The simulation script authenticates with CRON_SECRET and is not rate limited.
  if (!hasCronSecret(request)) {
    const allowed = await takeRateLimit(rateLimitKey(clientIp(request)));
    if (!allowed) return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const t = getTranslator(data.locale);
  const result = await ingest({
    channel: "web",
    externalId: randomUUID(),
    customer: { name: data.name, email: data.email.toLowerCase(), language: data.locale },
    subject: t(`support.form.topics.${data.topic}`),
    body: data.message,
    orderNumberHint: normalizeOrderNumber(data.orderNumber),
    hasAttachments: false,
  });

  return NextResponse.json({ ok: true, number: result.duplicate ? null : result.threadNumber });
}
