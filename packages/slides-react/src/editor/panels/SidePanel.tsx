import { type JSX, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import type { EditorSession } from "../session/session.ts";
import { type EditorUi, PANEL_NAMES } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, type MenuItem } from "../ui/Menu.tsx";
import { type Anchor, anchorOf } from "../ui/Popover.tsx";
import { useUiState } from "../useUi.ts";
import { FoldsProvider, useFolds } from "./format/PanelSection.tsx";
import { PANELS } from "./registry.tsx";
import "./side-panel.css";

/**
 * Delete and Backspace inside the panel are not the slide's: a button or a
 * folded section that has the focus must not delete what is selected.
 */
function keepDeletes(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === "Delete" || event.key === "Backspace") event.stopPropagation();
}

/**
 * Enter or Escape in a box of the panel is the end of what was being typed: the
 * change is in (a box commits on Enter), and the keys go back to the slide, so
 * undo and the arrow keys work on it at once instead of on the text of the box.
 * The move waits until the change is drawn, so leaving the box does not put it in twice.
 */
function handBack(event: KeyboardEvent<HTMLElement>): void {
  const box = event.target;
  if (event.key !== "Enter" && event.key !== "Escape") return;
  if (!(box instanceof HTMLInputElement) || box.disabled || !["text", "search", "number"].includes(box.type)) return;
  const stage = event.currentTarget.closest(".ks-editor")?.querySelector<HTMLElement>(".ks-stage");
  if (stage) queueMicrotask(() => stage.focus({ preventScroll: true }));
}

/**
 * The panel on the right: format options, themes, transitions, steps, comments and the rest; the assistant and the deck notes take turns with it
 * (`RightDock`). Its head says which one it is, and opens the menu of the others. The panels themselves are named in `registry.tsx`.
 */
export function SidePanel({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const panel = useUiState(ui).panel;
  const entry = panel ? PANELS[panel] : null;
  const headId = useId();
  const name = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<Anchor | null>(null);
  // A press on the name shuts an open menu, as a press anywhere outside it does: the click that ends that press must not open it again.
  const shuts = useRef(false);
  useEffect(() => {
    const press = (event: PointerEvent) => {
      shuts.current = menu !== null && event.target instanceof Node && Boolean(name.current?.contains(event.target));
    };
    window.addEventListener("pointerdown", press, true);
    return () => window.removeEventListener("pointerdown", press, true);
  }, [menu]);
  // The sections a person folded stay folded, whichever panel is shown, and the next time the editor opens.
  const folds = useFolds(ui, ["access"]);
  const others = (): MenuItem[] => PANEL_NAMES.filter((other) => other !== panel).map((other) => ({ id: other, label: PANELS[other].label, icon: PANELS[other].icon, run: () => ui.openPanel(other) }));

  return (
    <aside
      className="ks-side-panel ks-sp"
      aria-label="Side panel"
      // A press on its words leaves the focus in the panel, so its keys (Ctrl+A) still reach it.
      tabIndex={-1}
      onKeyDown={(event) => {
        keepDeletes(event);
        handBack(event);
      }}
    >
      <div className="ks-sp-head">
        <button
          ref={name}
          id={headId}
          type="button"
          className="ks-btn ks-sp-name"
          data-side-head=""
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(event) => {
            if (event.detail === 0 || !shuts.current) setMenu(anchorOf(event.currentTarget));
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown") return;
            event.preventDefault();
            setMenu(anchorOf(event.currentTarget));
          }}
        >
          <span className="ks-sp-name-words">{entry?.label}</span>
          <Icon name="chevron-down" size={14} />
        </button>
        {menu ? <Menu items={others()} anchor={menu} label="Other panels" onFirst onClose={() => setMenu(null)} /> : null}
        <IconButton icon="x" label="Close panel" className="ks-sp-close" onClick={() => ui.openPanel(null)} />
      </div>
      <div className="ks-sp-body" role="region" aria-labelledby={headId}>
        <FoldsProvider folds={folds}>{entry ? <entry.Panel session={session} ui={ui} /> : null}</FoldsProvider>
      </div>
    </aside>
  );
}
