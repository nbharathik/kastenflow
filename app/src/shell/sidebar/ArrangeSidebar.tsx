// Arranging the sidebar: which views and which sections it shows, and in
// which order. Every change shows in the sidebar at once. The same lists are
// in "Customize sidebar" and in Settings.

import "./sidebar.css";

import { useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { useBrowserOn } from "../../features/browser/prefs";
import { Popup } from "../../features/pages/page/Popup";
import { useReview } from "../../features/review/store";
import { usePrefs } from "../../features/workspace/prefs";
import { moved } from "../../features/workspace/project-order";
import { inTauri } from "../../lib/api";
import { useFlip } from "../../lib/flip";
import { usePluginsVersion } from "../../plugins/registry";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { availableNav, pin, pinnedIds, unpin } from "../nav";
import { arrangedSections, isOff, moveSection, switchSection, type SectionId } from "./sections";
import { startReorder } from "./reorder";
import { showPart } from "./show-part";

interface Entry {
  id: string;
  label: string;
  icon: IconName;
  hint?: string;
  on: boolean;
  /** It has a place among the others that can be changed. */
  moves: boolean;
}

interface ListProps {
  label: string;
  entries: readonly Entry[];
  onSwitch(id: string, on: boolean): void;
  /** Puts `id` where `to` stands now. */
  onMove(id: string, to: string): void;
  /** A drag begins: what brings the order back if it is let go of with Escape. */
  onHold(): () => void;
}

/** A list of switches, one stop in the Tab order: ↑ ↓ go between them, Space turns one on or off, Alt+↑ ↓ or the pointer moves it. */
function OrderList({ label, entries, onSwitch, onMove, onHold }: ListProps) {
  const list = useRef<HTMLUListElement>(null);
  const back = useRef<(() => void) | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  useFlip(list, entries.map((e) => e.id).join(" "));
  const stop = entries.some((e) => e.id === at) ? at : entries[0]?.id;
  // Read while a drag goes on, after the list was drawn again.
  const latest = useRef(entries);
  latest.current = entries;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const from = entries.findIndex((e) => e.id === (event.target as HTMLElement).dataset.id);
    const to = event.key === "Home" ? 0 : event.key === "End" ? entries.length - 1 : step ? from + step : null;
    if (from < 0 || to === null || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const there = entries[to];
    if (!there) return;
    if (event.altKey) {
      if (step && entries[from]!.moves && there.moves) onMove(entries[from]!.id, there.id);
    } else list.current?.querySelectorAll<HTMLElement>("[role=switch]")[to]?.focus();
  };

  return (
    <ul ref={list} aria-label={label} className={`side-order${held ? " is-held" : ""}`} onKeyDown={onKeyDown}>
      {entries.map((entry) => (
        <li key={entry.id} data-order={entry.moves ? entry.id : undefined} data-flip={held === entry.id ? undefined : entry.id} data-held={held === entry.id ? "" : undefined}>
          <button
            type="button"
            role="switch"
            aria-checked={entry.on}
            aria-label={entry.label}
            aria-description={[entry.hint, entry.moves ? "Alt with the up and down arrows moves it" : null].filter(Boolean).join(". ") || undefined}
            tabIndex={entry.id === stop ? 0 : -1}
            data-id={entry.id}
            className="side-order-row"
            onFocus={() => setAt(entry.id)}
            onClick={() => onSwitch(entry.id, !entry.on)}
            onPointerDown={(event) => {
              if (!entry.moves || !list.current) return;
              startReorder(event, list.current, entry.id, {
                held: (id) => {
                  if (id) back.current = onHold();
                  setHeld(id);
                },
                to: (id, place) => {
                  const there = latest.current.filter((e) => e.moves)[place];
                  if (there) onMove(id, there.id);
                },
                done: (keep) => !keep && back.current?.(),
              });
            }}
          >
            <span className="side-order-grip" aria-hidden="true">
              {entry.moves && <Icon name="grip" className="size-3.5" />}
            </span>
            <Icon name={entry.icon} className="size-4" />
            <span className="side-order-name">
              {entry.label}
              {entry.hint && <span className="side-order-hint">{entry.hint}</span>}
            </span>
            <span className="side-switch" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** `list` with `id` put where `to` stands. */
const putAt = (list: readonly string[], id: string, to: string): string[] => moved(list, list.indexOf(id), list.indexOf(to));

function Views() {
  // The Browser joins once it is turned on, Review while proposals wait, and what plugins add while they are on.
  useBrowserOn();
  useReview((s) => s.proposals.length);
  usePluginsVersion();
  const saved = usePrefs((s) => s.navPinned);
  const set = usePrefs((s) => s.set);
  const pinned = pinnedIds(saved);
  const there = availableNav();
  const byId = new Map(there.map((item) => [item.id as string, item]));
  // The ones on show in their order, then the rest as "All views" lists them.
  const shown = pinned.flatMap((id) => byId.get(id) ?? []);
  const entries = [...shown, ...there.filter((item) => !pinned.includes(item.id))].map(({ id, label, icon }) => ({ id, label, icon, on: pinned.includes(id), moves: pinned.includes(id) }));
  return (
    <OrderList
      label="Views in the sidebar"
      entries={entries}
      onSwitch={(id, on) => {
        set({ navPinned: on ? pin(pinned, id) : unpin(pinned, id) });
        if (on) showPart(id);
      }}
      onMove={(id, to) => {
        set({ navPinned: putAt(pinned, id, to) });
        showPart(id);
      }}
      onHold={() => () => set({ navPinned: saved })}
    />
  );
}

function Sections() {
  const saved = usePrefs((s) => s.sidebarSections);
  const off = usePrefs((s) => s.sidebarOff);
  const set = usePrefs((s) => s.set);
  const all = arrangedSections(saved);
  const ids = all.map((s) => s.id);
  return (
    <OrderList
      label="Sections in the sidebar"
      // The browser preview has no Studios.
      entries={all.filter((s) => s.id !== "Studios" || inTauri()).map(({ id, icon, hint }) => ({ id, label: id, icon, hint, on: !isOff(off, id), moves: true }))}
      onSwitch={(id, on) => {
        set({ sidebarOff: switchSection(off, id as SectionId, on) });
        if (on) showPart(id);
      }}
      onMove={(id, to) => {
        set({ sidebarSections: moveSection(saved, ids.indexOf(id as SectionId), ids.indexOf(to as SectionId)) });
        showPart(id);
      }}
      onHold={() => () => set({ sidebarSections: saved })}
    />
  );
}

/** Whether the sidebar is arranged as it comes. */
export function useUsualSidebar(): boolean {
  return usePrefs((s) => s.navPinned === null && s.sidebarSections === null && s.sidebarOff === null);
}

export const resetSidebar = (): void => usePrefs.getState().set({ navPinned: null, sidebarSections: null, sidebarOff: null });

export function ResetSidebar() {
  const usual = useUsualSidebar();
  return (
    <Button size="sm" icon="undo" disabled={usual} onClick={resetSidebar}>
      Reset to the usual
    </Button>
  );
}

export function ArrangeSidebar() {
  return (
    <div className="side-arrange">
      {/* The short list first: the views fill more than one screen of the panel. */}
      <h3 className="side-arrange-head">Sections</h3>
      <Sections />
      <h3 className="side-arrange-head">Views</h3>
      <Views />
    </div>
  );
}

/** "Customize sidebar", over the line under the pages that opens it. */
export function CustomizePanel({ anchor, onClose }: { anchor: RefObject<HTMLElement | null>; onClose(): void }) {
  return (
    <Popup label="Customize sidebar" anchor={anchor} onClose={onClose} className="side-customize-panel">
      <ArrangeSidebar />
      <div className="side-arrange-foot">
        <ResetSidebar />
      </div>
    </Popup>
  );
}
