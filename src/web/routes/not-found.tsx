import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export function NotFound() {
  return (
    <main className="mx-auto max-w-md">
      <EmptyState
        title="Página não encontrada"
        description="O endereço que você abriu não existe."
        action={<Button asChild><Link to="/cardapio">Ver cardápio</Link></Button>}
      />
    </main>
  );
}
