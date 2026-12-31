import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const BLANK = {
  name: "", contact_person: "", phone: "", email: "", gstin: "", address: "", city: "", state: "", materials_supplied: "",
  payment_terms: "", opening_balance: "", status: "active", notes: "",
};

export default function SupplierDialog({ open, onOpenChange, record, onSaved }) {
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
      toast.error("Supplier name is required");
      return;
    }
    setSaving(true);
    const payload = { ...form, opening_balance: Number(form.opening_balance) || 0 };
    try {
      if (record?.id) await base44.entities.Supplier.update(record.id, payload);
      else await base44.entities.Supplier.create(payload);
      toast.success(record?.id ? "Supplier updated" : "Supplier added");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save this supplier");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit supplier" : "Add supplier"} description="Profile, glass and hardware vendors." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Supplier name" className="sm:col-span-2"><Input id="sup-name" value={form.name} onChange={set("name")} placeholder="Veka Profiles Pvt Ltd" /></Field>
        <Field label="Contact person"><Input id="sup-contact" value={form.contact_person} onChange={set("contact_person")} /></Field>
        <Field label="Phone"><Input id="sup-phone" value={form.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input id="sup-email" type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label="GSTIN"><Input id="sup-gstin" value={form.gstin} onChange={set("gstin")} className="uppercase" /></Field>
        <Field label="Materials supplied" className="sm:col-span-2"><Input id="sup-materials" value={form.materials_supplied} onChange={set("materials_supplied")} placeholder="UPVC profiles, steel reinforcement" /></Field>
        <Field label="Address" className="sm:col-span-2"><Textarea id="sup-address" value={form.address} onChange={set("address")} rows={2} /></Field>
        <Field label="City"><Input id="sup-city" value={form.city} onChange={set("city")} /></Field>
        <Field label="State"><Input id="sup-state" value={form.state} onChange={set("state")} /></Field>
        <Field label="Payment terms"><Input id="sup-terms" value={form.payment_terms} onChange={set("payment_terms")} placeholder="Net 30" /></Field>
        <Field label="Status">
          <Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        </Field>
        <Field label="Opening balance (₹)"><Input id="sup-opening" type="number" value={form.opening_balance} onChange={set("opening_balance")} /></Field>
        <Field label="Notes"><Textarea id="sup-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
