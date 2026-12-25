// Commands for presenting beyond the two in the View menu (Present, Present from beginning): the presenter's view, and the whole
// deck as a page. Each goes through the host's "present" action, which is the editor's own unless the host gives another.

import type { Command } from "./types.ts";

export const presentCommands: Command[] = [
  {
    id: "view.presenter",
    label: "Presenter view",
    icon: "users",
    // Alt+F5 is PowerPoint's presenter view.
    keys: ["Mod+Alt+Enter", "Alt+F5"],
    scope: "global",
    inFields: true,
    run: ({ ui }) => ui.actions.present?.("current", { presenter: true }),
  },
  {
    // A run-through with the clock on: the presenter's view opens and times each slide and step. Nothing advances by itself.
    id: "view.rehearse",
    label: "Rehearse",
    icon: "timer",
    scope: "global",
    run: ({ ui }) => ui.actions.present?.("start", { presenter: true, rehearse: true }),
  },
  {
    // For a call where one window is shared: the show stays in this window, and the notes are in another.
    id: "view.present-window",
    label: "In a window, for a call",
    icon: "app-window",
    scope: "global",
    run: ({ ui }) => ui.actions.present?.("current", { presenter: true, windowed: true }),
  },
  {
    id: "view.rehearsals",
    label: "Past rehearsals…",
    icon: "clock",
    scope: "global",
    run: ({ ui }) => ui.openDialog("rehearsals"),
  },
  {
    // What is said on each slide: recorded in a rehearsal or one slide at a time, and played by the exported web page.
    id: "view.voice",
    label: "Your voice…",
    icon: "volume-2",
    scope: "global",
    enabled: (_state, _ui, host) => host.voice !== undefined,
    run: ({ ui }) => ui.openDialog("voice"),
  },
  {
    // The keys of a show on a card (the same list the show's `?` has): what to press to move, black out, point, go to a slide, time the talk.
    id: "view.presenting-help",
    label: "Keys while presenting…",
    icon: "keyboard",
    scope: "global",
    run: ({ ui }) => ui.openDialog("presenting"),
  },
  {
    id: "view.present-scroll",
    label: "Scroll view with notes",
    icon: "file-text",
    run: ({ ui }) => ui.actions.present?.("start", { view: "scroll" }),
  },
];
