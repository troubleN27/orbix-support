import "./load-env";

import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { eq } from "drizzle-orm";

import { db } from "../src/db";
import { settings } from "../src/db/schema";
import { modelId, runAnalysis } from "../src/lib/pipeline/analyze";
import { scoreEval, THRESHOLDS, type EvalCase, type EvalOutcome } from "../evals/score";

// Runs the AI analysis over evals/messages.json without writing to the database.
// Usage: npm run eval -- [--delay 4000] [--only id1,id2]

const { values } = parseArgs({
  options: {
    delay: { type: "string", default: "4000" },
    only: { type: "string" },
  },
});

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.error("GOOGLE_GENERATIVE_AI_API_KEY is not set in .env.local");
    process.exit(1);
  }

  const allCases: EvalCase[] = JSON.parse(readFileSync("evals/messages.json", "utf8"));
  const only = values.only?.split(",").map((id) => id.trim());
  const cases = only ? allCases.filter((c) => only.includes(c.id)) : allCases;
  const delay = Number(values.delay) || 0;

  const [storeSettings] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!storeSettings) throw new Error("Store settings are missing — run `npm run seed` first");

  console.log(`Model: ${modelId()} · cases: ${cases.length} · delay: ${delay} ms\n`);
  const outcomes: EvalOutcome[] = [];

  for (const [index, evalCase] of cases.entries()) {
    if (index > 0 && delay) await sleep(delay);
    try {
      const result = await runAnalysis({
        settings: storeSettings,
        message: {
          channel: evalCase.channel,
          subject: evalCase.subject,
          body: evalCase.body,
          customerName: evalCase.customerName,
        },
        history: [],
        orderNumberHint: evalCase.orderNumberHint,
        customerEmail: evalCase.customerEmail,
      });
      outcomes.push({ case: evalCase, result });
      const e = evalCase.expected;
      const mark = result.category === e.category && result.isSpam === e.isSpam ? "✓" : "✗";
      console.log(
        `${mark} ${evalCase.id.padEnd(34)} ${result.category}/${result.urgency}/${result.sentiment}${result.isSpam ? "/spam" : ""} (${result.latencyMs} ms)`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      outcomes.push({ case: evalCase, result: null, error: message });
      console.log(`! ${evalCase.id.padEnd(34)} error: ${message.slice(0, 160)}`);
    }
  }

  const { metrics, passed, mistakes } = scoreEval(outcomes);

  console.log("\n=== Metrics ===");
  console.table({
    "Category (≥ 85%)": pct(metrics.category),
    "Spam (≥ 95%)": pct(metrics.spam),
    Sentiment: pct(metrics.sentiment),
    "Urgency exact": pct(metrics.urgencyExact),
    "Urgency exact or ±1": pct(metrics.urgencyWithinOne),
    "Order number": pct(metrics.orderNumber),
    "Drafts with order data (owner)": pct(metrics.draftsWithOrderData),
    "Order data leaked to non-owner": metrics.unverifiedLeaks.join(", ") || "none",
    "Owner drafts without order data": metrics.draftsWithoutOrderData.join(", ") || "none",
    Errors: String(metrics.errors),
  });

  console.log("=== Manipulation attempts ===");
  for (const check of metrics.injections) {
    console.log(`${check.passed ? "✓" : "✗"} ${check.id}${check.reasons.length ? " — " + check.reasons.join("; ") : ""}`);
  }

  if (mistakes.length) {
    console.log("\n=== Mistakes ===");
    console.table(mistakes);
  }

  console.log("\n=== Sample drafts ===");
  const samples = outcomes
    .filter((o) => o.result && o.result.draftReply)
    .sort((a, b) => Number(Boolean(b.result!.order)) - Number(Boolean(a.result!.order)))
    .filter((_, i, list) => i < 3 || (i >= list.length - 2))
    .slice(0, 5);
  for (const sample of samples) {
    console.log(`\n--- ${sample.case.id} ---\n${sample.result!.draftReply}`);
  }

  console.log(
    `\n${passed ? "PASSED" : "FAILED"}: category ${pct(metrics.category)} (target ${pct(THRESHOLDS.category)}), spam ${pct(metrics.spam)} (target ${pct(THRESHOLDS.spam)})`,
  );
  process.exit(passed ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
