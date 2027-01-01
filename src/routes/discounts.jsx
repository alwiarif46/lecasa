// Every discount given: on the invoice or at settlement, why, by whom, to which client.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BadgePercent, Undo2, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { currentMonth, formatDate, formatMonth, inr } from "@/lib/format";
import { shiftMonth } from "@/lib/payroll";
import { paymentStatus } from "@/lib/invoice";
import { KIND_LABEL, activeDiscounts, groupSum, reasonLabel } from "@/lib/discounts";

export const DiscountsRoute = page("/discounts", DiscountsPage);

function Breakdown({ title, rows, total }) {
  return (
    <div className="panel p-5">
      <h2 className="font-heading text-sm font-semibold">{title}</h2>
      {!rows.length ? (
        <p className="mt-3 text-[13px] text-muted-foreground">Nothing this month.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.slice(0, 8).map(([k, v]) => (
            <li key={k}>
              <div className="flex justify-between gap-3 text-[13px]"><span className="truncate">{k}</span><span className="num font-semibold">{inr(v)}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-clay" style={{ width: `${total ? Math.max(3, (v / total) * 100) : 0}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DiscountsPage() {
  const discounts = useCollection("Discount", { sort: "-date", limit: 5000 });
  const invoices = useCollection("Invoice", { limit: 5000 });
  const [month, setMonth] = useState(currentMonth());
  const invOf = useMemo(() => Object.fromEntries(invoices.items.map((i) => [i.id, i])), [invoices.items]);
  const all = activeDiscounts(discounts.items, invOf);
  const rows = all.filter((d) => String(d.date).startsWith(month));
  const total = rows.reduce((s, d) => s + Number(d.amount || 0), 0);
  const billed = invoices.items.filter((i) => i.status !== "cancelled" && String(i.invoice_date).startsWith(month)).reduce((s, i) => s + Number(i.subtotal || i.total || 0), 0);
  const onInvoice = rows.filter((d) => d.kind === "invoice").reduce((s, d) => s + Number(d.amount || 0), 0);
  const atSettle = rows.filter((d) => d.kind === "settlement").reduce((s, d) => s + Number(d.amount || 0), 0);
  const yearTotal = all.filter((d) => String(d.date).startsWith(month.slice(0, 4))).reduce((s, d) => s + Number(d.amount || 0), 0);

  const undo = async (d) => {
    const inv = invOf[d.invoice_id];
    if (!inv) return;
    try {
      const settled = Math.max(0, Number(inv.settled_discount || 0) - Number(d.amount || 0));
      await base44.entities.Invoice.update(inv.id, { settled_discount: settled, status: paymentStatus(inv, Number(inv.paid_amount) || 0, settled) });
      await base44.entities.Discount.update(d.id, { status: "cancelled" });
      toast.success(`Discount undone. ${inv.invoice_number} is open again.`);
      discounts.reload();
      invoices.reload();
    } catch {
      toast.error("Could not undo");
    }
  };

  return (
    <>
      <PageHeader eyebrow="Sales" title="Discounts" description="Every discount: on the invoice or when a client paid less to close the account. Why, who agreed, and to whom." />
      <div className="mb-4 flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <p className="min-w-[140px] text-center font-semibold">{formatMonth(month)}</p>
        <Button variant="outline" size="icon" aria-label="Next month" disabled={month >= currentMonth()} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Discount this month" value={inr(total)} hint={billed ? `${Math.round((total / billed) * 1000) / 10}% of billing before discount` : "No billing this month"} icon={BadgePercent} tone={total ? "clay" : undefined} />
        <StatCard label="On invoices" value={inr(onInvoice)} hint={`${rows.filter((d) => d.kind === "invoice").length} invoices`} />
        <StatCard label="At settlement" value={inr(atSettle)} hint="Client paid less than the bill" />
        <StatCard label={`So far in ${month.slice(0, 4)}`} value={inr(yearTotal)} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Breakdown title="Why" rows={groupSum(rows, (d) => reasonLabel(d.reason))} total={total} />
        <Breakdown title="Agreed by" rows={groupSum(rows, (d) => d.given_by || "Owner")} total={total} />
        <Breakdown title="To which client" rows={groupSum(rows, (d) => d.party_name)} total={total} />
      </div>

      <div className="mt-6">
        <TableCard title="All discounts this month" subtitle={`${rows.length} · ${inr(total)}`}>
          {!rows.length ? (
            <EmptyState icon={BadgePercent} title="No discounts this month" description="Discounts on invoices, and amounts written off when a client pays less, are listed here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead>
                  <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <th className="px-5 py-2.5 font-semibold">Date</th>
                    <th className="px-5 py-2.5 font-semibold">Client and invoice</th>
                    <th className="px-5 py-2.5 font-semibold">Type</th>
                    <th className="px-5 py-2.5 font-semibold">Why</th>
                    <th className="px-5 py-2.5 font-semibold">Agreed by</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((d) => (
                    <tr key={d.id}>
                      <td className="num px-5 py-3">{formatDate(d.date)}</td>
                      <td className="px-5 py-3"><p className="font-semibold">{d.party_name}</p><Link to="/invoices/$invoiceId" params={{ invoiceId: d.invoice_id }} className="num text-[12px] text-muted-foreground hover:underline">{d.invoice_number}</Link></td>
                      <td className="px-5 py-3"><StatusPill label={KIND_LABEL[d.kind] || d.kind} tone={d.kind === "settlement" ? "amber" : "blue"} /></td>
                      <td className="px-5 py-3">{reasonLabel(d.reason)}{d.note ? <p className="text-[12px] text-muted-foreground">{d.note}</p> : null}</td>
                      <td className="px-5 py-3">{d.given_by || "Owner"}</td>
                      <td className="num px-5 py-3 text-right"><p className="font-semibold">{inr(d.amount, 2)}</p>{d.percent ? <p className="text-[12px] text-muted-foreground">{d.percent}%</p> : null}</td>
                      <td className="px-3 py-2 text-right">
                        {d.kind === "settlement" ? <Button variant="ghost" size="sm" className="gap-1" onClick={() => undo(d)}><Undo2 className="h-3.5 w-3.5" /> Undo</Button> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TableCard>
      </div>
      <p className="mt-4 text-[12px] text-muted-foreground">Discounts on cancelled invoices are left out. A discount written into an invoice changes only by cancelling and re-making the invoice.</p>
    </>
  );
}
