import type { ReactNode } from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { Button } from "./button";

export function EmptyState({ title, description, icon, action }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="text-muted-foreground [&_svg]:size-10">{icon ?? <Inbox />}</div>
      <h3 className="text-lg font-semibold">{title}</h3>
      {description && <p className="max-w-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <AlertTriangle className="size-10 text-danger" />
      <h3 className="text-lg font-semibold">Não foi possível carregar</h3>
      <p className="max-w-sm text-muted-foreground">{message ?? "Verifique sua conexão e tente novamente."}</p>
      {onRetry && <Button variant="outline" onClick={onRetry}>Tentar de novo</Button>}
    </div>
  );
}
