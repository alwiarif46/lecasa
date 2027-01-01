// One party: money at a glance, then Profile, Documents (everything linked to them) and Ledger.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeft, Pencil, Plus, Phone, MessageCircle, Mail, IndianRupee, FileDown, FileSpreadsheet, ClipboardList, FileText, Truck, MapPin, AlertTriangle, ChevronRight,
} from "lucide-react";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { Field, EmptyState, TableCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import PartyDialog from "@/components/parties/PartyDialog";
import PartyPaymentDialog from "@/components/parties/PartyPaymentDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, inr, todayISO } from "@/lib/format";
import { invoiceBalance } from "@/lib/invoice";
import { AGE_BUCKETS, agingBuckets, checkGstin, daysBetween, partyLedger, partySummary } from "@/lib/ledger";
import { exportStatementCsv, exportStatementPdf, reminderText, waLink } from "@/lib/partyExport";
import { cn } from "@/lib/utils";

export const PartyDetailRoute = page("/parties/$partyId", PartyDetailPage);

const list = (p) => (Array.isArray(p) ? p : p?.items ?? []);
const ALL = { sort: "-created_date", limit: 5000 };
const TABS = [
  { key: "profile", label: "Profile" },
  { key: "documents", label: "Documents" },
  { key: "ledger", label: "Ledger" },
];

/** Everything about one party, loaded together so the numbers always agree. */
function usePartyData(partyId) {
  const [state, setState] = useState({ loading: true, party: null, invoices: [], payments: [], discounts: [], orders: [], ewbs: [], sites: [] });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const party = await base44.entities.Party.get(partyId);
        // Older invoices may carry only the name, so match both, but never another party's id.
        const [byId, byName, orders, sites] = await Promise.all([
          base44.entities.Invoice.filter({ party_id: party.id }, ALL).then(list),
          base44.entities.Invoice.filter({ party_name: party.name }, ALL).then(list),
          base44.entities.Order.filter({ party_id: party.id }, ALL).then(list).catch(() => []),
          base44.entities.Site.filter({ party_id: party.id }, ALL).then(list).catch(() => []),
        ]);
        const seen = new Set();
        const invoices = [...byId, ...byName.filter((i) => !i.party_id || i.party_id === party.id)].filter((i) => !seen.has(i.id) && seen.add(i.id));
        const ids = invoices.map((i) => i.id);
        const [payments, discounts, ewbs] = ids.length
          ? await Promise.all([
              base44.entities.Payment.filter({ invoice_id: { $in: ids } }, { ...ALL, sort: "date" }).then(list),
              base44.entities.Discount.filter({ invoice_id: { $in: ids } }, ALL).then(list).catch(() => []),
              base44.entities.EWayBill.filter({ invoice_id: { $in: ids } }, ALL).then(list).catch(() => []),
            ])
          : [[], [], []];
        if (alive) setState({ loading: false, party, invoices, payments, discounts, orders, ewbs, sites });
      } catch {
        if (alive) setState((s) => ({ ...s, loading: false, party: null }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [partyId, version]);
  return { ...state, reload };
}

function PartyDetailPage() {
  const { partyId } = PartyDetailRoute.useParams();
  const navigate = useNavigate();
  const search = useRouterState({ select: (s) => s.location.search || {} });
  const tab = TABS.some((t) => t.key === search.tab) ? search.tab : "profile";
  const setTab = (key) => navigate({ to: "/parties/$partyId", params: { partyId }, search: { tab: key }, replace: true });
  const data = usePartyData(partyId);
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const today = todayISO();
  const summary = useMemo(() => (data.party ? partySummary({ ...data, today }) : null), [data, today]);

  if (data.loading && !data.party) return <p className="py-20 text-center text-xs text-muted-foreground">Loading party…</p>;
  if (!data.party) {
    return (
      <div className="py-20 text-center">
        <p className="font-heading text-lg">Party not found</p>
        <Button asChild variant="outline" className="mt-5"><Link to="/parties">Back to parties</Link></Button>
      </div>
    );
  }
  const p = data.party;
  const phone = String(p.phone || "").replace(/\D/g, "");

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow mb-1 flex items-center gap-2">Party {p.status === "inactive" ? <StatusPill label="inactive" /> : null}</p>
          <h1 className="font-display text-[34px] leading-[1.05] tracking-tight sm:text-[42px]">{p.name}</h1>
          <p className="mt-2 text-[13.5px] text-muted-foreground">{[p.contact_person, p.phone, p.city, p.gstin && `GSTIN ${p.gstin}`].filter(Boolean).join(" · ") || "No contact details yet"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="gap-1.5"><Link to="/parties"><ArrowLeft className="h-4 w-4" /> All parties</Link></Button>
          {phone ? (
            <>
              <Button asChild variant="outline" size="icon" aria-label={`Call ${p.name}`}><a href={`tel:${phone}`}><Phone className="h-4 w-4" /></a></Button>
              <Button asChild variant="outline" size="icon" aria-label={`WhatsApp ${p.name}`}><a href={waLink(phone, "")} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /></a></Button>
            </>
          ) : null}
          <Button variant="outline" className="gap-1.5" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /> Edit</Button>
          <Button asChild className="gap-1.5"><Link to="/invoices/new" search={{ party: p.id }}><Plus className="h-4 w-4" /> New invoice</Link></Button>
        </div>
      </div>

      <MoneyStrip summary={summary} onPay={() => setPayOpen(true)} onLedger={() => setTab("ledger")} />

      <div role="tablist" aria-label="Party sections" className="mb-5 flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn("-mb-px border-b-2 px-3 py-2.5 text-[13.5px] font-semibold transition-colors", tab === t.key ? "border-clay text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
          >
            {t.label}
            {t.key === "documents" ? <span className="num ml-1.5 text-[11.5px] text-muted-foreground">{data.invoices.length + data.orders.length + data.ewbs.length + data.sites.length}</span> : null}
          </button>
        ))}
      </div>

      {tab === "profile" ? <ProfileTab data={data} summary={summary} /> : null}
      {tab === "documents" ? <DocumentsTab data={data} /> : null}
      {tab === "ledger" ? <LedgerTab data={data} summary={summary} today={today} onPay={() => setPayOpen(true)} /> : null}

      <PartyDialog open={editOpen} onOpenChange={setEditOpen} record={p} onSaved={data.reload} />
      <PartyPaymentDialog open={payOpen} onOpenChange={setPayOpen} party={p} invoices={data.invoices} onSaved={data.reload} />
    </>
  );
}

/* ---------- Money strip ---------- */

function MoneyStrip({ summary, onPay, onLedger }) {
  const s = summary;
  const pct = s.credit_used_pct;
  return (
    <div className="panel mb-6 grid grid-cols-2 gap-px overflow-hidden bg-border p-0 md:grid-cols-4">
      <Tile label={s.balance < 0 ? "Advance with us" : "Balance due"} tone={s.balance >= 0.5 ? "clay" : undefined} value={inr(Math.abs(s.balance))} hint={s.open_invoices ? `${s.open_invoices} unpaid invoice${s.open_invoices > 1 ? "s" : ""}` : "Nothing unpaid"}>
        {s.balance >= 0.5 ? <Button size="sm" className="mt-3 gap-1.5" onClick={onPay}><IndianRupee className="h-3.5 w-3.5" /> Record payment</Button> : null}
      </Tile>
      <Tile label="Overdue" tone={s.overdue_amount >= 0.5 ? "red" : undefined} value={inr(s.overdue_amount)} hint={s.overdue_count ? `${s.overdue_count} past the due date` : "None past due"}>
        {s.overdue_count ? <button type="button" onClick={onLedger} className="mt-3 text-[12px] font-semibold underline">See by age</button> : null}
      </Tile>
      <Tile label="Credit limit" value={s.credit_limit ? inr(s.credit_limit) : "Not set"} hint={pct == null ? "Set one to get a warning" : s.over_limit ? `Over by ${inr(s.balance - s.credit_limit)}` : `${pct}% used`}>
        {pct != null ? (
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className={cn("h-full rounded-full", s.over_limit ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        ) : null}
      </Tile>
      <Tile label="Received so far" value={inr(s.received)} hint={s.last_payment ? `Last on ${formatDate(s.last_payment)}` : "No payment yet"} />
    </div>
  );
}

function Tile({ label, value, hint, tone, children }) {
  return (
    <div className="bg-card p-4 sm:p-5">
      <p className="eyebrow">{label}</p>
      <p className={cn("num mt-1 font-display text-[26px] leading-tight", tone === "clay" && "text-clay", tone === "red" && "text-rose-600 dark:text-rose-400")}>{value}</p>
      {hint ? <p className="mt-0.5 text-[12px] text-muted-foreground">{hint}</p> : null}
      {children}
    </div>
  );
}

/* ---------- Profile ---------- */

function ProfileTab({ data, summary }) {
  const p = data.party;
  const g = checkGstin(p.gstin);
  const phone = String(p.phone || "").replace(/\D/g, "");
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <div className="panel p-5">
        <h2 className="mb-3 font-heading text-sm font-semibold">Contact and billing</h2>
        <dl className="divide-y divide-border text-[13px]">
          <Row k="Contact person" v={p.contact_person} />
          <Row k="Phone" v={p.phone ? <a className="underline" href={`tel:${phone}`}>{p.phone}</a> : null} />
          <Row k="Email" v={p.email ? <a className="underline" href={`mailto:${p.email}`}>{p.email}</a> : null} />
          <Row
            k="GSTIN"
            v={
              p.gstin ? (
                <span className="inline-flex items-center gap-2">
                  <span className="num uppercase">{p.gstin}</span>
                  {g.ok ? null : <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-rose-600"><AlertTriangle className="h-3.5 w-3.5" /> Check this</span>}
                </span>
              ) : (
                "Unregistered"
              )
            }
          />
          <Row k="Billing address" v={p.billing_address} />
          <Row k="City" v={p.city} />
          <Row k="State" v={p.state ? `${p.state}${g.ok && g.state && g.state !== p.state ? ` (GSTIN says ${g.state})` : ""}` : g.state} />
          <Row k="Pincode" v={p.pincode} />
        </dl>
        {p.notes ? (
          <div className="mt-4 rounded-md bg-muted/50 p-3 text-[13px]">
            <p className="eyebrow mb-1">Notes</p>
            <p className="whitespace-pre-wrap">{p.notes}</p>
          </div>
        ) : null}
      </div>
      <div className="space-y-5">
        <div className="panel p-5">
          <h2 className="mb-3 font-heading text-sm font-semibold">Account</h2>
          <dl className="divide-y divide-border text-[13px]">
            <Row k="Credit limit" v={p.credit_limit ? inr(p.credit_limit) : "Not set"} />
            <Row k="Opening balance" v={Number(p.opening_balance) ? inr(p.opening_balance) : "None"} />
            <Row k="Total billed" v={inr(summary.billed)} />
            <Row k="Discounts at settlement" v={summary.discounted ? inr(summary.discounted) : "None"} />
            <Row k="Added on" v={formatDate(p.created_date)} />
            <Row k="Status" v={<StatusPill label={p.status || "active"} />} />
          </dl>
        </div>
        <div className="panel p-5">
          <h2 className="mb-3 font-heading text-sm font-semibold">Work with this party</h2>
          <ul className="space-y-2 text-[13px]">
            <Count icon={ClipboardList} label="Orders" n={data.orders.length} open={data.orders.filter((o) => !["invoiced", "cancelled"].includes(o.status)).length} openLabel="open" />
            <Count icon={FileText} label="Invoices" n={data.invoices.filter((i) => i.status !== "cancelled").length} open={summary.open_invoices} openLabel="unpaid" />
            <Count icon={MapPin} label="Sites" n={data.sites.length} open={data.sites.filter((s) => s.status === "active").length} openLabel="active" />
            <Count icon={Truck} label="E-way bills" n={data.ewbs.length} />
          </ul>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</dt>
      <dd className="text-right">{v || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

function Count({ icon: Icon, label, n, open, openLabel }) {
  return (
    <li className="flex items-center gap-2.5">
      <Icon className="h-4 w-4 text-muted-foreground" strokeWidth={1.7} />
      <span className="flex-1">{label}</span>
      <span className="num font-semibold">{n}</span>
      {open ? <span className="num text-[12px] text-muted-foreground">· {open} {openLabel}</span> : null}
    </li>
  );
}

/* ---------- Documents ---------- */

const DOC_TYPES = [
  { key: "all", label: "All" },
  { key: "order", label: "Orders" },
  { key: "invoice", label: "Invoices" },
  { key: "ewb", label: "E-way bills" },
  { key: "site", label: "Sites" },
];

function DocumentsTab({ data }) {
  const [type, setType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const partyId = data.party.id;
  const today = todayISO();

  const docs = useMemo(() => {
    const out = [];
    data.orders.forEach((o) =>
      out.push({ key: `o-${o.id}`, type: "order", tag: "Order", number: o.order_number || "Order", date: o.order_date || String(o.created_date || "").slice(0, 10), detail: o.description, amount: Number(o.estimated_value) || null, status: o.status, link: { to: "/orders" } })
    );
    data.invoices.forEach((i) => {
      const bal = invoiceBalance(i);
      const late = i.status !== "cancelled" && bal >= 0.5 && i.due_date && i.due_date < today;
      out.push({
        key: `i-${i.id}`, type: "invoice", tag: "Tax invoice", number: i.invoice_number, date: i.invoice_date, detail: bal >= 0.5 && i.status !== "cancelled" ? `Due ${inr(bal)}${i.due_date ? ` by ${formatDate(i.due_date)}` : ""}` : i.order_number ? `Order ${i.order_number}` : "",
        amount: Number(i.total) || 0, status: late ? "overdue" : i.status, link: { to: "/invoices/$invoiceId", params: { invoiceId: i.id }, search: { party: partyId, ptab: "documents" } },
      });
    });
    data.ewbs.forEach((e) =>
      out.push({ key: `e-${e.id}`, type: "ewb", tag: "E-way bill", number: e.ewb_number, date: e.generated_date, detail: [e.invoice_number, e.vehicle_number].filter(Boolean).join(" · "), amount: Number(e.goods_value) || null, status: e.valid_until && e.valid_until < today ? "expired" : e.status, link: { to: "/eway-bills" } })
    );
    data.sites.forEach((s) =>
      out.push({ key: `s-${s.id}`, type: "site", tag: "Site", number: s.name, date: s.start_date || String(s.created_date || "").slice(0, 10), detail: [s.stage, s.city].filter(Boolean).join(" · "), amount: Number(s.value) || null, status: s.status, link: { to: "/sites/$siteId", params: { siteId: s.id } } })
    );
    return out
      .filter((d) => (type === "all" || d.type === type) && (!from || (d.date || "") >= from) && (!to || (d.date || "") <= to))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  }, [data, type, from, to, partyId, today]);

  const counts = { all: data.orders.length + data.invoices.length + data.ewbs.length + data.sites.length, order: data.orders.length, invoice: data.invoices.length, ewb: data.ewbs.length, site: data.sites.length };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Document type">
          {DOC_TYPES.map((t) => (
            <button key={t.key} type="button" aria-pressed={type === t.key} onClick={() => setType(t.key)} className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors", type === t.key ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")}>
              {t.label} <span className="num opacity-70">{counts[t.key]}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2 sm:ml-auto">
          <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9" /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9" /></Field>
        </div>
      </div>
      <TableCard>
        {docs.length === 0 ? (
          <EmptyState icon={FileText} title={counts.all ? "Nothing in this view" : "No documents yet"} description={counts.all ? "Try another type or date range." : "Orders, invoices, e-way bills and sites for this party will show here."} action={!counts.all ? <Button asChild><Link to="/invoices/new" search={{ party: partyId }}>Make the first invoice</Link></Button> : null} />
        ) : (
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Document</th>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="hidden px-5 py-2.5 font-semibold md:table-cell">Details</th>
                <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-5 py-2.5 font-semibold">Status</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {docs.map((d) => (
                <tr key={d.key} className="group relative hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <Link {...d.link} className="text-[13px] font-semibold after:absolute after:inset-0">{d.number}</Link>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">{d.tag}</p>
                  </td>
                  <td className="num px-5 py-3 text-[13px] text-muted-foreground">{formatDate(d.date)}</td>
                  <td className="hidden max-w-[260px] truncate px-5 py-3 text-[12.5px] text-muted-foreground md:table-cell">{d.detail || "—"}</td>
                  <td className="num px-5 py-3 text-right text-[13px]">{d.amount != null ? inr(d.amount) : "—"}</td>
                  <td className="px-5 py-3"><StatusPill label={String(d.status || "").replace(/_/g, " ")} /></td>
                  <td className="pr-4"><ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
    </>
  );
}

/* ---------- Ledger ---------- */

/** Indian financial year (April to March) containing the date. */
function fyOf(iso) {
  const [y, m] = iso.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
}

function LedgerTab({ data, summary, today, onPay }) {
  const p = data.party;
  const fy = fyOf(today);
  const lastFy = fyOf(`${Number(fy.from.slice(0, 4)) - 1}-06-01`);
  const PRESETS = [
    { key: "all", label: "All time", from: "", to: "" },
    { key: "fy", label: `FY ${fy.from.slice(2, 4)}-${fy.to.slice(2, 4)}`, from: fy.from, to: fy.to },
    { key: "lastfy", label: `FY ${lastFy.from.slice(2, 4)}-${lastFy.to.slice(2, 4)}`, from: lastFy.from, to: lastFy.to },
    { key: "month", label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
  ];
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const active = PRESETS.find((x) => x.from === from && x.to === to)?.key;
  const ledger = useMemo(() => partyLedger({ ...data, from, to }), [data, from, to]);
  const aging = useMemo(() => agingBuckets(data.invoices, today), [data.invoices, today]);
  const anyAging = AGE_BUCKETS.some((b) => aging[b.key] >= 0.5);
  const phone = String(p.phone || "").replace(/\D/g, "");

  return (
    <>
      {anyAging ? (
        <div className="panel mb-5 p-4 sm:p-5">
          <p className="eyebrow mb-3">Unpaid money by age</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {AGE_BUCKETS.map((b, i) => (
              <div key={b.key} className={cn("rounded-md border p-3", aging[b.key] >= 0.5 && i >= 3 ? "border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40" : aging[b.key] >= 0.5 && i >= 1 ? "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40" : "border-border")}>
                <p className="text-[11px] font-semibold text-muted-foreground">{b.label}</p>
                <p className="num mt-1 text-[15px] font-semibold">{aging[b.key] >= 0.5 ? inr(aging[b.key]) : "—"}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
          {PRESETS.map((x) => (
            <button key={x.key} type="button" aria-pressed={active === x.key} onClick={() => { setFrom(x.from); setTo(x.to); }} className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors", active === x.key ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")}>
              {x.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9" /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9" /></Field>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportStatementPdf(p, ledger, { from, to, aging, agingLabels: AGE_BUCKETS })}><FileDown className="h-4 w-4" /> PDF</Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportStatementCsv(p, ledger, { from, to })}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
          {phone && summary.balance >= 0.5 ? (
            <Button asChild variant="outline" size="sm" className="gap-1.5"><a href={waLink(phone, reminderText(p, summary, data.invoices))} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> Remind</a></Button>
          ) : null}
          {p.email && summary.balance >= 0.5 ? (
            <Button asChild variant="outline" size="sm" className="gap-1.5"><a href={`mailto:${p.email}?subject=${encodeURIComponent(`Statement of account: ${p.name}`)}&body=${encodeURIComponent(reminderText(p, summary, data.invoices))}`}><Mail className="h-4 w-4" /> Email</a></Button>
          ) : null}
        </div>
      </div>

      <TableCard
        title="Transactions"
        subtitle="Invoices add to what the party owes. Payments and settlement discounts reduce it."
        action={summary.balance >= 0.5 ? <Button size="sm" className="gap-1.5" onClick={onPay}><IndianRupee className="h-3.5 w-3.5" /> Record payment</Button> : null}
      >
        <table className="w-full min-w-[720px] text-left">
          <thead>
            <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
              <th className="px-5 py-2.5 font-semibold">Date</th>
              <th className="px-5 py-2.5 font-semibold">Particulars</th>
              <th className="px-5 py-2.5 font-semibold">Reference</th>
              <th className="px-5 py-2.5 text-right font-semibold">Debit</th>
              <th className="px-5 py-2.5 text-right font-semibold">Credit</th>
              <th className="px-5 py-2.5 text-right font-semibold">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            <tr className="bg-muted/20">
              <td className="px-5 py-2.5 text-[12.5px] text-muted-foreground">{from ? formatDate(from) : "—"}</td>
              <td className="px-5 py-2.5 text-[13px] italic text-muted-foreground" colSpan={4}>{from ? "Balance brought forward" : "Opening balance"}</td>
              <td className="num px-5 py-2.5 text-right text-[13px] font-semibold">{inr(ledger.opening)}</td>
            </tr>
            {ledger.rows.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-8 text-center text-[13px] text-muted-foreground">No transactions in this period.</td></tr>
            ) : (
              ledger.rows.map((r) => (
                <tr key={r.key} className="hover:bg-muted/40">
                  <td className="num px-5 py-2.5 text-[13px] text-muted-foreground">{formatDate(r.date)}</td>
                  <td className="px-5 py-2.5 text-[13px]">
                    {r.label}
                    {r.note ? <span className="ml-2 text-[11.5px] text-muted-foreground">{r.note}</span> : null}
                  </td>
                  <td className="px-5 py-2.5 text-[12.5px]">
                    {r.invoice_id ? <Link to="/invoices/$invoiceId" params={{ invoiceId: r.invoice_id }} search={{ party: p.id, ptab: "ledger" }} className="text-muted-foreground underline-offset-2 hover:underline">{r.ref}</Link> : r.ref}
                  </td>
                  <td className="num px-5 py-2.5 text-right text-[13px]">{r.debit ? inr(r.debit) : "—"}</td>
                  <td className="num px-5 py-2.5 text-right text-[13px] text-emerald-700 dark:text-emerald-400">{r.credit ? inr(r.credit) : "—"}</td>
                  <td className="num px-5 py-2.5 text-right text-[13px] font-semibold">{inr(r.balance)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-foreground/70 text-[13px] font-semibold">
              <td className="px-5 py-3" colSpan={3}>{ledger.closing >= 0 ? "Closing balance due" : "Closing advance"}</td>
              <td className="num px-5 py-3 text-right">{inr(ledger.debit)}</td>
              <td className="num px-5 py-3 text-right">{inr(ledger.credit)}</td>
              <td className={cn("num px-5 py-3 text-right", ledger.closing >= 0.5 && "text-clay")}>{inr(Math.abs(ledger.closing))}</td>
            </tr>
          </tfoot>
        </table>
      </TableCard>
      {summary.over_limit ? (
        <p className="mt-3 flex items-center gap-1.5 text-[12.5px] font-semibold text-rose-600"><AlertTriangle className="h-4 w-4" /> This party is {inr(summary.balance - summary.credit_limit)} over its credit limit.</p>
      ) : null}
      {summary.last_payment && daysBetween(summary.last_payment, today) > 60 && summary.balance >= 0.5 ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">No payment for {daysBetween(summary.last_payment, today)} days.</p>
      ) : null}
    </>
  );
}
