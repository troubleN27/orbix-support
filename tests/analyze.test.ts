import { describe, expect, it, vi } from "vitest";

import {
  runAnalysis,
  type AnalysisDeps,
  type AnalysisInput,
  type AnalysisOutput,
} from "@/lib/pipeline/analyze";
import type { Order } from "@/lib/pipeline/orders";

import { testOrder, testSettings } from "./fixtures";

const output = (overrides: Partial<AnalysisOutput> = {}): AnalysisOutput => ({
  category: "order_status",
  urgency: "normal",
  urgencyReasonRu: "Вопрос о статусе заказа",
  urgencyReasonEn: "Order status question",
  sentiment: "neutral",
  language: "ru",
  orderNumber: null,
  product: null,
  rating: null,
  isSpam: false,
  summaryRu: "Клиент спрашивает о заказе.",
  summaryEn: "The customer asks about an order.",
  draftReply: "Здравствуйте!",
  ...overrides,
});

function deps(generate: AnalysisDeps["generate"], orders: Record<string, Order> = {}) {
  return {
    generate: vi.fn(generate),
    findOrder: vi.fn(async (number: string) => orders[number] ?? null),
    sleep: vi.fn(async () => {}),
  };
}

const input = (body: string, extra: Partial<AnalysisInput> = {}): AnalysisInput => ({
  settings: testSettings,
  message: { channel: "email", body },
  history: [],
  customerEmail: testOrder.customerEmail,
  now: new Date("2026-11-27T12:00:00Z"),
  ...extra,
});

describe("runAnalysis", () => {
  it("loads the order found by regex and passes it to the model", async () => {
    const d = deps(async () => output({ orderNumber: "OB-104582" }), { "OB-104582": testOrder });
    const result = await runAnalysis(input("Где заказ OB-104582?"), d);
    expect(d.findOrder).toHaveBeenCalledWith("OB-104582");
    expect(d.generate).toHaveBeenCalledTimes(1);
    expect(d.generate.mock.calls[0][0].prompt).toContain("Tracking number: 1Z12345603456789012");
    expect(result.order?.number).toBe("OB-104582");
    expect(result.orderVerified).toBe(true);
    expect(result.orderNumber).toBe("OB-104582");
  });

  it("hides order details from a sender who is not the order's customer", async () => {
    const d = deps(async () => output(), { "OB-104582": testOrder });
    const result = await runAnalysis(
      input("Где заказ OB-104582?", { customerEmail: "stranger@example.com" }),
      d,
    );
    const prompt = d.generate.mock.calls[0][0].prompt;
    expect(prompt).not.toContain(testOrder.trackingNumber!);
    expect(prompt).not.toContain("Status: in_transit");
    expect(prompt).toContain("ownership is not confirmed");
    expect(result.orderVerified).toBe(false);
    expect(result.order?.number).toBe("OB-104582");
  });

  it("treats a Telegram sender without email as unverified", async () => {
    const d = deps(async () => output(), { "OB-104582": testOrder });
    const result = await runAnalysis(input("OB-104582?", { customerEmail: null }), d);
    expect(result.orderVerified).toBe(false);
  });

  it("matches the owner email case-insensitively", async () => {
    const d = deps(async () => output(), { "OB-104582": testOrder });
    const result = await runAnalysis(
      input("OB-104582?", { customerEmail: " Irina.Smirnova@Example.com " }),
      d,
    );
    expect(result.orderVerified).toBe(true);
  });

  it("uses the form hint before the message text", async () => {
    const d = deps(async () => output(), { "OB-104582": testOrder });
    const result = await runAnalysis(input("Где мой заказ?", { orderNumberHint: "ob-104582" }), d);
    expect(result.orderNumber).toBe("OB-104582");
  });

  it("finds the order number in the conversation history", async () => {
    const d = deps(async () => output(), { "OB-104582": testOrder });
    const result = await runAnalysis(
      input("Есть новости?", {
        history: [{ direction: "in", body: "Мой заказ OB-104582", createdAt: new Date("2026-11-25") }],
      }),
      d,
    );
    expect(result.orderNumber).toBe("OB-104582");
  });

  it("re-runs exactly once when the model finds a number the regex missed", async () => {
    const d = deps(async () => output({ orderNumber: "OB 104582" }), { "OB-104582": testOrder });
    const result = await runAnalysis(input("Заказ номер OB 104582 не пришёл"), d);
    expect(d.generate).toHaveBeenCalledTimes(2);
    expect(d.generate.mock.calls[1][0].prompt).toContain("Order number: OB-104582");
    expect(result.order?.number).toBe("OB-104582");
  });

  it("does not re-run when the model returns no number", async () => {
    const d = deps(async () => output());
    await runAnalysis(input("Какая гарантия на ноутбуки?"), d);
    expect(d.generate).toHaveBeenCalledTimes(1);
  });

  it("retries failed model calls up to 3 attempts with pauses", async () => {
    let calls = 0;
    const d = deps(async () => {
      calls++;
      if (calls < 3) throw new Error("503");
      return output();
    });
    await runAnalysis(input("Вопрос"), d);
    expect(d.generate).toHaveBeenCalledTimes(3);
    expect(d.sleep).toHaveBeenCalledTimes(2);
  });

  it("throws after 3 failed attempts", async () => {
    const d = deps(async () => {
      throw new Error("quota exceeded");
    });
    await expect(runAnalysis(input("Вопрос"), d)).rejects.toThrow("quota exceeded");
    expect(d.generate).toHaveBeenCalledTimes(3);
  });

  it("clears the draft for spam", async () => {
    const d = deps(async () => output({ isSpam: true, draftReply: "Спасибо за предложение" }));
    const result = await runAnalysis(input("SEO продвижение сайта недорого"), d);
    expect(result.draftReply).toBe("");
  });
});
