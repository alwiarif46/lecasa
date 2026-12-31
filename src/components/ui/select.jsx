import * as React from "react";
import * as S from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const Select = S.Root;
export const SelectValue = S.Value;

export const SelectTrigger = React.forwardRef(({ className, children, ...props }, ref) => (
  <S.Trigger
    ref={ref}
    className={cn(
      "flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-sm focus:outline-none focus:ring-2 focus:ring-ring data-[placeholder]:text-muted-foreground [&>span]:truncate",
      className
    )}
    {...props}
  >
    {children}
    <S.Icon asChild>
      <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
    </S.Icon>
  </S.Trigger>
));
SelectTrigger.displayName = "SelectTrigger";

export const SelectContent = React.forwardRef(({ className, children, ...props }, ref) => (
  <S.Portal>
    <S.Content
      ref={ref}
      position="popper"
      sideOffset={4}
      className={cn(
        "relative z-[60] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-border bg-popover text-foreground shadow-lg",
        className
      )}
      {...props}
    >
      <S.Viewport className="p-1">{children}</S.Viewport>
    </S.Content>
  </S.Portal>
));
SelectContent.displayName = "SelectContent";

export const SelectItem = React.forwardRef(({ className, children, ...props }, ref) => (
  <S.Item
    ref={ref}
    className={cn(
      "relative flex w-full cursor-default select-none items-center rounded-sm py-2 pl-8 pr-2 text-sm outline-none data-[highlighted]:bg-muted",
      className
    )}
    {...props}
  >
    <span className="absolute left-2 flex h-4 w-4 items-center justify-center">
      <S.ItemIndicator>
        <Check className="h-4 w-4" />
      </S.ItemIndicator>
    </span>
    <S.ItemText>{children}</S.ItemText>
  </S.Item>
));
SelectItem.displayName = "SelectItem";
