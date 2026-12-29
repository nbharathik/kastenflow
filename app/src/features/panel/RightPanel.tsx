// The right panel beside an open page: its details in one tab (properties,
// outline, links and facts, one under the other), its history in the next and
// its comments in the third; a project's pages have the project's tab first.
// Ctrl+. shows or hides it; Ctrl+Shift+Y opens it on History. The chat is the
// window's own, docked at the right (ChatDock), not a tab of each page.

import "./panel.css";

import { useCallback, useId, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

import { useShell } from "../../lib/store";
import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { PanelTabs, SidePanel } from "../../ui/SidePanel";
import { ErrorState } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import type { HighlightsModel } from "../annotations/use-text-highlights";
import { focusAddComment } from "../pages/comments/focus-add";
import type { CommentsEditor } from "../pages/comments/use-comments";
import { keyTitle } from "../shortcuts/store";
import type { PageSession } from "../workspace/page/page-session";
import { usePaneId } from "../workspace/pane-context";
import type { OutlineEditor } from "./outline/page-read";
import { errorText, type PanelPage, type Reload } from "./page-edit";
import { PANEL_SHARE, usePanel, usePanelTab, usePanelWidth, type PanelTab } from "./panel-store";
import { ResizeHandle } from "./ResizeHandle";
import { tabsFor } from "./tabs";
import { useTabView } from "./use-tab-view";

export interface RightPanelProps {
  /** The note as the workspace lists it now. */
  note: NoteMeta;
  /** The page's current body; the History tab compares versions with it. */
  body: string;
  /** The page's body element, for the outline and word counts. */
  root: RefObject<HTMLDivElement | null>;
  client: VaultClient;
  session: PageSession;
  /** Starts the page again on a note, after a change the session cannot adopt. */
  onReload: Reload;
  /** The page's editor, for the Comments tab to place comments in its words and to show them. */
  editor?: RefObject<(CommentsEditor & OutlineEditor) | null>;
  /** Counts the times the editor became ready. */
  ready?: number;
  /** The highlights on a page kept from the web, listed in the Details tab. */
  highlights?: HighlightsModel;
}

export function RightPanel({ note, body, root, client, session, onReload, editor, ready = 0, highlights }: RightPanelProps) {
  const paneId = usePaneId();
  const chosen = usePanelTab(paneId);
  const width = usePanelWidth(paneId);
  const page = useMemo<PanelPage>(() => ({ client, session, onReload }), [client, session, onReload]);
  const id = useId();
  const own = tabsFor(note);
  // A tab this page does not have (the project's, on a page of none) is its details here.
  const entry = own.find((t) => t.id === chosen) ?? own.find((t) => t.id === "details")!;
  const { shown, error, retry } = useTabView(entry, client, note);
  const content = useRef<HTMLDivElement>(null);

  const onComment = useCallback(() => {
    usePanel.getState().setTab(paneId, "comments");
    focusAddComment(paneId);
  }, [paneId]);

  // Each tab comes back scrolled as it was left.
  const places = useRef(new Map<PanelTab, number>());
  useLayoutEffect(() => {
    const scroller = content.current?.parentElement;
    // The project's overview keeps its own place, the same beside each of its pages.
    if (!shown || !scroller || shown.id === "project") return;
    const at = places.current.get(shown.id) ?? 0;
    if (scroller.scrollTop !== at) scroller.scrollTop = at;
    const keep = () => places.current.set(shown.id, scroller.scrollTop);
    scroller.addEventListener("scroll", keep, { passive: true });
    return () => scroller.removeEventListener("scroll", keep);
  }, [shown?.id]);

  return (
    <SidePanel
      label="Page details"
      className="kasten-side-panel"
      style={{ width, maxWidth: `${PANEL_SHARE * 100}%` }}
      edge={<ResizeHandle pane={paneId} />}
      tabs={<PanelTabs label="Panel" ids={id} value={entry.id} onChange={(tab) => usePanel.getState().setTab(paneId, tab)} tabs={own.map((t) => ({ value: t.id, label: t.label, icon: t.icon }))} />}
      onClose={() => useShell.getState().togglePanel(paneId)}
      closeTitle={keyTitle("Close panel", "panel")}
      body={{ role: "tabpanel", id: `${id}-panel-${entry.id}`, "aria-labelledby": `${id}-tab-${entry.id}`, "data-tab": shown?.id, className: "kasten-panel-body" }}
    >
      <div ref={content} className="kasten-panel-content">
        {error ? (
          <ErrorState message={errorText(error)} onRetry={retry} />
        ) : shown ? (
          <shown.view.View note={note} body={body} page={page} root={root} editor={editor} ready={ready} highlights={highlights} onComment={onComment} />
        ) : (
          <Wait label={`Opening the ${entry.label.toLowerCase()}`} />
        )}
      </div>
    </SidePanel>
  );
}
