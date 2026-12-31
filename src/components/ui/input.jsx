import * as React from "react";
import { cn } from "@/lib/utils";

// Number inputs accept decimals (12.5 sqft, ₹45.50) everywhere.
export const Input = React.forwardRef(({ className, type, step, ...props }, ref) => (
  <input
    type={type}
    step={type === "number" ? step ?? "any" : step}
    className={cn(
      "flex h-10 w-full rounded-md border border-input bg-card px-3 py-2 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
      className
    )}
    ref={ref}
    {...props}
  />
));
Input.displayName = "Input";
