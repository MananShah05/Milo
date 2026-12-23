import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export function Surface({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn("rounded-xl border bg-card p-4", className)}>{children}</section>;
}

export function Heading({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h2 className="font-display text-sm font-semibold tracking-tight">{children}</h2>
      {aside}
    </div>
  );
}

type Tone = "mint" | "lavender" | "warn" | "muted" | "danger";
const TONES: Record<Tone, string> = {
  mint: "bg-primary/10 text-primary",
  lavender: "bg-lavender/10 text-lavender",
  warn: "bg-warning/12 text-warning",
  muted: "bg-muted text-muted-foreground",
  danger: "bg-destructive/10 text-destructive",
};
export function Pill({ tone = "muted", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SimTag() {
  return <Pill tone="warn">Simulated</Pill>;
}

export function Disclosure({
  title,
  children,
  defaultOpen = false,
}: {
  title: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-md py-1.5 text-left text-sm font-semibold text-foreground hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0">{title}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-1.5 text-sm text-muted-foreground">{children}</CollapsibleContent>
    </Collapsible>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted px-2.5 py-2">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <div className="font-display text-base font-semibold leading-tight tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}
