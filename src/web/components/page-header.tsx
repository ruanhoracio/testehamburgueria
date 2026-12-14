import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

export function PageHeader({ title, back = "/cardapio", action }: { title: string; back?: string; action?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border bg-background/80 px-2 backdrop-blur-md">
      <Link to={back} aria-label="Voltar" className="flex size-11 items-center justify-center rounded-pill hover:bg-muted">
        <ArrowLeft className="size-5" />
      </Link>
      <h1 className="flex-1 truncate font-display text-xl">{title}</h1>
      {action}
    </header>
  );
}
