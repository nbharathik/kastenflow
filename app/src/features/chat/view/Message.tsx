// A message in a thread: the question as you typed it, or an answer with its
// text as Markdown and its tool calls as rows, in the order they streamed.
// Rows are memoised on the message, which the store replaces only while it
// streams, so a long thread does not redraw per token.

import "../message-edit.css";
import "../harness.css";

import { memo, useEffect, useMemo, useState } from "react";

import { Working } from "../../../ui/BrandMark";
import { Icon } from "../../../ui/Icon";

import { AnswerScopeContext } from "../../widgets/ask/answer-scope";
import { ApprovalCard } from "../agents/ApprovalCard";
import { copyToClipboard } from "../copy";
import { EDIT_QUESTION, type EditRequest } from "../edit-request";
import { AnswerPlaceContext } from "../markdown/answer-place";
import { wholeText } from "../markdown/half-written";
import { Markdown } from "../markdown/Markdown";
import { askToSaveAction } from "../saved-actions/dialogs";
import { useChat } from "../store";
import { isEmptyAnswer, type Answer, type Message, type Part, type UserMessage } from "../thread";
import { viewingEarlier } from "../thread-versions";
import { AnswerActions } from "./AnswerActions";
import { EmptyLine, PausedLine } from "./AnswerLines";
import { AttachmentStrip } from "./AttachmentStrip";
import { Failure } from "./Failure";
import { useChatLinks } from "./links";
import { PartBoundary, plainWords } from "./PartBoundary";
import { SourceCheck } from "./SourceCheck";
import type { ToolPart } from "./step-words";
import { stepNow, ToolRun } from "./ToolRun";
import { clock, useElapsed } from "./use-elapsed";

export const MessageRow = memo(function MessageRow({ message, thread, contextShown, enters = false }: { message: Message; thread: string; contextShown: boolean; enters?: boolean }) {
  // One message that cannot be drawn shows its words; the others stay as they are.
  return (
    <PartBoundary of={message} name="message" words={() => plainWords(message)}>
      {message.role === "user" ? <Question message={message} thread={thread} contextShown={contextShown} enters={enters} /> : <AnswerView answer={message} thread={thread} enters={enters} />}
    </PartBoundary>
  );
});

/** Whether the question with `id` can be asked another way: nothing is answering, the thread shows the
 * conversation the assistant remembers, and what follows it (if anything) is a finished answer. */
const editable = (thread: string, id: string) => (s: ReturnType<typeof useChat.getState>) => {
  const t = s.threads[thread];
  // While it streams this is answered without looking through the messages: every row asks, every frame.
  if (!t || t.streaming || t.stopping || viewingEarlier(t)) return false;
  const at = t.messages.findIndex((m) => m.id === id);
  const next = t.messages[at + 1];
  return at >= 0 && (!next || (next.role === "assistant" && next.status !== "streaming"));
};

/** Whether a finished answer follows the question: it worked, so it may be worth keeping. */
const answered = (thread: string, id: string) => (s: ReturnType<typeof useChat.getState>) => {
  const messages = s.threads[thread]?.messages ?? [];
  const next = messages[messages.findIndex((m) => m.id === id) + 1];
  return next?.role === "assistant" && next.status === "done";
};

function Question({ message, thread, contextShown, enters }: { message: UserMessage; thread: string; contextShown: boolean; enters: boolean }) {
  const can = useChat(editable(thread, message.id));
  const worked = useChat(answered(thread, message.id));
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  // The up arrow in an empty message box asks for the newest question to open.
  useEffect(() => {
    const on = (event: Event) => {
      const wanted = (event as CustomEvent<EditRequest>).detail;
      if (wanted.thread === thread && wanted.message === message.id && editable(thread, message.id)(useChat.getState())) setEditing(true);
    };
    window.addEventListener(EDIT_QUESTION, on);
    return () => window.removeEventListener(EDIT_QUESTION, on);
  }, [thread, message.id]);
  if (editing && can) return <EditQuestion message={message.id} text={message.text} thread={thread} onDone={() => setEditing(false)} />;
  return (
    <div className={enters ? "kasten-chat-question is-entering" : "kasten-chat-question"}>
      {message.attachments && message.attachments.length > 0 && <AttachmentStrip items={message.attachments} />}
      <p className="kasten-chat-bubble">{message.text}</p>
      <div className="kasten-chat-question-tools">
        <button
          type="button"
          className="kasten-chat-edit"
          aria-label="Copy question"
          title="Copy this question"
          onClick={() => {
            void copyToClipboard(message.text).then((went) => {
              if (!went) return;
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          <Icon name={copied ? "check" : "copy"} className="size-3.5" />
        </button>
        {can && (
          <button type="button" className="kasten-chat-edit" aria-label="Edit and resend" title="Edit this question and ask it again" onClick={() => setEditing(true)}>
            <Icon name="edit" className="size-3.5" />
          </button>
        )}
        {worked && message.text.trim() && (
          <button type="button" className="kasten-chat-edit" aria-label="Save as action" title="Keep this question as an AI action" onClick={() => askToSaveAction(message.text)}>
            <Icon name="bookmark" className="size-3.5" />
          </button>
        )}
      </div>
      {contextShown && message.context.length > 0 && (
        <p className="kasten-chat-question-context" title="What this message was grounded in">
          {message.context.map((chip) => chip.label).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** A question as a field: Enter asks it again (in place of the old question and what followed it, which
 * stays as an earlier version), Escape leaves it as it was. */
function EditQuestion({ message, text, thread, onDone }: { message: string; text: string; thread: string; onDone: () => void }) {
  const [words, setWords] = useState(text);
  const send = async () => {
    if (!words.trim()) return;
    if (await useChat.getState().resendAt(thread, message, words)) onDone();
  };
  return (
    <form
      className="kasten-chat-question kasten-chat-editing"
      aria-label="Edit question"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        autoFocus
        rows={Math.min(8, Math.max(2, words.split("\n").length))}
        value={words}
        aria-label="Question"
        onChange={(event) => setWords(event.target.value)}
        onFocus={(event) => event.currentTarget.setSelectionRange(words.length, words.length)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onDone();
          } else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <span className="kasten-chat-editing-actions">
        <button type="button" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" disabled={!words.trim()}>
          Send
        </button>
      </span>
    </form>
  );
}

/** The answer's parts with each unbroken run of tool calls gathered, so a long run can fold. */
function grouped(parts: Part[]): ({ part: Exclude<Part, { kind: "tool" }>; at: number } | { run: ToolPart[]; at: number })[] {
  const out: ReturnType<typeof grouped> = [];
  parts.forEach((part, at) => {
    const last = out[out.length - 1];
    if (part.kind !== "tool") out.push({ part, at });
    else if (last && "run" in last) last.run.push(part);
    else out.push({ run: [part], at });
  });
  return out;
}

/** The line under a working answer: how long it has worked, and how many steps in it is. What the step does is said by its own line. */
function WorkingLine({ since, step }: { since: number | undefined; step: number | undefined }) {
  const seconds = useElapsed(since, true);
  return (
    <p className="kasten-chat-step">
      <span className="kasten-chat-caret" aria-hidden="true" />
      <span>Working · {clock(seconds)}</span>
      {step !== undefined && (
        <>
          {" · "}
          <span>Step {step}</span>
        </>
      )}
    </p>
  );
}

function AnswerView({ answer, thread, enters }: { answer: Answer; thread: string; enters: boolean }) {
  const links = useChatLinks();
  const streaming = answer.status === "streaming";
  const scope = useMemo(() => ({ thread, answer: answer.id }), [thread, answer.id]);
  // The step the model is on, said quietly while it works.
  const step = useChat((s) => (streaming ? s.threads[thread]?.round : undefined));
  const place = useMemo(() => ({ thread, answer: answer.id, live: streaming }), [thread, answer.id, streaming]);
  const items = grouped(answer.parts);
  const last = items.at(-1);
  // While a step is under way its own line says it, and the time.
  const onStep = last !== undefined && "run" in last && stepNow(last.run, streaming) !== undefined;
  return (
    <article className={enters ? "kasten-chat-answer is-entering" : "kasten-chat-answer"} aria-label="Answer" aria-busy={streaming}>
      {items.map((item) =>
        "run" in item ? (
          <ToolRun key={`run-${item.at}`} parts={item.run} live={streaming} since={answer.startedAt} />
        ) : item.part.kind === "text" ? (
          <AnswerPlaceContext key={item.at} value={place}>
            <AnswerScopeContext value={scope}>
              <Markdown text={streaming && item.at === answer.parts.length - 1 ? wholeText(item.part.text) : item.part.text} onOpenTitle={links.openTitle} />
            </AnswerScopeContext>
          </AnswerPlaceContext>
        ) : item.part.kind === "approval" ? (
          // A coding agent's question, with Allow and Deny.
          <ApprovalCard key={item.part.ask.id} thread={thread} ask={item.part.ask} />
        ) : (
          // Something the person sent while it worked, where it took it up.
          <p key={item.at} className="kasten-chat-steer">
            <span>You</span> {item.part.text}
          </p>
        ),
      )}
      {streaming && answer.parts.length === 0 && (
        <p className="kasten-chat-thinking">
          <Working>Thinking</Working>
        </p>
      )}
      {streaming && !onStep && <WorkingLine since={answer.startedAt} step={step} />}
      {answer.retry && (
        <p className="kasten-chat-retry" role="status">
          {answer.retry}
        </p>
      )}
      {answer.notice && (
        <p className="kasten-chat-notice" role="status">
          {answer.notice}
        </p>
      )}
      {answer.status === "stopped" && <p className="kasten-chat-status">Stopped</p>}
      {answer.status === "paused" && <PausedLine answer={answer} thread={thread} />}
      {isEmptyAnswer(answer) && <EmptyLine answer={answer} thread={thread} />}
      {answer.status === "error" && <Failure answer={answer} thread={thread} />}
      <SourceCheck answer={answer} thread={thread} />
      {!streaming && <AnswerActions answer={answer} thread={thread} />}
    </article>
  );
}
