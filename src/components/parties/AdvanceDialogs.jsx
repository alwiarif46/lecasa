// Advances: money taken before an invoice exists, and using it on invoices later.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, inr, todayISO } from "@/lib/format";
import { invoiceBalance, paymentStatus } from "@/lib/invoice";
import { accountTotalLeft, advanceLeft, advanceTotalLeft, planAdvanceUse } from "@/lib/docs";

export const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];

/** Save money from a party that is not on a bill: an advance, or (source "account") a payment against the running balance. */
export function createAdvance(party, { amount, date, mode, reference, notes, source = "receipt" }) {
  return base44.entities.Advance.create({
    party_id: party.id, party_name: party.name, amount: Math.round(Number(amount) * 100) / 100, applied_amount: 0, date, mode, reference, notes, source, status: "active",
  });
}

export function AdvanceDialog({ open, onOpenChange, party, onSaved }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState("bank");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDate(todayISO());
    setMode("bank");
    setReference("");
    setNotes("");
  }, [open]);
  const submit = async (e) => {
    e.preventDefault();
    if (!(Number(amount) > 0)) return toast.error("Enter the amount received");
    setSaving(true);
    try {
      await createAdvance(party, { amount, date, mode, reference, notes });
      toast.success(`Advance of ${inr(amount)} recorded`);
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not record this advance");
    } finally {
      setSaving(false);
    }
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Record advance" description={`Money from ${party?.name} before the invoice. It shows in the ledger now and is used against invoices later.`} submitLabel="Record advance">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Amount (₹)"><Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Mode"><Picker value={mode} onChange={setMode} options={MODES} /></Field>
        <Field label="Reference" hint="UTR, cheque number or UPI ID"><Input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="For order of 12 windows, Block B" /></Field>
      </div>
    </FormDialog>
  );
}

/**
 * Use open advances on open invoices, oldest first on both sides, after showing the plan.
 * With account, it puts payments already on the account against the bills that are ticked.
 */
export function UseAdvanceDialog({ open, onOpenChange, party, advances, invoices, onSaved, account = false }) {
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState([]);
  useEffect(() => {
    if (open) setPicked([]);
  }, [open]);
  const bills = account ? invoices.filter((i) => i.status !== "cancelled" && invoiceBalance(i) >= 0.5) : [];
  const moves = planAdvanceUse(advances, invoices, account ? { account, ids: picked } : {});
  const total = moves.reduce((s, m) => s + m.amount, 0);
  const submit = async (e) => {
    e.preventDefault();
    if (!moves.length) return account && bills.length ? toast.error("Tick the bills to mark as paid") : onOpenChange(false);
    setSaving(true);
    let done = 0;
    try {
      for (const m of moves) {
        const [adv, inv] = await Promise.all([base44.entities.Advance.get(m.advance.id), base44.entities.Invoice.get(m.invoice.id)]);
        const amt = Math.min(m.amount, advanceLeft(adv), invoiceBalance(inv));
        if (amt < 0.5) continue;
        await base44.entities.Payment.create({
          invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name, amount: amt, date: todayISO(), mode: account ? "account" : "advance", advance_id: adv.id,
          reference: adv.reference || "", notes: `From ${account ? "payment" : "advance"} of ${formatDate(adv.date)}`,
        });
        await base44.entities.Advance.update(adv.id, { applied_amount: Math.round(((Number(adv.applied_amount) || 0) + amt) * 100) / 100 });
        const paid = (Number(inv.paid_amount) || 0) + amt;
        await base44.entities.Invoice.update(inv.id, { paid_amount: paid, status: paymentStatus(inv, paid) });
        done++;
      }
      toast.success(account ? `${inr(total)} put against the ticked bills` : `${inr(total)} of advance used on ${moves.length} invoice${moves.length > 1 ? "s" : ""}`);
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error(done ? "Only part of it was saved. Check the ledger." : account ? "Could not update the bills" : "Could not use the advance");
      if (done) onSaved?.();
    } finally {
      setSaving(false);
    }
  };
  if (account) {
    return (
      <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Put payments against bills" description={`${party?.name} has ${inr(accountTotalLeft(advances))} of payments on the account. Tick the bills they cover. The balance due does not change.`} submitLabel={moves.length ? `Put ${inr(total)} on bills` : "Put on bills"}>
        {bills.length ? (
          <div className="divide-y divide-border rounded-md border border-border">
            {bills.map((inv) => {
              const share = moves.filter((m) => m.invoice.id === inv.id).reduce((s, m) => s + m.amount, 0);
              return (
                <label key={inv.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px]">
                  <input type="checkbox" checked={picked.includes(inv.id)} onChange={() => setPicked((c) => (c.includes(inv.id) ? c.filter((x) => x !== inv.id) : [...c, inv.id]))} className="h-4 w-4 accent-current" />
                  <span className="min-w-0 flex-1"><span className="font-semibold">{inv.invoice_number}</span><span className="ml-2 text-muted-foreground">due {inr(invoiceBalance(inv))}</span></span>
                  <span className="num font-semibold">{share ? inr(share) : "—"}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <p className="text-[13px] text-muted-foreground">This party has no unpaid bills.</p>
        )}
      </FormDialog>
    );
  }
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Use advance on invoices" description={`${party?.name} has ${inr(advanceTotalLeft(advances))} of advance left.`} submitLabel={moves.length ? `Use ${inr(total)}` : "Close"}>
      {moves.length ? (
        <ul className="divide-y divide-border rounded-md border border-border text-[13px]">
          {moves.map((m, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span><span className="font-semibold">{m.invoice.invoice_number}</span><span className="ml-2 text-muted-foreground">from advance of {formatDate(m.advance.date)}</span></span>
              <span className="num font-semibold">{inr(m.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">There is no unpaid invoice to use it on yet. It will be ready for the next invoice.</p>
      )}
    </FormDialog>
  );
}
