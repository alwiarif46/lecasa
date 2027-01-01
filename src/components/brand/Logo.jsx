// LeCasa brand: the square mark (frame with an open window and door) and the LECASA lettering.
import tileUrl from "@/assets/logo-tile.svg";
import markUrl from "@/assets/logo-mark.svg";
import wordUrl from "@/assets/logo-word.svg";
import { cn } from "@/lib/utils";

/** The square mark on its cream tile: sidebar, header, login. */
export function LogoTile({ className }) {
  return <img src={tileUrl} alt="" aria-hidden="true" className={cn("block shrink-0 rounded-[22%] shadow-sm", className)} />;
}

/** Mark and lettering in brown, for white paper: invoices and printed documents. */
export function LogoPaper({ className }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <img src={markUrl} alt="" aria-hidden="true" className="h-14 w-14" />
      <span>
        <img src={wordUrl} alt="LECASA" className="h-[22px] w-auto" />
        <span className="mt-1.5 block text-[11.5px] text-muted-foreground">UPVC doors and windows</span>
      </span>
    </span>
  );
}

/** LECASA set in type, for dark backgrounds. */
export function LogoWord({ className }) {
  return <span className={cn("font-sans font-extrabold uppercase tracking-[0.14em]", className)}>LeCasa</span>;
}
