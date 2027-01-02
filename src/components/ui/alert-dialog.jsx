import * as React from "react";
import * as A from "@radix-ui/react-alert-dialog";
import { cn } from "@/lib/utils";

export const AlertDialog = A.Root;

export const AlertDialogContent = React.forwardRef(({ className, ...props }, ref) => (
  <A.Portal>
    <A.Overlay className="fixed inset-0 z-50 bg-black/50" />
    <A.Content
      ref={ref}
      className={cn(
        "fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border border-border bg-dialog p-6 shadow-2xl",
        className
      )}
      {...props}
    />
  </A.Portal>
));
AlertDialogContent.displayName = "AlertDialogContent";

export const AlertDialogHeader = ({ className, ...props }) => <div className={cn("-mx-6 -mt-6 space-y-2 rounded-t-xl border-b border-border bg-card px-6 py-5", className)} {...props} />;
export const AlertDialogFooter = ({ className, ...props }) => (
  <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />
);
export const AlertDialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <A.Title ref={ref} className={cn("text-lg font-semibold", className)} {...props} />
));
AlertDialogTitle.displayName = "AlertDialogTitle";
export const AlertDialogDescription = React.forwardRef(({ className, ...props }, ref) => (
  <A.Description ref={ref} className={cn("text-sm text-muted-foreground", className)} {...props} />
));
AlertDialogDescription.displayName = "AlertDialogDescription";

const base =
  "inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-semibold disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const AlertDialogAction = React.forwardRef(({ className, ...props }, ref) => (
  <A.Action ref={ref} className={cn(base, "bg-primary text-primary-foreground", className)} {...props} />
));
AlertDialogAction.displayName = "AlertDialogAction";
export const AlertDialogCancel = React.forwardRef(({ className, ...props }, ref) => (
  <A.Cancel ref={ref} className={cn(base, "border border-input bg-card hover:bg-muted", className)} {...props} />
));
AlertDialogCancel.displayName = "AlertDialogCancel";
