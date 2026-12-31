// Owner only: who can log in, with which role, and as which staff member or contractor.
import { useEffect, useMemo, useState } from "react";
import { Plus, KeyRound, Pencil, ShieldCheck, Phone } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, Field } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import FormDialog from "@/components/common/FormDialog";
import useCollection from "@/hooks/useCollection";
import useAuth from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ROLES, hashPin, normalizePhone, roleLabel, validPin } from "@/lib/auth";

export const UsersRoute = page("/users", UsersPage);

const ROLE_TONE = { owner: "clay", supervisor: "blue", staff: "green", contractor: "amber" };
const BLANK = { name: "", phone: "", role: "staff", staff_id: "", contractor_id: "", pin: "", active: true };

function UsersPage() {
  const users = useCollection("AppUser", { sort: "name", limit: 1000 });
  const staff = useCollection("Staff", { sort: "name", limit: 5000 });
  const contractors = useCollection("Contractor", { sort: "name", limit: 5000 });
  const { user: me, refresh } = useAuth();
  const [search, setSearch] = useState("");
  const [edit, setEdit] = useState(null); // null | {} | user

  const shown = users.items.filter((u) => `${u.name} ${u.phone} ${roleLabel(u.role)}`.toLowerCase().includes(search.toLowerCase()));
  const linked = (u) => (u.contractor_id ? contractors.items.find((c) => c.id === u.contractor_id)?.name : u.staff_id ? staff.items.find((s) => s.id === u.staff_id)?.name : "");
  const withoutLogin = useMemo(() => {
    const s = new Set(users.items.map((u) => u.staff_id).filter(Boolean));
    const c = new Set(users.items.map((u) => u.contractor_id).filter(Boolean));
    return [
      ...staff.items.filter((x) => x.status !== "inactive" && !s.has(x.id)).map((x) => ({ type: "staff", ...x })),
      ...contractors.items.filter((x) => x.status !== "inactive" && !c.has(x.id)).map((x) => ({ type: "contractor", ...x })),
    ];
  }, [users.items, staff.items, contractors.items]);

  return (
    <div>
      <PageHeader eyebrow="People" title="Users and logins" description="Each person logs in with their mobile number and a 4-digit PIN. Their role decides what they see." actions={<Button className="gap-1.5" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> Add login</Button>} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ROLES.map((r) => (
          <div key={r.value} className="panel p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-semibold">{r.label}</p>
              <span className="num font-display text-[22px]">{users.items.filter((u) => u.role === r.value && u.active !== false).length}</span>
            </div>
            <p className="mt-1 text-[12px] text-muted-foreground">{r.hint}</p>
          </div>
        ))}
      </div>

      <div className="mt-6">
        <TableCard title="Logins" subtitle={`${users.items.filter((u) => u.active !== false).length} active`} action={<SearchField value={search} onChange={setSearch} placeholder="Name or phone" />}>
          {!shown.length ? (
            <EmptyState icon={KeyRound} title="No logins" description="Add one for each person who should use the app." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead>
                  <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <th className="px-5 py-2.5 font-semibold">Person</th>
                    <th className="px-5 py-2.5 font-semibold">Mobile</th>
                    <th className="px-5 py-2.5 font-semibold">Role</th>
                    <th className="px-5 py-2.5 font-semibold">Last login</th>
                    <th className="px-5 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {shown.map((u) => (
                    <tr key={u.id} className={cn(u.active === false && "opacity-55")}>
                      <td className="px-5 py-3">
                        <p className="text-[14px] font-semibold">{u.name}{u.id === me?.id ? <span className="ml-1.5 text-[12px] font-normal text-muted-foreground">(you)</span> : null}</p>
                        <p className="text-[12px] text-muted-foreground">{linked(u) ? `${u.contractor_id ? "Contractor" : "Staff"}: ${linked(u)}` : u.role === "owner" ? "Owner" : "Not linked"}</p>
                      </td>
                      <td className="num px-5 py-3">{u.phone}</td>
                      <td className="px-5 py-3"><StatusPill label={roleLabel(u.role)} tone={ROLE_TONE[u.role]} />{u.active === false ? <span className="ml-1.5 text-[12px] font-semibold text-muted-foreground">switched off</span> : null}{u.pin_seed ? <span className="ml-1.5 text-[12px] text-amber-700 dark:text-amber-400">sample PIN</span> : null}</td>
                      <td className="px-5 py-3 text-muted-foreground">{u.last_login ? formatDate(u.last_login.slice(0, 10)) : "Never"}</td>
                      <td className="px-3 py-2 text-right">
                        <Button variant="outline" className="h-9 gap-1 px-2.5" onClick={() => setEdit(u)}><Pencil className="h-4 w-4" /> Edit</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TableCard>
      </div>

      {withoutLogin.length ? (
        <div className="mt-6">
          <TableCard title="No login yet" subtitle={`${withoutLogin.length} staff and contractors`}>
            <ul className="divide-y divide-border border-t border-border">
              {withoutLogin.map((p) => (
                <li key={`${p.type}${p.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium">{p.name}</span>
                    <span className="block text-[12px] text-muted-foreground">{p.type === "contractor" ? "Contractor" : p.role || "Staff"}{p.phone ? ` · ${p.phone}` : ""}</span>
                  </span>
                  <Button variant="outline" className="h-9 gap-1 px-2.5" onClick={() => setEdit({ name: p.name, phone: normalizePhone(p.phone), role: p.type === "contractor" ? "contractor" : "staff", staff_id: p.type === "staff" ? p.id : "", contractor_id: p.type === "contractor" ? p.id : "" })}>
                    <Plus className="h-4 w-4" /> Create login
                  </Button>
                </li>
              ))}
            </ul>
          </TableCard>
        </div>
      ) : null}

      <p className="mt-6 flex items-start gap-2 text-[12px] text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> PINs are stored as a one-way hash. Five wrong PINs lock that number for five minutes. To change a PIN, edit the login and type a new one.</p>

      <UserDialog
        open={!!edit}
        onOpenChange={(o) => !o && setEdit(null)}
        record={edit?.id ? edit : null}
        preset={edit && !edit.id ? edit : null}
        users={users.items}
        staff={staff.items}
        contractors={contractors.items}
        me={me}
        onSaved={() => {
          users.reload();
          refresh();
        }}
      />
    </div>
  );
}

function UserDialog({ open, onOpenChange, record, preset, users, staff, contractors, me, onSaved }) {
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm({ ...BLANK, ...(record || preset || {}), pin: "" });
  }, [open, record, preset]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const isSelf = record?.id && record.id === me?.id;
  const owners = users.filter((u) => u.role === "owner" && u.active !== false);
  const needsStaff = form.role === "staff" || form.role === "supervisor";

  const pickPerson = (id) => {
    const list = form.role === "contractor" ? contractors : staff;
    const p = list.find((x) => x.id === id);
    setForm((f) => ({ ...f, [form.role === "contractor" ? "contractor_id" : "staff_id"]: id, name: f.name || p?.name || "", phone: f.phone || normalizePhone(p?.phone) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const phone = normalizePhone(form.phone);
    if (!form.name.trim()) return toast.error("Enter the person's name");
    if (phone.length !== 10) return toast.error("Enter a 10-digit mobile number");
    if (users.some((u) => u.phone === phone && u.id !== record?.id)) return toast.error("Another login already uses this number");
    if (!record && !validPin(form.pin)) return toast.error("Set a 4-digit PIN");
    if (record && form.pin && !validPin(form.pin)) return toast.error("A PIN is exactly 4 digits");
    if (needsStaff && !form.staff_id) return toast.error("Link this login to a staff member");
    if (form.role === "contractor" && !form.contractor_id) return toast.error("Link this login to a contractor");
    if (isSelf && (form.role !== "owner" || form.active === false)) return toast.error("You can't remove your own owner access");
    if (record?.role === "owner" && (form.role !== "owner" || form.active === false) && owners.length <= 1) return toast.error("Keep at least one active owner");
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(), phone, role: form.role, active: form.active !== false,
        staff_id: needsStaff ? form.staff_id : "", contractor_id: form.role === "contractor" ? form.contractor_id : "",
      };
      if (form.pin) Object.assign(payload, { pin_hash: await hashPin(phone, form.pin), pin_seed: "" });
      else if (record && record.phone !== phone && record.pin_hash) return toast.error("A new number needs a new PIN too");
      if (record) await base44.entities.AppUser.update(record.id, payload);
      else await base44.entities.AppUser.create(payload);
      toast.success(record ? "Login updated" : `Login created. Tell ${payload.name} the PIN.`);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(err.message || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record ? "Edit login" : "Add login"} description="Mobile number and PIN are what they type to log in." submitLabel={record ? "Save" : "Create login"}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Role" className="col-span-2">
          <div className="grid grid-cols-2 gap-2">
            {ROLES.map((r) => (
              <button key={r.value} type="button" disabled={isSelf && r.value !== "owner"} onClick={() => setForm((f) => ({ ...f, role: r.value }))} className={cn("min-h-[44px] rounded-lg border px-3 py-2 text-left text-[13px] disabled:opacity-40", form.role === r.value ? "border-clay bg-clay/10 font-semibold" : "border-border hover:bg-muted")} aria-pressed={form.role === r.value}>
                {r.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[12px] text-muted-foreground">{ROLES.find((r) => r.value === form.role)?.hint}</p>
        </Field>
        {form.role === "owner" ? null : (
          <Field label={form.role === "contractor" ? "Contractor" : "Staff member"} className="col-span-2">
            <Picker
              id="usr-person"
              value={form.role === "contractor" ? form.contractor_id : form.staff_id}
              onChange={pickPerson}
              placeholder="Choose"
              options={(form.role === "contractor" ? contractors : staff).filter((p) => p.status !== "inactive").map((p) => ({ value: p.id, label: p.name }))}
            />
          </Field>
        )}
        <Field label="Name" className="col-span-2"><Input id="usr-name" value={form.name} onChange={set("name")} /></Field>
        <Field label="Mobile number"><span className="relative block"><Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input id="usr-phone" type="tel" inputMode="numeric" value={form.phone} onChange={set("phone")} className="pl-9" placeholder="98765 43210" /></span></Field>
        <Field label={record ? "New PIN" : "PIN"} hint={record ? "Leave empty to keep the current PIN" : "4 digits. Tell the person in person."}>
          <Input id="usr-pin" inputMode="numeric" maxLength={4} value={form.pin} onChange={(e) => setVal("pin")(e.target.value.replace(/\D/g, "").slice(0, 4))} className="tracking-[0.3em]" placeholder="••••" />
        </Field>
        {record ? (
          <label className="col-span-2 flex min-h-[44px] items-center gap-3 rounded-lg border border-border px-3 text-[13px]">
            <input id="usr-active" type="checkbox" checked={form.active !== false} disabled={isSelf} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className="h-4 w-4" />
            Can log in (untick to switch off this login)
          </label>
        ) : null}
      </div>
    </FormDialog>
  );
}
