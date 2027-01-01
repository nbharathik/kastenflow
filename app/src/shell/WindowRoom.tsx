// The panes, with the mini chat over them, and what stands beside them: a page
// looked at beside, the side stack, the AI panels, the main chat. The row of
// tabs goes on over all of them to the window's right end, where its own
// actions stay (frame/WindowEnd.tsx).

import "./frame/frame.css";

import { Activity, useState } from "react";

import { useAgentPanel } from "../features/agents/panel/state";
import { usePanels } from "../features/chat/panels/state";
import { usePeek } from "../features/peek/store";
import { useWorkspace } from "../features/workspace/store";
import { lazyNow } from "../lib/lazy-now";
import { laterPart } from "../lib/later";
import { useShell } from "../lib/store";
import { ViewBoundary } from "../ui/ViewBoundary";
import { LeaveFocus } from "./focus-mode";
import { WindowEnd } from "./frame/WindowEnd";
import { Panes } from "./Panes";
import { useTabsHidden } from "./TabStrip";

/** Fetched when it is first shown, and not already while the window rests. */
const WHEN_ASKED = { ahead: false };

// The AI button comes after the first frame, and the two chats' own code when one is first opened.
const MiniHost = laterPart(() => import("../features/chat/ChatHost").then((m) => m.MiniHost), WHEN_ASKED);
const MainHost = laterPart(() => import("../features/chat/ChatHost").then((m) => m.MainHost), WHEN_ASKED);
// The AI panels beside the pages load when the first one is opened (the list of open panels is all that stays here).
const AiPanels = lazyNow(() => import("../features/chat/panels/AiPanels").then((m) => m.default));
// These load when first shown, or before that while the window rests.
const SideStack = laterPart(() => import("../features/stack/SideStack").then((m) => m.SideStack));
const PagePeek = laterPart(() => import("./peek/PagePeek").then((m) => m.PagePeek));
// How much agents may do, at the side of the view.
const AgentPanel = laterPart(() => import("../features/agents/panel/AgentPanel").then((m) => m.default), WHEN_ASKED);

export function WindowRoom() {
  const focusMode = useShell((s) => s.focusMode);
  const noTabs = useTabsHidden();
  const stackOpen = useWorkspace((s) => s.stackOpen);
  const panelsOpen = usePanels((s) => s.list.length > 0);
  // Once a page was looked at beside, the peek stays mounted: it slides out after it is closed.
  const peeking = usePeek((s) => s.peek !== null);
  const [peeked, setPeeked] = useState(false);
  if (peeking && !peeked) setPeeked(true);
  // The same for the agent settings, which stand in the same place.
  const settingAgents = useAgentPanel((s) => s.open);
  const [setAgents, setSetAgents] = useState(false);
  if (settingAgents && !setAgents) setSetAgents(true);
  return (
    <div className="kasten-window-room" data-window-room="" data-no-tabs={noTabs || undefined} data-bare={focusMode || undefined} data-tauri-drag-region="">
      {focusMode && <LeaveFocus />}
      {/* A page beside the panes takes its room from them alone. */}
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-clip" data-peek-room="" data-tauri-drag-region="">
        <Panes />
        {peeked && <PagePeek />}
        {setAgents && <AgentPanel />}
        <MiniHost />
      </div>
      {/* Out of sight in focus mode, and as they were after it. */}
      <Activity mode={focusMode ? "hidden" : "visible"}>
        {stackOpen && <SideStack />}
        {panelsOpen && (
          <ViewBoundary place="ai-panels">
            <AiPanels />
          </ViewBoundary>
        )}
      </Activity>
      <MainHost />
      {!focusMode && <WindowEnd />}
    </div>
  );
}
