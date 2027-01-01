// A `[[link]]` as Notion shows a page mention: the page's icon and title,
// underlined, without brackets. A click opens the page; a link to a page
// that does not exist yet shows greyed and creates it; a link whose title
// several pages share, with nothing to pick one, asks which. A link to a file
// (a deck, a whiteboard) opens it and never makes a page. A
// link alone on its line, as /page makes for a sub-page, is a page block: a
// full-width row with the same icon and title, and nothing of the page's
// text, which may be private and would have to be read from its file. An
// embed on a line of its own (`![[Title]]`) shows the page itself
// (embed-view.ts), a whiteboard, a database or a deck.

import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import type { Decoration, EditorView, NodeView } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import { isDay, linkWords } from "../../../../lib/dates";
import { onNewDay } from "../../../../lib/use-today";
import { findLink, foundPage, isBoardTarget, isDatabaseTarget, isDeckTarget, isDiagramTarget, isFileTarget, linkHowOf, linksOf, parseWikiTarget, retarget, type PageLink } from "../links";
import type { Popover } from "../ui/popover";
import { el, withGlyph } from "../ui/dom";
import { isAlone } from "./alone";
import { findNamed, wordsOfBlock } from "./block-names";
import { BoardEmbed } from "./board-embed";
import { DatabaseEmbed } from "./database-embed";
import { DeckEmbed } from "./deck-embed";
import { DiagramEmbed } from "./diagram-embed";
import { closeCalendar, dayOfLink, drawDay, goToDay, onOpenDay, redateLink, toggleCalendar, undrawDay } from "./date-mention";
import { EmbedCard, redrawDays } from "./embed-view";
import { fileMention } from "./file-mention";
import { chooseLink } from "./link-chooser";
import { OPEN_LINK, type ClickKeys } from "./link-here";
import { isProjectViewTarget, ProjectViewEmbed } from "./project-view-embed";
import { viewInHeading } from "../project-view";
import { selectAt } from "../pick-links/plugin";
import { isTickable } from "../pick-links/tickable";
import { wikiLinkSchema } from "../wikilink";

/** Stops the watch that draws the days again when another begins; it runs while there are mentions. */
let stopDays: (() => void) | null = null;

/** Live mentions, so they can show pages created after they were drawn. */
const views = new Set<WikiLinkView>();

/** The pages that changed: their paths and titles. */
export interface MentionScope {
  paths: ReadonlySet<string>;
}

/** Redraws the mentions, e.g. after pages were created, renamed or trashed: every one, or with `scope` only
 * those of the pages named and of links that name no page yet (a mention of another page keeps what it shows,
 * and an embed of it is not read again). */
export function refreshMentions(scope?: MentionScope): void {
  for (const view of views) view.refresh(scope);
}

/** Whether an event came from an embedded page's header. */
const inHead = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest(".kasten-embed-head"));

class WikiLinkView implements NodeView {
  readonly dom: HTMLElement;
  private card: EmbedCard | null = null;
  private board: BoardEmbed | null = null;
  private database: DatabaseEmbed | null = null;
  private deck: DeckEmbed | null = null;
  private diagram: DiagramEmbed | null = null;
  private projectView: ProjectViewEmbed | null = null;
  private chooser: Popover | null = null;
  /** What the mention shows now; null while it shows nothing, or something in place. */
  private shown: string | null = null;

  constructor(
    private node: Node,
    private readonly ctx: Ctx,
    private aloneOnLine: boolean,
    private readonly view?: EditorView,
    private readonly getPos?: () => number | undefined,
    /** It is a checkbox now, while links are picked. */
    private tickable = false,
  ) {
    this.dom = el("span", "kasten-mention", { contentEditable: "false" });
    this.dom.addEventListener("mousedown", (event) => {
      // An embedded whiteboard, database, deck or diagram takes its own clicks.
      if (this.board?.owns(event.target) || this.database?.owns(event.target) || this.deck?.owns(event.target) || this.diagram?.owns(event.target) || this.projectView?.owns(event.target) || this.card?.owns(event.target)) return;
      // The middle button opens a new tab, as in a browser.
      if (event.button !== 0 && event.button !== 1) return;
      // A page, deck or diagram shown in place acts on a click (below): pressing it to
      // select its text or to drag its block opens nothing.
      if (this.projectView) return;
      if (this.card || this.deck || this.diagram) {
        if (inHead(event.target)) event.preventDefault();
        return;
      }
      event.preventDefault();
      this.follow(event);
    });
    // A page or deck shown in place opens from its header; a page not written
    // yet is made from a click anywhere on it, as it says.
    const clicked = (event: MouseEvent) => {
      if (!(this.card || this.deck || this.diagram) || (event.button !== 0 && event.button !== 1)) return;
      if (!inHead(event.target) && !(this.card && this.missing())) return;
      event.preventDefault();
      this.follow(event);
    };
    this.dom.addEventListener("click", clicked);
    this.dom.addEventListener("auxclick", clicked);
    // Alt+Enter with the cursor at the link, or the palette (open-link.ts).
    this.dom.addEventListener(OPEN_LINK, (event) => this.follow((event as CustomEvent<ClickKeys>).detail));
    // A right-click shows the Open menu for the file the link names; on a page
    // or deck shown in place, from its header only.
    this.dom.addEventListener("contextmenu", (event) => {
      if (this.dom.classList.contains("kasten-embed") && !inHead(event.target)) return;
      const path = this.vaultPath();
      const pos = this.getPos?.();
      const select = this.view && pos !== undefined ? selectAt(this.ctx, this.view, pos) : undefined;
      if (path && linksOf(this.ctx).openMenu?.(event, path, select)) event.preventDefault();
    });
    onOpenDay(this.dom, () => this.pickDay());
    this.render();
    views.add(this);
    stopDays ??= onNewDay(() => views.forEach((each) => each.newDay()));
  }

  /** The day the link is, when it shows as one. */
  private day(): string | null {
    return this.node.attrs.embed ? null : dayOfLink(String(this.node.attrs.value));
  }

  /** Another day has begun: "Tomorrow" is now "Today". */
  newDay(): void {
    if (isDay(parseWikiTarget(String(this.node.attrs.value)).title)) this.render();
    if (this.card) redrawDays(this.dom);
  }

  /** Opens the calendar on a day in a page that can be written; false for any other link. */
  private pickDay(): boolean {
    const [day, view, value] = [this.day(), this.view, String(this.node.attrs.value)];
    if (!day || !view?.editable) return false;
    toggleCalendar(this.dom, day, {
      pick: (next) => redateLink(view, this.getPos?.(), value, next),
      open: (how) => goToDay(linksOf(this.ctx), day, how),
      focus: () => view.focus(),
    });
    return true;
  }

  refresh(scope?: MentionScope): void {
    if (scope && !this.touchedBy(scope)) return;
    this.render();
  }

  /** Whether a change to the pages in `scope` can change what this link shows. */
  private touchedBy(scope: MentionScope): boolean {
    const { title } = parseWikiTarget(String(this.node.attrs.value));
    if (!title || scope.paths.has(title)) return true;
    const path = this.vaultPath();
    // A link that names nothing yet may now name the page that was made.
    return path === null || scope.paths.has(path);
  }

  destroy(): void {
    views.delete(this);
    closeCalendar(this.dom);
    if (views.size === 0) {
      stopDays?.();
      stopDays = null;
    }
    this.chooser?.close();
    this.board?.destroy();
    this.database?.destroy();
    this.deck?.destroy();
    this.diagram?.destroy();
    this.projectView?.destroy();
    // A smart page shown in place stops with its page.
    this.card?.reset();
  }

  update(node: Node, decorations: readonly Decoration[]): boolean {
    if (node.type !== this.node.type) return false;
    if (node.attrs.value !== this.node.attrs.value) closeCalendar(this.dom);
    this.node = node;
    this.aloneOnLine = isAlone(decorations);
    this.tickable = isTickable(decorations);
    this.render();
    return true;
  }

  stopEvent(event: Event): boolean {
    if (this.board?.owns(event.target) || this.database?.owns(event.target) || this.deck?.owns(event.target) || this.diagram?.owns(event.target) || this.projectView?.owns(event.target) || this.card?.owns(event.target)) return true;
    // A head's icon tool is a button the keyboard presses: the editor leaves its keys alone.
    if (event.type === "keydown" && event.target instanceof Element && event.target.closest(".kasten-embed-tool")) return true;
    return event.type === "mousedown" || event.type === "click";
  }

  ignoreMutation(): boolean {
    return true;
  }

  /** Opens the linked page: Ctrl or Cmd for a new tab, Shift for the side
   * stack, Alt for a split. */
  private follow(event: ClickKeys): void {
    const links = linksOf(this.ctx);
    const { title, heading } = parseWikiTarget(String(this.node.attrs.value));
    const how = linkHowOf(event);
    if (how === "here" && this.pickDay()) return;
    // A project's view opens in its project.
    const view = viewInHeading(heading);
    if (view && links.openProjectView) return links.openProjectView(title, view, how);
    // `[[#Heading]]` goes to a heading on this page.
    if (!title && heading) return links.open("", how, heading);
    // A file opens, or does nothing when it is not there; it never makes a page.
    if (isFileTarget(title)) return void fileMention(links, title)?.open(how);
    const go = (target: string) => (heading ? links.open(target, how, heading) : links.open(target, how));
    const found = findLink(links, title);
    if (found && "choices" in found) {
      this.chooser?.close();
      const relink = links.linkText && this.view ? (page: PageLink) => this.relink(page) : null;
      this.chooser = chooseLink(this.dom, found.choices, (page) => go(page.path ?? page.title), relink);
      return;
    }
    const page = foundPage(found);
    // A day needs no page: the journal shows it, and makes nothing by being looked at.
    if (page || !links.create || isDay(title)) go(page?.path ?? title);
    else void links.create(title, true);
  }

  /** The vault path of what the link names, when it names one thing. */
  private vaultPath(): string | null {
    const links = linksOf(this.ctx);
    const { title } = parseWikiTarget(String(this.node.attrs.value));
    if (isFileTarget(title)) return fileMention(links, title)?.path ?? null;
    return foundPage(findLink(links, title))?.path ?? null;
  }

  /** Whether the link goes to no page yet, which a click makes. A file is
   * never a page to make. */
  private missing(): boolean {
    const { title } = parseWikiTarget(String(this.node.attrs.value));
    return !isFileTarget(title) && findLink(linksOf(this.ctx), title) === null;
  }

  /** Makes the link name `page`, so it no longer asks. */
  private relink(page: PageLink): void {
    const text = linksOf(this.ctx).linkText?.(page);
    const pos = this.getPos?.();
    if (!text || pos === undefined || !this.view) return;
    const value = retarget(String(this.node.attrs.value), text, page.title);
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, value }));
  }

  /** Whether the link is alone on its line, where an embed shows the page
   * and a plain link is a page block (from `aloneLinks`). */
  private alone(): boolean {
    return this.aloneOnLine;
  }

  /** What the link shows: a whiteboard, a database, a deck or a page in
   * place, or a mention (a file that has no view of its own is one too). */
  /** Points the link at something else: one change of the page, taken back by one Undo. */
  private point(value: string): boolean {
    const pos = this.getPos?.();
    if (pos === undefined || !this.view?.editable) return false;
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, value }));
    return true;
  }

  private kind(value: string, embed: boolean): "board" | "database" | "deck" | "diagram" | "project" | "page" | "mention" {
    if (!embed || !this.alone()) return "mention";
    if (isProjectViewTarget(value)) return "project";
    const target = parseWikiTarget(value).title;
    if (isBoardTarget(target)) return "board";
    if (isDatabaseTarget(target)) return "database";
    if (isDeckTarget(target)) return "deck";
    // `![[x.drawio]]` is a diagram, never a page: it must not fall into the page embed.
    if (isDiagramTarget(target)) return "diagram";
    return isFileTarget(target) ? "mention" : "page";
  }

  /** A link to one block reads as its page and the block's first words, where they are at hand; never as the block's name. */
  private blockLabel(page: string, title: string, name: string): string {
    const own = title === "" && this.view ? findNamed(this.view.state.doc, name) : null;
    const words = own !== null ? wordsOfBlock(this.view!.state.doc.nodeAt(own)!) : title ? linksOf(this.ctx).blockWords?.(title, name) : null;
    const short = words && words.length > 48 ? `${words.slice(0, 48).trimEnd()}…` : words;
    return page ? (short ? `${page} › ${short}` : page) : short || "A block on this page";
  }

  private render(): void {
    const value = String(this.node.attrs.value);
    const embed = Boolean(this.node.attrs.embed);
    const kind = this.kind(value, embed);
    // Only after a day: a mention that shows the same as before is not drawn again, and would be left without its role and name.
    if (this.dom.classList.contains("is-day")) undrawDay(this.dom);
    // Whatever drew the link before goes away when it now shows another way.
    if (kind !== "board" && this.board) {
      this.board.destroy();
      this.board = null;
    }
    if (kind !== "database" && this.database) {
      this.database.destroy();
      this.database = null;
    }
    if (kind !== "deck" && this.deck) {
      this.deck.destroy();
      this.deck = null;
    }
    if (kind !== "diagram" && this.diagram) {
      this.diagram.destroy();
      this.diagram = null;
    }
    if (kind !== "project" && this.projectView) {
      this.projectView.destroy();
      this.projectView = null;
    }
    if (kind !== "page" && this.card) {
      this.card.reset();
      this.card = null;
    }
    if (kind !== "mention") {
      this.shown = null;
      this.dom.className = `kasten-embed${kind === "board" ? " kasten-board-embed" : kind === "database" ? " kasten-db-embed" : kind === "deck" ? " kasten-deck-embed" : kind === "diagram" ? " kasten-diagram-embed" : kind === "project" ? " kasten-project-embed" : parseWikiTarget(value).heading.startsWith("^") ? " is-one-block" : ""}`;
      this.dom.removeAttribute("aria-description");
      // What is shown in place has buttons and a name of its own.
      this.dom.removeAttribute("role");
      this.dom.removeAttribute("aria-label");
      this.dom.dataset.wikiLink = value;
    }
    if (kind === "board") {
      this.board ??= new BoardEmbed(this.dom, this.ctx);
      return this.board.render(value);
    }
    if (kind === "database") {
      this.database ??= new DatabaseEmbed(this.dom, this.ctx);
      return this.database.render(value);
    }
    if (kind === "deck") {
      this.deck ??= new DeckEmbed(this.dom, this.ctx, (next) => this.point(next));
      return this.deck.render(value);
    }
    if (kind === "diagram") {
      this.diagram ??= new DiagramEmbed(this.dom, this.ctx);
      return this.diagram.render(value);
    }
    if (kind === "project") {
      this.projectView ??= new ProjectViewEmbed(this.dom, this.ctx);
      return this.projectView.render(value);
    }
    if (kind === "page") {
      this.card ??= new EmbedCard(this.dom, this.ctx, this.view);
      return this.card.render(value);
    }
    const target = parseWikiTarget(value);
    const day = this.day();
    if (day) {
      this.shown = null;
      this.dom.dataset.wikiLink = value;
      return drawDay(this.dom, day, target.alias);
    }
    const file = fileMention(linksOf(this.ctx), target.title);
    const found = file ? (file.found ? { page: { title: file.title, icon: file.icon } } : null) : findLink(linksOf(this.ctx), target.title);
    const page = foundPage(found);
    const choices = found && "choices" in found ? found.choices : null;
    // A place on a day's page, or the day shown in place.
    const named = isDay(target.title) ? linkWords(target.title) : null;
    const shown = named ?? page?.title ?? choices?.[0]?.title ?? (file ? file.title : target.title);
    const label = target.alias || (target.heading.startsWith("^") ? this.blockLabel(shown, target.title, target.heading) : target.heading ? `${shown} › ${target.heading}` : shown);
    // `[[#Heading]]` and `[[#^name]]` go to a place on this page: there is nothing to make.
    const here = !target.title && target.heading !== "";
    const block = !embed && !file && !here && this.alone();
    const className = `kasten-mention${block ? " is-block" : ""}${found || named || here ? "" : " is-missing"}${choices ? " is-ambiguous" : ""}${embed ? " is-embed" : ""}`;
    // For screen readers, where a click does not just open what the link names. Nothing pops up over a link.
    const more = here || page || named ? "" : choices ? `${choices.length} pages are called ${shown}: click to choose one` : file ? `No file called ${target.title}` : `Create ${target.title}`;
    const glyph = embed ? "↪" : (page?.icon ?? (file ? file.icon : "icon:page"));
    // Links to pages not written yet are looked at again after every change to any page, thousands of them on a long page.
    const path = file?.path ?? page?.path ?? "";
    const role = this.tickable ? "checkbox" : "link";
    const now = JSON.stringify([className, more, value, glyph, label, path, role]);
    if (now === this.shown) return;
    this.shown = now;
    this.dom.className = className;
    if (more) this.dom.setAttribute("aria-description", more);
    else this.dom.removeAttribute("aria-description");
    this.dom.dataset.wikiLink = value;
    // Where it goes, for the open button that shows on it (shell/open-button).
    this.dom.dataset.linkPath = path;
    this.dom.setAttribute("role", role);
    this.dom.setAttribute("aria-label", label);
    const icon = withGlyph(el("span", "kasten-mention-icon"), glyph, block ? 18 : 15);
    const title = el("span", "kasten-mention-title", { textContent: label });
    if (!block) return void this.dom.replaceChildren(icon, title);
    const hint = found || named ? [] : [el("span", "kasten-page-block-hint", { textContent: "New page" })];
    this.dom.replaceChildren(icon, title, ...hint);
  }
}

export const wikiLinkView = $view(
  wikiLinkSchema.node,
  (ctx) => (node, view, getPos, decorations) => new WikiLinkView(node, ctx, isAlone(decorations), view, getPos, isTickable(decorations)),
);
