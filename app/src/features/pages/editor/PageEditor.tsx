import "./styles/crepe.css";
import "@milkdown/crepe/theme/frame.css";
import "./styles/tokens.css";
import "./styles/notion.css";
import "./styles/mentions.css";
import "./styles/blocks.css";
import "./styles/menus.css";
import "./styles/agent.css";
import "./styles/live.css";

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx, parserCtx, serializerCtx } from "@milkdown/kit/core";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { mark, painted } from "../../../lib/trace";
import type { AgentMark } from "../../../lib/vault/types";
import { closeAi, onAiOpen, type AiOpen } from "./ai/ai";
import { AiPanel } from "./ai/AiPanel";
import { setAgentMarks, type AgentActions } from "./blocks/agent-marks";
import { createKastenCrepe } from "./crepe";
import type { FileProvider } from "./files";
import { FindBar, useFindKeys, type FindOpen } from "./find/FindBar";
import type { SubPageFind } from "./find/sub-pages";
import { forwardLinks } from "./forward-links";
import { leaveView } from "./leaving";
import type { LinkProvider } from "./links";
import { handleFor, type PageEditorHandle } from "./page-handle";
import { finishBigPaste } from "./paste-big";
import { setSmart } from "./sections/api";
import { foldKeyCtx } from "./sections/key";
import { openNote, type OpenNote } from "./session";
import { showTaken } from "./take-in-motion";

export type { PageEditorHandle } from "./page-handle";

export interface PageEditorProps {
  /** The note body: Markdown without its frontmatter. */
  body: string;
  /** Receives the body to write after every change. Blocks the user did not
   * touch keep their exact bytes. */
  onChange?: (body: string) => void;
  /** Called instead of `onChange` when the editor cannot turn the page into Markdown: the words typed as plain text, and why. The next
   * change is tried again. */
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

/** The Milkdown page editor. Reloads when `body` changes identity. */
export function PageEditor({ body, onChange, onSaveFailed, onReady, links, files, marks, agent, title = "", onTemplate, pageKey, smart = false, onSmartPage, subPageFind }: PageEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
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
  const [view, setView] = useState<EditorView | null>(null);
  const [find, setFind] = useState<FindOpen | null>(null);
  useFindKeys(rootRef, crepeRef, setFind);
  const [ai, setAi] = useState<AiOpen | null>(null);
  useEffect(() => {
    onChangeRef.current = onChange;
    onSaveFailedRef.current = onSaveFailed;
    onReadyRef.current = onReady;
    linksRef.current = links;
    filesRef.current = files;
    agentRef.current = agent;
    templateRef.current = onTemplate;
    pageKeyRef.current = pageKey;
    smartRef.current = smart;
    smartPageRef.current = onSmartPage;
  }, [onChange, onSaveFailed, onReady, links, files, agent, onTemplate, pageKey, smart, onSmartPage]);

  // The sections layout follows the page's `layout` key without rebuilding the editor.
  useEffect(() => {
    if (view) setSmart(view, smart);
  }, [view, smart]);

  // A page's key changes while it is open (a draft becomes a page, a page is given an id): the editor goes by the new one.
  useEffect(() => {
    const crepe = crepeRef.current;
    if (view && crepe && pageKey) crepe.editor.ctx.set(foldKeyCtx.key, pageKey);
  }, [view, pageKey]);

  // New marks reach the open editor without rebuilding it.
  useEffect(() => {
    marksRef.current = marks;
    const crepe = crepeRef.current;
    if (crepe) setAgentMarks(crepe.editor.ctx.get(editorViewCtx), { marks: marks ?? [] });
  }, [marks]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let disposed = false;
    let crepe: Crepe | undefined;
    let note: OpenNote | undefined;
    let stopAi: (() => void) | undefined;
    /** The document last handed to onChange. */
    let sent: ProseNode | null = null;
    const send = (doc: ProseNode) => {
      if (!note || doc === sent) return;
      let body: string;
      try {
        body = note.save();
      } catch (err) {
        // A page the editor cannot turn into Markdown must not throw out of the editor, nor look saved: the page is told, with the
        // words as plain text for a crash copy. `sent` stays, so the next change is tried again.
        const words = doc.textBetween(0, doc.content.size, "\n\n", " ");
        onSaveFailedRef.current?.(words, `This page could not be turned into text to save${err instanceof Error && err.message ? ` (${err.message})` : ""}`);
        return;
      }
      sent = doc;
      onChangeRef.current?.(body);
    };
    const flush = () => {
      if (!crepe || disposed) return;
      const view = crepe.editor.ctx.get(editorViewCtx);
      finishBigPaste(view);
      send(view.state.doc);
    };
    mark("open:editor");
    void createKastenCrepe(root, {
      onUpdate: (_ctx, doc) => send(doc),
      // Always the latest pages and handlers, without rebuilding the editor.
      links: forwardLinks(() => linksRef.current),
      files: filesRef.current && {
        save: (file) => filesRef.current?.save(file) ?? Promise.reject(new Error("This page keeps no files")),
        url: (src) => filesRef.current?.url(src) ?? src,
        // The page's own from when the editor was made: another page may be here by now.
        late: filesRef.current.late,
      },
      agent: {
        accept: () => agentRef.current?.accept() ?? Promise.resolve(),
        undo: (session) => agentRef.current?.undo(session) ?? Promise.resolve(),
        history: (session) => agentRef.current?.history(session),
      },
      onTemplate: templateRef.current && (() => templateRef.current?.()),
      ...(pageKeyRef.current ? { foldKey: pageKeyRef.current } : {}),
      smart: smartRef.current,
      onSmartPage: () => smartPageRef.current?.(),
    }).then((created) => {
      if (disposed) {
        void created.destroy();
        return;
      }
      crepe = created;
      note = openNote(created, body);
      mark("open:parsed");
      setAgentMarks(created.editor.ctx.get(editorViewCtx), { blocks: note.blocks, marks: marksRef.current ?? [] });
      crepeRef.current = created;
      // Heard from the moment the editor is there, so no opening is missed.
      stopAi = onAiOpen(created.editor.ctx.get(editorViewCtx), setAi);
      setView(created.editor.ctx.get(editorViewCtx));
      // Opening a page is not a change: the document as loaded is the one the page already has, so it is not
      // written back (a pass over the whole page) and the editor's own "loaded" notice is not answered either.
      sent = created.editor.ctx.get(editorViewCtx).state.doc;
      const openFind = (seed: string) => setFind((was) => ({ replace: false, seed, opened: (was?.opened ?? 0) + 1 }));
      const { ctx } = created.editor;
      const opened = note;
      const takeIn: PageEditorHandle["takeIn"] = (next, by) => {
        const editing = ctx.get(editorViewCtx);
        const was = editing.state.doc;
        const whole = opened.takeIn(next, (tr) => showTaken(editing, tr, by));
        const { doc } = editing.state;
        if (!whole && doc === was) return "untouched";
        // It is the file's own text, not something typed. Its marks come by the lines of the text before: they are asked for again.
        sent = doc;
        setAgentMarks(editing, { blocks: opened.blocks, marks: [] });
        return whole ? "done" : "torn";
      };
      onReadyRef.current?.(handleFor(created, flush, openFind, { takeIn, caretBlock: () => opened.caretBlock(), blocksAt: (offsets) => opened.blocksAt(offsets) }));
      mark("open:ready");
      painted();
    });
    return () => {
      // Typing still inside the 200 ms pause is handed on, not dropped.
      flush();
      disposed = true;
      crepeRef.current = null;
      setView(null);
      setFind(null);
      stopAi?.();
      setAi(null);
      if (crepe) {
        onReadyRef.current?.(null);
        leaveView(crepe.editor.ctx.get(editorViewCtx));
      }
      void crepe?.destroy();
    };
  }, [body]);

  return (
    <>
      {find && view && (
        <div className="kasten-find-dock">
          <FindBar view={view} find={find} onClose={() => setFind(null)} subPages={subPageFind} />
        </div>
      )}
      <div ref={rootRef} className="kasten-page-editor" data-testid="page-editor" />
      {ai &&
        view &&
        createPortal(
          <AiPanel
            key={ai.opened}
            view={view}
            open={ai}
            title={title}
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
