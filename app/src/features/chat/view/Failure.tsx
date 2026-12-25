// A failed answer: what went wrong in plain words, what can be done about it,
// and the technical text folded away. The newest one can always be asked again,
// with the model the chat has by then: the key, the model or the connection may
// have been put right since.

import { useEffect, useState } from "react";

import { startInterval } from "../../../lib/use-interval";
import { openAgents, openProviders } from "../actions";
import { isAgentProvider } from "../agents/names";
import { localServerOf, type LocalServer } from "../local-server";
import { askInNewChat } from "../start-over";
import { useChat } from "../store";
import { chipKey, type Answer } from "../thread";
import type { FailKind } from "../types";
import { Details } from "./Details";
import { useChatLinks } from "./links";
import { chooseModel } from "./ModelPicker";
import { useNewest } from "./use-newest";
import { Words } from "../../../ui/Words";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function Failure({ answer, thread }: { answer: Answer; thread: string }) {
  return (
    <>
      <p className="kasten-chat-error" role="alert">
        {answer.error}
      </p>
      <FailureActions answer={answer} thread={thread} />
      {answer.errorDetail && <Details text={answer.errorDetail} />}
    </>
  );
}

/** How long a rate limit is waited out before the question is asked once more by itself. */
export const RATE_WAIT_SECONDS = 20;

/** The questions asked again by themselves after a rate limit: once each, so a limit that stays is not hammered. */
const askedAgain = new Set<string>();

/** Counts down from `seconds` and calls `done` once at zero. */
function useCountdown(seconds: number | null, done: () => void): number | null {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (seconds === null) return;
    setLeft(seconds);
    // The wait is counted while the window is shown; hidden, it holds.
    return startInterval(() => setLeft((was) => (was === null ? was : Math.max(0, was - 1))), 1000);
  }, [seconds]);
  useEffect(() => {
    if (left === 0) done();
    // `done` only asks the question again; the countdown reaching zero is the trigger.
  }, [left]);
  return left;
}

/** Where "Open Settings" helps: a key, an address, a plan or a model to change. */
const IN_SETTINGS: ReadonlySet<FailKind> = new Set<FailKind>(["permission", "credit", "modelUnavailable", "connection"]);
/** Where another model helps. */
const OTHER_MODEL: ReadonlySet<FailKind> = new Set<FailKind>(["modelUnavailable", "credit"]);
/** Where no setting helps, a coding agent's own included. */
const NO_SETTING: ReadonlySet<FailKind> = new Set<FailKind>(["offline", "tooLong"]);

/** What can be done, by what failed. After a rate limit it counts down and asks again by itself, once. */
function FailureActions({ answer, thread }: { answer: Answer; thread: string }) {
  const newest = useNewest(answer, thread);
  const asked = useChat((s) => {
    const messages = s.threads[thread]?.messages;
    const question = messages?.[messages.length - 2];
    return question?.role === "user" ? `${thread}:${question.text}` : null;
  });
  const server = useChat((s) => localServerOf(s.providers?.find((p) => p.name === answer.provider)));
  const kind = answer.errorKind ?? "other";
  const waiting = kind === "rateLimited" && newest && asked !== null && !askedAgain.has(asked);
  const left = useCountdown(waiting ? RATE_WAIT_SECONDS : null, () => {
    if (!asked || askedAgain.has(asked)) return;
    askedAgain.add(asked);
    void useChat.getState().retry(thread);
  });
  // A coding agent's failure is fixed in its own settings (install it, sign in), not in the providers.
  const agent = isAgentProvider(answer.provider);
  const start = kind === "notRunning" && newest ? server : null;
  const choose = OTHER_MODEL.has(kind);
  const settings = !NO_SETTING.has(kind) && (agent || IN_SETTINGS.has(kind) || (kind === "notRunning" && !server));
  if (!newest && !choose && !settings) return null;
  return (
    <div className="kasten-chat-failure">
      {waiting && left !== null && left > 0 && (
        <span className="kasten-chat-status" role="status">
          Rate limited. Trying again in {left}s
        </span>
      )}
      {start && <StartAgain server={start} answer={answer} thread={thread} />}
      {newest && (
        <button type="button" onClick={() => void useChat.getState().retry(thread)}>
          Retry
        </button>
      )}
      {newest && kind === "tooLong" && <MakeRoom thread={thread} />}
      {choose && (
        <button type="button" onClick={() => chooseModel(thread)}>
          Choose model
        </button>
      )}
      {settings && (
        <button type="button" onClick={() => (agent ? openAgents() : openProviders())}>
          {agent ? "Open Agents settings" : "Open Settings"}
        </button>
      )}
    </div>
  );
}

/** Starts the program on this computer that did not answer, then asks again. */
function StartAgain({ server, answer, thread }: { server: LocalServer; answer: Answer; thread: string }) {
  const [state, setState] = useState<"idle" | "starting" | { problem: string }>("idle");
  const start = async () => {
    setState("starting");
    try {
      await useChat.getState().ensure().startLocal(server);
    } catch (err) {
      return setState({ problem: message(err) });
    }
    // Starting takes a while: what the person asked meanwhile is not asked over.
    if (useChat.getState().threads[thread]?.messages.at(-1)?.id === answer.id) await useChat.getState().retry(thread);
    setState("idle");
  };
  return (
    <>
      <button type="button" disabled={state === "starting"} onClick={() => void start()}>
        <span aria-live="polite"><Words room="Start again">{state === "starting" ? "Starting…" : "Start again"}</Words></span>
      </button>
      {typeof state === "object" && (
        <span className="order-last basis-full text-12 text-danger" role="alert">
          {state.problem}
        </span>
      )}
    </>
  );
}

/** The ways on from a chat that no longer fits the model: less context, or a new chat. */
function MakeRoom({ thread }: { thread: string }) {
  const { newChat } = useChatLinks();
  const context = useChat((s) => (s.threads[thread]?.context.length ?? 0) > 0);
  const [busy, setBusy] = useState(false);
  const remove = () => {
    const chat = useChat.getState();
    for (const chip of chat.threads[thread]?.context ?? []) chat.removeChip(thread, chipKey(chip));
    void chat.retry(thread);
  };
  return (
    <>
      {context && (
        <button type="button" onClick={remove}>
          Remove context
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void askInNewChat(thread, newChat).finally(() => setBusy(false));
        }}
      >
        Start a new chat with this question
      </button>
    </>
  );
}
