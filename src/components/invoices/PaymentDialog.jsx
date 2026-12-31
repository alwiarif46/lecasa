import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/lib/format";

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

  const balance = invoice ? Math.max(0, (Number(invoice.total) || 0) - (Number(invoice.paid_amount) || 0)) : 0;

  useEffect(() => {
    if (open) {
      setAmount(String(balance || ""));
      setDate(todayISO());
      setMode("bank");
      setReference("");
      setNotes("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice?.id]);

  const submit = async (e) => {
    e.preventDefault();
    const value = Number(amount) || 0;
    if (!invoice?.id || value <= 0) {
      toast.error("Enter an amount greater than zero");
      return;
    }
    setSaving(true);
    try {
      await base44.entities.Payment.create({
        invoice_id: invoice.id, invoice_number: invoice.invoice_number, party_name: invoice.party_name, amount: value, date, mode, reference, notes,
      });
      const paid = (Number(invoice.paid_amount) || 0) + value;
      await base44.entities.Invoice.update(invoice.id, {
        paid_amount: paid,
        status: paid >= (Number(invoice.total) || 0) - 0.5 ? "paid" : "partial",
      });
      toast.success("Payment recorded");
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
        <Field label="Notes"><Textarea id="pay-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
