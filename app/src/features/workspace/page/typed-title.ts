// The title being typed in a page's header, for the page's tab and its row in
// the sidebar: they follow each key, while the vault hears of the title only
// when it is saved. Only what shows this one page is drawn again.

import { create } from "zustand";

import { nowAt } from "../drafts";
import type { PageSession } from "./page-session";

interface TypedTitle {
  session: PageSession;
  title: string;
}

export const useTypedTitles = create<{ typed: TypedTitle | null }>()(() => ({ typed: null }));

/** Says what is typed as `session`'s title; nothing while the field is empty. */
export function typeTitle(session: PageSession, title: string): void {
  useTypedTitles.setState({ typed: title.trim() ? { session, title: title.trim() } : null });
}

/** The title is saved, or was left as it was: the page goes by its own again. What was typed after `typed` stays. */
export function titleSettled(session: PageSession, typed = useTypedTitles.getState().typed): void {
  const now = useTypedTitles.getState().typed;
  if (now !== null && now === typed && now.session === session) useTypedTitles.setState({ typed: null });
}

/** What is typed as the title of the page at `path` just now, if it is. */
export const useTypedTitle = (path: string | null | undefined): string | null =>
  useTypedTitles((s) => (path && s.typed && nowAt(s.typed.session.path) === nowAt(path) ? s.typed.title : null));
