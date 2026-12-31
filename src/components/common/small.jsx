import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function Field({ label, hint, className, children }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="block text-[12.5px] font-semibold text-foreground">{label}</span>
      {children}
      {hint ? <span className="block text-[11.5px] text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function SearchField({ value, onChange, placeholder = "Search" }) {
  return (
    <div className="relative w-full sm:w-[240px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-10 pl-9" aria-label={placeholder} />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      {Icon ? (
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
          <Icon className="h-5 w-5 text-muted-foreground" strokeWidth={1.6} />
        </span>
      ) : null}
      <div>
        <p className="font-heading text-[15px] font-semibold">{title}</p>
        {description ? <p className="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function TableCard({ title, subtitle, action, children }) {
  return (
    <div className="panel overflow-hidden">
      {title || action ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            {title ? <h2 className="font-heading text-sm font-semibold tracking-tight">{title}</h2> : null}
            {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p> : null}
          </div>
          {action}
        </div>
      ) : null}
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow mb-1">{eyebrow}</p> : null}
        <h1 className="font-display text-[34px] leading-[1.05] tracking-tight sm:text-[42px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-[14px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone, onClick, active }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? !!active : undefined}
      className={cn(
        "panel block w-full p-5 text-left",
        tone === "clay" && "border-clay/30 bg-clay/[0.06]",
        onClick && "cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "ring-2 ring-clay"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">{label}</p>
        {Icon ? <Icon className={cn("h-4 w-4", tone === "clay" ? "text-clay" : "text-muted-foreground")} strokeWidth={1.7} /> : null}
      </div>
      <p className={cn("num mt-3 font-display text-[30px] leading-none", tone === "clay" && "text-clay")}>{value}</p>
      {hint ? <p className="mt-2 text-[12px] text-muted-foreground">{hint}</p> : null}
    </Tag>
  );
}
