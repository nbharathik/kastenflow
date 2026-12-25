import { filmstripShown, notesShown } from "../chrome/room.ts";
import type { Command } from "./types.ts";

/** View: zoom, the three views, panels, and presenting. */
export const viewCommands: Command[] = [
  {
    id: "view.zoom-in",
    label: "Zoom in",
    icon: "zoom-in",
    keys: ["Mod+=", "Mod+Plus"],
    scope: "global",
    run: ({ ui }) => ui.stepZoom(1),
  },
  {
    id: "view.zoom-out",
    label: "Zoom out",
    icon: "zoom-out",
    keys: ["Mod+-"],
    scope: "global",
    run: ({ ui }) => ui.stepZoom(-1),
  },
  {
    id: "view.zoom-fit",
    label: "Zoom to fit",
    icon: "maximize",
    keys: ["Mod+0"],
    scope: "global",
    run: ({ ui }) => ui.setZoom("fit"),
  },
  {
    id: "view.zoom-100",
    label: "100%",
    keys: ["Mod+1"],
    scope: "global",
    run: ({ ui }) => ui.setZoom(1),
  },
  {
    id: "view.edit",
    label: "Slide editor",
    icon: "rectangle-horizontal",
    checked: (_, ui) => ui.view === "edit",
    run: ({ ui }) => ui.setView("edit"),
  },
  {
    id: "view.outline",
    label: "Outline",
    icon: "list-tree",
    // L is for the list of titles, in the list of slides alone: on the slide it draws a line, as O draws an ellipse.
    keys: ["L"],
    scope: "filmstrip",
    checked: (_, ui) => ui.view === "outline",
    run: ({ ui }) => ui.setView(ui.state.view === "outline" ? "edit" : "outline"),
  },
  {
    id: "view.grid",
    label: "Grid view",
    icon: "grid-2x2",
    keys: ["G"],
    scope: "slides",
    checked: (_, ui) => ui.view === "grid",
    run: ({ ui }) => ui.setView(ui.state.view === "grid" ? "edit" : "grid"),
  },
  {
    id: "view.notes",
    label: "Speaker notes",
    icon: "notebook-pen",
    // With Ctrl, so it works in a text box and in the notes themselves; next to New slide's Ctrl+M.
    keys: ["Mod+Shift+M"],
    scope: "global",
    inFields: true,
    checked: (_, ui) => notesShown(ui),
    run: ({ ui }) => ui.toggleNotes(),
  },
  {
    id: "view.filmstrip",
    label: "Filmstrip",
    icon: "panel-left",
    checked: (_, ui) => filmstripShown(ui),
    run: ({ ui }) => ui.toggleFilmstrip(),
  },
  {
    id: "view.snap",
    label: "Snap to guides",
    icon: "ruler",
    checked: (_, ui) => ui.snap,
    run: ({ ui }) => ui.toggleSnap(),
  },
  {
    id: "view.full-screen",
    label: "Full screen",
    icon: "maximize",
    // F11 is a browser's own in some hosts, and Ctrl+Shift+F is KastenFlow's search over everything.
    keys: ["Mod+Alt+F"],
    scope: "global",
    inFields: true,
    checked: (_, ui) => ui.fullScreen,
    run: ({ ui }) => ui.toggleFullScreen(),
  },
  {
    id: "view.format-panel",
    label: "Format options",
    icon: "panel-right",
    keys: ["Mod+Alt+O"],
    scope: "global",
    checked: (_, ui) => ui.panel === "format",
    run: ({ ui }) => ui.togglePanel("format"),
  },
  {
    id: "view.steps-panel",
    label: "Steps",
    icon: "list",
    checked: (_, ui) => ui.panel === "steps",
    run: ({ ui }) => ui.togglePanel("steps"),
  },
  {
    id: "view.ai-panel",
    label: "Assistant",
    icon: "sparkles",
    checked: (_, ui) => ui.dock === "ai",
    run: ({ ui }) => ui.toggleDock("ai"),
  },
  {
    id: "view.deck-notes",
    label: "Deck notes",
    icon: "notebook-pen",
    enabled: (_state, _ui, host) => host.notesPanel !== undefined,
    checked: (_, ui) => ui.dock === "notes",
    run: ({ ui }) => ui.toggleDock("notes"),
  },
  {
    id: "view.present",
    label: "Present",
    icon: "play",
    // Shift+F5 is PowerPoint's and Google Slides' "from the current slide".
    keys: ["Mod+Enter", "Shift+F5"],
    scope: "global",
    inFields: true,
    run: ({ ui }) => ui.actions.present?.("current"),
  },
  {
    id: "view.present-start",
    label: "Present from beginning",
    icon: "monitor-play",
    // F5 is "from the start" in PowerPoint and Google Slides.
    keys: ["Mod+Shift+Enter", "F5"],
    scope: "global",
    inFields: true,
    run: ({ ui }) => ui.actions.present?.("start"),
  },
  {
    id: "view.home",
    label: "Slides home",
    icon: "house",
    keys: ["Alt+Home"],
    scope: "global",
    // Full screen is left first, so the window is given back before the deck is put away; the host decides where the list is.
    run: ({ ui }) => {
      const { home } = ui.actions;
      if (!home) return;
      ui.setFullScreen(false);
      home();
    },
  },
  {
    id: "help.shortcuts",
    label: "Keyboard shortcuts",
    icon: "keyboard",
    // Ctrl+/ is the Insert gallery's; the shortcuts are one Shift away, as the question mark is.
    keys: ["Mod+Shift+?", "Mod+Shift+/"],
    scope: "global",
    // A host with a sheet of all its keys shows these on it.
    run: ({ ui }) => (ui.actions.shortcuts ? ui.actions.shortcuts() : ui.openDialog("shortcuts")),
  },
];
