// The one row under the tabs: Back and Forward, where you are, then a view's
// own tabs or a few actions, the panel button and "more". When it gets
// narrow it makes room by itself: the path is shortened from its middle, and
// actions go into "more", the last ones first, so nothing is ever out of
// reach. Their widths are measured once for what they say; resizing only
// adds up.
//
// At rest it is calm: a quiet action shows only while the pointer or the
// focus is in the row (always on a touch screen, and while it is on). Its
// room is kept, so nothing shifts, and it is in "more" as well.

import "./bars.css";

import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";

import { Menu, type MenuEntry } from "../shell/Menu";
import { Button, IconButton } from "./Button";
import { fitCount, fitPath } from "./fit";
import { Icon, type IconName } from "./Icon";
import { Kbd } from "./Kbd";

export interface PaneCrumb {
  id: string;
  label: string;
  /** An IconOrEmoji or an Icon. */
  icon?: ReactNode;
  /** Goes there; how is in the event (`howFrom`). The last crumb is where you are and has none. */
  onOpen?: (event: MouseEvent) => void;
  onContextMenu?: (event: MouseEvent) => void;
  /** The file it opens, to be got ready while the pointer rests on it. */
  ahead?: string;
  /** A quiet number after the name, such as how many a list holds. */
  count?: number | string;
  /** The list of what is beside it, opened by the arrow after its name, ↓ on it or, for where you are, a press. */
  siblings?: (anchor: RefObject<HTMLElement | null>, onClose: () => void) => ReactNode;
  /** A quiet mark after the name, such as "Hidden from AI". */
  mark?: ReactNode;
  /** Where you are is already named in sight, by the page's own title: its name waits, and takes no room from the way there. */
  away?: boolean;
}

export interface PaneAction {
  id: string;
  label: string;
  icon: IconName;
  /** Its key, in the tooltip and in "more". */
  keys?: string;
  onSelect: () => void;
  /** Written out as a button with its key: for the view's main action, such as "New". */
  text?: boolean;
  /** Written out in the accent: the one main action of the view. */
  primary?: boolean;
  /** A switch that is on. */
  active?: boolean;
  disabled?: boolean;
  /** Shows only while the pointer or the focus is in the row, or while it is on; always in "more" too. */
  quiet?: boolean;
  iconClass?: string;
}

interface Step {
  /** Off when there is nowhere to go. */
  can: boolean;
  onPress: () => void;
  /** Its keys as the person has them. */
  keys?: string;
}

interface PaneBarProps {
  /** It is the pane's first row, as the tabs are left out: it stands where they would. */
  top?: boolean;
  /** Before the path: the button that brings the sidebar back, and steps with more to them than a press. */
  start?: ReactNode;
  back?: Step;
  forward?: Step;
  /** The path, first to last; the last is where you are. */
  crumbs: readonly PaneCrumb[];
  /** A view's own tabs or switches, right of the path. Kept whole, so keep them few. */
  middle?: ReactNode;
  /** Quiet words before the actions, such as "Not saved". */
  aside?: ReactNode;
  /** The most important first: it is the last to go into "more". */
  actions?: readonly PaneAction[];
  panel?: { open: boolean; onToggle: () => void; label?: string; keys?: string; quiet?: boolean };
  /** What is always in "more"; without it and with room for every action there is no such button. */
  more?: MenuEntry[];
  moreLabel?: string;
  /** After "more", where the window's own buttons have no other row. */
  end?: ReactNode;
}

/** The path keeps at least this much before actions give way. */
const PATH_MIN = 128;
/** A longer name of where you are counts as this wide: it is cut before the way there is left out. */
const NAME_MAX = 260;
const GAP = 2;
const ICON = 28;

const withKeys = (label: string, keys?: string) => (keys ? `${label} (${keys})` : label);

export const PaneBar = forwardRef<HTMLElement, PaneBarProps>(function PaneBar({ top = false, start, back, forward, crumbs, middle, aside, actions: given = [], panel, more = [], moreLabel = "More", end }, ref) {
  const bar = useRef<HTMLElement>(null);
  useImperativeHandle(ref, () => bar.current!, []);
  // What matters most is first, and goes last; a quiet one is in "more" anyway.
  const actions = useMemo(() => [...given.filter((a) => !a.quiet), ...given.filter((a) => a.quiet)], [given]);
  // Widths by what is drawn: a renamed page or another action is measured again, a resize is not.
  const wording = `${crumbs.map((c) => `${c.id} ${c.label} ${c.count ?? ""} ${c.mark ? 1 : 0}`).join("|")}#${actions.map((a) => `${a.id} ${a.text ? a.label : ""}`).join("|")}`;
  const [measured, setMeasured] = useState<{ wording: string; crumbs: number[]; actions: number[] } | null>(null);
  const [room, setRoom] = useState<{ path: number; ends: number } | null>(null);
  const measuring = measured?.wording !== wording;

  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || !measuring) return;
    const width = (part: Element | undefined) => (part ? Math.ceil(part.getBoundingClientRect().width) : 0);
    const parts = [...el.querySelectorAll<HTMLElement>("[data-action]")];
    setMeasured({ wording, crumbs: [...el.querySelectorAll("[data-crumb]")].map(width), actions: actions.map((a) => width(parts.find((part) => part.dataset.action === a.id))) });
  }, [actions, measuring, wording]);

  // What the parts that neither shrink nor fold leave for the path and the actions.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const fit = () => {
      const style = getComputedStyle(el);
      const inner = el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      let fixed = 0;
      for (const part of el.querySelectorAll<HTMLElement>(":scope > [data-fixed]")) fixed += part.offsetWidth + GAP;
      setRoom((was) => (was && was.path === inner - fixed && was.ends === inner ? was : { path: inner - fixed, ends: inner }));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    for (const part of el.querySelectorAll(":scope > [data-fixed]")) watch.observe(part);
    return () => watch.disconnect();
  }, [middle !== undefined, aside !== undefined, panel !== undefined, Boolean(end)]);

  const unnamed = crumbs[crumbs.length - 1]?.away === true;
  const { shown, hidden } = useMemo(() => {
    const all = { shown: actions.length, hidden: [0, 0] as readonly [number, number] };
    // Nothing is laid out yet (or ever, in a test): everything shows.
    if (measuring || !measured || !room || room.ends <= 0) return all;
    const last = measured.crumbs.length - 1;
    const crumbs = measured.crumbs.map((w, i) => (i === last ? Math.min(w, NAME_MAX) : w));
    // The actions leave room for the name even while it waits, so none of them comes or goes as the title scrolls.
    const path = crumbs.reduce((sum, w) => sum + w, 0);
    const space = room.path - Math.min(path, PATH_MIN);
    let shown = fitCount(measured.actions, space, GAP);
    // One that folds needs the "more" button, where there was none.
    if (shown < actions.length && more.length === 0 && !actions.some((a) => a.quiet)) shown = fitCount(measured.actions, space - ICON - GAP, GAP);
    // A quiet one is in "more" as well: it takes only the room the whole path leaves.
    const loud = actions.findIndex((a) => a.quiet);
    if (loud >= 0 && shown > loud) shown = Math.max(loud, Math.min(shown, fitCount(measured.actions, room.path - path, GAP)));
    const used = measured.actions.slice(0, shown).reduce((sum, w) => sum + w + GAP, 0);
    // The way there does: it gives way to a name that can be read, not to one that waits.
    if (unnamed) crumbs[last] = 0;
    return { shown, hidden: fitPath(crumbs, room.path - used - 8, 32) };
  }, [actions, measured, measuring, more.length, room, unnamed]);

  const panelLabel = panel?.label ?? "Outline and details";
  const inMore: PaneAction[] = [...actions.filter((a, i) => i >= shown || a.quiet), ...(panel?.quiet ? [{ id: "panel", label: panelLabel, icon: "panel", keys: panel.keys, active: panel.open, onSelect: panel.onToggle } as const] : [])];
  const folded = inMore.map((a): MenuEntry => ({ label: a.label, icon: <Icon name={a.icon} className="size-4" />, hint: a.keys, disabled: a.disabled, onSelect: a.onSelect, ...(a.active === undefined ? {} : { checked: a.active }) }));
  const entries: MenuEntry[] = [...folded, ...(folded.length > 0 && more.length > 0 ? ["divider" as const] : []), ...more];
  const [from, to] = hidden;
  const last = crumbs.length - 1;
  const inRow = actions.slice(0, shown);
  const button = (action: PaneAction) =>
    action.text ? (
      <Button key={action.id} data-action={action.id} tone={action.primary ? "primary" : "secondary"} icon={action.icon} disabled={action.disabled} aria-pressed={action.active} onClick={action.onSelect}>
        {action.label}
        {action.keys && <Kbd keys={action.keys} />}
      </Button>
    ) : (
      <IconButton
        key={action.id}
        data-action={action.id}
        data-quiet={action.quiet && !action.active ? "" : undefined}
        icon={action.icon}
        iconClass={action.iconClass}
        label={action.label}
        title={withKeys(action.label, action.keys)}
        active={action.active}
        disabled={action.disabled}
        onClick={action.onSelect}
      />
    );

  return (
    <header ref={bar} className={`ui-panebar${top ? " is-top" : ""}`} data-measuring={measuring || undefined}>
      <span data-fixed="" className="ui-panebar-actions">
        {start}
        {back && <IconButton icon="back" label="Back" title={withKeys("Back", back.keys)} disabled={!back.can} onClick={back.onPress} />}
        {forward && <IconButton icon="forward" label="Forward" title={withKeys("Forward", forward.keys)} disabled={!forward.can} onClick={forward.onPress} />}
      </span>
      <nav aria-label="Where you are" className="ui-panebar-path">
        {crumbs.map((crumb, i) => {
          if (i >= from && i < to) {
            // The first one left out stands for them all.
            return i > from ? null : (
              <span key="left-out" className="ui-panebar-crumb">
                <Menu
                  label="Show the parents left out"
                  align="left"
                  buttonClass="ui-icon-btn is-sm"
                  items={crumbs.slice(from, to).map((c) => ({ label: c.label, icon: c.icon, onSelect: () => c.onOpen?.(PLAIN) }))}
                >
                  …
                </Menu>
                <span aria-hidden="true" data-away={(to === last && unnamed) || undefined}>
                  /
                </span>
              </span>
            );
          }
          return <Crumb key={crumb.id} crumb={crumb} last={i === last} nextAway={i === last - 1 && crumbs[last]!.away === true} />;
        })}
      </nav>
      {middle !== undefined && (
        <div data-fixed="" className="ui-panebar-middle">
          {middle}
        </div>
      )}
      {aside !== undefined && (
        <div data-fixed="" className="ui-panebar-aside">
          {aside}
        </div>
      )}
      {inRow.length > 0 && (
        <div className="ui-panebar-actions">
          {inRow.filter((a) => a.quiet).map(button)}
          {inRow.filter((a) => !a.quiet).map(button)}
        </div>
      )}
      {(panel || entries.length > 0) && (
        <span data-fixed="" className="ui-panebar-actions">
          {panel && <IconButton data-quiet={panel.quiet && !panel.open ? "" : undefined} icon="panel" label={panelLabel} title={withKeys(panelLabel, panel.keys)} active={panel.open} onClick={panel.onToggle} />}
          {entries.length > 0 && (
            <Menu label={moreLabel} buttonClass="ui-icon-btn" items={entries}>
              <Icon name="more" />
            </Menu>
          )}
        </span>
      )}
      {end && (
        <span data-fixed="" className="ui-panebar-actions">
          {end}
        </span>
      )}
    </header>
  );
});

/** One part of the path, with the way to what is beside it. */
function Crumb({ crumb, last, nextAway }: { crumb: PaneCrumb; last: boolean; nextAway: boolean }) {
  const [open, setOpen] = useState(false);
  const part = useRef<HTMLButtonElement>(null);
  const { siblings, onOpen } = crumb;
  const toggle = () => setOpen((was) => !was);
  const face = (
    <>
      {crumb.icon}
      <span className="ui-panebar-name">{crumb.label}</span>
      {crumb.count !== undefined && <span className="ui-panebar-count">{typeof crumb.count === "number" ? crumb.count.toLocaleString() : crumb.count}</span>}
      {crumb.mark}
    </>
  );
  const here = last ? ("page" as const) : undefined;
  const lists = siblings ? ({ "aria-haspopup": "dialog", "aria-expanded": open } as const) : {};
  return (
    <span data-crumb="" data-away={crumb.away || undefined} className="ui-panebar-crumb">
      {(onOpen && !last) || siblings ? (
        <button
          ref={part}
          type="button"
          title={crumb.label}
          aria-current={here}
          {...lists}
          aria-description={siblings && !last ? "Press the down arrow for what is beside it" : undefined}
          onClick={last || !onOpen ? toggle : onOpen}
          onAuxClick={(event) => event.button === 1 && !last && onOpen?.(event)}
          onContextMenu={crumb.onContextMenu}
          data-ahead={crumb.ahead}
          onKeyDown={(event) => {
            if (!siblings || open || event.key !== "ArrowDown") return;
            event.preventDefault();
            setOpen(true);
          }}
        >
          {face}
        </button>
      ) : (
        <span aria-current={here} title={crumb.label}>
          {face}
        </span>
      )}
      {!last && (
        <span data-beside={siblings ? "" : undefined} data-open={siblings && open ? "" : undefined} className="ui-panebar-slot">
          <span aria-hidden="true" className="ui-panebar-stroke" data-away={nextAway || undefined}>
            /
          </span>
          {siblings && (
            <button type="button" tabIndex={-1} className="ui-panebar-beside" aria-label={`Beside ${crumb.label}`} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
              <Icon name="chevron-down" className="size-3.5" />
            </button>
          )}
        </span>
      )}
      {open && siblings?.(part, () => setOpen(false))}
    </span>
  );
}

/** A plain click, for the crumbs in the menu. */
const PLAIN = { button: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false } as MouseEvent;
