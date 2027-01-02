import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { accountTotalLeft } from "@/lib/docs";
import { inr, todayISO } from "@/lib/format";
import { invoiceBalance } from "@/lib/invoice";
import { markPaid, markUnpaid, undoable } from "@/lib/markPaid";

const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];

export function MarkPaidDialog({ open, onOpenChange, invoice, onSaved }) {
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState("cash");
  const [reference, setReference] = useState("");
  const [onAccount, setOnAccount] = useState(null); // null while loading
  const [source, setSource] = useState("");
  const [saving, setSaving] = useState(false);
  const due = invoiceBalance(invoice);
  const partyId = invoice?.party_id;

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setDate(todayISO());
    setMode("cash");
    setReference("");
    setOnAccount(null);
    setSource("");
    (partyId ? base44.entities.Advance.filter({ party_id: partyId }, { limit: 5000 }) : Promise.resolve([]))
      .then((p) => {
        if (!alive) return;
        const left = accountTotalLeft(Array.isArray(p) ? p : p?.items ?? []);
        setOnAccount(left);
        // Only ask where the money came from when the account really holds enough for this bill.
        if (left < due - 0.5) setSource("new");
      })
      .catch(() => {
        if (!alive) return;
        toast.error("Could not check the party's account. Try again.");
        onOpenChange(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, partyId]);

  const canUseAccount = onAccount != null && onAccount >= due - 0.5 && onAccount >= 0.5;
  const submit = async (e) => {
    e.preventDefault();
    if (onAccount == null) return;
    if (!source) return toast.error("Choose whether this money is new or already received");
    if (!date) return toast.error("Pick the date");
    setSaving(true);
    try {
      await markPaid(invoice, { date, mode, reference, fromAccount: source === "account" });
      toast.success(`${invoice.invoice_number} marked as paid`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message || "Could not mark this bill as paid");
    } finally {
      setSaving(false);
      onSaved?.();
    }
  };

  const choice = (value, title, hint) => (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 text-[13px] ${source === value ? "border-foreground" : "border-border"}`}>
      <input type="radio" name="mp-source" checked={source === value} onChange={() => setSource(value)} className="mt-0.5 h-4 w-4 shrink-0 accent-current" />
      <span><span className="block font-semibold">{title}</span><span className="text-muted-foreground">{hint}</span></span>
    </label>
  );

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving || onAccount == null} title="Mark as paid" description={`${invoice?.invoice_number} · full balance of ${inr(due, 2)}`} submitLabel={onAccount == null && !saving ? "Checking…" : "Mark as paid"}>
      {canUseAccount ? (
        <div className="space-y-2">
          {choice("new", "New payment", `${inr(due)} received now. It comes off what ${invoice.party_name} owes.`)}
          {choice("account", "Already received", `Use money recorded earlier on the account (${inr(onAccount)} there). The balance due does not change.`)}
        </div>
      ) : null}
      {source === "new" ? (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Date"><Input id="mp-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Mode"><Picker value={mode} onChange={setMode} options={MODES} /></Field>
          <Field label="Reference (optional)" className="col-span-2"><Input id="mp-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR, cheque number or UPI ID" /></Field>
        </div>
      ) : null}
    </FormDialog>
  );
}

export function MarkUnpaidDialog({ open, onOpenChange, invoice, payments, onSaved }) {
  const [saving, setSaving] = useState(false);
  const targets = undoable(payments);
  const total = targets.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const real = targets.some((p) => !p.marked_paid && !p.advance_id);
  const fromAccount = targets.some((p) => p.advance_id);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await markUnpaid(invoice);
      toast.success(`${invoice.invoice_number} marked as unpaid`);
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message || "Not finished. Check the payments on this bill.");
    } finally {
      setSaving(false);
      onSaved?.();
    }
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Mark as unpaid" description={`${inr(total, 2)} comes off ${invoice?.invoice_number}`} submitLabel="Mark as unpaid">
      <p className="text-[13px] leading-relaxed">
        {real || fromAccount
          ? `The money stays with ${invoice?.party_name}: it goes back to the party's account, so the balance due does not change.`
          : `The payment recorded by "Mark as paid" is removed, and ${invoice?.party_name} owes this amount again.`}
      </p>
    </FormDialog>
  );
}
