import { cn } from "@/lib/utils";

export function Tabs<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-pill bg-muted p-1">
      {items.map(([k, text]) => (
        <button key={k} role="tab" type="button" aria-selected={value === k} onClick={() => onChange(k)} className={cn("min-h-11 rounded-pill px-4 text-sm font-semibold", value === k ? "bg-surface shadow-card" : "text-muted-foreground hover:text-foreground")}>
          {text}
        </button>
      ))}
    </div>
  );
}
