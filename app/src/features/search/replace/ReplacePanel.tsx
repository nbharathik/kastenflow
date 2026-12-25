// Find and replace in a project, the pages a search found, or the whole
// vault. It shows every page with its matches, old words struck and new ones
// beside them, before anything is written; pages can be left out; then one
// button replaces in all of them as one change, which Undo takes back. If a
// page changed meanwhile nothing is written and the list is read again.
// Looking and replacing are the find bar's own (pages/editor/find).

import "./replace.css";

import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { REPLACE_LIMITS, type ReplaceScope } from "../../../lib/vault/replace-types";
import { Button } from "../../../ui/Button";
import { Segmented } from "../../../ui/Segmented";
import { useDelayed } from "../../../ui/useDelayed";
import type { FindOptions } from "../../pages/editor/find/find";
import { readFindOptions, writeFindOptions } from "../../pages/editor/find/options";
import { MAX_PAGES } from "../../pages/editor/find/sub-pages";
import { replaceable, summary, useSubPageReplace, useSubPageResults } from "../../pages/editor/find/use-sub-page-find";
import { currentProject } from "../../projects/overview/open";
import { useWorkspace } from "../../workspace/store";
import { choicesOf, placesFor, widePlace, type PlaceKind } from "./places";
import { ReplacePages } from "./ReplacePages";

export interface ReplacePanelProps {
  /** The text to look for at first. */
  query: string;
  /** Where to look at first. */
  scope: ReplaceScope;
  /** Called when it is closed, and once everything is replaced. */
  onClose(): void;
}

const NONE: ReadonlySet<string> = new Set();

export function ReplacePanel({ query: first, scope: asked, onClose }: ReplacePanelProps) {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const project = useWorkspace((s) => currentProject(s.place, s.notes)?.project);
  const [query, setQuery] = useState(first);
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState(readFindOptions);
  const [kind, setKind] = useState<PlaceKind>(asked.kind);
  const [left, setLeft] = useState(NONE);
  const withField = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const places = useMemo(() => placesFor(asked, project), [asked, project]);
  const choices = choicesOf(places, notes);
  const place = useMemo(() => (client ? widePlace(client, places[kind] ?? asked) : undefined), [client, places, kind, asked]);
  const results = useSubPageResults(place, true, query, options.matchCase, options.wholeWord);
  const { pages, more, searching, error } = results;
  const listed = useMemo(() => pages.filter((p) => p.count > 0), [pages]);
  const going = useMemo(() => replaceable(listed).filter((p) => !left.has(p.path)), [listed, left]);
  const total = going.reduce((sum, p) => sum + p.count, 0);
  const titles = pages.filter((p) => p.titleHit).length;
  const { replaceAll, busy, note, clearNote } = useSubPageReplace(place, query, options.matchCase, options.wholeWord, { ...results, pages: going });
  const slow = useDelayed(searching);

  const tooMany = total > REPLACE_LIMITS.replacements;
  const same = options.matchCase && query === replacement;
  const ready = total > 0 && !more && !tooMany && !same && !searching && !busy;

  // What was left out was left out of another list.
  const lookFor = (change: () => void) => {
    change();
    setLeft(NONE);
    clearNote();
  };
  const choose = (next: FindOptions) => {
    writeFindOptions(next);
    lookFor(() => setOptions(next));
  };
  const toggle = useCallback((path: string) => {
    setLeft((was) => {
      const next = new Set(was);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }, []);
  const run = async () => {
    if (ready && (await replaceAll(replacement))) onClose();
  };

  const keys = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const alone = event.altKey && !event.ctrlKey && !event.metaKey;
    if (event.key === "Escape") onClose();
    else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void run();
    else if (alone && event.code === "KeyC") choose({ ...options, matchCase: !options.matchCase });
    else if (alone && event.code === "KeyW") choose({ ...options, wholeWord: !options.wholeWord });
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  // Enter goes on to the next step, and only the button itself replaces.
  const enter = (next: () => HTMLElement | null) => (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    next()?.focus();
  };

  return (
    <section className="kasten-replace" aria-label="Find and replace in many pages" onKeyDown={keys}>
      <div className="kasten-replace-fields">
        <input
          autoFocus
          className="ui-field"
          aria-label="Find"
          placeholder="Find"
          maxLength={REPLACE_LIMITS.queryChars}
          spellCheck={false}
          value={query}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => lookFor(() => setQuery(event.target.value))}
          onKeyDown={enter(() => withField.current)}
        />
        <input
          ref={withField}
          className="ui-field"
          aria-label="Replace with"
          placeholder="Replace with"
          maxLength={REPLACE_LIMITS.withChars}
          spellCheck={false}
          value={replacement}
          onChange={(event) => {
            setReplacement(event.target.value);
            clearNote();
          }}
          onKeyDown={enter(() => button.current)}
        />
      </div>
      <div className="kasten-replace-options">
        {choices.length > 1 ? (
          <Segmented radio label="Look in" value={kind} choices={choices} onChange={(next) => lookFor(() => setKind(next))} />
        ) : (
          <span className="kasten-replace-fact">In the whole vault</span>
        )}
        <button type="button" className="ui-chip" aria-pressed={options.matchCase} title="Match case (Alt+C)" onClick={() => choose({ ...options, matchCase: !options.matchCase })}>
          Match case
        </button>
        <button type="button" className="ui-chip" aria-pressed={options.wholeWord} title="Whole word (Alt+W)" onClick={() => choose({ ...options, wholeWord: !options.wholeWord })}>
          Whole word
        </button>
      </div>
      <div className="kasten-replace-body">
        {error ? (
          <p className="kasten-replace-note" role="alert">
            {error}
          </p>
        ) : listed.length > 0 ? (
          <ReplacePages pages={listed} left={left} replacement={replacement} busy={searching} onToggle={toggle} />
        ) : (
          <p className="kasten-replace-note">{!query ? "Type the text to find. Nothing changes until you press Replace." : slow ? "Looking…" : searching ? "" : "No page here holds this. Text partly in bold or another format is not found."}</p>
        )}
      </div>
      <div className="kasten-replace-foot">
        <div className="kasten-replace-facts">
          <p role="status">{query && !error && listed.length > 0 ? (slow ? "Looking…" : summary(going)) : ""}</p>
          {note && <p role="alert">{note}</p>}
          {more && <p>{`More than ${MAX_PAGES} pages hold this, and ${MAX_PAGES} is the most for one replace. Look for a longer text or in a smaller place.`}</p>}
          {!more && tooMany && <p>{`One replace changes at most ${REPLACE_LIMITS.replacements.toLocaleString()} matches. Leave some pages out.`}</p>}
          {titles > 0 && !error && <p>{`Also in ${titles === 1 ? "the title of 1 page" : `the titles of ${titles} pages`}. Titles stay as they are; rename a page to change its title.`}</p>}
        </div>
        <Button onClick={onClose}>Cancel</Button>
        {/* Not `disabled`, so the focus Enter gives it is not lost while the pages are looked at. */}
        <Button ref={button} tone="primary" aria-disabled={!ready} onClick={() => void run()}>
          {busy ? "Replacing…" : total > 0 ? `Replace ${total.toLocaleString()}` : "Replace"}
        </Button>
      </div>
    </section>
  );
}
