// Parties and Suppliers: two lists with the same shape.
import { useMemo, useState } from "react";
import { Plus, Users, Truck, Pencil } from "lucide-react";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import DeleteButton from "@/components/common/DeleteButton";
import PartyDialog from "@/components/parties/PartyDialog";
import SupplierDialog from "@/components/suppliers/SupplierDialog";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { inr } from "@/lib/format";

export const PartiesRoute = page("/parties", PartiesPage);
export const SuppliersRoute = page("/suppliers", SuppliersPage);

const iconBtn = "rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";

function useList(entity, fields) {
  const { items, loading, reload } = useCollection(entity, { limit: 1000, sort: "name" });
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((r) => fields.map((f) => r[f]).filter(Boolean).join(" ").toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search]);
  return { items, loading, reload, search, setSearch, filtered };
}

function Counts({ items, extra }) {
  return (
    <>
      <div>
        <p className="eyebrow">Total</p>
        <p className="num font-display text-3xl">{items.length}</p>
      </div>
      <div className="h-8 w-px bg-border" />
      <div>
        <p className="eyebrow">Active</p>
        <p className="num font-display text-3xl">{items.filter((p) => p.status !== "inactive").length}</p>
      </div>
      {extra}
    </>
  );
}

function PartiesPage() {
  const list = useList("Party", ["name", "contact_person", "phone", "gstin", "city"]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const add = () => {
    setEditing(null);
    setOpen(true);
  };

  return (
    <>
      <PageHeader eyebrow="Sales" title="Parties" description="Builders, dealers and homeowners you bill for doors and windows." actions={<Button className="gap-1.5" onClick={add}><Plus className="h-4 w-4" /> Add party</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Counts items={list.items} />
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={list.search} onChange={list.setSearch} placeholder="Search parties" /></div>
      </div>
      <TableCard>
        {list.loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading parties…</p>
        ) : list.filtered.length === 0 ? (
          <EmptyState icon={Users} title={list.items.length ? "No parties match your search" : "No parties yet"} description={list.items.length ? "Try a different name, phone number or GSTIN." : "Add your first customer to start raising invoices."} action={!list.items.length ? <Button onClick={add}>Add party</Button> : null} />
        ) : (
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Party</th>
                <th className="px-5 py-2.5 font-semibold">Phone</th>
                <th className="hidden px-5 py-2.5 font-semibold md:table-cell">GSTIN</th>
                <th className="hidden px-5 py-2.5 font-semibold lg:table-cell">City</th>
                <th className="px-5 py-2.5 text-right font-semibold">Credit limit</th>
                <th className="px-5 py-2.5 font-semibold">Status</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.filtered.map((p) => (
                <tr key={p.id} className="hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <p className="text-[13px] font-semibold">{p.name}</p>
                    {p.contact_person ? <p className="mt-0.5 text-[12px] text-muted-foreground">{p.contact_person}</p> : null}
                  </td>
                  <td className="num px-5 py-3 text-[13px] text-muted-foreground">{p.phone || "—"}</td>
                  <td className="num hidden px-5 py-3 text-[12.5px] uppercase text-muted-foreground md:table-cell">{p.gstin || "—"}</td>
                  <td className="hidden px-5 py-3 text-[13px] text-muted-foreground lg:table-cell">{p.city || "—"}</td>
                  <td className="num px-5 py-3 text-right text-[13px]">{p.credit_limit ? inr(p.credit_limit) : "—"}</td>
                  <td className="px-5 py-3"><StatusPill label={p.status || "active"} /></td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center justify-end">
                      <button type="button" onClick={() => { setEditing(p); setOpen(true); }} aria-label="Edit party" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                      <DeleteButton entity="Party" id={p.id} label="party" onDeleted={list.reload} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <PartyDialog open={open} onOpenChange={setOpen} record={editing} onSaved={list.reload} />
    </>
  );
}

function SuppliersPage() {
  const list = useList("Supplier", ["name", "contact_person", "phone", "gstin", "materials_supplied"]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const add = () => {
    setEditing(null);
    setOpen(true);
  };

  return (
    <>
      <PageHeader eyebrow="Supply chain" title="Suppliers" description="Vendors of profiles, glass, hardware and reinforcement steel." actions={<Button className="gap-1.5" onClick={add}><Plus className="h-4 w-4" /> Add supplier</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Counts items={list.items} />
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={list.search} onChange={list.setSearch} placeholder="Search suppliers" /></div>
      </div>
      <TableCard>
        {list.loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading suppliers…</p>
        ) : list.filtered.length === 0 ? (
          <EmptyState icon={Truck} title={list.items.length ? "No suppliers match your search" : "No suppliers yet"} description={list.items.length ? "Try a different name or material." : "Keep vendor contacts and payment terms in one place."} action={!list.items.length ? <Button onClick={add}>Add supplier</Button> : null} />
        ) : (
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Supplier</th>
                <th className="px-5 py-2.5 font-semibold">Contact</th>
                <th className="hidden px-5 py-2.5 font-semibold md:table-cell">Supplies</th>
                <th className="hidden px-5 py-2.5 font-semibold lg:table-cell">Terms</th>
                <th className="px-5 py-2.5 font-semibold">Status</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.filtered.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <p className="text-[13px] font-semibold">{s.name}</p>
                    {s.gstin ? <p className="num mt-0.5 text-[12px] uppercase text-muted-foreground">{s.gstin}</p> : null}
                  </td>
                  <td className="px-5 py-3">
                    <p className="num text-[13px] text-muted-foreground">{s.phone || "—"}</p>
                    {s.contact_person ? <p className="mt-0.5 text-[12px] text-muted-foreground">{s.contact_person}</p> : null}
                  </td>
                  <td className="hidden px-5 py-3 text-[13px] text-muted-foreground md:table-cell">{s.materials_supplied || "—"}</td>
                  <td className="hidden px-5 py-3 text-[13px] text-muted-foreground lg:table-cell">{s.payment_terms || "—"}</td>
                  <td className="px-5 py-3"><StatusPill label={s.status || "active"} /></td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center justify-end">
                      <button type="button" onClick={() => { setEditing(s); setOpen(true); }} aria-label="Edit supplier" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                      <DeleteButton entity="Supplier" id={s.id} label="supplier" onDeleted={list.reload} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <SupplierDialog open={open} onOpenChange={setOpen} record={editing} onSaved={list.reload} />
    </>
  );
}
