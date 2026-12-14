import { useDeferredValue, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Contact, Search } from "lucide-react";
import { formatBRL } from "@shared/money";
import { formatDate, formatPhone } from "@shared/format";
import { api } from "@/lib/api";
import { waLink } from "@/lib/text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { WhatsAppIcon } from "@/components/store/whatsapp-fab";

type Customer = { whatsapp: string; name: string; orders: number; totalCents: number; lastOrderAt: number };

export function AdminCustomers() {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q.trim());
  const list = useQuery({
    queryKey: ["admin-customers", dq],
    queryFn: () => api<Customer[]>(`/admin/customers${dq ? `?q=${encodeURIComponent(dq)}` : ""}`),
    placeholderData: keepPreviousData,
  });

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Clientes</h1>
        {list.data && <span className="text-sm text-muted-foreground">{list.data.length} cliente(s)</span>}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou WhatsApp" className="pl-10" aria-label="Buscar cliente" />
      </div>
      {list.isLoading ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full rounded-card" />)}</div>
      ) : list.isError ? (
        <ErrorState onRetry={() => list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState icon={<Contact />} title={dq ? "Nenhum cliente encontrado" : "Nenhum cliente ainda"} description={dq ? undefined : "Os clientes aparecem aqui após o primeiro pedido."} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left">
                <tr>
                  <th scope="col" className="px-4 py-3">Cliente</th>
                  <th scope="col" className="px-4 py-3 text-right">Pedidos</th>
                  <th scope="col" className="px-4 py-3 text-right">Total gasto</th>
                  <th scope="col" className="hidden px-4 py-3 sm:table-cell">Último pedido</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.map((c) => (
                  <tr key={c.whatsapp}>
                    <td className="px-4 py-2"><p className="font-semibold">{c.name}</p><p className="text-muted-foreground">{formatPhone(c.whatsapp)}</p></td>
                    <td className="px-4 py-2 text-right tabular-nums">{c.orders}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatBRL(c.totalCents)}</td>
                    <td className="hidden px-4 py-2 sm:table-cell">{formatDate(c.lastOrderAt)}</td>
                    <td className="px-4 py-2 text-right">
                      <Button asChild size="icon" variant="ghost" aria-label={`Conversar com ${c.name} no WhatsApp`}>
                        <a href={waLink(c.whatsapp, `Olá, ${c.name.split(" ")[0]}!`)} target="_blank" rel="noopener noreferrer"><WhatsAppIcon className="size-5 text-whatsapp" /></a>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </main>
  );
}
