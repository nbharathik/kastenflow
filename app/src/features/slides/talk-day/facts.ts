// Which decks are given as talks, and when. The list of decks does not say, so each deck's file is asked once and again after it changed:
// one at a time while the window is at rest, and what was found is kept for each vault in this browser's storage, so that the next talk is
// there in the first frame. Losing it is no loss.

import type { TalkDay } from "@kasten-slides/wasm";
import { useEffect } from "react";
import { create } from "zustand";

import { dayFrom, isDay } from "../../../lib/dates";
import { whenIdle } from "../../../lib/idle";
import type { DeckInfo, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";

export interface DeckFacts {
  /** The file these were read from; another time of change means that they are read again. */
  modified: number;
  /** The id inside the deck, which its rehearsals are kept under. */
  id: string;
  talk: TalkDay | null;
}

interface FactsState {
  /** The vault they are of. */
  vault: string | null;
  facts: ReadonlyMap<string, DeckFacts>;
}

export const useTalkFacts = create<FactsState>()(() => ({ vault: null, facts: new Map() }));

const KEY = "kasten.slides.talks:";

/** What a deck's text says. A talk whose day no calendar has is none. */
export function factsOf(text: string): Omit<DeckFacts, "modified"> | null {
  // Most decks have no day: their id is found without reading all of them, as the file is always written the same way.
  const id = text.includes('"talkDay"') ? null : /^ {2}"id": "([^"\\]+)"/m.exec(text)?.[1];
  if (id) return { id, talk: null };
  try {
    const deck = JSON.parse(text) as { id?: unknown; present?: { talkDay?: TalkDay | null } } | null;
    if (typeof deck?.id !== "string") return null;
    const talk = deck.present?.talkDay;
    return { id: deck.id, talk: talk && typeof talk.day === "string" && isDay(talk.day) ? talk : null };
  } catch {
    return null;
  }
}

function readKept(vault: string): Map<string, DeckFacts> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY + vault) ?? "{}") as Record<string, DeckFacts>;
    return new Map(Object.entries(kept).filter(([, one]) => typeof one?.id === "string" && typeof one.modified === "number" && (one.talk === null || isDay(one.talk?.day ?? ""))));
  } catch {
    return new Map();
  }
}

function publish(vault: string, facts: ReadonlyMap<string, DeckFacts>): void {
  useTalkFacts.setState({ vault, facts });
  try {
    localStorage.setItem(KEY + vault, JSON.stringify(Object.fromEntries(facts)));
  } catch {
    // Full or refused: the decks are read again next time.
  }
}

/** The facts of the open vault; those of another are never given. */
function open(vault: string): ReadonlyMap<string, DeckFacts> {
  const state = useTalkFacts.getState();
  if (state.vault === vault) return state.facts;
  const facts = readKept(vault);
  useTalkFacts.setState({ vault, facts });
  return facts;
}

/** Takes what was just written in a deck, before the list says that it changed. */
export function learnTalk(vault: string, path: string, text: string): void {
  const found = factsOf(text);
  if (found) publish(vault, new Map(open(vault)).set(path, { ...found, modified: -1 }));
}

const resting = () => new Promise<void>((resolve) => void whenIdle(resolve));

/** Reads the decks that changed. Ends early when `signal` says so. */
async function readChanged(client: VaultClient, decks: readonly DeckInfo[], signal: AbortSignal): Promise<void> {
  const vault = client.label;
  const there = new Set(decks.map((deck) => deck.path));
  const gone = [...open(vault).keys()].filter((path) => !there.has(path));
  if (gone.length > 0) publish(vault, new Map([...open(vault)].filter(([path]) => there.has(path))));
  const learned = new Map<string, DeckFacts>();
  const tell = () => {
    if (learned.size > 0) publish(vault, new Map([...open(vault), ...learned]));
    learned.clear();
  };
  // Those that had a day come first, as they are on the page.
  const waiting = decks.filter((deck) => !deck.problem && open(vault).get(deck.path)?.modified !== deck.modified);
  waiting.sort((a, b) => Number(Boolean(open(vault).get(b.path)?.talk)) - Number(Boolean(open(vault).get(a.path)?.talk)) || b.modified - a.modified);
  for (const deck of waiting) {
    await resting();
    if (signal.aborted) break;
    // One that cannot be read now is asked again with the next list.
    const file = await client.deck(deck.path).catch(() => null);
    const found = file && factsOf(file.text);
    if (signal.aborted) break;
    if (!found) continue;
    const before = open(vault).get(deck.path);
    learned.set(deck.path, { ...found, modified: deck.modified });
    if (found.talk || before?.talk || learned.size >= 50) tell();
  }
  if (useTalkFacts.getState().vault === vault) tell();
}

/** The talks of these decks, kept in step with their files for as long as something that shows them is there. */
export function useFactsOf(decks: readonly DeckInfo[], loaded: boolean): ReadonlyMap<string, DeckFacts> {
  const client = useWorkspace((s) => s.client);
  const vault = client?.label ?? null;
  const state = useTalkFacts();
  // The first frame has what was kept: another vault's talks are not shown for one moment.
  const facts = vault === null ? NONE : state.vault === vault ? state.facts : readKept(vault);
  useEffect(() => {
    if (!client) return;
    open(client.label);
    if (!loaded) return;
    const stop = new AbortController();
    void readChanged(client, decks, stop.signal);
    return () => stop.abort();
  }, [client, decks, loaded]);
  return facts;
}
const NONE: ReadonlyMap<string, DeckFacts> = new Map();

export interface Talk {
  info: DeckInfo;
  id: string;
  talk: TalkDay;
}

const talksOf = (decks: readonly DeckInfo[], facts: ReadonlyMap<string, DeckFacts>): Talk[] =>
  decks.flatMap((info) => {
    const one = facts.get(info.path);
    return one?.talk ? [{ info, id: one.id, talk: one.talk }] : [];
  });

const order = (a: Talk, b: Talk) => a.talk.day.localeCompare(b.talk.day) || (a.talk.time ?? "").localeCompare(b.talk.time ?? "") || a.info.title.localeCompare(b.info.title);

/** The talks of today and later, the next first. */
export const comingTalks = (decks: readonly DeckInfo[], facts: ReadonlyMap<string, DeckFacts>, today: string): Talk[] => talksOf(decks, facts).filter(({ talk }) => talk.day >= today).sort(order);

/** The talks of the days before, the last first. */
export const givenTalks = (decks: readonly DeckInfo[], facts: ReadonlyMap<string, DeckFacts>, today: string): Talk[] => talksOf(decks, facts).filter(({ talk }) => talk.day < today).sort((a, b) => order(b, a));

/** The day a deck was given, once that day is over; null for one that was not. It goes by what is known now: draw it again with `useTalkFacts` and `useToday`. */
export function givenDay(deck: Pick<DeckInfo, "path">, today: string = dayFrom(0)): string | null {
  const day = useTalkFacts.getState().facts.get(deck.path)?.talk?.day;
  return day !== undefined && day < today ? day : null;
}

/** The decks of one talk given more than once, by the id of the deck it was given from first; decks of a talk given once are not there. */
export function sameTalks(decks: readonly DeckInfo[], facts: ReadonlyMap<string, DeckFacts>): { name: string; decks: DeckInfo[] }[] {
  const groups = new Map<string, Talk[]>();
  const all = decks.flatMap((info) => {
    const one = facts.get(info.path);
    return one ? [{ info, id: one.id, talk: one.talk ?? { day: "" } }] : [];
  });
  for (const talk of all) {
    const key = talk.talk.first ?? talk.id;
    groups.set(key, [...(groups.get(key) ?? []), talk]);
  }
  return [...groups].flatMap(([id, talks]) => {
    if (talks.length < 2) return [];
    talks.sort((a, b) => order(b, a));
    // The first deck names the talk; when it is gone, the oldest that is left does.
    return [{ name: (talks.find((talk) => talk.id === id) ?? talks.at(-1)!).info.title, decks: talks.map(({ info }) => info) }];
  });
}

/** For tests: forgets every deck. */
export const resetTalkFacts = (): void => useTalkFacts.setState({ vault: null, facts: new Map() });
