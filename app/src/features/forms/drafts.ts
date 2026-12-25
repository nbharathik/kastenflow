// What is typed in each form and not added yet. It is kept as it is typed, in
// this window and in its storage, so that a tab that is hidden, closed by
// mistake or lost with the window gives it back. An entry on its way into the
// vault is kept here too until the vault has it.

import { useSyncExternalStore } from "react";

import { EMPTY, isBlank, type Entry } from "./entry";

/** An entry that was handed to the vault: on its way, or not taken, and then why. */
export interface Sent {
  id: string;
  entry: Entry;
  why: string | null;
}

export interface FormState {
  entry: Entry;
  sent: readonly Sent[];
  /** Counts up when the fields are to be drawn afresh: something else is in them now. */
  round: number;
  /** Why the entry in the fields, which was tried already, was not added. */
  why: string | null;
}

const BLANK: FormState = { entry: EMPTY, sent: [], round: 0, why: null };
const PREFIX = "kasten.form:";
const CLOSED = "It is not certain that this was added before the window closed. Look before you add it again";

const ASIDE = "Set aside, not added yet";

const states = new Map<string, FormState>();
const listeners = new Set<() => void>();

/** One form's name: its page, which a rename or a move leaves alone, and its tag. */
export const formKey = (page: string, tag: string): string => `${page}#${tag.toLowerCase()}`;

const isEntry = (value: unknown): value is Entry => {
  const entry = value as Entry | null;
  return typeof entry === "object" && entry !== null && typeof entry.title === "string" && typeof entry.body === "string" && typeof entry.answers === "object" && entry.answers !== null;
};

function load(key: string): FormState {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as { entry?: unknown; sent?: unknown } | null;
    if (!saved) return BLANK;
    const sent = Array.isArray(saved.sent) ? (saved.sent as Sent[]).filter((one) => one && isEntry(one.entry)) : [];
    return { ...BLANK, entry: isEntry(saved.entry) ? saved.entry : EMPTY, sent: sent.map((one) => ({ ...one, why: one.why ?? CLOSED })) };
  } catch {
    // Unreadable, or no storage: the form begins empty.
    return BLANK;
  }
}

export function stateOf(key: string): FormState {
  let state = states.get(key);
  if (!state) states.set(key, (state = load(key)));
  return state;
}

function put(key: string, next: FormState): void {
  states.set(key, next);
  try {
    if (isEmpty(next)) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify({ entry: next.entry, sent: next.sent }));
  } catch {
    // Storage is full or off: it is kept for as long as the window is.
  }
  for (const listener of listeners) listener();
}

/** Something was typed or picked. */
export function edit(key: string, entry: Entry): void {
  put(key, { ...stateOf(key), entry });
}

/** Empties the fields, but for `left`. */
export function clear(key: string, left: Entry = EMPTY): void {
  const state = stateOf(key);
  put(key, { ...state, entry: left, why: null, round: state.round + 1 });
}

let count = 0;
const newId = (): string => `${Date.now().toString(36)}${(++count).toString(36)}`;

/** The entry leaves the fields for the vault: they are empty at once for the next one. Gives its id. */
export function hand(key: string, left: Entry): string {
  const state = stateOf(key);
  const id = newId();
  put(key, { entry: left, sent: [...state.sent, { id, entry: state.entry, why: null }], round: state.round + 1, why: null });
  return id;
}

/** The vault has it. */
export function taken(key: string, id: string): void {
  const state = stateOf(key);
  put(key, { ...state, sent: state.sent.filter((one) => one.id !== id) });
}

/** The vault did not take it: it comes back into the fields, or stays beside them when something else is in them already. */
export function refused(key: string, id: string, why: string): void {
  const state = stateOf(key);
  const back = state.sent.find((one) => one.id === id);
  if (!back) return;
  if (isBlank(state.entry)) put(key, { entry: back.entry, sent: state.sent.filter((one) => one !== back), round: state.round + 1, why });
  else put(key, { ...state, sent: state.sent.map((one) => (one === back ? { ...back, why } : one)) });
}

/** Puts an entry that was not taken back into the fields; what is in them waits in its place. */
export function putBack(key: string, id: string): void {
  const state = stateOf(key);
  const back = state.sent.find((one) => one.id === id);
  if (!back) return;
  const others = isBlank(state.entry) ? state.sent.filter((one) => one !== back) : state.sent.map((one) => (one === back ? { id, entry: state.entry, why: ASIDE } : one));
  put(key, { entry: back.entry, sent: others, round: state.round + 1, why: null });
}

const isEmpty = (state: FormState): boolean => isBlank(state.entry) && state.sent.length === 0;

/** The form goes by another name now (another tag, or its page was given an id): what was typed goes along, and what is there already waits beside it. */
export function moveDraft(from: string, to: string): void {
  if (from === to) return;
  const was = stateOf(from);
  if (isEmpty(was)) return;
  const there = stateOf(to);
  const beside = isBlank(there.entry) ? [] : isBlank(was.entry) ? [] : [{ id: newId(), entry: was.entry, why: ASIDE }];
  put(to, { ...there, entry: isBlank(there.entry) ? was.entry : there.entry, sent: [...there.sent, ...was.sent, ...beside], round: there.round + 1 });
  put(from, { ...BLANK, round: was.round + 1 });
}

/** Begins an entry with words from the quick note: the first line is its title, the rest its text. False when the form has one already. */
export function beginWith(page: string, tag: string, words: string): boolean {
  const key = formKey(page, tag);
  if (!isBlank(stateOf(key).entry)) return false;
  const [title = "", ...body] = words.trim().split("\n");
  put(key, { ...stateOf(key), entry: { ...EMPTY, title: title.trim(), body: body.join("\n").trim() }, round: stateOf(key).round + 1 });
  return true;
}

/** Takes an entry that was not added away; gives it, to put it back again. */
export function drop(key: string, id: string): Sent | null {
  const state = stateOf(key);
  const gone = state.sent.find((one) => one.id === id) ?? null;
  if (gone) put(key, { ...state, sent: state.sent.filter((one) => one !== gone) });
  return gone;
}

/** Puts an entry beside the fields, or in them when they are empty. */
export function keepBeside(key: string, one: Sent): void {
  const state = stateOf(key);
  if (isBlank(state.entry)) put(key, { ...state, entry: one.entry, round: state.round + 1 });
  else put(key, { ...state, sent: [...state.sent, one] });
}

/** Forgets what the window holds, as a new window begins; the storage stays. */
export const forgetForms = (): void => states.clear();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Another window (the quick note, a page's own) wrote in the same form.
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (!event.key?.startsWith(PREFIX)) return;
    const key = event.key.slice(PREFIX.length);
    const was = states.get(key);
    // What is on its way from here is known here alone.
    if (!was || was.sent.some((one) => one.why === null)) return;
    states.set(key, { ...load(key), round: was.round + 1 });
    for (const listener of listeners) listener();
  });

export const useForm = (key: string): FormState => useSyncExternalStore(subscribe, () => stateOf(key));
