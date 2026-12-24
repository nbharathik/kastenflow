// The links of a talk's slides: to another slide, to a page of the host (a calm panel at the side, which Esc puts away), or out to the
// web (a page over the slide, which Esc steps back out of; or the person's own browser where the host has no preview). It gives the show
// how to follow one, what a right-click on one opens, and what is open now, to be drawn over the slides.

import type { Deck } from "@kasten-slides/wasm";
import type { RevealApi } from "reveal.js";
import { type JSX, type KeyboardEvent, type MouseEvent, type RefObject, useCallback, useMemo, useState } from "react";

import type { PreviewMode } from "../editor/web-preview-host.ts";
import { type Anchor, anchorOf, pointAnchor } from "../editor/ui/Popover.tsx";
import type { PageAccess } from "../embed/usePageText.ts";
import { type LinkWays, followLink, kindOfLink, linkAt, openInWindow } from "../pages/follow.ts";
import { type LinkChoice, LinkMenu, copyLink, isWebPage } from "./link-menu.tsx";
import { PagePanel } from "./PagePanel.tsx";
import type { Plan } from "./plan.ts";
import { readPreviewMode, writePreviewMode } from "./preview-mode.ts";
import { WebPreviewPanel } from "./WebPreviewPanel.tsx";

/** The place of a slide by its number among the slides shown; the nearest one for a number there is none of. */
export function locator(plan: Plan): (number: number) => [number, number] | null {
  const bySlide = new Map(plan.columns.flatMap((column, h) => column.slides.map((slide, v) => [plan.numbers.get(slide.id) ?? 0, [h, v] as [number, number]] as const)));
  return (number) => bySlide.get(Math.min(Math.max(Math.trunc(number) || 1, 1), plan.count)) ?? null;
}

export interface ShowLinks {
  /** Follows an address of the slides; returns whether there was a way to. */
  follow(href: string): boolean;
  /** What the stage hears. */
  on: { onClick(event: MouseEvent): void; onContextMenu(event: MouseEvent): void; onKeyDownCapture(event: KeyboardEvent): void };
  /** The page, the web page or the menu that is open. */
  open: JSX.Element;
}

export function useShowLinks({ deck, plan, reveal, pages, stage }: { deck: Deck; plan: Plan; reveal: RevealApi | null; pages: Partial<PageAccess> | undefined; stage: RefObject<HTMLElement | null> }): ShowLinks {
  const [panel, setPanel] = useState<{ path: string; section: string | null } | null>(null);
  // The page being previewed, and how it was last asked to sit (`n` counts the asks that named a way, so the panel can follow them).
  const [preview, setPreview] = useState<{ url: string; mode: PreviewMode; n: number } | null>(null);
  const [linkMenu, setLinkMenu] = useState<{ url: string; anchor: Anchor } | null>(null);
  const openOutside = useCallback((address: string) => (pages?.openUrl ? pages.openUrl(address) : openInWindow(address)), [pages]);
  const deckId = deck.id;
  const showPreview = useCallback(
    (address: string, mode?: PreviewMode) => {
      // One thing at the side at a time: the page panel gives way to the preview.
      setPanel(null);
      if (mode) writePreviewMode(deckId, mode);
      setPreview((now) => ({ url: address, mode: mode ?? now?.mode ?? readPreviewMode(deckId), n: (now?.n ?? 0) + (mode ? 1 : 0) }));
    },
    [deckId],
  );
  const ways = useMemo<LinkWays>(
    () => ({
      slide: (id) => {
        const number = plan.numbers.get(id);
        const at = number === undefined ? null : locator(plan)(number);
        if (at && reveal) reveal.slide(at[0], at[1]);
      },
      ...(pages?.pagePanel
        ? {
            page: (path: string, section: string | null) => {
              setPreview(null);
              setPanel({ path, section });
            },
          }
        : {}),
      // A web page opens over the slide; mail, phone and the like go out to the program that handles them.
      web: (address) => (pages?.webPreview && isWebPage(address) ? showPreview(address) : openOutside(address)),
    }),
    [plan, reveal, pages, openOutside, showPreview],
  );
  const choose = useCallback(
    (address: string, choice: LinkChoice) => {
      const way = { here: "center", side: "side", full: "full" } as const;
      if (choice === "here" || choice === "side" || choice === "full") {
        if (pages?.webPreview) showPreview(address, way[choice]);
        else openOutside(address);
      } else if (choice === "tab") (pages?.openInTab ?? openOutside)(address);
      else if (choice === "browser") openOutside(address);
      else copyLink(address);
    },
    [pages, showPreview, openOutside],
  );
  const follow = useCallback((href: string) => followLink(href, ways), [ways]);

  const taken = (event: MouseEvent | KeyboardEvent): void => {
    event.preventDefault();
    event.stopPropagation();
  };
  const on: ShowLinks["on"] = {
    onClick: (event) => {
      const href = linkAt(event.target);
      if (href && follow(href)) taken(event);
    },
    // A right-click on a link to a web page: the six choices, in a menu of the page (the system's is not the app's, and is not on during a show).
    onContextMenu: (event) => {
      const href = linkAt(event.target)?.trim();
      if (!href || !isWebPage(href) || kindOfLink(href) !== "web") return;
      taken(event);
      const from = event.target instanceof Element ? event.target.closest("[data-href], [data-link]") : null;
      // A key (the menu key, Shift+F10) sends the event with no pointer: the menu opens at the link.
      const anchor = event.clientX === 0 && event.clientY === 0 && from ? anchorOf(from) : pointAnchor(event.clientX, event.clientY);
      setLinkMenu({ url: href, anchor });
    },
    onKeyDownCapture: (event) => {
      if (event.key !== "Enter" || !(event.target instanceof Element)) return;
      const href = event.target.closest<HTMLElement>(".ks-text-link[data-href]")?.dataset.href;
      if (href && follow(href)) taken(event);
    },
  };

  const open = (
    <>
      {panel && pages?.pagePanel ? (
        <PagePanel
          Panel={pages.pagePanel}
          path={panel.path}
          section={panel.section}
          onClose={() => {
            setPanel(null);
            stage.current?.focus({ preventScroll: true });
          }}
        />
      ) : null}
      {preview && pages?.webPreview ? (
        <WebPreviewPanel
          host={pages.webPreview}
          url={preview.url}
          surface="show"
          initialMode={preview.mode}
          request={{ mode: preview.mode, n: preview.n }}
          onMode={(mode) => writePreviewMode(deckId, mode)}
          aspect={deck.size.w / deck.size.h}
          onClose={() => setPreview(null)}
          openExternally={openOutside}
          {...(pages.openInTab ? { openInTab: pages.openInTab } : {})}
          returnTo={() => stage.current}
        />
      ) : null}
      {linkMenu ? <LinkMenu anchor={linkMenu.anchor} previews={Boolean(pages?.webPreview)} tab={Boolean(pages?.openInTab)} onClose={() => setLinkMenu(null)} onChoose={(choice) => choose(linkMenu.url, choice)} /> : null}
    </>
  );
  return { follow, on, open };
}
