// The presenter's toolbar: one row of groups at the foot of the presenter's view (so it never covers the slide), each opening a small list
// upward. It only surfaces what the view and the show already do (the notes' size, the timer, the black screen, the screens) and asks the
// show for a few settings for this showing (full screen, the white screen, the cursor, slide numbers, loop, auto-advance). Nothing here
// is written into the deck. The pen, the laser and the ink's undo and clear are the strip beside it (ink/InkTools.tsx).

import { type JSX, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { type Plan, type Position, positionOf } from "./plan.ts";
import { slideNumbered } from "./presenter-keys.ts";
import type { ShowLook } from "./show-look.ts";
import type { Stopwatch } from "./stopwatch.ts";
import "./presenter-toolbar.css";

export interface PresenterToolbarProps {
  plan: Plan;
  position: Position;
  /** The black screen is up. */
  paused: boolean;
  watch: Stopwatch;
  /** What the deck itself says about looping and moving on, as the show starts with it. */
  initial: { loop: boolean; auto: number };
  onGo(position: Position, paused?: boolean): void;
  onToggleTimer(): void;
  onResetTimer(): void;
  onResize(by: number | "reset"): void;
  /** Asks the show for a setting, for this showing only; without it the groups that need the show are left out. */
  onLook?: ((look: ShowLook) => void) | undefined;
  onSwapScreens?: (() => void) | undefined;
}

/** The waits auto-advance offers, in seconds; 0 is off. */
const WAITS = [5, 10, 30];

type Name = "display" | "view" | "timer" | "go" | "options";

interface GroupProps {
  name: Name;
  label: string;
  open: Name | null;
  setOpen(name: Name | null): void;
  children: ReactNode;
  /** The popup is a list of items (a menu) rather than a form. */
  menu?: boolean;
}

function Group({ name, label, open, setOpen, children, menu = true }: GroupProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const shown = open === name;

  useEffect(() => {
    if (!shown) return;
    box.current?.querySelector<HTMLElement>('[role^="menuitem"], input')?.focus();
    const away = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [shown, setOpen]);

  // Keys inside the list are the list's: space and the arrows must not also move the talk on.
  const keys = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.ctrlKey || event.metaKey) return;
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(null);
      opener.current?.focus();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const items = [...(box.current?.querySelectorAll<HTMLElement>('.ks-pt-popup button, .ks-pt-popup input') ?? [])];
      if (items.length === 0) return;
      event.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    }
  };

  return (
    <div ref={box} className="ks-pt-group" onKeyDown={keys}>
      <button ref={opener} type="button" className="ks-pv-button" aria-haspopup={menu ? "menu" : "true"} aria-expanded={shown} onClick={() => setOpen(shown ? null : name)}>
        {label}
      </button>
      {shown ? (
        <div className="ks-pv-menu ks-pt-popup" {...(menu ? { role: "menu", "aria-label": label } : { role: "group", "aria-label": label })}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function PresenterToolbar({ plan, position, paused, watch, initial, onGo, onToggleTimer, onResetTimer, onResize, onLook, onSwapScreens }: PresenterToolbarProps): JSX.Element {
  const [open, setOpen] = useState<Name | null>(null);
  // What was asked of the show this showing, for the ticks (the show starts as the deck says).
  const [look, setLook] = useState({ white: false, cursor: false, numbers: false, loop: initial.loop, auto: initial.auto });
  // The black screen takes the white one's place in the show, so its tick goes when the black one comes up.
  useEffect(() => {
    if (paused) setLook((now) => (now.white ? { ...now, white: false } : now));
  }, [paused]);
  const [typed, setTyped] = useState("");
  const [missing, setMissing] = useState(false);
  const closed = (run: () => void) => () => {
    setOpen(null);
    run();
  };
  const item = (label: string, run: () => void, checked?: boolean, radio = false) => (
    <button key={label} type="button" role={checked === undefined ? "menuitem" : radio ? "menuitemradio" : "menuitemcheckbox"} {...(checked === undefined ? {} : { "aria-checked": checked })} className="ks-pv-menu-item" onClick={closed(run)}>
      <span className="ks-pv-menu-mark" aria-hidden="true">
        {checked ? "✓" : ""}
      </span>
      {label}
    </button>
  );
  const ask = (part: Partial<typeof look>, send: ShowLook) => () => {
    setLook((now) => ({ ...now, ...part }));
    onLook?.(send);
  };
  const stopped = watch.stoppedAt !== null;

  const go = (): void => {
    const at = slideNumbered(plan, Number(typed));
    if (!at) return setMissing(true);
    setOpen(null);
    setTyped("");
    onGo(at);
  };
  // Picking the open group again, or another, clears what was typed.
  const choose = (name: Name | null): void => {
    setMissing(false);
    setTyped("");
    setOpen(name);
  };
  const current = [...plan.numbers].find(([id]) => positionOf(plan, id)?.h === position.h && positionOf(plan, id)?.v === position.v)?.[1];

  return (
    <div className="ks-pt" role="toolbar" aria-label="Presenter tools">
      <Group name="display" label="Display" open={open} setOpen={choose}>
        {onLook ? item("Full screen", () => onLook({ fullscreen: true })) : null}
        {item("Black screen", () => onGo(position, !paused), paused)}
        {onLook ? item("White screen", ask({ white: !look.white }, { white: !look.white }), look.white) : null}
      </Group>
      <Group name="view" label="Presenter view" open={open} setOpen={choose}>
        {item("Larger notes", () => onResize(1))}
        {item("Smaller notes", () => onResize(-1))}
        {item("Reset notes size", () => onResize("reset"))}
        {onSwapScreens ? item("Swap screens", onSwapScreens) : null}
      </Group>
      <Group name="timer" label="Timer" open={open} setOpen={choose}>
        {item(stopped ? "Start timer" : "Pause timer", onToggleTimer)}
        {item("Reset timer", onResetTimer)}
      </Group>
      <Group name="go" label="Go to" open={open} setOpen={choose} menu={false}>
        <label className="ks-pt-field">
          <span>Slide number</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Slide number"
            value={typed}
            onChange={(event) => {
              setMissing(false);
              setTyped(event.target.value.replace(/\D/g, "").slice(0, 4));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                go();
              }
            }}
          />
        </label>
        {missing ? (
          <p className="ks-pt-note" role="status">
            There is no slide {typed}.
          </p>
        ) : null}
        <div className="ks-pt-picker">
          {[...plan.numbers].map(([id, number]) => (
            <button
              key={id}
              type="button"
              className="ks-pt-pick"
              aria-label={`Slide ${number}`}
              aria-current={number === current ? "true" : undefined}
              onClick={closed(() => {
                const at = positionOf(plan, id);
                if (at) onGo(at);
              })}
            >
              {number}
            </button>
          ))}
        </div>
      </Group>
      {onLook ? (
        <Group name="options" label="Options" open={open} setOpen={choose}>
          {item("Hide the cursor", ask({ cursor: !look.cursor }, { cursor: !look.cursor }), look.cursor)}
          {item("Slide numbers", ask({ numbers: !look.numbers }, { numbers: !look.numbers }), look.numbers)}
          {item("Loop", ask({ loop: !look.loop }, { loop: !look.loop }), look.loop)}
          {item("Do not move on by itself", ask({ auto: 0 }, { auto: 0 }), look.auto === 0, true)}
          {WAITS.map((seconds) => item(`Move on every ${seconds} s`, ask({ auto: seconds }, { auto: seconds }), look.auto === seconds, true))}
        </Group>
      ) : null}
    </div>
  );
}
