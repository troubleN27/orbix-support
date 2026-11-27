import { describe, expect, it } from "vitest";

import { extractOrderNumbers, normalizeOrderNumber } from "@/lib/pipeline/orders";

describe("extractOrderNumbers", () => {
  it("finds numbers in any case and normalizes them", () => {
    expect(extractOrderNumbers("Мой заказ ob-104582, пришёл не тот товар")).toEqual(["OB-104582"]);
  });

  it("returns unique numbers from several texts in order", () => {
    expect(extractOrderNumbers("OB-100001 and OB-100002", "again OB-100001")).toEqual([
      "OB-100001",
      "OB-100002",
    ]);
  });

  it("ignores numbers with the wrong length or glued to other text", () => {
    expect(extractOrderNumbers("OB-12345, OB-1234567, XOB-123456")).toEqual([]);
  });

  it("handles empty input", () => {
    expect(extractOrderNumbers(null, undefined, "")).toEqual([]);
  });
});

describe("normalizeOrderNumber", () => {
  it("normalizes a hint from the form", () => {
    expect(normalizeOrderNumber(" ob-104582 ")).toBe("OB-104582");
    expect(normalizeOrderNumber("104582")).toBeNull();
  });
});
