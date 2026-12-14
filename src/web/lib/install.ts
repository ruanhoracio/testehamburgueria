import { useSyncExternalStore } from "react";

/** Evento do Chrome/Android para instalar o app (não tipado no DOM padrão). */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "bb-install-dismissed";
const DISMISS_DAYS = 14;

let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Registrado o quanto antes (importado no main.tsx): o evento pode chegar antes do cardápio montar
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    emit();
  });
}

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isMobile = () => window.matchMedia("(pointer: coarse)").matches;

const wasDismissed = () => {
  try {
    const t = Number(localStorage.getItem(DISMISS_KEY));
    return t > 0 && Date.now() - t < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
};

export type InstallMode = "prompt" | "ios" | null;

function getMode(): InstallMode {
  if (installed || isStandalone() || wasDismissed() || !isMobile()) return null;
  if (deferred) return "prompt";
  if (isIos()) return "ios";
  return null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useInstall() {
  const mode = useSyncExternalStore(subscribe, getMode, () => null);
  return {
    mode,
    async install() {
      if (!deferred) return;
      const ev = deferred;
      deferred = null;
      await ev.prompt();
      await ev.userChoice.catch(() => undefined);
      emit();
    },
    dismiss() {
      try {
        localStorage.setItem(DISMISS_KEY, String(Date.now()));
      } catch { /* modo privado */ }
      emit();
    },
  };
}
