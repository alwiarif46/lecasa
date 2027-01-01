import { useState } from "react";
import { Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard, Users, Truck, FileText, Boxes, HardHat, CalendarCheck, Wallet, Receipt, Route as RouteIcon, Menu, RotateCcw, MapPin, UsersRound, Hammer, LocateFixed, LogIn, LogOut, ClipboardPen, History, KeyRound, Banknote, ClipboardList, BadgePercent, FileSignature, FileMinus, PackageCheck,
} from "lucide-react";
import { toast } from "sonner";
import { base44, IS_REMOTE } from "@/api/base44Client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import LoginScreen from "@/components/auth/LoginScreen";
import useAuth from "@/hooks/useAuth";
import { canAccess, homeFor, roleLabel } from "@/lib/auth";

const GROUPS = [
  {
    title: "Sales",
    items: [
      { label: "Overview", to: "/", icon: LayoutDashboard, exact: true },
      { label: "Parties", to: "/parties", icon: Users },
      { label: "Orders", to: "/orders", icon: ClipboardList },
      { label: "Suppliers", to: "/suppliers", icon: Truck },
      { label: "Proformas", to: "/proformas", icon: FileSignature },
      { label: "Invoices", to: "/invoices", icon: FileText },
      { label: "Credit notes", to: "/credit-notes", icon: FileMinus },
      { label: "Challans", to: "/challans", icon: PackageCheck },
      { label: "Discounts", to: "/discounts", icon: BadgePercent },
      { label: "Stock", to: "/stock", icon: Boxes },
      { label: "E-Way Bills", to: "/eway-bills", icon: RouteIcon },
    ],
  },
  {
    title: "Sites",
    items: [
      { label: "My day", to: "/checkin", icon: LogIn },
      { label: "Report on site", to: "/report", icon: ClipboardPen },
      { label: "My history", to: "/my", icon: History },
      { label: "Site status", to: "/sites", icon: MapPin },
      { label: "Field tracking", to: "/tracking", icon: LocateFixed },
      { label: "Team board", to: "/team", icon: UsersRound },
      { label: "Contractors", to: "/contractors", icon: Hammer },
    ],
  },
  { title: "Costs", items: [{ label: "Expenses", to: "/expenses", icon: Receipt }, { label: "Payments", to: "/payments", icon: Banknote }] },
  {
    title: "People",
    items: [
      { label: "Staff", to: "/staff", icon: HardHat },
      { label: "Attendance", to: "/attendance", icon: CalendarCheck },
      { label: "Payroll", to: "/payroll", icon: Wallet },
      { label: "Users and logins", to: "/users", icon: KeyRound },
    ],
  },
];

function Wordmark() {
  const { user } = useAuth();
  return (
    <Link to={homeFor(user?.role)} className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-clay/20 text-paper ring-1 ring-inset ring-paper/15">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.4">
          <rect x="3" y="3" width="18" height="18" rx="1.5" />
          <path d="M12 3v18M3 12h18" />
        </svg>
      </span>
      <span className="leading-none">
        <span className="block font-display text-[21px] tracking-tight text-paper">LeCasa</span>
        <span className="mt-1 block text-[11px] text-paper/50">UPVC doors and windows</span>
      </span>
    </Link>
  );
}

function NavList({ pathname, onNavigate }) {
  const { user } = useAuth();
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canAccess(user?.role, i.to) && !(user?.role === "owner" && ["/report", "/my"].includes(i.to))) })).filter((g) => g.items.length);
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 px-3 text-[11px] font-semibold text-paper/40">{group.title}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={onNavigate}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] transition-colors",
                      active ? "bg-paper/10 font-semibold text-paper" : "text-paper/65 hover:bg-paper/5 hover:text-paper"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active ? "text-clay" : "text-paper/40 group-hover:text-paper/70")} strokeWidth={1.6} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Footer() {
  const [confirm, setConfirm] = useState(false);
  const { user, logout } = useAuth();
  return (
    <div className="border-t border-paper/10 p-4 text-[12px] text-paper/50">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-semibold text-paper">{user?.name}</p>
          <p>{roleLabel(user?.role)}</p>
        </div>
        <button type="button" onClick={logout} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-2 text-paper/70 hover:bg-paper/10 hover:text-paper"><LogOut className="h-3.5 w-3.5" /> Log out</button>
      </div>
      <p>{IS_REMOTE ? "Shared data: everyone sees the same records." : "Local mode: data is saved in this browser only."}</p>
      {IS_REMOTE || user?.role !== "owner" ? null : confirm ? (
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            className="rounded-md bg-clay px-3 py-2 font-semibold text-paper"
            onClick={() => {
              base44.resetData();
              toast.success("Sample data restored");
              setTimeout(() => window.location.reload(), 400);
            }}
          >
            Erase and restore
          </button>
          <button type="button" className="rounded-md px-3 py-2 text-paper/70 hover:bg-paper/10" onClick={() => setConfirm(false)}>
            Keep
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} className="mt-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-paper/70 hover:bg-paper/10 hover:text-paper">
          <RotateCcw className="h-3.5 w-3.5" /> Reset sample data
        </button>
      )}
    </div>
  );
}

export default function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const { user, ready } = useAuth();

  if (!ready) return <div className="min-h-screen bg-ink" />;
  if (!user) return <LoginScreen />;
  if (!canAccess(user.role, pathname)) return <Navigate to={homeFor(user.role)} replace />;

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col bg-ink print:hidden lg:flex">
        <div className="px-5 pb-3 pt-6">
          <Wordmark />
        </div>
        <NavList pathname={pathname} />
        <Footer />
      </aside>
      <div className="print:pl-0 lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-4 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md print:hidden lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="-ml-1" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-[272px] flex-col border-0 bg-ink p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="px-5 pb-3 pt-6">
                <Wordmark />
              </div>
              <NavList pathname={pathname} onNavigate={() => setOpen(false)} />
              <Footer />
            </SheetContent>
          </Sheet>
          <span className="font-display text-xl tracking-tight">LeCasa</span>
        </header>
        <main className="mx-auto w-full max-w-[1440px] py-7 pl-[max(16px,env(safe-area-inset-left,0px))] pr-[max(16px,env(safe-area-inset-right,0px))] sm:px-6 lg:px-10 lg:py-10 print:max-w-none print:p-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
