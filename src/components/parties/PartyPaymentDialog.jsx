// One receipt from a party, split across its open invoices (oldest first, or the ones ticked).
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, inr, todayISO } from "@/lib/format";
import { invoiceBalance, paymentStatus } from "@/lib/invoice";
import { allocatePayment } from "@/lib/ledger";
import { cn } from "@/lib/utils";
import { createAdvance } from "@/components/parties/AdvanceDialogs";

const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];

export default function PartyPaymentDialog({ open, onOpenChange, party, invoices, onSaved }) {
  const openInvoices = useMemo(
    () => invoices.filter((i) => i.status !== "cancelled" && invoiceBalance(i) >= 0.5).sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date))),
    [invoices]
  );
  const totalDue = openInvoices.reduce((s, i) => s + invoiceBalance(i), 0);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState("bank");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [picked, setPicked] = useState(null); // null = oldest first
  const [keepExtra, setKeepExtra] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDate(todayISO());
    setMode("bank");
    setReference("");
    setNotes("");
    setPicked(null);
    setKeepExtra(true);
  }, [open]);

  const value = Number(amount) || 0;
  const { parts, unplaced } = allocatePayment(openInvoices, value, picked);
  const toggle = (id) =>
    setPicked((cur) => {
      const base = cur || [];
      const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      return next.length ? next : null;
    });

  const submit = async (e) => {
    e.preventDefault();
    if (value <= 0) return toast.error("Enter the amount received");
    const extra = unplaced >= 0.5 && keepExtra && !picked ? unplaced : 0;
    if (unplaced >= 0.5 && !extra)
      return toast.error(picked ? `${inr(unplaced)} is more than the ticked invoices owe. Tick more invoices or lower the amount.` : `${inr(unplaced)} is more than this party owes in total (${inr(totalDue)}).`);
    setSaving(true);
    let done = 0;
    try {
      for (const { invoice, amount: part } of parts) {
        const fresh = await base44.entities.Invoice.get(invoice.id);
        if (part > invoiceBalance(fresh) + 0.5) throw new Error(`${fresh.invoice_number} changed while you were entering this. Nothing more was saved.`);
        await base44.entities.Payment.create({
          invoice_id: fresh.id, invoice_number: fresh.invoice_number, party_name: fresh.party_name, amount: part, date, mode, reference,
          notes: [notes, parts.length > 1 ? `Part of ${inr(value)} received from ${party.name}` : ""].filter(Boolean).join(" · "),
        });
        const paid = (Number(fresh.paid_amount) || 0) + part;
        await base44.entities.Invoice.update(fresh.id, { paid_amount: paid, status: paymentStatus(fresh, paid) });
        done++;
      }
      if (extra) await createAdvance(party, { amount: extra, date, mode, reference, notes: [notes, `Extra from a payment of ${inr(value)}`].filter(Boolean).join(" · ") });
      toast.success(
        extra
          ? `${inr(value - extra)} on ${parts.length} invoice${parts.length > 1 ? "s" : ""}, ${inr(extra)} kept as advance`
          : parts.length > 1
            ? `${inr(value)} recorded across ${parts.length} invoices`
            : `${inr(value)} recorded against ${parts[0].invoice.invoice_number}`
      );
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(done ? `Saved ${done} of ${parts.length} parts. ${err.message || ""} Check the ledger.` : err.message || "Could not record this payment");
      if (done) onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      onSubmit={submit}
      submitting={saving}
      title="Record payment"
      description={openInvoices.length ? `${party?.name} owes ${inr(totalDue)} on ${openInvoices.length} invoice${openInvoices.length > 1 ? "s" : ""}.` : "This party has no unpaid invoices."}
      submitLabel="Record payment"
      wide
    >
      {!openInvoices.length ? (
        <p className="text-[13px] text-muted-foreground">Nothing is due, so there is nothing to record a payment against.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Amount received (₹)">
            <Input id="pp-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </Field>
          <Field label="Date"><Input id="pp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Mode"><Picker value={mode} onChange={setMode} options={MODES} /></Field>
          <Field label="Reference" hint="UTR, cheque number or UPI ID"><Input id="pp-ref" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <div className="sm:col-span-2">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold">Apply to</span>
              <button type="button" className="text-[12px] font-semibold text-muted-foreground underline" onClick={() => setPicked(null)}>
                {picked ? "Back to oldest first" : "Oldest first"}
              </button>
            </div>
            <div className="divide-y divide-border rounded-md border border-border">
              {openInvoices.map((inv) => {
                const share = parts.find((p) => p.invoice.id === inv.id)?.amount || 0;
                const ticked = picked ? picked.includes(inv.id) : false;
                return (
                  <label key={inv.id} className={cn("flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px]", share > 0 && "bg-muted/40")}>
                    <input type="checkbox" checked={ticked} onChange={() => toggle(inv.id)} className="h-4 w-4 accent-current" aria-label={`Apply only to ${inv.invoice_number}`} />
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{inv.invoice_number}</span>
                      <span className="ml-2 text-muted-foreground">{formatDate(inv.invoice_date)}</span>
                    </span>
                    <span className="num text-muted-foreground">due {inr(invoiceBalance(inv))}</span>
                    <span className={cn("num w-24 text-right font-semibold", !share && "text-muted-foreground/50")}>{share ? inr(share) : "—"}</span>
                  </label>
                );
              })}
            </div>
            {unplaced >= 0.5 && !picked ? (
              <label className="mt-2 flex items-center gap-2 text-[12.5px]">
                <input type="checkbox" checked={keepExtra} onChange={(e) => setKeepExtra(e.target.checked)} className="h-4 w-4" />
                <span>Keep the extra <span className="num font-semibold">{inr(unplaced)}</span> as advance for the next invoice</span>
              </label>
            ) : null}
            <p className={cn("mt-2 text-[12px]", unplaced >= 0.5 && (picked || !keepExtra) ? "font-semibold text-destructive" : "text-muted-foreground")}>
              {unplaced >= 0.5 && !picked && keepExtra
                ? "Invoices are cleared oldest first, the rest is saved as an advance."
                : unplaced >= 0.5
                ? `${inr(unplaced)} has nowhere to go. ${picked ? "Tick more invoices or lower the amount." : "The amount is more than the total due."}`
                : picked
                  ? "Split across the ticked invoices, oldest first."
                  : "Tick invoices to choose where the money goes. Otherwise the oldest are paid first."}
            </p>
          </div>
          <Field label="Notes" className="sm:col-span-2"><Textarea id="pp-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
      )}
    </FormDialog>
  );
}
