import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { num, todayISO } from "@/lib/format";

const TYPES = [
  { value: "in", label: "Stock in (purchase / return)" },
  { value: "out", label: "Stock out (issued / damaged)" },
  { value: "adjustment", label: "Adjustment (set exact count)" },
];

export default function StockDialog({ open, onOpenChange, product, onSaved }) {
  const [type, setType] = useState("in");
  const [quantity, setQuantity] = useState("");
  const [reference, setReference] = useState("");
  const [party, setParty] = useState("");
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setType("in");
      setQuantity("");
      setReference("");
      setParty("");
      setDate(todayISO());
      setNotes("");
    }
  }, [open]);

  const qty = Number(quantity) || 0;
  const current = Number(product?.stock_qty) || 0;
  const next = type === "in" ? current + qty : type === "out" ? current - qty : qty;

  const submit = async (e) => {
    e.preventDefault();
    const valid = type === "adjustment" ? quantity !== "" && qty >= 0 : qty > 0;
    if (!product?.id || !valid) {
      toast.error("Enter a valid quantity");
      return;
    }
    setSaving(true);
    try {
      await base44.entities.StockMovement.create({
        product_id: product.id, product_name: product.name, type, quantity: qty, unit: product.unit || "", reference, party_name: party, date, notes,
      });
      await base44.entities.Product.update(product.id, { stock_qty: next });
      toast.success("Stock updated");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not update stock");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Update stock" description={product ? `${product.name} · ${num(current)} ${product.unit || ""} in hand` : ""}>
      <div className="space-y-4">
        <Field label="Movement"><Picker value={type} onChange={setType} options={TYPES} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={type === "adjustment" ? "Counted quantity" : "Quantity"}>
            <Input id="stk-qty" type="number" min="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
          <Field label="Date"><Input id="stk-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <div className={`rounded-lg px-3 py-2.5 text-[13px] ${next < 0 ? "bg-destructive/10 text-destructive" : "bg-muted/60"}`}>
          <span className={next < 0 ? "" : "text-muted-foreground"}>New stock level: </span>
          <span className="num font-semibold">{num(next)} {product?.unit || ""}</span>
          {next < 0 ? <span> · more than you have in hand</span> : null}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Reference"><Input id="stk-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Bill no." /></Field>
          <Field label="Party / supplier"><Input id="stk-party" value={party} onChange={(e) => setParty(e.target.value)} /></Field>
        </div>
        <Field label="Notes"><Textarea id="stk-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
