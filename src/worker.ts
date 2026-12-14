import { app } from "./api/app";
import type { Env } from "./api/env";
import { getDb } from "./api/db";
import { expireOverduePayments } from "./api/order-service";
export { RealtimeHub } from "./api/realtime";

export default {
  fetch: app.fetch,
  /** Cron (a cada minuto): expira pagamentos online vencidos e limpa dados temporários. */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    const db = getDb(env.DB);
    await expireOverduePayments(env, db, ctx);
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM rate_limits WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
      env.DB.prepare("DELETE FROM webhook_events WHERE received_at < ?").bind(now - 30 * 86_400_000),
    ]);
  },
} satisfies ExportedHandler<Env>;
