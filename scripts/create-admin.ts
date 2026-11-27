import "./load-env";

import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";

import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";

import { db } from "../src/db";
import { account, user } from "../src/db/schema";
import { loginSchema } from "../src/lib/validations/auth";

// Public sign-up is disabled, so panel users are created directly in the database
// with the same password hashing Better Auth uses for email/password sign-in.
async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      password: { type: "string" },
      name: { type: "string", default: "Manager" },
      locale: { type: "string", default: "ru" },
    },
  });

  const parsed = loginSchema.safeParse({
    email: values.email?.trim().toLowerCase(),
    password: values.password,
  });
  if (!parsed.success) {
    console.error(
      "Usage: npm run create-admin -- --email <email> --password <min 8 chars> [--name <name>] [--locale ru|en]",
    );
    process.exit(1);
  }
  const locale = values.locale === "en" ? "en" : "ru";
  const { email, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  const now = new Date();

  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (existing) {
    await db
      .update(account)
      .set({ password: passwordHash, updatedAt: now })
      .where(eq(account.userId, existing.id));
    console.log(`User ${email} already exists — password updated.`);
    return;
  }

  const userId = randomUUID();
  await db.insert(user).values({
    id: userId,
    name: values.name ?? "Manager",
    email,
    emailVerified: true,
    locale,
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
  console.log(`User ${email} created.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
