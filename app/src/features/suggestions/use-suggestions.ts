// What the open page shows of what agents suggest: the changes that still fit
// the page as the person has it now, drawn in its editor, which of them is the
// current one, and the keys for it.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import { drawChanges, drawnChanges, markChange, showChange } from "../changes/draw";
import type { TextChange, TextChanges } from "../changes/text-changes";
import type { PageEditorHandle } from "../pages/editor/page-handle";
import { bindingOf, isMac } from "../shortcuts/keymap";
import { useKeys } from "../shortcuts/store";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { usePrefs } from "../workspace/prefs";
import { besideChange, markChosen, type Choice } from "./beside";
import { keep, leaveOut, type Picked } from "./decide";
import { fitted, sameChange, together, type Fitted, type Owned } from "./fit";
import { nameOf } from "./names";
import { useSuggestionStore, useSuggestionsFor, type Suggestion } from "./store";

/** How long after the last key the changes are worked out again. */
const SETTLE_MS = 150;

const sameList = (a: readonly Suggestion[], b: readonly Suggestion[]) => a.length === b.length && a.every((one, i) => one.id === b[i]!.id && one.before === b[i]!.before && one.after === b[i]!.after);

/** The suggestions, the same list as long as they say the same: the queue is read again now and then. */
function useSteady(list: readonly Suggestion[]): readonly Suggestion[] {
  const [steady, setSteady] = useState(list);
  if (steady === list || sameList(steady, list)) return steady;
  setSteady(list);
  return list;
}

/** The page's text a moment after the person last typed; at once when what is suggested changed. */
function useSettled(typed: BodyStore, list: readonly Suggestion[]): string {
  const now = useSyncExternalStore(typed.subscribe, typed.get);
  const [settled, setSettled] = useState({ body: now, list });
  useEffect(() => {
    const timer = setTimeout(() => setSettled((was) => (was.body === now ? was : { ...was, body: now })), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [now]);
  if (settled.list === list) return settled.body;
  setSettled({ body: now, list });
  return now;
}

interface One {
  one: Suggestion;
  fit: Fitted;
}

export interface Shown {
  /** What is drawn, and whose each change is. */
  all: TextChanges;
  owner: ReadonlyMap<TextChange, Owned>;
  from: readonly One[];
  /** In the order of the page. */
  order: readonly TextChange[];
  /** Changes that no longer fit. */
  apart: number;
}

const placeOf = ({ parts }: TextChange) => parts[0]!.beforeBlocks.from;

/** All suggestions together where they are to different blocks, else the one whose turn it is. */
function shownOf(fits: readonly One[], turn: number): { shown: Shown | null; turns: number } {
  if (fits.length === 0) return { shown: null, turns: 0 };
  const both = together(fits.map(({ fit }) => fit));
  const from = both ? fits : [fits[turn % fits.length]!];
  const drawn = both ?? together([from[0]!.fit]);
  if (!drawn) return { shown: null, turns: 0 };
  return {
    shown: { ...drawn, from, order: [...drawn.all.changes].sort((a, b) => placeOf(a) - placeOf(b)), apart: from.reduce((sum, { fit }) => sum + fit.apart, 0) },
    turns: both ? 1 : fits.length,
  };
}

export interface Wish {
  one: Suggestion;
  picked: Picked;
  anchor: HTMLElement;
}

/** A decision under way: a change drawn again meanwhile still shows it. */
interface UnderWay extends Picked {
  id: string;
  choice: Choice;
}

export function useSuggestions({ path, editor, ready, typed, bar }: { path: string; editor: RefObject<PageEditorHandle | null>; ready: number; typed: BodyStore; bar: RefObject<HTMLElement | null> }) {
  const list = useSteady(useSuggestionsFor(path));
  const body = useSettled(typed, list);
  const [turn, setTurn] = useState(0);
  const [at, setAt] = useState<Picked | null>(null);
  const [wish, setWish] = useState<Wish | null>(null);
  const fits = useMemo(() => list.map((one) => ({ one, fit: fitted(one, body) })).filter(({ fit }) => fit.all.changes.length > 0 || fit.apart > 0), [list, body]);
  const { shown, turns } = useMemo(() => shownOf(fits, turn), [fits, turn]);
  const now = useMemo(() => (shown && at ? sameChange(shown.all, at.change, at.was) : undefined), [shown, at]);
  const current = shown && now ? shown.order.indexOf(now) : -1;

  const drawn = useRef(new WeakMap<HTMLElement, TextChange>());
  const underWay = useRef(new Set<UnderWay>());

  /** Shows a change of the drawing there is, and makes it the current one. */
  const go = useCallback(
    (change: TextChange | undefined, focus = false) => {
      const inside = editor.current?.inside();
      if (!shown || !change || !inside || !showChange(inside.view, change.id, { focus })) return;
      setAt({ change, was: shown.all });
    },
    [editor, shown],
  );
  const step = useCallback(
    (by: number) => {
      const length = shown?.order.length ?? 0;
      if (length > 0) go(shown!.order[current < 0 && by < 0 ? length - 1 : (current + by + length) % length]);
    },
    [shown, current, go],
  );

  const choose = useCallback(
    (change: TextChange, choice: Choice) => {
      const mine = shown?.owner.get(change);
      if (!shown || !mine) return;
      const { one, fit } = shown.from[mine.index]!;
      const picked = { change: mine.change, was: fit.all };
      const isIt = (each: UnderWay) => each.id === one.id && sameChange(fit.all, each.change, each.was) === mine.change;
      if ([...underWay.current].some(isIt)) return;
      const box = [...document.querySelectorAll<HTMLElement>(".sg-beside")].find((el) => drawn.current.get(el) === change);
      const focused = Boolean(box?.contains(document.activeElement));
      const doing: UnderWay = { ...picked, id: one.id, choice };
      underWay.current.add(doing);
      if (box) markChosen(box, choice);
      if (shown.order.length > 1) go(shown.order[(shown.order.indexOf(change) + 1) % shown.order.length], focused);
      // With the last one decided the page is only the page again.
      else if (focused) editor.current?.inside().view.focus();
      void (choice === "keep" ? keep(one.id, picked) : leaveOut(one.id, picked, shown.all.before)).then((made) => {
        underWay.current.delete(doing);
        if (!made && box) markChosen(box, null);
      });
    },
    [shown, go, editor],
  );
  const everything = (choice: Choice) => {
    if (!shown) return;
    for (const { one, fit } of shown.from) {
      if (choice === "undo") void leaveOut(one.id, null, body);
      else if (fit.all.changes.length > 0) void keep(one.id, null);
    }
  };

  const latest = useRef({ choose, now });
  useEffect(() => {
    latest.current = { choose, now };
  }, [choose, now]);

  useEffect(() => {
    const inside = editor.current?.inside();
    // Typed on since: it is worked out again in a moment, and what is drawn goes along with the text until then.
    if (!inside || !shown || body !== typed.get()) return;
    const focused = Boolean((document.activeElement as HTMLElement | null)?.closest(".sg-beside")) && inside.view.dom.contains(document.activeElement);
    const beside = (change: TextChange) => {
      const { index, change: own } = shown.owner.get(change)!;
      const { one, fit } = shown.from[index]!;
      const picked = { change: own, was: fit.all };
      const name = nameOf(one.client);
      const box = besideChange({
        name: `Change by ${name}`,
        by: shown.from.length > 1 ? name : undefined,
        chosen: [...underWay.current].find((each) => each.id === one.id && sameChange(fit.all, each.change, each.was) === own)?.choice,
        choose: (choice) => latest.current.choose(change, choice),
        wish: one.client === "outside" ? undefined : (anchor) => setWish({ one, picked, anchor }),
      });
      drawn.current.set(box, change);
      return box;
    };
    drawChanges(inside.view, inside.ctx, { all: shown.all, shows: "before", beside });
    const { now: here } = latest.current;
    if (!here) return;
    if (focused) showChange(inside.view, here.id, { focus: true });
    else markChange(inside.view, here.id);
  }, [shown, body, typed, editor, ready]);
  useEffect(() => {
    const inside = editor.current?.inside();
    return () => {
      if (inside && !inside.view.isDestroyed) drawChanges(inside.view, inside.ctx, null);
    };
  }, [editor, ready]);

  // Asked for from Review or the chat: its first change, once it is drawn.
  const reveal = useSuggestionStore((s) => s.reveal);
  useEffect(() => {
    const index = reveal ? fits.findIndex(({ one }) => one.id === reveal) : -1;
    if (index < 0 || !shown || body !== typed.get()) return;
    const mine = shown.from.findIndex(({ one }) => one.id === reveal);
    const frame = requestAnimationFrame(() => {
      if (mine < 0) return setTurn(index);
      const inside = editor.current?.inside();
      if (!inside || (shown.order.length > 0 && drawnChanges(inside.view).length === 0)) return;
      useSuggestionStore.setState({ reveal: null });
      go(shown.order.find((change) => shown.owner.get(change)!.index === mine));
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal, fits, shown, body, typed, editor, go, ready]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || modalOpen() || !inFocusedPane(bar.current)) return;
      const choice = choiceOf(event);
      if (!choice) return;
      const box = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(".sg-beside");
      const { now: here, choose: decide } = latest.current;
      const change = (box && drawn.current.get(box)) ?? here;
      // With none in view yet, a chord goes to the first; a letter is left alone.
      if (!change && !event.altKey && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (change) decide(change, choice);
      else step(1);
    };
    // Heard on the way in: the text would begin a new line first.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [bar, step]);

  return { shown, turns, turn: turns > 0 ? turn % turns : 0, nextTurn: () => (setAt(null), setTurn(turn + 1)), current, step, everything, wish, closeWish: () => setWish(null) };
}

/** What a key decides: the person's chords anywhere in the page, K and U where nothing is being typed. */
function choiceOf(event: KeyboardEvent): Choice | null {
  const binding = bindingOf(event, isMac());
  const id = binding ? useKeys.getState().lookup.get(binding) : undefined;
  if (id === "suggestion-keep") return "keep";
  if (id === "suggestion-undo") return "undo";
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !freeKey(event) || !usePrefs.getState().singleKeys) return null;
  const key = event.key.toLowerCase();
  return key === "k" ? "keep" : key === "u" ? "undo" : null;
}
