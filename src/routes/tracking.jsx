// Site check-in with GPS: "My day" for people in the field, "Field tracking" for the owner.
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { MapPin, LogIn, LogOut, LocateFixed, ShieldCheck, Navigation, UserRound, Clock, AlertTriangle, CheckCircle2, Copy, CircleSlash, Users } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import FieldMap from "@/components/tracking/FieldMap";
import useCollection from "@/hooks/useCollection";
import useAuth from "@/hooks/useAuth";
import { identityOf, scopeSiteIds } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, todayISO } from "@/lib/format";
import { cn } from "@/lib/utils";
import { STATUS, dayStatus, distanceM, fmtDistance, getPosition, mapsLink, minutesOf, nowParts, siteHasLocation, sitePoint, DEFAULT_RADIUS, DEFAULT_START } from "@/lib/geo";

export const CheckinRoute = page("/checkin", MyDayPage);
export const TrackingRoute = page("/tracking", TrackingPage);

const ME_KEY = "lecasa-me";
const readMe = () => {
  try {
    return JSON.parse(localStorage.getItem(ME_KEY) || "null");
  } catch {
    return null;
  }
};
const writeMe = (v) => {
  try {
    if (v) localStorage.setItem(ME_KEY, JSON.stringify(v));
    else localStorage.removeItem(ME_KEY);
  } catch {
    /* private mode */
  }
};

export function useTrackingData(date) {
  const big = { limit: 5000 };
  const sites = useCollection("Site", { ...big, sort: "name" });
  const team = useCollection("SiteAssignment", big);
  const jobs = useCollection("ContractorJob", big);
  const staff = useCollection("Staff", { ...big, sort: "name" });
  const contractors = useCollection("Contractor", { ...big, sort: "name" });
  const checkins = useCollection("SiteCheckin", { ...big, query: { date }, sort: "at" });
  const consent = useCollection("TrackingConsent", big);

  const people = useMemo(() => {
    const siteOf = Object.fromEntries(sites.items.filter((s) => s.status === "active").map((s) => [s.id, s]));
    const out = [];
    team.items.filter((a) => a.active && siteOf[a.site_id]).forEach((a) => out.push({ key: `s${a.id}`, id: a.staff_id, name: a.staff_name, type: "staff", role: a.role, site: siteOf[a.site_id] }));
    jobs.items.filter((j) => j.status !== "done" && siteOf[j.site_id]).forEach((j) => out.push({ key: `c${j.id}`, id: j.contractor_id, name: j.contractor_name, type: "contractor", role: "Contractor", site: siteOf[j.site_id] }));
    return out;
  }, [sites.items, team.items, jobs.items]);

  const reload = () => [sites, team, jobs, staff, contractors, checkins, consent].forEach((c) => c.reload());
  return {
    sites: sites.items, people, assignments: team.items, jobs: jobs.items, staff: staff.items, contractors: contractors.items, checkins: checkins.items, consent: consent.items,
    loading: [sites, team, jobs, checkins].some((c) => c.loading), reload,
  };
}

/* ---------- My day (for staff and contractors, on their phone) ---------- */

function MyDayPage() {
  const today = todayISO();
  const d = useTrackingData(today);
  const { user } = useAuth();
  const fixed = identityOf(user);
  const [picked, setMe] = useState(readMe);
  const me = fixed || picked;
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState("");
  const [last, setLast] = useState(null);

  const everyone = useMemo(() => {
    const deployed = new Set(d.people.map((p) => `${p.type}:${p.id}`));
    const rows = [
      ...d.staff.filter((s) => s.status !== "inactive").map((s) => ({ value: `staff:${s.id}`, label: s.name, type: "staff", id: s.id, name: s.name })),
      ...d.contractors.filter((c) => c.status !== "inactive").map((c) => ({ value: `contractor:${c.id}`, label: `${c.name} (contractor)`, type: "contractor", id: c.id, name: c.name })),
    ];
    return rows.sort((a, b) => Number(deployed.has(b.value)) - Number(deployed.has(a.value)) || a.label.localeCompare(b.label));
  }, [d.staff, d.contractors, d.people]);

  const mySites = me ? d.people.filter((p) => p.type === me.type && p.id === me.id) : [];
  const myRows = dayStatus(mySites, d.checkins);
  const agreed = me && d.consent.some((c) => c.person_id === me.id && c.person_type === me.type);

  const choose = () => {
    const row = everyone.find((r) => r.value === pick);
    if (!row) return;
    const v = { type: row.type, id: row.id, name: row.name };
    writeMe(v);
    setMe(v);
  };

  const agree = async () => {
    await base44.entities.TrackingConsent.create({ person_id: me.id, person_type: me.type, person_name: me.name, at: new Date().toISOString(), text: CONSENT_TEXT });
    d.reload();
  };

  const record = async (row, kind) => {
    setBusy(`${row.key}${kind}`);
    try {
      const pos = await getPosition();
      const target = sitePoint(row.site);
      const distance = target ? distanceM(pos, target) : null;
      const radius = Number(row.site.radius) || DEFAULT_RADIUS;
      const within = distance == null ? null : distance <= radius + Math.min(pos.accuracy || 0, 100);
      const t = nowParts();
      await base44.entities.SiteCheckin.create({
        person_id: me.id, person_name: me.name, person_type: me.type, site_id: row.site.id, site_name: row.site.name,
        kind, date: t.date, time: t.time, at: t.at, lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, distance_m: distance, within,
      });
      if (me.type === "staff") await markAttendance(me, t, kind);
      setLast({ kind, site: row.site.name, distance, within, time: t.time, accuracy: pos.accuracy });
      if (within === false) toast.warning(`Recorded, but you are ${fmtDistance(distance)} from ${row.site.name}. The office will see this.`);
      else toast.success(kind === "in" ? `Checked in at ${row.site.name}` : `Checked out of ${row.site.name}`);
      d.reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader eyebrow="Sites" title="My day" description="Check in when you reach your site and check out when you leave. Your location is taken only when you tap." />

      {!me ? (
        <div className="panel p-5">
          <p className="text-[15px] font-semibold">Check in for someone</p>
          <p className="mt-1 text-[13px] text-muted-foreground">Owners don't check in. Field logins land here and check in as themselves. Pick a person to see or test their screen.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <Picker id="me-pick" value={pick} onChange={setPick} options={everyone} placeholder="Choose your name" className="flex-1" />
            <Button onClick={choose} disabled={!pick}>Continue</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="panel flex items-center justify-between gap-3 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-clay/15 text-clay"><UserRound className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold">{me.name}</p>
                <p className="text-[12px] text-muted-foreground">{me.type === "contractor" ? "Contractor" : "Staff"} · {formatDate(today)}</p>
              </div>
            </div>
            {fixed ? null : <button type="button" className="min-h-[40px] rounded-md px-3 text-[13px] font-semibold text-muted-foreground hover:bg-muted" onClick={() => { writeMe(null); setMe(null); setLast(null); }}>Change person</button>}
          </div>

          {!agreed ? (
            <div className="panel mt-4 p-5">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-clay" />
                <div>
                  <p className="text-[15px] font-semibold">Location for site check-in</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{CONSENT_TEXT}</p>
                </div>
              </div>
              <Button className="mt-4 w-full" onClick={agree}>I agree</Button>
            </div>
          ) : (
            <>
              {last ? (
                <div className={cn("mt-4 rounded-xl border p-4", last.within === false ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100" : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100")} role="status">
                  <p className="text-[15px] font-semibold">{last.kind === "in" ? "Checked in" : "Checked out"} at {last.time}</p>
                  <p className="mt-0.5 text-[13px]">{last.site} · {last.distance == null ? "site location not set" : last.within ? `${fmtDistance(last.distance)} from site` : `${fmtDistance(last.distance)} away from the site`} · GPS within {last.accuracy} m</p>
                </div>
              ) : null}

              <div className="mt-4 space-y-3">
                {!myRows.length ? (
                  <EmptyState icon={MapPin} title="No site today" description="You are not deployed to any active site. Ask the office to assign you." />
                ) : (
                  myRows.map((r) => {
                    const inside = r.state === "on_site" || r.state === "away";
                    return (
                      <div key={r.key} className="panel p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[16px] font-semibold">{r.site.name}</p>
                            <p className="text-[12px] text-muted-foreground">{[r.site.address, r.site.city].filter(Boolean).join(", ") || "No address"} · starts {r.site.start_time || DEFAULT_START}</p>
                          </div>
                          <StatusPill label={STATUS[r.state].label} tone={STATUS[r.state].tone} />
                        </div>
                        {r.checkins.length ? (
                          <p className="mt-2 text-[12px] text-muted-foreground">{r.checkins.map((c) => `${c.kind === "in" ? "In" : "Out"} ${c.time}`).join(" · ")}</p>
                        ) : null}
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <Button className="h-12 gap-2 text-[15px]" disabled={!!busy || inside} onClick={() => record(r, "in")}>
                            <LogIn className="h-5 w-5" /> {busy === `${r.key}in` ? "Getting GPS…" : "Check in"}
                          </Button>
                          <Button variant="outline" className="h-12 gap-2 text-[15px]" disabled={!!busy || !inside} onClick={() => record(r, "out")}>
                            <LogOut className="h-5 w-5" /> {busy === `${r.key}out` ? "Getting GPS…" : "Check out"}
                          </Button>
                        </div>
                        {sitePoint(r.site) ? (
                          <a href={mapsLink(sitePoint(r.site))} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 text-[13px] font-semibold text-clay hover:underline"><Navigation className="h-4 w-4" /> Directions to site</a>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

const CONSENT_TEXT =
  "LeCasa records your GPS location and the time only when you tap Check in or Check out, to confirm you reached the site you were sent to. Staff check-ins also mark your attendance. The owner and supervisors can see these records. Nothing is tracked in the background.";

async function markAttendance(me, t, kind) {
  const rows = await base44.entities.Attendance.filter({ staff_id: me.id, date: t.date }, { limit: 5 });
  const existing = rows[0];
  if (kind === "in") {
    if (!existing) await base44.entities.Attendance.create({ staff_id: me.id, staff_name: me.name, date: t.date, status: "present", check_in: t.time, notes: "Site check-in" });
    else if (!existing.check_in) await base44.entities.Attendance.update(existing.id, { check_in: t.time, status: existing.status === "absent" ? "present" : existing.status });
  } else if (existing) {
    await base44.entities.Attendance.update(existing.id, { check_out: t.time });
  }
}

/* ---------- Field tracking (owner) ---------- */

const FILTERS = {
  all: () => true,
  on_site: (r) => r.state === "on_site",
  away: (r) => r.state === "away" || r.checkins.some((c) => c.within === false),
  missing: (r) => r.state === "missing",
  late: (r) => r.late,
};

function hoursOn(r) {
  const ins = r.checkins.filter((c) => c.kind === "in");
  const outs = r.checkins.filter((c) => c.kind === "out");
  if (!ins.length || !outs.length) return null;
  const mins = minutesOf(outs[outs.length - 1].time) - minutesOf(ins[0].time);
  return mins > 0 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m` : null;
}

function TrackingPage() {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const d = useTrackingData(date);
  const { user } = useAuth();
  const [filter, setFilter] = useState("all");
  const isToday = date === today;
  const scope = user?.role === "owner" ? null : scopeSiteIds(user, d.assignments, d.jobs);
  const people = scope ? d.people.filter((p) => scope.has(p.site.id)) : d.people;
  const rows = useMemo(() => dayStatus(people, d.checkins, { isToday }), [people, d.checkins, isToday]);
  const shown = rows.filter(FILTERS[filter]);
  const count = (k) => rows.filter(FILTERS[k]).length;
  const visibleSites = d.sites.filter((s) => s.status === "active" && (!scope || scope.has(s.id)));
  const noPoint = visibleSites.filter((s) => !siteHasLocation(s));
  const strays = scope ? [] : d.checkins.filter((c) => !rows.some((r) => r.id === c.person_id && r.site.id === c.site_id));
  const show = (k) => {
    setFilter(k);
    requestAnimationFrame(() => document.getElementById("field-list")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const link = `${window.location.href.split("#")[0]}#/checkin`;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Check-in link copied. Send it to your team on WhatsApp.");
    } catch {
      toast.message(link);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Sites"
        title="Field tracking"
        description="Who reached the site they were deployed to, when, and how far they were from it."
        actions={
          <>
            <Input type="date" id="track-date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} className="w-auto" />
            <Button variant="outline" className="gap-1.5" onClick={copyLink}><Copy className="h-4 w-4" /> Copy check-in link</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="On site" value={count("on_site")} hint={`of ${rows.length} deployed`} icon={CheckCircle2} onClick={() => show("on_site")} active={filter === "on_site"} />
        <StatCard label="Away from site" value={count("away")} hint="Checked in outside the site" icon={AlertTriangle} tone={count("away") ? "clay" : undefined} onClick={() => show("away")} active={filter === "away"} />
        <StatCard label="Not checked in" value={count("missing")} hint={isToday ? "30 min after start time" : "No check-in that day"} icon={CircleSlash} tone={count("missing") ? "clay" : undefined} onClick={() => show("missing")} active={filter === "missing"} />
        <StatCard label="Late" value={count("late")} hint="15 min after start time" icon={Clock} onClick={() => show("late")} active={filter === "late"} />
      </div>

      {noPoint.length ? (
        <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          Location not set for {noPoint.map((s, i) => (
            <span key={s.id}>{i ? ", " : ""}<Link to="/sites/$siteId" params={{ siteId: s.id }} className="font-semibold underline">{s.name}</Link></span>
          ))}. Check-ins there can't be verified. Open the site, tap Edit and use "Use my current location" while standing at the site.
        </div>
      ) : null}

      <div className="mt-6"><FieldMap sites={visibleSites} rows={rows} /></div>

      <div id="field-list" className="mt-6 scroll-mt-20">
        <TableCard
          title={filter === "all" ? "Everyone deployed" : `${{ on_site: "On site", away: "Away from site", missing: "Not checked in", late: "Late" }[filter]}`}
          subtitle={`${formatDate(date)} · ${shown.length} of ${rows.length}`}
          action={filter !== "all" ? <Button variant="ghost" size="sm" onClick={() => setFilter("all")}>Show all</Button> : null}
        >
          {!rows.length ? (
            <EmptyState icon={Users} title="No one deployed" description="Assign staff or contractors to an active site first." />
          ) : !shown.length ? (
            <p className="p-5 text-[13px] text-muted-foreground">No one in this list.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="text-left text-[12px] text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="px-4 py-2.5 font-medium">Person</th>
                    <th className="px-4 py-2.5 font-medium">Site</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">In</th>
                    <th className="px-4 py-2.5 font-medium">Out</th>
                    <th className="px-4 py-2.5 font-medium">Distance</th>
                    <th className="px-4 py-2.5 font-medium">Hours</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const lastOut = [...r.checkins].reverse().find((c) => c.kind === "out");
                    const far = r.checkins.find((c) => c.within === false);
                    return (
                      <tr key={r.key} className="border-b border-border last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-semibold">{r.name}</p>
                          <p className="text-[12px] text-muted-foreground">{r.type === "contractor" ? "Contractor" : r.role || "Staff"}</p>
                        </td>
                        <td className="px-4 py-3"><Link to="/sites/$siteId" params={{ siteId: r.site.id }} className="hover:underline">{r.site.name}</Link><p className="text-[12px] text-muted-foreground">starts {r.site.start_time || DEFAULT_START}</p></td>
                        <td className="px-4 py-3"><StatusPill label={STATUS[r.state].label} tone={STATUS[r.state].tone} />{r.late ? <span className="ml-1.5 text-[12px] font-semibold text-amber-700 dark:text-amber-400">late</span> : null}</td>
                        <td className="num px-4 py-3">{r.firstIn?.time || "—"}</td>
                        <td className="num px-4 py-3">{lastOut?.time || "—"}</td>
                        <td className="px-4 py-3">
                          {r.last ? (
                            <a href={mapsLink(r.last)} target="_blank" rel="noreferrer" className={cn("num inline-flex items-center gap-1 hover:underline", far && "font-semibold text-rose-600 dark:text-rose-400")}>
                              <LocateFixed className="h-3.5 w-3.5" /> {fmtDistance((far || r.last).distance_m)}
                            </a>
                          ) : "—"}
                        </td>
                        <td className="num px-4 py-3">{hoursOn(r) || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TableCard>
      </div>

      {strays.length ? (
        <div className="mt-6">
          <TableCard title="Check-ins at sites they are not assigned to" subtitle={`${strays.length} on ${formatDate(date)}`}>
            <ul className="divide-y divide-border text-[13px]">
              {strays.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span><b>{c.person_name}</b> · {c.site_name}</span>
                  <span className="num text-muted-foreground">{c.kind === "in" ? "In" : "Out"} {c.time} · {fmtDistance(c.distance_m)}</span>
                </li>
              ))}
            </ul>
          </TableCard>
        </div>
      ) : null}

      <p className="mt-6 text-[12px] text-muted-foreground">
        Location is recorded only when a person taps Check in or Check out on <Link to="/checkin" className="underline">My day</Link>. Each person agrees to this once on their phone.
      </p>
    </div>
  );
}

