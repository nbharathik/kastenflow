// A tab strip: one tab is in the Tab order, the arrows, Home and End move
// between them. A tab is chosen as it is pressed. One ink line slides to the
// chosen tab, and turns round where it is when another is chosen on the way.

import "./kit.css";

import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

import { Icon, type IconName } from "./Icon";
import { usePress } from "./press";

export interface TabItem<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
  count?: number;
}

interface TabsProps<T extends string> {
  label: string;
  value: T;
  tabs: readonly TabItem<T>[];
  onChange: (value: T) => void;
  /** Ties each tab to its panel: the tab is `<ids>-tab-<value>`, the panel `<ids>-panel-<value>`. */
  ids?: string;
  className?: string;
}

/** The line is this wide and stretched to its tab, so only its transform changes. */
const LINE = 100;

/** Puts the line under the chosen tab of `list`. It slides there from another tab; a new width of the strip moves it at once. */
function placeLine(list: HTMLElement, slide: boolean): void {
  const line = list.querySelector<HTMLElement>(":scope > .ui-tabs-line");
  const tab = list.querySelector<HTMLElement>(':scope > [aria-selected="true"]');
  if (!line) return;
  line.toggleAttribute("data-slides", slide);
  line.style.transform = tab ? `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth / LINE})` : "scaleX(0)";
}

export function Tabs<T extends string>({ label, value, tabs, onChange, ids, className = "" }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const drawn = useRef<T | null>(null);
  const widths = tabs.map((tab) => `${tab.label} ${tab.count ?? ""}`).join("|");
  useLayoutEffect(() => {
    placeLine(list.current!, drawn.current !== null && drawn.current !== value);
    drawn.current = value;
  }, [value, widths]);
  useLayoutEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    let width = list.current!.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (!list.current || list.current.offsetWidth === width) return;
      width = list.current.offsetWidth;
      placeLine(list.current, false);
    });
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, []);
  const press = usePress(onChange);
  const move = (event: KeyboardEvent, index: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const last = tabs.length - 1;
    const to = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + last) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
    if (to < 0) return;
    event.preventDefault();
    onChange(tabs[to]!.value);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  return (
    <div ref={list} role="tablist" aria-label={label} className={`ui-tabs ${className}`}>
      {tabs.map((tab, i) => (
        <button key={tab.value} type="button" role="tab" id={ids && `${ids}-tab-${tab.value}`} aria-controls={ids && `${ids}-panel-${tab.value}`} aria-selected={tab.value === value} tabIndex={tab.value === value ? 0 : -1} className="ui-tab" title={tab.label} {...press(tab.value)} onKeyDown={(event) => move(event, i)}>
          {tab.icon && <Icon name={tab.icon} className="size-[15px]" />}
          <span className="ui-tab-label">{tab.label}</span>
          {tab.count !== undefined && <span className="ui-tab-count">{tab.count}</span>}
        </button>
      ))}
      <span className="ui-tabs-line" aria-hidden="true" />
    </div>
  );
}
