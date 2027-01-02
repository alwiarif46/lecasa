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
import { LogoTile, LogoWord } from "@/components/brand/Logo";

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
    <div className="flex min-h-screen flex-col bg-card px-[max(5vw,16px)] py-10 text-foreground">
      <div className="mx-auto w-full max-w-sm flex-1">
        <div className="flex items-center gap-3">
          <LogoTile className="h-14 w-14" />
          <div>
            <LogoWord className="block text-[22px] leading-none" />
            <p className="mt-1 text-[12px] text-muted-foreground">UPVC doors and windows</p>
          </div>
        </div>

        <h1 className="mt-12 font-display text-[34px] leading-[1.05]">{setup ? "Set up the owner" : "Log in"}</h1>
        <p className="mt-2 text-[14px] text-foreground/80">{setup ? "First time here. Create your own owner login, then add your team under Users and logins." : "Use the mobile number and PIN the office gave you."}</p>

        <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
          {setup ? (
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-semibold text-foreground/80">Your name</span>
              <Input id="setup-name" value={name} onChange={(e) => setName(e.target.value)} className="h-12 text-[16px] text-foreground" />
            </label>
          ) : null}
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-foreground/80">Mobile number</span>
            <span className="relative block">
              <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="login-phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" className="h-12 pl-9 text-[16px] text-foreground" />
            </span>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-semibold text-foreground/80">{setup ? "Choose a 4-digit PIN" : "PIN"}</span>
            <span className="relative block">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="login-pin" type="password" inputMode="numeric" autoComplete="current-password" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4 digits" className="h-12 pl-9 text-[16px] tracking-[0.4em] text-foreground" />
            </span>
          </label>
          {error ? <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-[13px] text-rose-700">{error}</p> : null}
          <Button type="submit" disabled={busy} className="h-12 w-full bg-clay text-[15px] text-paper hover:bg-clay/90">{busy ? "Checking…" : setup ? "Create owner login" : "Log in"}</Button>
        </form>
        <p className="mt-4 text-[12px] text-muted-foreground">Forgot your PIN? Ask the owner to reset it.</p>

        {samples.length ? (
          <div className="mt-10 rounded-xl border border-border p-4">
            <p className="text-[12px] font-semibold text-foreground/80">Sample logins, PIN 1234</p>
            <ul className="mt-2 space-y-1">
              {samples.map((u) => (
                <li key={u.id}>
                  <button type="button" className="flex min-h-[40px] w-full items-center justify-between gap-3 rounded-md px-2 text-left text-[13px] hover:bg-muted" onClick={() => { setPhone(u.phone); setPin("1234"); setError(""); }}>
                    <span>{u.name} <span className="text-muted-foreground">· {roleLabel(u.role)}</span></span>
                    <span className="num text-muted-foreground">{u.phone}</span>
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
