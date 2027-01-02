// What a page is once it has been read: a tree of plain data. Nothing in it is
// HTML, no address in it can run anything, and every text in it is only text.
// The viewer draws it with React; `html.ts` writes it as an HTML string.

/** Where a link goes, as the page's owner resolved it. */
export type Target =
  /** A web page, or a mail or phone address. The only target with an address of its own. */
  | { to: "web"; href: string }
  | { to: "note"; path: string; title: string; icon?: string; heading?: string }
  /** A heading on this same page. */
  | { to: "heading"; heading: string }
  /** Another file of the vault: a deck, a whiteboard, a PDF. */
  | { to: "file"; path: string; kind: FileKind; title: string }
  | { to: "tag"; tag: string; view?: string }
  /** A live view that only the app draws, `![[Trip#view:Board]]`: one of the project whose page is `page`; without it one of the project the text is in, or a part of the app's Home. */
  | { to: "view"; view: string; page?: { path: string; title: string } }
  /** Several notes share the title. */
  | { to: "choice"; title: string; choices: { path: string; title: string }[] }
  /** Nothing in the vault has this name, or the address is one that is never followed. */
  | { to: "nowhere"; title: string };

/** Where a press on `target` leads: a live view has no place of its own, so to the page of its project. */
export const leadsTo = (target: Target): Target => (target.to === "view" && target.page ? { to: "note", ...target.page } : target);

export type FileKind = "deck" | "board" | "diagram" | "database" | "pdf" | "picture" | "latex" | "other";

/** Where a picture comes from. */
export type Picture =
  | { from: "vault"; path: string }
  /** On another site. Never fetched: shown as a link. */
  | { from: "web"; href: string }
  | { from: "nowhere" };

export const COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"] as const;
export type Color = (typeof COLORS)[number];

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong" | "em" | "del" | "u"; children: Inline[] }
  | { type: "color"; on: "text" | "background"; color: Color; children: Inline[] }
  | { type: "code"; text: string }
  | { type: "math"; tex: string }
  | { type: "break" }
  | { type: "link"; target: Target; title?: string; children: Inline[] }
  /** A `[[link]]`: `label` is what it reads. */
  | { type: "mention"; target: Target; label: string; /** Written `![[…]]`, in the middle of a text. */ embed?: true }
  | { type: "picture"; picture: Picture; alt: string; title?: string }
  | { type: "footnote"; id: string; n: number }
  /** A citation: `label` is "(Vaswani et al., 2017)", `works` what each key is. */
  | { type: "cite"; label: string; works: { key: string; title?: string }[] }
  /** HTML the app does not draw, as it is written. */
  | { type: "raw"; text: string };

export interface Item {
  /** Set on a to-do. */
  checked?: boolean;
  children: Block[];
}

export interface Callout {
  /** The kind as a word: "Tip". */
  label: string;
  icon: string;
  tone: Color;
}

export type Block =
  | { type: "paragraph"; children: Inline[] }
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; id: string; text: string; children: Inline[] }
  | { type: "list"; ordered: boolean; start: number; loose: boolean; items: Item[] }
  | { type: "quote"; children: Block[] }
  | { type: "callout"; callout: Callout; title: Inline[]; fold: "" | "open" | "closed"; children: Block[] }
  | { type: "toggle"; open: boolean; summary: Inline[]; children: Block[] }
  /** `widths` in percent, empty when the columns are equal. */
  | { type: "columns"; widths: number[]; columns: Block[][] }
  | { type: "code"; lang: string; text: string }
  | { type: "math"; tex: string }
  | { type: "rule" }
  | { type: "table"; align: ("left" | "right" | "center" | null)[]; head: Inline[][]; rows: Inline[][][] }
  /** A `[[link]]` alone on its line. */
  | { type: "page"; target: Target; label: string }
  /** `![[Title]]` alone on its line: the note, or one section of it, shown in place. */
  | { type: "embed"; target: Target; heading: string; label: string }
  /** A titled web link alone on its line. */
  | { type: "bookmark"; href: string; title: string; site: string }
  /** A picture alone on its line; `scale` is 1 unless the page says otherwise. */
  | { type: "figure"; picture: Picture; alt: string; caption: string; scale: number }
  /** HTML, or something nested too deep to draw, as it is written. */
  | { type: "raw"; text: string };

export interface Footnote {
  id: string;
  n: number;
  children: Block[];
}

export interface Page {
  blocks: Block[];
  footnotes: Footnote[];
  /** Whether a formula is in it, so that the maths code is only loaded then. */
  math: boolean;
}

/** What the renderer asks about the world outside the page's text. Every answer is plain data. */
export interface Resolver {
  /** Where `[[target#heading]]` goes; `target` is without its heading and alias. */
  wiki(target: string, heading: string): Target;
  /** Where a link that is no web address goes: `../pages/other.md`, `kasten:note/…`. */
  link(href: string): Target;
  /** Where a picture that is no web address is. */
  picture(src: string): Picture;
  /** Who and when a citation's key is, or null when the bibliography has none. */
  cite?(key: string): { who: string; year: string; title: string } | null;
}
