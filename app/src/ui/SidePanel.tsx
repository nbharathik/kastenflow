// The one look of a panel at the side: its frame with tabs or a title, groups
// that fold, and rows. A page's details, a project's panel and a page at the
// side are all built from these. Space parts things, not lines; a button is
// quiet until it is pointed at.

import "./side-panel.css";

import { useId, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { motionMs } from "../lib/motion";
import { Menu, type MenuEntry } from "../shell/Menu";
import { IconButton } from "./Button";
import { Icon } from "./Icon";
import { Tabs, type TabItem } from "./Tabs";

interface SidePanelProps {
  /** What the panel is, for screen readers. */
  label: string;
  /** Its name in the header, where it has no tabs. */
  title?: ReactNode;
  /** `<PanelTabs>`, in place of a title. */
  tabs?: ReactNode;
  /** Small buttons before the close button. */
  actions?: ReactNode;
  onClose?: () => void;
  /** The close button's tooltip, with its shortcut. */
  closeTitle?: string;
  /** The handle on the panel's edge that sets its width. */
  edge?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Attributes of the part that scrolls: a tab panel's role and names. */
  body?: HTMLAttributes<HTMLDivElement> & { [data: `data-${string}`]: string | undefined };
  children?: ReactNode;
}

export function SidePanel({ label, title, tabs, actions, onClose, closeTitle = "Close panel", edge, className = "", style, body, children }: SidePanelProps) {
  return (
    <aside className={`ui-side ${className}`} style={style} aria-label={label}>
      {edge}
      <div className="ui-side-top">
        {tabs ?? <h2 className="ui-side-title">{title}</h2>}
        {(actions || onClose) && (
          <span className="ui-side-tools">
            {actions}
            {onClose && <IconButton icon="close" size="sm" label="Close panel" title={closeTitle} onClick={onClose} />}
          </span>
        )}
      </div>
      <div {...body} className={`ui-side-body ${body?.className ?? ""}`}>
        {children}
      </div>
    </aside>
  );
}

interface PanelTabsProps<T extends string> {
  label: string;
  value: T;
  /** Give each an icon: it stands for the word where the panel is narrow. */
  tabs: readonly TabItem<T>[];
  onChange: (value: T) => void;
  ids?: string;
}

/** The panel's tabs: plain words over one thin line, icons where there is no room for words. */
export function PanelTabs<T extends string>(props: PanelTabsProps<T>) {
  return <Tabs {...props} className="is-side" />;
}

const FOLD_KEY = "kasten.panel.fold.";
/** How long the groups below take to find their places (the base step). */
const FOLD_MS = 140;

function savedFold(name: string, start: boolean): boolean {
  try {
    const saved = localStorage.getItem(FOLD_KEY + name);
    return saved === null ? start : saved === "1";
  } catch {
    return start;
  }
}

function keepFold(name: string, folded: boolean): void {
  try {
    localStorage.setItem(FOLD_KEY + name, folded ? "1" : "0");
  } catch {
    // Storage can be off: the group is as it started on the next page.
  }
}

/** Makes `change`, and lets what stands below `group` slide from where it was. A second change half-way starts from where things are then. */
function slideBelow(group: HTMLElement, change: () => void): void {
  const ms = motionMs(FOLD_MS);
  const below: { el: HTMLElement; top: number }[] = [];
  if (ms) for (let el = group.nextElementSibling; el; el = el.nextElementSibling) below.push({ el: el as HTMLElement, top: el.getBoundingClientRect().top });
  flushSync(change);
  for (const { el } of below) for (const running of el.getAnimations?.() ?? []) if (running.id === "ui-side-slide") running.cancel();
  const moves = below.map(({ el, top }) => ({ el, by: top - el.getBoundingClientRect().top }));
  for (const { el, by } of moves) if (Math.abs(by) > 1) el.animate?.([{ translate: `0 ${by}px` }, { translate: "0 0" }], { id: "ui-side-slide", duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)" });
}

interface PanelGroupProps {
  /** Whether it is folded is remembered under this name, for every page. */
  name: string;
  title: string;
  count?: number;
  /** Quiet words in the heading while the group is folded, such as "312 words, 2 min". */
  summary?: ReactNode;
  /** What a "…" button in the heading offers. */
  menu?: MenuEntry[];
  /** More small buttons in the heading, before the menu's. */
  actions?: ReactNode;
  startFolded?: boolean;
  /** Unfolded while this is true, whatever was remembered: something in it is being written. */
  open?: boolean;
  className?: string;
  children?: ReactNode;
}

/** A titled part of a panel that folds. What is folded is not drawn, so it does no work. */
export function PanelGroup({ name, title, count, summary, menu, actions, startFolded = false, open = false, className = "", children }: PanelGroupProps) {
  const [shut, setFolded] = useState(() => savedFold(name, startFolded));
  const folded = shut && !open;
  const group = useRef<HTMLElement>(null);
  /** Unfolded by hand: only then does the content fade in. */
  const [turned, setTurned] = useState(false);
  const id = useId();
  const toggle = () => {
    keepFold(name, !folded);
    slideBelow(group.current!, () => {
      setFolded(!folded);
      setTurned(true);
    });
  };
  return (
    <section ref={group} className={`ui-side-group ${className}`} aria-label={title} data-group={name} data-folded={folded ? "" : undefined}>
      <div className="ui-side-head">
        <h3>
          <button type="button" className="ui-side-fold" aria-expanded={!folded} aria-controls={folded ? undefined : id} onClick={toggle}>
            <span className="ui-side-name">{title}</span>
            {count !== undefined && <span className="ui-side-count">{count.toLocaleString()}</span>}
            <Icon name="chevron" className="ui-side-chevron size-3.5" />
            {folded && summary !== undefined && <span className="ui-side-summary">{summary}</span>}
          </button>
        </h3>
        {(actions || (menu && menu.length > 0)) && (
          <span className="ui-side-acts">
            {actions}
            {menu && menu.length > 0 && (
              <Menu label={`More for ${title}`} items={menu} buttonClass="ui-icon-btn is-sm">
                <Icon name="more" className="size-[15px]" />
              </Menu>
            )}
          </span>
        )}
      </div>
      {!folded && (
        <div id={id} className={`ui-side-content${turned ? " is-unfolding" : ""}`}>
          {children}
        </div>
      )}
    </section>
  );
}

type RowTag = "div" | "li" | "button" | "a";
type PanelRowProps<T extends RowTag> = { as?: T } & ComponentPropsWithRef<T>;

/** One line of a panel. Buttons in a `ui-side-row-acts` span show on hover and focus, with their room kept. */
export function PanelRow<T extends RowTag = "div">({ as, className = "", ...rest }: PanelRowProps<T>) {
  const Tag = (as ?? "div") as "div";
  const type = as === "button" ? { type: "button" } : null;
  return <Tag {...type} {...(rest as ComponentPropsWithRef<"div">)} className={`ui-side-row ${className}`} />;
}
