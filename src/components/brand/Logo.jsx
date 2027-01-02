// The Lé-Casa logo: house roof, green window and name. Black and green on white.
import logoUrl from "@/assets/logo.png";
import { cn } from "@/lib/utils";

/** Set the height; the width follows. Use on white backgrounds only. */
export function Logo({ className }) {
  return <img src={logoUrl} alt="Lé-Casa" width="914" height="788" className={cn("block w-auto shrink-0", className)} />;
}

/** Logo with the line of business, for invoices and printed documents. */
export function LogoPaper({ className }) {
  return (
    <span className={cn("block", className)}>
      <Logo className="h-24" />
      <span className="mt-1.5 block text-[11.5px] text-muted-foreground">UPVC doors and windows</span>
    </span>
  );
}
