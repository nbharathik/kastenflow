// Where a message is written: the thread's context chips (and the files,
// pictures and long pastes waiting to go with it), a box that grows with what
// is typed up to eight rows (in the style sheet: nothing is measured, so typing
// stays quick), "+" for more context, what happens to the changes it makes, the
// model, and Send, with Stop beside it while an answer streams. Send while it works queues the message for the
// model's next step. Enter sends and Shift+Enter starts a new line. A "/" at
// the start of a line lists what can be done; @ or [[ adds a page, a
// whiteboard, a presentation or a day. Files dropped or pasted on the box are
// attached. Without a provider the box says why it is off.

import { memo, useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { useShallow } from "zustand/react/shallow";

import type { NoteMeta } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { sentOf, useAttachments } from "../attach-store";
import { requestEdit } from "../edit-request";
import { takeWantedBox } from "../focus";
import { DRAFT_CHANGED, drafts, giveBack } from "../message-drafts";
import { chatModelFor } from "../prefs";
import { ADD_WORDS, dropReady, makeReady, useReadyActions, withAction, type ReadyAction } from "../ready-action";
import { fieldsFor } from "../saved-actions/dialogs";
import { useChat } from "../store";
import { chipKey, composerOf, lastQuestion, type ComposerThread } from "../thread";
import { usePasteDrop } from "../usePasteDrop";
import { AddContext } from "./AddContext";
import { INSERT_TEXT } from "./AttachmentChips";
import type { Choice, Trigger } from "./box-menu";
import { BoxMenu, rowId } from "./BoxMenu";
import { ChangesPicker } from "./ChangesPicker";
import { ContextChips } from "./ContextChips";
import { ModelPicker } from "./ModelPicker";
import { newChat } from "./new-chat";
import { ReadyChip } from "./ReadyChip";
import { useBoxMenu } from "./useBoxMenu";

/** The box is eight rows at most, so no more than this decides its height. */
const SIZED_BY = 1500;

export interface ComposerHandle {
  /** Puts `text` in the box, ready to send or change. */
  fill(text: string): void;
  /** Sends `text` at once, and leaves what is in the box alone; without an AI to send to, it goes in the box. */
  send(text: string): void;
}

interface Props {
  /** The thread it writes to; it reads the fields it needs from the store, so a streamed answer does not redraw it. */
  id: string;
  /** The page "This page" adds. */
  page: NoteMeta | null;
  autoFocus?: boolean;
  /** What the empty box of a new chat says. */
  ask?: string;
  /** Whether "+" has "Follow the page in front": not where the chat follows something else (a slide). */
  showFollow?: boolean;
  ref?: Ref<ComposerHandle>;
}

export const Composer = memo(function Composer({ id, ...rest }: Props) {
  const thread = useChat(useShallow((s) => composerOf(s.threads[id])));
  const started = useChat((s) => (s.threads[id]?.messages.length ?? 0) > 0);
  return thread ? <Box thread={thread} started={started} {...rest} /> : null;
});

function Box({ thread, started, page, autoFocus = false, ask = "Ask, search or change your notes…", showFollow = true, ref }: Omit<Props, "id"> & { thread: ComposerThread; started: boolean }) {
  const providers = useChat((s) => s.providers);
  const [text, setText] = useState(() => drafts.get(thread.id) ?? "");
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const choice = chatModelFor(thread, providers);
  // While the providers are still being read the box takes words; only Send waits.
  const off = choice ? null : providers === null ? null : "Set up an AI to chat";
  // Files still being read are waited for; while the model works a message is queued, not refused.
  const reading = useAttachments((s) => s.byThread[thread.id]?.some((a) => a.state === "busy") ?? false);
  /** An AI action that waits to go with the message. */
  const action = useReadyActions((s) => s[thread.id]);
  const ready = Boolean(text.trim() || action) && !thread.stopping && choice !== null && !reading;
  const paste = usePasteDrop(thread.id, !off);

  const change = (next: string) => {
    setText(next);
    if (next) drafts.set(thread.id, next);
    else drafts.delete(thread.id);
  };

  // A long paste given back as text goes in at the caret.
  const latest = useRef(text);
  latest.current = text;
  // The box was asked for while the chat's code was loading: it gets the cursor and what was typed meanwhile.
  useEffect(() => {
    if (box.current) takeWantedBox(box.current, (words) => change(latest.current + words));
  }, [thread.id, Boolean(off)]);
  const insert = (given: string, at = box.current?.selectionStart ?? latest.current.length) => {
    change(latest.current.slice(0, at) + given + latest.current.slice(at));
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(at + given.length, at + given.length);
    });
  };
  useEffect(() => {
    const on = (event: Event) => {
      const { thread: id, text: given } = (event as CustomEvent<{ thread: string; text: string }>).detail;
      if (id === thread.id) insert(given);
    };
    window.addEventListener(INSERT_TEXT, on);
    return () => window.removeEventListener(INSERT_TEXT, on);
    // `insert` only keeps this thread's draft, which `thread.id` names.
  }, [thread.id]);

  // Words that did not go after all come back while the box is on screen.
  useEffect(() => {
    const on = (event: Event) => {
      if ((event as CustomEvent<string>).detail === thread.id) setText(drafts.get(thread.id) ?? "");
    };
    window.addEventListener(DRAFT_CHANGED, on);
    return () => window.removeEventListener(DRAFT_CHANGED, on);
  }, [thread.id]);

  useImperativeHandle(ref, () => ({
    fill(next) {
      change(next);
      requestAnimationFrame(() => {
        box.current?.focus();
        box.current?.setSelectionRange(next.length, next.length);
      });
    },
    send(words) {
      if (choice && !thread.stopping && !reading) void post(words);
      else change(words);
    },
  }));

  /** A row of the list was chosen: its words take the place of what was typed, its chip goes on the thread. */
  const chosen = (choice: Choice, { at, query }: Trigger) => {
    const chat = useChat.getState();
    const start = text.slice(0, at);
    const end = text.slice(at).replace(/^(\[\[|.)/, "").slice(query.length);
    if (choice.action) {
      const { title } = choice.action;
      change((start + end).trimEnd());
      void fieldsFor(choice.action).then((words) => {
        if (words !== null) makeReady(thread.id, { title, words, ask: ADD_WORDS, from: [] });
        box.current?.focus();
      });
      return;
    }
    const words = choice.text ?? "";
    change(start + words + end);
    if (choice.chip) chat.addChip(thread.id, choice.chip);
    if (choice.run === "clear") for (const chip of thread.context) chat.removeChip(thread.id, chipKey(chip));
    if (choice.run === "new") return newChat();
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(at + words.length, at + words.length);
    });
  };
  const menu = useBoxMenu({ page, canClear: thread.context.length > 0, onPick: chosen });

  /** Sends `words` with what waits to go with them; if they do not go, it all comes back. */
  const post = async (words: string, action?: ReadyAction) => {
    const taken = useAttachments.getState().take(thread.id);
    if (!(await useChat.getState().send(thread.id, withAction(action, words), taken.map(sentOf), action?.from ?? []))) {
      if (action) makeReady(thread.id, action);
      // Before what was typed since, which stays.
      if (words) giveBack(thread.id, words);
      useAttachments.getState().restore(thread.id, taken);
    }
  };
  const send = () => {
    if (!ready) return;
    menu.close();
    change("");
    if (action) dropReady(thread.id);
    void post(text, action);
  };

  return (
    <form
      className="kasten-chat-composer"
      aria-label="Write a message"
      data-dragging={paste.dragging || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      {...paste.drop}
    >
      <ContextChips thread={thread}>{action && <ReadyChip thread={thread.id} action={action} onWords={(words) => insert(words + "\n\n", 0)} />}</ContextChips>
      {/* The words again for the style sheet, which gives the box its height from them where the browser cannot by itself. */}
      <div className="kasten-chat-input" data-text={`${text.slice(0, SIZED_BY)} `}>
        <textarea
          ref={box}
          rows={1}
          value={text}
          autoFocus={autoFocus}
          disabled={Boolean(off)}
          aria-label="Message"
          aria-autocomplete="list"
          aria-controls={menu.open ? listId : undefined}
          aria-activedescendant={menu.open && menu.active ? rowId(listId, menu.active.key) : undefined}
          placeholder={off ?? action?.ask ?? (thread.streaming ? "Add to it: it is read at the next step…" : started ? "Reply…" : ask)}
          onPaste={paste.onPaste}
          onChange={(event) => {
            menu.look(event.target.value, event.target.selectionStart ?? event.target.value.length, true);
            change(event.target.value);
          }}
          onSelect={(event) => menu.look(event.currentTarget.value, event.currentTarget.selectionStart, false)}
          onBlur={menu.close}
          onKeyDown={(event) => {
            if (menu.key(event)) return;
            // The up arrow in an empty box opens the newest question to be changed.
            if (event.key === "ArrowUp" && text === "" && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !event.nativeEvent.isComposing) {
              const asked = lastQuestion(useChat.getState().threads[thread.id]);
              if (asked) {
                event.preventDefault();
                requestEdit(thread.id, asked.id);
              }
              return;
            }
            if (event.key !== "Enter" || event.shiftKey || event.altKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            send();
          }}
        />
      </div>
      {menu.open && <BoxMenu id={listId} menu={menu} />}
      <div className="kasten-chat-composer-bar">
        <AddContext thread={thread} page={page} showFollow={showFollow} />
        <ChangesPicker thread={thread} />
        <span className="kasten-chat-grow" />
        <ModelPicker thread={thread} />
        {thread.streaming && (
          <IconButton
            icon="stop"
            iconClass="size-3"
            round
            primary
            className="kasten-chat-stop"
            disabled={thread.stopping}
            label={thread.stopping ? "Stopping…" : "Stop"}
            onClick={() => {
              // This button goes with the answer; the next question is written in the box.
              box.current?.focus();
              void useChat.getState().stop(thread.id);
            }}
          />
        )}
        <IconButton
          type="submit"
          icon="send"
          round
          primary
          className="kasten-chat-send"
          disabled={!ready}
          label="Send"
          title={thread.streaming ? "Send: it is read at the next step (Enter)" : "Send (Enter)"}
        />
      </div>
    </form>
  );
}
