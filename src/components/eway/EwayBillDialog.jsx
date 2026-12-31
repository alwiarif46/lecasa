import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/lib/format";

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const EMPTY = {
  ewb_number: "", invoice_id: "", invoice_number: "", party_name: "", generated_date: "", vehicle_number: "", transporter_name: "",
  transporter_id: "", from_place: "", to_place: "", distance_km: "", goods_value: "", notes: "",
};

export default function EwayBillDialog({ open, onOpenChange, invoices, record, onSaved }) {
  const [form, setForm] = useState({ ...EMPTY, generated_date: todayISO() });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next = { ...EMPTY, generated_date: todayISO() };
    if (record) Object.keys(EMPTY).forEach((k) => (next[k] = record[k] ?? next[k]));
    setForm(next);
  }, [open, record]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pickInvoice = (id) => {
    const inv = invoices.find((i) => i.id === id);
    setForm((f) => ({
      ...f,
      invoice_id: id,
      invoice_number: inv?.invoice_number || "",
      party_name: inv?.party_name || "",
      goods_value: inv?.total ?? f.goods_value,
      to_place: inv?.place_of_supply || f.to_place,
    }));
  };

  const validity = Math.max(1, Math.ceil((Number(form.distance_km) || 0) / 200));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.ewb_number.trim()) {
      toast.error("E-way bill number is required");
      return;
    }
    setSaving(true);
    const payload = {
      ...form,
      distance_km: Number(form.distance_km) || 0,
      goods_value: Number(form.goods_value) || 0,
      valid_until: addDays(form.generated_date || todayISO(), validity),
      status: record?.status || "active",
    };
    try {
      if (record?.id) await base44.entities.EWayBill.update(record.id, payload);
      else await base44.entities.EWayBill.create(payload);
      if (record?.invoice_id && record.invoice_id !== form.invoice_id) {
        await base44.entities.Invoice.update(record.invoice_id, { eway_bill_number: "" }).catch(() => {});
      }
      if (form.invoice_id) await base44.entities.Invoice.update(form.invoice_id, { eway_bill_number: form.ewb_number });
      toast.success(record?.id ? "E-way bill updated" : "E-way bill recorded");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save this e-way bill");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit e-way bill" : "New e-way bill"} description="Record the bill generated on the GST portal so dispatch and validity stay tracked." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Link invoice" className="sm:col-span-2">
          <Picker
            value={form.invoice_id}
            onChange={pickInvoice}
            placeholder="Choose an invoice (optional)"
            options={invoices.map((i) => ({ value: i.id, label: `${i.invoice_number} · ${i.party_name} · ₹${(i.total || 0).toLocaleString("en-IN")}` }))}
          />
        </Field>
        <Field label="E-way bill number"><Input id="ewb-num" value={form.ewb_number} onChange={set("ewb_number")} placeholder="311234567890" /></Field>
        <Field label="Generated on"><Input id="ewb-date" type="date" value={form.generated_date} onChange={set("generated_date")} /></Field>
        <Field label="Vehicle number"><Input id="ewb-vehicle" value={form.vehicle_number} onChange={set("vehicle_number")} placeholder="JK-01-AB-1234" className="uppercase" /></Field>
        <Field label="Transporter ID / GSTIN"><Input id="ewb-tid" value={form.transporter_id} onChange={set("transporter_id")} className="uppercase" /></Field>
        <Field label="Transporter name" className="sm:col-span-2"><Input id="ewb-tname" value={form.transporter_name} onChange={set("transporter_name")} /></Field>
        <Field label="From place"><Input id="ewb-from" value={form.from_place} onChange={set("from_place")} /></Field>
        <Field label="To place"><Input id="ewb-to" value={form.to_place} onChange={set("to_place")} /></Field>
        <Field label="Distance (km)" hint={`Valid for ${validity} day${validity > 1 ? "s" : ""} from generation.`}>
          <Input id="ewb-km" type="number" min="0" value={form.distance_km} onChange={set("distance_km")} />
        </Field>
        <Field label="Goods value (₹)"><Input id="ewb-value" type="number" min="0" value={form.goods_value} onChange={set("goods_value")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea id="ewb-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
