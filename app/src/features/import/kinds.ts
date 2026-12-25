// The apps notes come from, and how to get them out of each: what the
// Import view shows beside the folder field.

import type { ImportKind } from "../../lib/vault/types";
import type { IconName } from "../../ui/icons";

export interface KindInfo {
  id: string;
  /** What the import finds such a folder to be. */
  kind: ImportKind;
  name: string;
  icon: IconName;
  /** What comes across. */
  brings: string;
  /** Getting the notes out, step by step. */
  steps: string[];
  /** What the folder or file looks like, as the field's example. */
  example: string;
}

/** The export files Import takes as they are, beside folders. */
export const EXPORT_FILES = "zip,enex,json,bear2bk";

export const KINDS: readonly KindInfo[] = [
  {
    id: "obsidian",
    kind: "obsidian",
    name: "Obsidian",
    icon: "gem",
    brings: "Notes and their folders, daily notes, canvases, pictures and PDFs.",
    steps: ["Use the vault's own folder: the one with the hidden .obsidian folder in it."],
    example: "~/Documents/My Vault",
  },
  {
    id: "notion",
    kind: "notion",
    name: "Notion",
    icon: "notebook",
    brings: "Pages and sub-pages, callouts, pictures, and databases with their columns, dates, choices and links between pages.",
    steps: [
      "In Notion, open Settings, then Export all workspace content. For one page, use its ··· menu, then Export.",
      "Choose Markdown & CSV, and include sub-pages.",
      "Use the zip file Notion sends. There is no need to unzip it.",
    ],
    example: "~/Downloads/Export-2b5fd8a1.zip",
  },
  {
    id: "logseq",
    kind: "logseq",
    name: "Logseq",
    icon: "list",
    brings: "Pages and journal days as pages that read well, to-dos with their dates, properties, block links and pictures.",
    steps: ["Use the graph's own folder: the one with the journals and pages folders in it."],
    example: "~/Documents/My Graph",
  },
  {
    id: "roam",
    kind: "roam",
    name: "Roam",
    icon: "graph",
    brings: "Pages and daily notes, to-dos, block links and attributes.",
    steps: ["In Roam, open the ··· menu, then Export all, and choose JSON.", "Use the zip file, or the .json file in it."],
    example: "~/Downloads/Roam-Export.zip",
  },
  {
    id: "evernote",
    kind: "evernote",
    name: "Evernote",
    icon: "note",
    brings: "Notes with their pictures, files, tags, dates and to-dos.",
    steps: ["In Evernote, open a notebook's ··· menu, then Export, and choose ENEX.", "Use the .enex file. To bring in several notebooks at once, put their files in one folder and use that."],
    example: "~/Documents/Trips.enex",
  },
  {
    id: "bear",
    kind: "markdown",
    name: "Bear",
    icon: "edit",
    brings: "Notes with their tags, pictures and to-dos.",
    steps: ["In Bear, select the notes and choose File, then Export notes.", "Choose TextBundle, which keeps the pictures, and use the folder they were saved in."],
    example: "~/Documents/Bear notes",
  },
  {
    id: "apple-notes",
    kind: "markdown",
    name: "Apple Notes",
    icon: "sticky",
    brings: "The text and pictures of exported notes.",
    steps: ["In Notes, choose File, then Export as Markdown, for each note, and save them in one folder.", "A folder of HTML or text files made by an app that exports all notes at once works too."],
    example: "~/Documents/Notes export",
  },
  {
    id: "heptabase",
    kind: "heptabase",
    name: "Heptabase",
    icon: "map",
    brings: "Cards, whiteboards with everything where it was, and journal days.",
    steps: ["In Heptabase, open Settings, then Backup, and make a backup.", "Use the folder with All-Data.json in it, or its zip file."],
    example: "~/Documents/Heptabase-Backup",
  },
  {
    id: "bundle",
    kind: "bundle",
    name: "KastenFlow",
    icon: "project",
    brings: "A project exported from KastenFlow: its pages, whiteboards, decks, pictures, PDFs, tags and the works it cites.",
    steps: [
      "Use the folder an export made: the one with kastenflow-bundle.json in it.",
      "Nothing already in this vault is overwritten: what clashes is renamed or kept, and the preview says which.",
    ],
    example: "~/Documents/seaside-trip-bundle",
  },
  {
    id: "markdown",
    kind: "markdown",
    name: "Markdown folder",
    icon: "folder",
    brings: "Any folder of .md files, from Typora, iA Writer or your own. Folders inside it come too.",
    steps: ["Use the folder that holds the notes."],
    example: "~/Documents/Notes",
  },
];

/** How to copy a folder's path on this computer. */
export function pathTip(): string {
  const platform = typeof navigator === "undefined" ? "" : navigator.platform;
  if (/Mac/i.test(platform)) return "In Finder, select it and press ⌥⌘C to copy its path.";
  if (/Win/i.test(platform)) return "In Explorer, hold Shift, right-click it and choose Copy as path.";
  return "Paste its full path, or start with ~/ for your home folder.";
}
