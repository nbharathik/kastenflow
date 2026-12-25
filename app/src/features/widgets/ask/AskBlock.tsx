// "Ask for a block" in a page: a wish in plain words, the block as it is
// being written, and then the person's choice. The page stays as it is until
// "Add to page" (or "Use this", for a block that stands in it already); an
// answer that cannot be read as a block is shown and goes no further.
// Escape goes back one step at a time.

import "./ask.css";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { say } from "../../../lib/say";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { openProviders } from "../../chat/actions";
import { modelFor } from "../../chat/prefs";
import { useChat } from "../../chat/store";
import { useAnswer } from "../../pages/editor/ai/useAnswer";
import type { WidgetHost } from "../view/host";
import { WidgetView } from "../view/WidgetView";
import { askAgain, growing, outcomeOf, refusals, sentBack, type Outcome } from "./answer";
import { useLocalHost } from "./local-host";
import { NeedsCode } from "./NeedsCode";

interface Props {
  /** The page the block goes to. */
  host: WidgetHost;
  /** The text of the block to change; left out for a new one. */
  current?: string;
  /** The page's title, and some of its text round the block. */
  page: { title: string; before: string; after: string };
  /** The block's text, whole and strict, without its fence. */
  onTake(source: string): void;
  onClose(): void;
}

const WISHES = ["A loan calculator", "A packing list to tick off", "A chart of my tasks by project", "Days until a date"];

/** What is sent: the wish, and the block it is about. */
interface Request {
  wish: string;
  selection: string;
}

export function AskBlock({ host, current, page, onTake, onClose }: Props) {
  const providers = useChat((s) => s.providers);
  const choice = modelFor({ provider: null, model: null }, providers);
  const answer = useAnswer("asking");
  const { phase, text, note, error } = answer;
  const [wish, setWish] = useState("");
  /** The block shown: the one in the page until an answer has a better one. */
  const [block, setBlock] = useState<{ source: string; made: boolean } | null>(current === undefined ? null : { source: current, made: false });
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** The latest request, for "Try again". */
  const last = useRef<Request | null>(null);
  const asks = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const writing = phase === "writing";
  const asking = phase === "asking";
  const setup = providers !== null && !choice;
  const inPage = useLocalHost(block?.source ?? "", (source) => setBlock((was) => ({ source, made: was?.made ?? false })), {
    // The block in the page is changed in the page, not in this look at it.
    editable: !writing && block?.made === true,
    pagePath: host.pagePath,
    pageBody: host.pageBody,
  });
  const half = useMemo(() => (writing && !block ? growing(text) : null), [writing, block, text]);

  useEffect(() => {
    if (useChat.getState().providers === null) void useChat.getState().loadProviders();
    return () => {
      asks.current++;
      answer.abandon();
      // A page in a hidden tab keeps its panel: it is ready to be asked again when it is shown.
      answer.setPhase((was) => (was === "writing" ? "asking" : was));
    };
    // Once per opening.
  }, []);
  useEffect(() => {
    if (asking && !setup) input.current?.focus();
  }, [asking, setup]);

  const send = async (request: Request) => {
    const pick = modelFor({ provider: null, model: null }, useChat.getState().providers);
    if (!pick) return;
    const mine = ++asks.current;
    last.current = request;
    setOutcome(null);
    // The keyboard stays in the panel when the field goes: Escape and Ctrl+Enter are heard there.
    panel.current?.focus();
    await answer.start(async (id, onText) => {
      const written = await useChat
        .getState()
        .ensure()
        .write({ id, provider: pick.provider, model: pick.model, action: "block", instruction: request.wish, title: page.title, from: [host.pagePath ?? ""], selection: request.selection, before: page.before, after: page.after }, onText);
      if (mine === asks.current && written.text.trim()) {
        const got = outcomeOf(written.text, written.stopped);
        setOutcome(got);
        if (got.kind === "widget") {
          setBlock({ source: got.source, made: true });
          say("The block is ready");
        }
      }
      return written;
    });
  };
  const ask = (what: string) => {
    const wanted = what.trim();
    if (wanted) void send({ wish: wanted, selection: block?.source ?? "" });
  };
  const again = () => {
    const was = last.current;
    if (!was) return;
    // After an answer nobody can read, the model is shown it, and told what was wrong.
    if (outcome?.kind === "unread") void send({ wish: askAgain(wish.trim() || was.wish, outcome.problems), selection: sentBack(outcome.text) }).then(() => (last.current = was));
    else void send(was);
  };
  const change = () => {
    setWish("");
    answer.setPhase("asking");
  };
  const discard = () => {
    asks.current++;
    answer.abandon();
    onClose();
  };
  const canTake = block?.made === true && !writing;
  const take = () => {
    if (!block || !canTake) return;
    const problems = refusals(block.source);
    if (problems.length > 0) return setOutcome({ kind: "unread", text: block.source, problems });
    onTake(block.source);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    // A menu or a field in the block has used the key already.
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (writing) answer.stop();
      else if (asking && block?.made) {
        // The field goes, and the keyboard would go with it.
        panel.current?.focus();
        answer.setPhase("done");
      }
      else discard();
    } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (asking && wish.trim()) ask(wish);
      else take();
    }
  };

  const remark =
    outcome?.kind === "nothing" ? "Stopped before there was a block to show." : outcome?.kind !== "widget" ? null : (note ?? (outcome.cut ? "The answer broke off, so something may be missing at the end." : null));
  const changing = asking && block !== null;
  const title = current === undefined ? "Ask for a block" : "Change this block";
  const shown = block?.source ?? half;
  return (
    <div ref={panel} className="kasten-ask" role="dialog" aria-label={title} tabIndex={-1} onKeyDown={onKey}>
      {shown !== null && (
        <div className="kasten-ask-block" aria-label={block && !block.made ? "The block now" : "The new block"} role="group" aria-busy={writing}>
          <WidgetView source={shown} host={inPage} />
        </div>
      )}
      {asking && !setup && (
        <form
          className="kasten-ask-form"
          onSubmit={(event) => {
            event.preventDefault();
            ask(wish);
          }}
        >
          <Icon name="sparkle" className="kasten-ask-mark" />
          <input
            ref={input}
            autoFocus
            className="kasten-ask-input"
            value={wish}
            aria-label={changing ? "What should change?" : "What should it do?"}
            placeholder={changing ? "What should change?" : "What should it do?"}
            onChange={(event) => setWish(event.target.value)}
          />
          {wish.trim() && (
            <Button size="sm" type="submit" tone="primary">
              {changing ? "Change" : "Make it"}
            </Button>
          )}
        </form>
      )}
      {asking && !setup && !changing && !wish && (
        <div className="kasten-ask-wishes" role="group" aria-label="Examples">
          {WISHES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setWish(example);
                ask(example);
              }}
            >
              {example}
            </button>
          ))}
        </div>
      )}
      {setup && (
        <div className="kasten-ask-row">
          <span className="kasten-ask-quiet">Add an AI provider in Settings to ask for a block.</span>
          <Button size="sm" onClick={() => openProviders()}>
            Set up AI
          </Button>
        </div>
      )}
      {writing && (
        <div className="kasten-ask-row">
          <span className="kasten-ask-quiet is-wide" role="status">
            Writing…
          </span>
          <Button
            size="sm"
            icon="stop"
            onClick={() => {
              panel.current?.focus();
              answer.stop();
            }}
          >
            Stop
          </Button>
        </div>
      )}
      {!writing && !asking && outcome?.kind === "code" && <NeedsCode why={outcome.why} wish={last.current?.wish ?? wish} page={{ path: host.pagePath, title: page.title }} onDone={onClose} />}
      {!writing && !asking && outcome?.kind === "unread" && (
        <div className="kasten-ask-unread">
          <p className="kasten-ask-quiet" role="alert">
            This answer could not be read as a block. {outcome.problems[0]}
          </p>
          <pre tabIndex={0} aria-label="The answer as text">
            {outcome.text}
          </pre>
        </div>
      )}
      {!writing && !asking && remark && <p className="kasten-ask-quiet">{remark}</p>}
      {!writing && !asking && error && (
        <p role="alert" className="kasten-ask-error">
          {error}
        </p>
      )}
      {!writing && (
        <div className="kasten-ask-foot">
          <span className="kasten-ask-via">{choice && `${choice.provider} · ${choice.model}`}</span>
          {canTake && (
            <Button size="sm" tone="primary" title="Ctrl+Enter" onClick={take}>
              {current === undefined ? "Add to page" : "Use this"}
            </Button>
          )}
          {canTake && !asking && (
            <Button size="sm" onClick={change}>
              Change it…
            </Button>
          )}
          {!asking && (
            <Button size="sm" onClick={again}>
              Try again
            </Button>
          )}
          <Button size="sm" tone="quiet" onClick={discard}>
            Discard
          </Button>
        </div>
      )}
    </div>
  );
}
