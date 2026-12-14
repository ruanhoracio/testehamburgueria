import { useEffect, useState } from "react";

/** Relógio que atualiza a cada `ms` (para tempo decorrido nos cards). */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const elapsedMin = (from: number, now: number) => Math.max(0, Math.floor((now - from) / 60_000));
export const elapsedLabel = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`);
