// What a file of the vault is, by its path, and which files a phone never
// asks for: the trash, everything private to the app, and the templates.

import type { FileKind } from "../render/index";

/** What a page's file ends in. The app makes `.md`; a folder from somewhere else can hold the others. */
const ENDING = /\.(?:md|markdown)$/i;

/** `path` without the ending of a page. */
export const withoutEnding = (path: string): string => path.replace(ENDING, "");

const stemOf = (path: string) => withoutEnding(path.split("/").pop() ?? path);

/** Whether the viewer may fetch and list `path` at all. Folders with a leading dot (`.kasten`, `.git`, `.trash`) are the app's own or hidden on purpose, and `<page>.smart` holds the code of a page. */
export const isVisible = (path: string): boolean => !path.split("/").some((part) => part.startsWith(".") || part.endsWith(".smart") || part === "node_modules") && !path.startsWith("templates/");

export const isNote = (path: string): boolean => ENDING.test(path);

export type NoteKind = "page" | "card" | "journal" | "project" | "chat" | "template" | (string & {});

export function kindOf(path: string): NoteKind {
  const parts = path.split("/");
  if (parts[0] === "journal" || (parts[0] === "projects" && parts[2] === "journal" && parts.length > 3)) return "journal";
  if (parts[0] === "templates") return "template";
  if (parts[0] === "inbox") return "card";
  if (parts[0] === "chats") return "chat";
  if (parts[0] === "projects" && parts.length === 3 && parts[2] === "_project.md") return "project";
  if (parts[0] === "projects" && parts[2] === "cards" && parts.length > 3) return "card";
  return "page";
}

/** The folder under `projects/` a file lies in, or "". */
export function projectOf(path: string): string {
  const parts = path.split("/");
  return parts[0] === "projects" && parts.length > 2 ? parts[1]! : "";
}

/** The name a file has when nothing in it says a better one. */
export const nameOf = (path: string): string => (stemOf(path) === "_project" ? projectOf(path) || "_project" : stemOf(path));

const KINDS: [RegExp, FileKind][] = [
  [/\.deck$/i, "deck"],
  [/\.canvas$/i, "board"],
  [/\.drawio\.svg$/i, "picture"],
  [/\.drawio$/i, "diagram"],
  [/^tags\/.*\.ya?ml$/i, "database"],
  [/\.pdf$/i, "pdf"],
  [/\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i, "picture"],
  [/\.(?:tex|sty|cls|bst)$/i, "latex"],
];

export const fileKind = (path: string): FileKind => KINDS.find(([ending]) => ending.test(path))?.[1] ?? "other";

const FILE_ENDINGS = new Set(
  "deck canvas drawio yaml yml json csv tsv bib txt xml html ics tex sty cls bst png jpg jpeg gif webp svg avif bmp heic ico mp3 wav m4a ogg flac mp4 mov webm mkv avi pdf doc docx xls xlsx ppt pptx odt ods odp epub zip tar gz 7z".split(" "),
);

/** Whether a link's target names a file by its ending, not a page. */
export const namesFile = (target: string): boolean => FILE_ENDINGS.has(/\.([A-Za-z0-9]+)$/.exec(target)?.[1]?.toLowerCase() ?? "");

/** A file's name as people read it: `talks/pitch.deck` is "pitch". */
export const fileTitle = (path: string): string => {
  const name = path.split("/").pop() ?? path;
  return ["deck", "board", "diagram", "database", "latex"].includes(fileKind(path)) ? name.replace(/\.[^.]+$/, "") : name;
};
