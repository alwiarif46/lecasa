import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, X, LocateFixed } from "lucide-react";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/lib/format";
import { compressPhoto } from "@/lib/photos";
import { PENDING_TYPES, PRIORITIES, SITE_ROLES, SITE_STATUS, STAGES } from "@/lib/sites";
import { cn } from "@/lib/utils";
import { DEFAULT_RADIUS, DEFAULT_START, getPosition, parseLocation, siteHasLocation } from "@/lib/geo";

const fail = (err, what) => toast.error(err?.code === "quota" ? "Storage is full. Remove old photos or move to the shared database." : `Could not save this ${what}`);
const staffOptions = (staff) => staff.filter((s) => s.status !== "inactive").map((s) => ({ value: s.id, label: s.role ? `${s.name} · ${s.role}` : s.name }));
const nameOf = (staff, id) => staff.find((s) => s.id === id)?.name || "";

/* ---------- Photos ---------- */

export function PhotoPicker({ photos, onChange, max = 4 }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const add = async (files) => {
    setBusy(true);
    try {
      const room = max - photos.length;
      const next = [];
      for (const f of [...files].slice(0, room)) next.push(await compressPhoto(f));
      onChange([...photos, ...next]);
    } catch {
      toast.error("Could not read one of the photos");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((src, i) => (
        <div key={i} className="relative h-20 w-20 overflow-hidden rounded-lg border border-border">
          <img src={src} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
          <button type="button" onClick={() => onChange(photos.filter((_, j) => j !== i))} aria-label="Remove photo" className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white">
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
      {photos.length < max ? (
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input text-[11px] text-muted-foreground hover:bg-muted">
          <Camera className="h-5 w-5" />
          {busy ? "Adding…" : "Add photo"}
        </button>
      ) : null}
      <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => add(e.target.files)} />
    </div>
  );
}

/* ---------- Site ---------- */

const SITE_BLANK = { name: "", party_id: "", address: "", city: "", stage: "survey", status: "active", start_date: "", target_date: "", value: "", contact_name: "", contact_phone: "", hold_reason: "", notes: "", lat: "", lng: "", radius: DEFAULT_RADIUS, start_time: DEFAULT_START };

export function SiteDialog({ open, onOpenChange, record, parties = [], onSaved }) {
  const [form, setForm] = useState(SITE_BLANK);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [paste, setPaste] = useState("");
  const useHere = async () => {
    setLocating(true);
    try {
      const pos = await getPosition();
      setForm((f) => ({ ...f, lat: pos.lat.toFixed(6), lng: pos.lng.toFixed(6) }));
      toast.success(`Location set (accurate to about ${pos.accuracy} m)`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLocating(false);
    }
  };
  const applyPaste = (text) => {
    setPaste(text);
    const p = parseLocation(text);
    if (p) setForm((f) => ({ ...f, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }));
  };
  useEffect(() => {
    if (open) {
      setForm(record ? { ...SITE_BLANK, ...record } : { ...SITE_BLANK, start_date: todayISO() });
      setPaste("");
    }
  }, [open, record]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Site name is required");
    const party = parties.find((p) => p.id === form.party_id);
    setSaving(true);
    try {
      const payload = {
        ...form, name: form.name.trim(), party_name: party?.name || form.party_name || "", value: Number(form.value) || 0,
        lat: form.lat === "" ? "" : Number(form.lat), lng: form.lng === "" ? "" : Number(form.lng), radius: Number(form.radius) || DEFAULT_RADIUS,
      };
      const saved = record?.id ? await base44.entities.Site.update(record.id, payload) : await base44.entities.Site.create(payload);
      toast.success(record?.id ? "Site updated" : "Site added");
      onOpenChange(false);
      onSaved?.(saved);
    } catch (err) {
      fail(err, "site");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit site" : "Add site"} description="A job location where your team installs or services doors and windows." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Site name" className="sm:col-span-2"><Input id="site-name" value={form.name} onChange={set("name")} placeholder="Greenfield Towers, Block B" /></Field>
        <Field label="Client (party)"><Picker value={form.party_id} onChange={setVal("party_id")} placeholder="Choose a party" options={parties.map((p) => ({ value: p.id, label: p.name }))} /></Field>
        <Field label="Site value (₹)"><Input id="site-value" type="number" min="0" value={form.value} onChange={set("value")} /></Field>
        <Field label="Address"><Input id="site-address" value={form.address} onChange={set("address")} /></Field>
        <Field label="City"><Input id="site-city" value={form.city} onChange={set("city")} /></Field>
        <Field label="Contact at site"><Input id="site-contact" value={form.contact_name} onChange={set("contact_name")} /></Field>
        <Field label="Contact phone"><Input id="site-phone" value={form.contact_phone} onChange={set("contact_phone")} /></Field>
        <Field label="Stage"><Picker value={form.stage} onChange={setVal("stage")} options={STAGES} /></Field>
        <Field label="Status"><Picker value={form.status} onChange={setVal("status")} options={SITE_STATUS} /></Field>
        {form.status === "on_hold" ? <Field label="Why on hold" className="sm:col-span-2"><Input id="site-hold" value={form.hold_reason} onChange={set("hold_reason")} placeholder="Client travelling till 15th" /></Field> : null}
        <Field label="Start date"><Input id="site-start" type="date" value={form.start_date} onChange={set("start_date")} /></Field>
        <Field label="Target finish date"><Input id="site-target" type="date" value={form.target_date} onChange={set("target_date")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea id="site-notes" value={form.notes} onChange={set("notes")} rows={2} placeholder="Scope, floors, special instructions" /></Field>
        <div className="rounded-lg border border-border p-4 sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-semibold">Site location for check-in</p>
              <p className="text-[12px] text-muted-foreground">{siteHasLocation(form) ? `Set: ${Number(form.lat).toFixed(5)}, ${Number(form.lng).toFixed(5)}` : "Not set. People can check in, but distance can't be verified."}</p>
            </div>
            <button type="button" onClick={useHere} disabled={locating} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-input bg-card px-3 text-[13px] font-semibold hover:bg-muted">
              <LocateFixed className="h-4 w-4" /> {locating ? "Locating…" : "Use my current location"}
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Or paste a Google Maps link" className="sm:col-span-2"><Input id="site-paste" value={paste} onChange={(e) => applyPaste(e.target.value)} placeholder="https://maps.google.com/… or 34.0700, 74.8160" /></Field>
            <Field label="Latitude"><Input id="site-lat" value={form.lat} onChange={set("lat")} inputMode="decimal" /></Field>
            <Field label="Longitude"><Input id="site-lng" value={form.lng} onChange={set("lng")} inputMode="decimal" /></Field>
            <Field label="Allowed distance (m)" hint="Check-ins farther than this are flagged."><Input id="site-radius" type="number" min="50" value={form.radius} onChange={set("radius")} /></Field>
            <Field label="Work starts at" hint="Late and missing flags use this time."><Input id="site-start-time" type="time" value={form.start_time} onChange={set("start_time")} /></Field>
          </div>
        </div>
      </div>
    </FormDialog>
  );
}

/* ---------- Daily update ---------- */

export function UpdateDialog({ open, onOpenChange, site, staff = [], reporter, onSaved }) {
  const blank = () => ({ date: todayISO(), staff_id: reporter?.id || "", progress: site?.progress ?? "", stage: site?.stage || "", note: "", photos: [] });
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, site?.id]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.note.trim()) return toast.error("Write what happened today");
    if (!form.staff_id) return toast.error("Pick who is reporting");
    setSaving(true);
    try {
      const progress = Math.min(100, Math.max(0, Number(form.progress) || 0));
      await base44.entities.SiteUpdate.create({
        site_id: site.id, date: form.date, staff_id: form.staff_id, staff_name: reporter?.id === form.staff_id ? reporter.name : nameOf(staff, form.staff_id), reporter_type: reporter?.type || "staff", progress, note: form.note.trim(), photos: form.photos,
        stage_from: site.stage !== form.stage ? site.stage : undefined, stage_to: site.stage !== form.stage ? form.stage : undefined,
      });
      await base44.entities.Site.update(site.id, { progress, stage: form.stage || site.stage, last_update: form.date });
      toast.success("Update posted");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "update");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Daily site update" description={site?.name} submitLabel="Post update">
      <div className="grid grid-cols-2 gap-4">
        {reporter ? null : <Field label="Reported by"><Picker value={form.staff_id} onChange={setVal("staff_id")} placeholder="Choose" options={staffOptions(staff)} /></Field>}
        <Field label="Date" className={reporter ? "col-span-2" : undefined}><Input id="upd-date" type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Work done so far (%)"><Input id="upd-progress" type="number" min="0" max="100" value={form.progress} onChange={set("progress")} /></Field>
        <Field label="Stage now"><Picker value={form.stage} onChange={setVal("stage")} options={STAGES} /></Field>
        <Field label="What happened today" className="col-span-2"><Textarea id="upd-note" value={form.note} onChange={set("note")} rows={4} placeholder="Work done, what is left, anything you need" /></Field>
        <Field label="Photos" className="col-span-2"><PhotoPicker photos={form.photos} onChange={setVal("photos")} /></Field>
      </div>
    </FormDialog>
  );
}

/* ---------- Issue ---------- */

export function IssueDialog({ open, onOpenChange, site, sites = [], record, staff = [], reporter, onSaved }) {
  const blank = () => ({ site_id: site?.id || "", title: "", details: "", priority: "medium", blocking: false, assigned_staff_id: "", reported_by_id: "", due_date: "", photos: [] });
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(record ? { ...blank(), ...record } : blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, site?.id]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.site_id) return toast.error("Pick the site");
    if (!form.title.trim()) return toast.error("Describe the issue in a few words");
    setSaving(true);
    try {
      const payload = {
        ...form,
        title: form.title.trim(),
        site_name: sites.find((s) => s.id === form.site_id)?.name || site?.name || "",
        assigned_staff_name: nameOf(staff, form.assigned_staff_id),
        reported_by: reporter ? reporter.name : nameOf(staff, form.reported_by_id) || record?.reported_by || "",
        ...(reporter ? { reported_by_id: reporter.id, reporter_type: reporter.type } : {}),
      };
      if (record?.id) await base44.entities.SiteIssue.update(record.id, payload);
      else await base44.entities.SiteIssue.create({ ...payload, status: "open", reported_date: todayISO() });
      toast.success(record?.id ? "Issue updated" : "Issue reported");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "issue");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit issue" : "Report an issue"} description="Anything stopping or slowing the work at site." submitLabel={record?.id ? "Save" : "Report issue"}>
      <div className="grid grid-cols-2 gap-4">
        {!site ? <Field label="Site" className="col-span-2"><Picker value={form.site_id} onChange={setVal("site_id")} placeholder="Choose site" options={sites.map((s) => ({ value: s.id, label: s.name }))} /></Field> : null}
        <Field label="Issue" className="col-span-2"><Input id="iss-title" value={form.title} onChange={set("title")} placeholder="Glass short by 3 panes" /></Field>
        <Field label="Details" className="col-span-2"><Textarea id="iss-details" value={form.details} onChange={set("details")} rows={3} /></Field>
        <Field label="Priority"><Picker value={form.priority} onChange={setVal("priority")} options={PRIORITIES} /></Field>
        <Field label="Fix by"><Input id="iss-due" type="date" value={form.due_date} onChange={set("due_date")} /></Field>
        {reporter ? null : <Field label="Who will fix it"><Picker value={form.assigned_staff_id} onChange={setVal("assigned_staff_id")} placeholder="Assign" options={staffOptions(staff)} /></Field>}
        {reporter ? null : <Field label="Reported by"><Picker value={form.reported_by_id} onChange={setVal("reported_by_id")} placeholder="Choose" options={staffOptions(staff)} /></Field>}
        <label className="col-span-2 flex min-h-[44px] items-center gap-3 rounded-lg border border-border px-3 text-[13px]">
          <input id="iss-blocking" type="checkbox" checked={!!form.blocking} onChange={(e) => setForm((f) => ({ ...f, blocking: e.target.checked }))} className="h-4 w-4" />
          Work at site is stopped until this is fixed
        </label>
        <Field label="Photos" className="col-span-2"><PhotoPicker photos={form.photos || []} onChange={setVal("photos")} /></Field>
      </div>
    </FormDialog>
  );
}

export function ResolveDialog({ open, onOpenChange, issue, staff = [], onSaved }) {
  const [note, setNote] = useState("");
  const [by, setBy] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setNote("");
      setBy(issue?.assigned_staff_id || "");
    }
  }, [open, issue]);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await base44.entities.SiteIssue.update(issue.id, { status: "resolved", resolution: note.trim(), resolved_date: todayISO(), resolved_by: nameOf(staff, by) });
      toast.success("Issue closed");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "issue");
    } finally {
      setSaving(false);
    }
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Close issue" description={issue?.title} submitLabel="Mark resolved">
      <Field label="Fixed by"><Picker value={by} onChange={setBy} placeholder="Choose" options={staffOptions(staff)} /></Field>
      <Field label="How it was fixed"><Textarea id="res-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} /></Field>
    </FormDialog>
  );
}

/* ---------- Pending item ---------- */

export function PendingDialog({ open, onOpenChange, site, record, staff = [], onSaved }) {
  const blank = () => ({ title: "", type: "work", owner_staff_id: "", due_date: "", notes: "" });
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(record ? { ...blank(), ...record } : blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error("Write what is pending");
    setSaving(true);
    try {
      const payload = { ...form, title: form.title.trim(), site_id: site.id, site_name: site.name, owner_staff_name: nameOf(staff, form.owner_staff_id) };
      if (record?.id) await base44.entities.SitePending.update(record.id, payload);
      else await base44.entities.SitePending.create({ ...payload, done: false });
      toast.success(record?.id ? "Item updated" : "Pending item added");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "item");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit pending item" : "Add pending item"} description={site?.name}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="What is pending" className="col-span-2"><Input id="pen-title" value={form.title} onChange={set("title")} placeholder="Silicone sealing, floor 2" /></Field>
        <Field label="Type"><Picker value={form.type} onChange={setVal("type")} options={PENDING_TYPES} /></Field>
        <Field label="Due date"><Input id="pen-due" type="date" value={form.due_date} onChange={set("due_date")} /></Field>
        <Field label="Responsible" className="col-span-2"><Picker value={form.owner_staff_id} onChange={setVal("owner_staff_id")} placeholder="Who must close this" options={staffOptions(staff)} /></Field>
        <Field label="Notes" className="col-span-2"><Textarea id="pen-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}

/* ---------- Team assignment ---------- */

// Guess a site role from the staff designation, so most rows need no change.
const guessRole = (st) => {
  const r = String(st?.role || "").toLowerCase();
  return SITE_ROLES.find((x) => r.includes(x.value))?.value || (r.includes("fabricat") ? "technician" : "fitter");
};

export function AssignDialog({ open, onOpenChange, site, sites = [], staffMember, staff = [], current = [], onSaved }) {
  // From a site: tick several people. From a person: pick the site.
  const [siteId, setSiteId] = useState("");
  const [picked, setPicked] = useState({}); // staffId -> role
  const [saving, setSaving] = useState(false);
  const people = staff.filter((s) => s.status !== "inactive");

  useEffect(() => {
    if (!open) return;
    setSiteId(site?.id || "");
    setPicked(staffMember?.id ? { [staffMember.id]: guessRole(staffMember) } : {});
  }, [open, site, staffMember]);

  const onSite = (id) => current.some((a) => a.active && a.site_id === siteId && a.staff_id === id);
  const elsewhere = (id) => current.filter((a) => a.active && a.staff_id === id && a.site_id !== siteId).map((a) => a.site_name);
  const toggle = (st) =>
    setPicked((p) => {
      const next = { ...p };
      if (next[st.id]) delete next[st.id];
      else next[st.id] = guessRole(st);
      return next;
    });
  const chosen = Object.keys(picked).filter((id) => !onSite(id));

  const submit = async (e) => {
    e.preventDefault();
    if (!siteId) return toast.error("Pick the site");
    if (!chosen.length) return toast.error("Tick at least one person who is not already on this site");
    setSaving(true);
    try {
      const sname = sites.find((s) => s.id === siteId)?.name || site?.name || "";
      await base44.entities.SiteAssignment.bulkCreate(
        chosen.map((id) => ({ site_id: siteId, site_name: sname, staff_id: id, staff_name: nameOf(staff, id), role: picked[id], from_date: todayISO(), active: true }))
      );
      toast.success(chosen.length === 1 ? `${nameOf(staff, chosen[0])} assigned to ${sname}` : `${chosen.length} people assigned to ${sname}`);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "assignment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Assign to site" description="Tick everyone working at this site and set their role." submitLabel={chosen.length > 1 ? `Assign ${chosen.length} people` : "Assign"}>
      <div className="space-y-4">
        {!site ? (
          <Field label="Site">
            <Picker value={siteId} onChange={setSiteId} placeholder="Choose site" options={sites.filter((s) => s.status !== "completed").map((s) => ({ value: s.id, label: s.name }))} />
          </Field>
        ) : null}
        <div>
          <p className="mb-1.5 text-[12.5px] font-semibold">People</p>
          {people.length === 0 ? (
            <p className="rounded-lg border border-border px-3 py-4 text-center text-[13px] text-muted-foreground">Add staff first under People, Staff.</p>
          ) : (
            <ul className="max-h-[46vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {people.map((st) => {
                const already = siteId && onSite(st.id);
                const on = !!picked[st.id] && !already;
                const other = elsewhere(st.id);
                return (
                  <li key={st.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5", on && "bg-muted/50")}>
                    <label className="flex min-h-[40px] min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" id={`asg-${st.id}`} checked={on || !!already} disabled={!!already} onChange={() => toggle(st)} className="h-4 w-4 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[14px] font-medium">{st.name}</span>
                        <span className="block text-[12px] text-muted-foreground">
                          {already ? "Already on this site" : [st.role, other.length ? `also on ${other.join(", ")}` : ""].filter(Boolean).join(" · ") || "—"}
                        </span>
                      </span>
                    </label>
                    {on ? (
                      <select
                        id={`asg-role-${st.id}`}
                        value={picked[st.id]}
                        onChange={(e) => setPicked((p) => ({ ...p, [st.id]: e.target.value }))}
                        aria-label={`Role for ${st.name}`}
                        className="h-10 rounded-md border border-input bg-card px-2 text-[14px]"
                      >
                        {SITE_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          {chosen.length ? <p className="mt-2 text-[12.5px] text-muted-foreground">{chosen.length} selected</p> : null}
        </div>
      </div>
    </FormDialog>
  );
}
