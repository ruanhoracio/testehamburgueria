import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { AdminOrder } from "@shared/types";
import type { OrderStatus } from "@shared/constants";
import { api, ApiError } from "./api";
import { useLiveChannel } from "./realtime";

export type Me = { id: string; email: string; name: string; role: "admin" | "staff" };

export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () => api<Me>("/auth/me"),
    retry: false,
    staleTime: 5 * 60_000,
  });

export type AdminSettings = {
  name: string; description: string; address: string; logoKey: string | null; logoUrl: string | null; whatsapp: string;
  hours: Record<string, { open: string; close: string }[]>;
  manualStatus: "auto" | "open" | "closed";
  prepMinutes: number; deliveryMinutes: number; minOrderCents: number; lateAfterMinutes: number;
  payPixOnline: boolean; payCardOnline: boolean; payCash: boolean; payCardMachine: boolean; payPixOffline: boolean; payWhatsapp: boolean;
  typeDelivery: boolean; typePickup: boolean; typeTable: boolean; tableCount: number; autoPrint: boolean;
  status: { open: boolean; reason: string; nextOpening: string | null };
  zones: { id: string; neighborhood: string; feeCents: number; active: boolean }[];
};
export const useAdminSettings = () =>
  useQuery({ queryKey: ["admin-settings"], queryFn: () => api<AdminSettings>("/admin/settings"), refetchInterval: 60_000 });

/** Mostra o erro da API num toast (mensagem já vem em pt-BR). */
export const toastError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : "Algo deu errado. Tente novamente.");

/** Quadro de pedidos em tempo real (WebSocket + polling de reserva). */
export function useOrdersBoard(onNewOrders?: (orders: AdminOrder[]) => void) {
  const qc = useQueryClient();
  const connectedRef = useRef(false);
  const q = useQuery({
    queryKey: ["admin-orders", "board"],
    queryFn: () => api<AdminOrder[]>("/admin/orders"),
    refetchInterval: () => (connectedRef.current ? 60_000 : 8_000),
    refetchIntervalInBackground: true,
  });
  const connected = useLiveChannel("/api/admin/orders/ws", () => {
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
  });
  connectedRef.current = connected;

  // Detecta pedidos novos (para notificação do navegador)
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const incoming = q.data.filter((o) => o.status === "new" || o.status === "pending_confirmation");
    if (seen.current) {
      const fresh = incoming.filter((o) => !seen.current!.has(o.id));
      if (fresh.length) onNewOrders?.(fresh);
    }
    seen.current = new Set(q.data.map((o) => o.id));
  }, [q.data, onNewOrders]);

  return { ...q, connected };
}

export function useOrderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: OrderStatus; reason?: string }) =>
      api<AdminOrder>(`/admin/orders/${id}/status`, { method: "POST", json: { status, reason } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-orders"] }),
    onError: (e) => {
      toastError(e);
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });
}

// ---------------------------------------------------------------- alerta sonoro

const SOUND_KEY = "bh:admin:sound";
let audioCtx: AudioContext | null = null;

export const soundPref = {
  get: () => localStorage.getItem(SOUND_KEY) !== "off",
  set: (on: boolean) => localStorage.setItem(SOUND_KEY, on ? "on" : "off"),
};

/** Navegadores só liberam áudio após um clique: chamamos isto no primeiro clique da página. */
export function unlockAudio() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch { /* sem suporte */ }
}
export const audioReady = () => audioCtx?.state === "running";

function beep() {
  if (!audioCtx || audioCtx.state !== "running") return;
  const t = audioCtx.currentTime;
  [880, 1320, 880].forEach((freq, i) => {
    const osc = audioCtx!.createOscillator();
    const gain = audioCtx!.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const start = t + i * 0.18;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    osc.connect(gain).connect(audioCtx!.destination);
    osc.start(start);
    osc.stop(start + 0.17);
  });
}

/** Toca em loop enquanto houver pedido novo não aceito. */
export function useOrderAlarm(active: boolean, enabled: boolean) {
  useEffect(() => {
    if (!active || !enabled) return;
    beep();
    const t = setInterval(beep, 2500);
    return () => clearInterval(t);
  }, [active, enabled]);
}

export function notifyBrowser(title: string, body: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, icon: "/icon.svg", tag: title, requireInteraction: true });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* alguns navegadores móveis só permitem via service worker */ }
}

/** Reativo: vira true logo após o primeiro clique/tecla que libera o áudio. */
export function useAudioReady() {
  const [ready, setReady] = useState(audioReady());
  useEffect(() => {
    if (ready) return;
    const h = () => setTimeout(() => setReady(audioReady()), 50);
    window.addEventListener("pointerdown", h);
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("pointerdown", h); window.removeEventListener("keydown", h); };
  }, [ready]);
  return ready;
}
