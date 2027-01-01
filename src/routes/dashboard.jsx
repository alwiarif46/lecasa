import { Link } from "@tanstack/react-router";
import { ArrowUpRight, IndianRupee, FileText, Boxes, CalendarCheck, Plus, AlertTriangle, ChevronRight } from "lucide-react";
import { page } from "@/routes/root";
import { PageHeader, StatCard } from "@/components/common/small";
import RevenueChart from "@/components/dashboard/RevenueChart";
import StatusPill from "@/components/common/StatusPill";
import useCollection from "@/hooks/useCollection";
import { OPEN_ORDER, sendState } from "@/lib/orders";
import { invoiceBalance } from "@/lib/invoice";
import { activeDiscounts } from "@/lib/discounts";
import { useCommissionData, commissionTotals } from "@/components/commissions/Commissions";
import { Button } from "@/components/ui/button";
import { formatDate, inr, num, todayISO } from "@/lib/format";

export const Route = page("/", DashboardPage);

function lastMonths(count) {
  const now = new Date();
  return Array.from({ length: count }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - k), 1);
    return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, month: d.toLocaleString("en-US", { month: "short" }) };
  });
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function DashboardPage() {
  const { items: allInvoices } = useCollection("Invoice", { limit: 1000 });
  const invoices = allInvoices.filter((i) => i.status !== "cancelled");
  const { items: products } = useCollection("Product", { limit: 1000 });
  const { items: staff } = useCollection("Staff", { limit: 500 });
  const { items: today } = useCollection("Attendance", { query: { date: todayISO() }, limit: 500 });
  const { items: orders } = useCollection("Order", { limit: 2000 });
  const unsent = allInvoices.filter((i) => sendState(i).key === "unsent");
  const toInvoice = orders.filter((o) => o.status === "delivered");
  const openOrders = orders.filter(OPEN_ORDER);
  const commDue = commissionTotals(useCommissionData().rows).due;
  const { items: discountRows } = useCollection("Discount", { limit: 5000 });
  const invOfAll = Object.fromEntries(allInvoices.map((i) => [i.id, i]));
  const discMonth = activeDiscounts(discountRows, invOfAll).filter((d) => String(d.date).startsWith(todayISO().slice(0, 7))).reduce((t, d) => t + (Number(d.amount) || 0), 0);

  const thisMonth = todayISO().slice(0, 7);
  const months = lastMonths(6);
  const monthInvoices = invoices.filter((i) => (i.invoice_date || "").startsWith(thisMonth));
  const billed = monthInvoices.reduce((sum, i) => sum + (Number(i.total) || 0), 0);
  const outstanding = invoices.reduce((sum, i) => sum + invoiceBalance(i), 0);
  const unpaidCount = invoices.filter((i) => invoiceBalance(i) > 0.5).length;
  const stockValue = products.reduce((sum, p) => sum + (Number(p.stock_qty) || 0) * (Number(p.purchase_price) || 0), 0);
  const lowStockAll = products.filter((p) => Number(p.min_stock) > 0 && Number(p.stock_qty) <= Number(p.min_stock));
  const activeStaff = staff.filter((s) => s.status !== "inactive");
  const present = today.filter((a) => a.status === "present").length;
  const revenue = months.map((m) => ({
    month: m.month,
    total: invoices.filter((i) => (i.invoice_date || "").startsWith(m.key)).reduce((sum, i) => sum + (Number(i.total) || 0), 0),
  }));
  const periodTotal = revenue.reduce((s, r) => s + r.total, 0);
  const recent = [...allInvoices].sort((a, b) => String(b.invoice_date || "").localeCompare(String(a.invoice_date || ""))).slice(0, 5);

  return (
    <>
      <PageHeader
        eyebrow="Operations"
        title={greeting()}
        description="A single view of billing, stock and the shop floor."
        actions={
          <Button asChild className="gap-1.5">
            <Link to="/invoices/new"><Plus className="h-4 w-4" /> New invoice</Link>
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Billed this month" value={inr(billed)} hint={`${monthInvoices.length} invoices raised`} icon={IndianRupee} tone="clay" />
        <StatCard label="Outstanding" value={inr(outstanding)} hint={`${unpaidCount} invoice${unpaidCount === 1 ? "" : "s"} awaiting payment`} icon={FileText} />
        <StatCard label="Stock value" value={inr(stockValue)} hint={`${lowStockAll.length} item${lowStockAll.length === 1 ? "" : "s"} at or below reorder level`} icon={Boxes} />
        <StatCard
          label="Present today"
          value={`${present} / ${activeStaff.length}`}
          hint={today.length ? `${today.filter((a) => a.status === "leave").length} on leave · ${today.filter((a) => a.status === "absent").length} absent` : "Attendance not marked yet"}
          icon={CalendarCheck}
        />
      </div>

      {unsent.length || toInvoice.length || openOrders.length || commDue > 0.5 || discMonth > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2 text-[13px]">
          {unsent.length ? <Link to="/invoices" search={{ sent: "no" }} className="rounded-full bg-clay/10 px-3 py-2 font-semibold text-clay ring-1 ring-inset ring-clay/25 hover:bg-clay/15">{unsent.length} invoice{unsent.length === 1 ? "" : "s"} not sent to the client</Link> : null}
          {toInvoice.length ? <Link to="/orders" className="rounded-full bg-amber-50 px-3 py-2 font-semibold text-amber-800 ring-1 ring-inset ring-amber-200 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-800">{toInvoice.length} delivered order{toInvoice.length === 1 ? "" : "s"} not invoiced</Link> : null}
          {commDue > 0.5 ? <Link to="/orders" className="rounded-full bg-card px-3 py-2 ring-1 ring-inset ring-border hover:bg-muted">{inr(commDue)} commission due</Link> : null}
          {discMonth > 0 ? <Link to="/discounts" className="rounded-full bg-card px-3 py-2 ring-1 ring-inset ring-border hover:bg-muted">{inr(discMonth)} discount given this month{billed ? ` (${Math.round((discMonth / billed) * 1000) / 10}% of billing)` : ""}</Link> : null}
          {openOrders.length ? <Link to="/orders" className="rounded-full bg-card px-3 py-2 ring-1 ring-inset ring-border hover:bg-muted">{openOrders.length} open order{openOrders.length === 1 ? "" : "s"}</Link> : null}
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="panel p-5 lg:col-span-2">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <h2 className="font-heading text-sm font-semibold tracking-tight">Revenue</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">Invoiced value, last six months</p>
            </div>
            <span className="num font-display text-2xl">{inr(periodTotal)}</span>
          </div>
          <RevenueChart data={revenue} />
        </div>
        <div className="panel flex flex-col p-5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-clay" strokeWidth={1.7} />
            <h2 className="font-heading text-sm font-semibold tracking-tight">Reorder soon</h2>
            <span className="ml-auto text-xs text-muted-foreground">{lowStockAll.length} items</span>
          </div>
          {lowStockAll.length === 0 ? (
            <p className="flex-1 py-8 text-center text-xs text-muted-foreground">Everything is above its reorder level.</p>
          ) : (
            <ul className="mt-3 flex-1 divide-y divide-border">
              {lowStockAll.slice(0, 5).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{item.name}</p>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">{num(item.stock_qty)} {item.unit || ""} left · min {num(item.min_stock)}</p>
                  </div>
                  <span className="num shrink-0 rounded-full bg-clay/10 px-2 py-0.5 text-[12px] font-semibold text-clay">
                    {Math.round(((Number(item.stock_qty) || 0) / (Number(item.min_stock) || 1)) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/stock" className="mt-2 inline-flex items-center gap-1 py-2 text-xs font-semibold hover:opacity-70">
            Open stock <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <div className="panel mt-6 overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div>
            <h2 className="font-heading text-sm font-semibold tracking-tight">Recent invoices</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Latest billing activity</p>
          </div>
          <Link to="/invoices" className="inline-flex items-center gap-1 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
            View all <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          {recent.length === 0 ? (
            <p className="px-5 py-10 text-center text-xs text-muted-foreground">No invoices yet. Raise your first one to see it here.</p>
          ) : (
            <table className="w-full min-w-[520px] text-left">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <th className="px-5 py-2.5 font-semibold">Invoice</th>
                  <th className="px-5 py-2.5 font-semibold">Party</th>
                  <th className="px-5 py-2.5 font-semibold">Date</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {recent.map((inv) => (
                  <tr key={inv.id} className="hover:bg-muted/40">
                    <td className="num px-5 py-3 text-[13px] font-medium">
                      <Link to="/invoices/$invoiceId" params={{ invoiceId: inv.id }} className="hover:underline">{inv.invoice_number || "—"}</Link>
                    </td>
                    <td className="px-5 py-3 text-[13px] text-muted-foreground">{inv.party_name}</td>
                    <td className="num px-5 py-3 text-[13px] text-muted-foreground">{formatDate(inv.invoice_date)}</td>
                    <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(inv.total)}</td>
                    <td className="px-5 py-3 text-right"><StatusPill label={inv.status || "unpaid"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
