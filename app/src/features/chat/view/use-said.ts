// What was said in the chats kept from earlier runs, asked of the backend as
// the person types. An answer to words that have changed since is dropped.

import { useEffect, useMemo, useState } from "react";

import { useChat } from "../store";

const WAIT_MS = 150;
const NONE: ReadonlyMap<string, string> = new Map();

/** The lines in which `query` was said, by chat. While more is typed, those that still have the words stay, so the list does not blink. */
export function useSaid(query: string): ReadonlyMap<string, string> {
  const wanted = query.trim();
  const [found, setFound] = useState(NONE);
  useEffect(() => {
    if (!wanted) return setFound(NONE);
    let live = true;
    const timer = setTimeout(() => {
      void useChat
        .getState()
        .ensure()
        .searchChats(wanted)
        .then(
          (hits) => live && setFound(new Map(hits.map((hit) => [hit.id, hit.snippet]))),
          // The names still find what they find.
          () => live && setFound(NONE),
        );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wanted]);
  return useMemo(() => {
    const words = wanted.replace(/\s+/g, " ").toLowerCase();
    return words ? new Map([...found].filter(([, line]) => line.toLowerCase().includes(words))) : NONE;
  }, [found, wanted]);
}
