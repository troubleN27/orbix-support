import "./load-env";

import { parseArgs } from "node:util";

import { callBot } from "../src/lib/channels/telegram";

// Registers the bot webhook with the secret token (SPEC 4.4).
// Usage: npm run telegram:set-webhook -- [--url https://your-site] [--delete]

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    delete: { type: "boolean", default: false },
  },
});

async function main() {
  if (values.delete) {
    await callBot("deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook removed.");
    return;
  }

  const base = (values.url ?? process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  if (!base.startsWith("https://")) {
    console.error("Telegram requires a public https address: pass --url https://… or set NEXT_PUBLIC_SITE_URL");
    process.exit(1);
  }
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    console.error("TELEGRAM_WEBHOOK_SECRET is not set");
    process.exit(1);
  }

  const url = `${base}/api/inbound/telegram`;
  await callBot("setWebhook", {
    url,
    secret_token: secret,
    allowed_updates: ["message", "callback_query"],
  });
  const info = await callBot<{ url: string; pending_update_count: number; last_error_message?: string }>(
    "getWebhookInfo",
    {},
  );
  console.log(`Webhook set: ${info.url} (pending updates: ${info.pending_update_count})`);
  if (info.last_error_message) console.log(`Last delivery error: ${info.last_error_message}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
