// What the editor knows about the pages around it: titles and icons for
// `[[links]]`, and how to open or create one. The page view provides it; the
// editor alone (and its tests) gets an empty workspace.

import type { Ctx } from "@milkdown/kit/ctx";
import { $ctx } from "@milkdown/kit/utils";

import type { BlockLines, TagViewKind } from "../../../lib/vault/types";
import type { DatabasePlan, TableSpot } from "./tables/database";

export interface PageLink {
  title: string;
  icon?: string;
  /** Its vault path, which a link names when other pages share its title. */
  path?: string;
  /** Where it lives, set when other pages share its title. */
  where?: string;
}

/** Where a followed link opens: here, a new tab, a split, the pane to the
 * right, the side stack, or a peek (as chosen, at the side or in the
 * centre). The editor asks for the first five, from the click's keys; a page
 * shown in a peek or a quick-glance card sends a plain click on. */
export type LinkHow = "here" | "full" | "tab" | "split" | "right" | "stack" | "peek" | "peek-side" | "peek-center";

/** The way a click on a link asks to open it: Ctrl or Cmd for a tab, with Alt
 * for the pane to the right, Shift for the side stack, Alt for a split; the
 * middle button for a tab. */
export function linkHowOf(event: { button?: number; ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }): LinkHow {
  if (event.button === 1) return "tab";
  if ((event.ctrlKey || event.metaKey) && event.altKey) return "right";
  if (event.ctrlKey || event.metaKey) return "tab";
  if (event.shiftKey) return "stack";
  if (event.altKey) return "split";
  return "here";
}

/** Where a link goes: a page, pages to choose from, or none. */
export type LinkFound = { page: PageLink } | { choices: PageLink[] } | null;

/** The slide of a deck that a page shows first (`![[talk.deck#slide]]`), by its id. */
export interface DeckSlide {
  /** The first one of the deck when null. */
  id: string | null;
  /** Writes another into the page, or none; false when the page cannot be written in. */
  choose(id: string | null): boolean;
}

export interface LinkProvider {
  /** Every page a link can point at, in the order the menu offers them. */
  pages(): PageLink[];
  /** Where a link to `target` (a title or a path) goes from this page.
   * Without it, the first page with that title. */
  find?(target: string): LinkFound;
  /** A link's text for `page` from this page: its title, or `path|Title`
   * when the title alone would not find it. */
  linkText?(page: PageLink): string;
  /** Follows a link to `target` (a title or a path); `how` says where (a
   * new tab, a split, the side stack), from the click's modifier keys;
   * with `heading`, to that heading. An empty target is this page. */
  open(target: string, how?: LinkHow, heading?: string): void;
  /** The headings of `page`, for `[[Title#`: null while they are read,
   * and `then` is called once they are. */
  headings?(page: PageLink, then: () => void): readonly string[] | null;
  /** The blocks of `page`, for `[[Title#^`: "own" for the page being written, null while they are read, and `then` is called once they are. */
  blocks?(page: PageLink, then: () => void): PageBlockList | "own" | null;
  /** Gives the block on `line` of a saved page a name and resolves to it; null when that was refused, which the host says. */
  nameBlock?(page: PageLink, base: string, line: number): Promise<string | null>;
  /** The first words of the block called `name` on the page `target` names, when they are known already; nothing is read for them. */
  blockWords?(target: string, name: string): string | null;
  /** Copies a link to the block of this page called `name`. */
  copyBlock?(name: string): void;
  /** Creates a page called `title`, and opens it when `open` is set;
   * resolves to the page, or null when it was not made. */
  create?(title: string, open?: boolean): Promise<PageLink | null> | void;
  /** Copies a `kasten:` link to a heading of this page, the `nth` one with
   * that text (from 1), for "Copy link to this location". */
  copyLocation?(heading: { text: string; nth: number }): void;
  /** Opens this page's AI panel with a block as its context (the block menu's "Ask AI"): the block's words, and the heading above it. */
  askAbout?(block: { text: string; heading?: string }): void;
  /** Follows a Markdown link to a vault file, such as a PDF at a page
   * (`../sources/x.pdf#page=3`), `href` as written in the page; false when
   * it is no file the workspace opens. */
  openFile?(href: string, how?: LinkHow): boolean;
  /** A page to show inside this one (`![[Title]]`): null when there is none.
   * `stamp` changes when the page does, so an embed reloads only then. */
  embed?(target: string): EmbedSource | null;
  /** Whiteboards a page can show (`![[path/board.canvas]]`), newest first. */
  boards?(): BoardLink[];
  /** Makes a whiteboard called `title` beside this page (in its project);
   * resolves to its path, or null when it was refused. */
  createBoard?(title: string): Promise<string | null>;
  /** Draws the whiteboard at `path` into `host`, live, and returns how to
   * take it away again. `embedded` keeps its bars hidden until it is used. */
  mountBoard?(host: HTMLElement, path: string, options?: { embedded?: boolean }): () => void;
  /** Opens the whiteboard at `path`. */
  openBoard?(path: string, how?: LinkHow): void;
  /** Slide decks a page can show (`![[path/talk.deck]]`), newest first. */
  decks?(): DeckLink[];
  /** Makes a deck called `title` beside this page (in its project);
   * resolves to its path, or null when it was refused. */
  createDeck?(title: string): Promise<string | null>;
  /** Draws the deck at `path` into `host`, slide by slide, and returns how
   * to take it away again. */
  mountDeck?(host: HTMLElement, path: string, slide?: DeckSlide): () => void;
  /** Opens the deck at `path`. */
  openDeck?(path: string, how?: LinkHow): void;
  /** Diagrams a page can show (`![[Flow.drawio]]`), newest first. */
  diagrams?(): DiagramLink[];
  /** Makes a diagram called `title` beside this page (in its project) and opens its editor;
   * resolves to its path, or null when it was refused. */
  createDiagram?(title: string): Promise<string | null>;
  /** Draws the picture of the diagram at `path` into `host`, with its toolbar, and returns how to take it away. */
  mountDiagram?(host: HTMLElement, path: string): () => void;
  /** Opens the diagram at `path` in a tab (or as `how` says). */
  openDiagram?(path: string, how?: LinkHow): void;
  /** Draws the animation at `path` into `host`, alive, with its small bar; returns how to take it away. */
  mountAnimation?(host: HTMLElement, path: string, how?: AnimationMount): () => void;
  /** Draws the smart page `spec` names into `host`, live (`![[Conference tracker]]`, or one named view of it with `#deadlines`), and returns how to take it away. */
  mountSmart?(host: HTMLElement, spec: SmartBlockSpec): () => void;
  /** Why no smart page can be made on this page now, with what turns them on; null when they are on. */
  smartOff?(): SmartOff | null;
  /** The starters and the person's own templates for a new smart page: those known now, and `then` is called once there are more. */
  smartStarters?(then: () => void): readonly SmartStarter[];
  /** The smart pages of the vault, the last changed first, read as `smartStarters` is. */
  smartPages?(then: () => void): readonly SmartPageLink[];
  /** Makes a smart page from the starter with this id beside this page (in its project); null when it was refused, which has been said. */
  createSmart?(starter: string): Promise<SmartEmbed | null>;
  /** Opens the gallery of blocks for a spot in this page; `closed` is called as it closes, before a pick is placed. */
  blockGallery?(spot: BlockSpot, closed: () => void): void;
  /** Starts a chat that makes a smart page of what this page is about. */
  askSmart?(): void;
  /** Draws a widget of the page into `host`, live; without it the editor shows its text. */
  mountWidget?(host: HTMLElement, spec: WidgetSpec): MountedWidget;
  /** Whether a model can be asked for a block here ("/ask for a block"). */
  canAskForBlock?(): boolean;
  /** Draws the box that asks a model for a block into `host`; returns how to take it away. */
  mountAskBlock?(host: HTMLElement, spec: AskBlockSpec): () => void;
  /** Shows the Open menu at a right-click on a link to the vault file at
   * `path`; true when it did (it has taken the click, so the browser's own
   * menu stays away). `select` picks the link, or lets go of it, to do
   * something with several: only a link that can be picked has it. */
  openMenu?(event: MouseEvent, path: string, select?: { picked: boolean; run(): void }): boolean;
  /** The title of the web page at `url`, read when a pasted link is turned
   * into a bookmark or a mention; null when it could not be read. */
  webTitle?(url: string): Promise<string | null>;
  /** What a `kasten:` address pasted into the page reads as: the name of the place it goes to. Null when it goes nowhere. */
  placeName?(href: string): string | null;
  /** The people the `@` menu lists first: pages tagged `person` or `people`. */
  people?(): PageLink[];
  /** The day weeks start on, for `@next week`: 1 Monday, 0 Sunday, 6 Saturday. */
  weekStart?(): number;
  /** Tag databases a page can show (`![[tags/paper.yaml]]`). */
  databases?(): DatabaseLink[];
  /** Draws the tag database `tag` into `host`, on its view called `view`
   * (else its first), live; returns how to take it away. */
  mountDatabase?(host: HTMLElement, tag: string, view: string): () => void;
  /** Opens the tag database `tag`. */
  openDatabase?(tag: string, how?: LinkHow): void;
  /** Makes a tag database from a typed name, its first view a `view`;
   * resolves to its YAML path and that view's name, or null. */
  createDatabase?(name: string, view: TagViewKind): Promise<{ path: string; view: string } | null>;
  /** The name of `tag`'s first view of kind `view`, one added when it has
   * none; null when that was refused. */
  viewOf?(tag: string, view: TagViewKind): Promise<string | null>;
  /** Draws a view of picked pages (a list of links in the page, as `api` has it) into `host`, live, and returns how to take it away. */
  mountPagesView?(host: HTMLElement, api: PagesViewApi): () => void;
  /** The views of the project this page is in, and on the page that is Home the parts of Home; none for any other page. */
  projectViews?(): ProjectViewLink[];
  /** Whether that link shows a part of Home, which has its name in it, and not a view of a project. */
  isHomePart?(project: string, name: string): boolean;
  /** Draws the view called `name` into `host`, live, of the project that the link target `project` means ("" for the page's own); returns how to take it away. */
  mountProjectView?(host: HTMLElement, project: string, name: string): () => void;
  /** Opens that view in its project. */
  openProjectView?(project: string, name: string, how?: LinkHow): void;
  /** Columns were made in this page: the page may offer them more room. */
  madeColumns?(): void;
  /** Copies `text` to the clipboard and tells the person `done` ("Copied the table as CSV"). */
  copyText?(text: string, done: string): void;
  /** Turns a table into a tag database: the tag with its properties, a note per
   * row, and the table in the saved page written again as the embed of the
   * database, all one commit that one Undo takes back. `spot` says which table of
   * the page it is. The host writes the page itself (after saving what was typed)
   * and shows the saved page again, so the editor changes nothing on success.
   * Resolves to the database file and its view, or to one sentence saying why not
   * (nothing is changed then). Without it the block menu offers nothing. */
  turnTableIntoDatabase?(plan: DatabasePlan, spot: TableSpot): Promise<{ path: string; view: string } | { error: string }>;
  /** Moves blocks of this page to a new page (`new`) or to one the person chooses, with a link in their place: one commit that one Undo
   * takes back. The host does it all, as for a table: it saves what was typed, has the core write both pages, shows the saved page again
   * and says what was done or why not. Without it the block menu offers nothing. */
  moveBlocks?(blocks: PickedBlocks, to: "new" | "choose"): Promise<void> | void;
}

/** A block a link can go to. */
export interface BlockChoice {
  /** The line it starts on in the page's body, from 0. */
  line: number;
  name: string | null;
  words: string;
}

export interface PageBlockList {
  /** The version of the page they were read in. */
  base: string;
  blocks: readonly BlockChoice[];
}

/** Blocks picked in the editor, to be moved. */
export interface PickedBlocks {
  /** What a new page of them is called. */
  title: string;
  count: number;
  /** The lines they stand on in `body`, the page as saved, or the sentence saying why they cannot be told. */
  lines(body: string): { lines: BlockLines } | { error: string };
}

/** A view of picked pages in the page, for what draws it: its text (features/pages-view/form.ts) and how to change it. */
export interface PagesViewApi {
  /** The block's text now. */
  source(): string;
  /** Calls `listener` whenever the text changes, by whatever changed it. */
  subscribe(listener: () => void): () => void;
  /** Whether the page can be written in now. */
  editable(): boolean;
  /** False once the page was closed or drawn anew: this block is gone then. */
  open(): boolean;
  /** Changes the text as one step of the page's undo; false when the page cannot be written in, or the block is gone. */
  change(edit: (source: string) => string): boolean;
  /** Just made by hand and still empty: it asks which pages go in. */
  fresh: boolean;
}

/** A view of a project a page can show (`![[Trip#view:Board]]`), or a part of Home, as the slash menu offers it. */
export interface ProjectViewLink {
  /** The inside of the link to it from this page. */
  value: string;
  label: string;
  icon: string;
  description: string;
  keywords: string[];
  /** A part of Home, on the page that is Home. */
  home?: boolean;
}

/** What a widget opens with: its settings, the box to change it by asking, or its lines as text. */
export type WidgetOpen = "settings" | "ask" | "text";

/** A widget of the page, as its block has it now, and how it is changed. */
export interface WidgetSpec {
  /** The block's lines. */
  source: string;
  editable: boolean;
  /** The page whose widget it is, when that is another than the editor's (a page shown inside this one). */
  path?: string;
  /** Set once, when something is to open. */
  open?: WidgetOpen;
  /** The page's Markdown as it is now. */
  body(): string;
  /** Writes the block's new lines; `gather` joins quick changes into one step for Undo. */
  write(source: string, gather?: boolean): void;
  /** Takes the block out of the page. */
  remove(): void;
  /** Gives the keys back to the page, with the block picked. */
  leave(): void;
}

/** The place a block is asked for in, and what becomes of it. */
export interface AskBlockSpec {
  /** The page's words before and after the caret. */
  before: string;
  after: string;
  body(): string;
  /** Puts the block's lines in the page, at the caret. */
  take(source: string): void;
  close(): void;
}

export interface MountedWidget {
  /** Shows the widget as it is now. */
  show(spec: WidgetSpec): void;
  unmount(): void;
}

export interface DatabaseLink {
  /** The tag, as its schema names it. */
  tag: string;
  /** Its YAML file, such as `tags/paper.yaml`. */
  path: string;
  /** How many notes carry it. */
  count: number;
  /** For a page in a project, when the tag has a view that shows only what is
   * filed in a project (its `This project`): that view's name, and how many of
   * this project's notes carry the tag. */
  inThisProject?: { view: string; count: number };
}

/** A tag from a database's typed name: "Reading list" is `reading-list`. */
export function tagFrom(name: string): string | null {
  const tag = name
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\p{L}\p{N}_\-/]/gu, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  return tag || null;
}

/** Whether a link names a tag database: a YAML file under `tags/`. */
export const isDatabaseTarget = (target: string) => /^tags\/[^/]+\.ya?ml$/i.test(target.trim());

/** The database a link names, by its file (or its tag, from the file's name). */
export function findDatabase(databases: readonly DatabaseLink[], target: string): DatabaseLink | undefined {
  const wanted = target.trim().toLowerCase();
  const stem = wanted.replace(/^tags\//, "").replace(/\.ya?ml$/, "");
  return databases.find((d) => d.path.toLowerCase() === wanted) ?? databases.find((d) => d.tag.toLowerCase() === stem);
}

export interface BoardLink {
  path: string;
  title: string;
  /** Where it lives, such as its project. */
  hint?: string;
}

/** Whether a link names a whiteboard: its target is a `.canvas` file. */
export const isBoardTarget = (target: string) => /\.canvas$/i.test(target.trim());

/** The board a link names: by its path, else its file name, else its title. */
export function findBoard(boards: readonly BoardLink[], target: string): BoardLink | undefined {
  const wanted = target.trim();
  const lower = wanted.toLowerCase();
  const title = lower.replace(/\.canvas$/, "");
  return (
    boards.find((b) => b.path === wanted) ??
    boards.find((b) => b.path.toLowerCase().endsWith(`/${lower}`) || b.path.toLowerCase() === lower) ??
    boards.find((b) => b.title.toLowerCase() === title)
  );
}

export interface DeckLink {
  path: string;
  title: string;
  /** Where it lives, such as its project. */
  hint?: string;
}

/** Whether a link names a slide deck: its target is a `.deck` file. */
export const isDeckTarget = (target: string) => /\.deck$/i.test(target.trim());

/** The deck a link names: by its path, else its file name, else its title. */
export function findDeck(decks: readonly DeckLink[], target: string): DeckLink | undefined {
  const wanted = target.trim();
  const lower = wanted.toLowerCase();
  const title = lower.replace(/\.deck$/, "");
  return (
    decks.find((d) => d.path === wanted) ??
    decks.find((d) => d.path.toLowerCase().endsWith(`/${lower}`) || d.path.toLowerCase() === lower) ??
    decks.find((d) => d.title.toLowerCase() === title)
  );
}

export interface DiagramLink {
  path: string;
  title: string;
  /** Where it lives, such as its project. */
  hint?: string;
}

/** Whether a link names a diagram: its target is a `.drawio` file (or the picture beside it, `.drawio.svg`). */
export const isDiagramTarget = (target: string) => /\.drawio(?:\.svg)?$/i.test(target.trim());

/** The diagram a link names: by its path, else its file name, else its title. */
export function findDiagram(diagrams: readonly DiagramLink[], target: string): DiagramLink | undefined {
  const wanted = target.trim().replace(/\.svg$/i, "");
  const lower = wanted.toLowerCase();
  const title = lower.replace(/\.drawio$/, "");
  return (
    diagrams.find((d) => d.path === wanted) ??
    diagrams.find((d) => d.path.toLowerCase().endsWith(`/${lower}`) || d.path.toLowerCase() === lower) ??
    diagrams.find((d) => d.title.toLowerCase() === title)
  );
}

/** Extensions that make a link's target a file rather than a page title, so a
 * link to one that is not there never offers to make a page of that name
 * (`Node.js` and `v2.0` stay titles). */
const FILE_EXTENSIONS = new Set([
  ...["deck", "canvas", "drawio", "yaml", "yml", "json", "csv", "tsv", "bib", "txt", "xml", "html", "ics"],
  ...["tex", "sty", "cls", "bst"],
  ...["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "heic", "ico"],
  ...["mp3", "wav", "m4a", "ogg", "flac", "mp4", "mov", "webm", "mkv", "avi"],
  ...["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "epub", "zip", "tar", "gz", "7z"],
]);

/** Whether a link's target names a file (by its extension), not a page. */
export function isFileTarget(target: string): boolean {
  const extension = /\.([A-Za-z0-9]{1,6})$/.exec(target.trim())?.[1];
  return extension !== undefined && FILE_EXTENSIONS.has(extension.toLowerCase());
}

/** What the place an animation stands in can do with it; an embed of another page gives none of it. */
export interface AnimationMount {
  /** Rows for the menu of its bar, such as its caption. */
  actions?: { label: string; onSelect(): void }[];
  /** Takes it out of the page; its file stays. */
  onRemove?(): void;
  /** Escape was pressed in the living picture: the page has the keys again. */
  onLeave?(): void;
}

export interface EmbedSource {
  stamp: string;
  load(): Promise<EmbeddedPage>;
}

/** Smart pages are off here: one sentence, what the button says, and what turns them on (false when that did not work, which has been said). */
export interface SmartOff {
  text: string;
  label: string;
  open(): Promise<boolean>;
}

export interface SmartStarter {
  id: string;
  name: string;
  summary: string;
  /** The name of one of the app's icons. */
  icon: string;
  /** More words that find it. */
  words: string;
}

export interface SmartPageLink {
  /** What stands in its embed, from this page. */
  embed: string;
  title: string;
  /** Where it lives, such as its project. */
  hint?: string;
}

/** Something just made to be shown in the page. */
export interface SmartEmbed {
  /** What stands between `![[` and `]]`. */
  embed: string;
  /** Told once it stands in the page, with how to take it out again (false when this editor has gone); null when there was no place left for it. */
  placed(takeOut: (() => boolean) | null): void;
}

/** A spot in the page that a pick of the gallery goes to. */
export interface BlockSpot {
  insert(embed: string): void;
  insertMade(made: Promise<SmartEmbed | null>, waiting: string): void;
}

/** A smart page shown as a block: its path and id, and the view asked for. */
export interface SmartBlockSpec {
  path: string;
  id: string;
  title: string;
  /** The named view (`![[Page#deadlines]]`), or "" for the page's own. */
  view: string;
}

export interface EmbeddedPage {
  /** Its vault path, for the widgets in it. */
  path?: string;
  title: string;
  icon?: string;
  /** Set when the page is a smart page: it is drawn as its live view, not as its Markdown. */
  smart?: { path: string; id: string };
  /** The page's body: Markdown without its frontmatter. */
  markdown: string;
  /** Where the window loads a picture the page links to, as written in it. */
  url(src: string): string;
  /** The vault path of a file the page links to; null for the web. */
  fileOf?(src: string): string | null;
}

export const NO_LINKS: LinkProvider = { pages: () => [], open: () => {} };

export const linkProviderCtx = $ctx<LinkProvider, "kastenLinks">(NO_LINKS, "kastenLinks");

/** The editor's link provider; none while the editor is being torn down. */
export function linksOf(ctx: Ctx): LinkProvider {
  try {
    return ctx.get(linkProviderCtx.key);
  } catch {
    return NO_LINKS;
  }
}

export interface WikiTarget {
  /** The page title the link points at. */
  title: string;
  heading: string;
  alias: string;
}

/** Splits `Title#Heading|alias` into its parts. */
export function parseWikiTarget(value: string): WikiTarget {
  const bar = value.indexOf("|");
  // In a table the bar before the alias is written `\|`.
  const target = bar < 0 ? value : value.slice(0, bar).replace(/\\$/, "");
  const alias = bar < 0 ? "" : value.slice(bar + 1);
  const hash = target.indexOf("#");
  return {
    title: (hash < 0 ? target : target.slice(0, hash)).trim(),
    heading: hash < 0 ? "" : target.slice(hash + 1).trim(),
    alias: alias.trim(),
  };
}

/** The page a title names, ignoring case, or undefined. */
export function findPage(pages: PageLink[], title: string): PageLink | undefined {
  const wanted = title.trim().toLowerCase();
  return pages.find((page) => page.title.trim().toLowerCase() === wanted);
}

/** Where a link to `target` goes, as the provider says, else the first
 * page with that title. */
export function findLink(links: LinkProvider, target: string): LinkFound {
  if (links.find) return links.find(target);
  const page = findPage(links.pages(), target);
  return page ? { page } : null;
}

/** The one page a link goes to, if it goes to one. */
export const foundPage = (found: LinkFound): PageLink | undefined => (found && "page" in found ? found.page : undefined);

/** A link's value with its target made `text` (`Title` or `path|Title`),
 * keeping its heading, and its alias unless that only repeated a title. */
export function retarget(value: string, text: string, oldTitle?: string): string {
  const was = parseWikiTarget(value);
  const bar = text.indexOf("|");
  const target = bar < 0 ? text : text.slice(0, bar);
  const shown = bar < 0 ? "" : text.slice(bar + 1);
  const ownAlias = was.alias && was.alias.toLowerCase() !== (oldTitle ?? was.title).trim().toLowerCase() ? was.alias : "";
  const alias = ownAlias || shown;
  return `${target}${was.heading ? `#${was.heading}` : ""}${alias ? `|${alias}` : ""}`;
}
