// Who is logged in on this phone. Session = user id in browser storage.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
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
  }, [refresh]);

  const login = useCallback(async (phone, pin) => {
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
  }, []);

  const logout = useCallback(() => {
    writeSession(null);
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, ready, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export default function useAuth() {
  return useContext(Ctx) || { user: null, ready: true, login: async () => {}, logout: () => {}, refresh: () => {} };
}
