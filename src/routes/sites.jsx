// Site management: sites board, attention list, site page and team board.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Plus, MapPin, AlertTriangle, ClipboardList, ArrowLeft, Pencil, Camera, Flag, UserPlus, CheckCircle2, Circle, Clock, Phone, X, HardHat,
} from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import DeleteButton from "@/components/common/DeleteButton";
import { SiteDialog, UpdateDialog, IssueDialog, ResolveDialog, PendingDialog, AssignDialog } from "@/components/sites/SiteDialogs";
import ContractorJobs from "@/components/contractors/ContractorJobs";
import { basisOf, jobProgress, ledger, rateText } from "@/lib/contractors";
import useCollection from "@/hooks/useCollection";
import useAuth from "@/hooks/useAuth";
import { scopeSiteIds } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDate, inr, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DEFAULT_RADIUS, DEFAULT_START, STATUS, dayStatus, fmtDistance, siteHasLocation } from "@/lib/geo";
import { HEALTH_TONE, PENDING_TYPES, PRIORITIES, SITE_ROLES, STAGES, daysBetween, groupBy, isOpenIssue, isOverdue, siteHealth, stageLabel } from "@/lib/sites";

export const SitesRoute = page("/sites", SitesPage);
export const SiteDetailRoute = page("/sites/$siteId", SiteDetailPage);
export const TeamBoardRoute = page("/team", TeamBoardPage);

const label = (list, v) => list.find((x) => x.value === v)?.label || v;
const ago = (date, today) => {
  if (!date) return "never";
  const d = daysBetween(date, today);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
const PRIORITY_TONE = { low: "gray", medium: "blue", high: "amber", critical: "red" };

/* ---------- Shared data ---------- */

function useSiteData() {
  const big = { limit: 5000 };
  const sites = useCollection("Site", { ...big, sort: "name" });
  const team = useCollection("SiteAssignment", big);
  const updates = useCollection("SiteUpdate", { ...big, sort: "-date" });
  const issues = useCollection("SiteIssue", big);
  const pending = useCollection("SitePending", { ...big, sort: "due_date" });
  const staff = useCollection("Staff", { ...big, sort: "name" });
  const parties = useCollection("Party", { ...big, sort: "name" });
  const contractors = useCollection("Contractor", { ...big, sort: "name" });
  const cjobs = useCollection("ContractorJob", big);
  const clogs = useCollection("ContractorLog", { ...big, sort: "-date" });
  const cpay = useCollection("ContractorPayment", { ...big, sort: "-date" });
  const today = todayISO();
  const checkins = useCollection("SiteCheckin", { ...big, query: { date: today }, sort: "at" });

  const by = useMemo(() => {
    const activeTeam = team.items.filter((a) => a.active);
    return {
      team: groupBy(activeTeam, "site_id"),
      updates: groupBy(updates.items, "site_id"),
      issues: groupBy(issues.items, "site_id"),
      pending: groupBy(pending.items, "site_id"),
      cjobs: groupBy(cjobs.items, "site_id"),
      activeTeam,
    };
  }, [team.items, updates.items, issues.items, pending.items]);

  const { user } = useAuth();
  const isOwner = user?.role === "owner";
  const scopeKey = isOwner ? "all" : [...scopeSiteIds(user, team.items, cjobs.items)].sort().join(",");
  const enriched = useMemo(
    () =>
      sites.items.filter((site) => scopeKey === "all" || scopeKey.split(",").includes(site.id)).map((site) => {
        const data = { team: by.team[site.id] || [], updates: by.updates[site.id] || [], issues: by.issues[site.id] || [], pending: by.pending[site.id] || [] };
        const jobs = by.cjobs[site.id] || [];
        const crews = jobs.filter((j) => j.status !== "done");
        return { ...site, ...data, jobs, crews, health: siteHealth(site, { ...data, team: [...data.team, ...crews] }, today) };
      }),
    [sites.items, by, today, scopeKey]
  );

  const reload = () => [sites, team, updates, issues, pending, contractors, cjobs, clogs, cpay, checkins].forEach((c) => c.reload());
  const loading = [sites, team, updates, issues, pending].some((c) => c.loading);
  return {
    sites: enriched, staff: staff.items, parties: parties.items,
    team: isOwner ? by.activeTeam : by.activeTeam.filter((a) => enriched.some((s) => s.id === a.site_id)),
    allTeam: team.items, issues: issues.items, pending: pending.items,
    contractors: contractors.items, cjobs: cjobs.items, clogs: clogs.items, cpay: cpay.items, checkins: checkins.items, loading, reload, today, isOwner,
  };
}

/* ---------- Sites board ---------- */

function SitesPage() {
  const d = useSiteData();
  const [filter, setFilter] = useState("active");
  const [search, setSearch] = useState("");
  const [siteOpen, setSiteOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);

  const active = d.sites.filter((s) => s.status === "active");
  const attention = useMemo(() => buildAttention(d), [d]);
  const blocked = active.filter((s) => s.health.key === "blocked").length;
  const needing = active.filter((s) => s.health.key !== "on_track").length;
  const overdueCount = d.pending.filter((p) => isOverdue(p, d.today) && active.some((s) => s.id === p.site_id)).length;

  const show = (f) => {
    setFilter(f);
    setSearch("");
    requestAnimationFrame(() => document.getElementById("site-list")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const matchFilter = (s) => {
    if (filter === "all") return true;
    if (filter === "attention") return s.status === "active" && s.health.key !== "on_track";
    if (filter === "blocked") return s.status === "active" && s.health.key === "blocked";
    if (filter === "overdue") return s.status === "active" && s.pending.some((p) => isOverdue(p, d.today));
    return s.status === filter;
  };
  const shown = d.sites
    .filter(matchFilter)
    .filter((s) => {
      const q = search.trim().toLowerCase();
      return !q || [s.name, s.party_name, s.city, ...s.team.map((t) => t.staff_name)].filter(Boolean).join(" ").toLowerCase().includes(q);
    })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        eyebrow="Sites"
        title="Site status"
        description="Every running site, what is pending and who is there."
        actions={
          <>
            <Button variant="outline" className="gap-1.5" onClick={() => setIssueOpen(true)} disabled={!active.length}><Flag className="h-4 w-4" /> Report issue</Button>
            {d.isOwner ? <Button className="gap-1.5" onClick={() => setSiteOpen(true)}><Plus className="h-4 w-4" /> Add site</Button> : null}
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Active sites" value={active.length} hint={`${d.team.length} people assigned`} icon={MapPin} onClick={() => show("active")} active={filter === "active"} />
        <StatCard label="Need attention" value={needing} hint="Overdue, silent, unassigned or issues" icon={AlertTriangle} tone={needing ? "clay" : undefined} onClick={() => show("attention")} active={filter === "attention"} />
        <StatCard label="Blocked" value={blocked} hint="Work stopped by an issue" icon={Flag} tone={blocked ? "clay" : undefined} onClick={() => show("blocked")} active={filter === "blocked"} />
        <StatCard label="Overdue items" value={overdueCount} hint="Sites with pending items past due date" icon={Clock} tone={overdueCount ? "clay" : undefined} onClick={() => show("overdue")} active={filter === "overdue"} />
      </div>

      <div className="panel mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div>
            <h2 className="font-heading text-sm font-semibold tracking-tight">Needs attention today</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Things your team may have missed, most urgent first</p>
          </div>
          <span className="num rounded-full bg-clay/10 px-2.5 py-1 text-[12px] font-semibold text-clay">{attention.length}</span>
        </div>
        {attention.length === 0 ? (
          <p className="border-t border-border px-5 py-8 text-center text-[13px] text-muted-foreground">Nothing overdue, no open blockers, and every site reported in the last two days.</p>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {attention.slice(0, 10).map((a) => (
              <li key={a.key}>
                <Link to="/sites/$siteId" params={{ siteId: a.site.id }} className="flex items-start gap-3 px-5 py-3 hover:bg-muted/40">
                  <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", a.level === 3 ? "bg-rose-600" : a.level === 2 ? "bg-amber-500" : "bg-sky-600")} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium">{a.text}</span>
                    <span className="mt-0.5 block text-[12px] text-muted-foreground">{a.site.name}{a.who ? ` · ${a.who}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold text-muted-foreground">{a.tag}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {attention.length > 10 ? <p className="border-t border-border px-5 py-2.5 text-[12px] text-muted-foreground">{attention.length - 10} more on the site pages.</p> : null}
      </div>

      <div id="site-list" className="mb-4 mt-8 flex scroll-mt-20 flex-wrap items-center gap-2">
        {[
          ["active", "Active"],
          ["attention", "Needs attention"],
          ["blocked", "Blocked"],
          ["overdue", "Overdue items"],
          ["on_hold", "On hold"],
          ["completed", "Completed"],
          ["all", "All"],
        ].map(([v, l]) => (
          <button key={v} type="button" onClick={() => setFilter(v)} aria-pressed={filter === v} className={cn("min-h-[40px] rounded-full px-4 text-[13px] font-semibold ring-1 ring-inset", filter === v ? "bg-primary text-primary-foreground ring-primary" : "bg-card text-muted-foreground ring-border hover:bg-muted")}>
            {l}
          </button>
        ))}
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={search} onChange={setSearch} placeholder="Search site, client, person" /></div>
      </div>

      {d.loading && !d.sites.length ? (
        <p className="py-10 text-center text-xs text-muted-foreground">Loading sites…</p>
      ) : shown.length === 0 ? (
        <div className="panel"><EmptyState icon={MapPin} title={d.sites.length ? "No sites in this view" : "No sites yet"} description={d.sites.length ? "Try another filter or search." : "Add your first site to track its progress, issues and team."} action={!d.sites.length ? <Button onClick={() => setSiteOpen(true)}>Add site</Button> : null} /></div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((s) => <SiteCard key={s.id} site={s} today={d.today} />)}
        </div>
      )}

      <SiteDialog open={siteOpen} onOpenChange={setSiteOpen} parties={d.parties} onSaved={d.reload} />
      <IssueDialog open={issueOpen} onOpenChange={setIssueOpen} sites={active} staff={d.staff} onSaved={d.reload} />
    </>
  );
}

const rank = (s) => ({ blocked: 0, at_risk: 1, on_track: 2, on_hold: 3, completed: 4 })[s.health.key] ?? 5;

function buildAttention(d) {
  const out = [];
  const activeIds = new Set(d.sites.filter((s) => s.status === "active").map((s) => s.id));
  const siteOf = Object.fromEntries(d.sites.map((s) => [s.id, s]));
  d.issues.filter((i) => isOpenIssue(i) && activeIds.has(i.site_id)).forEach((i) => {
    const late = i.due_date && i.due_date < d.today;
    if (i.blocking || i.priority === "critical" || i.priority === "high" || late) {
      out.push({ key: `i${i.id}`, site: siteOf[i.site_id], level: i.blocking || i.priority === "critical" ? 3 : 2, text: `${i.blocking ? "Blocking: " : ""}${i.title}`, who: i.assigned_staff_name ? `with ${i.assigned_staff_name}` : "not assigned", tag: late ? `fix by ${formatDate(i.due_date)}` : label(PRIORITIES, i.priority) });
    }
  });
  d.pending.filter((p) => isOverdue(p, d.today) && activeIds.has(p.site_id)).forEach((p) => {
    const days = daysBetween(p.due_date, d.today);
    out.push({ key: `p${p.id}`, site: siteOf[p.site_id], level: days > 3 ? 3 : 2, text: p.title, who: p.owner_staff_name || "no one responsible", tag: `${days} day${days > 1 ? "s" : ""} overdue` });
  });
  d.sites.filter((s) => s.status === "active").forEach((s) => {
    const last = s.updates[0]?.date;
    const silent = last ? daysBetween(last, d.today) : null;
    if (silent === null || silent >= 2) out.push({ key: `u${s.id}`, site: s, level: 1, text: last ? `No update for ${silent} days` : "No update posted yet", who: s.team.map((t) => t.staff_name).join(", ") || "", tag: "silent" });
    if (!s.team.length && !s.crews.length) out.push({ key: `t${s.id}`, site: s, level: 2, text: "No one assigned to this site", tag: "team" });
    const deployed = [
      ...s.team.map((t) => ({ key: `s${t.id}`, id: t.staff_id, name: t.staff_name, type: "staff", site: s })),
      ...s.crews.map((j) => ({ key: `c${j.id}`, id: j.contractor_id, name: j.contractor_name, type: "contractor", site: s })),
    ];
    dayStatus(deployed, d.checkins).forEach((r) => {
      if (r.state === "away") out.push({ key: `g${r.key}${s.id}${r.id}`, site: s, level: 3, text: `${r.name} checked in ${fmtDistance(r.last.distance_m)} away from the site`, who: `at ${r.last.time}`, tag: "location", href: "/tracking" });
      else if (r.state === "missing") out.push({ key: `m${s.id}${r.id}`, site: s, level: 2, text: `${r.name} has not checked in today`, who: `work starts ${s.start_time || DEFAULT_START}`, tag: "location", href: "/tracking" });
    });
    s.crews.forEach((j) => {
      const lastLog = d.clogs.find((l) => l.job_id === j.id)?.date || j.start_date;
      const gap = lastLog ? daysBetween(lastLog, d.today) : 0;
      if (gap >= 3) out.push({ key: `c${j.id}`, site: s, level: 1, text: `No work logged for ${j.contractor_name} in ${gap} days`, who: basisOf(j.basis).label, tag: "contractor" });
    });
  });
  return out.filter((a) => a.site).sort((a, b) => b.level - a.level);
}

function SiteCard({ site, today }) {
  const openIssues = site.issues.filter(isOpenIssue).length;
  const openPending = site.pending.filter((p) => !p.done).length;
  const overdue = site.pending.filter((p) => isOverdue(p, today)).length;
  const stageIndex = Math.max(0, STAGES.findIndex((x) => x.value === site.stage));
  const last = site.updates[0];
  return (
    <Link to="/sites/$siteId" params={{ siteId: site.id }} className={cn("panel flex flex-col p-5 transition-shadow hover:shadow-md", site.health.key === "blocked" && "border-rose-300 dark:border-rose-800")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold">{site.name}</p>
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{[site.party_name, site.city].filter(Boolean).join(" · ") || "—"}</p>
        </div>
        <StatusPill label={site.health.label} tone={HEALTH_TONE[site.health.key]} />
      </div>
      <div className="mt-4">
        <div className="flex justify-between text-[12px]">
          <span className="font-medium">{stageLabel(site.stage)}</span>
          <span className="num text-muted-foreground">{Number(site.progress) || 0}% done</span>
        </div>
        <div className="mt-1.5 flex gap-1">
          {STAGES.map((st, i) => (
            <span key={st.value} className={cn("h-1.5 flex-1 rounded-full", i < stageIndex ? "bg-clay" : i === stageIndex ? "bg-clay/60" : "bg-muted")} />
          ))}
        </div>
      </div>
      {site.health.reasons.length ? <p className="mt-3 text-[12.5px] text-clay">{site.health.reasons.slice(0, 2).join(" · ")}</p> : null}
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
        <Count n={openIssues} label="Issues" warn={openIssues > 0} />
        <Count n={openPending} label="Pending" warn={overdue > 0} sub={overdue ? `${overdue} late` : ""} />
        <Count n={site.team.length + site.crews.length} label={site.crews.length ? `${site.crews.length} contractor${site.crews.length > 1 ? "s" : ""}` : "People"} warn={!site.team.length && !site.crews.length} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
        <span className="truncate">{[...site.team.map((t) => t.staff_name), ...site.crews.map((j) => j.contractor_name)].join(", ") || "No one assigned"}</span>
        <span className="shrink-0">Update {ago(last?.date, today)}</span>
      </div>
    </Link>
  );
}

function Count({ n, label: l, warn, sub }) {
  return (
    <div>
      <p className={cn("num font-display text-2xl leading-none", warn && "text-clay")}>{n}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{sub || l}</p>
    </div>
  );
}

/* ---------- Site page ---------- */

function SiteDetailPage() {
  const { siteId } = SiteDetailRoute.useParams();
  const d = useSiteData();
  const site = d.sites.find((s) => s.id === siteId);
  const [dialog, setDialog] = useState(null); // {type, record}
  const [photo, setPhoto] = useState(null);
  const close = () => setDialog(null);
  const openD = (type, record) => setDialog({ type, record });

  if (d.loading && !site) return <p className="py-20 text-center text-xs text-muted-foreground">Loading site…</p>;
  if (!site) {
    return (
      <div className="py-20 text-center">
        <p className="font-heading text-lg">Site not found</p>
        <Button asChild variant="outline" className="mt-5"><Link to="/sites">Back to sites</Link></Button>
      </div>
    );
  }

  const openIssues = site.issues.filter(isOpenIssue).sort((a, b) => PRIORITIES.findIndex((p) => p.value === b.priority) - PRIORITIES.findIndex((p) => p.value === a.priority));
  const closedIssues = site.issues.filter((i) => !isOpenIssue(i));
  const openPending = site.pending.filter((p) => !p.done).sort((a, b) => String(a.due_date || "9999").localeCompare(String(b.due_date || "9999")));
  const donePending = site.pending.filter((p) => p.done);

  const setStage = async (stage) => {
    try {
      await base44.entities.Site.update(site.id, { stage });
      toast.success(`Stage set to ${stageLabel(stage)}`);
      d.reload();
    } catch {
      toast.error("Could not change the stage");
    }
  };
  const togglePending = async (p) => {
    try {
      await base44.entities.SitePending.update(p.id, p.done ? { done: false, done_date: "" } : { done: true, done_date: d.today });
      d.reload();
    } catch {
      toast.error("Could not update this item");
    }
  };
  const reopen = async (i) => {
    await base44.entities.SiteIssue.update(i.id, { status: "open", resolved_date: "", resolution: "" }).catch(() => toast.error("Could not reopen"));
    d.reload();
  };
  const endAssignment = async (a) => {
    try {
      await base44.entities.SiteAssignment.update(a.id, { active: false, to_date: d.today });
      toast.success(`${a.staff_name} removed from site`);
      d.reload();
    } catch {
      toast.error("Could not update the team");
    }
  };
  const stageIndex = STAGES.findIndex((x) => x.value === site.stage);
  const timeline = buildTimeline(site, d.clogs, d.isOwner ? d.cpay : [], d.isOwner);

  return (
    <>
      <PageHeader
        eyebrow={[site.party_name, site.city].filter(Boolean).join(" · ") || "Site"}
        title={site.name}
        description={site.address || undefined}
        actions={
          <>
            <Button asChild variant="outline" className="gap-1.5"><Link to="/sites"><ArrowLeft className="h-4 w-4" /> All sites</Link></Button>
            {d.isOwner ? <Button variant="outline" className="gap-1.5" onClick={() => openD("site", site)}><Pencil className="h-4 w-4" /> Edit</Button> : null}
          </>
        }
      />

      <div className={cn("panel mb-5 flex flex-wrap items-center gap-3 p-4", site.health.key === "blocked" ? "border-rose-300 bg-rose-50/60 dark:border-rose-800 dark:bg-rose-950/30" : site.health.key === "at_risk" ? "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30" : "")}>
        <StatusPill label={site.health.label} tone={HEALTH_TONE[site.health.key]} />
        <p className="min-w-0 flex-1 text-[13.5px]">{site.health.reasons.length ? site.health.reasons.join(" · ") : site.health.key === "on_track" ? "Reporting on time, nothing overdue." : ""}</p>
        <div className="flex flex-wrap gap-2">
          <Button className="gap-1.5" onClick={() => openD("update")}><Camera className="h-4 w-4" /> Post update</Button>
          <Button variant="outline" className="gap-1.5" onClick={() => openD("issue")}><Flag className="h-4 w-4" /> Report issue</Button>
          <Button variant="outline" className="gap-1.5" onClick={() => openD("pending")}><ClipboardList className="h-4 w-4" /> Add pending</Button>
        </div>
      </div>

      <div className="panel mb-5 p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-sm font-semibold">Stage</h2>
          <p className="text-[12.5px] text-muted-foreground"><span className="num font-semibold text-foreground">{Number(site.progress) || 0}%</span> done · target {formatDate(site.target_date)}</p>
        </div>
        <div className="scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {STAGES.map((st, i) => (
            <button key={st.value} type="button" onClick={() => setStage(st.value)} aria-pressed={i === stageIndex} className={cn("min-h-[44px] flex-1 whitespace-nowrap rounded-lg px-3 text-[12.5px] font-semibold ring-1 ring-inset", i < stageIndex ? "bg-clay/15 text-clay ring-clay/30" : i === stageIndex ? "bg-clay text-paper ring-clay" : "bg-card text-muted-foreground ring-border hover:bg-muted")}>
              {i < stageIndex ? "✓ " : ""}{st.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <TableCard title="Pending at this site" subtitle={`${openPending.length} open · ${openPending.filter((p) => isOverdue(p, d.today)).length} overdue`} action={<Button variant="outline" className="gap-1.5" onClick={() => openD("pending")}><Plus className="h-4 w-4" /> Add</Button>}>
            {openPending.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">Nothing pending. Add materials, measurements, payments or work still to finish.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {openPending.map((p) => <PendingRow key={p.id} p={p} today={d.today} onToggle={() => togglePending(p)} onEdit={() => openD("pending", p)} onDeleted={d.reload} />)}
              </ul>
            )}
            {donePending.length ? (
              <details className="border-t border-border">
                <summary className="cursor-pointer px-5 py-3 text-[12.5px] font-semibold text-muted-foreground">Done ({donePending.length})</summary>
                <ul className="divide-y divide-border">{donePending.map((p) => <PendingRow key={p.id} p={p} today={d.today} onToggle={() => togglePending(p)} onEdit={() => openD("pending", p)} onDeleted={d.reload} />)}</ul>
              </details>
            ) : null}
          </TableCard>

          <TableCard title="Issues" subtitle={`${openIssues.length} open`} action={<Button variant="outline" className="gap-1.5" onClick={() => openD("issue")}><Flag className="h-4 w-4" /> Report</Button>}>
            {openIssues.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">No open issues at this site.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {openIssues.map((i) => (
                  <li key={i.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold">{i.blocking ? <span className="text-rose-600">Blocking · </span> : null}{i.title}</p>
                        {i.details ? <p className="mt-0.5 text-[13px] text-muted-foreground">{i.details}</p> : null}
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          {i.assigned_staff_name ? `With ${i.assigned_staff_name}` : <span className="font-semibold text-clay">Not assigned</span>}
                          {i.due_date ? ` · fix by ${formatDate(i.due_date)}` : ""} · reported {formatDate(i.reported_date)}{i.reported_by ? ` by ${i.reported_by}` : ""}
                        </p>
                        <Photos list={i.photos} onOpen={setPhoto} />
                      </div>
                      <StatusPill label={label(PRIORITIES, i.priority)} tone={PRIORITY_TONE[i.priority]} />
                    </div>
                    <div className="mt-2 flex gap-2">
                      <Button className="h-9 gap-1.5" onClick={() => openD("resolve", i)}><CheckCircle2 className="h-4 w-4" /> Resolve</Button>
                      <Button variant="outline" className="h-9" onClick={() => openD("issue", i)}>Edit</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {closedIssues.length ? (
              <details className="border-t border-border">
                <summary className="cursor-pointer px-5 py-3 text-[12.5px] font-semibold text-muted-foreground">Resolved ({closedIssues.length})</summary>
                <ul className="divide-y divide-border">
                  {closedIssues.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-[13px]">
                      <span className="min-w-0 flex-1"><span className="text-muted-foreground line-through">{i.title}</span>{i.resolution ? <span className="block text-[12px] text-muted-foreground">{i.resolution}</span> : null}</span>
                      <span className="text-[12px] text-muted-foreground">{formatDate(i.resolved_date)}{i.resolved_by ? ` · ${i.resolved_by}` : ""}</span>
                      <button type="button" onClick={() => reopen(i)} className="rounded-md px-2 py-2 text-[12px] font-semibold text-muted-foreground hover:bg-muted">Reopen</button>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </TableCard>

          <ContractorJobs
            title="Contractors on this site"
            jobs={site.jobs}
            logs={d.clogs}
            payments={d.cpay}
            contractors={d.contractors}
            sites={d.sites}
            site={site}
            onChanged={d.reload}
            fieldView={!d.isOwner}
          />
        </div>

        <div className="space-y-5">
          {site.team.length || site.crews.length ? <TodayAtSite site={site} checkins={d.checkins} /> : null}

          <TableCard title="Team on site" subtitle={site.team.length || site.crews.length ? `${site.team.length} staff · ${site.crews.length} contractor${site.crews.length === 1 ? "" : "s"}` : "No one assigned"} action={d.isOwner ? <Button variant="outline" className="gap-1.5" onClick={() => openD("assign")}><UserPlus className="h-4 w-4" /> Assign</Button> : null}>
            {site.crews.length ? (
              <ul className="divide-y divide-border border-t border-border">
                {site.crews.map((j) => (
                  <li key={j.id} className="px-5 py-2.5">
                    <Link to={d.isOwner ? "/contractors/$contractorId" : "/sites/$siteId"} params={d.isOwner ? { contractorId: j.contractor_id } : { siteId: site.id }} className="hover:underline">
                      <span className="block text-[14px] font-medium">{j.contractor_name} <StatusPill label="Contractor" tone="clay" className="ml-1 align-middle" /></span>
                      <span className="block text-[12px] text-muted-foreground">{d.isOwner ? `${rateText(j)} · ` : `${basisOf(j.basis).label} · `}{jobProgress(j, d.clogs).doneLabel}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {site.team.length === 0 ? (
              <p className="border-t border-border px-5 py-6 text-center text-[13px] text-clay">Assign a supervisor so someone owns this site.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {site.team.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 px-5 py-2.5">
                    <Link to={d.isOwner ? "/staff/$staffId" : "/sites/$siteId"} params={d.isOwner ? { staffId: a.staff_id } : { siteId: site.id }} className="min-w-0 flex-1 hover:underline">
                      <span className="block text-[14px] font-medium">{a.staff_name}</span>
                      <span className="block text-[12px] text-muted-foreground">{label(SITE_ROLES, a.role)} · since {formatDate(a.from_date)}</span>
                    </Link>
                    {d.isOwner ? <button type="button" onClick={() => endAssignment(a)} aria-label={`Remove ${a.staff_name} from site`} className="rounded-md p-2 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button> : null}
                  </li>
                ))}
              </ul>
            )}
          </TableCard>

          <div className="panel space-y-2 p-5 text-[13px]">
            <h2 className="mb-2 font-heading text-sm font-semibold">Site details</h2>
            <Info k="Client" v={site.party_name} />
            <Info k="Contact" v={[site.contact_name, site.contact_phone].filter(Boolean).join(" · ")} icon={site.contact_phone ? Phone : null} />
            <Info k="Started" v={formatDate(site.start_date)} />
            <Info k="Target" v={formatDate(site.target_date)} />
            {d.isOwner ? <Info k="Value" v={site.value ? inr(site.value) : ""} /> : null}
            <Info k="Check-in point" v={siteHasLocation(site) ? `${Number(site.lat).toFixed(4)}, ${Number(site.lng).toFixed(4)} · within ${site.radius || DEFAULT_RADIUS} m · starts ${site.start_time || DEFAULT_START}` : "Not set (Edit to add)"} icon={MapPin} />
            {d.isOwner && site.jobs.length ? <Info k="Contractor cost so far" v={inr(ledger(site.jobs, d.clogs, []).earned)} /> : null}
            <Info k="Status" v={label([{ value: "active", label: "Active" }, { value: "on_hold", label: "On hold" }, { value: "completed", label: "Completed" }], site.status)} />
            {site.notes ? <p className="border-t border-border pt-2 text-muted-foreground">{site.notes}</p> : null}
          </div>
        </div>
      </div>

      <div className="panel mt-5 p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-heading text-sm font-semibold">Timeline</h2>
          <Button variant="outline" className="gap-1.5" onClick={() => openD("update")}><Camera className="h-4 w-4" /> Post update</Button>
        </div>
        {timeline.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-muted-foreground">No activity yet. Daily updates, issues and finished items appear here.</p>
        ) : (
          <ol className="relative space-y-5 border-l border-border pl-5">
            {timeline.map((t) => (
              <li key={t.key} className="relative">
                <span className={cn("absolute -left-[26px] top-1 flex h-3 w-3 rounded-full ring-4 ring-card", t.dot)} />
                <p className="text-[12px] text-muted-foreground">{formatDate(t.date)}{t.who ? ` · ${t.who}` : ""}</p>
                <p className="mt-0.5 text-[14px] font-medium">{t.title}</p>
                {t.body ? <p className="mt-0.5 whitespace-pre-line text-[13px] text-muted-foreground">{t.body}</p> : null}
                <Photos list={t.photos} onOpen={setPhoto} />
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className={cn("mt-6 flex justify-end", !d.isOwner && "hidden")}>
        <DeleteButton entity="Site" id={site.id} label="site" description="Removes the site card. Its updates, issues and pending items stay in the records." onDeleted={() => (window.location.hash = "#/sites")} />
      </div>

      <SiteDialog open={dialog?.type === "site"} onOpenChange={close} record={site} parties={d.parties} onSaved={d.reload} />
      <UpdateDialog open={dialog?.type === "update"} onOpenChange={close} site={site} staff={d.staff} onSaved={d.reload} />
      <IssueDialog open={dialog?.type === "issue"} onOpenChange={close} site={site} record={dialog?.type === "issue" ? dialog.record : null} staff={d.staff} onSaved={d.reload} />
      <ResolveDialog open={dialog?.type === "resolve"} onOpenChange={close} issue={dialog?.record} staff={d.staff} onSaved={d.reload} />
      <PendingDialog open={dialog?.type === "pending"} onOpenChange={close} site={site} record={dialog?.type === "pending" ? dialog.record : null} staff={d.staff} onSaved={d.reload} />
      <AssignDialog open={dialog?.type === "assign"} onOpenChange={close} site={site} sites={d.sites} staff={d.staff} current={d.team} onSaved={d.reload} />
      <Dialog open={!!photo} onOpenChange={(v) => !v && setPhoto(null)}>
        <DialogContent className="max-w-3xl p-2">
          <DialogTitle className="sr-only">Site photo</DialogTitle>
          {photo ? <img src={photo} alt="Site photo" className="max-h-[80vh] w-full rounded-lg object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function TodayAtSite({ site, checkins }) {
  const deployed = [
    ...site.team.map((t) => ({ key: `s${t.id}`, id: t.staff_id, name: t.staff_name, type: "staff", site })),
    ...site.crews.map((j) => ({ key: `c${j.id}`, id: j.contractor_id, name: j.contractor_name, type: "contractor", site })),
  ];
  const rows = dayStatus(deployed, checkins);
  const here = rows.filter((r) => r.state === "on_site").length;
  return (
    <TableCard title="Today at site" subtitle={`${here} of ${rows.length} on site now`} action={<Link to="/tracking" className="text-[13px] font-semibold text-clay hover:underline">Field tracking</Link>}>
      <ul className="divide-y divide-border border-t border-border">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-2 px-5 py-2.5">
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium">{r.name}</span>
              <span className="block text-[12px] text-muted-foreground">{r.firstIn ? `In ${r.firstIn.time}${r.late ? " (late)" : ""}${r.last?.distance_m != null ? ` · ${fmtDistance(r.last.distance_m)} from site` : ""}` : "No check-in yet"}</span>
            </span>
            <StatusPill label={STATUS[r.state].label} tone={STATUS[r.state].tone} className="shrink-0" />
          </li>
        ))}
      </ul>
    </TableCard>
  );
}

function PendingRow({ p, today, onToggle, onEdit, onDeleted }) {
  const late = isOverdue(p, today);
  return (
    <li className="flex items-center gap-2 px-3 py-1.5 sm:px-5">
      <button type="button" onClick={onToggle} aria-label={p.done ? "Mark not done" : "Mark done"} className="rounded-md p-2 text-muted-foreground hover:bg-muted">
        {p.done ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Circle className="h-5 w-5" />}
      </button>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 py-1.5 text-left">
        <span className={cn("block text-[14px] font-medium", p.done && "text-muted-foreground line-through")}>{p.title}</span>
        <span className="block text-[12px] text-muted-foreground">
          {label(PENDING_TYPES, p.type)} · {p.owner_staff_name || <span className="font-semibold text-clay">no one responsible</span>}
          {p.done ? ` · done ${formatDate(p.done_date)}` : p.due_date ? <span className={late ? "font-semibold text-clay" : ""}> · due {formatDate(p.due_date)}{late ? ` (${daysBetween(p.due_date, today)}d late)` : ""}</span> : ""}
        </span>
      </button>
      <DeleteButton entity="SitePending" id={p.id} label="pending item" onDeleted={onDeleted} />
    </li>
  );
}

function Photos({ list, onOpen }) {
  if (!list?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {list.map((src, i) => (
        <button key={i} type="button" onClick={() => onOpen(src)} className="h-16 w-16 overflow-hidden rounded-md border border-border" aria-label={`Open photo ${i + 1}`}>
          <img src={src} alt="" className="h-full w-full object-cover" />
        </button>
      ))}
    </div>
  );
}

function Info({ k, v, icon: Icon }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{k}</span>
      <span className="flex items-center gap-1 text-right font-medium">{Icon ? <Icon className="h-3.5 w-3.5" /> : null}{v || "—"}</span>
    </div>
  );
}

function buildTimeline(site, clogs = [], cpay = [], money = true) {
  const t = [];
  const jobIds = new Set(site.jobs.map((j) => j.id));
  clogs.filter((l) => jobIds.has(l.job_id)).forEach((l) => {
    const job = site.jobs.find((j) => j.id === l.job_id);
    const qty = job.basis === "fixed" ? `${l.percent}% finished` : job.basis === "sqft" ? `${l.sqft} sqft` : `${l.days} day${Number(l.days) === 1 ? "" : "s"}`;
    t.push({ key: `cl${l.id}`, date: l.date, who: l.contractor_name, dot: "bg-amber-500", title: `Contractor work: ${qty}${money ? ` · ₹${(Number(l.amount) || 0).toLocaleString("en-IN")}` : ""}`, body: l.note });
  });
  cpay.filter((p) => jobIds.has(p.job_id)).forEach((p) => t.push({ key: `cp${p.id}`, date: p.date, who: p.contractor_name, dot: "bg-muted-foreground", title: `${p.type === "advance" ? "Advance" : "Paid"} ₹${(Number(p.amount) || 0).toLocaleString("en-IN")} to contractor` }));
  site.updates.forEach((u) => t.push({ key: `u${u.id}`, date: u.date, who: u.staff_name, dot: "bg-clay", title: `Daily update · ${Number(u.progress) || 0}% done${u.stage_to ? ` · moved to ${stageLabel(u.stage_to)}` : ""}`, body: u.note, photos: u.photos }));
  site.issues.forEach((i) => {
    t.push({ key: `i${i.id}`, date: i.reported_date, who: i.reported_by, dot: "bg-rose-600", title: `Issue reported: ${i.title}`, body: i.details, photos: i.photos });
    if (i.status === "resolved") t.push({ key: `r${i.id}`, date: i.resolved_date, who: i.resolved_by, dot: "bg-emerald-600", title: `Issue resolved: ${i.title}`, body: i.resolution });
  });
  site.pending.filter((p) => p.done).forEach((p) => t.push({ key: `p${p.id}`, date: p.done_date, who: p.done_by || p.owner_staff_name, dot: "bg-sky-600", title: `Done: ${p.title}` }));
  return t.filter((x) => x.date).sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.key.localeCompare(b.key));
}

/* ---------- Team board ---------- */

function TeamBoardPage() {
  const d = useSiteData();
  const [assign, setAssign] = useState(null); // staff member
  const activeStaff = d.staff.filter((s) => s.status !== "inactive");
  const teamByStaff = groupBy(d.team, "staff_id");
  const siteOf = Object.fromEntries(d.sites.map((s) => [s.id, s]));
  const unassigned = activeStaff.filter((s) => !(teamByStaff[s.id] || []).some((a) => siteOf[a.site_id]?.status === "active"));
  const sitesNoTeam = d.sites.filter((s) => s.status === "active" && !s.team.length && !s.crews.length);

  const endAssignment = async (a) => {
    try {
      await base44.entities.SiteAssignment.update(a.id, { active: false, to_date: d.today });
      toast.success(`${a.staff_name} removed from ${a.site_name}`);
      d.reload();
    } catch {
      toast.error("Could not update the team");
    }
  };

  return (
    <>
      <PageHeader eyebrow="Sites" title="Team board" description="Your staff and outside contractors: who is at which site, and what each still owes." actions={<Button className="gap-1.5" onClick={() => setAssign({})} disabled={!activeStaff.length}><UserPlus className="h-4 w-4" /> Assign someone</Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div><p className="eyebrow">On a site</p><p className="num font-display text-3xl">{activeStaff.length - unassigned.length}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Not on any site</p><p className={cn("num font-display text-3xl", unassigned.length && "text-clay")}>{unassigned.length}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Sites with no team</p><p className={cn("num font-display text-3xl", sitesNoTeam.length && "text-clay")}>{sitesNoTeam.length}</p></div>
      </div>
      {sitesNoTeam.length ? (
        <div className="panel mb-5 flex flex-wrap items-center gap-2 border-amber-300 bg-amber-50/60 p-4 text-[13px] dark:border-amber-800 dark:bg-amber-950/30">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <span className="font-semibold">No one assigned:</span>
          {sitesNoTeam.map((s) => <Link key={s.id} to="/sites/$siteId" params={{ siteId: s.id }} className="rounded-full bg-card px-3 py-1.5 font-medium ring-1 ring-inset ring-border hover:bg-muted">{s.name}</Link>)}
        </div>
      ) : null}
      <TableCard>
        {activeStaff.length === 0 ? (
          <EmptyState icon={HardHat} title="No staff yet" description="Add your team under Staff, then assign them to sites here." action={<Button asChild><Link to="/staff">Go to staff</Link></Button>} />
        ) : (
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Person</th>
                <th className="px-5 py-2.5 font-semibold">Working at</th>
                <th className="px-5 py-2.5 text-right font-semibold">Open items</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {activeStaff.map((s) => {
                const mine = (teamByStaff[s.id] || []).filter((a) => siteOf[a.site_id] && siteOf[a.site_id].status !== "completed");
                const myPending = d.pending.filter((p) => !p.done && p.owner_staff_id === s.id);
                const myIssues = d.issues.filter((i) => isOpenIssue(i) && i.assigned_staff_id === s.id);
                const late = myPending.filter((p) => isOverdue(p, d.today)).length;
                return (
                  <tr key={s.id} className="align-top hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <Link to="/staff/$staffId" params={{ staffId: s.id }} className="text-[14px] font-semibold hover:underline">{s.name}</Link>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">{s.role || "—"}{s.phone ? ` · ${s.phone}` : ""}</p>
                    </td>
                    <td className="px-5 py-3">
                      {mine.length === 0 ? (
                        <span className="text-[13px] font-semibold text-clay">Not on any site</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {mine.map((a) => (
                            <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-card py-1 pl-3 pr-1 text-[12.5px] ring-1 ring-inset ring-border">
                              <Link to="/sites/$siteId" params={{ siteId: a.site_id }} className="font-medium hover:underline">{a.site_name}</Link>
                              <span className="text-muted-foreground">· {label(SITE_ROLES, a.role)}</span>
                              <button type="button" onClick={() => endAssignment(a)} aria-label={`Remove from ${a.site_name}`} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"><X className="h-3 w-3" /></button>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right text-[13px]">
                      <span className="num font-semibold">{myPending.length + myIssues.length}</span>
                      {late ? <p className="text-[12px] font-semibold text-clay">{late} overdue</p> : null}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button variant="outline" className="h-9 gap-1" onClick={() => setAssign(s)}><Plus className="h-4 w-4" /> Site</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </TableCard>
      <div className="mt-6">
        <TableCard title="Outside contractors" subtitle="Hired per site by the day, per sqft or fixed amount" action={<Button asChild variant="outline"><Link to="/contractors">All contractors</Link></Button>}>
          {d.contractors.filter((c) => c.status !== "inactive").length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">No contractors yet. Add them under Contractors, then hire them from a site page.</p>
          ) : (
            <table className="w-full min-w-[600px] text-left">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                  <th className="px-5 py-2.5 font-semibold">Contractor</th>
                  <th className="px-5 py-2.5 font-semibold">Working at</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {d.contractors.filter((c) => c.status !== "inactive").map((c) => {
                  const jobs = d.cjobs.filter((j) => j.contractor_id === c.id);
                  const live = jobs.filter((j) => j.status !== "done" && siteOf[j.site_id]?.status !== "completed");
                  const due = ledger(jobs, d.clogs, d.cpay.filter((p) => p.contractor_id === c.id)).due;
                  return (
                    <tr key={c.id} className="align-top hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <Link to="/contractors/$contractorId" params={{ contractorId: c.id }} className="text-[14px] font-semibold hover:underline">{c.name}</Link>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">{[c.trade, c.phone].filter(Boolean).join(" · ")}</p>
                      </td>
                      <td className="px-5 py-3">
                        {live.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {live.map((j) => (
                              <Link key={j.id} to="/sites/$siteId" params={{ siteId: j.site_id }} className="rounded-full bg-card px-3 py-1.5 text-[12.5px] ring-1 ring-inset ring-border hover:bg-muted">
                                <span className="font-medium">{j.site_name}</span> <span className="text-muted-foreground">· {rateText(j)}</span>
                              </Link>
                            ))}
                          </div>
                        ) : <span className="text-[13px] text-muted-foreground">Free</span>}
                      </td>
                      <td className={`num px-5 py-3 text-right text-[13px] font-semibold ${due > 0 ? "text-clay" : ""}`}>{inr(due)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </TableCard>
      </div>
      <AssignDialog open={!!assign} onOpenChange={(v) => !v && setAssign(null)} staffMember={assign?.id ? assign : null} sites={d.sites} staff={d.staff} current={d.team} onSaved={d.reload} />
    </>
  );
}

