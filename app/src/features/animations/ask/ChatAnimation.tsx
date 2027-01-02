// An animation in an answer of the chat. While it is written its room is there and the program is folded away; once it is whole it is
// tried, put right when it is new, and runs. It is in the vault only when the person puts it on a page or a slide.

import "./ask.css";

import { readAnimation } from "@kasten-slides/animation/file";
import { useEffect, useId, useState } from "react";

import { said } from "../../../lib/said";
import { Button } from "../../../ui/Button";
import type { AnswerPlace } from "../../chat/markdown/answer-place";
import { activePath } from "../../chat/open-pages";
import { useChat } from "../../chat/store";
import type { Thread, UserMessage } from "../../chat/thread";
import { pageFor, pageView } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { askForAnimation } from "../open";
import { keptAs, mendBlock, nameOf, openBlock, stopBlock, useBlocks } from "./blocks";
import { DeckMenu } from "./DeckMenu";
import { keepFile, keepOnPage, keepOnSlide } from "./keep";
import { DoingLine, Living, Remains } from "./parts";
import { goOnFrom } from "./session";

/** Answers seen while they were written: what is in them is new, also when their chat was closed and opened meanwhile. */
const seenLive = new Set<string>();

/** The question an answer is to. */
function questionOf(thread: Thread | undefined, answer: string): UserMessage | undefined {
  const at = thread?.messages.findIndex((m) => m.id === answer) ?? -1;
  return thread?.messages.slice(0, Math.max(0, at)).findLast((m): m is UserMessage => m.role === "user");
}

/** The page the chat is about: the one the question brought, the one the chat is tied to, or the one in front. */
export function pageOf(thread: Thread | undefined, question: UserMessage | undefined, front: string | null): string | null {
  const brought = question?.context.find((chip) => chip.kind === "note")?.ref[0];
  const tied = thread?.bound?.kind === "page" ? thread.bound.path : undefined;
  return [brought, tied, front].find((path) => path?.endsWith(".md")) ?? null;
}

/** The heading the person is at in `page`: that of the passage the question brought, else where the caret was left. */
function headingAt(page: string, question: UserMessage | undefined): string | null {
  const picked = question?.context.find((chip) => chip.selection?.source.kind === "page" && chip.selection.source.path === page)?.selection?.heading;
  const session = pageFor(page);
  return picked ?? (session ? (pageView(session)?.heading ?? null) : null);
}

export function ChatAnimation({ code, closed, place }: { code: string; closed: boolean; place: AnswerPlace }) {
  const { live, answer } = place;
  if (live) seenLive.add(answer);
  const run = useBlocks((s) => (closed ? s.runs[nameOf(code)] : undefined));
  const thread = useChat((s) => s.threads[place.thread]);
  const front = useWorkspace((s) => activePath(s));
  const question = questionOf(thread, answer);
  const page = pageOf(thread, question, front);
  const pageTitle = useWorkspace((s) => (page ? noteAt(s.notes, page)?.title : undefined));
  const [showCode, setShowCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const codeId = useId();
  const words = question?.text ?? "";
  const provider = thread?.provider ?? null;
  const model = thread?.model ?? null;

  useEffect(() => {
    if (closed) openBlock(code, { fresh: seenLive.has(answer), words, model: { provider, model } });
  }, [closed, code, answer, words, provider, model]);

  const made = run?.made ?? null;
  const text = made?.code ?? code;
  const keep = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      keptAs(code, await work());
    } catch (err) {
      said("Could not add the animation")(err);
    } finally {
      setBusy(false);
    }
  };
  const toPage = () => made && void keep(() => (page ? keepOnPage(made, page, words, headingAt(page, question), run?.path) : keepFile(made, run?.path)));
  const change = () => {
    if (!made) return;
    goOnFrom(made);
    // What the box makes is put on the page by the box; the insert reaches a page whether or not it is open.
    askForAnimation(page ? { insert: (path) => void addMade(path, page, words, headingAt(page, question)) } : {});
  };
  const codeButton = (
    <Button tone="quiet" size="sm" aria-expanded={showCode} aria-controls={codeId} onClick={() => setShowCode((on) => !on)}>
      {showCode ? "Hide code" : "Show code"}
    </Button>
  );
  const listing = showCode && (
    <pre id={codeId} tabIndex={0} aria-label="The program">
      <code>{text}</code>
    </pre>
  );

  // Something is being done, or the answer ended before the program did.
  if (!made || run?.doing) {
    const cut = !closed && !live;
    return (
      <div className="kasten-chat-animation">
        {cut || run?.error ? (
          <p role="status" className="text-13 text-muted">
            {cut ? "The answer ended before the animation was whole." : `This animation cannot be shown. ${run?.error}`}
          </p>
        ) : (
          <div className="kasten-animation-room">
            {run?.doing && run.doing.doing !== "writing" ? (
              <DoingLine now={run.doing} />
            ) : (
              <span role="status" className="kasten-animation-doing">
                <span className="ui-spinner" aria-hidden="true" />
                Making an animation
              </span>
            )}
          </div>
        )}
        <div className="kasten-animation-ask-row">
          {run?.doing?.doing === "mending" && (
            <Button size="sm" icon="stop" onClick={() => stopBlock(code)}>
              Stop
            </Button>
          )}
          {codeButton}
        </div>
        {listing}
      </div>
    );
  }
  const runs = !made.result.error;
  return (
    <div className="kasten-chat-animation">
      <Living program={made} />
      <Remains result={made.result} />
      <div className="kasten-animation-ask-row">
        {runs && (
          <>
            <Button size="sm" disabled={busy} title={page ? `Add it to “${pageTitle ?? page}”` : "Keep it in the vault"} onClick={toPage}>
              {page ? "Add to page" : "Save"}
            </Button>
            <DeckMenu small disabled={busy} onPick={(deck) => void keep(() => keepOnSlide(made, deck, run?.path))} />
          </>
        )}
        {!made.result.ok && (
          <Button size="sm" onClick={() => mendBlock(code, { fresh: true, words, model: { provider, model } })}>
            Put it right
          </Button>
        )}
        <Button size="sm" onClick={change}>
          Change it
        </Button>
        {codeButton}
      </div>
      {listing}
    </div>
  );
}

/** Puts a file the box has just made on the page. */
async function addMade(path: string, page: string, words: string, at: string | null): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  try {
    const file = readAnimation((await client.animation(path)).text);
    await keepOnPage(file, page, words, at, path);
  } catch (err) {
    said("Could not add the animation")(err);
  }
}
