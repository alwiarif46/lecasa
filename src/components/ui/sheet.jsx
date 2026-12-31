import * as React from "react";
import * as D from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";

export const Sheet = D.Root;
export const SheetTrigger = D.Trigger;
export const SheetTitle = D.Title;

export const SheetContent = React.forwardRef(({ className, side = "left", children, ...props }, ref) => (
  <D.Portal>
    <D.Overlay className="fixed inset-0 z-50 bg-black/50" />
    <D.Content
      ref={ref}
      aria-describedby={undefined}
      className={cn(
        "fixed inset-y-0 z-50 shadow-xl",
        side === "left" ? "left-0" : "right-0",
        "pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]",
        className
      )}
      {...props}
    >
      {children}
    </D.Content>
  </D.Portal>
));
SheetContent.displayName = "SheetContent";
