// Stock, E-Way Bills and Expenses.
import { useMemo, useState } from "react";
import { Plus, Boxes, Pencil, ArrowLeftRight, Route as RouteIcon, Info, Tags, Receipt } from "lucide-react";
import { toast } from "sonner";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import DeleteButton from "@/components/common/DeleteButton";
import ProductDialog from "@/components/products/ProductDialog";
import StockDialog from "@/components/products/StockDialog";
import EwayBillDialog from "@/components/eway/EwayBillDialog";
import ExpenseDialog from "@/components/expenses/ExpenseDialog";
import ExpenseCategoryDialog from "@/components/expenses/ExpenseCategoryDialog";
import { ExpenseFilters, ExpenseSummary } from "@/components/expenses/ExpenseParts";
import useCollection from "@/hooks/useCollection";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { currentMonth, formatDate, inr, num, todayISO } from "@/lib/format";
import { exportExpensesCsv, exportExpensesPdf, groupByCategory } from "@/lib/expenseExport";

export const StockRoute = page("/stock", StockPage);
export const EwayRoute = page("/eway-bills", EwayBillsPage);
export const ExpensesRoute = page("/expenses", ExpensesPage);

const iconBtn = "rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
const th = "px-5 py-2.5 font-semibold";

/* ---------- Stock ---------- */

function StockPage() {
  const { items, loading, reload } = useCollection("Product", { limit: 1000, sort: "name" });
  const { items: movements, reload: reloadMovements } = useCollection("StockMovement", { limit: 15 });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [stockItem, setStockItem] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((p) => [p.name, p.sku, p.category].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [items, search]);
  const stockValue = items.reduce((sum, p) => sum + (Number(p.stock_qty) || 0) * (Number(p.purchase_price) || 0), 0);
  const lowStock = items.filter((p) => Number(p.min_stock) > 0 && Number(p.stock_qty) <= Number(p.min_stock));
  const refreshAll = () => {
    reload();
    reloadMovements();
  };
  const add = () => {
    setEditing(null);
    setOpen(true);
  };

  return (
    <>
      <PageHeader eyebrow="Inventory" title="Stock" description="Profiles, glass, hardware and finished units held in the godown." actions={<Button className="gap-1.5" onClick={add}><Plus className="h-4 w-4" /> Add item</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div><p className="eyebrow">Items</p><p className="num font-display text-3xl">{items.length}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Stock value</p><p className="num font-display text-3xl">{inr(stockValue)}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">At or below reorder</p><p className={`num font-display text-3xl ${lowStock.length ? "text-clay" : ""}`}>{lowStock.length}</p></div>
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={search} onChange={setSearch} placeholder="Search items" /></div>
      </div>
      <TableCard>
        {loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading stock…</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Boxes} title={items.length ? "No items match your search" : "No stock items yet"} description={items.length ? "Try a different name or SKU." : "Add the profiles, glass and hardware you buy and sell."} action={!items.length ? <Button onClick={add}>Add item</Button> : null} />
        ) : (
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className={th}>Item</th>
                <th className={`hidden sm:table-cell ${th}`}>Category</th>
                <th className={`${th} text-right`}>In hand</th>
                <th className={`${th} text-right`}>Selling</th>
                <th className={`hidden lg:table-cell ${th} text-right`}>GST</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p) => {
                const qty = Number(p.stock_qty) || 0;
                const low = Number(p.min_stock) > 0 && qty <= Number(p.min_stock);
                return (
                  <tr key={p.id} className="hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <p className="text-[13px] font-semibold">{p.name}</p>
                      <p className="num mt-0.5 text-[12px] text-muted-foreground">{p.sku ? `${p.sku} · ` : ""}{p.location || "—"}</p>
                    </td>
                    <td className="hidden px-5 py-3 sm:table-cell"><StatusPill label={p.category} tone="gray" /></td>
                    <td className="px-5 py-3 text-right">
                      <span className={`num text-[13px] font-semibold ${qty < 0 || low ? "text-clay" : ""}`}>{num(qty)}</span>
                      <span className="ml-1 text-[12px] text-muted-foreground">{p.unit || ""}</span>
                      {qty < 0 ? <p className="text-[11.5px] font-medium text-clay">oversold</p> : low ? <p className="text-[11.5px] font-medium text-clay">reorder</p> : null}
                    </td>
                    <td className="num px-5 py-3 text-right text-[13px]">{p.selling_price ? inr(p.selling_price, 2) : "—"}</td>
                    <td className="num hidden px-5 py-3 text-right text-[13px] text-muted-foreground lg:table-cell">{`${Number(p.gst_rate) || 0}%`}</td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => setStockItem(p)} aria-label="Update stock" title="Update stock" className={iconBtn}><ArrowLeftRight className="h-4 w-4" strokeWidth={1.7} /></button>
                        <button type="button" onClick={() => { setEditing(p); setOpen(true); }} aria-label="Edit item" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                        <DeleteButton entity="Product" id={p.id} label="item" onDeleted={refreshAll} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>
      <div className="mt-6">
        <TableCard title="Recent movements" subtitle="Stock in, out and corrections">
          {movements.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-muted-foreground">No stock movements recorded yet. Invoices and stock updates appear here.</p>
          ) : (
            <table className="w-full min-w-[520px] text-left">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <th className={th}>Item</th>
                  <th className={th}>Type</th>
                  <th className={`${th} text-right`}>Qty</th>
                  <th className={`hidden sm:table-cell ${th}`}>Reference</th>
                  <th className={`${th} text-right`}>Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-2.5 text-[13px] font-medium">{m.product_name}</td>
                    <td className="px-5 py-2.5"><StatusPill label={m.type} /></td>
                    <td className="num px-5 py-2.5 text-right text-[13px]">{m.type === "out" ? "−" : m.type === "in" ? "+" : "="}{num(m.quantity)} {m.unit || ""}</td>
                    <td className="hidden px-5 py-2.5 text-[12px] text-muted-foreground sm:table-cell">{m.reference || m.party_name || "—"}</td>
                    <td className="num px-5 py-2.5 text-right text-[12px] text-muted-foreground">{formatDate(m.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TableCard>
      </div>
      <ProductDialog open={open} onOpenChange={setOpen} record={editing} onSaved={refreshAll} />
      <StockDialog open={!!stockItem} onOpenChange={(v) => !v && setStockItem(null)} product={stockItem} onSaved={refreshAll} />
    </>
  );
}

/* ---------- E-Way Bills ---------- */

function effectiveStatus(bill) {
  if (bill.status === "cancelled") return "cancelled";
  if (bill.valid_until && bill.valid_until < todayISO()) return "expired";
  return "active";
}

function EwayBillsPage() {
  const { items, loading, reload } = useCollection("EWayBill", { sort: "-generated_date", limit: 1000 });
  const { items: allInvoices } = useCollection("Invoice", { sort: "-created_date", limit: 1000 });
  const invoices = allInvoices.filter((i) => i.status !== "cancelled");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((b) => [b.ewb_number, b.invoice_number, b.party_name, b.vehicle_number].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [items, search]);
  const active = items.filter((b) => effectiveStatus(b) === "active").length;
  const expired = items.filter((b) => effectiveStatus(b) === "expired").length;
  const add = () => {
    setEditing(null);
    setOpen(true);
  };
  const cancelBill = async (bill) => {
    try {
      await base44.entities.EWayBill.update(bill.id, { status: "cancelled" });
      if (bill.invoice_id) await base44.entities.Invoice.update(bill.invoice_id, { eway_bill_number: "" }).catch(() => {});
      toast.success("E-way bill marked cancelled");
      reload();
    } catch {
      toast.error("Could not update this bill");
    }
  };

  return (
    <>
      <PageHeader eyebrow="Dispatch" title="E-Way Bills" description="Track every bill generated for goods moving out of the factory." actions={<Button className="gap-1.5" onClick={add}><Plus className="h-4 w-4" /> New e-way bill</Button>} />
      <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-border bg-card px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-clay" strokeWidth={1.7} />
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Record the bill number the GST portal issues, with the vehicle and distance, and this register keeps validity in check. Validity runs one day per 200 km from generation. Filing straight to the portal needs a GSP account.
        </p>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div><p className="eyebrow">Active</p><p className="num font-display text-3xl">{active}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Expired</p><p className={`num font-display text-3xl ${expired ? "text-clay" : ""}`}>{expired}</p></div>
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={search} onChange={setSearch} placeholder="Search bills" /></div>
      </div>
      <TableCard>
        {loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading e-way bills…</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={RouteIcon} title={items.length ? "No bills match your search" : "No e-way bills yet"} description={items.length ? "Try a bill number, invoice or vehicle." : "Add the bill generated for a dispatch and it shows here with its validity."} action={!items.length ? <Button onClick={add}>New e-way bill</Button> : null} />
        ) : (
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className={th}>E-way bill</th>
                <th className={th}>Party</th>
                <th className={`hidden md:table-cell ${th}`}>Vehicle</th>
                <th className={`hidden lg:table-cell ${th} text-right`}>Distance</th>
                <th className={`${th} text-right`}>Value</th>
                <th className={th}>Valid until</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((bill) => {
                const status = effectiveStatus(bill);
                return (
                  <tr key={bill.id} className="hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <p className="num text-[13px] font-semibold">{bill.ewb_number}</p>
                      <p className="num mt-0.5 text-[12px] text-muted-foreground">{bill.invoice_number || "No invoice linked"}</p>
                    </td>
                    <td className="px-5 py-3 text-[13px] text-muted-foreground">{bill.party_name || "—"}</td>
                    <td className="num hidden px-5 py-3 text-[13px] uppercase text-muted-foreground md:table-cell">{bill.vehicle_number || "—"}</td>
                    <td className="num hidden px-5 py-3 text-right text-[13px] text-muted-foreground lg:table-cell">{bill.distance_km ? `${num(bill.distance_km)} km` : "—"}</td>
                    <td className="num px-5 py-3 text-right text-[13px] font-medium">{bill.goods_value ? inr(bill.goods_value) : "—"}</td>
                    <td className="num px-5 py-3 text-[13px] text-muted-foreground">{formatDate(bill.valid_until)}</td>
                    <td className="px-5 py-3"><StatusPill label={status} /></td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => { setEditing(bill); setOpen(true); }} aria-label="Edit e-way bill" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                        {status !== "cancelled" ? (
                          <button type="button" onClick={() => cancelBill(bill)} className="rounded-md px-2 py-2 text-[12px] font-semibold text-muted-foreground hover:bg-muted hover:text-foreground">Cancel</button>
                        ) : null}
                        <DeleteButton entity="EWayBill" id={bill.id} label="e-way bill" onDeleted={() => {
                          if (bill.invoice_id) base44.entities.Invoice.update(bill.invoice_id, { eway_bill_number: "" }).catch(() => {});
                          reload();
                        }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>
      <EwayBillDialog open={open} onOpenChange={setOpen} invoices={invoices} record={editing} onSaved={reload} />
    </>
  );
}

/* ---------- Expenses ---------- */

const LIMIT = 5000;

function ExpensesPage() {
  const [from, setFrom] = useState(`${currentMonth()}-01`);
  const [to, setTo] = useState(todayISO());
  const [categoryId, setCategoryId] = useState("all");
  const [open, setOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const { items: categories, reload: reloadCategories } = useCollection("ExpenseCategory", { sort: "name", limit: 500 });

  const query = useMemo(() => {
    const next = {};
    if (from || to) {
      next.date = {};
      if (from) next.date.$gte = from;
      if (to) next.date.$lte = to;
    }
    if (categoryId !== "all") next.category_id = categoryId;
    return next;
  }, [from, to, categoryId]);

  const { items, loading, reload } = useCollection("Expense", { query, sort: "-date", limit: LIMIT });
  const groups = useMemo(() => groupByCategory(items), [items]);
  const grandTotal = groups.reduce((sum, group) => sum + group.total, 0);
  const categoryLabel = categoryId === "all" ? "" : categories.find((c) => c.id === categoryId)?.name || "";
  const add = () => {
    setEditing(null);
    setOpen(true);
  };
  const exportWith = (fn) => () => {
    if (!items.length) return toast.error("Nothing to export in this range");
    fn(items, { from, to, categoryLabel });
  };

  return (
    <>
      <PageHeader
        eyebrow="Costs"
        title="Expenses"
        description="Every rupee spent at the factory, filed under a category and totalled for the period you pick."
        actions={
          <>
            <Button variant="outline" className="gap-1.5" onClick={() => setCategoryOpen(true)}><Tags className="h-4 w-4" /> Categories</Button>
            <Button className="gap-1.5" onClick={add}><Plus className="h-4 w-4" /> Add expense</Button>
          </>
        }
      />
      <ExpenseFilters from={from} to={to} onFrom={setFrom} onTo={setTo} categoryId={categoryId} onCategory={setCategoryId} categories={categories} onExportPdf={exportWith(exportExpensesPdf)} onExportCsv={exportWith(exportExpensesCsv)} exportDisabled={loading || !items.length} />
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div><p className="eyebrow">Grand total</p><p className="num font-display text-3xl">{inr(grandTotal)}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Entries</p><p className="num font-display text-3xl">{items.length}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Categories used</p><p className="num font-display text-3xl">{groups.length}</p></div>
      </div>
      <ExpenseSummary groups={groups} grandTotal={grandTotal} entries={items.length} />
      <div className="mt-6">
        <TableCard title="Expense entries" subtitle={`${formatDate(from)} to ${formatDate(to)}${categoryLabel ? ` · ${categoryLabel}` : ""}`}>
          {loading ? (
            <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading expenses…</p>
          ) : items.length === 0 ? (
            <EmptyState icon={Receipt} title="No expenses in this range" description="Change the dates, or add the first expense for this period." action={<Button onClick={add}>Add expense</Button>} />
          ) : (
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <th className={th}>Date</th>
                  <th className={th}>Expense</th>
                  <th className={th}>Category</th>
                  <th className={`hidden md:table-cell ${th}`}>Mode</th>
                  <th className={`${th} text-right`}>Amount</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((expense) => (
                  <tr key={expense.id} className="hover:bg-muted/40">
                    <td className="num px-5 py-3 text-[13px] text-muted-foreground">{formatDate(expense.date)}</td>
                    <td className="px-5 py-3">
                      <p className="text-[13px] font-medium">{expense.description}</p>
                      {expense.paid_to ? <p className="mt-0.5 text-[12px] text-muted-foreground">Paid to {expense.paid_to}</p> : null}
                    </td>
                    <td className="px-5 py-3"><StatusPill label={expense.category_name || "Uncategorised"} tone="gray" /></td>
                    <td className="hidden px-5 py-3 text-[13px] capitalize text-muted-foreground md:table-cell">{expense.mode || "—"}</td>
                    <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(expense.amount, 2)}</td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center justify-end">
                        <button type="button" onClick={() => { setEditing(expense); setOpen(true); }} aria-label="Edit expense" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                        <DeleteButton entity="Expense" id={expense.id} label="expense" onDeleted={reload} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </TableCard>
      </div>
      <ExpenseDialog open={open} onOpenChange={setOpen} record={editing} categories={categories} defaultCategoryId={categoryId !== "all" ? categoryId : undefined} onSaved={reload} />
      <ExpenseCategoryDialog open={categoryOpen} onOpenChange={setCategoryOpen} categories={categories} onChanged={reloadCategories} />
    </>
  );
}
