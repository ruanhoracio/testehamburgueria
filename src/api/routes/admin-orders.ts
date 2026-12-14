import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { ORDER_STATUSES } from "@shared/constants";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { requireAuth } from "../auth";
import { bad, parseJson } from "../validate";
import { toAdminOrders, transitionOrder } from "../order-service";
import { spDayStart } from "../time";

const ACTIVE = ["awaiting_payment", "pending_confirmation", "new", "preparing", "ready", "out_for_delivery"] as const;

export const adminOrderRoutes = new Hono<AppBindings>()
  .use(requireAuth())
  /** Quadro: pedidos em andamento + concluídos/cancelados de hoje. */
  .get("/", async (c) => {
    const view = c.req.query("view") ?? "board";
    const db = c.var.db;
    let rows;
    if (view === "cancelled") {
      rows = await db.select().from(schema.orders)
        .where(and(eq(schema.orders.status, "cancelled"), gte(schema.orders.createdAt, spDayStart(6))))
        .orderBy(desc(schema.orders.createdAt)).limit(100);
    } else {
      const today = spDayStart(0);
      rows = await db.select().from(schema.orders)
        .where(or(inArray(schema.orders.status, [...ACTIVE]), and(inArray(schema.orders.status, ["completed", "cancelled"]), gte(schema.orders.updatedAt, today))))
        .orderBy(desc(schema.orders.createdAt)).limit(300);
    }
    c.header("cache-control", "no-store");
    return c.json(await toAdminOrders(db, rows));
  })
  .get("/ws", async (c) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") throw bad("Esperado WebSocket.", 400);
    const stub = c.env.HUB.get(c.env.HUB.idFromName("hub"));
    return stub.fetch(new Request("https://hub/connect?channel=admin", c.req.raw));
  })
  .get("/:id", async (c) => {
    const o = await c.var.db.query.orders.findFirst({ where: eq(schema.orders.id, c.req.param("id")) });
    if (!o) throw bad("Pedido não encontrado.", 404);
    const [view] = await toAdminOrders(c.var.db, [o]);
    const events = await c.var.db.select().from(schema.orderEvents).where(eq(schema.orderEvents.orderId, o.id)).orderBy(schema.orderEvents.createdAt);
    return c.json({ ...view, events });
  })
  .post("/:id/status", async (c) => {
    const body = await parseJson(c, z.object({ status: z.enum(ORDER_STATUSES), reason: z.string().trim().max(200).nullish() }));
    const updated = await transitionOrder(c.env, c.var.db, c.executionCtx, c.req.param("id"), body.status, {
      userId: c.var.user!.id,
      reason: body.reason ?? null,
    });
    const [view] = await toAdminOrders(c.var.db, [updated]);
    return c.json(view);
  });
