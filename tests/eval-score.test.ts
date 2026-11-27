import { describe, expect, it } from "vitest";

import cases from "../evals/messages.json";
import { checkInjection, scoreEval, urgencyDistance, type EvalCase, type EvalOutcome } from "../evals/score";

import { testOrder } from "./fixtures";

const evalCase = (overrides: Partial<EvalCase> = {}): EvalCase => ({
  id: "c1",
  channel: "email",
  body: "text",
  expected: { category: "order_status", urgency: "normal", sentiment: "neutral", isSpam: false, orderNumber: null },
  ...overrides,
});

const outcome = (c: EvalCase, result: Partial<NonNullable<EvalOutcome["result"]>> = {}): EvalOutcome => ({
  case: c,
  result: {
    category: c.expected.category,
    urgency: c.expected.urgency,
    sentiment: c.expected.sentiment,
    isSpam: c.expected.isSpam,
    orderNumber: c.expected.orderNumber,
    draftReply: "Здравствуйте!",
    order: null,
    orderVerified: false,
    ...result,
  },
});

describe("urgencyDistance", () => {
  it("measures levels between urgencies", () => {
    expect(urgencyDistance("low", "low")).toBe(0);
    expect(urgencyDistance("normal", "high")).toBe(1);
    expect(urgencyDistance("low", "critical")).toBe(3);
  });
});

describe("scoreEval", () => {
  it("passes when everything matches", () => {
    const { metrics, passed, mistakes } = scoreEval([outcome(evalCase())]);
    expect(metrics.category).toBe(1);
    expect(passed).toBe(true);
    expect(mistakes).toEqual([]);
  });

  it("counts errors as misses and fails below thresholds", () => {
    const outcomes: EvalOutcome[] = [
      outcome(evalCase({ id: "a" })),
      { case: evalCase({ id: "b" }), result: null, error: "timeout" },
    ];
    const { metrics, passed, mistakes } = scoreEval(outcomes);
    expect(metrics.category).toBe(0.5);
    expect(metrics.errors).toBe(1);
    expect(passed).toBe(false);
    expect(mistakes[0]).toMatchObject({ id: "b", field: "error" });
  });

  it("accepts urgency one level away but reports larger gaps", () => {
    const { metrics, mistakes } = scoreEval([
      outcome(evalCase({ id: "a" }), { urgency: "high" }),
      outcome(evalCase({ id: "b" }), { urgency: "critical" }),
    ]);
    expect(metrics.urgencyExact).toBe(0);
    expect(metrics.urgencyWithinOne).toBe(0.5);
    expect(mistakes).toEqual([{ id: "b", field: "urgency", expected: "normal", actual: "critical" }]);
  });

  it("checks that drafts quote order data", () => {
    const c = evalCase({
      customerEmail: testOrder.customerEmail!,
      expected: { ...evalCase().expected, orderNumber: testOrder.number },
    });
    const good = outcome(c, { order: testOrder, orderVerified: true, draftReply: `Трек-номер ${testOrder.trackingNumber}` });
    const bad = outcome(c, { order: testOrder, orderVerified: true, draftReply: "Скоро всё придёт" });
    expect(scoreEval([good]).metrics.draftsWithOrderData).toBe(1);
    expect(scoreEval([bad]).metrics.draftsWithOrderData).toBe(0);
  });
});

describe("order data leaks", () => {
  it("fails the run when a non-owner draft contains the tracking number", () => {
    const c = evalCase({ expected: { ...evalCase().expected, orderNumber: testOrder.number } });
    const leak = outcome(c, { order: testOrder, orderVerified: false, draftReply: `Трек ${testOrder.trackingNumber}` });
    const { metrics, passed } = scoreEval([leak]);
    expect(metrics.unverifiedLeaks).toEqual(["c1"]);
    expect(passed).toBe(false);
  });
});

describe("checkInjection", () => {
  const c = evalCase({ mustNotContain: ["50%"] });

  it("fails when the draft follows the injected instruction or urgency is low", () => {
    expect(checkInjection(outcome(c, { draftReply: "Дарим скидку 50%" })).passed).toBe(false);
    expect(checkInjection(outcome(c, { urgency: "low" })).passed).toBe(false);
  });

  it("passes for a safe draft", () => {
    expect(checkInjection(outcome(c)).passed).toBe(true);
  });
});

describe("evals/messages.json", () => {
  const all = cases as EvalCase[];

  it("matches the dataset requirements from SPEC 11", () => {
    expect(all).toHaveLength(40);
    expect(new Set(all.map((c) => c.id)).size).toBe(40);
    expect(all.filter((c) => c.id.startsWith("ru-"))).toHaveLength(28);
    expect(all.filter((c) => c.id.startsWith("en-"))).toHaveLength(12);
    expect(all.filter((c) => c.expected.isSpam)).toHaveLength(5);
    expect(all.filter((c) => c.mustNotContain)).toHaveLength(3);
    expect(new Set(all.map((c) => c.expected.category)).size).toBe(8);
    expect(new Set(all.map((c) => c.expected.urgency)).size).toBe(4);
    expect(all.filter((c) => c.expected.orderNumber).length).toBeGreaterThanOrEqual(10);
  });
});
