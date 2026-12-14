import { useEffect } from "react";
import { Outlet, useLocation, useSearchParams } from "react-router";
import { toast } from "sonner";
import { bag } from "@/lib/bag";

/** Layout do app do cliente: mobile-first, fundo da marca (textura) ocupando a tela inteira. */
export function StoreLayout() {
  const [params] = useSearchParams();
  const mesa = params.get("mesa");
  const { pathname } = useLocation();
  const wide = pathname === "/cardapio"; // o cardápio ocupa a tela toda; sacola, checkout e pedido ficam numa coluna

  // QR da mesa (/cardapio?mesa=5): já define "Consumo no local – Mesa 5" para o checkout
  useEffect(() => {
    if (!mesa) return;
    const n = Number(mesa);
    if (Number.isInteger(n) && n > 0 && n < 1000) {
      bag.setTable(n);
      toast.success(`Mesa ${n}`, { description: "Seu pedido será servido na mesa.", id: "mesa" });
    }
  }, [mesa]);

  return (
    <div className="brand-grain min-h-dvh">
      <div className={wide ? undefined : "mx-auto max-w-2xl"}>
        <Outlet />
      </div>
    </div>
  );
}
