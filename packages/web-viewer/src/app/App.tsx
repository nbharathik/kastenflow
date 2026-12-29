// The whole page: the way in, or the screens with the tabs at their foot.

import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { AppContext, useApp, useSession } from "./context";
import type { IconName } from "./icons";
import { Layers, seen, useWide } from "./Layers";
import type { Nav } from "./nav";
import { Button, Icon } from "./parts";
import type { Prefs } from "./prefs";
import { isTab, TABS, toHash, type Tab } from "./routes";
import type { Session } from "./session";
import type { Shared } from "./shared";
import { SignIn } from "./SignIn";
import { usePageUpdate } from "./update";
import { connectTo, showSample } from "./world";

const TAB_LOOKS: Record<Tab, { name: string; icon: IconName }> = {
  capture: { name: "Quick note", icon: "compose" },
  notes: { name: "Notes", icon: "page" },
  journal: { name: "Journal", icon: "journal" },
  tasks: { name: "Tasks", icon: "tasks" },
  search: { name: "Search", icon: "search" },
};

export function App({ session, nav, prefs, shared }: { session: Session; nav: Nav; prefs: Prefs; shared: Shared }) {
  const status = useSyncExternalStore(session.subscribe, () => session.get().status);
  if (status === "starting") return null;
  if (status === "broken") {
    return (
      <main className="sign-in">
        <img src="./icons/icon.svg" alt="" width={56} height={56} />
        <h1>Your notes cannot be opened here</h1>
        <p>This browser does not let the page keep anything. It may be a private window, or the device is full.</p>
        <Button kind="main" onClick={() => location.reload()}>
          Try again
        </Button>
      </main>
    );
  }
  if (status === "out") return <SignIn connect={connectTo} onIn={(account) => session.signIn(account)} onSample={showSample} />;
  return <Inside session={session} nav={nav} prefs={prefs} shared={shared} />;
}

function Inside({ session, nav, prefs, shared }: { session: Session; nav: Nav; prefs: Prefs; shared: Shared }) {
  const trail = useSyncExternalStore(nav.subscribe, nav.get);
  const wide = useWide();
  const shown = seen(trail, wide);
  const open = wide && shown[1] ? toHash(shown[1].route) : "";
  const app = useMemo(() => ({ session, nav, prefs, shared, open }), [session, nav, prefs, shared, open]);
  const own = trail.places.findLast((place) => isTab(place.route))?.route.at;
  const last = trail.places.at(-1)!.route.at;
  const tab = (own ?? (last === "day" ? "journal" : "notes")) as Tab;
  // Ctrl+K and "/" reach the search from anywhere, as in the desktop app.
  useEffect(() => {
    const heard = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement | null)?.closest("input, textarea, dialog");
      if ((event.key === "k" && (event.ctrlKey || event.metaKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        nav.tab("search");
      }
      if (event.key === "Escape" && !typing && nav.get().places.length > 1) nav.back();
    };
    addEventListener("keydown", heard);
    return () => removeEventListener("keydown", heard);
  }, [nav]);
  return (
    <AppContext.Provider value={app}>
      <div className="app">
        <Banner />
        <Layers trail={trail} wide={wide} />
        <nav className="tabs" aria-label="Main">
          {TABS.map((id) => (
            <a
              key={id}
              href={`#/${id}`}
              aria-current={tab === id ? "page" : undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                nav.tab(id);
              }}
            >
              <Icon name={TAB_LOOKS[id].icon} />
              <span>{TAB_LOOKS[id].name}</span>
              {id === "capture" && <WaitingDot />}
            </a>
          ))}
        </nav>
      </div>
    </AppContext.Provider>
  );
}

function WaitingDot() {
  const waiting = useSession((s) => s.waiting.size);
  return waiting > 0 ? <span className="dot"><span className="unseen">{waiting} waiting to send</span></span> : null;
}

/** One line at the top, for the two things worth interrupting for. */
function Banner(): ReactNode {
  const sample = useSession((s) => s.sample);
  const { nav } = useApp();
  const update = usePageUpdate();
  if (update) {
    return (
      <div className="banner" role="status">
        <span>A new version is ready.</span>
        <button type="button" onClick={update}>
          Update
        </button>
      </div>
    );
  }
  if (sample) {
    return (
      <div className="banner">
        <span>Sample notes</span>
        <button type="button" onClick={() => nav.go({ at: "settings" })}>
          Leave
        </button>
      </div>
    );
  }
  return null;
}
