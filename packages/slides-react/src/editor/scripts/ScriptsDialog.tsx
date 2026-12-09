import { type JSX, useEffect, useRef, useState } from "react";

import { CodeEditor } from "../code-picture/CodeEditor.tsx";
import { themeOf } from "../code-picture/model.ts";
import type { DialogProps } from "../dialogs/types.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import type { ScriptError, ScriptFile } from "./types.ts";
import "./scripts.css";

const DESIGN = "design.txt";
const RESUME = "resume.txt";
const BLANK = "// note: what this script does\n// @input page note notes/my-note.md\nfor (const h of deck.headings(inputs.page)) {\n  deck.slide(\"title-body\", { title: h.title, body: h.lines.slice(0, 6) });\n}\nreturn deck.done();\n";
const NAME = /^[A-Za-z0-9_-]+(?: [A-Za-z0-9_-]+)*$/;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The file a script is saved as. */
const fileOf = (name: string) => `${name}.js`;
const isScript = (file: string) => file.endsWith(".js");
const nameOf = (file: string) => file.replace(/\.js$/, "");

/** What a run did, in words a person reads. */
export function appliedWords(made: number, replaced: number, kept: number): string {
  const slides = (n: number) => `${n} slide${n === 1 ? "" : "s"}`;
  const parts = [`Made ${slides(made)}`];
  if (replaced > 0) parts.push(`replaced ${slides(replaced)} it made before`);
  if (kept > 0) parts.push(`kept ${slides(kept)} you changed`);
  return `${parts.join(", ")}. They are in the filmstrip; Deck history takes the run back in one step.`;
}

/**
 * The scripts saved beside the deck: a list (the scripts, and the design and resume notes), the code of the one picked, Run and
 * Save. Run saves the script first (so what ran is in the history), has the host run it in its sandbox, and applies what it returned
 * to the deck: only the slides the script made before and nobody changed are replaced, and slides you added or edited stay. Nothing
 * runs here: the host runs the code where it is safe to.
 */
export function ScriptsDialog({ session, onClose }: DialogProps): JSX.Element {
  const host = session.host.scripts;
  const [files, setFiles] = useState<ScriptFile[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [base, setBase] = useState<string | null>(null);
  const [fresh, setFresh] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ScriptError | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  // Where the person was going when edits that are not saved stood in the way: asked about before anything is dropped.
  const [leaving, setLeaving] = useState<{ then: () => void } | null>(null);
  const dirty = current !== null && text !== (files.find((f) => f.name === current)?.text ?? "");
  // What the dialog's work (a list, a save, a run) comes back to after it is closed is not drawn.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = async (keep?: string): Promise<ScriptFile[]> => {
    if (!host) return [];
    const listed = await host.list();
    if (!alive.current) return listed;
    setFiles(listed);
    const pick = listed.find((f) => f.name === (keep ?? current));
    if (pick && keep !== undefined) {
      setCurrent(pick.name);
      setText(pick.text);
      setBase(pick.hash);
    }
    return listed;
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const listed = host ? await host.list() : [];
        if (!live) return;
        setFiles(listed);
        const first = listed.find((f) => isScript(f.name));
        if (first) {
          setCurrent(first.name);
          setText(first.text);
          setBase(first.hash);
        }
      } catch (err) {
        if (live) setError({ message: message(err) });
      }
    })();
    return () => {
      live = false;
    };
  }, [host]);

  if (!host) {
    return (
      <Dialog title="Scripts" width={700} side onClose={onClose} footer={<TextButton onClick={onClose}>Done</TextButton>}>
        <p className="ks-sc-error" role="alert">
          This host keeps no scripts.
        </p>
      </Dialog>
    );
  }

  const pick = (file: ScriptFile) => {
    setCurrent(file.name);
    setText(file.text);
    setBase(file.hash);
    setError(null);
    setSaid(null);
    setNotes([]);
  };

  /** Goes on with `then`, but first asks about edits that are not saved: they are never dropped without the person saying so. */
  const leave = (then: () => void) => {
    if (dirty && !busy) setLeaving({ then });
    else then();
  };

  const startDraft = (name: string) => {
    setCurrent(fileOf(name));
    setText(BLANK);
    setBase(null);
    setFresh("");
    setError(null);
    setSaid("Not saved yet.");
  };

  const create = () => {
    const name = fresh.trim();
    if (!NAME.test(name) || name.length > 48) {
      setError({ message: "A script's name uses letters, digits, spaces, - and _, at most 48 characters." });
      return;
    }
    if (files.some((f) => f.name === fileOf(name))) {
      setError({ message: `There is already a script called “${name}”.` });
      return;
    }
    leave(() => startDraft(name));
  };

  const note = (file: string) => {
    const found = files.find((f) => f.name === file);
    if (found) pick(found);
    else {
      setCurrent(file);
      setText("");
      setBase(null);
      setError(null);
      setSaid("Not saved yet.");
    }
  };

  /** Writes the open file; says whether it is saved. */
  const write = async (): Promise<boolean> => {
    if (current === null) return false;
    try {
      const saved = await host.save(current, text, base);
      if (!alive.current) return true;
      setBase(saved.hash);
      await load(current);
      return true;
    } catch (err) {
      if (alive.current) setError({ message: message(err) });
      return false;
    }
  };

  /** The Save button: one save at a time, and what was said of the last try is not left standing. */
  const save = async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const saved = await write();
      if (alive.current && saved) setSaid("Saved.");
      return saved;
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const run = async () => {
    if (current === null || !isScript(current) || busy) return;
    setBusy(true);
    setError(null);
    setNotes([]);
    setSaid(null);
    try {
      // A script that is saved already is not saved again (that would only add a version of the same text).
      if ((dirty || base === null) && !(await write())) return;
      // The deck as it is on screen goes to the file first, so the run is made to what the person sees. When that cannot be done
      // (the file changed under the editor, or the write failed) nothing runs: the run would be made to a deck that is not on disk.
      await session.flush();
      if (session.state.saving.status !== "saved") {
        if (alive.current) setError({ message: "The deck could not be saved first, so the script was not run. Settle the save in the editor and run it again." });
        return;
      }
      const ran = await host.run(text, themeOf(session.deck));
      if (!alive.current) return;
      if (!ran.ok) {
        setError(ran.error);
        return;
      }
      const done = await host.apply(nameOf(current), ran.steps, ran.at);
      // The run is one step of the editor's own history (undo keeps what came before it), made before the dialog lets go: editing
      // right after cannot meet the file's change as a conflict. Without the text, the file watcher brings the change in as before.
      if (done.text !== undefined) session.adopt(done.text);
      if (!alive.current) return;
      setNotes([...ran.warnings.map((warning) => `Warning: ${warning}`), ...ran.logs]);
      setSaid(appliedWords(done.made, done.replaced, done.keptByHand));
    } catch (err) {
      if (alive.current) setError({ message: message(err) });
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  /** The answer to "not saved": save and go on, drop the edits and go on, or stay. */
  const answer = async (how: "save" | "discard" | "stay") => {
    const next = leaving;
    setLeaving(null);
    if (how === "stay" || !next) return;
    if (how === "save" && !(await save())) return;
    // What was saved is no longer a draft: the open file is the saved one, so going on cannot ask again.
    next.then();
  };

  const script = current !== null && isScript(current);
  const draft = current !== null && script && !files.some((f) => f.name === current);
  const footer = (
    <>
      <TextButton onClick={() => leave(onClose)}>Done</TextButton>
      <TextButton disabled={current === null || !dirty || busy} onClick={() => void save()}>
        Save
      </TextButton>
      {script ? (
        <TextButton primary disabled={busy} onClick={() => void run()}>
          {busy ? "Running…" : "Run"}
        </TextButton>
      ) : null}
    </>
  );

  return (
    <Dialog title="Scripts" width={700} side onClose={() => leave(onClose)} footer={footer}>
      <div className="ks-sc">
        <nav className="ks-sc-list" aria-label="Scripts and notes">
          {files
            .filter((f) => isScript(f.name))
            .map((f) => (
              <button type="button" key={f.name} className={f.name === current ? "is-current" : undefined} aria-current={f.name === current ? "true" : undefined} onClick={() => f.name !== current && leave(() => pick(f))}>
                {nameOf(f.name)}
              </button>
            ))}
          {draft && current !== null ? (
            <button type="button" className="is-current" aria-current="true" title="Not saved yet">
              {nameOf(current)}
            </button>
          ) : null}
          <button type="button" className={current === DESIGN ? "is-current" : undefined} onClick={() => current !== DESIGN && leave(() => note(DESIGN))}>
            Design note
          </button>
          <button type="button" className={current === RESUME ? "is-current" : undefined} onClick={() => current !== RESUME && leave(() => note(RESUME))}>
            Resume note
          </button>
          <div className="ks-sc-new">
            <input aria-label="Name of a new script" placeholder="New script" value={fresh} onChange={(event) => setFresh(event.target.value)} onKeyDown={(event) => event.key === "Enter" && create()} />
            <TextButton onClick={create}>Add</TextButton>
          </div>
        </nav>
        <div className="ks-sc-body">
          {leaving && current !== null ? (
            <div className="ks-sc-leave" role="alert">
              <p>
                Your changes to “{isScript(current) ? nameOf(current) : current === DESIGN ? "Design note" : "Resume note"}” are not saved.
              </p>
              <div className="ks-sc-leave-buttons">
                <TextButton primary onClick={() => void answer("save")}>
                  Save and go on
                </TextButton>
                <TextButton onClick={() => void answer("discard")}>Discard</TextButton>
                <TextButton onClick={() => void answer("stay")}>Keep editing</TextButton>
              </div>
            </div>
          ) : null}
          {current === null ? (
            <p>No scripts yet. Name one on the left to write the first.</p>
          ) : script ? (
            <CodeEditor label={`Script ${nameOf(current)}`} value={text} errorLine={error?.line} onChange={setText} onRun={() => void run()} />
          ) : (
            <textarea className="ks-sc-note" aria-label={current === DESIGN ? "Design note" : "Resume note"} value={text} onChange={(event) => setText(event.target.value)} />
          )}
          <div className="ks-sc-status" role="status" aria-live="polite">
            {said}
          </div>
          {error ? (
            <p className="ks-sc-error" role="alert">
              {error.line ? `Line ${error.line}: ` : ""}
              {error.message}
            </p>
          ) : null}
          {notes.length > 0 ? <pre className="ks-sc-notes">{notes.join("\n")}</pre> : null}
        </div>
      </div>
    </Dialog>
  );
}
