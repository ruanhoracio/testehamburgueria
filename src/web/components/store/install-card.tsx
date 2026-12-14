import { Share, SquarePlus, X } from "lucide-react";
import { useInstall } from "@/lib/install";

/** Convite para colocar o app na tela inicial do celular (Android: botão; iPhone: passo a passo). */
export function InstallCard() {
  const { mode, install, dismiss } = useInstall();
  if (!mode) return null;

  return (
    <section aria-label="Instalar o app" className="reveal-up relative mt-4 flex items-center gap-3 overflow-hidden rounded-card border border-primary/30 bg-gradient-to-r from-brand-wine/50 to-surface p-3 pr-10">
      <img src="/icon-192.png" alt="" className="size-12 shrink-0 rounded-[14px] shadow-glow" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-heading font-extrabold">Brasa Burger no seu celular</p>
        {mode === "prompt" ? (
          <p className="text-muted-foreground">Peça com um toque, direto da tela inicial.</p>
        ) : (
          <p className="text-muted-foreground">
            Toque em <Share className="inline size-4 -translate-y-0.5 text-foreground" aria-label="Compartilhar" /> e depois em{" "}
            <span className="whitespace-nowrap font-semibold text-foreground">
              <SquarePlus className="inline size-4 -translate-y-0.5" aria-hidden /> Adicionar à Tela de Início
            </span>
            .
          </p>
        )}
      </div>
      {mode === "prompt" && (
        <button type="button" onClick={install} className="shrink-0 rounded-pill bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground shadow-glow active:scale-95">
          Instalar
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="Agora não" className="absolute right-1 top-1 grid size-9 place-items-center rounded-full text-muted-foreground active:scale-90">
        <X className="size-4" />
      </button>
    </section>
  );
}
