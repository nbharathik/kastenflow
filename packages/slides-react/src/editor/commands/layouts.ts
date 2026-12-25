import { resetSlides } from "../layouts/ops.ts";
import type { Command } from "./types.ts";

/** Whether the host the editor runs in keeps templates (the standalone page does not). */
const keepsTemplates = (_: unknown, __: unknown, host: { templates?: unknown }): boolean => host.templates !== undefined;

/** The layouts and templates a person keeps: saving a slide as a layout, changing one, putting slots back, and a deck's look as a template. */
export const layoutCommands: Command[] = [
  {
    // What every slide shares, in one dialog: the background, the logo, which layouts show the theme's graphics, and the slide numbers.
    id: "slide.master",
    label: "Master…",
    icon: "layers",
    // The designer of a layout is an editor of its own, with no master of the deck to change.
    enabled: (_state, _ui, _host, context) => !context?.ui.designing,
    run: ({ ui }) => ui.openDialog("master"),
  },
  {
    id: "slide.save-as-layout",
    label: "Save slide as layout…",
    icon: "layout-template",
    run: ({ ui }) => ui.openDialog("layout-save"),
  },
  {
    id: "slide.reset-layout",
    label: "Reset slide to layout",
    icon: "rotate-ccw",
    run: ({ session }) => resetSlides(session),
  },
  {
    id: "layout.edit",
    label: "Edit this layout…",
    icon: "pen-line",
    run: ({ session, ui }) => ui.openLayoutDesign(session.slide.layout),
  },
  {
    id: "layout.manage",
    label: "Manage layouts…",
    icon: "layers",
    run: ({ ui }) => ui.openDialog("layouts-manage"),
  },
  {
    id: "layout.import",
    label: "Import layouts…",
    icon: "copy-plus",
    // Layouts come from another deck of the host's: a host that keeps none (the standalone page) has nothing to bring them from.
    enabled: (_, __, host) => host.decks !== undefined,
    run: ({ ui }) => ui.openDialog("import-layouts"),
  },
  {
    id: "slide.new-mine",
    label: "New slides use my default layout",
    icon: "star",
    checked: (_, ui) => ui.newSlides === "mine",
    run: ({ ui }) => ui.setNewSlides("mine"),
  },
  {
    id: "deck.save-template",
    label: "Save as template…",
    icon: "file-plus",
    enabled: keepsTemplates,
    run: ({ ui }) => ui.openDialog("template-save"),
  },
  {
    id: "deck.apply-template",
    label: "Look like another deck…",
    icon: "palette",
    enabled: (_state, _ui, host) => host.templates !== undefined || host.decks !== undefined,
    run: ({ ui }) => ui.openDialog("template-apply"),
  },
];
