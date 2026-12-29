// AI panels beside the pages: small, quiet, one for each page, a few at once. Each is the chat's own
// conversation (its messages, the review of what it stages, the message box with its Stop) on a thread of its
// own, with the page as its context. Nothing here writes to the vault: every change goes the way a chat's does.
// This whole file loads only when the first panel is opened, and a closed panel is unmounted.

import "../../pages/editor/styles/tokens.css";
import "../chat.css";
import "../threads.css";
import "../messages.css";
import "../flow.css";
import "../composer.css";
import "../chips.css";
import "../menus.css";
import "./ai-panels.css";

import { useEffect, useMemo, useRef, useState } from "react";

import { useFoldGlide } from "../../../lib/fold-glide";
import { useLeaveGhost } from "../../../lib/presence";
import { useTakesRoom } from "../../../lib/room-glide";
import { Icon } from "../../../ui/Icon";
import { focusIsLost, placeOf, returnTo } from "../../../ui/place";
import { SideEdge } from "../../../ui/SideEdge";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { ChangeSetBar } from "../changes/ChangeSetBar";
import { changesWords } from "../changes/changes";
import { useStopWithEscape } from "../keys";
import { hasNoProvider } from "../no-provider";
import { MAX_KEPT } from "../selection/chip";
import { useChat } from "../store";
import { threadStatus, type Thread } from "../thread";
import { STATUS_WORDS, useViewing } from "../unread";
import { Composer, type ComposerHandle } from "../view/Composer";
import { useChatSetup } from "../view/Conversation";
import { NoProvider } from "../view/Empty";
import { LinksContext, linksFor } from "../view/links";
import { MessageList } from "../view/MessageList";
import { AdoptFailed } from "../view/AdoptFailed";
import { WaitingNotice } from "../view/WaitingNotice";
import { PartBoundary } from "../view/PartBoundary";
import { SessionBar } from "../view/SessionBar";
import { WriteMenu } from "../view/WriteMenu";
import { addBlockContext, freshThreadOfPage, newThreadOfPage, noteOfPanel, retryPageThread, threadOfPage, type Resolved } from "./page-thread";
import { closeAiPanel, usePanels, type PanelEntry } from "./state";

/** A link in a panel opens in a tab of its own, so it never takes the page beside it over. */
const LINKS = linksFor("dock", "tab");

const ASKS = ["Tighten the writing on this page", "Summarise this page in a few lines", "What is missing from this page?"];

function Welcome({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="kasten-chat-empty">
      <h2>Ask about this page</h2>
      <p>This panel sees the page and only what you add. What it changes waits above the message box for you to review and apply.</p>
      <div className="kasten-chat-suggestions" role="group" aria-label="Start with">
        {ASKS.map((text) => (
          <button key={text} type="button" onClick={() => onPick(text)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

const stemOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "") || path;

/** What a folded panel says in its header: what it is doing, or that something waits for the person. */
function wordOf(thread: Thread | undefined, folded: boolean): string {
  if (!thread) return "";
  const status = threadStatus(thread);
  const word = status === "done" ? "" : STATUS_WORDS[status];
  return word || (folded && thread.changes ? `${changesWords(thread.changes.count)} to review` : "");
}

function AiPanel({ entry }: { entry: PanelEntry }) {
  const note = useWorkspace((s) => noteOfPanel(entry, s.notes));
  const gone = useWorkspace((s) => s.notes.length > 0 && !noteOfPanel(entry, s.notes));
  const title = note ? titleOf(note) : stemOf(entry.path);
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const id = typeof resolved === "string" ? resolved : null;
  const thread = useChat((s) => (id ? s.threads[id] : undefined));
  const providers = useChat((s) => s.providers);
  const problem = useChat((s) => s.providersError);
  const composer = useRef<ComposerHandle>(null);
  const section = useRef<HTMLElement>(null);
  const asked = useRef(0);
  // Closed, it gives the keyboard back to where it was before the panel took it.
  useEffect(() => {
    const from = placeOf(document.activeElement);
    return () => void requestAnimationFrame(() => focusIsLost() && returnTo(from));
  }, []);
  // An answer that no longer fits can ask its question in a new chat of this page, shown here.
  const links = useMemo(
    () => ({
      ...LINKS,
      newChat: async (from: string) => {
        const next = await newThreadOfPage(entry, from);
        setResolved(next);
        return next;
      },
    }),
    // The page is all it reads of the panel.
    [entry.key, entry.path],
  );
  const folded = entry.collapsed;

  // The page's thread: the one this window has, or the chat kept for it from an earlier run.
  useEffect(() => {
    let live = true;
    void threadOfPage(entry).then((got) => live && setResolved(got));
    return () => {
      live = false;
    };
    // The page is named by the key; a rename changes the path, not the thread.
  }, [entry.key]);

  // The chat was discarded or archived elsewhere (the chat list, the dock): the panel would stay blank. It takes the page's chat
  // again: the one tied to it, else a new one. Asked once for each chat that went, so a thread that cannot be had cannot loop.
  const lost = useRef<string | null>(null);
  useEffect(() => {
    if (id === null || thread || lost.current === id) return;
    lost.current = id;
    let live = true;
    void threadOfPage(entry).then((got) => live && setResolved(got));
    return () => {
      live = false;
    };
  }, [id, Boolean(thread)]);

  // A block "Ask AI" was chosen on goes in as context, once for each ask.
  useEffect(() => {
    if (!id || !thread || !entry.block || asked.current === entry.ask) return;
    asked.current = entry.ask;
    if (!addBlockContext(id, entry, entry.block)) useWorkspace.getState().toast(`The chat holds ${MAX_KEPT} snippets already. Remove one first`);
  }, [id, Boolean(thread), entry.ask]);

  // A panel asked for again (the button, the command, "Ask AI" on a block) takes the focus: the message box, from the keyboard.
  useEffect(() => {
    if (entry.again === 0) return;
    const frame = requestAnimationFrame(() => section.current?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [entry.again]);

  // The panels under this one slide.
  useFoldGlide(section, !folded);
  // While the panel shows the thread, what it finished or stopped for is seen. Esc stops the answer that runs here.
  useViewing(folded ? null : id);
  useStopWithEscape(id ?? "", section);

  const header = (
    <header className="kasten-chat-head">
      <Icon name="sparkle" className="size-4 kasten-ai-mark" />
      <span className="kasten-chat-title" title={title}>
        {title}
      </span>
      {wordOf(thread, folded) && (
        <span className="kasten-chat-meta" data-status={thread ? threadStatus(thread) : undefined} role="status">
          {thread?.streaming && <span className="kasten-chat-live" aria-hidden="true" />} {wordOf(thread, folded)}
        </span>
      )}
      {folded && thread?.streaming && (
        <button type="button" className="kasten-chat-icon-button" aria-label={thread.stopping ? "Stopping…" : "Stop"} title={thread.stopping ? "Stopping…" : "Stop"} disabled={thread.stopping} onClick={() => void useChat.getState().stop(thread.id)}>
          <Icon name="stop" className="size-4" />
        </button>
      )}
      {thread && !folded && (
        <button
          type="button"
          className="kasten-chat-icon-button"
          aria-label="New chat"
          title="New chat for this page"
          disabled={thread.messages.length === 0 || thread.streaming}
          // The old chat stays in the list; the page's tie moves to the new one.
          onClick={() => void newThreadOfPage(entry, thread.id).then(setResolved)}
        >
          <Icon name="compose" className="size-4" />
        </button>
      )}
      {thread && !folded && <WriteMenu thread={thread} />}
      <button type="button" className="kasten-chat-icon-button" aria-label={folded ? "Unfold" : "Fold"} title={folded ? "Show this panel" : "Fold this panel to its header"} aria-expanded={!folded} onClick={() => usePanels.getState().toggle(entry.key)}>
        <Icon name={folded ? "chevron-down" : "chevron-up"} className="size-4" />
      </button>
      <button type="button" className="kasten-chat-icon-button" aria-label="Close the AI panel" title="Close the AI panel (the chat is kept)" onClick={() => closeAiPanel(entry.key)}>
        <Icon name="close" className="size-4" />
      </button>
    </header>
  );

  return (
    <section ref={section} className="kasten-chat kasten-ai-panel" data-variant="dock" data-folded={folded || undefined} aria-label={`AI panel for ${title}`}>
      {header}
      {!folded &&
        (gone ? (
          <p className="kasten-ai-note">This page is no longer here.</p>
        ) : resolved !== null && typeof resolved !== "string" ? (
          <AdoptFailed
            id={resolved.failed}
            onRetry={async () => setResolved(await retryPageThread(entry, resolved.failed))}
            onNew={() => setResolved(freshThreadOfPage(entry))}
          />
        ) : (
          thread && (
            <>
              <LinksContext.Provider value={links}>
                <MessageList thread={thread} empty={hasNoProvider(providers) ? <NoProvider problem={problem} thread={thread.id} /> : <Welcome onPick={(text) => composer.current?.fill(text)} />} />
              </LinksContext.Provider>
              <div className="kasten-chat-foot">
                <WaitingNotice thread={thread} />
                <PartBoundary of={thread} name="undo bar">
                  <SessionBar thread={thread} />
                </PartBoundary>
                <ChangeSetBar thread={thread} />
                <Composer key={thread.id} ref={composer} id={thread.id} page={note ?? null} autoFocus ask="Ask about this page…" showFollow={false} />
              </div>
            </>
          )
        ))}
    </section>
  );
}

/** The column of panels at the right of the pages; nothing is drawn while none is open. */
export default function AiPanels() {
  useChatSetup();
  const list = usePanels((s) => s.list);
  if (list.length === 0) return null;
  return (
    <LinksContext.Provider value={LINKS}>
      <Column list={list} />
    </LinksContext.Provider>
  );
}

function Column({ list }: { list: PanelEntry[] }) {
  const column = useRef<HTMLElement>(null);
  useTakesRoom(column);
  useLeaveGhost(column, 140, true);
  return (
    <aside ref={column} className="kasten-ai-panels" aria-label="AI panels">
      <div className="kasten-ai-panels-list">
        {list.map((entry) => (
          <AiPanel key={entry.key} entry={entry} />
        ))}
      </div>
      <SideEdge of="ai-panels" label="Resize the AI panels" edge="left" min={280} max={720} rest={360} />
    </aside>
  );
}
