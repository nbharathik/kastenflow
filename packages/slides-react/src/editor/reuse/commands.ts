import type { Command } from "../commands/types.ts";

export const reuseCommands: Command[] = [
  {
    id: "insert.reuse-slide",
    label: "Slides from another deck…",
    icon: "files",
    enabled: (_state, _ui, host) => host.insertSlides !== undefined || host.decks !== undefined,
    // An app that can search the slides of all its decks shows its own window for it.
    run: ({ session, ui }) => (session.host.insertSlides ? session.host.insertSlides(session.state.slideId) : ui.openDialog("reuse-slides")),
  },
];
