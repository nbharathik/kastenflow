// A block in an answer, drawn as it would be in a page. It grows while the
// answer is written. What is changed in it is kept while the answer is shown
// and goes along with "Add to page"; nothing reaches the vault before that.

import "./ask.css";

import { useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { Button } from "../../../ui/Button";
import { Words } from "../../../ui/Words";
import { copyToClipboard } from "../../chat/copy";
import { useChat } from "../../chat/store";
import { viewingEarlier } from "../../chat/thread-versions";
import { NotePick } from "../../chat/view/AddContext";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { read } from "../model/read";
import { WidgetView } from "../view/WidgetView";
import { addToNewPage, addToPage } from "./add-to-page";
import { growing, outcomeOf } from "./answer";
import type { AnswerScope } from "./answer-scope";
import { fenceOf } from "./fence";
import { useLocalHost } from "./local-host";

interface Props {
  /** The text between the fences, so far. */
  text: string;
  /** The closing fence has come. */
  closed: boolean;
  scope: AnswerScope;
  /** The block as code, for one that cannot be read. */
  code: ReactNode;
}

export function ChatBlock({ text, closed, scope, code }: Props) {
  const streaming = useChat((s) => s.threads[scope.thread]?.messages.some((m) => m.id === scope.answer && m.role === "assistant" && m.status === "streaming") ?? false);
  // Only the newest answer can be asked for again.
  const newest = useChat((s) => {
    const thread = s.threads[scope.thread];
    return thread !== undefined && !viewingEarlier(thread) && thread.messages.at(-1)?.id === scope.answer;
  });
  const writing = streaming && !closed;
  const outcome = useMemo(() => {
    const fence = `\`\`\`widget\n${text}`;
    if (!writing) return outcomeOf(`${fence}\n\`\`\``);
    const source = growing(fence);
    return source === null ? null : { kind: "widget" as const, source, cut: false };
  }, [text, writing]);
  const [edited, setEdited] = useState<{ of: string; source: string } | null>(null);
  const given = outcome?.kind === "widget" ? outcome.source : "";
  const source = edited?.of === given ? edited.source : given;
  const host = useLocalHost(source, (next) => setEdited({ of: given, source: next }), { editable: !writing });

  if (outcome === null) return <Writing />;
  // Only a whole answer comes to one that cannot be read, or needs code.
  if (outcome.kind !== "widget")
    return (
      <div className="kasten-ask-chat">
        {code}
        {newest && !streaming && (
          <div className="kasten-ask-row">
            <span className="kasten-ask-quiet">This block could not be read.</span>
            <Button size="sm" tone="quiet" onClick={() => void useChat.getState().regenerate(scope.thread)}>
              Try again
            </Button>
          </div>
        )}
      </div>
    );
  return (
    <div className="kasten-ask-chat" aria-busy={writing}>
      <WidgetView source={source} host={host} />
      {writing ? <Writing /> : <Taking source={source} />}
    </div>
  );
}

const Writing = () => <p className="kasten-ask-quiet">Writing…</p>;

/** "Add to page" and "Copy". With no page in front it goes to one picked here, or to a new one. */
function Taking({ source }: { source: string }) {
  const front = useWorkspace((s) => (s.place.view === "page" && s.place.path ? noteAt(s.notes, s.place.path)?.path : undefined));
  const [copied, setCopied] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const within = useRef<HTMLSpanElement>(null);
  const adding = async (work: Promise<boolean>) => {
    setPicking(false);
    setBusy(true);
    await work;
    setBusy(false);
  };
  const copy = async () => {
    if (!(await copyToClipboard(fenceOf(source)))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="kasten-ask-row">
      {front ? (
        <Button size="sm" tone="quiet" icon="plus" disabled={busy} onClick={() => void adding(addToPage(front, source))}>
          Add to page
        </Button>
      ) : (
        <>
          <span ref={within} className="kasten-ask-add">
            <Button size="sm" tone="quiet" icon="plus" disabled={busy} aria-haspopup="dialog" aria-expanded={picking} onClick={() => setPicking(!picking)}>
              Add to a page…
            </Button>
            {picking && <PickPage within={within} onClose={() => setPicking(false)} onPick={(path) => void adding(addToPage(path, source))} />}
          </span>
          <Button size="sm" tone="quiet" disabled={busy} onClick={() => void adding(addToNewPage(source, read(source).part?.title))}>
            New page with it
          </Button>
        </>
      )}
      <Button size="sm" tone="quiet" icon={copied ? "check" : "copy"} onClick={() => void copy()}>
        <Words room="Copied">{copied ? "Copied" : "Copy"}</Words>
      </Button>
    </div>
  );
}

function PickPage({ within, onClose, onPick }: { within: RefObject<HTMLElement | null>; onClose(): void; onPick(path: string): void }) {
  const notes = useWorkspace((s) => s.notes);
  return <NotePick label="Add the block to a page" notes={notes} within={within} onClose={onClose} onPick={(note) => onPick(note.path)} />;
}
