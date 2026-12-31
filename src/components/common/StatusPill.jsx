import { cn } from "@/lib/utils";

const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-800",
  amber: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800",
  blue: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:ring-sky-800",
  red: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-800",
  gray: "bg-muted text-muted-foreground ring-border",
  clay: "bg-clay/10 text-clay ring-clay/25",
};

const BY_LABEL = {
  paid: "green", present: "green", active: "green", in: "green",
  partial: "amber", half_day: "amber", adjustment: "amber",
  unpaid: "blue", leave: "blue",
  draft: "gray", inactive: "gray", cancelled: "gray",
  out: "red", absent: "red", overdue: "red", expired: "red",
};

export function toneFor(label, fallback = "gray") {
  return BY_LABEL[String(label || "").toLowerCase()] || fallback;
}

export default function StatusPill({ label, tone, className }) {
  if (!label) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset",
        TONES[tone || toneFor(label)],
        className
      )}
    >
      {String(label).replace(/_/g, " ")}
    </span>
  );
}
