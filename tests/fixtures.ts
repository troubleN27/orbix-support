import type { Order } from "@/lib/pipeline/orders";
import type { StoreSettings } from "@/lib/pipeline/prompts";

import { storeSettings } from "../scripts/seed-data";

export const testSettings: StoreSettings = {
  ...storeSettings,
  sheetsSpreadsheetId: null,
};

export const testOrder: Order = {
  number: "OB-104582",
  customerEmail: "irina.smirnova@example.com",
  customerName: "Ирина Смирнова",
  status: "in_transit",
  items: [{ name: "Наушники Sony WH-1000XM5", qty: 1, price: 349 }],
  total: "349.00",
  currency: "USD",
  carrier: "UPS",
  trackingNumber: "1Z12345603456789012",
  createdAt: new Date("2026-11-20T10:00:00Z"),
  estimatedDelivery: "2026-11-26",
  deliveredAt: null,
};
