// Orders: who placed the order, how it came in, who took it, and whether it has been invoiced and sent.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, ClipboardList, FileText, Pencil, Phone, Trash2, Send, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, Field, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import FormDialog from "@/components/common/FormDialog";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, inr, todayISO } from "@/lib/format";
import { ORDER_STATUS, OPEN_ORDER, RECEIVED_VIA, nextOrderNumber, orderStatus, sendState } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { CommissionFields, CommissionTable, useCommissionData, commissionTotals } from "@/components/commissions/Commissions";
import { commissionFromOrder, termsText } from "@/lib/commission";
import { DISCOUNT_REASONS } from "@/lib/discounts";

export const OrdersRoute = page("/orders", OrdersPage);

const FILTERS = {
  open: { label: "Open", test: (o) => OPEN_ORDER(o) },
  to_invoice: { label: "Delivered, not invoiced", test: (o) => o.status === "delivered" },
  unsent: { label: "Invoice not sent", test: (o, inv) => o.status === "invoiced" && inv && sendState(inv).key === "unsent" },
  all: { label: "All", test: () => true },
};

function OrdersPage() {
  const navigate = useNavigate();
  const orders = useCollection("Order", { sort: "-order_date", limit: 2000 });
  const invoices = useCollection("Invoice", { limit: 5000 });
  const parties = useCollection("Party", { sort: "name", limit: 2000 });
  const staff = useCollection("Staff", { sort: "name", limit: 2000 });
  const sites = useCollection("Site", { sort: "name", limit: 2000 });
  const contractors = useCollection("Contractor", { sort: "name", limit: 2000 });
  const comm = useCommissionData();
  const [filter, setFilter] = useState("open");
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState(null);
  const invOf = useMemo(() => Object.fromEntries(invoices.items.map((i) => [i.id, i])), [invoices.items]);
  const reload = () => {
    [orders, invoices].forEach((c) => c.reload());
    comm.reload();
  };

  const count = (k) => orders.items.filter((o) => FILTERS[k].test(o, invOf[o.invoice_id])).length;
  const shown = orders.items
    .filter((o) => FILTERS[filter].test(o, invOf[o.invoice_id]))
    .filter((o) => {
      const q = search.trim().toLowerCase();
      return !q || [o.order_number, o.party_name, o.ordered_by_name, o.description, o.received_by_name].filter(Boolean).join(" ").toLowerCase().includes(q);
    });
  const unsentInvoices = invoices.items.filter((i) => sendState(i).key === "unsent");

  const setStatus = async (o, status) => {
    await base44.entities.Order.update(o.id, { status, ...(status === "delivered" ? { delivered_date: todayISO() } : {}) });
    toast.success(`Order ${o.order_number}: ${orderStatus(status).label}`);
    reload();
  };
  const show = (k) => {
    setFilter(k);
    requestAnimationFrame(() => document.getElementById("order-list")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title="Orders"
        description="Every order: who gave it, how it came in, who took it, and whether it was invoiced and the invoice sent."
        actions={<Button className="gap-1.5" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> New order</Button>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Open orders" value={count("open")} hint={inr(orders.items.filter(OPEN_ORDER).reduce((s, o) => s + Number(o.estimated_value || 0), 0)) + " expected"} icon={ClipboardList} onClick={() => show("open")} active={filter === "open"} />
        <StatCard label="Delivered, not invoiced" value={count("to_invoice")} hint="Make the invoice" icon={PackageCheck} tone={count("to_invoice") ? "clay" : undefined} onClick={() => show("to_invoice")} active={filter === "to_invoice"} />
        <StatCard label="Invoice not sent" value={count("unsent")} hint="From orders" icon={Send} tone={count("unsent") ? "clay" : undefined} onClick={() => show("unsent")} active={filter === "unsent"} />
        <StatCard label="Commission due" value={inr(commissionTotals(comm.rows).due)} hint={`${unsentInvoices.length} invoice${unsentInvoices.length === 1 ? "" : "s"} not sent to clients`} icon={FileText} tone={commissionTotals(comm.rows).due > 0 ? "clay" : undefined} onClick={() => document.getElementById("commissions")?.scrollIntoView({ behavior: "smooth" })} />
      </div>

      <div id="order-list" className="mt-6 scroll-mt-20">
        <TableCard
          title={FILTERS[filter].label}
          subtitle={`${shown.length} order${shown.length === 1 ? "" : "s"}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1">
                {Object.entries(FILTERS).map(([k, f]) => (
                  <button key={k} type="button" onClick={() => setFilter(k)} className={cn("min-h-[36px] rounded-full px-3 text-[12px]", filter === k ? "bg-ink font-semibold text-paper" : "bg-muted hover:bg-muted/70")}>{f.label}</button>
                ))}
              </div>
              <SearchField value={search} onChange={setSearch} placeholder="Order, client, person" />
            </div>
          }
        >
          {!shown.length ? (
            <EmptyState icon={ClipboardList} title={orders.items.length ? "Nothing here" : "No orders yet"} description={orders.items.length ? "Try another filter." : "Write down each order as it comes in, with who gave it."} action={!orders.items.length ? <Button onClick={() => setEdit({})}>New order</Button> : null} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-[13px]">
                <thead>
                  <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <th className="px-5 py-2.5 font-semibold">Order</th>
                    <th className="px-5 py-2.5 font-semibold">Ordered by</th>
                    <th className="px-5 py-2.5 font-semibold">What</th>
                    <th className="px-5 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 font-semibold">Invoice</th>
                    <th className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.map((o) => {
                    const inv = invOf[o.invoice_id];
                    const st = orderStatus(o.status);
                    const send = inv ? sendState(inv) : null;
                    return (
                      <tr key={o.id} className="align-top">
                        <td className="px-5 py-3">
                          <p className="num font-semibold">{o.order_number}</p>
                          <p className="text-[12px] text-muted-foreground">{formatDate(o.order_date)}{o.needed_by ? ` · needed ${formatDate(o.needed_by)}` : ""}</p>
                        </td>
                        <td className="px-5 py-3">
                          <p className="font-semibold">{o.party_name}</p>
                          <p className="text-[12px] text-muted-foreground">{o.ordered_by_name || "—"}{o.ordered_by_phone ? <a href={`tel:${o.ordered_by_phone}`} className="ml-1 inline-flex items-center gap-0.5 hover:underline"><Phone className="h-3 w-3" />{o.ordered_by_phone}</a> : null}</p>
                          <p className="text-[12px] text-muted-foreground">{RECEIVED_VIA.find((r) => r.value === o.received_via)?.label || "—"}{o.received_by_name ? ` · taken by ${o.received_by_name}` : ""}</p>
                          {o.commission_basis ? <p className="mt-0.5 text-[12px] font-semibold text-clay">Commission: {o.commission_to_name} · {termsText(o)}</p> : null}
                        </td>
                        <td className="px-5 py-3">
                          <p className="max-w-[260px]">{o.description}</p>
                          {o.estimated_value ? <p className="num text-[12px] text-muted-foreground">about {inr(o.estimated_value)}</p> : null}
                          {Number(o.agreed_discount_value) > 0 ? <p className="text-[12px] text-muted-foreground">Discount agreed: {o.agreed_discount_type === "pct" ? `${o.agreed_discount_value}%` : inr(o.agreed_discount_value)}</p> : null}
                          {o.site_name ? <p className="text-[12px] text-muted-foreground">Site: {o.site_name}</p> : null}
                        </td>
                        <td className="px-5 py-3">
                          {OPEN_ORDER(o) ? (
                            <select aria-label="Order status" value={o.status} onChange={(e) => setStatus(o, e.target.value)} className="min-h-[36px] rounded-md border border-input bg-card px-2 text-[12px]">
                              {ORDER_STATUS.filter((s) => s.value !== "invoiced").map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                            </select>
                          ) : (
                            <StatusPill label={st.label} tone={st.tone} />
                          )}
                        </td>
                        <td className="px-5 py-3">
                          {inv ? (
                            <>
                              <Link to="/invoices/$invoiceId" params={{ invoiceId: inv.id }} className="num font-semibold hover:underline">{inv.invoice_number}</Link>
                              <p className="num text-[12px] text-muted-foreground">{inr(inv.total)}</p>
                              <StatusPill label={send.label} tone={send.tone} className="mt-1" />
                            </>
                          ) : o.status === "cancelled" ? "—" : (
                            <Button size="sm" variant={o.status === "delivered" ? "default" : "outline"} className="gap-1" onClick={() => navigate({ to: "/invoices/new", search: { order: o.id } })}><FileText className="h-3.5 w-3.5" /> Make invoice</Button>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => setEdit(o)} aria-label={`Edit ${o.order_number}`} className="rounded-md p-2 text-muted-foreground hover:bg-muted"><Pencil className="h-4 w-4" /></button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TableCard>
      </div>

      <div id="commissions" className="mt-6 scroll-mt-20">
        <CommissionTable rows={comm.rows} title="Commission on orders" onChanged={reload} emptyText="Tick 'Commission is payable' on an order. It appears here once the invoice is made." />
      </div>

      <OrderDialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)} record={edit?.id ? edit : null} orders={orders.items} parties={parties.items} staff={staff.items} sites={sites.items} contractors={contractors.items} onSaved={reload} />
    </>
  );
}

const BLANK = { party_id: "", ordered_by_name: "", ordered_by_phone: "", received_via: "call", received_by_staff_id: "", order_date: "", needed_by: "", description: "", estimated_value: "", site_id: "", status: "new", notes: "", agreed_discount_type: "amount", agreed_discount_value: "", agreed_discount_reason: "", commission_basis: "", commission_rate: "", commission_due_on: "payment", commission_to_contractor_id: "", commission_to_name: "", commission_to_phone: "" };

export function OrderDialog({ open, onOpenChange, record, orders = [], parties = [], staff = [], sites = [], contractors = [], onSaved }) {
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(record ? { ...BLANK, ...record } : { ...BLANK, order_date: todayISO() });
  }, [open, record]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const pickParty = (id) => {
    const p = parties.find((x) => x.id === id);
    setForm((f) => ({ ...f, party_id: id, ordered_by_name: f.ordered_by_name || p?.contact_person || "", ordered_by_phone: f.ordered_by_phone || p?.phone || "" }));
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!form.party_id) return toast.error("Pick the client");
    if (!form.ordered_by_name.trim()) return toast.error("Who gave the order?");
    if (!form.description.trim()) return toast.error("Write what was ordered");
    if (form.commission_basis && !(form.commission_to_contractor_id || form.commission_to_name.trim())) return toast.error("Who gets the commission?");
    if (form.commission_basis && !(Number(form.commission_rate) > 0)) return toast.error("Enter the commission rate or amount");
    if (form.commission_basis && form.commission_basis !== "fixed" && Number(form.commission_rate) > 50) return toast.error("Commission over 50% looks wrong");
    setSaving(true);
    try {
      const party = parties.find((p) => p.id === form.party_id);
      const site = sites.find((s) => s.id === form.site_id);
      const taker = staff.find((s) => s.id === form.received_by_staff_id);
      const { _commission_who, ...clean } = form;
      const payload = {
        ...clean, commission_rate: Number(form.commission_rate) || 0, commission_to_name: form.commission_to_name.trim(), party_name: party?.name || "", site_name: site?.name || "", received_by_name: taker?.name || "",
        estimated_value: Number(form.estimated_value) || 0, agreed_discount_value: Number(form.agreed_discount_value) || 0, ordered_by_name: form.ordered_by_name.trim(), description: form.description.trim(),
      };
      if (record?.id) {
        await base44.entities.Order.update(record.id, payload);
        // Keep an existing commission in step with the order's terms.
        const [c] = await base44.entities.Commission.filter({ order_id: record.id }, { limit: 1 });
        if (c) await base44.entities.Commission.update(c.id, { commission_basis: payload.commission_basis, commission_rate: payload.commission_rate, commission_due_on: payload.commission_due_on, contractor_id: payload.commission_to_contractor_id, referrer_name: payload.commission_to_name, referrer_phone: payload.commission_to_phone, status: payload.commission_basis ? "active" : "cancelled" });
        else if (record.invoice_id && payload.commission_basis) {
          const inv = await base44.entities.Invoice.get(record.invoice_id).catch(() => null);
          const row = inv ? commissionFromOrder({ ...record, ...payload }, inv) : null;
          if (row) await base44.entities.Commission.create(row);
        }
      }
      else await base44.entities.Order.create({ ...payload, order_number: nextOrderNumber(orders.map((o) => o.order_number), form.order_date || todayISO()) });
      toast.success(record?.id ? "Order updated" : "Order saved");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save the order");
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (record?.invoice_id) return toast.error("This order has an invoice. Cancel the order instead.");
    await base44.entities.Order.delete(record.id);
    toast.success("Order deleted");
    onOpenChange(false);
    onSaved?.();
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record ? `Order ${record.order_number}` : "New order"} description="Who asked for what, and who took the order." wide>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Client" className="col-span-2"><Picker id="ord-party" value={form.party_id} onChange={pickParty} placeholder="Choose client" options={parties.map((p) => ({ value: p.id, label: p.name }))} /></Field>
        <Field label="Order given by"><Input id="ord-by" value={form.ordered_by_name} onChange={set("ordered_by_name")} placeholder="Name of the person" /></Field>
        <Field label="Their phone"><Input id="ord-phone" type="tel" value={form.ordered_by_phone} onChange={set("ordered_by_phone")} /></Field>
        <Field label="Came in by"><Picker id="ord-via" value={form.received_via} onChange={setVal("received_via")} options={RECEIVED_VIA} /></Field>
        <Field label="Taken by (our side)"><Picker id="ord-taker" value={form.received_by_staff_id} onChange={setVal("received_by_staff_id")} placeholder="Owner" options={staff.filter((s) => s.status !== "inactive").map((s) => ({ value: s.id, label: s.name }))} /></Field>
        <Field label="Order date"><Input id="ord-date" type="date" value={form.order_date} onChange={set("order_date")} /></Field>
        <Field label="Needed by"><Input id="ord-need" type="date" value={form.needed_by} onChange={set("needed_by")} /></Field>
        <Field label="What was ordered" className="col-span-2"><Textarea id="ord-desc" value={form.description} onChange={set("description")} rows={3} placeholder="12 sliding windows 4x5 ft, white, toughened glass" /></Field>
        <Field label="Expected value (₹)"><Input id="ord-value" type="number" min="0" value={form.estimated_value} onChange={set("estimated_value")} /></Field>
        <Field label="Site (optional)"><Picker id="ord-site" value={form.site_id} onChange={setVal("site_id")} placeholder="None" options={sites.map((s) => ({ value: s.id, label: s.name }))} /></Field>
        {record ? <Field label="Status"><Picker id="ord-status" value={form.status} onChange={setVal("status")} options={ORDER_STATUS.filter((s) => s.value !== "invoiced" || record.invoice_id)} /></Field> : null}
        <Field label="Notes" className={record ? "" : "col-span-2"}><Input id="ord-notes" value={form.notes} onChange={set("notes")} /></Field>
        <Field label="Discount agreed with the client">
          <span className="flex gap-1.5">
            <span className="inline-flex overflow-hidden rounded-md border border-input text-[12px]">
              {[["amount", "₹"], ["pct", "%"]].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={form.agreed_discount_type === v} onClick={() => setForm((f) => ({ ...f, agreed_discount_type: v }))} className={`h-10 w-9 ${form.agreed_discount_type === v ? "bg-ink text-paper" : "bg-card hover:bg-muted"}`}>{l}</button>
              ))}
            </span>
            <Input id="ord-disc" type="number" min="0" step="any" value={form.agreed_discount_value} onChange={set("agreed_discount_value")} placeholder="None" />
          </span>
        </Field>
        <Field label="Why the discount">{Number(form.agreed_discount_value) > 0 ? <Picker id="ord-disc-reason" value={form.agreed_discount_reason} onChange={setVal("agreed_discount_reason")} placeholder="Choose" options={DISCOUNT_REASONS.filter((r) => r.value !== "settlement")} /> : <p className="pt-2 text-[12px] text-muted-foreground">It fills into the invoice.</p>}</Field>
        <CommissionFields form={form} setForm={setForm} contractors={contractors} />
      </div>
      {record && !record.invoice_id ? (
        <button type="button" onClick={remove} className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-destructive hover:underline"><Trash2 className="h-3.5 w-3.5" /> Delete this order</button>
      ) : null}
    </FormDialog>
  );
}
