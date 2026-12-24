// What every screen can reach: the session, the way about, and the day.

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

import { dayOf } from "../core/dates";
import type { Nav } from "./nav";
import type { Prefs } from "./prefs";
import type { Session, Snapshot } from "./session";

export interface App {
  session: Session;
  nav: Nav;
  prefs: Prefs;
  /** The address of the note shown beside the lists in a wide window, or "". */
  open: string;
}

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error("outside the app");
  return app;
}

/** One part of the session's snapshot; the screen is drawn anew only when that part changes. */
export function useSession<T>(part: (snapshot: Snapshot) => T): T {
  const { session } = useApp();
  return useSyncExternalStore(session.subscribe, () => part(session.get()));
}

/** Today, also when the page stays open past midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => dayOf(new Date()));
  useEffect(() => {
    const look = () => setToday(dayOf(new Date()));
    const timer = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return today;
}
