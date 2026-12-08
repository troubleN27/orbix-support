import { beforeEach, describe, expect, it, vi } from "vitest";

import { GUEST_REWRITE_LIMIT, GUEST_SIGN_IN_LIMIT, guestRewriteKey, isGuestRestrictedAuthPath } from "@/lib/guest/rules";

// Guest mode (docs/guest-access): restricted actions, simulated replies, limits and sign-in.
const requireUser = vi.fn();
const signInEmail = vi.fn();
vi.mock("@/lib/auth", async () => ({
  ...(await import("./auth-mock")).authMock(() => requireUser()),
  getSession: async () => null,
  auth: { api: { signInEmail: (...args: unknown[]) => signInEmail(...args) } },
}));
const sendToCustomer = vi.fn();
vi.mock("@/lib/channels/send-reply", () => ({ sendToCustomer: (...args: unknown[]) => sendToCustomer(...args) }));
const generateDraft = vi.fn();
vi.mock("@/lib/pipeline/rewrite", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  generateDraft: (...args: unknown[]) => generateDraft(...args),
}));
const takeRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({ takeRateLimit: (...args: unknown[]) => takeRateLimit(...args) }));
const after = vi.fn();
vi.mock("next/server", () => ({ after: (...args: unknown[]) => after(...args) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieSet = vi.fn();
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.7" }),
  cookies: async () => ({ set: cookieSet, delete: vi.fn() }),
}));

const THREAD = "5b0c0f4e-8a52-4a4b-9d3a-1f0a5e2c7b11";
const GUEST = { id: "g1", role: "guest" };
const ADMIN = { id: "a1", role: "admin" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("guest restrictions", () => {
  it("reject admin-only actions for the guest on the server", async () => {
    requireUser.mockResolvedValue(GUEST);
    const inbox = await import("@/app/admin/(panel)/inbox/actions");
    const settings = await import("@/app/admin/(panel)/settings/actions");
    const forbidden = { ok: false, error: "guest_forbidden" };
    expect(await inbox.retryAnalysis({ threadId: THREAD })).toEqual(forbidden);
    expect(await inbox.retrySheetSync({ threadId: THREAD })).toEqual(forbidden);
    expect(await settings.testSheetsConnection({ spreadsheet: "x", language: "ru" })).toEqual(forbidden);
    expect(await settings.syncPendingThreads({ afterNumber: 0 })).toEqual(forbidden);
    expect(await settings.saveSettings({} as never)).toEqual(forbidden);
  });

  it("save the guest's reply as simulated and never sync it to Google Sheets", async () => {
    requireUser.mockResolvedValue(GUEST);
    sendToCustomer.mockResolvedValue({ messageId: "m1" });
    const inbox = await import("@/app/admin/(panel)/inbox/actions");
    expect(await inbox.sendReply({ threadId: THREAD, text: "Ответ", draftText: "Ответ" })).toEqual({
      ok: true,
      data: { simulated: true },
    });
    expect(sendToCustomer).toHaveBeenCalledWith(expect.objectContaining({ threadId: THREAD, userId: "g1", simulate: true }));
    expect(after).not.toHaveBeenCalled();
  });

  it("send the manager's reply for real and sync it", async () => {
    requireUser.mockResolvedValue(ADMIN);
    sendToCustomer.mockResolvedValue({ messageId: "m1" });
    const inbox = await import("@/app/admin/(panel)/inbox/actions");
    expect(await inbox.sendReply({ threadId: THREAD, text: "Ответ", draftText: null })).toEqual({
      ok: true,
      data: { simulated: false },
    });
    expect(sendToCustomer).toHaveBeenCalledWith(expect.objectContaining({ simulate: false }));
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("cap guest draft rewrites per day and leave the manager unlimited", async () => {
    const inbox = await import("@/app/admin/(panel)/inbox/actions");
    generateDraft.mockResolvedValue("Новый черновик");

    requireUser.mockResolvedValue(GUEST);
    takeRateLimit.mockResolvedValueOnce(true);
    expect(await inbox.rewriteDraft({ threadId: THREAD, currentText: "Текст", mode: "shorter" })).toEqual({
      ok: true,
      data: "Новый черновик",
    });
    expect(takeRateLimit).toHaveBeenCalledWith(expect.stringMatching(/^guest-rewrite:\d{4}-\d{2}-\d{2}$/), GUEST_REWRITE_LIMIT, 86_400_000);

    takeRateLimit.mockResolvedValueOnce(false);
    generateDraft.mockClear();
    expect(await inbox.rewriteDraft({ threadId: THREAD, currentText: "Текст", mode: "shorter" })).toEqual({
      ok: false,
      error: "guest_limit",
    });
    expect(generateDraft).not.toHaveBeenCalled();

    requireUser.mockResolvedValue(ADMIN);
    takeRateLimit.mockClear();
    await inbox.rewriteDraft({ threadId: THREAD, currentText: "Текст", mode: "shorter" });
    expect(takeRateLimit).not.toHaveBeenCalled();
  });
});

describe("sign in as guest", () => {
  it("is unavailable without the guest account in the environment", async () => {
    vi.stubEnv("GUEST_EMAIL", "");
    vi.stubEnv("GUEST_PASSWORD", "");
    const { signInAsGuest } = await import("@/app/admin/actions");
    expect(await signInAsGuest("en")).toEqual({ ok: false, error: "unavailable" });
    expect(signInEmail).not.toHaveBeenCalled();
  });

  it("allows a limited number of sign-ins per IP", async () => {
    vi.stubEnv("GUEST_EMAIL", "guest@orbix.local");
    vi.stubEnv("GUEST_PASSWORD", "server-side-secret");
    takeRateLimit.mockResolvedValue(false);
    const { signInAsGuest } = await import("@/app/admin/actions");
    expect(await signInAsGuest("en")).toEqual({ ok: false, error: "rate_limited" });
    expect(takeRateLimit).toHaveBeenCalledWith(expect.stringMatching(/^guest-login:[0-9a-f]{32}$/), GUEST_SIGN_IN_LIMIT, 3_600_000);
    // The IP itself is never stored in the key.
    expect(String(takeRateLimit.mock.calls[0][0])).not.toContain("203.0.113.7");
    expect(signInEmail).not.toHaveBeenCalled();
  });

  it("signs in on the server and keeps the password out of the result", async () => {
    vi.stubEnv("GUEST_EMAIL", "guest@orbix.local");
    vi.stubEnv("GUEST_PASSWORD", "server-side-secret");
    takeRateLimit.mockResolvedValue(true);
    signInEmail.mockResolvedValue({});
    const { signInAsGuest } = await import("@/app/admin/actions");
    const result = await signInAsGuest("ru");
    expect(result).toEqual({ ok: true });
    expect(JSON.stringify(result)).not.toContain("server-side-secret");
    expect(signInEmail).toHaveBeenCalledWith(
      expect.objectContaining({ body: { email: "guest@orbix.local", password: "server-side-secret" } }),
    );
    // The panel opens in the language of the sign-in page.
    expect(cookieSet).toHaveBeenCalledWith("panel_locale", "ru", expect.objectContaining({ path: "/admin" }));
  });
});

describe("guest rules", () => {
  it("block account changes for the guest in Better Auth", () => {
    for (const path of [
      "/change-password",
      "/change-email",
      "/update-user",
      "/delete-user",
      "/list-sessions",
      "/revoke-other-sessions",
      "/list-accounts",
      "/unlink-account",
      undefined,
    ]) {
      expect(isGuestRestrictedAuthPath(path)).toBe(true);
    }
    for (const path of ["/sign-in/email", "/sign-out", "/get-session"]) {
      expect(isGuestRestrictedAuthPath(path)).toBe(false);
    }
  });

  it("count rewrites by the store's calendar day", () => {
    // 22:30 UTC on 27 Nov is already 28 Nov in Moscow.
    expect(guestRewriteKey(new Date("2026-11-27T22:30:00Z"), "Europe/Moscow")).toBe("guest-rewrite:2026-11-28");
  });
});
