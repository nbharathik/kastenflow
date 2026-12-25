// The still of an animation in the deck's colours and letters. The file's own still is drawn in plain ones on white paper; here it is
// given the theme's, once for each file and look, and kept. The package that does it is loaded with the first animation.

import type { Theme } from "@kasten-slides/wasm";
import { useEffect, useState, useSyncExternalStore } from "react";

/** The stills made so far, by `nameOf`. */
export const made = new Map<string, string>();

/** How the text of a file is read, by its address, where a page may show the address as a picture and not read it (the app's own policy). */
export const readers = new Map<string, () => Promise<string>>();
export const readStillWith = (url: string, read: () => Promise<string>): void => void readers.set(url, read);

export const nameOf = (url: string, theme: Theme, paper: string): string => [url, paper, ...Object.values(theme.colors), theme.fonts.heading.family, theme.fonts.body.family].join("|");

const unchanging = () => () => {};

/** The address of the still in the deck's look; the file's own address when it cannot be made, and undefined while it is made.
 * Markup that is made once has it as it was given: what makes that hands in finished stills. */
export function useStill(url: string | undefined, theme: Theme, paper: string): string | undefined {
  const name = url === undefined ? "" : nameOf(url, theme, paper);
  const drawnAgain = useSyncExternalStore(unchanging, () => true, () => false);
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (url === undefined || made.has(name)) return;
    let gone = false;
    const done = (): void => {
      if (!gone) setSettled(name);
    };
    void import("./still-draw.ts").then((it) => it.askStill(url, theme, paper)).then(done, done);
    return () => {
      gone = true;
    };
  }, [name]);
  if (url === undefined) return undefined;
  return made.get(name) ?? (settled === name || !drawnAgain ? url : undefined);
}
