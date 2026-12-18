import { cn } from "@/lib/utils";

/** The accent full stop that ends every page headline. */
export function Dot() {
  return (
    <span aria-hidden className="text-accent">
      .
    </span>
  );
}

export function PageTitle({ children, eyebrow, className }: { children: React.ReactNode; eyebrow?: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      {eyebrow && <p className="label-mono mb-2 text-muted">{eyebrow}</p>}
      <h1 className="headline text-[40px] sm:text-[52px]">
        {children}
        <Dot />
      </h1>
    </div>
  );
}

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("card p-5", className)} {...props} />;
}

export function CardTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="font-display text-xl font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function Progress({ value, label, className }: { value: number; label?: string; className?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Completion"}
      className={cn("h-2.5 w-full overflow-hidden rounded-full border-[1.5px] border-outline bg-surface", className)}
    >
      <div className="h-full rounded-full bg-accent" style={{ width: `${v}%` }} />
    </div>
  );
}

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-11 w-full rounded-[var(--radius-control)] border-2 border-outline bg-surface px-3 text-sm text-text placeholder:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("label-mono mb-1.5 block text-muted", className)} {...props} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded-md border-[1.5px] border-outline bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text">
      {children}
    </kbd>
  );
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-[var(--radius-control)] border-2 border-outline bg-surface px-3 text-sm text-text",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-24 w-full rounded-[var(--radius-control)] border-2 border-outline bg-surface px-3 py-2 text-sm text-text placeholder:text-muted",
        className,
      )}
      {...props}
    />
  );
}

export function FormMessage({ error, success }: { error?: string | null; success?: string | null }) {
  if (error)
    return (
      <p role="alert" className="rounded-lg border-2 border-critical bg-tint px-3 py-2 text-sm font-medium text-critical-text">
        {error}
      </p>
    );
  if (success)
    return (
      <p role="status" className="rounded-lg border-2 border-success bg-success-bg px-3 py-2 text-sm font-medium text-success">
        {success}
      </p>
    );
  return null;
}

export function Empty({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("rounded-xl border-2 border-dashed border-line p-4 text-center text-sm text-muted", className)}>{children}</p>;
}
