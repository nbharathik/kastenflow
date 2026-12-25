// A tab strip: one tab is in the Tab order, the arrows, Home and End move
// between them. A tab is chosen as it is pressed. The chosen tab has an ink underline.

import "./kit.css";

import { useRef, type KeyboardEvent } from "react";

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
}

export function Tabs<T extends string>({ label, value, tabs, onChange, ids }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  const press = usePress(onChange);
  const move = (event: KeyboardEvent, index: number) => {
    const last = tabs.length - 1;
    const to = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + last) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
    if (to < 0) return;
    event.preventDefault();
    onChange(tabs[to]!.value);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  return (
    <div ref={list} role="tablist" aria-label={label} className="ui-tabs">
      {tabs.map((tab, i) => (
        <button key={tab.value} type="button" role="tab" id={ids && `${ids}-tab-${tab.value}`} aria-controls={ids && `${ids}-panel-${tab.value}`} aria-selected={tab.value === value} tabIndex={tab.value === value ? 0 : -1} className="ui-tab" {...press(tab.value)} onKeyDown={(event) => move(event, i)}>
          {tab.icon && <Icon name={tab.icon} className="size-[15px]" />}
          {tab.label}
          {tab.count !== undefined && <span className="ui-tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
