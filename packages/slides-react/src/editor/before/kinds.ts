// What the check before a talk looks for: the kinds, in the order they are listed, and how each is said, when something is found and when
// all is well.

export type Kind = "small-text" | "too-much" | "overflow" | "contrast" | "description" | "sharp" | "missing-picture" | "link" | "font" | "empty-slot" | "web";

/** Red is something the audience will see go wrong; amber is something worth a look. */
export type State = "ok" | "amber" | "red";

/** One thing that was found, on a slide or in the theme (no slide). */
export interface Finding {
  /** The same for the same thing from one look to the next: what "Leave it" remembers. */
  key: string;
  kind: Kind;
  slide: string | null;
  element: string | null;
  /** Which one it is, in a few words. */
  detail: string;
}

interface KindWords {
  kind: Kind;
  state: Exclude<State, "ok">;
  /** What is said when nothing was found. */
  ok: string;
  /** `slides` is "1 slide" or "3 slides"; `one` tells whether it is one slide; `count` is how many things were found. */
  found(words: { slides: string; one: boolean; count: number }): string;
}

const many = (count: number, one: string, more: string): string => (count === 1 ? `1 ${one}` : `${count} ${more}`);

export const KINDS: readonly KindWords[] = [
  { kind: "small-text", state: "amber", ok: "Text is large enough for the back row", found: ({ slides }) => `Text on ${slides} is too small for the back row` },
  { kind: "too-much", state: "amber", ok: "No slide says too much at once", found: ({ slides, one }) => `${slides} ${one ? "says" : "say"} too much at once` },
  { kind: "overflow", state: "red", ok: "All words fit", found: ({ slides }) => `Words on ${slides} do not fit` },
  { kind: "contrast", state: "amber", ok: "Text is easy to read on its background", found: ({ slides }) => `Text on ${slides} is hard to read on its background` },
  { kind: "description", state: "amber", ok: "Every picture has a description", found: ({ count }) => many(count, "picture has no description", "pictures have no description") },
  { kind: "sharp", state: "amber", ok: "Every picture is sharp", found: ({ count }) => many(count, "picture is not sharp at its size", "pictures are not sharp at their size") },
  { kind: "missing-picture", state: "red", ok: "Every picture is there", found: ({ count }) => many(count, "picture is missing", "pictures are missing") },
  { kind: "link", state: "red", ok: "Links to slides and pages work", found: ({ count }) => many(count, "link leads nowhere", "links lead nowhere") },
  { kind: "font", state: "amber", ok: "Every font is here", found: ({ slides }) => `A font on ${slides} is missing` },
  { kind: "empty-slot", state: "amber", ok: "No empty boxes left", found: ({ slides, one }) => `${slides} ${one ? "has" : "have"} empty boxes` },
  { kind: "web", state: "amber", ok: "Every web address answers", found: ({ count }) => many(count, "web address does not answer", "web addresses do not answer") },
];

export interface Row {
  kind: Kind;
  state: State;
  words: string;
  findings: readonly Finding[];
}

/** The findings of a row, together by the slide they are on, in the order they came. */
export function bySlide(findings: readonly Finding[]): Finding[][] {
  const lines = new Map<string | null, Finding[]>();
  for (const finding of findings) {
    const line = lines.get(finding.slide);
    if (line) line.push(finding);
    else lines.set(finding.slide, [finding]);
  }
  return [...lines.values()];
}

/** One row for each kind. The web's is there only when something is wrong: whether its addresses were looked at is said on a line of its own. */
export function rowsOf(findings: readonly Finding[]): Row[] {
  return KINDS.flatMap(({ kind, state, ok, found }): Row[] => {
    const here = findings.filter((finding) => finding.kind === kind);
    if (here.length === 0) return kind === "web" ? [] : [{ kind, state: "ok", words: ok, findings: here }];
    const slides = new Set(here.map((finding) => finding.slide)).size;
    return [{ kind, state, words: found({ slides: many(slides, "slide", "slides"), one: slides === 1, count: here.length }), findings: here }];
  });
}
