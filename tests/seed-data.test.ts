import { describe, expect, it } from "vitest";

import { generateOrders, storeSettings } from "../scripts/seed-data";

const now = new Date("2026-11-27T12:00:00Z");

describe("generateOrders", () => {
  const orders = generateOrders(60, now);

  it("creates 60 orders with unique OB-XXXXXX numbers", () => {
    expect(orders).toHaveLength(60);
    expect(orders.every((o) => /^OB-\d{6}$/.test(o.number))).toBe(true);
    expect(new Set(orders.map((o) => o.number)).size).toBe(60);
  });

  it("is deterministic", () => {
    expect(generateOrders(60, now)).toEqual(orders);
  });

  it("places orders within the last two months", () => {
    const twoMonthsAgo = now.getTime() - 61 * 24 * 60 * 60 * 1000;
    expect(orders.every((o) => o.createdAt.getTime() >= twoMonthsAgo && o.createdAt <= now)).toBe(true);
  });

  it("covers several statuses and carriers", () => {
    expect(new Set(orders.map((o) => o.status)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(orders.map((o) => o.carrier).filter(Boolean)).size).toBeGreaterThanOrEqual(3);
  });

  it("gives shipped orders a carrier and tracking number, and unshipped ones none", () => {
    for (const order of orders) {
      const shipped = !["processing", "cancelled"].includes(order.status);
      expect(Boolean(order.carrier && order.trackingNumber)).toBe(shipped);
    }
  });

  it("uses example.com customer emails and a total matching the items", () => {
    for (const order of orders) {
      expect(order.customerEmail.endsWith("@example.com")).toBe(true);
      const subtotal = order.items.reduce((sum, item) => sum + item.price * item.qty, 0);
      expect(Number(order.total)).toBeCloseTo(subtotal >= 100 ? subtotal : subtotal + 9.9, 2);
    }
  });
});

describe("storeSettings", () => {
  it("contains auto-acknowledgement placeholders in both languages", () => {
    for (const text of [storeSettings.autoAckRu, storeSettings.autoAckEn]) {
      expect(text).toContain("{number}");
      expect(text).toContain("{hours}");
    }
  });
});
