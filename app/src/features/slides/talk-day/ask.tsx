// Asking for the small window of a talk, from a deck's menu and from the section of the next talk. Only this file is in the first window;
// what writes, looks and makes files is loaded when it is asked for.

import type { ReactNode } from "react";
import { create } from "zustand";

import type { DeckInfo } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { handInFile, takeDayAway } from "./deeds";
import { useTalkFacts } from "./facts";

export interface TalkRequest {
  /** To set or change the day, or to give the talk again on another. */
  what: "day" | "again";
  deck: Pick<DeckInfo, "path" | "title" | "project">;
}

export const useTalkRequest = create<{ request: TalkRequest | null }>()(() => ({ request: null }));

export const askTalkDay = (deck: TalkRequest["deck"]): void => useTalkRequest.setState({ request: { what: "day", deck } });
export const askGiveAgain = (deck: TalkRequest["deck"]): void => useTalkRequest.setState({ request: { what: "again", deck } });
export const closeTalkRequest = (): void => useTalkRequest.setState({ request: null });

/** What can be done with the day of a deck that has one. */
export function talkDayRows(deck: DeckInfo): MenuEntry[] {
  const talk = useTalkFacts.getState().facts.get(deck.path)?.talk;
  if (!talk) return [];
  return [
    { label: "Change the day of the talk…", onSelect: () => askTalkDay(deck) },
    { label: "Give the talk again…", onSelect: () => askGiveAgain(deck) },
    ...(talk.handIn ? [{ label: `Hand in ${talk.handIn.file}`, onSelect: () => void handInFile(deck, talk.handIn!.file) }] : []),
    { label: "Take the day away", onSelect: () => void takeDayAway(deck) },
  ];
}

/** A deck's row in its menu: "Set the day of the talk…", or once it has one, what can be done with it. */
export function talkDayItem(deck: DeckInfo, icon: ReactNode): MenuEntry {
  const submenu = talkDayRows(deck);
  if (submenu.length > 0) return { label: "Day of the talk", icon, submenu };
  return { label: "Set the day of the talk…", icon, disabled: deck.problem !== null, onSelect: () => askTalkDay(deck) };
}
