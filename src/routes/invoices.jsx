import { useCallback, useEffect, useMemo, useState } from "react";
import { CompanyFoot, CompanyHead } from "@/components/docs/CompanyBlock";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Plus, FileText, ChevronRight, ArrowLeft, Printer, IndianRupee, Trash2, Ban, MessageCircle, Mail, Check, FileMinus, Truck, CircleCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, Field } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import PaymentDialog from "@/components/invoices/PaymentDialog";
import { MarkPaidDialog, MarkUnpaidDialog } from "@/components/invoices/MarkPaidDialogs";
import { undoable } from "@/lib/markPaid";
import PaymentLinkPanel from "@/components/payments/PaymentLinkPanel";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDate, inr, todayISO } from "@/lib/format";
import { computeTotals, invoiceBalance, lineAmount, nextInvoiceNumber } from "@/lib/invoice";
import { DISCOUNT_REASONS, discountAmount, pctOf, reasonLabel } from "@/lib/discounts";
import { SEND_VIA, sendState, sendViaLabel, waText } from "@/lib/orders";
import { commissionFor, commissionFromOrder, termsText } from "@/lib/commission";
import { cn } from "@/lib/utils";

export const InvoicesRoute = page("/invoices", InvoicesPage);
export const NewInvoiceRoute = page("/invoices/new", NewInvoicePage);
export const InvoiceDetailRoute = page("/invoices/$invoiceId", InvoiceDetailPage);

const list = (page) => (Array.isArray(page) ? page : page?.items ?? []);

// Totals units sold per product, so two rows of the same item deduct both.
export function groupByProduct(rows) {
  const map = new Map();
  rows.forEach((row) => {
    if (!row.product_id) return;
    const line = map.get(row.product_id) || { qty: 0, unit: row.unit };
    line.qty += Number(row.qty) || 0;
    map.set(row.product_id, line);
  });
  return map;
}

/* ---------- List ---------- */

function InvoicesPage() {
  const { items, loading } = useCollection("Invoice", { limit: 1000, sort: "-invoice_date" });
  const urlSearch = useRouterState({ select: (s) => s.location.search });
  const [search, setSearch] = useState("");
  const [view, setView] = useState(urlSearch?.sent === "no" ? "unsent" : "all");
  const unsent = items.filter((i) => sendState(i).key === "unsent");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((i) => (view === "unsent" ? sendState(i).key === "unsent" : view === "due" ? ["unpaid", "partial"].includes(i.status) : true))
      .filter((i) => !q || [i.invoice_number, i.party_name, i.status, i.ordered_by].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [items, search, view]);

  const live = items.filter((i) => i.status !== "cancelled");
  const billed = live.reduce((s, i) => s + (Number(i.total) || 0), 0);
  const collected = live.reduce((s, i) => s + (Number(i.paid_amount) || 0), 0);
  const outstanding = live.reduce((s, i) => s + invoiceBalance(i), 0);

  return (
    <>
      <PageHeader
        eyebrow="Billing"
        title="Invoices"
        description="GST invoices for every door and window order."
        actions={<Button asChild className="gap-1.5"><Link to="/invoices/new"><Plus className="h-4 w-4" /> New invoice</Link></Button>}
      />
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div><p className="eyebrow">Billed</p><p className="num font-display text-3xl">{inr(billed)}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Collected</p><p className="num font-display text-3xl">{inr(collected)}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Outstanding</p><p className={`num font-display text-3xl ${outstanding ? "text-clay" : ""}`}>{inr(outstanding)}</p></div>
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={search} onChange={setSearch} placeholder="Search invoices" /></div>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {[["all", `All ${items.length}`], ["unsent", `Not sent to client ${unsent.length}`], ["due", "Unpaid"]].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k} className={cn("min-h-[36px] rounded-full px-3 text-[12px]", view === k ? "bg-ink font-semibold text-paper" : "bg-muted hover:bg-muted/70", k === "unsent" && unsent.length && view !== k && "text-clay")}>{l}</button>
        ))}
      </div>
      <TableCard>
        {loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading invoices…</p>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={items.length ? "No invoices match your search" : "No invoices yet"}
            description={items.length ? "Try an invoice number or party name." : "Raise your first invoice and stock is deducted automatically."}
            action={!items.length ? <Button asChild><Link to="/invoices/new">New invoice</Link></Button> : null}
          />
        ) : (
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Invoice</th>
                <th className="px-5 py-2.5 font-semibold">Party</th>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-5 py-2.5 text-right font-semibold">Total</th>
                <th className="px-5 py-2.5 text-right font-semibold">Balance</th>
                <th className="px-5 py-2.5 font-semibold">Status</th>
                <th className="px-5 py-2.5 font-semibold">Sent to client</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((inv) => {
                const balance = invoiceBalance(inv);
                return (
                  <tr key={inv.id} className={`hover:bg-muted/40 ${inv.status === "cancelled" ? "opacity-60" : ""}`}>
                    <td className="px-5 py-3">
                      <Link to="/invoices/$invoiceId" params={{ invoiceId: inv.id }} className="num text-[13px] font-semibold hover:underline">{inv.invoice_number || "—"}</Link>
                    </td>
                    <td className="px-5 py-3 text-[13px] text-muted-foreground">{inv.party_name}{inv.ordered_by ? <span className="block text-[12px]">ordered by {inv.ordered_by}</span> : null}</td>
                    <td className="num px-5 py-3 text-[13px] text-muted-foreground">{formatDate(inv.invoice_date)}</td>
                    <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(inv.total)}</td>
                    <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{balance ? inr(balance) : "—"}</td>
                    <td className="px-5 py-3"><StatusPill label={inv.status || "unpaid"} /></td>
                    <td className="px-5 py-3">{(() => { const st = sendState(inv); return st.key === "na" ? "—" : <StatusPill label={st.label} tone={st.tone} />; })()}</td>
                    <td className="px-3 py-1.5 text-right">
                      <Link to="/invoices/$invoiceId" params={{ invoiceId: inv.id }} className="inline-flex rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Open invoice">
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>
    </>
  );
}

/* ---------- New ---------- */

export const UNITS = ["sqft", "mtr", "pcs", "kg", "set"].map((v) => ({ value: v, label: v }));
export const GST_RATES = ["0", "5", "12", "18", "28"].map((v) => ({ value: v, label: `${v}%` }));
export const blankItem = () => ({ product_id: "", description: "", hsn_code: "", qty: 1, unit: "sqft", rate: "", gst_rate: 18 });

function NewInvoicePage() {
  const navigate = useNavigate();
  const { items: parties } = useCollection("Party", { limit: 1000, sort: "name" });
  const { items: products } = useCollection("Product", { limit: 1000, sort: "name" });
  const [partyId, setPartyId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [dueDate, setDueDate] = useState(todayISO());
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [taxMode, setTaxMode] = useState("intra");
  const [discountType, setDiscountType] = useState("amount");
  const [discountValue, setDiscountValue] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [discountBy, setDiscountBy] = useState("");
  const { items: staffList } = useCollection("Staff", { limit: 2000, sort: "name" });
  const [notes, setNotes] = useState("");
  const orderId = useRouterState({ select: (s) => s.location.search?.order });
  const fromParty = useRouterState({ select: (s) => s.location.search?.party });
  const proformaId = useRouterState({ select: (s) => s.location.search?.proforma });
  const [proforma, setProforma] = useState(null);
  useEffect(() => {
    if (!proformaId) return;
    base44.entities.Proforma.get(String(proformaId))
      .then((pf) => {
        if (pf.status === "converted") {
          toast.error(`${pf.proforma_number} is already invoiced as ${pf.invoice_number}`);
          return;
        }
        setProforma(pf);
        setPartyId(pf.party_id || "");
        setTaxMode(pf.tax_mode || "intra");
        if (pf.place_of_supply) setPlaceOfSupply(pf.place_of_supply);
        if (Number(pf.discount) > 0) {
          setDiscountType("amount");
          setDiscountValue(String(pf.discount));
          setDiscountReason("negotiation");
        }
        setNotes((n) => n || `Against proforma ${pf.proforma_number} of ${pf.proforma_date}.`);
        setItems((pf.items || []).map((l) => ({ ...blankItem(), ...l, qty: l.qty, rate: l.rate })));
      })
      .catch(() => toast.error("That proforma was not found"));
  }, [proformaId]);
  useEffect(() => {
    if (fromParty && !orderId) setPartyId(String(fromParty));
  }, [fromParty, orderId]);
  const [order, setOrder] = useState(null);
  useEffect(() => {
    if (!orderId) return;
    base44.entities.Order.get(orderId)
      .then((o) => {
        setOrder(o);
        setPartyId(o.party_id || "");
        setNotes((n) => n || `Against order ${o.order_number}${o.ordered_by_name ? `, given by ${o.ordered_by_name}` : ""}.`);
        if (o.agreed_discount_value) {
          setDiscountType(o.agreed_discount_type || "amount");
          setDiscountValue(String(o.agreed_discount_value));
          setDiscountReason(o.agreed_discount_reason || "negotiation");
        }
        setItems((rows) => (rows.length === 1 && !rows[0].description ? [{ ...rows[0], description: o.description.slice(0, 120), qty: 1, unit: "pcs", rate: o.estimated_value || "" }] : rows));
      })
      .catch(() => toast.error("That order was not found"));
  }, [orderId]);
  const [items, setItems] = useState([blankItem()]);
  const [saving, setSaving] = useState(false);

  const party = parties.find((p) => p.id === partyId);
  const subtotalNow = useMemo(() => computeTotals(items, 0, taxMode).subtotal, [items, taxMode]);
  const discount = discountAmount(discountType, discountValue, subtotalNow);
  const totals = useMemo(() => computeTotals(items, discount, taxMode), [items, discount, taxMode]);
  const updateItem = (index, patch) => setItems((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const pickProduct = (index, productId) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return updateItem(index, { product_id: "" });
    updateItem(index, {
      product_id: p.id,
      description: p.name,
      hsn_code: p.hsn_code || "",
      unit: p.unit || "sqft",
      rate: p.selling_price || "",
      gst_rate: Number(p.gst_rate ?? 18),
    });
  };

  const submit = async (e) => {
    e.preventDefault();
    const rows = items.filter((i) => i.description.trim() && Number(i.rate) > 0 && Number(i.qty) > 0);
    if (!rows.length) {
      toast.error("Add at least one line item with a description, quantity and rate");
      return;
    }
    if (discount > 0 && !discountReason) {
      toast.error("Pick a reason for the discount");
      return;
    }
    setSaving(true);
    let created;
    try {
      const existing = list(await base44.entities.Invoice.filter({}, { sort: "-created_date", limit: 5000 }));
      created = await base44.entities.Invoice.create({
        invoice_number: nextInvoiceNumber(existing.map((i) => i.invoice_number)),
        party_id: partyId,
        party_name: party?.name || "Walk-in customer",
        party_gstin: party?.gstin || "",
        party_address: [party?.billing_address, party?.city, party?.state, party?.pincode].filter(Boolean).join(", "),
        invoice_date: invoiceDate,
        due_date: dueDate,
        place_of_supply: placeOfSupply || party?.state || "",
        tax_mode: taxMode,
        items: rows.map((r) => ({ ...r, qty: Number(r.qty), rate: Number(r.rate), amount: lineAmount(r) })),
        subtotal: totals.subtotal,
        discount: discount || 0,
        ...(discount > 0
          ? { discount_type: discountType, discount_value: Number(discountValue) || 0, discount_pct: pctOf(discount, totals.subtotal), discount_reason: discountReason, discount_by: staffList.find((x) => x.id === discountBy)?.name || "Owner" }
          : {}),
        taxable_value: totals.taxable,
        cgst: totals.cgst,
        sgst: totals.sgst,
        igst: totals.igst,
        total: totals.total,
        paid_amount: 0,
        status: "unpaid",
        notes,
        ...(proforma ? { proforma_id: proforma.id, proforma_number: proforma.proforma_number } : {}),
        ...(order ? { order_id: order.id, order_number: order.order_number, ordered_by: order.ordered_by_name || "", ordered_by_phone: order.ordered_by_phone || "", received_via: order.received_via || "" } : {}),
      });
      if (discount > 0) {
        await base44.entities.Discount.create({
          kind: "invoice", invoice_id: created.id, invoice_number: created.invoice_number, party_id: created.party_id || "", party_name: created.party_name, date: created.invoice_date,
          amount: discount, base: totals.subtotal, percent: pctOf(discount, totals.subtotal), reason: discountReason, given_by: created.discount_by, status: "active",
        }).catch(() => {});
      }
      if (proforma) {
        await base44.entities.Proforma.update(proforma.id, { status: "converted", invoice_id: created.id, invoice_number: created.invoice_number }).catch(() => {});
      }
      if (order) {
        await base44.entities.Order.update(order.id, { status: "invoiced", invoice_id: created.id, invoice_number: created.invoice_number }).catch(() => {});
        const c = commissionFromOrder(order, created);
        if (c) await base44.entities.Commission.create(c).catch(() => {});
      }
    } catch {
      toast.error("Could not create this invoice");
      setSaving(false);
      return;
    }

    // Invoice is saved. Stock problems from here on are reported, never retried as a new invoice.
    for (const [productId, line] of groupByProduct(rows)) {
      try {
        const product = await base44.entities.Product.get(productId);
        await base44.entities.Product.update(productId, { stock_qty: (Number(product.stock_qty) || 0) - line.qty });
        await base44.entities.StockMovement.create({
          product_id: productId, product_name: product.name, type: "out", quantity: line.qty, unit: line.unit,
          reference: created.invoice_number, party_name: party?.name || "", date: invoiceDate,
        });
      } catch {
        toast.error("Invoice saved, but stock was not updated for one item. Check Stock.");
      }
    }
    toast.success(`Invoice ${created.invoice_number} created`);
    setSaving(false);
    navigate({ to: "/invoices/$invoiceId", params: { invoiceId: created.id }, search: fromParty ? { party: String(fromParty) } : {} });
  };

  return (
    <>
      <PageHeader
        eyebrow="Billing"
        title="New invoice"
        description={order ? `For order ${order.order_number} from ${order.party_name}, given by ${order.ordered_by_name || "—"}.` : "Pick a party, add the doors and windows supplied, and the tax is worked out for you."}
        actions={<Button variant="outline" className="gap-1.5" onClick={() => (fromParty ? navigate({ to: "/parties/$partyId", params: { partyId: String(fromParty) }, search: { tab: "documents" } }) : navigate({ to: "/invoices" }))}><ArrowLeft className="h-4 w-4" /> Back</Button>}
      />
      <form onSubmit={submit} className="space-y-6">
        <div className="panel p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Party"><Picker value={partyId} onChange={setPartyId} placeholder="Walk-in customer" options={parties.map((p) => ({ value: p.id, label: p.name }))} /></Field>
            <Field label="Invoice date"><Input id="inv-date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></Field>
            <Field label="Due date"><Input id="inv-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
            <Field label="Place of supply"><Input id="inv-pos" value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)} placeholder={party?.state || "State"} /></Field>
            <Field label="Tax type">
              <Picker value={taxMode} onChange={setTaxMode} options={[{ value: "intra", label: "Within state · CGST + SGST" }, { value: "inter", label: "Other state · IGST" }]} />
            </Field>
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 className="font-heading text-sm font-semibold tracking-tight">Line items</h2>
            <Button type="button" variant="outline" className="gap-1" onClick={() => setItems((r) => [...r, blankItem()])}><Plus className="h-4 w-4" /> Add row</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <th className="px-5 py-2.5 font-semibold">Item</th>
                  <th className="px-3 py-2.5 font-semibold">Description</th>
                  <th className="px-3 py-2.5 font-semibold">HSN</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                  <th className="px-3 py-2.5 font-semibold">Unit</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
                  <th className="px-3 py-2.5 font-semibold">GST</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((row, index) => (
                  <tr key={index}>
                    <td className="px-5 py-2.5"><Picker value={row.product_id} onChange={(v) => pickProduct(index, v)} placeholder="Pick item" className="w-[160px] text-[13px]" options={products.map((p) => ({ value: p.id, label: p.name }))} /></td>
                    <td className="px-3 py-2.5"><Input id={`li-desc-${index}`} value={row.description} onChange={(e) => updateItem(index, { description: e.target.value })} placeholder="Sliding window 4x5 ft" className="w-[190px]" /></td>
                    <td className="px-3 py-2.5"><Input id={`li-hsn-${index}`} value={row.hsn_code} onChange={(e) => updateItem(index, { hsn_code: e.target.value })} className="w-[90px]" /></td>
                    <td className="px-3 py-2.5"><Input id={`li-qty-${index}`} type="number" min="0" value={row.qty} onChange={(e) => updateItem(index, { qty: e.target.value })} className="w-[84px] text-right" /></td>
                    <td className="px-3 py-2.5"><Picker value={row.unit} onChange={(v) => updateItem(index, { unit: v })} options={UNITS} className="w-[90px]" /></td>
                    <td className="px-3 py-2.5"><Input id={`li-rate-${index}`} type="number" min="0" value={row.rate} onChange={(e) => updateItem(index, { rate: e.target.value })} className="w-[104px] text-right" /></td>
                    <td className="px-3 py-2.5"><Picker value={String(row.gst_rate)} onChange={(v) => updateItem(index, { gst_rate: Number(v) })} options={GST_RATES} className="w-[84px]" /></td>
                    <td className="num px-3 py-2.5 text-right text-[13px] font-semibold">{inr(lineAmount(row), 2)}</td>
                    <td className="px-3 py-2.5">
                      <button type="button" onClick={() => setItems((rows) => (rows.length === 1 ? [blankItem()] : rows.filter((_, i) => i !== index)))} aria-label="Remove row" className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                        <Trash2 className="h-4 w-4" strokeWidth={1.7} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="panel p-5 lg:col-span-3">
            <Field label="Notes on this invoice"><Textarea id="inv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Site address, delivery instructions, warranty terms…" /></Field>
          </div>
          <div className="panel p-5 lg:col-span-2">
            <div className="space-y-2.5 text-[14px]">
              <Row label="Subtotal" value={inr(totals.subtotal, 2)} />
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Discount</span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-flex overflow-hidden rounded-md border border-input text-[12px]">
                    {[["amount", "₹"], ["pct", "%"]].map(([v, l]) => (
                      <button key={v} type="button" aria-pressed={discountType === v} onClick={() => setDiscountType(v)} className={`h-9 w-9 ${discountType === v ? "bg-ink text-paper" : "bg-card hover:bg-muted"}`}>{l}</button>
                    ))}
                  </span>
                  <Input id="inv-discount" type="number" min="0" step="any" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="h-9 w-28 text-right" />
                </span>
              </div>
              {discount > 0 ? (
                <div className="space-y-2 rounded-md bg-muted/60 p-2.5">
                  <p className="text-[12px] text-muted-foreground">−{inr(discount, 2)} · {pctOf(discount, totals.subtotal)}% of subtotal</p>
                  <Picker id="inv-disc-reason" value={discountReason} onChange={setDiscountReason} placeholder="Why this discount?" options={DISCOUNT_REASONS.filter((r) => r.value !== "settlement")} className="w-full text-[13px]" />
                  <Picker id="inv-disc-by" value={discountBy} onChange={setDiscountBy} placeholder="Given by: Owner" options={staffList.filter((x) => x.status !== "inactive").map((x) => ({ value: x.id, label: x.name }))} className="w-full text-[13px]" />
                </div>
              ) : null}
              <Row label="Taxable value" value={inr(totals.taxable, 2)} />
              {taxMode === "intra" ? (
                <>
                  <Row label="CGST" value={inr(totals.cgst, 2)} />
                  <Row label="SGST" value={inr(totals.sgst, 2)} />
                </>
              ) : (
                <Row label="IGST" value={inr(totals.igst, 2)} />
              )}
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <span className="font-heading text-sm font-semibold">Total (rounded)</span>
                <span className="num font-display text-3xl">{inr(totals.total)}</span>
              </div>
            </div>
            <Button type="submit" className="mt-5 w-full" disabled={saving}>{saving ? "Creating invoice…" : "Create invoice"}</Button>
          </div>
        </div>
      </form>
    </>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="num font-medium">{value}</span>
    </div>
  );
}

/* ---------- Detail ---------- */

function InvoiceDetailPage() {
  const { invoiceId } = InvoiceDetailRoute.useParams();
  const backParty = useRouterState({ select: (s) => s.location.search?.party });
  const backTab = useRouterState({ select: (s) => s.location.search?.ptab }) || "documents";
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [payOpen, setPayOpen] = useState(false);
  const [markOpen, setMarkOpen] = useState(false);
  const [unmarkOpen, setUnmarkOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    base44.entities.Invoice.get(invoiceId)
      .then((inv) => alive && setInvoice(inv))
      .catch(() => alive && setInvoice(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [invoiceId, version]);

  const { items: payments, reload: reloadPayments } = useCollection("Payment", { query: { invoice_id: invoiceId }, sort: "-date" });
  const { items: creditNotes } = useCollection("CreditNote", { query: { invoice_id: invoiceId }, sort: "-date" });
  const { items: challans } = useCollection("DeliveryChallan", { query: { invoice_id: invoiceId }, sort: "-challan_date" });
  const commission = useCollection("Commission", { query: { invoice_id: invoiceId }, limit: 1 }).items[0];
  const commissionPays = useCollection("CommissionPayment", { query: { commission_id: commission?.id || "-" }, limit: 500 }).items;
  const [partyPhone, setPartyPhone] = useState("");
  const [partyEmail, setPartyEmail] = useState("");
  useEffect(() => {
    if (invoice?.party_id)
      base44.entities.Party.get(invoice.party_id)
        .then((p) => {
          setPartyPhone(invoice.ordered_by_phone || p.phone || "");
          setPartyEmail(p.email || "");
        })
        .catch(() => {});
  }, [invoice?.party_id, invoice?.ordered_by_phone]);
  const refresh = () => {
    load();
    reloadPayments();
  };

  if (loading && !invoice) return <p className="py-20 text-center text-xs text-muted-foreground">Loading invoice…</p>;
  if (!invoice) {
    return (
      <div className="py-20 text-center">
        <p className="font-heading text-lg">Invoice not found</p>
        <Button asChild variant="outline" className="mt-5"><Link to="/invoices">Back to invoices</Link></Button>
      </div>
    );
  }

  const cancelled = invoice.status === "cancelled";
  const balance = invoiceBalance(invoice);
  const canUnmark = !cancelled && balance <= 0 && undoable(payments).length > 0;

  const cancelInvoice = async () => {
    setBusy(true);
    try {
      const fresh = await base44.entities.Invoice.get(invoice.id);
      const liveNotes = list(await base44.entities.CreditNote.filter({ invoice_id: invoice.id }, { limit: 500 })).filter((c) => c.status !== "cancelled");
      if (liveNotes.length) {
        toast.error(`Cancel credit note ${liveNotes.map((c) => c.note_number).join(", ")} first. It was made against this invoice.`);
        setCancelOpen(false);
        return;
      }
      if (fresh.status !== "cancelled") {
        await base44.entities.Invoice.update(invoice.id, { status: "cancelled" });
        for (const [productId, line] of groupByProduct(fresh.items || [])) {
          const product = await base44.entities.Product.get(productId);
          await base44.entities.Product.update(productId, { stock_qty: (Number(product.stock_qty) || 0) + line.qty });
          await base44.entities.StockMovement.create({
            product_id: productId, product_name: product.name, type: "in", quantity: line.qty, unit: line.unit,
            reference: `${fresh.invoice_number} cancelled`, party_name: fresh.party_name, date: todayISO(),
          });
        }
        toast.success("Invoice cancelled and stock returned");
      }
      setCancelOpen(false);
    } catch {
      toast.error("Cancellation incomplete. Check the stock register.");
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          eyebrow="Billing"
          title={invoice.invoice_number || "Invoice"}
          description={`${invoice.party_name} · ${formatDate(invoice.invoice_date)}`}
          actions={
            <>
              {backParty ? (
                <Button asChild variant="outline" className="gap-1.5"><Link to="/parties/$partyId" params={{ partyId: String(backParty) }} search={{ tab: backTab }}><ArrowLeft className="h-4 w-4" /> {invoice.party_name || "Party"}</Link></Button>
              ) : (
                <Button asChild variant="outline" className="gap-1.5"><Link to="/invoices"><ArrowLeft className="h-4 w-4" /> All invoices</Link></Button>
              )}
              <Button variant="outline" className="gap-1.5" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
              {!cancelled ? <Button asChild variant="outline" className="gap-1.5"><Link to="/challans/new" search={{ invoice: invoice.id }}><Truck className="h-4 w-4" /> Challan</Link></Button> : null}
              {!cancelled ? <Button asChild variant="outline" className="gap-1.5"><Link to="/credit-notes/new" search={{ invoice: invoice.id }}><FileMinus className="h-4 w-4" /> Credit note</Link></Button> : null}
              {balance > 0 ? <Button variant="outline" className="gap-1.5" onClick={() => setPayOpen(true)}><IndianRupee className="h-4 w-4" /> Record payment</Button> : null}
              {balance > 0 ? <Button className="gap-1.5" onClick={() => setMarkOpen(true)}><CircleCheck className="h-4 w-4" /> Mark as paid</Button> : null}
              {canUnmark ? <Button variant="outline" className="gap-1.5" onClick={() => setUnmarkOpen(true)}><Undo2 className="h-4 w-4" /> Mark as unpaid</Button> : null}
            </>
          }
        />
      </div>

      <div className="panel mx-auto max-w-3xl p-6 sm:p-9">
        {cancelled ? <p className="mb-5 rounded-lg bg-muted px-3 py-2 text-center text-[13px] font-semibold">Cancelled. Stock has been returned.</p> : null}
        <div className="flex flex-wrap items-start justify-between gap-6 border-b border-border pb-6">
          <CompanyHead />
          <div className="text-right">
            <p className="eyebrow">Tax invoice</p>
            <p className="num mt-1 text-sm font-semibold">{invoice.invoice_number}</p>
            <div className="mt-2 flex justify-end"><StatusPill label={invoice.status || "unpaid"} /></div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 py-6 sm:grid-cols-2">
          <div>
            <p className="eyebrow">Billed to</p>
            <p className="mt-2 text-sm font-semibold">{invoice.party_name}</p>
            {invoice.party_address ? <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-muted-foreground">{invoice.party_address}</p> : null}
            {invoice.party_gstin ? <p className="num mt-1 text-[12px] uppercase text-muted-foreground">GSTIN {invoice.party_gstin}</p> : null}
          </div>
          <div className="space-y-1.5 text-[13px] sm:text-right">
            <Meta label="Invoice date" value={formatDate(invoice.invoice_date)} />
            <Meta label="Due date" value={formatDate(invoice.due_date)} />
            <Meta label="Place of supply" value={invoice.place_of_supply || "—"} />
            {invoice.eway_bill_number ? <Meta label="E-way bill" value={invoice.eway_bill_number} /> : null}
            {invoice.proforma_number ? <Meta label="Proforma" value={invoice.proforma_number} /> : null}
            {invoice.order_number ? <Meta label="Order" value={`${invoice.order_number}${invoice.ordered_by ? ` · ${invoice.ordered_by}` : ""}`} /> : null}
            {commission ? <Meta label="Commission" value={`${commission.referrer_name} · ${termsText(commission)} · ${inr(commissionFor(commission, invoice, commissionPays).full)}`} /> : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="py-2.5 pr-3 font-semibold">Description</th>
                <th className="px-2 py-2.5 font-semibold">HSN</th>
                <th className="px-2 py-2.5 text-right font-semibold">Qty</th>
                <th className="px-2 py-2.5 text-right font-semibold">Rate</th>
                <th className="px-2 py-2.5 text-right font-semibold">GST</th>
                <th className="py-2.5 pl-3 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(invoice.items || []).map((item, i) => (
                <tr key={i}>
                  <td className="py-3 pr-3 text-[13px] font-medium">{item.description}</td>
                  <td className="num px-2 py-3 text-[12px] text-muted-foreground">{item.hsn_code || "—"}</td>
                  <td className="num px-2 py-3 text-right text-[13px]">{item.qty} {item.unit}</td>
                  <td className="num px-2 py-3 text-right text-[13px]">{inr(item.rate, 2)}</td>
                  <td className="num px-2 py-3 text-right text-[12px] text-muted-foreground">{item.gst_rate}%</td>
                  <td className="num py-3 pl-3 text-right text-[13px] font-semibold">{inr(item.amount, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 flex justify-end">
          <div className="w-full max-w-[300px] space-y-2 text-[13px]">
            <Row label="Subtotal" value={inr(invoice.subtotal, 2)} />
            {Number(invoice.discount) > 0 ? <Row label={`Discount${invoice.discount_pct ? ` (${invoice.discount_pct}%)` : ""}`} value={`−${inr(invoice.discount, 2)}`} /> : null}
            {Number(invoice.discount) > 0 && invoice.discount_reason ? <p className="text-right text-[11px] text-muted-foreground print:hidden">{reasonLabel(invoice.discount_reason)} · given by {invoice.discount_by || "Owner"}</p> : null}
            <Row label="Taxable value" value={inr(invoice.taxable_value ?? invoice.subtotal, 2)} />
            {Number(invoice.cgst) > 0 ? (
              <>
                <Row label="CGST" value={inr(invoice.cgst, 2)} />
                <Row label="SGST" value={inr(invoice.sgst, 2)} />
              </>
            ) : null}
            {Number(invoice.igst) > 0 ? <Row label="IGST" value={inr(invoice.igst, 2)} /> : null}
            <div className="flex items-baseline justify-between border-t border-border pt-2.5">
              <span className="font-heading text-sm font-semibold">Total</span>
              <span className="num font-display text-2xl">{inr(invoice.total)}</span>
            </div>
            <Row label="Paid" value={inr(invoice.paid_amount)} />
            {Number(invoice.settled_discount) > 0 ? <Row label="Settled as discount" value={`−${inr(invoice.settled_discount, 2)}`} /> : null}
            {Number(invoice.credited_amount) > 0 ? <Row label="Credit notes" value={`−${inr(invoice.credited_amount, 2)}`} /> : null}
            <div className="flex justify-between font-semibold">
              <span>Balance</span>
              <span className={`num ${balance ? "text-clay" : ""}`}>{inr(balance)}</span>
            </div>
          </div>
        </div>
        {invoice.notes ? <p className="mt-6 border-t border-border pt-4 text-[13px] leading-relaxed text-muted-foreground">{invoice.notes}</p> : null}
        <CompanyFoot />
      </div>

      <div className="mx-auto mt-6 max-w-3xl print:hidden">
        <TableCard title="Payments" subtitle={payments.length ? `${payments.length} recorded` : "Nothing received yet"}>
          {payments.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted-foreground">No payments recorded for this invoice.</p>
          ) : (
            <table className="w-full min-w-[460px] text-left">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <th className="px-5 py-2.5 font-semibold">Date</th>
                  <th className="px-5 py-2.5 font-semibold">Mode</th>
                  <th className="px-5 py-2.5 font-semibold">Reference</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="num px-5 py-2.5 text-[13px]">{formatDate(p.date)}</td>
                    <td className="px-5 py-2.5"><StatusPill label={p.mode} tone="blue" /></td>
                    <td className="px-5 py-2.5 text-[12px] text-muted-foreground">{p.reference || "—"}</td>
                    <td className="num px-5 py-2.5 text-right text-[13px] font-semibold">{inr(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TableCard>
        {creditNotes.length || challans.length ? (
          <div className="mt-6">
            <TableCard title="Linked documents">
              <ul className="divide-y divide-border border-t border-border">
                {creditNotes.map((c) => (
                  <li key={c.id}><Link to="/credit-notes/$docId" params={{ docId: c.id }} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px] hover:bg-muted/40"><span><span className="font-semibold">{c.note_number}</span><span className="ml-2 text-muted-foreground">Credit note · {formatDate(c.date)}</span></span><span className="flex items-center gap-3"><span className="num">−{inr(c.total)}</span><StatusPill label={c.status} /></span></Link></li>
                ))}
                {challans.map((d) => (
                  <li key={d.id}><Link to="/challans/$docId" params={{ docId: d.id }} className="flex items-center justify-between gap-3 px-5 py-3 text-[13px] hover:bg-muted/40"><span><span className="font-semibold">{d.challan_number}</span><span className="ml-2 text-muted-foreground">Delivery challan · {formatDate(d.challan_date)}</span></span><StatusPill label={d.status} /></Link></li>
                ))}
              </ul>
            </TableCard>
          </div>
        ) : null}
        {!cancelled ? (
          <div className="mt-6 flex justify-end">
            <Button variant="outline" className="gap-1.5" onClick={() => setCancelOpen(true)}><Ban className="h-4 w-4" /> Cancel invoice</Button>
          </div>
        ) : null}
      </div>

      {!cancelled ? <SendPanel invoice={invoice} balance={balance} partyPhone={partyPhone} partyEmail={partyEmail} onChanged={refresh} /> : null}
      {!cancelled ? <PaymentLinkPanel invoice={invoice} balance={balance} partyPhone={partyPhone} onPaid={refresh} /> : null}
      <MarkPaidDialog open={markOpen} onOpenChange={setMarkOpen} invoice={invoice} onSaved={refresh} />
      <MarkUnpaidDialog open={unmarkOpen} onOpenChange={setUnmarkOpen} invoice={invoice} payments={payments} onSaved={refresh} />
      <PaymentDialog open={payOpen} onOpenChange={setPayOpen} invoice={invoice} onSaved={refresh} />
      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {invoice.invoice_number}?</AlertDialogTitle>
            <AlertDialogDescription>The items go back into stock and the invoice drops out of your totals. Its number is kept, and recorded payments stay in the ledger.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep invoice</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); cancelInvoice(); }} disabled={busy} className="bg-destructive text-destructive-foreground">
              {busy ? "Cancelling…" : "Cancel invoice"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Meta({ label, value }) {
  return (
    <div className="flex justify-between gap-6 sm:justify-end">
      <span className="text-muted-foreground">{label}</span>
      <span className="num font-medium">{value}</span>
    </div>
  );
}

/* ---------- Sent to client ---------- */

function SendPanel({ invoice, balance, partyPhone, partyEmail, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState("");
  const st = sendState(invoice);
  const sends = invoice.sends || [];
  const openLink = useCollection("PaymentLink", { query: { invoice_id: invoice.id, status: "created" }, limit: 1 }).items[0];
  const text = waText({ inv: invoice, balance, link: openLink?.url });
  const phone = String(partyPhone || "").replace(/\D/g, "").slice(-10);
  const record = async (via, to) => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      await base44.entities.Invoice.update(invoice.id, { sent_at: invoice.sent_at || now, sent_via: invoice.sent_via || via, last_sent_at: now, sends: [...sends, { at: now, via, to: to || "" }] });
      toast.success(`Marked sent by ${sendViaLabel(via)}`);
      setManual("");
      onChanged?.();
    } catch {
      toast.error("Could not save");
    } finally {
      setBusy(false);
    }
  };
  const undo = async () => {
    await base44.entities.Invoice.update(invoice.id, { sent_at: "", sent_via: "", last_sent_at: "", sends: [] });
    toast.success("Marked not sent");
    onChanged?.();
  };
  const subject = `Invoice ${invoice.invoice_number} from LeCasa`;
  return (
    <div className="panel mx-auto mt-5 max-w-3xl p-5 print:hidden">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-sm font-semibold">Sent to client?</h2>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {st.key === "sent" ? `Yes. First sent ${new Date(invoice.sent_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} by ${sendViaLabel(invoice.sent_via)}.` : "Not yet. Send it now so the client has it on record."}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">To attach the PDF, tap Print and choose Save as PDF, then share that file.</p>
        </div>
        <StatusPill label={st.label} tone={st.tone} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild className="gap-1.5" onClick={() => record("whatsapp", phone)}>
          <a href={`https://wa.me/${phone ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp{phone ? ` ${phone}` : ""}</a>
        </Button>
        <Button asChild variant="outline" className="gap-1.5" onClick={() => record("email", partyEmail)}>
          <a href={`mailto:${partyEmail || ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`}><Mail className="h-4 w-4" /> Email{partyEmail ? ` ${partyEmail}` : ""}</a>
        </Button>
        <select aria-label="Mark sent another way" value={manual} disabled={busy} onChange={(e) => e.target.value && record(e.target.value)} className="min-h-[40px] rounded-md border border-input bg-card px-2 text-[13px]">
          <option value="">Mark sent another way…</option>
          {SEND_VIA.filter((v) => !["whatsapp", "email"].includes(v.value)).map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
        </select>
      </div>
      {sends.length ? (
        <ul className="mt-4 space-y-1 border-t border-border pt-3 text-[12px] text-muted-foreground">
          {sends.map((x, i) => (
            <li key={i} className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-emerald-600" /> {new Date(x.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · {sendViaLabel(x.via)}{x.to ? ` · ${x.to}` : ""}</li>
          ))}
          <li><button type="button" onClick={undo} className="text-[12px] underline">Mark as not sent</button></li>
        </ul>
      ) : null}
    </div>
  );
}
