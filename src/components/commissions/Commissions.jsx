// Commission owed to whoever brought an order: table, pay dialog, and the order form section.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { IndianRupee, HandCoins } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { TableCard, Field } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import FormDialog from "@/components/common/FormDialog";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inr, todayISO } from "@/lib/format";
import { COMMISSION_BASIS, COMMISSION_DUE_ON, COMMISSION_STATE, commissionFor, termsText } from "@/lib/commission";

export function useCommissionData() {
  const big = { limit: 5000 };
  const commissions = useCollection("Commission", { ...big, sort: "-created_date" });
  const payments = useCollection("CommissionPayment", { ...big, sort: "-date" });
  const invoices = useCollection("Invoice", big);
  const reload = () => [commissions, payments, invoices].forEach((c) => c.reload());
  const invOf = Object.fromEntries(invoices.items.map((i) => [i.id, i]));
  const rows = commissions.items.map((c) => ({ ...c, calc: commissionFor(c, invOf[c.invoice_id], payments.items) }));
  return { rows, payments: payments.items, invOf, reload };
}

export const commissionTotals = (rows) => rows.reduce((t, r) => ({ full: t.full + r.calc.full, earned: t.earned + r.calc.earned, paid: t.paid + r.calc.paid, due: t.due + Math.max(0, r.calc.due) }), { full: 0, earned: 0, paid: 0, due: 0 });

const who = (r) => r.referrer_name || "—";

export function CommissionTable({ rows, title = "Commissions", showReferrer = true, onChanged, emptyText = "No commissions yet." }) {
  const [pay, setPay] = useState(null);
  const t = commissionTotals(rows);
  return (
    <>
      <TableCard title={title} subtitle={rows.length ? `${inr(t.earned)} earned · ${inr(t.paid)} paid · ${inr(t.due)} due` : emptyText}>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  {showReferrer ? <th className="px-5 py-2.5 font-semibold">Brought by</th> : null}
                  <th className="px-5 py-2.5 font-semibold">Order and invoice</th>
                  <th className="px-5 py-2.5 font-semibold">Terms</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Commission</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Paid</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Due now</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const st = COMMISSION_STATE[r.calc.state];
                  return (
                    <tr key={r.id} className="align-top">
                      {showReferrer ? (
                        <td className="px-5 py-3">
                          {r.contractor_id ? <Link to="/contractors/$contractorId" params={{ contractorId: r.contractor_id }} className="font-semibold hover:underline">{who(r)}</Link> : <span className="font-semibold">{who(r)}</span>}
                          <p className="text-[12px] text-muted-foreground">{r.contractor_id ? "Contractor" : r.referrer_phone || "Agent"}</p>
                        </td>
                      ) : null}
                      <td className="px-5 py-3">
                        <p>{r.party_name}</p>
                        <p className="text-[12px] text-muted-foreground">{r.order_number} · <Link to="/invoices/$invoiceId" params={{ invoiceId: r.invoice_id }} className="hover:underline">{r.invoice_number}</Link></p>
                      </td>
                      <td className="px-5 py-3"><p>{termsText(r)}</p><p className="text-[12px] text-muted-foreground">{COMMISSION_DUE_ON.find((d) => d.value === r.commission_due_on)?.label}</p></td>
                      <td className="num px-5 py-3 text-right"><p className="font-semibold">{inr(r.calc.full)}</p>{r.calc.earned < r.calc.full - 0.5 && r.calc.state !== "cancelled" ? <p className="text-[12px] text-muted-foreground">{inr(r.calc.earned)} earned</p> : null}</td>
                      <td className="num px-5 py-3 text-right text-muted-foreground">{inr(r.calc.paid)}</td>
                      <td className="num px-5 py-3 text-right">
                        {r.calc.due < -0.5 ? <span className="font-semibold text-rose-600 dark:text-rose-400">recover {inr(-r.calc.due)}</span> : <span className={r.calc.due > 0.5 ? "font-semibold text-clay" : "text-muted-foreground"}>{inr(Math.max(0, r.calc.due))}</span>}
                        <StatusPill label={st.label} tone={st.tone} className="mt-1" />
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.calc.due > 0.5 ? <Button variant="outline" className="h-9 gap-1 px-2.5" onClick={() => setPay(r)}><IndianRupee className="h-4 w-4" /> Pay</Button> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </TableCard>
      <CommissionPayDialog open={!!pay} onOpenChange={(o) => !o && setPay(null)} commission={pay} onSaved={onChanged} />
    </>
  );
}

const MODES = ["cash", "bank", "upi", "cheque"].map((v) => ({ value: v, label: v.toUpperCase() === "UPI" ? "UPI" : v[0].toUpperCase() + v.slice(1) }));

export function CommissionPayDialog({ open, onOpenChange, commission, onSaved }) {
  const [form, setForm] = useState({ amount: "", date: todayISO(), mode: "cash", reference: "", notes: "" });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open && commission) setForm({ amount: String(Math.max(0, Math.round(commission.calc.due))), date: todayISO(), mode: "cash", reference: "", notes: "" });
  }, [open, commission]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!(amt > 0)) return toast.error("Enter the amount");
    if (amt > commission.calc.full - commission.calc.paid + 0.5) return toast.error(`Only ${inr(commission.calc.full - commission.calc.paid)} is left on this commission`);
    setSaving(true);
    try {
      await base44.entities.CommissionPayment.create({
        commission_id: commission.id, contractor_id: commission.contractor_id || "", referrer_name: commission.referrer_name, invoice_number: commission.invoice_number, order_number: commission.order_number,
        amount: amt, date: form.date, mode: form.mode, reference: form.reference, notes: form.notes,
      });
      toast.success(`Commission ${inr(amt)} paid to ${commission.referrer_name}`);
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save");
    } finally {
      setSaving(false);
    }
  };
  if (!commission) return null;
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={`Pay commission to ${commission.referrer_name}`} description={`${commission.invoice_number} · ${termsText(commission)} · ${inr(commission.calc.due)} due now${commission.calc.earned < commission.calc.full ? ` (${inr(commission.calc.full)} once the client pays in full)` : ""}`}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Amount (₹)"><Input id="cp-amt" type="number" min="0" value={form.amount} onChange={set("amount")} /></Field>
        <Field label="Date"><Input id="cp-date" type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Paid by"><Picker id="cp-mode" value={form.mode} onChange={(v) => setForm((f) => ({ ...f, mode: v }))} options={MODES} /></Field>
        <Field label="Reference"><Input id="cp-ref" value={form.reference} onChange={set("reference")} placeholder="UTR or cheque no." /></Field>
        <Field label="Note" className="col-span-2"><Input id="cp-note" value={form.notes} onChange={set("notes")} /></Field>
      </div>
    </FormDialog>
  );
}

/** The commission part of the order form. form/setForm belong to the order dialog. */
export function CommissionFields({ form, setForm, contractors }) {
  const on = !!form.commission_basis;
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const toggle = (e) =>
    setForm((f) => (e.target.checked ? { ...f, commission_basis: "pct_taxable", commission_due_on: "payment", commission_rate: f.commission_rate || "" } : { ...f, commission_basis: "", commission_rate: "", commission_to_contractor_id: "", commission_to_name: "", commission_to_phone: "" }));
  const who = form.commission_to_contractor_id ? "contractor" : form.commission_to_name ? "other" : form._commission_who || "contractor";
  return (
    <div className="col-span-2 rounded-lg border border-border p-4">
      <label className="flex min-h-[40px] items-center gap-3 text-[13px] font-semibold">
        <input id="ord-comm" type="checkbox" checked={on} onChange={toggle} className="h-4 w-4" />
        <HandCoins className="h-4 w-4 text-clay" /> Commission is payable on this order
      </label>
      {on ? (
        <div className="mt-3 grid grid-cols-2 gap-4">
          <Field label="Brought by">
            <Picker id="ord-comm-who" value={who} onChange={(v) => setForm((f) => ({ ...f, _commission_who: v, commission_to_contractor_id: "", commission_to_name: "" }))} options={[{ value: "contractor", label: "One of my contractors" }, { value: "other", label: "Someone else (agent, architect)" }]} />
          </Field>
          {who === "contractor" ? (
            <Field label="Contractor"><Picker id="ord-comm-con" value={form.commission_to_contractor_id} onChange={(v) => setForm((f) => ({ ...f, commission_to_contractor_id: v, commission_to_name: contractors.find((c) => c.id === v)?.name || "", commission_to_phone: contractors.find((c) => c.id === v)?.phone || "" }))} placeholder="Choose" options={contractors.filter((c) => c.status !== "inactive").map((c) => ({ value: c.id, label: c.name }))} /></Field>
          ) : (
            <Field label="Name"><Input id="ord-comm-name" value={form.commission_to_name} onChange={(e) => setForm((f) => ({ ...f, commission_to_name: e.target.value }))} /></Field>
          )}
          {who === "other" ? <Field label="Phone"><Input id="ord-comm-phone" value={form.commission_to_phone} onChange={(e) => setForm((f) => ({ ...f, commission_to_phone: e.target.value }))} /></Field> : null}
          <Field label="Commission as"><Picker id="ord-comm-basis" value={form.commission_basis} onChange={setVal("commission_basis")} options={COMMISSION_BASIS} /></Field>
          <Field label={form.commission_basis === "fixed" ? "Amount (₹)" : "Rate (%)"}><Input id="ord-comm-rate" type="number" min="0" step="any" value={form.commission_rate} onChange={(e) => setForm((f) => ({ ...f, commission_rate: e.target.value }))} /></Field>
          <Field label="Payable"><Picker id="ord-comm-due" value={form.commission_due_on || "payment"} onChange={setVal("commission_due_on")} options={COMMISSION_DUE_ON} /></Field>
          {form.estimated_value && form.commission_basis !== "fixed" && Number(form.commission_rate) ? (
            <p className="col-span-2 text-[12px] text-muted-foreground">On the expected value this is about {inr((Number(form.estimated_value) * Number(form.commission_rate)) / 100)}. The real figure comes from the invoice.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}


