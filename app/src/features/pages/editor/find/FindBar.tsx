// The find bar over a page: Mod+F finds, Mod+Alt+F also replaces. Enter
// goes to the next match and Shift+Enter back; Escape closes it and puts
// the caret on the match. "Aa" (Alt+C) matches case and "ab" (Alt+W) whole
// words, kept between pages. The page's own text stays as it is until a
// replace, which Mod+Z takes back. With "+ sub-pages" the bar looks through
// the page and its sub-pages, lists them (FindResults.tsx) and replaces in
// all of them at once, as one change the workspace's Undo takes back.

import "./find.css";

import { redo, undo } from "@milkdown/kit/prose/history";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { IconButton } from "../../../../ui/Button";
import { Segmented } from "../../../../ui/Segmented";
import { clearFind, findState, onFindChange, replaceAll, replaceCurrent, setFindBar, setOptions, setQuery, showMatch, step, type FindOptions } from "./find";
import { FindResults } from "./FindResults";
import type { FindOpen } from "./find-keys";
import { readFindOptions, writeFindOptions } from "./options";
import type { SubPageFind } from "./sub-pages";
import { replaceable, summary, useSubPageReplace, useSubPageResults } from "./use-sub-page-find";
import { Said } from "../../../../ui/Said";

type Scope = "page" | "sub";

export function FindBar({ view, find, onClose, subPages }: { view: EditorView; find: FindOpen; onClose(): void; subPages?: SubPageFind }) {
  const [query, setText] = useState(find.seed);
  const [replacement, setReplacement] = useState("");
  const [replacing, setReplacing] = useState(find.replace);
  const [options, setOptionsState] = useState(readFindOptions);
  const [scope, setScope] = useState<Scope>("page");
  const [, changed] = useReducer((n: number) => n + 1, 0);
  const bar = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Where a replace was the last thing done here, with nothing typed since. */
  const replaced = useRef<Scope | null>(null);
  const under = scope === "sub" && subPages !== undefined;
  const results = useSubPageResults(subPages, under, query, options.matchCase, options.wholeWord);
  const sub = useSubPageReplace(subPages, query, options.matchCase, options.wholeWord, results);

  // A match is kept out from under the bar, also as the bar grows. Before the first search below.
  useLayoutEffect(() => {
    setFindBar(view, bar.current);
    return () => setFindBar(view, null);
  }, [view]);
  useLayoutEffect(() => {
    showMatch(view);
  }, [view, replacing, under]);
  // The count follows typing in the page.
  useEffect(() => {
    const stop = onFindChange(view, changed);
    return stop;
  }, [view]);
  // What was chosen last time applies to this page too, before anything is
  // looked for; once per page, as later changes go through `choose`.
  useEffect(() => {
    setOptions(view, readFindOptions());
  }, [view]);
  // Each Mod+F: the selected text, if any, and the field ready to type in.
  useEffect(() => {
    if (find.seed) {
      setText(find.seed);
      setQuery(view, find.seed, find.left);
    }
    if (find.replace) setReplacing(true);
    if (find.left) return;
    input.current?.focus({ preventScroll: true });
    if (find.typed) input.current?.setSelectionRange(find.seed.length, find.seed.length);
    else input.current?.select();
  }, [view, find]);

  const { matches, index } = findState(view.state);
  const here = !query ? "" : matches.length === 0 ? "No results" : `${index + 1} of ${matches.length}`;
  const overall = !under || !query ? "" : results.searching ? "Searching…" : results.error ? "" : summary(results.pages);
  // The marks go with the bar. (A page closing takes its editor, marks and
  // all, so nothing is dispatched to it then.)
  const close = () => {
    clearFind(view);
    onClose();
    view.focus();
  };
  const choose = (next: FindOptions) => {
    setOptionsState(next);
    writeFindOptions(next);
    setOptions(view, next);
  };
  // A button that has nothing left to replace is switched off, and the focus would go with it.
  const replace = (all: boolean, stay: boolean) => {
    if (all) replaceAll(view, replacement);
    else replaceCurrent(view, replacement);
    replaced.current = "page";
    if (!stay) input.current?.focus({ preventScroll: true });
  };
  const replaceUnder = () => {
    replaced.current = "sub";
    void sub.replaceAll(replacement);
  };
  /** Undo and redo in the bar, right after a replace. False when there was none to take back. */
  const back = (again: boolean): boolean => {
    if (replaced.current === "sub") return !again && (subPages?.undo?.() ?? false);
    return (again ? redo : undo)(view.state, view.dispatch);
  };
  const keys = (event: ReactKeyboardEvent, enter: () => void) => {
    // Right after a replace, undo is for the page and not for the words in the field.
    if (replaced.current && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (!back(event.shiftKey) && !event.shiftKey) replaced.current = null;
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      enter();
    } else if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyC") {
      event.preventDefault();
      choose({ ...options, matchCase: !options.matchCase });
    } else if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyW") {
      event.preventDefault();
      choose({ ...options, wholeWord: !options.wholeWord });
    }
  };
  const going = replaceable(results.pages);

  return (
    <div ref={bar} className="kasten-find-bar" role="search" aria-label="Find in page">
      <div className="kasten-find-row">
        <IconButton icon={replacing ? "chevron-down" : "chevron"} size="sm" label={replacing ? "Hide replace" : "Replace"} onClick={() => setReplacing(!replacing)} />
        <input
          ref={input}
          className="kasten-find-input"
          aria-label="Find in page"
          placeholder="Find in page"
          value={query}
          onChange={(e) => {
            replaced.current = null;
            setText(e.target.value);
            setQuery(view, e.target.value);
          }}
          onKeyDown={(e) => keys(e, () => step(view, e.shiftKey ? -1 : 1))}
        />
        <Said about="find" className="kasten-find-count">
          {here}
        </Said>
        <button type="button" className="ui-icon-btn is-sm kasten-find-option" aria-pressed={options.matchCase} aria-label="Match case" title="Match case (Alt+C)" onClick={() => choose({ ...options, matchCase: !options.matchCase })}>
          <span aria-hidden="true">Aa</span>
        </button>
        <button type="button" className="ui-icon-btn is-sm kasten-find-option" aria-pressed={options.wholeWord} aria-label="Whole word" title="Whole word (Alt+W)" onClick={() => choose({ ...options, wholeWord: !options.wholeWord })}>
          <span aria-hidden="true" className="kasten-find-word">
            ab
          </span>
        </button>
        <IconButton icon="chevron-up" size="sm" label="Previous match" disabled={matches.length === 0} onClick={() => step(view, -1)} />
        <IconButton icon="chevron-down" size="sm" label="Next match" disabled={matches.length === 0} onClick={() => step(view, 1)} />
        <IconButton icon="close" size="sm" label="Close find" onClick={close} />
      </div>
      {subPages && (
        <div className="kasten-find-row is-scope">
          <Segmented
            label="Look in"
            value={scope}
            choices={[
              { value: "page", label: "This page" },
              { value: "sub", label: "+ sub-pages" },
            ]}
            onChange={setScope}
          />
          <Said about="find-more" className="kasten-find-overall">
            {overall}
          </Said>
        </div>
      )}
      {replacing && (
        <div className="kasten-find-row is-replace">
          <input
            className="kasten-find-input"
            aria-label="Replace with"
            placeholder="Replace with"
            value={replacement}
            onChange={(e) => {
              replaced.current = null;
              setReplacement(e.target.value);
              sub.clearNote();
            }}
            onKeyDown={(e) => keys(e, () => (under ? replaceUnder() : replace(false, true)))}
          />
          {under ? (
            <button
              type="button"
              className="ui-btn is-sm"
              disabled={going.length === 0 || results.more || results.searching || sub.busy}
              title="Replaces in every page listed with a count; titles are left alone"
              onClick={replaceUnder}
            >
              {sub.busy ? "Replacing…" : going.length > 0 ? `Replace all in ${going.length} ${going.length === 1 ? "page" : "pages"}` : "Replace all"}
            </button>
          ) : (
            <>
              <button type="button" className="ui-btn is-sm" disabled={matches.length === 0} onClick={() => replace(false, matches.length > 1)}>
                Replace
              </button>
              <button type="button" className="ui-btn is-sm" disabled={matches.length === 0} onClick={() => replace(true, false)}>
                Replace all
              </button>
            </>
          )}
        </div>
      )}
      {under && sub.note && (
        <p className="kasten-find-note" role="status">
          {sub.note}
        </p>
      )}
      {under && subPages && <FindResults results={results} query={query} scope={subPages} />}
    </div>
  );
}
