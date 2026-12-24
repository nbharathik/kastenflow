// The frame of a screen: its bar, its scrolling part, and pulling that down
// to look for what is new.

import { useEffect, useRef, type ReactNode } from "react";

import { useApp, useSession } from "./context";
import { useWide } from "./Layers";
import { Icon } from "./parts";
import { isTab, type Route } from "./routes";

export function Screen({ route, title, side, top, children, className = "" }: { route: Route; title: ReactNode; side?: ReactNode; /** Stays above what scrolls. */ top?: ReactNode; children: ReactNode; className?: string }) {
  const { nav } = useApp();
  const wide = useWide();
  const scroller = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const root = isTab(route);
  usePull(scroller);
  // The bar's line and small title show once something has gone under it.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const look = () => bar.current?.toggleAttribute("data-under", element.scrollTop > 8);
    element.addEventListener("scroll", look, { passive: true });
    return () => element.removeEventListener("scroll", look);
  }, []);
  return (
    <div className={`screen ${className}`}>
      <header ref={bar} className="bar">
        {root ? (
          <h1 className="bar-title" data-focus tabIndex={-1}>
            {title}
          </h1>
        ) : (
          <>
            <button type="button" className="icon-button back" aria-label="Back" onClick={() => nav.back()}>
              <Icon name={wide && route.at === "note" ? "back" : "chevron-left"} />
            </button>
            <h1 className="bar-title small" data-focus tabIndex={-1}>
              {title}
            </h1>
          </>
        )}
        <div className="bar-side">{side}</div>
      </header>
      {top}
      <div ref={scroller} className="scroller">
        <div className="pull" aria-hidden="true">
          <Icon name="refresh" />
        </div>
        <div className="scrolled">{children}</div>
      </div>
    </div>
  );
}

const FAR = 72;

/** Pulling a list down past its top asks GitHub for what is new. */
function usePull(scroller: React.RefObject<HTMLDivElement | null>) {
  const { session } = useApp();
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let startY = 0;
    let startX = 0;
    let pulled = 0;
    let pulling = false;
    const show = (by: number) => {
      pulled = by;
      element.style.setProperty("--pulled", `${by}px`);
      element.toggleAttribute("data-far", by >= FAR);
    };
    const begin = (event: TouchEvent) => {
      const touch = event.touches[0]!;
      pulling = element.scrollTop <= 0 && event.touches.length === 1;
      startY = touch.clientY;
      startX = touch.clientX;
    };
    const drag = (event: TouchEvent) => {
      if (!pulling) return;
      const touch = event.touches[0]!;
      const down = touch.clientY - startY;
      if (element.scrollTop > 0 || Math.abs(touch.clientX - startX) > Math.abs(down)) {
        if (pulled === 0) pulling = false;
        return;
      }
      element.toggleAttribute("data-pulling", down > 0);
      // It gives way more slowly the further it goes.
      show(down <= 0 ? 0 : Math.min(120, down * 0.5));
    };
    const end = () => {
      if (!pulling) return;
      pulling = false;
      element.removeAttribute("data-pulling");
      if (pulled >= FAR) void session.refresh();
      show(0);
    };
    element.addEventListener("touchstart", begin, { passive: true });
    element.addEventListener("touchmove", drag, { passive: true });
    element.addEventListener("touchend", end);
    element.addEventListener("touchcancel", end);
    return () => {
      element.removeEventListener("touchstart", begin);
      element.removeEventListener("touchmove", drag);
      element.removeEventListener("touchend", end);
      element.removeEventListener("touchcancel", end);
    };
  }, [scroller, session]);
}

const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** What the reading is doing, in a few words; nothing when all is well. */
export function useStatus(): { text: string; busy: boolean; bad: boolean } | null {
  const sync = useSession((s) => s.sync);
  const any = useSession((s) => s.vault.notes.length > 0);
  if (sync.phase === "waiting") return { text: `${sync.total > 0 ? `${count(sync.done)} of ${count(sync.total)} notes. ` : ""}GitHub asks to wait a while. It goes on by itself at ${clock(sync.until)}.`, busy: false, bad: false };
  if (sync.phase === "reading" && sync.total > 5) return { text: `Getting notes: ${count(sync.done)} of ${count(sync.total)}`, busy: true, bad: false };
  // A look that is on its way says nothing about the last one.
  if (sync.phase === "reading" || (sync.phase === "checking" && !any)) return { text: "Getting your notes", busy: true, bad: false };
  if (sync.trouble === "offline") return { text: any ? "Offline. These are the notes on this device." : "Offline. Your notes come once there is a connection.", busy: false, bad: false };
  if (sync.trouble === "token") return { text: "GitHub no longer accepts your token. Paste a new one in Settings.", busy: false, bad: true };
  if (sync.trouble === "missing") return { text: "GitHub does not find your notes any more. Look at the repository and branch in Settings.", busy: false, bad: true };
  if (sync.trouble === "forbidden") return { text: "Your token may not read these notes any more. Look in Settings.", busy: false, bad: true };
  if (sync.trouble) return { text: "GitHub has a fault right now. These are the notes on this device.", busy: false, bad: false };
  return null;
}

const count = (n: number) => n.toLocaleString("en-GB");

export function StatusLine() {
  const { nav } = useApp();
  const status = useStatus();
  const sync = useSession((s) => s.sync);
  return (
    <div className="status-place" role="status">
      {status && (
        <div className={`status${status.bad ? " bad" : ""}`}>
          {status.bad ? (
            <button type="button" onClick={() => nav.go({ at: "settings" })}>
              {status.text}
            </button>
          ) : (
            <span>{status.text}</span>
          )}
          {status.busy && sync.total > 5 && <progress max={sync.total} value={sync.done} aria-label="Notes fetched" />}
        </div>
      )}
    </div>
  );
}
