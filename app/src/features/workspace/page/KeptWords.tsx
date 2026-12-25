// The list of words an earlier run could not save (kept-words.ts): what each is
// from, when it was typed and how it starts, with ways to open, copy and drop it.

import { useId, useLayoutEffect, useRef } from "react";

import { relativeTime } from "../../../lib/dates";
import { copyOrSay } from "../../../lib/said";
import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { focusIsLost, placeOf, returnTo, type Place } from "../../../ui/place";
import { isDraft } from "../drafts";
import { readable } from "../names";
import { openKind } from "../open-kind";
import { useWorkspace } from "../store";
import { fileOf, hideKeptWords, kindOf, nameOf, readKeptWords, useKeptWords } from "./kept-words";
import { openKept } from "./open-kept";
import { forgetLeft, putBackLeft, type Left } from "./unsaved";

/** Longer than the two lines that show. */
const START_CHARS = 240;

function startOf(left: Left): string {
  const kind = kindOf(left);
  if (kind === "drawing") return "Open it to get the last changes back.";
  const start = left.body.slice(0, START_CHARS * 4);
  const words = (kind === "page" ? readable(start) : start.replace(/\s+/g, " ").trim()).slice(0, START_CHARS);
  return words || (left.retitled === undefined ? "No words, only the page." : "Only its title was changed.");
}

/** A file whose editor is switched off (a LaTeX document without the LaTeX plugin) has nothing to open it. */
const opens = (left: Left): boolean => kindOf(left) !== "text" || fileOf(left).file !== undefined || openKind(left.path) !== "page";

async function copy(left: Left, name: string): Promise<void> {
  if (await copyOrSay(left.body, "the words")) useWorkspace.getState().toast(`Copied the words of “${name}”`);
}

function drop(left: Left, name: string): void {
  forgetLeft(left);
  readKeptWords();
  useWorkspace.getState().toast(`Dropped the words of “${name}”`, {
    label: "Undo",
    run: () => {
      putBackLeft(left);
      readKeptWords();
      return true;
    },
  });
}

function Entry({ left, onDrop }: { left: Left; onDrop: () => void }) {
  const name = nameOf(left);
  return (
    <li className="flex items-start gap-3 border-t border-line py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{name}</p>
        <p className="line-clamp-2">{startOf(left)}</p>
        <p className="mt-0.5 text-12">
          Typed {relativeTime(left.at)}
          {isDraft(left.path) && ", in a page that was not made yet"}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        {opens(left) && (
          <Button size="sm" aria-label={`Open “${name}”`} onClick={() => void openKept(left)}>
            Open
          </Button>
        )}
        {kindOf(left) !== "drawing" && (
          <Button size="sm" tone="quiet" aria-label={`Copy the words of “${name}”`} onClick={() => void copy(left, name)}>
            Copy
          </Button>
        )}
        <Button
          size="sm"
          tone="quiet"
          aria-label={`Drop the words of “${name}”`}
          onClick={() => {
            onDrop();
            drop(left, name);
          }}
        >
          Drop
        </Button>
      </div>
    </li>
  );
}

export function KeptWords() {
  const id = useId();
  const { open, list } = useKeptWords();
  /** Where the keyboard was as an entry was dropped: it goes on at the next one. */
  const place = useRef<Place>([]);
  useLayoutEffect(() => {
    if (focusIsLost()) returnTo(place.current);
  }, [list]);
  if (!open) return null;
  return (
    <Modal labelledBy={id} onClose={hideKeptWords} className="ui-dialog w-[min(100%,560px)]">
      <h2 id={id} className="ui-dialog-title">
        Words that were not saved
      </h2>
      <div className="ui-dialog-body min-h-0">
        <p>These could not be saved in the vault. They are only on this computer.</p>
        <ul className="min-h-0 overflow-y-auto">
          {list.map((left) => (
            <Entry key={left.key} left={left} onDrop={() => void (place.current = placeOf(document.activeElement))} />
          ))}
        </ul>
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={hideKeptWords}>Close</Button>
      </footer>
    </Modal>
  );
}
