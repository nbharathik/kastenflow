// A tag database shown inside a page, as Notion's inline databases are:
// `![[tags/paper.yaml]]` on a line of its own, `![[tags/paper.yaml#Board]]`
// for one of its views. The window draws the database's views
// live (LinkProvider.mountDatabase): edits in its table or board are the
// notes' own. The Markdown stays the link.

import type { Ctx } from "@milkdown/kit/ctx";

import { findDatabase, linksOf, parseWikiTarget } from "../links";
import { el } from "../ui/dom";
import { freshHost } from "./embed-host";
import { LiveName } from "./live-name";

export class DatabaseEmbed {
  private readonly body = el("div", "kasten-db-embed-body");
  private readonly name = new LiveName((how) => {
    if (this.tag) linksOf(this.ctx).openDatabase?.(this.tag, how);
  });
  private mounted: { key: string; unmount: () => void } | null = null;
  private tag: string | null = null;

  constructor(
    dom: HTMLElement,
    private readonly ctx: Ctx,
  ) {
    dom.replaceChildren(this.name.dom, this.body);
  }

  /** Whether an event belongs to the database, so the page leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return this.name.owns(target) || (target instanceof Node && this.body.contains(target));
  }

  render(value: string): void {
    const target = parseWikiTarget(value);
    const links = linksOf(this.ctx);
    const found = findDatabase(links.databases?.() ?? [], target.title);
    this.tag = found?.tag ?? null;
    // Which of its views it shows, the open tab under it says.
    this.name.show("icon:database", found ? `#${found.tag}` : target.title, found ? `Open the database #${found.tag}` : null);
    if (!found || !links.mountDatabase) {
      this.unmount();
      this.body.replaceChildren(el("p", "kasten-embed-note", { textContent: found ? "Databases show here in the app." : `No tag database “${target.title}”.` }));
      return;
    }
    const key = `${found.tag}\u0000${target.heading}`;
    if (this.mounted?.key === key) return;
    this.unmount();
    this.mounted = { key, unmount: links.mountDatabase(freshHost(this.body), found.tag, target.heading) };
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
