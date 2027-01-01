import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { inr, todayISO } from "@/lib/format";
import { invoiceBalance, paymentStatus } from "@/lib/invoice";
import { DISCOUNT_REASONS, pctOf } from "@/lib/discounts";
import useCollection from "@/hooks/useCollection";

const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];

export default function PaymentDialog({ open, onOpenChange, invoice, onSaved }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState("bank");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [settle, setSettle] = useState(false);
  const [reason, setReason] = useState("settlement");
  const [givenBy, setGivenBy] = useState("");
  const { items: staff } = useCollection("Staff", { limit: 2000, sort: "name" });

  const balance = invoiceBalance(invoice);
  const value = Number(amount) || 0;
  const rest = Math.round(Math.max(0, balance - value) * 100) / 100;

  useEffect(() => {
    if (open) {
      setAmount(String(balance || ""));
      setDate(todayISO());
      setMode("bank");
      setReference("");
      setNotes("");
      setSettle(false);
      setReason("settlement");
      setGivenBy("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice?.id]);

  const submit = async (e) => {
    e.preventDefault();
    if (!invoice?.id || value <= 0) {
      toast.error("Enter an amount greater than zero");
      return;
    }
    if (value > balance + 0.5) {
      toast.error(`That is more than the balance of ${inr(balance)}`);
      return;
    }
    setSaving(true);
    try {
      await base44.entities.Payment.create({
        invoice_id: invoice.id, invoice_number: invoice.invoice_number, party_name: invoice.party_name, amount: value, date, mode, reference, notes,
      });
      const paid = (Number(invoice.paid_amount) || 0) + value;
      const settled = (Number(invoice.settled_discount) || 0) + (settle ? rest : 0);
      await base44.entities.Invoice.update(invoice.id, {
        paid_amount: paid,
        ...(settle && rest > 0 ? { settled_discount: settled } : {}),
        status: paymentStatus(invoice, paid, settled),
      });
      if (settle && rest > 0) {
        await base44.entities.Discount.create({
          kind: "settlement", invoice_id: invoice.id, invoice_number: invoice.invoice_number, party_id: invoice.party_id || "", party_name: invoice.party_name, date,
          amount: rest, base: Number(invoice.total) || 0, percent: pctOf(rest, invoice.total), reason, given_by: staff.find((x) => x.id === givenBy)?.name || "Owner", status: "active", note: notes,
        });
      }
      toast.success(settle && rest > 0 ? `Payment recorded and ${inr(rest)} given as discount` : "Payment recorded");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not record this payment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Record payment" description={invoice ? `Balance on ${invoice.invoice_number} is ₹${balance.toLocaleString("en-IN")}` : ""} submitLabel="Record payment">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Amount received (₹)"><Input id="pay-amount" type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Date"><Input id="pay-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Mode"><Picker value={mode} onChange={setMode} options={MODES} /></Field>
        <Field label="Reference" hint="UTR, cheque number or UPI reference."><Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        {value > 0 && rest >= 1 ? (
          <div className="rounded-lg border border-border p-3">
            <label className="flex items-start gap-2.5 text-[13px]">
              <input id="pay-settle" type="checkbox" checked={settle} onChange={(e) => setSettle(e.target.checked)} className="mt-0.5 h-4 w-4" />
              <span>Close this invoice. The client will not pay the remaining <b>{inr(rest)}</b>; record it as a discount.</span>
            </label>
            {settle ? (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Field label="Reason"><Picker id="pay-disc-reason" value={reason} onChange={setReason} options={DISCOUNT_REASONS} /></Field>
                <Field label="Agreed by"><Picker id="pay-disc-by" value={givenBy} onChange={setGivenBy} placeholder="Owner" options={staff.filter((x) => x.status !== "inactive").map((x) => ({ value: x.id, label: x.name }))} /></Field>
                <p className="col-span-2 text-[12px] text-muted-foreground">GST on the invoice stays as billed. Issue a credit note if the tax must be reduced too.</p>
              </div>
            ) : null}
          </div>
        ) : null}
        <Field label="Notes"><Textarea id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
