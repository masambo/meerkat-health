"use client";

import { useQuery } from "convex/react";
import {
  createContext,
  ReactNode,
  useContext,
  useSyncExternalStore,
} from "react";
import { api } from "@/convex/_generated/api";

const KEY = "meerkat.session";
export const CHALLENGE_KEY = "meerkat.challenge";

type SessionValue = {
  token: string | null;
  ready: boolean;
  save: (token: string) => void;
  clear: () => void;
};

const SessionContext = createContext<SessionValue | null>(null);

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("meerkat-session", listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("meerkat-session", listener);
  };
}

const getToken = () => localStorage.getItem(KEY);
const serverToken = () => undefined;
const save = (next: string) => {
  localStorage.setItem(KEY, next);
  window.dispatchEvent(new Event("meerkat-session"));
};
const clear = () => {
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("meerkat-session"));
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const stored = useSyncExternalStore(subscribe, getToken, serverToken);
  const value: SessionValue = {
    token: stored ?? null,
    ready: stored !== undefined,
    save,
    clear,
  };
  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Session is unavailable.");
  return value;
}

// Keep route segments renderable during prerendering without starting protected
// subscriptions before the workspace has resolved the user's access.
export function InactiveSession({ children }: { children: ReactNode }) {
  const session = useSession();
  return (
    <SessionContext.Provider value={{ ...session, token: null, ready: false }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useMe() {
  const session = useSession();
  const me = useQuery(
    api.auth.me,
    session.token ? { token: session.token } : "skip",
  );
  return { ...session, me };
}
