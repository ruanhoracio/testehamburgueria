import { Minus, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 99,
  allowRemove,
  size = "md",
  label = "Quantidade",
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  /** Mostra lixeira quando value === 1 (na sacola) */
  allowRemove?: boolean;
  size?: "sm" | "md";
  label?: string;
}) {
  const btn = cn(
    "flex items-center justify-center rounded-pill text-primary hover:bg-primary-soft disabled:text-muted-foreground disabled:hover:bg-transparent",
    size === "sm" ? "size-11" : "size-12",
  );
  const removing = allowRemove && value <= 1;
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-pill border border-input bg-surface">
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value - 1)}
        disabled={!removing && value <= min}
        aria-label={removing ? "Remover item" : "Diminuir quantidade"}
      >
        {removing ? <Trash2 className="size-5" /> : <Minus className="size-5" />}
      </button>
      <span aria-live="polite" className="min-w-8 text-center text-base font-semibold tabular-nums">{value}</span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Aumentar quantidade">
        <Plus className="size-5" />
      </button>
    </div>
  );
}
