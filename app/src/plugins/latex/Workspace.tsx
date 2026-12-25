// An open LaTeX document: toolbar, files, source, PDF preview and the status
// line. The state lives in a `Session` (session.ts), kept while the tab is
// hidden; this file draws it and wires the keys, the palette's actions and the
// three panels' widths.

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

import { leaveEditor } from "../../features/workspace/page/leave-editor";
import { registerWriter } from "../../features/workspace/page/open-page";
import { useWorkspace } from "../../features/workspace/store";
import { useKept } from "../../lib/use-kept";
import { ResizeHandle } from "../../ui/ResizeHandle";
import { registerActions } from "./actions";
import { type LatexBackend, sentence } from "./backend";
import "./assist.css";
import { Banners } from "./Banners";
import { latexSelection, runLatexAction } from "./chat";
import type { AssistIndex } from "./completion/data";
import { openInline } from "./inline/panel";
import { useDiagnostics } from "./diagnostics";
import { Editor, type EditorHandle } from "./editor/Editor";
import { ErrorList } from "./ErrorList";
import { FileTree } from "./FileTree";
import { engineAdvice } from "./fixable";
import { insertCitation } from "./insert-citation";
import { Outline } from "./Outline";
import { PackDialog } from "./pack/PackDialog";
import { USUAL_PREVIEW, USUAL_TREE, useLatexPrefs } from "./prefs";
import { PreviewPane, type PreviewHandle } from "./PreviewPane";
import { type Pane, roomFor, roomy } from "./room";
import { Session } from "./session";
import { StatusLine } from "./StatusLine";
import { Toolbar } from "./Toolbar";
import type { LatexDoc } from "./types";
import { indexOf, useAssist } from "./useAssist";
import { useLatexChat } from "./useLatexChat";

const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

export function Workspace({ backend, doc, file }: { backend: LatexBackend; doc: LatexDoc; file: string }) {
  const first = useRef(file);
  // A document is its folder: a refreshed list gives a new object for the same document.
  const open = useKept(
    () => {
      const session = new Session(backend, doc);
      void session.start(first.current);
      return { session, index: indexOf(session, backend), forget: registerWriter(session.writer) };
    },
    ({ session, index, forget }) => {
      index.dispose();
      void leaveEditor(session.writer, forget);
      session.dispose();
    },
    [backend, doc.folder],
  );
  const session = open?.session;
  const seen = useRef<Session | null>(null);
  useEffect(() => {
    if (!session) return;
    // The same document shown again: what happened while nobody looked is taken up.
    if (seen.current === session) void session.catchUp(first.current);
    seen.current = session;
    // The tab hidden, or the window closing: what was typed in the last half second is saved too.
    const leaving = () => void session.saveAll();
    window.addEventListener("pagehide", leaving);
    return () => {
      window.removeEventListener("pagehide", leaving);
      leaving();
    };
  }, [session]);
  // A link to another file of the same document while it is open.
  useEffect(() => {
    if (session && file !== first.current) {
      first.current = file;
      void session.openFile(file);
    }
  }, [session, file]);
  if (!open) return <div className="latex-view" aria-busy="true" />;
  return <Body backend={backend} session={open.session} index={open.index} />;
}

function Body({ backend, session, index }: { backend: LatexBackend; session: Session; index: AssistIndex }) {
  const snap = useSyncExternalStore(session.subscribe, session.snapshot);
  const prefs = useLatexPrefs();
  const editor = useRef<EditorHandle>(null);
  const preview = useRef<PreviewHandle>(null);
  const [treeWidth, setTreeWidth] = useState(prefs.treeWidth);
  const [previewWidth, setPreviewWidth] = useState(prefs.previewWidth);
  const say = useWorkspace.getState().toast;
  const { doc } = snap;
  const hasPdf = snap.build.pdfSeq > 0;
  const building = snap.requesting || snap.build.phase === "queued" || snap.build.phase === "running";
  const side = useRef<HTMLDivElement>(null);
  const sourceBox = useRef<HTMLDivElement>(null);
  // Little room: the files make way, then text and PDF take turns (room.ts).
  const body = useRef<HTMLDivElement>(null);
  const [bodyWidth, setBodyWidth] = useState(0);
  const [filesAsked, setFilesAsked] = useState(false);
  const [pane, setPane] = useState<Pane>("text");
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    // A hidden tab has no width: it keeps the last one.
    const measure = () => el.clientWidth > 0 && setBodyWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const wide = roomy(bodyWidth, treeWidth);
  useEffect(() => {
    if (wide) setFilesAsked(false);
  }, [wide]);
  const room = roomFor(bodyWidth, { treeOpen: prefs.treeOpen, treeWidth, previewWidth, asked: filesAsked });
  /** Brings a side forward before something in it is shown or gets the keyboard. */
  const reveal = (next: Pane) => flushSync(() => setPane(next));
  const assist = useAssist({ session, index, backend, editor, preview, open: snap.open, side, source: sourceBox, reveal });
  const problems = useDiagnostics((s) => s.byDoc[doc.folder]);
  const chat = useLatexChat(editor, snap.open, doc.folder, doc.main);

  // The editor follows the session when a merge or a choice changes a file's text. The save made as the tab is hidden can merge too, and
  // React has emptied `editor` by then.
  const follower = useRef<EditorHandle | null>(null);
  useEffect(() => {
    follower.current = editor.current ?? follower.current;
  });
  useEffect(() => {
    session.onReplace = (path, text) => {
      if (path === session.snapshot().open) follower.current?.replaceText(text);
      else follower.current?.forget(path);
    };
  }, [session]);

  const said = useRef(0);
  useEffect(() => {
    // Said once per notice, not each time the tab is shown.
    if (!snap.notice || snap.notice.n === said.current) return;
    said.current = snap.notice.n;
    say(snap.notice.text);
  }, [snap.notice?.n]);

  const exportPdf = async () => {
    if (session.snapshot().build.pdfSeq === 0) return say("Build the document first, then export it.");
    try {
      const path = await backend.exportPdf(doc.folder);
      say(`Kept ${nameOf(path)} in the document's folder.`);
    } catch (err) {
      say(`The PDF could not be kept: ${sentence(err)}`);
    }
  };

  const [handingIn, setHandingIn] = useState(false);

  const syncToPdf = async () => {
    const at = session.snapshot().open;
    if (at && editor.current) await assist.toPdf(at, editor.current.caretLine());
  };

  const toggleAuto = () => prefs.set({ autoBuild: !useLatexPrefs.getState().autoBuild });
  const toggleFiles = () => {
    if (wide) return prefs.set({ treeOpen: !useLatexPrefs.getState().treeOpen });
    // Hiding them where they were asked for leaves the choice for a wide window alone.
    if (!room.files) prefs.set({ treeOpen: true });
    setFilesAsked(!room.files);
  };
  const cite = () => {
    reveal("text");
    insertCitation(assist.index, editor);
  };
  const askAi = () => {
    reveal("text");
    const view = editor.current?.view();
    if (view) openInline(view);
  };
  const focusOutline = () => {
    if (!room.files) flushSync(toggleFiles);
    assist.focusOutline();
  };

  // The palette's commands act on this document while it is on screen.
  const latest = useRef({ exportPdf, syncToPdf, toggleAuto, toggleFiles, cite, askAi, focusOutline });
  latest.current = { exportPdf, syncToPdf, toggleAuto, toggleFiles, cite, askAi, focusOutline };
  const assistRef = useRef(assist);
  assistRef.current = assist;
  const chatRef = useRef(chat);
  chatRef.current = chat;
  useEffect(() => {
    const withdraw = registerActions({
      build: () => void session.buildNow(),
      stop: () => session.cancel(),
      exportPdf: () => void latest.current.exportPdf(),
      handIn: () => setHandingIn(true),
      syncToPdf: () => void latest.current.syncToPdf(),
      toggleAuto: () => latest.current.toggleAuto(),
      toggleFiles: () => latest.current.toggleFiles(),
      focusOutline: () => latest.current.focusOutline(),
      focusProblems: () => assistRef.current.focusProblems(),
      insertCitation: () => latest.current.cite(),
      fixWithAi: () => chatRef.current.fix(),
      inlineAi: () => latest.current.askAi(),
      runAction: (slug) => {
        const at = session.snapshot().open;
        if (at) void runLatexAction(slug, at, latexSelection(editor.current?.view() ?? null, at));
      },
    });
    return withdraw;
  }, [session]);

  const open = snap.open;
  return (
    <div className="latex-view">
      <Toolbar
        title={doc.title}
        folder={doc.folder}
        filesOpen={room.files}
        auto={prefs.autoBuild}
        building={building}
        hasPdf={hasPdf}
        onFiles={toggleFiles}
        onAuto={(on) => prefs.set({ autoBuild: on })}
        onBuild={() => void session.buildNow()}
        onStop={() => session.cancel()}
        onExport={() => void exportPdf()}
        onPack={() => setHandingIn(true)}
        onSync={() => void syncToPdf()}
        onCite={cite}
        onAsk={askAi}
        pane={room.turns ? pane : undefined}
        onPane={setPane}
      />
      {handingIn && (
        <PackDialog
          doc={doc}
          backend={backend}
          saved={() => session.saveAll()}
          onGo={(at, line) => void assist.goTo(`${doc.folder}/${at}`, line)}
          onDone={(path) => {
            setHandingIn(false);
            say(`Saved ${path}`);
          }}
          onClose={() => setHandingIn(false)}
        />
      )}
      <Banners snap={snap} onKeepMine={() => {
          void session.keepMine();
          editor.current?.focus();
        }}
        onUseDisk={() => {
          session.useDisk();
          editor.current?.focus();
        }}
        onRetry={() => void session.saveAll()} />
      <div ref={body} className="latex-body" data-turn={room.turns ? pane : undefined}>
        {room.files && (
          <div className="latex-panel" style={{ width: treeWidth }}>
            <div ref={side} className="latex-side">
              <FileTree files={snap.files} folder={doc.folder} open={open} dirty={snap.dirty} onOpen={(path) =>
                  void session.openFile(path).then(() => {
                    reveal("text");
                    editor.current?.focus();
                  })
                } />
              <Outline index={assist.index} path={open} onJump={(line) => {
                  reveal("text");
                  editor.current?.goToLine(line);
                }} onAdd={assist.addSection} />
            </div>
            <ResizeHandle label="Resize the files" edge="right" width={treeWidth} min={120} max={400} initial={USUAL_TREE} onChange={setTreeWidth} onCommit={(treeWidth) => prefs.set({ treeWidth })} />
          </div>
        )}
        <div ref={sourceBox} className="latex-source">
          {snap.loadProblem ? (
            <div className="latex-note" role="alert">
              <p className="m-0">{snap.loadProblem}</p>
            </div>
          ) : open ? (
            <Editor
              ref={editor}
              fileKey={open}
              initial={session.textOf(open)}
              label={`Source of ${nameOf(open)}`}
              hooks={{
                change: (text) => {
                  const at = session.snapshot().open ?? open;
                  session.edit(at, text);
                  assist.index.setText(at, text);
                },
                build: () => void session.buildNow(),
                save: () => session.saveAndBuild(),
              }}
            />
          ) : (
            <div className="latex-note" aria-busy="true">
              <p className="m-0">Opening the document…</p>
            </div>
          )}
          <ErrorList diagnostics={problems ?? []} folder={doc.folder} main={doc.main} files={snap.files} onJump={assist.goTo} onFix={chat.fix} onFixOne={chat.fixOne} onExplain={chat.explain} advice={engineAdvice(doc.engine, session.textOf(doc.mainPath), problems ?? [])} />
        </div>
        <div className="latex-panel is-preview" style={room.turns ? { left: room.files ? treeWidth : 0 } : { width: room.previewWidth }}>
          <ResizeHandle label="Resize the preview" edge="left" width={room.previewWidth} min={240} max={900} initial={USUAL_PREVIEW} onChange={setPreviewWidth} onCommit={(previewWidth) => prefs.set({ previewWidth })} />
          <PreviewPane ref={preview} backend={backend} session={session} snap={snap} onPick={(point) => void assist.fromPdf(point)} />
        </div>
      </div>
      <StatusLine snap={snap} />
    </div>
  );
}
