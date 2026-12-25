// What the link card can do with a web address beyond opening it: show it in the page preview, open it in a tab of the host's app, open
// it in the person's own browser; and how it names and follows a link to a slide or a page. Each is there only where the host has the means; the right-click menu and the Preview button read it.

import { followLink, kindOfLink, nameOfPath, openInWindow } from "../../pages/follow.ts";
import { parsePageLink } from "../../pages/links.ts";
import { editorWays } from "../../pages/useLinks.ts";
import { slideTitle } from "../dialogs/slide-title.ts";
import { previewOf } from "../preview/preview-store.ts";
import type { EditorSession } from "../session/session.ts";
import type { PreviewMode } from "../web-preview-host.ts";

export interface LinkActions {
  /** Shows the page in the preview, in the way named (the peek beside the slide when none is). */
  preview?(address: string, way?: PreviewMode): void;
  tab?(address: string): void;
  browser(address: string): void;
  /** What a link to a slide of the deck or to a page of the host is called, in words; null for any other address. */
  name?(href: string): string | null;
  /** Goes to that slide, or opens that page beside the deck. */
  follow?(href: string): void;
}

/** "Slide 3: Results" or a page's name, for a link that is no address a person would know. */
function nameOf(session: EditorSession, href: string): string | null {
  const kind = kindOfLink(href);
  if (kind === "page") {
    const page = parsePageLink(href);
    return page ? `${nameOfPath(page.path)}${page.section ? `, at ${page.section}` : ""}` : null;
  }
  if (kind !== "slide") return null;
  const at = session.deck.slides.findIndex((slide) => slide.id === href.slice("slide:".length).trim());
  const slide = session.deck.slides[at];
  return slide ? `Slide ${at + 1}: ${slideTitle(slide)}` : "A slide that is no longer in the deck";
}

export function linkActions(session: EditorSession): LinkActions {
  const { host } = session;
  return {
    ...(host.webPreview ? { preview: (address: string, way?: PreviewMode) => previewOf(session).open(address, way) } : {}),
    ...(host.openInTab ? { tab: (address: string) => host.openInTab?.(address) } : {}),
    name: (href) => nameOf(session, href),
    follow: (href) => void followLink(href, editorWays(session)),
    browser: (address) => (host.openUrl ? host.openUrl(address) : openInWindow(address)),
  };
}
