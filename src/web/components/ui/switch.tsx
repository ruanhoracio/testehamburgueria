import { cn } from "@/lib/utils";

/** Toggle acessível (role="switch"), área de toque de 44px. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  disabled,
  className,
  id,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn("inline-flex h-11 min-w-11 items-center justify-center disabled:opacity-50", className)}
    >
      <span className={cn("relative h-7 w-12 rounded-pill transition-colors", checked ? "bg-success" : "bg-input")}>
        <span className={cn("absolute top-1 size-5 rounded-pill bg-surface shadow-card transition-transform", checked ? "translate-x-6" : "translate-x-1")} />
      </span>
    </button>
  );
}
