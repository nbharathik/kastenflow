// The sidebar: its button, search and a new page, the views, the tree of
// pages, and the foot with the vault's name. Its parts are in shell/sidebar/.

import "./sidebar/sidebar.css";

import { useCallback, useRef } from "react";

import { keyTitle, useKeyLabel } from "../features/shortcuts/store";
import { useWorkspace } from "../features/workspace/store";
import { useShell } from "../lib/store";
import { IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Kbd } from "../ui/Kbd";
import { useShowPart } from "./sidebar/show-part";
import { SideFoot } from "./sidebar/SideFoot";
import { SideTree } from "./sidebar/SideTree";
import { ViewList } from "./sidebar/ViewList";
import { HideSidebar } from "./SidebarButton";

export function Sidebar() {
  const paletteKey = useKeyLabel("palette");
  const nav = useRef<HTMLElement>(null);
  useShowPart(nav);
  // The arrows go on from the views into the tree, and back.
  const enter = useRef<() => void>(null);
  const below = useCallback(() => enter.current?.(), []);
  const above = useCallback(() => [...(nav.current?.querySelectorAll<HTMLElement>("[data-nav-main]") ?? [])].at(-1)?.focus(), []);

  return (
    <nav ref={nav} id="sidebar" aria-label="Sidebar" className="side">
      <div className="side-top" data-tauri-drag-region="">
        <HideSidebar />
        <button type="button" className="side-search" onClick={() => useShell.getState().setPalette(true)}>
          <Icon name="search" className="size-4" />
          <span className="flex-1">Search</span>
          {paletteKey && <Kbd keys={paletteKey} />}
        </button>
        <IconButton icon="compose" label="New page" title={keyTitle("New page", "new-page")} onClick={() => useWorkspace.getState().newPage()} />
      </div>
      <ViewList onBelow={below} />
      <SideTree onAbove={above} enter={enter} />
      <SideFoot />
    </nav>
  );
}
