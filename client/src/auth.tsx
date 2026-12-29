import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, setUnauthorizedHandler, signedIn, User } from "./api";
import { flushPendingEnds } from "./focus/pendingEnds";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  /** the server can't be reached while checking who is logged in (retrying by itself) */
  reconnecting: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const RETRY_MS = 3000;
const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(signedIn.get());

  const [reconnecting, setReconnecting] = useState(false);

  const refresh = useCallback(async () => {
    if (!signedIn.get()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      setUser(await api<User>("/api/users/me"));
    } catch (e) {
      // only the server's 401 means "logged out" - a network hiccup or a busy server must not throw the user out
      if (!(e instanceof ApiError && e.status === 401)) {
        setReconnecting(true);
        return;
      }
      setUser(null);
    }
    setReconnecting(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!reconnecting) return;
    const t = window.setInterval(refresh, RETRY_MS);
    return () => window.clearInterval(t);
  }, [reconnecting, refresh]);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    refresh();
  }, [refresh]);

  // plants whose "end" never reached the server: retry on login / page load, and when the network returns
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    flushPendingEnds();
    window.addEventListener("online", flushPendingEnds);
    return () => window.removeEventListener("online", flushPendingEnds);
  }, [userId]);

  const login = async (email: string, password: string) => {
    await api("/api/auth/login", { method: "POST", body: { email, password } });
    signedIn.set();
    await refresh();
  };

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (e) {
      // 401 = already logged out. Anything else: the cookie is still valid and only the server can remove it,
      // so don't pretend that the user is logged out (shared computers).
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
    signedIn.clear();
    setUser(null);
  };

  return <Ctx.Provider value={{ user, loading: loading || (reconnecting && !user), reconnecting, login, logout, refresh }}>{children}</Ctx.Provider>;
}
