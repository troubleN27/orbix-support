import "./load-env";

import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";

import { db } from "../src/db";
import { account, user } from "../src/db/schema";

// Creates (or resets the password of) the shared guest account of the panel.
// Usage: npm run guest:create [-- --write-env]
//   without flags: prints GUEST_EMAIL and GUEST_PASSWORD for .env.local
//   --write-env:   writes them into .env.local instead of printing the password
const GUEST_EMAIL = "guest@orbix.local";

function upsertEnv(file: string, values: Record<string, string>) {
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    // A new .env.local is fine.
  }
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    text = pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\s*$/, "")}\n${line}\n`;
  }
  writeFileSync(file, text.startsWith("\n") ? text.slice(1) : text);
}

async function main() {
  const { values } = parseArgs({ options: { "write-env": { type: "boolean", default: false } } });
  // 24 characters from a URL-safe alphabet.
  const password = randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(password);
  const now = new Date();

  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, GUEST_EMAIL));
  if (existing) {
    await db.update(user).set({ role: "guest", updatedAt: now }).where(eq(user.id, existing.id));
    await db.update(account).set({ password: passwordHash, updatedAt: now }).where(eq(account.userId, existing.id));
    console.log(`Guest ${GUEST_EMAIL} already exists — password updated.`);
  } else {
    const userId = randomUUID();
    await db.insert(user).values({
      id: userId,
      name: "Guest",
      email: GUEST_EMAIL,
      emailVerified: true,
      locale: "en",
      role: "guest",
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`Guest ${GUEST_EMAIL} created.`);
  }

  if (values["write-env"]) {
    upsertEnv(".env.local", { GUEST_EMAIL, GUEST_PASSWORD: password });
    console.log("GUEST_EMAIL and GUEST_PASSWORD written to .env.local.");
  } else {
    console.log("Add to .env.local:");
    console.log(`GUEST_EMAIL=${GUEST_EMAIL}`);
    console.log(`GUEST_PASSWORD=${password}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
