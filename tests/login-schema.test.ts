import { describe, expect, it } from "vitest";

import { loginSchema } from "@/lib/validations/auth";

describe("loginSchema", () => {
  it("accepts a valid email and password", () => {
    expect(loginSchema.safeParse({ email: "manager@example.com", password: "s3cure-pass" }).success).toBe(true);
  });

  it("rejects an invalid email", () => {
    expect(loginSchema.safeParse({ email: "not-an-email", password: "s3cure-pass" }).success).toBe(false);
  });

  it("rejects passwords shorter than 8 characters", () => {
    expect(loginSchema.safeParse({ email: "manager@example.com", password: "short" }).success).toBe(false);
  });
});
