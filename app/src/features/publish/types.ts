// What the window and the desktop app say to each other about published pages.
// The Rust side has the same shapes, field for field (camelCase): the record
// and the source in kasten-core's `publish`, the rest in
// app/src-tauri/src/publish/contract.rs.

export type PublishKind = "page" | "project" | "deck";

/** What the person wants on the web. */
export interface PublishAsk {
  kind: PublishKind;
  /** The note's path, the project's `_project.md`, or the deck's. */
  path: string;
  /** A page: its sub-pages go with it, and those of a project's page are everything in it. A project always has all of its pages. */
  subpages: boolean;
  /** Paths of pages the person left out by hand. */
  skip: string[];
}

/** One page as it may leave the vault: no frontmatter, no comments' file, nothing about who or when. */
export interface SourcePage {
  path: string;
  id: string | null;
  title: string;
  icon: string | null;
  cover: string | null;
  /** The code of the language it says it is written in. */
  language?: string | null;
  /** The path of the page it is a sub-page of, when that one goes out too. */
  parent: string | null;
  /** Its folder on the site: "" for the first page, else one plain name. It stays the same when the title changes. */
  slug: string;
  body: string;
  /** Changes when anything that is published of the page changes. */
  mark: string;
}

/** Why something of the project or page does not go out. */
export type LeftOutWhy = "locked" | "skipped" | "journal" | "file" | "project" | "unreadable";

export interface LeftOut {
  path: string;
  title: string;
  why: LeftOutWhy;
}

export interface PublishSource {
  kind: PublishKind;
  path: string;
  title: string;
  /** The item's folder on the site. */
  slug: string;
  /** The first is the page the link opens. */
  pages: SourcePage[];
  leftOut: LeftOut[];
}

export interface PublishedSite {
  /** `owner/name` on GitHub. */
  repo: string;
  /** The site's address, ending in a slash. */
  url: string;
  /** Anybody can read the repository, not only the pages. */
  public: boolean;
  /** Which site it is: the same words stand in the repository. */
  mark: string;
}

export interface PublishedPage {
  path: string;
  id: string | null;
  title: string;
  slug: string;
  mark: string;
}

/** One thing that is on the web, as the vault remembers it. */
export interface PublishedItem {
  id: string;
  kind: PublishKind;
  path: string;
  title: string;
  slug: string;
  subpages: boolean;
  skip: string[];
  /** Search engines may list it. */
  listed: boolean;
  pages: PublishedPage[];
  /** The files of its pictures, named by what is in them. */
  pictures: string[];
  /** When it last went out (ISO time). */
  at: string;
}

/** An item next to what the vault holds now. */
export interface PublishedNow extends PublishedItem {
  /** Pages whose text, title or picture is another now. */
  changed: number;
  /** Pages that would go out for the first time. */
  added: number;
  /** Published pages that would no longer go out. */
  gone: number;
  /** What it was made from is in the trash or gone. */
  missing: boolean;
  /** Its page was locked since. */
  locked: boolean;
}

export interface Published {
  site: PublishedSite | null;
  items: PublishedNow[];
}

/** One file of the site: its text, a file of the vault, or bytes the window drew. */
export interface SiteFile {
  /** From the site's root, with plain names: `my-page/index.html`. */
  path: string;
  text?: string;
  /** A picture's path in the vault. What a camera wrote into it (place, time, device) stays here. */
  asset?: string;
  base64?: string;
}

export interface PublishSend {
  /** The item published before, or null for a new one. */
  id: string | null;
  ask: PublishAsk;
  title: string;
  slug: string;
  listed: boolean;
  pages: PublishedPage[];
  files: SiteFile[];
}

/** Where publishing stands on this computer. */
export interface PublishAccount {
  signedIn: boolean;
  login: string | null;
  /** A free name to start with for the repository. */
  suggested: string;
  site: PublishedSite | null;
}

/** What setting up the repository came to. */
export type SiteSetup =
  | { result: "ready"; site: PublishedSite }
  /** GitHub shows no pages from a private repository on this account. `said` is GitHub's own answer. */
  | { result: "needsPublic"; repo: string; said: string }
  /** The sign-in may not turn Pages on: the person does it at `url`, then asks again. */
  | { result: "needsPages"; repo: string; url: string };

/** Whether what was sent can be seen yet. */
export interface SiteLive {
  state: "building" | "live" | "failed" | "unknown";
  said: string | null;
}
