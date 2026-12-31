// Phone number + 4-digit PIN.
import { useEffect, useState } from "react";
import { Phone, KeyRound } from "lucide-react";
import { toast } from "sonner";
import useAuth from "@/hooks/useAuth";
import { base44 } from "@/api/base44Client";
import { IS_REMOTE, call } from "@/api/remote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizePhone, roleLabel } from "@/lib/auth";

export default function LoginScreen() {
  const { login, setupOwner } = useAuth();
  const [setup, setSetup] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [samples, setSamples] = useState([]);

  useEffect(() => {
    if (IS_REMOTE) {
      call({ action: "status" }).then((r) => setSetup(!!r.needsSetup)).catch(() => {});
      return;
    }
    base44.entities.AppUser.list("phone", 20)
      .then((rows) => setSamples(rows.filter((u) => String(u.id).startsWith("usr-seed") && u.pin_seed && u.active !== false)))
      .catch(() => setSamples([]));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (normalizePhone(phone).length !== 10) return setError("Enter your 10-digit mobile number.");
    if (!/^\d{4}$/.test(pin)) return setError("Enter your 4-digit PIN.");
    if (setup && !name.trim()) return setError("Enter your name.");
    setBusy(true);
    try {
      const u = setup ? await setupOwner(name.trim(), phone, pin) : await login(phone, pin);
      toast.success(`Welcome, ${u.name}`);
    } catch (err) {
      setError(err.message);
      setPin("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-ink px-[max(5vw,16px)] py-10 text-paper">
      <div className="mx-auto w-full max-w-sm flex-1">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-clay/25 ring-1 ring-inset ring-paper/15">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="3" y="3" width="18" height="18" rx="1.5" /><path d="M12 3v18M3 12h18" /></svg>
          </span>
          <div>
            <p className="font-display text-[26px] leading-none tracking-tight">LeCasa</p>
            <p className="mt-1 text-[12px] text-paper/55">UPVC doors and windows</p>
          </div>
        </div>

        <h1 className="mt-12 font-display text-[34px] leading-[1.05]">{setup ? "Set up the owner" : "Log in"}</h1>
        <p className="mt-2 text-[14px] text-paper/65">{setup ? "First time here. Create your own owner login, then add your team under Users and logins." : "Use the mobile number and PIN the office gave you."}</p>

        <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
          {setup ? (
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-paper/80">Your name</span>
              <Input id="setup-name" value={name} onChange={(e) => setName(e.target.value)} className="h-12 text-[16px] text-foreground" />
            </label>
          ) : null}
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-paper/80">Mobile number</span>
            <span className="relative block">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="login-phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className="h-12 pl-9 text-[16px] text-foreground" />
            </span>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-paper/80">{setup ? "Choose a 4-digit PIN" : "PIN"}</span>
            <span className="relative block">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="login-pin" type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4 digits" className="h-12 pl-9 text-[16px] tracking-[0.4em] text-foreground" />
            </span>
          </label>
          {error ? <p role="alert" className="rounded-md bg-rose-500/15 px-3 py-2 text-[13px] text-rose-200">{error}</p> : null}
          <Button type="submit" disabled={busy} className="h-12 w-full bg-clay text-[15px] text-paper hover:bg-clay/90">{busy ? "Checking…" : setup ? "Create owner login" : "Log in"}</Button>
        </form>
        <p className="mt-4 text-[12px] text-paper/50">Forgot your PIN? Ask the owner to reset it.</p>

        {samples.length ? (
          <div className="mt-10 rounded-xl border border-paper/15 p-4">
            <p className="text-[12px] font-semibold text-paper/70">Sample logins, PIN 1234</p>
            <ul className="mt-2 space-y-1">
              {samples.map((u) => (
                <li key={u.id}>
                  <button type="button" className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-md px-2 text-left text-[13px] hover:bg-paper/10" onClick={() => { setPhone(u.phone); setPin("1234"); setError(""); }}>
                    <span>{u.name} <span className="text-paper/50">· {roleLabel(u.role)}</span></span>
                    <span className="num text-paper/50">{u.phone}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
