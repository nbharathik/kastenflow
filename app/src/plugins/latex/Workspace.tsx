// An open LaTeX document: toolbar, files, source, PDF preview and the status
// line. The state lives in a `Session` (session.ts), kept while the tab is
// hidden; this file draws it and wires the keys, the palette's actions and the
// three panels' widths.

import { type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { type Side, useNarrow, useSide } from "./narrow";
import { Outline } from "./Outline";
import { PackDialog } from "./pack/PackDialog";
import { USUAL_PREVIEW, USUAL_TREE, useLatexPrefs } from "./prefs";
import { PreviewPane, type PreviewHandle } from "./PreviewPane";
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
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root);
  const [shown, setShown] = useSide();
  // The files over the text or the PDF of a narrow pane; beside them, where there is room, they are a setting.
  const [filesOut, setFilesOut] = useState(false);
  const say = useWorkspace.getState().toast;
  const { doc } = snap;
  const hasPdf = snap.build.pdfSeq > 0;
  const building = snap.requesting || snap.build.phase === "queued" || snap.build.phase === "running";
  const side = useRef<HTMLDivElement>(null);
  const sourceBox = useRef<HTMLDivElement>(null);
  /** Has the text or the PDF on screen at once, so that what comes next can put the keyboard there. */
  const bring = (to: Side) => {
    if (!narrow) return;
    flushSync(() => {
      setShown(to);
      setFilesOut(false);
    });
  };
  const assist = useAssist({ session, index, backend, editor, preview, open: snap.open, side, source: sourceBox, bring });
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
  const filesShown = narrow ? filesOut : prefs.treeOpen;
  const showFiles = (on: boolean) => (narrow ? setFilesOut(on) : prefs.set({ treeOpen: on }));
  const toggleFiles = () => showFiles(!filesShown);
  const closeFilesOnEscape = (event: KeyboardEvent) => {
    if (!narrow || event.key !== "Escape") return;
    event.stopPropagation();
    setFilesOut(false);
    root.current?.querySelector<HTMLElement>(".latex-toolbar button")?.focus();
  };
  const cite = () => {
    bring("text");
    insertCitation(assist.index, editor);
  };
  const askAi = () => {
    bring("text");
    const view = editor.current?.view();
    if (view) openInline(view);
  };
  const focusOutline = () => {
    if (!filesShown) flushSync(() => showFiles(true));
    assist.focusOutline();
  };
  const focusProblems = () => {
    bring("text");
    assist.focusProblems();
  };

  // The palette's commands act on this document while it is on screen.
  const latest = useRef({ exportPdf, syncToPdf, toggleAuto, toggleFiles, focusOutline, focusProblems, cite, askAi });
  latest.current = { exportPdf, syncToPdf, toggleAuto, toggleFiles, focusOutline, focusProblems, cite, askAi };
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
      focusProblems: () => latest.current.focusProblems(),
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
  const openFile = (path: string) => {
    bring("text");
    void session.openFile(path).then(() => editor.current?.focus());
  };
  const jumpTo = (line: number) => {
    bring("text");
    editor.current?.goToLine(line);
  };
  const addSection = () => {
    bring("text");
    assist.addSection();
  };
  const putFilesAway = () => filesOut && setFilesOut(false);
  return (
    <div ref={root} className="latex-view">
      <Toolbar
        title={doc.title}
        folder={doc.folder}
        filesOpen={filesShown}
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
        side={narrow ? shown : null}
        onSide={bring}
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
      <Banners snap={snap} onKeepMine={() => void session.keepMine()} onUseDisk={() => session.useDisk()} onRetry={() => void session.saveAll()} />
      <div className="latex-body" data-shown={narrow ? shown : undefined}>
        {filesShown && (
          <div className="latex-panel is-files" style={{ width: treeWidth }} onKeyDown={closeFilesOnEscape}>
            <div ref={side} className="latex-side">
              <FileTree files={snap.files} folder={doc.folder} open={open} dirty={snap.dirty} onOpen={openFile} />
              <Outline index={assist.index} path={open} onJump={jumpTo} onAdd={addSection} />
            </div>
            {!narrow && <ResizeHandle label="Resize the files" edge="right" width={treeWidth} min={120} max={400} initial={USUAL_TREE} onChange={setTreeWidth} onCommit={(treeWidth) => prefs.set({ treeWidth })} />}
          </div>
        )}
        <div ref={sourceBox} className="latex-source" onPointerDown={putFilesAway}>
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
        <div className="latex-panel is-pdf" style={narrow ? undefined : { width: previewWidth }} onPointerDown={putFilesAway}>
          {!narrow && <ResizeHandle label="Resize the preview" edge="left" width={previewWidth} min={240} max={900} initial={USUAL_PREVIEW} onChange={setPreviewWidth} onCommit={(previewWidth) => prefs.set({ previewWidth })} />}
          <PreviewPane ref={preview} backend={backend} session={session} snap={snap} onPick={(point) => void assist.fromPdf(point)} />
        </div>
      </div>
      <StatusLine snap={snap} />
    </div>
  );
}
