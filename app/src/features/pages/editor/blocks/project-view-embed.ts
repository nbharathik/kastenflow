// A view of a project shown inside a page: `![[Trip#view:Board]]` on a line of
// its own is the Board of Trip, `![[#view:Board]]` that of the project this
// page is in. `![[#view:Today]]` is a part of Home. The window draws it live
// (LinkProvider.mountProjectView): what is changed in it is the project's own,
// or Home's. The Markdown stays the link.

import type { Ctx } from "@milkdown/kit/ctx";

import { linksOf, parseWikiTarget } from "../links";
import { viewInHeading } from "../project-view";
import { el } from "../ui/dom";
import { freshHost } from "./embed-host";
import { LiveName } from "./live-name";

const ICONS: Record<string, string> = { tasks: "icon:tasks", board: "icon:kanban", timeline: "icon:calendar-days", pages: "icon:page" };

/** Whether a link names a project's view, not a page or a heading. */
export const isProjectViewTarget = (value: string): boolean => viewInHeading(parseWikiTarget(value).heading) !== null;

export class ProjectViewEmbed {
  private readonly body = el("div", "kasten-project-embed-body");
  private readonly name = new LiveName((how) => linksOf(this.ctx).openProjectView?.(this.shown.project, this.shown.name, how));
  private mounted: { key: string; unmount: () => void } | null = null;
  private shown = { project: "", name: "" };

  constructor(
    private readonly dom: HTMLElement,
    private readonly ctx: Ctx,
  ) {
    dom.replaceChildren(this.name.dom, this.body);
  }

  /** Whether an event belongs to the view, so the page leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return this.name.owns(target) || (target instanceof Node && this.body.contains(target));
  }

  render(value: string): void {
    const target = parseWikiTarget(value);
    const name = viewInHeading(target.heading) ?? "";
    const links = linksOf(this.ctx);
    this.shown = { project: target.title, name };
    // The view's name says it on a page of the project itself; elsewhere the project's name stands before it.
    const own = links.projectViews?.().find((view) => !view.home)?.value;
    const here = !target.title || (own !== undefined && parseWikiTarget(own).title.toLowerCase() === target.title.toLowerCase());
    const words = here ? name : `${target.alias || target.title} › ${name}`;
    this.name.show(ICONS[name.toLowerCase()] ?? "icon:table", words, `Open the view ${words}`);
    // A part of Home has its name in it, in the place it has on Home.
    const part = links.isHomePart?.(target.title, name) ?? false;
    this.name.dom.hidden = part;
    this.dom.classList.toggle("is-part", part);
    if (!links.mountProjectView) {
      this.unmount();
      this.body.replaceChildren(el("p", "kasten-embed-note", { textContent: `“${words}” shows here in the app.` }));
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
