import type { Command } from "./types.ts";

/** Slides that go to other decks or are kept for use again, and the version of the deck that was given: the host's to do, where it keeps decks. */
export const keepingCommands: Command[] = [
  {
    id: "slide.copy-to",
    label: "Copy to…",
    icon: "files",
    enabled: (s, _, host) => host.keep !== undefined && s.slideSelection.length > 0,
    run: ({ session }) => session.host.keep?.copyTo(pickedInOrder(session.state)),
  },
  {
    id: "slide.keep",
    label: "Keep for use again",
    icon: "star",
    keys: ["Mod+Shift+K"],
    scope: "global",
    enabled: (s, _, host) => host.keep !== undefined && s.slideSelection.length > 0,
    run: ({ session }) => session.host.keep?.keep(pickedInOrder(session.state)),
  },
  {
    id: "insert.kept-slide",
    label: "Kept slide…",
    icon: "star",
    enabled: (_, __, host) => host.keep !== undefined,
    run: ({ session }) => session.host.keep?.insert(session.state.slideId),
  },
  {
    id: "deck.keep-version",
    label: "Keep this version…",
    icon: "check",
    enabled: (_, __, host) => host.keep?.version !== undefined,
    run: ({ session }) => session.host.keep?.version?.(),
  },
];

/** The slides picked in the filmstrip in the order of the deck, whatever order they were picked in. */
function pickedInOrder({ deck, slideSelection }: Parameters<NonNullable<Command["enabled"]>>[0]): string[] {
  return deck.slides.filter((slide) => slideSelection.includes(slide.id)).map((slide) => slide.id);
}
