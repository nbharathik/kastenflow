import type { Command } from "../commands/types.ts";

export const reuseCommands: Command[] = [
  {
    id: "insert.reuse-slide",
    label: "Slide from another deck…",
    icon: "files",
    enabled: (_state, _ui, host) => host.decks !== undefined,
    run: ({ ui }) => ui.openDialog("reuse-slides"),
  },
];
