// Notices at the bottom right: what was done, with Undo where it makes sense,
// and what went wrong. Something done goes after a while, unless the pointer
// or the keyboard is on the notices or the window is hidden; something that
// went wrong stays until it is closed. What a screen reader hears is said
// once as it comes (lib/say.ts). The last twenty stay in the status bar's list
// (NoticeList.tsx). Reminders of to-dos stand among them, with their own
// buttons (features/reminders).

import "./overlays.css";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";

import { boxOf } from "../../browser/bounds";
import { useOccludes, useOcclusion } from "../../browser/occlusion";
import { useWebInView } from "../../browser/web-in-view";
import { useShowing } from "../../browser/show";
import { isReminding, useReminders } from "../../reminders/store";
import { useNoticeLog } from "../notices";
import { usePrefs } from "../prefs";
import { useWorkspace, type Toast } from "../store";
import { useNoticeSpot } from "./use-notice-spot";
import { useFlip } from "../../../lib/flip";
import { laterPart } from "../../../lib/later";
import { useLeaveGhost } from "../../../lib/presence";
import { say } from "../../../lib/say";
import { useShell } from "../../../lib/store";
import { placeOf, returnTo, type Place } from "../../../ui/place";
import { Icon } from "../../../ui/Icon";

const ReminderPanel = laterPart(() => import("../../reminders/ReminderPanel").then((m) => m.ReminderPanel));

/** How long a toast stays, and how long what is left of it takes to fade. */
export const TOAST_MS = { plain: 5000, action: 12_000, leave: 140 };
/** Longer for a long text: about the time it takes to read, up to this. */
const PER_LETTER_MS = 65;
const LONGEST_MS = 14_000;

/** How long a notice stays by itself; null for one that waits to be closed. */
export function staysFor(toast: Toast): number | null {
  if (toast.failed || toast.busy) return null;
  return Math.max(toast.action ? TOAST_MS.action : TOAST_MS.plain, Math.min(LONGEST_MS, toast.text.length * PER_LETTER_MS));
}

/** Whether the window is out of sight: nobody reads a notice then. */
function useHidden(): boolean {
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const look = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  return hidden;
}

export function Toasts() {
  const toasts = useWorkspace((s) => s.toasts);
  const reminding = useReminders(isReminding);
  // With a browser tab's page on show, the toasts keep to the bottom left,
  // which its native view does not cover (the page is drawn above them); where
  // one would still be under it, the page steps aside while they show.
  // The tab counts, not only the page: one that stepped aside must not send them back over itself.
  const web = useWebInView();
  const browsing = useOcclusion((s) => Object.keys(s.areas).length > 0) || web;
  // As wide as the sidebar under them, so that the page can stay.
  const sidebar = usePrefs((s) => s.sidebarWidth);
  const beside = useShell((s) => s.sidebarOpen && !s.focusMode);
  // While a slide show fills the window nothing of the app's own shows over it: what arrives waits and is shown once the show ends.
  const presenting = useShowing((s) => s.count > 0);
  // The list in the status bar has all of them, in the same corner.
  const reading = useNoticeLog((s) => s.open);
  const stack = useRef<HTMLDivElement>(null);
  const hidden = useHidden();
  const [held, setHeld] = useState(false);
  useOccludes((toasts.length > 0 || reminding) && !presenting && !reading, () => (stack.current ? boxOf(stack.current.getBoundingClientRect()) : null));

  // Each is said once, as it is shown.
  const heard = useRef(0);
  useEffect(() => {
    if (presenting) return;
    for (const toast of toasts) if (toast.id > heard.current) say(toast.text, { now: toast.failed });
    heard.current = Math.max(heard.current, ...toasts.map((t) => t.id));
  }, [toasts, presenting]);

  // Nothing is held by a pointer or a focus that went with the last one.
  const empty = (toasts.length === 0 && !reminding) || presenting || reading;
  useEffect(() => {
    if (empty) setHeld(false);
  }, [empty]);

  const spot = useNoticeSpot(stack, !empty, browsing);

  // Several that went wrong would fill the corner for good: the latest shows, and a line says how many wait behind it.
  const [all, setAll] = useState(false);
  const wrong = toasts.filter((t) => t.failed);
  const behind = all ? [] : wrong.slice(0, -1);
  useEffect(() => {
    if (wrong.length < 2) setAll(false);
  }, [wrong.length]);
  // The others slide to their place as one comes or goes.
  useFlip(stack, empty ? "" : `${behind.length > 0 ? "more " : ""}${toasts.filter((t) => !behind.includes(t)).map((t) => t.id).join(" ")}`);
  const showAll = () => {
    setAll(true);
    // The button goes, and the keyboard with it: on to the first of them.
    requestAnimationFrame(() => stack.current?.querySelector("button")?.focus());
  };

  // Where the keyboard was before it came here, to go back to as a notice with the focus closes.
  const before = useRef<Place>([]);
  const onFocus = (event: FocusEvent) => {
    setHeld(true);
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) before.current = placeOf(event.relatedTarget as Element);
  };
  const giveBack = () => stack.current?.contains(document.activeElement) && returnTo(before.current);

  return (
    <div
      ref={stack}
      role="region"
      aria-label="Notices"
      className={`kasten-toasts${browsing ? " is-left" : ""}`}
      style={browsing && beside ? { ...spot, width: sidebar - 22 } : spot}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={(e) => setHeld(e.currentTarget.contains(document.activeElement))}
      onFocus={onFocus}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHeld(false)}
    >
      {empty ? null : (
        <>
          {reminding && <ReminderPanel giveBack={giveBack} />}
          {behind.length > 0 && (
            <div className="kasten-toast is-failed" data-flip="more">
              <div className="kasten-toast-text">{behind.length === 1 ? "1 more thing went wrong" : `${behind.length} more things went wrong`}</div>
              <button type="button" className="kasten-toast-action" onClick={showAll}>
                Show
              </button>
            </div>
          )}
          {toasts.map((toast) => (behind.includes(toast) ? null : <ToastCard key={toast.id} toast={toast} held={held || hidden} giveBack={giveBack} />))}
        </>
      )}
    </div>
  );
}

function ToastCard({ toast, held, giveBack }: { toast: Toast; held: boolean; giveBack: () => void }) {
  const dismiss = useWorkspace((s) => s.dismiss);
  const card = useRef<HTMLDivElement>(null);
  // It goes at once, so that the others have its room, and a copy of it slips out.
  useLeaveGhost(card, TOAST_MS.leave, true);
  const [open, setOpen] = useState(false);
  const stays = staysFor(toast);

  useEffect(() => {
    if (held || stays === null) return;
    const timer = setTimeout(() => dismiss(toast.id), stays);
    return () => clearTimeout(timer);
  }, [held, stays, dismiss, toast.id]);

  const close = () => {
    giveBack();
    dismiss(toast.id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  return (
    <div ref={card} data-flip={toast.id} className={`kasten-toast${toast.failed ? " is-failed" : ""}`} onKeyDown={onKeyDown}>
      {toast.failed && <Icon name="alert" className="kasten-toast-mark size-4" />}
      <div className="kasten-toast-text">
        {toast.text}
        {open && <pre className="kasten-toast-details">{toast.details}</pre>}
      </div>
      {toast.details && (
        <button type="button" aria-expanded={open} className="kasten-toast-action" onClick={() => setOpen((o) => !o)}>
          Details
        </button>
      )}
      {toast.open && (
        <button
          type="button"
          className="kasten-toast-action"
          onClick={() => {
            dismiss(toast.id);
            toast.open!();
          }}
        >
          Open
        </button>
      )}
      {[toast.action, toast.also].map(
        (action) =>
          action && (
            <button
              key={action.label}
              type="button"
              className="kasten-toast-action"
              onClick={() => {
                giveBack();
                dismiss(toast.id);
                void action.run();
              }}
            >
              {action.label}
            </button>
          ),
      )}
      <button type="button" aria-label="Dismiss" className="kasten-toast-close" onClick={close}>
        <Icon name="close" className="size-3" />
      </button>
    </div>
  );
}
