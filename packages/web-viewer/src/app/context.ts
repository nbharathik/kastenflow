// What every screen can reach: the session, the way about, and the day.

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

import { dayOf, msToMidnight } from "../core/dates";
import type { Nav } from "./nav";
import type { Prefs } from "./prefs";
import type { Session, Snapshot } from "./session";
import type { Shared } from "./shared";

export interface App {
  session: Session;
  nav: Nav;
  prefs: Prefs;
  shared: Shared;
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      const now = new Date();
      setToday(dayOf(now));
      // Just past midnight, so that a line written then goes to the new day;
      // and once a minute, as a phone that slept lets no timer run on time.
      timer = setTimeout(look, Math.min(60_000, msToMidnight(now) + 50));
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return today;
}
