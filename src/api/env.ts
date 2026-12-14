import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "../../db/schema";

/** Bindings e segredos do Worker. Segredos (MP_*) vêm de `.dev.vars` local ou `wrangler secret put` em produção. */
export type Env = {
  DB: D1Database;
  IMAGES: KVNamespace;
  HUB: DurableObjectNamespace;
  ASSETS: Fetcher;
  APP_URL: string;
  PAYMENT_PROVIDER: string;
  MP_ACCESS_TOKEN?: string;
  MP_PUBLIC_KEY?: string;
  MP_WEBHOOK_SECRET?: string;
};

export type AppUser = { id: string; email: string; name: string; role: "admin" | "staff" };

export type AppBindings = {
  Bindings: Env;
  Variables: { db: DrizzleD1Database<typeof schema>; user?: AppUser };
};
