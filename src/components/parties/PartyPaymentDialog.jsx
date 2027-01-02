// One receipt from a party. It goes against the running balance (opening balance and all), or on the bills that are ticked.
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

export default function PartyPaymentDialog({ open, onOpenChange, party, invoices, balance = 0, onSaved }) {
  const openInvoices = useMemo(
    () => invoices.filter((i) => i.status !== "cancelled" && invoiceBalance(i) >= 0.5).sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date))),
    [invoices]
  );
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState("bank");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [picked, setPicked] = useState([]); // nothing ticked = the whole amount goes on the account
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAmount("");
    setDate(todayISO());
    setMode("bank");
    setReference("");
    setNotes("");
    setPicked([]);
  }, [open]);

  const value = Number(amount) || 0;
  const { parts, unplaced } = allocatePayment(openInvoices, value, picked);
  const onAccount = unplaced >= 0.01 ? unplaced : 0;
  const after = Math.round((balance - value) * 100) / 100;
  const toggle = (id) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const submit = async (e) => {
    e.preventDefault();
    if (value <= 0) return toast.error("Enter the amount received");
    setSaving(true);
    let done = 0;
    try {
      for (const { invoice, amount: part } of parts) {
        const fresh = await base44.entities.Invoice.get(invoice.id);
        if (part > invoiceBalance(fresh) + 0.5) throw new Error(`${fresh.invoice_number} changed while you were entering this. Nothing more was saved.`);
        await base44.entities.Payment.create({
          invoice_id: fresh.id, invoice_number: fresh.invoice_number, party_name: fresh.party_name, amount: part, date, mode, reference,
          notes: [notes, parts.length > 1 || onAccount ? `Part of ${inr(value)} received from ${party.name}` : ""].filter(Boolean).join(" · "),
        });
        const paid = (Number(fresh.paid_amount) || 0) + part;
        await base44.entities.Invoice.update(fresh.id, { paid_amount: paid, status: paymentStatus(fresh, paid) });
        done++;
      }
      if (onAccount) await createAdvance(party, { amount: onAccount, date, mode, reference, source: "account", notes: [notes, parts.length ? `Part of ${inr(value)} received` : ""].filter(Boolean).join(" · ") });
      toast.success(
        !parts.length
          ? `${inr(value)} received from ${party.name}`
          : onAccount
          ? `${inr(value - onAccount)} on ${parts.length} bill${parts.length > 1 ? "s" : ""}, ${inr(onAccount)} on the account`
          : parts.length > 1
            ? `${inr(value)} recorded across ${parts.length} invoices`
            : `${inr(value)} recorded against ${parts[0].invoice.invoice_number}`
      );
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(done ? `Saved only ${done} bill payment${done > 1 ? "s" : ""}. ${err.message || ""} Check the ledger.` : err.message || "Could not record this payment");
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
      description={balance >= 0 ? `${party?.name} owes ${inr(balance)}.` : `${party?.name} has paid ${inr(-balance)} more than billed.`}
      submitLabel="Record payment"
      wide
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Amount received (₹)">
            <Input id="pp-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </Field>
          <Field label="Date"><Input id="pp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Mode"><Picker value={mode} onChange={setMode} options={MODES} /></Field>
          <Field label="Reference" hint="UTR, cheque number or UPI ID"><Input id="pp-ref" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          {openInvoices.length ? (
          <div className="sm:col-span-2">
            <p className="mb-2 text-[12.5px] font-semibold">Put it on a bill (optional)</p>
            <div className="divide-y divide-border rounded-md border border-border">
              {openInvoices.map((inv) => {
                const share = parts.find((p) => p.invoice.id === inv.id)?.amount || 0;
                const ticked = picked.includes(inv.id);
                return (
                  <label key={inv.id} className={cn("flex cursor-pointer items-center gap-3 px-3 py-2.5 text-[13px]", share > 0 && "bg-muted/40")}>
                    <input type="checkbox" checked={ticked} onChange={() => toggle(inv.id)} className="h-4 w-4 accent-current" aria-label={`Put on ${inv.invoice_number}`} />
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
          </div>
          ) : null}
          <p className="text-[12.5px] text-muted-foreground sm:col-span-2">
            {value > 0
              ? `${onAccount ? `${inr(onAccount)} goes against the account balance. ` : ""}Balance after this: ${after >= 0 ? inr(after) : `${inr(-after)} paid extra`}.`
              : "The amount comes off the balance due."}
          </p>
          <Field label="Notes" className="sm:col-span-2"><Textarea id="pp-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </FormDialog>
  );
}
