// One thread, as the Chat view and the window's two chats show it: a
// header with its actions, the messages, and the message box.

import "../../pages/editor/styles/tokens.css";
import "../chat.css";
import "../threads.css";
import "../messages.css";
import "../flow.css";
import "../composer.css";
import "../chips.css";
import "../menus.css";

import { useEffect, useMemo, useRef } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { useBoards } from "../../boards/store";
import type { ChatFrameActions } from "../frame";
import { useStopWithEscape } from "../keys";
import { migrateDeckBindings } from "../binding/migrate";
import { hasNoProvider } from "../no-provider";
import { useChat } from "../store";
import { ChangeSetBar } from "../changes/ChangeSetBar";
import { useViewing } from "../unread";
import { Composer, type ComposerHandle } from "./Composer";
import { NoProvider, Welcome } from "./Empty";
import { LinksContext, linksFor, type Variant } from "./links";
import { MessageList } from "./MessageList";
import { AdoptFailed } from "./AdoptFailed";
import { ChatHead } from "./ChatHead";
import { NotKept } from "./NotKept";
import { PartBoundary } from "./PartBoundary";
import { SessionBar } from "./SessionBar";
import { WaitingNotice } from "./WaitingNotice";

/** Connects the chat, reads the providers, the saved chats and the boards (for names) once. */
export function useChatSetup(): void {
  useEffect(() => {
    const chat = useChat.getState();
    const client = chat.ensure();
    if (chat.providers === null) void chat.loadProviders();
    // The old deck-to-chat map becomes ties first, so the list already knows them.
    if (!chat.savedLoaded) void migrateDeckBindings(client).then(() => chat.loadSaved());
    if (!useBoards.getState().loaded) void useBoards.getState().load();
  }, []);
}

interface Props {
  id: string;
  variant: Variant;
  /** The page "This page" adds. */
  page: NoteMeta | null;
  autoFocus?: boolean;
  /** One of the window's two chats: its header also takes it elsewhere and folds it. */
  frame?: ChatFrameActions;
}

export function Conversation({ id, variant, page, autoFocus = false, frame }: Props) {
  const thread = useChat((s) => s.threads[id]);
  const providers = useChat((s) => s.providers);
  const problem = useChat((s) => s.providersError);
  // Said where it was asked for: in the chat in front.
  const failed = useChat((s) => (s.failedOpen && s.active === id && !s.threads[s.failedOpen] ? s.failedOpen : null));
  const links = useMemo(() => linksFor(variant), [variant]);
  const composer = useRef<ComposerHandle>(null);
  const section = useRef<HTMLElement>(null);
  // While this shows the thread, what it finished or stopped for is seen.
  useViewing(id);
  // Esc stops the answer that is running here.
  useStopWithEscape(id, section);
  if (!thread) return null;
  // No provider, and no coding agent installed either.
  const none = hasNoProvider(providers);
  return (
    <LinksContext.Provider value={links}>
      <section ref={section} className="kasten-chat" data-variant={variant} aria-label="Chat">
        <ChatHead key={thread.id} thread={thread} frame={frame} />
        {/* A chat that could not be read back is said so, never shown as an empty one. */}
        {failed ? (
          <AdoptFailed id={failed} />
        ) : (
          <>
            <MessageList thread={thread} empty={none ? <NoProvider problem={problem} thread={id} mini={frame?.form === "popup"} /> : <Welcome thread={thread} onPick={(text, send) => (send ? composer.current?.send(text) : composer.current?.fill(text))} />} />
            <div className="kasten-chat-foot">
              <WaitingNotice thread={thread} />
              <NotKept id={thread.id} />
              <PartBoundary of={thread} name="undo bar">
                <SessionBar thread={thread} />
              </PartBoundary>
              <ChangeSetBar thread={thread} />
              <Composer key={thread.id} ref={composer} id={thread.id} page={page} autoFocus={autoFocus} />
            </div>
          </>
        )}
      </section>
    </LinksContext.Provider>
  );
}
