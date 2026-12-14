import { cn } from "@/lib/utils";

export function ProductImage({ src, className, muted }: { src: string | null; className?: string; muted?: boolean }) {
  return (
    <div className={cn("overflow-hidden bg-primary-soft", className)}>
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" className={cn("size-full object-cover", muted && "grayscale")} />
      ) : (
        <div className="flex size-full items-center justify-center bg-[radial-gradient(circle_at_50%_60%,var(--color-brand-wine),var(--color-surface)_70%)]">
          <img src="/brand/flame.svg" alt="" className="h-2/5 opacity-80" />
        </div>
      )}
    </div>
  );
}
