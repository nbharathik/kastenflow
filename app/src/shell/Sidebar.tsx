// The sidebar: search and a new page, the views, the tree of pages, the line
// that arranges it all, and the foot with the vault's name. Its parts are in
// shell/sidebar/.

import "./sidebar/sidebar.css";

import { useCallback, useRef, useState, type RefObject } from "react";

import { keyTitle, useKeyLabel } from "../features/shortcuts/store";
import { Popup } from "../features/pages/page/Popup";
import { useWorkspace } from "../features/workspace/store";
import { useFlip } from "../lib/flip";
import { useShell } from "../lib/store";
import { IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Kbd } from "../ui/Kbd";
import { ArrangeSidebar, ResetSidebar } from "./sidebar/ArrangeSidebar";
import { useShowPart } from "./sidebar/show-part";
import { SideFoot } from "./sidebar/SideFoot";
import { SideTree } from "./sidebar/SideTree";
import { ViewList } from "./sidebar/ViewList";

export function Sidebar() {
  const paletteKey = useKeyLabel("palette");
  const nav = useRef<HTMLElement>(null);
  const [arranging, setArranging] = useState(false);
  const line = useRef<HTMLButtonElement>(null);
  useShowPart(nav);
  // The arrows go on from the views into the tree, and back.
  const enter = useRef<() => void>(null);
  const below = useCallback(() => enter.current?.(), []);
  const above = useCallback(() => [...(nav.current?.querySelectorAll<HTMLElement>("[data-nav-main]") ?? [])].at(-1)?.focus(), []);

  return (
    <nav ref={nav} aria-label="Sidebar" data-peek-closes className="side">
      <div className="side-top">
        <button type="button" className="side-search" onClick={() => useShell.getState().setPalette(true)}>
          <Icon name="search" className="size-4" />
          <span className="flex-1">Search</span>
          {paletteKey && <Kbd keys={paletteKey} />}
        </button>
        <IconButton icon="compose" label="New page" title={keyTitle("New page", "new-page")} onClick={() => useWorkspace.getState().newPage()} />
      </div>
      <ViewList onBelow={below} />
      <SideTree
        onAbove={above}
        enter={enter}
        after={(drawn) => <CustomizeLine line={line} open={arranging} drawn={drawn} onPress={() => setArranging((o) => !o)} />}
      />
      <SideFoot />
      {arranging && (
        <Popup label="Customize sidebar" anchor={line} onClose={() => setArranging(false)} className="side-customize-panel">
          <ArrangeSidebar />
          <div className="side-arrange-foot">
            <ResetSidebar />
          </div>
        </Popup>
      )}
    </nav>
  );
}

/** The quiet line under the pages. It glides as the rows over it fold. */
function CustomizeLine({ line, open, drawn, onPress }: { line: RefObject<HTMLButtonElement | null>; open: boolean; drawn: unknown; onPress(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useFlip(box, drawn);
  return (
    <div ref={box} className="side-customize">
      <button ref={line} type="button" data-flip="customize" aria-haspopup="dialog" aria-expanded={open} onClick={onPress}>
        <Icon name="sliders" className="size-4" />
        Customize sidebar
      </button>
    </div>
  );
}
