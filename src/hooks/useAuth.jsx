// Who is logged in on this phone. Session = user id in browser storage.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { IS_REMOTE, call, token } from "@/api/remote";
import { clearFails, hashPin, lockedFor, normalizePhone, noteFail } from "@/lib/auth";

const KEY = "lecasa-session";
const Ctx = createContext(null);

const readSession = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const writeSession = (id) => {
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: session lasts this tab only */
  }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (IS_REMOTE) {
      if (!token.get()) {
        setUser(null);
        setReady(true);
        return;
      }
      try {
        setUser((await call({ action: "me" })).user);
      } catch (err) {
        if (err.status === 401) {
          token.set(null);
          setUser(null);
        }
      }
      setReady(true);
      return;
    }
    const id = readSession();
    if (!id) {
      setUser(null);
      setReady(true);
      return;
    }
    try {
      const u = await base44.entities.AppUser.get(id);
      if (u && u.active !== false) setUser(u);
      else {
        writeSession(null);
        setUser(null);
      }
    } catch {
      writeSession(null);
      setUser(null);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    refresh();
    const out = () => setUser(null);
    window.addEventListener("lecasa-logged-out", out);
    return () => window.removeEventListener("lecasa-logged-out", out);
  }, [refresh]);

  const remoteLogin = useCallback(async (body) => {
    const r = await call(body);
    token.set(r.token);
    setUser(r.user);
    return r.user;
  }, []);

  const setupOwner = useCallback((name, phone, pin) => remoteLogin({ action: "setup", name, phone, pin }), [remoteLogin]);

  const login = useCallback(async (phone, pin) => {
    if (IS_REMOTE) return remoteLogin({ action: "login", phone, pin });
    const p = normalizePhone(phone);
    const wait = lockedFor(p);
    if (wait) throw new Error(`Too many wrong PINs. Try again in ${wait} minute${wait > 1 ? "s" : ""}.`);
    const rows = await base44.entities.AppUser.filter({ phone: p }, { limit: 2 });
    const u = rows[0];
    const hash = await hashPin(p, pin);
    let ok = !!u && u.active !== false && u.pin_hash === hash;
    if (u && !u.pin_hash && u.pin_seed && u.pin_seed === pin && u.active !== false) {
      await base44.entities.AppUser.update(u.id, { pin_hash: hash, pin_seed: "" });
      ok = true;
    }
    if (!ok) {
      noteFail(p);
      throw new Error(u && u.active === false ? "This login has been switched off. Ask the owner." : "Phone number or PIN is wrong.");
    }
    clearFails(p);
    await base44.entities.AppUser.update(u.id, { last_login: new Date().toISOString() });
    writeSession(u.id);
    setUser({ ...u, pin_hash: hash });
    return u;
  }, [remoteLogin]);

  const logout = useCallback(() => {
    token.set(null);
    writeSession(null);
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, ready, login, logout, refresh, setupOwner }}>{children}</Ctx.Provider>;
}

export default function useAuth() {
  return useContext(Ctx) || { user: null, ready: true, login: async () => {}, logout: () => {}, refresh: () => {} };
}
