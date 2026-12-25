// Typing new pages into a list or a gallery, one after another: Enter makes
// the page and the field stays, empty, for the next one. What was typed shows
// at once, and the pages are made one by one in the order typed. The new ones
// stand where they were typed, beside the field, until it is closed; then they
// go to their places. A refusal gives the words back.

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { say } from "../../../../lib/say";
import type { NoteMeta } from "../../../../lib/vault/types";
import { titleOf } from "../../../workspace/names";
import { useWorkspace } from "../../../workspace/store";
import { useUnsent, useUnsentAt } from "../../../workspace/unsent";
import { applyView } from "../../model";
import { MadeContext, NOT_KEPT } from "../../use-membership";
import { useNewPage } from "../new-page";
import type { ViewProps } from "../types";

/** A page typed and not there yet. */
export interface Waiting {
  key: number;
  title: string;
  /** The group it was typed in. */
  head: string;
  /** The vault said no, and other words were in the field already. */
  refused?: boolean;
}

export interface Typing {
  /** The group whose field is open (`ALL` in a list without groups), or null. */
  at: string | null;
  /** It is open because a title in it was half written when the view was left. */
  back?: boolean;
  text: string;
  waiting: readonly Waiting[];
  /** The paths made while the field was open, in order. */
  fresh: readonly string[];
  open(head: string): void;
  /** Closes the field; `soon` leaves the pages where they are for a moment, for a click that is on its way to one. */
  close(soon?: boolean): void;
  write(text: string): void;
  send(titles: readonly string[], head: string): void;
  /** Tries a refused one again, or lets go of it. */
  again(line: Waiting): void;
  forget(line: Waiting): void;
}

/** Pages stay put this long after a click left the field. */
const SETTLE_MS = 600;
const NONE: readonly string[] = [];
let next = 1;

/** The titles in pasted text: its lines, without the marks of a list. */
export const titlesIn = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*+•]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "").trim())
    .filter(Boolean);

/** Tells of a page the view does not show: it was made, and would seem lost. */
function tellHidden(made: NoteMeta[], { view, schema }: ViewProps): string {
  const hidden = made.length - applyView(made, view, schema).length;
  if (hidden === 0) return "";
  return made.length === 1 ? "The view’s filters hide it" : `The view’s filters hide ${hidden === made.length ? "them" : hidden}`;
}

export function useTyping(props: ViewProps, valuesOf: (head: string) => Record<string, unknown>): Typing {
  const make = useNewPage(props);
  // A database keeps such a page in sight and says why; elsewhere it is told here.
  const kept = useContext(MadeContext) !== NOT_KEPT;
  const name = `page ${props.tag.toLowerCase()} ${props.view.name}`;
  const [text, setText] = useUnsent(name);
  const [at, setAt, back] = useUnsentAt<string>(`${name} ${props.view.type}`, text);
  const [waiting, setWaiting] = useState<readonly Waiting[]>([]);
  const [fresh, setFresh] = useState<readonly string[]>(NONE);
  const latest = useRef({ make, valuesOf, props, text, at, kept });
  useLayoutEffect(() => {
    latest.current = { make, valuesOf, props, text, at, kept };
  });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);

  const write = useCallback((words: string) => {
    latest.current.text = words;
    setText(words);
  }, [setText]);

  const send = useCallback(
    (titles: readonly string[], head: string) => {
      const lines = titles.map((title): Waiting => ({ key: next++, title, head }));
      const made: NoteMeta[] = [];
      // As the view is now: it may be grouped otherwise by the time they are made.
      const { make, valuesOf } = latest.current;
      const values = valuesOf(head);
      setWaiting((was) => [...was, ...lines]);
      for (const line of lines) {
        queue.current = queue.current.then(async () => {
          // `make` tells why it was refused.
          const note = await make(line.title, values, true);
          if (note) {
            made.push(note);
            setFresh((was) => [...was, note.path]);
          }
          const back = !note && latest.current.at === head && latest.current.text.trim() === "";
          if (back) write(line.title);
          setWaiting((was) => (note || back ? was.filter((w) => w.key !== line.key) : was.map((w) => (w.key === line.key ? { ...w, refused: true } : w))));
        });
      }
      queue.current = queue.current.then(() => {
        if (made.length === 0) return;
        const { toast, openPath } = useWorkspace.getState();
        const hidden = latest.current.kept ? "" : tellHidden(made, latest.current.props);
        const said = made.length === 1 ? `Added “${titleOf(made[0]!)}”` : `Added ${made.length.toLocaleString()} pages`;
        if (hidden && made.length === 1) toast(`${said}. ${hidden}`, { label: "Open", run: () => openPath(made[0]!.path) });
        else if (hidden || made.length > 1) toast(hidden ? `${said}. ${hidden}` : said);
        // It can be seen in the list; only heard, then.
        else say(said);
      });
    },
    [write],
  );

  const forget = useCallback((line: Waiting) => setWaiting((was) => was.filter((w) => w.key !== line.key)), []);
  const api = useMemo(
    () => ({
      write,
      send,
      forget,
      again(line: Waiting) {
        forget(line);
        send([line.title], line.head);
      },
      open(head: string) {
        clearTimeout(settle.current);
        setFresh(NONE);
        setAt(head);
      },
      close(soon = false) {
        clearTimeout(settle.current);
        setAt(null);
        if (soon) settle.current = setTimeout(() => setFresh(NONE), SETTLE_MS);
        else setFresh(NONE);
      },
    }),
    [write, send, forget, setAt],
  );
  return useMemo(() => ({ at, back, text, waiting, fresh, ...api }), [at, back, text, waiting, fresh, api]);
}

/** The notes with the ones just typed at the end, in the order typed. The same list when there are none. */
export function withFreshLast(notes: NoteMeta[], fresh: readonly string[]): NoteMeta[] {
  if (fresh.length === 0) return notes;
  const typed = new Set(fresh);
  const found = new Map(notes.filter((n) => typed.has(n.path)).map((n) => [n.path, n]));
  return found.size === 0 ? notes : [...notes.filter((n) => !typed.has(n.path)), ...fresh.flatMap((path) => found.get(path) ?? [])];
}
