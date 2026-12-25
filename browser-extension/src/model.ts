// What the extension and Kasten say to each other, and what the extension keeps.
// The routes are Kasten's: POST /v1/hello, POST /v1/pair, POST /v1/targets, POST /v1/capture,
// POST /v1/picture and POST /v1/pdf on 127.0.0.1. They add and list; nothing here reads a note.

/** The port Kasten listens on unless its Settings say otherwise. */
export const DEFAULT_PORT = 7434;

/** Where a capture goes: a note in the Captures table (the Inbox), a note in a
 * project, or a quote added to the end of a page (or of its section under a heading). */
export type Target = { kind: "inbox" } | { kind: "project"; project: string } | { kind: "page"; path: string; heading?: string };

/** The tags a page describes itself by (`citation_title`, Dublin Core, JSON-LD...): what "Save as paper" sends in place of the page. */
export interface PaperTags {
  /** The name (lower case) and content of each `<meta>` tag. */
  meta: [string, string][];
  /** The text of each `application/ld+json` script. */
  ld: string[];
}

/** What is sent for one capture. */
export interface CaptureRequest {
  url: string;
  title?: string;
  /** The page or the selection as HTML; Kasten reads the article out of it. */
  html?: string;
  /** Or as plain text. */
  text?: string;
  target?: Target;
  tags?: string[];
  /** The person's own words, from the popup. Only when there are any: a KastenFlow from before notes refuses a field it does not know. */
  note?: string;
  /** When they were written, on this computer's clock (`2026-12-25T10:00`): a clip can wait for days, and its "tomorrow" is the day after it was made. */
  noted?: string;
  /** Keep the page even though it is saved already: a snapshot that points back at the first card. Sent only after Kasten said the page is saved. */
  again?: boolean;
  /** "Save as paper": the page's own tags. Nothing is kept for it; KastenFlow shows a form to check and add the paper from. */
  paper?: PaperTags;
  /** A picture of an area of the page, as a PNG in base64, and the day it was taken: it goes to /v1/picture. */
  png?: string;
  day?: string;
  /** The address is a PDF's, which Kasten fetches by itself into its sources: it goes to /v1/pdf. */
  pdf?: boolean;
}

/** A card already kept from the page, as Kasten names it. */
export interface Existing {
  path: string;
  title: string;
  /** The day it was captured, `YYYY-MM-DD`, when Kasten knows. */
  captured: string | null;
}

/** The places a capture can go, by name and path only. */
export interface Targets {
  vault: string;
  inbox: { name: string };
  projects: { id: string; name: string }[];
  pages: { path: string; title: string }[];
}

/** What Kasten kept. */
export interface Saved {
  ok: true;
  path: string;
  title: string;
  /** Where it went, in words. */
  place: string;
  /** The same PDF was there before. */
  already?: boolean;
}

/** What Kasten gives back for a right pairing code. */
export interface Paired {
  token: string;
  id: string;
  vault: string;
}

/** What is kept in the browser's storage for this extension. */
export interface Settings {
  /** The bearer token Kasten gave when this extension was paired; none until then. */
  token: string | null;
  port: number;
  /** The vault's name, for "Connected to ...". */
  vault: string | null;
  /** Where the last capture went: where a right-click send goes too. */
  lastTarget: Target;
}

export const NO_SETTINGS: Settings = { token: null, port: DEFAULT_PORT, vault: null, lastTarget: { kind: "inbox" } };
