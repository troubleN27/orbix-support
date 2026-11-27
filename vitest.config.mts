import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    // Modules that import the db client can be loaded without a real database;
    // tests never run queries.
    env: { DATABASE_URL: "postgresql://test:test@localhost:5432/test" },
  },
});
