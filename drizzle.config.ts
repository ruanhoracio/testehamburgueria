import { defineConfig } from "drizzle-kit";

// Usado só para gerar migrations SQL a partir de db/schema.ts.
// Aplicação das migrations: `npm run db:migrate:local|remote` (wrangler).
export default defineConfig({
  dialect: "sqlite",
  schema: "./db/schema.ts",
  out: "./db/migrations",
});
