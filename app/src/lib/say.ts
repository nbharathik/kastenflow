// What the window says to a screen reader. One place for it, so that things
// are heard once and in order: results and changes ("Moved “Plan” to the
// trash"), never each step on the way. What can be seen beside the words
// being written needs no saying.
//
//   say("3 pages moved")                    after what is being read
//   say("Could not save", { now: true })    at once: something went wrong
//   say("Page 2 of 5", { about: "find" })   takes the place of the last one
//                                           about the same thing, so a quick
//                                           walk is not read out from its start
//
// The two regions are drawn once, by `Announcer` (shell/Announcer.tsx).

export interface SayHow {
  /** Interrupts what is being read: for what went wrong, never for good news. */
  now?: boolean;
  /** What it is about: a newer line about the same thing replaces it. */
  about?: string;
}

/** A line is taken away again after this long, so that going through the page never finds it. */
const KEPT_MS = 6000;

const regions: { polite: HTMLElement | null; now: HTMLElement | null } = { polite: null, now: null };

/** Gives `say` the element it writes in; null as that goes. */
export function announceIn(kind: "polite" | "now", el: HTMLElement | null): void {
  regions[kind] = el;
}

export function say(text: string, { now = false, about }: SayHow = {}): void {
  const region = regions[now ? "now" : "polite"];
  const words = text.replace(/\s+/g, " ").trim();
  if (!region || !words) return;
  if (about) for (const old of [...region.children]) if ((old as HTMLElement).dataset.about === about) old.remove();
  // A line of its own each time: the same words twice are heard twice.
  const line = document.createElement("p");
  line.textContent = words;
  if (about) line.dataset.about = about;
  region.append(line);
  setTimeout(() => line.remove(), KEPT_MS);
}
