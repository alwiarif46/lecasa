import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const BLANK = {
  name: "", sku: "", category: "UPVC Profile", unit: "mtr", hsn_code: "", gst_rate: "18", purchase_price: "", selling_price: "",
  stock_qty: "", min_stock: "", location: "", status: "active", notes: "",
};
const CATEGORIES = ["UPVC Profile", "Glass", "Hardware", "Finished Door", "Finished Window", "Other"].map((v) => ({ value: v, label: v }));
const UNITS = ["mtr", "sqft", "pcs", "kg", "set"].map((v) => ({ value: v, label: v }));

export default function ProductDialog({ open, onOpenChange, record, onSaved }) {
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(record ? { ...BLANK, ...record } : BLANK);
  }, [open, record]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Item name is required");
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      gst_rate: Number(form.gst_rate) || 0,
      purchase_price: Number(form.purchase_price) || 0,
      selling_price: Number(form.selling_price) || 0,
      stock_qty: Number(form.stock_qty) || 0,
      min_stock: Number(form.min_stock) || 0,
    };
    try {
      if (record?.id) await base44.entities.Product.update(record.id, payload);
      else await base44.entities.Product.create(payload);
      toast.success(record?.id ? "Item updated" : "Item added");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save this item");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit stock item" : "Add stock item"} description="Profiles, glass, hardware and finished units." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Item name" className="sm:col-span-2"><Input id="prd-name" value={form.name} onChange={set("name")} placeholder="UPVC Profile 60mm White" /></Field>
        <Field label="SKU / code"><Input id="prd-sku" value={form.sku} onChange={set("sku")} /></Field>
        <Field label="Category"><Picker value={form.category} onChange={setVal("category")} options={CATEGORIES} /></Field>
        <Field label="Unit"><Picker value={form.unit} onChange={setVal("unit")} options={UNITS} /></Field>
        <Field label="HSN code"><Input id="prd-hsn" value={form.hsn_code} onChange={set("hsn_code")} /></Field>
        <Field label="GST rate (%)"><Input id="prd-gst" type="number" min="0" value={form.gst_rate} onChange={set("gst_rate")} /></Field>
        <Field label="Status">
          <Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        </Field>
        <Field label="Purchase price (₹)"><Input id="prd-buy" type="number" min="0" value={form.purchase_price} onChange={set("purchase_price")} /></Field>
        <Field label="Selling price (₹)"><Input id="prd-sell" type="number" min="0" value={form.selling_price} onChange={set("selling_price")} /></Field>
        <Field label="Stock in hand"><Input id="prd-qty" type="number" value={form.stock_qty} onChange={set("stock_qty")} /></Field>
        <Field label="Reorder level" hint="Flagged on the dashboard when stock drops to this."><Input id="prd-min" type="number" min="0" value={form.min_stock} onChange={set("min_stock")} /></Field>
        <Field label="Location"><Input id="prd-loc" value={form.location} onChange={set("location")} placeholder="Rack A3" /></Field>
        <Field label="Notes"><Textarea id="prd-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
