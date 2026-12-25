// A view of a project shown inside a page: `![[Trip#view:Board]]` on a line of
// its own is the Board of Trip, `![[#view:Board]]` that of the project this
// page is in. The window draws the view live (LinkProvider.mountProjectView): what is
// changed in it is the project's own. The Markdown stays the link.

import "./project-view-embed.css";

import type { Ctx } from "@milkdown/kit/ctx";

import { linksOf, parseWikiTarget } from "../links";
import { viewInHeading } from "../project-view";
import { el, withGlyph } from "../ui/dom";
import { freshHost } from "./embed-host";
import { embedTool } from "./embed-tools";

const ICONS: Record<string, string> = { tasks: "icon:tasks", board: "icon:kanban", timeline: "icon:calendar-days", pages: "icon:page" };

/** Whether a link names a project's view, not a page or a heading. */
export const isProjectViewTarget = (value: string): boolean => viewInHeading(parseWikiTarget(value).heading) !== null;

export class ProjectViewEmbed {
  private readonly body = el("div", "kasten-project-embed-body");
  private readonly icon = el("span", "kasten-embed-icon");
  private readonly title = el("span", "kasten-embed-title");
  private mounted: { key: string; unmount: () => void } | null = null;
  private shown = { project: "", name: "" };

  constructor(
    private readonly dom: HTMLElement,
    private readonly ctx: Ctx,
  ) {
    const open = embedTool("kasten-board-embed-open", "icon:arrow-up-right", "Open view", "Open the view in its project (Ctrl+click for a new tab)");
    const go = (how: "here" | "tab") => linksOf(this.ctx).openProjectView?.(this.shown.project, this.shown.name, how);
    open.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      go(event.ctrlKey || event.metaKey || event.button === 1 ? "tab" : "here");
    });
    // The keyboard presses the button: Enter and Space arrive as a click that no mouse press came before.
    open.addEventListener("click", (event) => {
      if (event.detail === 0) go(event.ctrlKey || event.metaKey ? "tab" : "here");
    });
    const head = el("span", "kasten-embed-head");
    head.append(this.icon, this.title, open);
    this.dom.replaceChildren(head, this.body);
  }

  /** Whether an event belongs to the view, so the page leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return target instanceof Node && (this.body.contains(target) || this.dom.querySelector(".kasten-board-embed-open")?.contains(target) === true);
  }

  render(value: string): void {
    const target = parseWikiTarget(value);
    const name = viewInHeading(target.heading) ?? "";
    const links = linksOf(this.ctx);
    this.shown = { project: target.title, name };
    this.icon.replaceChildren();
    withGlyph(this.icon, ICONS[name.toLowerCase()] ?? "icon:table", 16);
    // The view's name says it on a page of the project itself; elsewhere the project's name stands before it.
    const own = links.projectViews?.()[0]?.value;
    const here = !target.title || (own !== undefined && parseWikiTarget(own).title.toLowerCase() === target.title.toLowerCase());
    this.title.textContent = here ? name : `${target.alias || target.title} › ${name}`;
    if (!links.mountProjectView) {
      this.unmount();
      this.body.replaceChildren(el("p", "kasten-embed-note", { textContent: "A project's views show here in the app." }));
      return;
    }
    const key = `${target.title}\u0000${name}`;
    if (this.mounted?.key === key) return;
    this.unmount();
    this.mounted = { key, unmount: links.mountProjectView(freshHost(this.body), target.title, name) };
  }

  destroy(): void {
    this.unmount();
  }

  private unmount(): void {
    const mounted = this.mounted;
    this.mounted = null;
    if (mounted) queueMicrotask(mounted.unmount);
  }
}
