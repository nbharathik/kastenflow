// A page only to read, in the page's own look, with what changed drawn in it.
// It has an editor of its own that can never be written in: it opens no page,
// saves nothing and keeps nothing. A new text goes into the same editor, so
// what was there stays until the new one is ready.

import "../pages/editor/styles/crepe.css";
import "@milkdown/crepe/theme/frame.css";
import "../pages/editor/styles/tokens.css";
import "../pages/editor/styles/notion.css";
import "../pages/editor/styles/mentions.css";
import "../pages/editor/styles/blocks.css";
import "../pages/editor/styles/menus.css";
import "../pages/editor/styles/tools.css";

import type { CrepeBuilder as Crepe } from "@milkdown/crepe/builder";
import { editorViewCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useEffect, useRef, useState } from "react";

import { createKastenCrepe } from "../pages/editor/crepe";
import type { FileProvider } from "../pages/editor/files";
import { forwardLinks } from "../pages/editor/forward-links";
import { linkHowOf, type LinkProvider } from "../pages/editor/links";
import { milkdownCodec } from "../pages/editor/milkdown-codec";
import { LOAD_META } from "../pages/editor/sections/key";
import { openNote } from "../pages/editor/session";
import { blocksOf } from "./blocks";
import { drawChanges, drawnChanges, showChange } from "./draw";
import { placesIn } from "./places";
import { textChanges, type TextChanges } from "./text-changes";

export interface ReadHandle {
  view: EditorView;
  next(): void;
  previous(): void;
  /** How many changes are drawn. */
  readonly count: number;
  /** Which of them is shown, from 0; -1 before the first. */
  readonly current: number;
  /** The Markdown of the block, or the list item, an element of the page stands in: of one that is gone, as it was. */
  blockAt(target: Element): { text: string } | null;
}

export interface ReadPageProps {
  body: string;
  /** Which page it is: another one starts at its first change again. */
  pageKey?: string;
  files?: FileProvider;
  links?: LinkProvider;
  /** The other version, to draw what changed; null draws the page alone. */
  against?: string | null;
  /** Whether `body` is the older or the newer of the two. */
  shows?: "before" | "after";
  /** Told when the page is drawn, again when the count or the current change is another, and null when it goes. */
  onReady?: (handle: ReadHandle | null) => void;
  /** What a screen reader calls the page. */
  label?: string;
}

/** What is drawn in an editor now. */
interface Shown {
  body: string;
  all: TextChanges | null;
  shows: "before" | "after";
}

/** Only a text that is loaded changes the document, whatever a button in it asks for. */
function lock(view: EditorView): void {
  // The editor's own library calls every page a field to write in.
  view.dom.removeAttribute("role");
  view.setProps({
    dispatchTransaction: (tr) => {
      if (tr.docChanged && !tr.getMeta(LOAD_META)) return;
      view.updateState(view.state.apply(tr));
    },
  });
}

function blockAt(crepe: Crepe, { body, all, shows }: Shown, target: Element): { text: string } | null {
  const { ctx } = crepe.editor;
  const view = ctx.get(editorViewCtx);
  if (!view.dom.contains(target) || target === view.dom) return null;
  const gone = target.closest<HTMLElement>(".changes-other");
  const change = gone && all?.changes.find(({ id }) => id === gone.closest<HTMLElement>("[data-change]")?.dataset.change);
  // A block that is not on the page: the other version has its text.
  if (gone?.classList.contains("changes-block") && all && change && change.kind !== "changed") {
    const from = shows === "after" ? all.before : all.after;
    const { before, after } = change.parts[0]!;
    const span = shows === "after" ? before : after;
    return { text: from.slice(span.from, span.to).trim() };
  }
  const pos = view.posAtDOM(gone ?? target, 0);
  const blocks = blocksOf(body);
  const places = placesIn(view.state.doc, body, blocks, milkdownCodec(ctx));
  const at = places?.findIndex(({ node, from, to }) => node !== null && pos >= from && pos < to) ?? -1;
  return at < 0 ? null : { text: blocks[at]!.src };
}

export function ReadPage({ body, pageKey, files, links, against = null, shows = "after", onReady, label }: ReadPageProps) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useRef({ files, links, onReady });
  useEffect(() => {
    latest.current = { files, links, onReady };
  }, [files, links, onReady]);
  const [crepe, setCrepe] = useState<Crepe | null>(null);
  const loaded = useRef<{ crepe: Crepe; body: string } | null>(null);

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    let gone = false;
    let made: Crepe | null = null;
    void createKastenCrepe(host, {
      readOnly: true,
      links: forwardLinks(() => latest.current.links),
      files: { save: () => Promise.reject(new Error("This page is only to read")), url: (src) => latest.current.files?.url(src) ?? src },
    }).then((created) => {
      if (gone) return void created.destroy();
      made = created;
      lock(created.editor.ctx.get(editorViewCtx));
      setCrepe(created);
    });
    return () => {
      gone = true;
      if (!made) return;
      latest.current.onReady?.(null);
      setCrepe(null);
      void made.destroy();
    };
  }, []);

  useEffect(() => {
    if (!crepe) return;
    const { ctx } = crepe.editor;
    const view = ctx.get(editorViewCtx);
    if (loaded.current?.crepe !== crepe || loaded.current.body !== body) openNote(crepe, body);
    loaded.current = { crepe, body };
    const all = against === null ? null : shows === "after" ? textChanges(against, body) : textChanges(body, against);
    drawChanges(view, ctx, all && { all, shows });
    const shown: Shown = { body, all, shows };
    const count = drawnChanges(view).length;
    const tell = (current: number) => {
      const step = (by: number) => {
        const ids = drawnChanges(view);
        if (ids.length === 0) return;
        // From before the first: forward to the first, back to the last.
        const to = current < 0 && by < 0 ? ids.length - 1 : (current + by + ids.length) % ids.length;
        if (showChange(view, ids[to]!.id)) tell(to);
      };
      latest.current.onReady?.({ view, next: () => step(1), previous: () => step(-1), count, current, blockAt: (target) => blockAt(crepe, shown, target) });
    };
    tell(-1);
  }, [crepe, body, against, shows, pageKey]);

  // Files a page links to open on a plain click: there is no caret to place. Web links are the window's (shell/web-links.ts).
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      const href = (event.target as Element | null)?.closest?.("a[href]")?.getAttribute("href");
      if (href && latest.current.links?.openFile?.(href, linkHowOf(event))) event.preventDefault();
    };
    host.addEventListener("click", onClick);
    return () => host.removeEventListener("click", onClick);
  }, []);

  return <div ref={root} className="kasten-page-editor is-read-only" role="document" aria-label={label ?? "Page"} data-testid="read-page" />;
}

export default ReadPage;
