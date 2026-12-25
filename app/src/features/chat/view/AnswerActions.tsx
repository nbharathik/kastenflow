// What can be done with a finished answer. One about a passage of a page goes
// back there first ("Replace", "Insert below"); then copy, try again and the
// rest behind "More"; then its versions ("‹ 2 / 3 ›"), the model and the steps.

import "../asked/asked.css";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { say } from "../../../lib/say";
import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { editorsOf, liveVersion, onLiveEditors } from "../../pages/editor/ai/live";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { pinAnswer } from "../actions";
import { askedOf } from "../asked/asked";
import { copyToClipboard, plainAnswer } from "../copy";
import { activePath } from "../open-pages";
import { useChat } from "../store";
import { answerText, type Answer } from "../thread";
import { versionsOf, viewingEarlier } from "../thread-versions";
import { useChatLinks } from "./links";

/** Which version button the person pressed: the switcher of the answer now shown is a new one, and takes the focus. */
let refocus: "previous" | "next" | null = null;

function Versions({ answer, thread }: { answer: Answer; thread: string }) {
  const key = useChat((s) => {
    const t = s.threads[thread];
    const found = t && versionsOf(t, answer.id);
    return found ? `${found.at}:${found.shown}:${found.total}` : "";
  });
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!refocus) return;
    const order = refocus === "previous" ? [previous.current, next.current] : [next.current, previous.current];
    refocus = null;
    // The button pressed, or the other when the end was reached.
    order.find((button) => button && !button.disabled)?.focus();
  }, []);
  if (!key) return null;
  const [at, shown, total] = key.split(":").map(Number) as [number, number, number];
  const go = (to: number, which: "previous" | "next") => {
    refocus = which;
    useChat.getState().showVersion(thread, at, to);
  };
  return (
    <span className="kasten-chat-versions" role="group" aria-label="Versions of this answer">
      <button ref={previous} type="button" aria-label="Previous version" disabled={shown === 0} onClick={() => go(shown - 1, "previous")}>
        ‹
      </button>
      <span aria-live="polite">
        {shown + 1} / {total}
      </span>
      <button ref={next} type="button" aria-label="Next version" disabled={shown === total - 1} onClick={() => go(shown + 1, "next")}>
        ›
      </button>
    </span>
  );
}

/** Whether the page in front can take an answer: it is open, shown as text, and can be written in. */
function usePageInFront(): string | null {
  useSyncExternalStore(onLiveEditors, liveVersion);
  return useWorkspace((s) => {
    const path = activePath(s);
    const note = path ? noteAt(s.notes, path) : undefined;
    return note && editorsOf(note.id ?? note.path).some(({ view }) => view.editable) ? note.path : null;
  });
}

export function AnswerActions({ answer, thread }: { answer: Answer; thread: string }) {
  const links = useChatLinks();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const pinned = useWorkspace((s) => (answer.pinned ? noteAt(s.notes, answer.pinned) : undefined));
  // Only the newest answer can be asked again: that asks the newest question.
  const newest = useChat((s) => {
    const messages = s.threads[thread]?.messages;
    return messages?.[messages.length - 1]?.id === answer.id;
  });
  const earlier = useChat((s) => Boolean(s.threads[thread] && viewingEarlier(s.threads[thread])));
  const about = useChat((s) => askedOf(s.threads[thread], answer.id)?.id ?? null);
  const atCaret = useChat((s) => Boolean(askedOf(s.threads[thread], answer.id)?.caret));
  const front = usePageInFront();
  const text = answerText(answer);
  // An answer that failed or was cut short is not something to put in a page's place.
  const whole = Boolean(text) && answer.status === "done";
  const steps = answer.parts.filter((p) => p.kind === "tool").length;

  /** Runs one thing at a time: a page may have to open first. */
  const once = async (run: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await run();
    } finally {
      setBusy(false);
    }
  };
  const place = (how: "replace" | "below") =>
    void once(async () => {
      const asked = askedOf(useChat.getState().threads[thread], answer.id);
      if (asked) await (await import("../asked/place")).placeAsked(asked, text, how);
    });
  const insert = (path: string) => void once(async () => (await import("../asked/place")).insertInPage(path, text));
  const copy = async () => {
    if (!(await copyToClipboard(plainAnswer(answer)))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const copyMarkdown = async () => {
    if (await copyToClipboard(text)) say("Copied");
  };
  const more: MenuEntry[] = text
    ? [
        ...(front ? [{ label: "Insert in page", icon: <Icon name="page-plus" />, onSelect: () => insert(front) }] : []),
        { label: "Copy as Markdown", icon: <Icon name="copy" />, onSelect: () => void copyMarkdown() },
        pinned
          ? { label: "Pinned · Open card", icon: <Icon name="pin" />, title: `Open “${pinned.title}”`, onSelect: () => links.openPath(pinned.path, "here") }
          : { label: "Pin as card", icon: <Icon name="pin" />, disabled: busy, onSelect: () => void once(() => pinAnswer(thread, answer, "here")) },
      ]
    : [];
  return (
    <div className="kasten-chat-actions">
      {whole && about && atCaret && (
        <button type="button" className="kasten-chat-place" disabled={busy} title="Put this in the page, where the cursor was when you asked" onClick={() => place("below")}>
          Insert
        </button>
      )}
      {whole && about && !atCaret && (
        <>
          <button type="button" className="kasten-chat-place" disabled={busy} title="Put this in place of the text you asked about" onClick={() => place("replace")}>
            Replace
          </button>
          <button type="button" className="kasten-chat-place" disabled={busy} title="Put this below the text you asked about" onClick={() => place("below")}>
            Insert below
          </button>
        </>
      )}
      {text && (
        <button type="button" className="kasten-chat-act" aria-label={copied ? "Copied" : "Copy"} title={copied ? "Copied" : "Copy"} onClick={() => void copy()}>
          <Icon name={copied ? "check" : "copy"} />
        </button>
      )}
      {newest && !earlier && answer.status !== "error" && (
        <button type="button" className="kasten-chat-act" aria-label="Try again" title="Try again" onClick={() => void useChat.getState().regenerate(thread)}>
          <Icon name="refresh" />
        </button>
      )}
      {more.length > 0 && (
        <Menu label="More" items={more} align="left" buttonClass="kasten-chat-act">
          <Icon name="more" />
        </Menu>
      )}
      <Versions answer={answer} thread={thread} />
      <span className="kasten-chat-model-used" title={`${answer.provider} · ${answer.model}`}>
        {answer.model}
        {steps > 0 && ` · ${steps} ${steps === 1 ? "step" : "steps"}`}
      </span>
    </div>
  );
}
