import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";

/**
 * Hub de tempo real (um único Durable Object).
 * Canais: "admin" (painel e cozinha) e "order:<publicCode>" (página de acompanhamento).
 * Usa WebSocket Hibernation: conexões ociosas não consomem duração (cabe no plano gratuito).
 * O Worker valida quem pode assinar cada canal ANTES de encaminhar o upgrade para cá.
 */
export class RealtimeHub extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/connect") {
      const channel = url.searchParams.get("channel");
      if (!channel) return new Response("channel obrigatório", { status: 400 });
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, [channel]);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/publish" && request.method === "POST") {
      const { channels, event } = (await request.json()) as { channels: string[]; event: unknown };
      const msg = JSON.stringify(event);
      for (const ch of channels) {
        for (const ws of this.ctx.getWebSockets(ch)) {
          try { ws.send(msg); } catch { /* conexão encerrada */ }
        }
      }
      return new Response("ok");
    }

    return new Response("not found", { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") ws.send("pong");
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code, "bye"); } catch { /* já fechado */ }
  }
}

/** Publica um evento nos canais informados (chamado pela API após mudar um pedido). */
export async function publish(env: Env, channels: string[], event: unknown) {
  const stub = env.HUB.get(env.HUB.idFromName("hub"));
  await stub.fetch("https://hub/publish", { method: "POST", body: JSON.stringify({ channels, event }) });
}
