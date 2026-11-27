import "./load-env";

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import type { EvalCase } from "../evals/score";
import type { SupportTopic } from "../src/lib/validations/support";

// Sends requests from evals/messages.json through the website form endpoint to exercise
// the whole pipeline and fill the panel. Authenticates with CRON_SECRET, so the form's
// per-IP limit does not apply.
// Usage: npm run simulate -- [--url http://localhost:3000] [--delay 5000] [--only id1,id2]

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    delay: { type: "string", default: "5000" },
    only: { type: "string" },
  },
});

const TOPIC_BY_CATEGORY: Record<string, SupportTopic> = {
  order_status: "order",
  return_exchange: "return",
  product_question: "product",
  payment: "payment",
};

function emailFor(evalCase: EvalCase): string {
  if (evalCase.customerEmail) return evalCase.customerEmail;
  const slug = evalCase.id.replace(/[^a-z0-9]+/gi, ".").toLowerCase();
  return `${slug}@example.com`;
}

async function main() {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET is not set in .env.local");

  const all: EvalCase[] = JSON.parse(readFileSync("evals/messages.json", "utf8"));
  const only = values.only?.split(",").map((id) => id.trim());
  const cases = only ? all.filter((c) => only.includes(c.id)) : all;
  const delay = Number(values.delay) || 0;
  const endpoint = `${values.url!.replace(/\/$/, "")}/api/inbound/web`;

  console.log(`Sending ${cases.length} requests to ${endpoint}\n`);
  let failed = 0;

  for (const [index, evalCase] of cases.entries()) {
    if (index > 0 && delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({
        name: evalCase.customerName ?? "Customer",
        email: emailFor(evalCase),
        orderNumber: evalCase.orderNumberHint ?? "",
        topic: TOPIC_BY_CATEGORY[evalCase.expected.category] ?? "other",
        message: evalCase.subject ? `${evalCase.subject}\n\n${evalCase.body}` : evalCase.body,
        consent: true,
        locale: evalCase.id.startsWith("en-") ? "en" : "ru",
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { number?: number; error?: string };
    if (response.ok) {
      console.log(`✓ ${evalCase.id.padEnd(34)} → request #${data.number}`);
    } else {
      failed++;
      console.log(`✗ ${evalCase.id.padEnd(34)} → HTTP ${response.status} ${data.error ?? ""}`);
    }
  }

  console.log(`\nDone: ${cases.length - failed} sent, ${failed} failed. Analysis runs in the background.`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
