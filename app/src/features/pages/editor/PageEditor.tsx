import "./styles/crepe.css";
import "@milkdown/crepe/theme/frame.css";
import "./styles/tokens.css";
import "./styles/notion.css";
import "./styles/mentions.css";
import "./styles/blocks.css";
import "./styles/menus.css";
import "./styles/tools.css";
import "./styles/agent.css";
import "./styles/live.css";

import type { Crepe } from "@milkdown/crepe";
import { parserCtx, serializerCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { mark, painted } from "../../../lib/trace";
import { useGone } from "../../../lib/use-kept";
import type { AgentMark } from "../../../lib/vault/types";
import { closeAi, onAiOpen, type AiOpen } from "./ai/ai";
import type { AgentActions } from "./blocks/agent-marks";
import { AiPanel, FindBar } from "./editor-parts";
import type { FileProvider } from "./files";
import { FindDock } from "./find/FindDock";
import { useFindKeys, type FindOpen } from "./find/find-keys";
import type { SubPageFind } from "./find/sub-pages";
import { forwardLinks } from "./forward-links";
import type { LinkProvider } from "./links";
import { holdPage, type HeldPage } from "./held-page";
import type { PageEditorHandle } from "./page-handle";
import { PickMount } from "./pick-links/PickMount";
import { editorReady, takeEditor } from "./pool";
import { setSmart } from "./sections/api";
import { foldKeyCtx } from "./sections/key";

export type { PageEditorHandle } from "./page-handle";

export interface PageEditorProps {
  /** The note body: Markdown without its frontmatter. */
  body: string;
  /** Receives the body to write after every change. Blocks the user did not
   * touch keep their exact bytes. */
  onChange?: (body: string) => void;
  /** Called instead of `onChange` when the editor cannot turn the page into Markdown: the words typed as plain text, and why. The next
   * change is tried again. */
  /** Called with true when a large paste begins to go in, and with false once `onChange` has had all of it. */
  onArriving?: (arriving: boolean) => void;
  onSaveFailed?: (words: string, message: string) => void;
  /** Receives a handle once the editor is ready, and null when it goes. */
  onReady?: (handle: PageEditorHandle | null) => void;
  /** The pages `[[links]]` point at. Read when a link is drawn or typed. */
  links?: LinkProvider;
  /** Where pasted and dropped files are kept, and pictures shown from. */
  files?: FileProvider;
  /** The lines of the body an agent wrote that the person has not edited or
   * accepted: their blocks get a margin, and each mark a badge. */
  marks?: readonly AgentMark[];
  /** What the badge on an agent's writing can do. */
  agent?: AgentActions;
  /** The page's title, which AI is told along with the page. */
  title?: string;
  /** Where the page is kept: AI is asked nothing about a page that is hidden from it, and the page in front may be another one (a peek). */
  path?: string;
  /** Opens the template gallery to fill the page: "Template…" in the slash
   * menu while the page is empty. Read when the editor is made. */
  onTemplate?: () => void;
  /** Which page this is, for the sections folded in it, which are kept for
   * the page, and for the menus that fold or present it: its note id, or its
   * path while it is a draft. Read when the editor is made, and again when it
   * changes. */
  pageKey?: string;
  /** Draws the page's sections as slide-like cards (its `layout: sections`);
   * follows the prop as it changes. */
  smart?: boolean;
  /** Called when "/smart page" in the slash menu turns the sections layout
   * on, so the page can keep it as its `layout`. */
  onSmartPage?: () => void;
  /** What the find bar needs to look through this page and its sub-pages
   * ("+ sub-pages"); without it the bar finds in this page only. */
  subPageFind?: SubPageFind;
}

/** The Milkdown page editor. Another `body` is another page: its editor is given back, and one that is ready takes the new page. A change to
 * the page's file goes in through the handle's `show`. */
export function PageEditor({ body, onChange, onArriving, onSaveFailed, onReady, links, files, marks, agent, title = "", path, onTemplate, pageKey, smart = false, onSmartPage, subPageFind }: PageEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const onArrivingRef = useRef(onArriving);
  const onSaveFailedRef = useRef(onSaveFailed);
  const onReadyRef = useRef(onReady);
  const linksRef = useRef(links);
  const filesRef = useRef(files);
  const marksRef = useRef(marks);
  const agentRef = useRef(agent);
  const templateRef = useRef(onTemplate);
  const pageKeyRef = useRef(pageKey);
  const smartRef = useRef(smart);
  const smartPageRef = useRef(onSmartPage);
  const crepeRef = useRef<Crepe | null>(null);
  /** The page this editor holds. It lasts while the tab is only hidden, with its undo, its caret and everything drawn. */
  const held = useRef<HeldPage | null>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const [find, setFind] = useState<FindOpen | null>(null);
  useFindKeys(rootRef, crepeRef, setFind);
  const [ai, setAi] = useState<AiOpen | null>(null);
  useEffect(() => {
    onChangeRef.current = onChange;
    onArrivingRef.current = onArriving;
    onSaveFailedRef.current = onSaveFailed;
    onReadyRef.current = onReady;
    linksRef.current = links;
    filesRef.current = files;
    agentRef.current = agent;
    templateRef.current = onTemplate;
    pageKeyRef.current = pageKey;
    smartRef.current = smart;
    smartPageRef.current = onSmartPage;
  }, [onChange, onArriving, onSaveFailed, onReady, links, files, agent, onTemplate, pageKey, smart, onSmartPage]);

  // The sections layout follows the page's `layout` key without rebuilding the editor.
  useEffect(() => {
    if (view) setSmart(view, smart);
  }, [view, smart]);

  // The text is named by its page, for screen readers.
  useEffect(() => {
    view?.dom.setAttribute("aria-label", title ? `Text of ${title}` : "Text");
  }, [view, title]);

  // A page's key changes while it is open (a draft becomes a page, a page is given an id): the editor goes by the new one.
  useEffect(() => {
    const crepe = crepeRef.current;
    if (view && crepe && pageKey) crepe.editor.ctx.set(foldKeyCtx.key, pageKey);
  }, [view, pageKey]);

  // New marks reach the open editor without rebuilding it, with the blocks of the text they were made for.
  useEffect(() => {
    marksRef.current = marks;
    held.current?.setMarks(marks);
  }, [marks]);

  const drop = () => {
    const last = held.current;
    held.current = null;
    crepeRef.current = null;
    last?.leave(pageKeyRef.current);
  };
  useGone(drop);

  // Before the page is painted, so that its text comes with its title, in one frame.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let here = true;
    const show = () => {
      if (!here) return;
      if (!held.current?.shows(body)) {
        drop();
        const editor = takeEditor();
        // Only in the first moments of a window, or when more pages open at once than there are editors ready.
        if (!editor) return void editorReady().then(show);
        root.append(editor.host);
        const now = (held.current = holdPage(editor, body, {
          onChange: (text) => onChangeRef.current?.(text),
          onArriving: (arriving) => onArrivingRef.current?.(arriving),
          onSaveFailed: (words, message) => onSaveFailedRef.current?.(words, message),
          pageKey: pageKeyRef.current,
          openFind: (seed) => setFind((was) => ({ replace: false, seed, opened: (was?.opened ?? 0) + 1 })),
          options: {
            // Always the latest pages and handlers, without rebuilding the editor.
            links: forwardLinks(() => linksRef.current),
            // The page's own, not whichever is here by the time a file is kept.
            files: filesRef.current,
            agent: {
              accept: () => agentRef.current?.accept() ?? Promise.resolve(),
              undo: (session) => agentRef.current?.undo(session) ?? Promise.resolve(),
              history: (session) => agentRef.current?.history(session),
            },
            onTemplate: templateRef.current && (() => templateRef.current?.()),
            foldKey: pageKeyRef.current,
            smart: smartRef.current,
            onSmartPage: () => smartPageRef.current?.(),
          },
        }));
        crepeRef.current = editor.crepe;
        now.setMarks(marksRef.current);
        // Heard from the moment the editor is there, so no opening is missed.
        onAiOpen(now.view, setAi);
        setView(now.view);
        setFind(null);
        setAi(null);
      }
      onReadyRef.current?.(held.current!.handle);
      mark("open:ready");
      painted();
    };
    show();
    return () => {
      here = false;
      if (!held.current) return;
      // Typing still inside the 200 ms pause is handed on, not dropped.
      held.current.rest();
      onReadyRef.current?.(null);
    };
  }, [body]);

  return (
    <>
      {find && view && (
        <FindDock text={view.dom}>
          <FindBar view={view} find={find} onFind={setFind} onClose={() => setFind(null)} subPages={subPageFind} />
        </FindDock>
      )}
      <div ref={rootRef} className="kasten-page-editor" data-testid="page-editor" />
      {view && crepeRef.current && <PickMount ctx={crepeRef.current.editor.ctx} view={view} pageKey={pageKey} />}
      {ai &&
        view &&
        createPortal(
          <AiPanel
            key={ai.opened}
            view={view}
            open={ai}
            title={title}
            path={path}
            parse={(markdown) => crepeRef.current?.editor.ctx.get(parserCtx)(markdown) ?? null}
            serialize={(doc) => crepeRef.current?.editor.ctx.get(serializerCtx)(doc) ?? ""}
            onClose={() => {
              closeAi(view);
              setAi(null);
            }}
          />,
          ai.host,
        )}
    </>
  );
}
