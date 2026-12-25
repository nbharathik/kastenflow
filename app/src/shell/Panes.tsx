import { Activity, useEffect, useRef } from "react";

import { PaneContext } from "../features/workspace/pane-context";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import { activeTab, type Pane as PaneData } from "../features/workspace/tabs";
import { useShell } from "../lib/store";
import { useHeldPlace } from "./focus-mode";
import { KeepAlive } from "./KeepAlive";
import { PaneBody } from "./PaneBody";
import { PaneDivider } from "./PaneDivider";
import { useFocusOnPane } from "./page-focus";
import { usePaneGlide } from "./pane-glide";
import { useSettled } from "./settled-place";
import { useFocusAfterPane } from "./pane-focus";
import { useTabDrop } from "./tab-drag";
import { isDeckPlace } from "./sidebar/shown";
import { TabStrip, useTabsHidden } from "./TabStrip";
import { TopBar } from "./TopBar";

/** The main area: up to three panes side by side, each with its tabs,
 * with one thin line between them that moves. In focus mode the others stay
 * where they are, hidden, so they come back as they were: their tabs, their
 * place in a page and what can be undone in it. */
export function Panes() {
  const panes = useWorkspace((s) => s.layout.panes);
  const focus = useWorkspace((s) => s.layout.focus);
  const focusMode = useShell((s) => s.focusMode);
  const shown = focusMode ? panes.filter((p) => p.id === focus) : panes;
  const row = useRef<HTMLDivElement>(null);
  usePaneGlide(row, shown.map((p) => p.id).join(" "));
  useFocusAfterPane(row, panes.map((p) => p.id).join(" "), focus);
  const ids = panes.map((p) => p.id).join(" ");
  useFocusOnPane(focus, ids);
  // A pane that opens later takes the keys once its page is there; the window starts without.
  const started = useRef(false);
  useEffect(() => {
    started.current = true;
  }, []);
  return (
    <div ref={row} className="kasten-panes flex min-h-0 min-w-0 flex-1 overflow-clip">
      {panes.map((pane, i) => {
        const here = !focusMode || pane.id === focus;
        // A browser tab is a native window over the app: it goes with its pane, as it does with its tab.
        if (!here && !canKeep(activeTab(pane))) return null;
        return (
          <Activity key={pane.id} mode={here ? "visible" : "hidden"}>
            {i > 0 && !focusMode && <PaneDivider left={panes[i - 1]!} right={pane} />}
            <Pane pane={pane} first={i === 0} last={i === panes.length - 1} focused={pane.id === focus && panes.length > 1} bare={focusMode && here} added={started.current} />
          </Activity>
        );
      })}
    </div>
  );
}

interface PaneProps {
  pane: PaneData;
  first: boolean;
  last: boolean;
  /** Marks the pane keys act on, when there are several. */
  focused: boolean;
  /** Focus mode: only the view. */
  bare: boolean;
  /** It opened after the window did. */
  added: boolean;
}

/** A browser tab is a native window that is hidden when its tab is, so it is never kept ready. */
const canKeep = (tab: PaneData["tabs"][number]) => tab.place.view !== "web";

function Pane({ pane, first, last, focused, bare, added }: PaneProps) {
  const dropping = useTabDrop((s) => s.pane === pane.id);
  const noTabs = useTabsHidden();
  const ws = useWorkspace.getState();
  const keep = usePrefs((s) => s.keepTabs);
  // What is drawn: the last view stays until the new one can take its place.
  const wanted = activeTab(pane);
  const settled = useSettled(wanted, pane.tabs);
  const tabs = settled === wanted ? pane.tabs : pane.tabs.map((tab) => (tab.id === settled.id ? settled : tab));
  // Tabs that mount after the pane first showed fade in; the first view shows at once.
  const section = useRef<HTMLElement>(null);
  useHeldPlace(section, bare);
  const begun = useRef(false);
  const wasAdded = useRef(added);
  useEffect(() => {
    begun.current = true;
  }, []);
  return (
    <section
      ref={section}
      aria-label="Pane"
      data-pane-id={pane.id}
      data-glide={canKeep(activeTab(pane)) ? undefined : "still"}
      className={`kasten-pane relative flex min-w-0 flex-col ${focused ? "is-focused" : ""} ${bare ? "is-bare" : ""}`}
      style={{ flex: `${bare ? 1 : (pane.size ?? 1)} 1 0%` }}
      onMouseDownCapture={() => ws.focusPane(pane.id)}
      onFocusCapture={() => ws.focusPane(pane.id)}
    >
      <PaneContext.Provider value={pane.id}>
        {!bare && !noTabs && <TabStrip pane={pane} first={first} actions={last} />}
        {/* A deck's own row has the way back and its name (what else stands here is in the row of tabs then). */}
        {!bare && (noTabs || !isDeckPlace(activeTab(pane).place)) && <TopBar pane={pane} first={first} alone={noTabs} />}
        <KeepAlive
          items={tabs}
          active={settled.id}
          keep={keep}
          canKeep={canKeep}
          render={(tab) => <PaneBody tab={tab} fadeOnMount={begun.current} opened={begun.current || wasAdded.current} />}
        />
        {/* Where a tab dropped now would open as a pane. */}
        {dropping && <div className="kasten-pane-drop pointer-events-none absolute inset-y-0 right-0 w-1/3 rounded-l-xl border-2 border-accent/50 bg-accent/10" aria-hidden="true" />}
      </PaneContext.Provider>
    </section>
  );
}
