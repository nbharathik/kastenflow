// Under a finished answer, only when something does not match: a quiet line
// that says how many pages it names are not in the notes, or were not opened
// for it, and unfolds to name them (sources.ts).

import "./found.css";

import { useId, useMemo, useState, type MouseEvent } from "react";

import { Icon } from "../../../ui/Icon";
import { useBoards } from "../../boards/store";
import { howFrom, useWorkspace } from "../../workspace/store";
import { checkSources, linksIn, sourcesLine, type Source } from "../sources";
import { useChat } from "../store";
import { answerText, type Answer } from "../thread";
import { useChatLinks } from "./links";

export function SourceCheck({ answer, thread }: { answer: Answer; thread: string }) {
  // Most answers name no page: those listen to nothing.
  const names = useMemo(() => answer.status === "done" && linksIn(answerText(answer)).length > 0, [answer]);
  return names ? <Checked answer={answer} thread={thread} /> : null;
}

function Checked({ answer, thread }: { answer: Answer; thread: string }) {
  const id = useId();
  const links = useChatLinks();
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const [open, setOpen] = useState(false);
  // The messages up to a finished answer stay as they are, so they are read once and not on every word of a later one.
  const sources = useMemo(() => checkSources(answer, { messages: useChat.getState().threads[thread]?.messages ?? [], notes, boards }), [answer, thread, notes, boards]);
  const line = sourcesLine(sources);
  if (!line) return null;
  const show = (source: Source) => (event: MouseEvent) => (source.path ? links.openPath(source.path, howFrom(event)) : links.openTitle(source.target, howFrom(event)));
  return (
    <div className="kasten-chat-sources">
      <button type="button" className="kasten-chat-sources-line" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        <Icon name={open ? "chevron-down" : "chevron"} className="size-3.5" />
        {line}
      </button>
      {open && (
        <ul id={id}>
          {sources
            .filter((source) => source.state !== "ok")
            .map((source) => (
              <li key={source.target}>
                {source.state === "missing" ? (
                  <span>{source.target}</span>
                ) : (
                  <button type="button" onClick={show(source)} title={`Open “${source.label}”`}>
                    {source.label}
                  </button>
                )}
                <small>{source.state === "missing" ? "not in your notes" : "not opened"}</small>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
