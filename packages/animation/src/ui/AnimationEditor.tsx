// Writes the program of an animation: the code at the left, the living picture at the right. It runs again a moment after typing stops
// and is saved by itself when it runs, with its new still and steps. Code that does not run is kept in the field, and saved when the
// editor closes, so nothing that was typed is lost. Where the file lives and who may change it is for whoever shows the editor.

import "./animation-editor.css";

import { type Ref, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";

import { checkAnimation, type Remark } from "../check";
import { type AnimationFile, AnimationFault, readAnimation } from "../file";
import { stillOf } from "../pictures";
import type { Fault } from "../player";
import type { AnimationTheme } from "../theme";
import { CodeField, type CodeFieldHandle, type LineMark } from "./CodeField";
import { LivingPicture, type LivingPictureHandle } from "./LivingPicture";

/** What is saved. The still and the settings are left out for code that does not run, or was not run yet. */
export interface AnimationSave {
  code: string;
  still?: string;
  settings?: Record<string, unknown>;
}
export interface AnimationEditorHandle {
  /** Saves what is not saved yet; rejects when that did not work. */
  flush(): Promise<void>;
  /** The code as it is typed now. */
  code(): string;
  /** Whether something typed is not saved. */
  unsaved(): boolean;
}
export interface AnimationEditorProps {
  /** The file as it was opened. Another file is another editor: give it another `key`. */
  file: string | AnimationFile;
  /** The values of the inputs that are files, by name. */
  inputs?: Record<string, unknown>;
  theme?: AnimationTheme;
  /** Whether the program may run without being asked. One that may not waits for Play, however much is typed. */
  known?: boolean;
  /** Play was pressed on a program that was not known. */
  onAllow?(): void;
  /** Called one at a time, in order. A promise that rejects says that it is not saved. */
  onSave(save: AnimationSave): Promise<void> | void;
  ref?: Ref<AnimationEditorHandle>;
}

/** How long after the last key the program runs again. */
const PAUSE = 600;

type Saved = "saved" | "saving" | "typed" | "failed";
/** What went wrong, without the browser's name for the kind of mistake. */
const plain = (message: string): string => {
  const words = message.replace(/^(?:\w*Error|Uncaught):\s*/, "");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
};
const SAID: Record<Saved, string> = { saved: "Saved", saving: "Saving…", typed: "", failed: "Not saved" };

export function AnimationEditor(props: AnimationEditorProps) {
  const { inputs, theme, ref } = props;
  const opened = useMemo<AnimationFile | null>(() => {
    try {
      return typeof props.file === "string" ? readAnimation(props.file) : props.file;
    } catch (error) {
      if (error instanceof AnimationFault) return null;
      throw error;
    }
    // Only as it was opened: what is saved comes back as a changed file, and must not start the program again.
  }, []);
  const [code, setCode] = useState(opened?.code ?? "");
  const [run, setRun] = useState(opened);
  const [played, setPlayed] = useState(props.known !== false);
  const [fault, setFault] = useState<Fault | null>(null);
  const [remarks, setRemarks] = useState<Remark[]>([]);
  const [steps, setSteps] = useState<{ at: number; names: string[] }>({ at: 0, names: [] });
  const [saved, setSaved] = useState<Saved>("saved");
  const field = useRef<CodeFieldHandle>(null);
  const picture = useRef<LivingPictureHandle>(null);
  const said = useId();

  const latest = useRef({ props, code, played });
  latest.current = { props, code, played };
  /** The code the file holds, and the saving that is under way. */
  const held = useRef(opened?.code ?? "");
  const line = useRef<Promise<void>>(Promise.resolve());
  const work = useRef<AbortController | null>(null);

  const save = (change: AnimationSave): Promise<void> => {
    setSaved("saving");
    const done = line.current
      .catch(() => {
        // The one before said so itself; this one brings the same words and more.
      })
      .then(() => latest.current.props.onSave(change))
      .then(() => {
        held.current = change.code;
        setSaved(latest.current.code === change.code ? "saved" : "typed");
      });
    line.current = done;
    done.catch(() => setSaved("failed"));
    return done;
  };

  /** Draws the still of a program that runs, saves it when it is new, and looks it over. */
  const look = async (file: AnimationFile): Promise<void> => {
    setFault(null);
    work.current?.abort();
    const { signal } = (work.current = new AbortController());
    const given = { inputs: latest.current.props.inputs, signal };
    try {
      if (file.code !== held.current) {
        const { still, settings } = await stillOf(file, given);
        if (signal.aborted) return;
        // Whoever shows the editor says what went wrong with a save.
        await save({ code: file.code, still, settings }).catch(() => {});
      }
      const found = await checkAnimation(file, given);
      if (!signal.aborted) setRemarks(found.warnings);
    } catch (error) {
      // Typing went on: the next run looks again.
      if (!signal.aborted) setFault({ kind: "program", line: null, message: error instanceof Error ? error.message : String(error) });
    }
  };

  const failed = (file: AnimationFile, why: Fault): void => {
    work.current?.abort();
    setFault(why);
    if (!/^SyntaxError/.test(why.message)) return;
    // The browser does not say where the code cannot be read; the checks find the line.
    const { signal } = (work.current = new AbortController());
    void checkAnimation(file, { inputs: latest.current.props.inputs, signal }).then(
      ({ error }) => !signal.aborted && error && setFault(error),
      () => {
        // Typing went on.
      },
    );
  };

  const runNow = (): void => {
    const { code: now, played: may } = latest.current;
    if (may) setRun((last) => (last && last.code !== now ? { ...last, code: now } : last));
  };
  useEffect(() => {
    if (!run || run.code === code || !played) return;
    const timer = setTimeout(runNow, PAUSE);
    return () => clearTimeout(timer);
  }, [code, played, run]);

  const type = (next: string): void => {
    setCode(next);
    setSaved(next === held.current ? "saved" : "typed");
    // What is looked at now is overtaken.
    if (next !== run?.code) work.current?.abort();
  };

  const flush = async (): Promise<void> => {
    const { code: now, played: may, props: given } = latest.current;
    if (!opened) return;
    if (now === held.current) return line.current;
    work.current?.abort();
    await save({ code: now });
    if (!may) return;
    // The words are safe. The picture that belongs to them follows when the program runs; one that does not keeps its old picture.
    void stillOf({ ...opened, code: now }, { inputs: given.inputs })
      .then(({ still, settings }) => (held.current === now ? save({ code: now, still, settings }) : undefined))
      .catch(() => {});
  };
  const flushNow = useRef(flush);
  flushNow.current = flush;
  useImperativeHandle(ref, () => ({ flush: () => flushNow.current(), code: () => latest.current.code, unsaved: () => latest.current.code !== held.current }), []);
  useEffect(
    () => () => {
      work.current?.abort();
      // Whoever shows the editor says what went wrong with a save.
      void flushNow.current().catch(() => {});
    },
    [],
  );

  if (!opened || !run) return <p className="kae-broken">This animation cannot be read.</p>;

  const marks: LineMark[] = [...(fault?.line ? [{ line: fault.line, kind: "error" as const }] : []), ...remarks.flatMap(({ line: at }) => (at && at !== fault?.line ? [{ line: at, kind: "warning" as const }] : []))];
  return (
    <div className="kae">
      <div className="kae-in">
        <div className="kae-left">
          <CodeField ref={field} label="Code of the animation" value={code} onChange={type} onRun={runNow} marks={marks} note={fault?.line ? { line: fault.line, text: plain(fault.message) } : undefined} describedBy={said} invalid={fault !== null} />
          <div id={said} className="kae-said">
            {fault ? (
              <p className="kae-fault" role="alert">
                {fault.line ? (
                  <button type="button" onClick={() => field.current?.goToLine(fault.line!)}>
                    Line {fault.line}
                  </button>
                ) : null}
                <span>{plain(fault.message)}</span>
              </p>
            ) : null}
            <span className="kae-saved" role="status">
              {SAID[saved]}
            </span>
          </div>
        </div>
        <div className="kae-right">
          <LivingPicture
            ref={picture}
            file={run}
            inputs={inputs}
            theme={theme}
            known={played}
            onAllow={() => {
              setPlayed(true);
              props.onAllow?.();
            }}
            onLive={(file) => void look(file)}
            onFault={failed}
            onStep={(at, names) => setSteps({ at, names })}
          />
          {steps.names.length > 1 ? (
            <div className="kae-steps" role="group" aria-label="Steps">
              {steps.names.map((name, i) => (
                <button key={i} type="button" title={name} aria-label={`Step ${i + 1}: ${name}`} aria-current={i === steps.at ? "step" : undefined} onClick={() => picture.current?.showStep(i)}>
                  {i + 1}
                </button>
              ))}
              <span className="kae-step">{steps.names[steps.at]}</span>
            </div>
          ) : null}
          {remarks.length > 0 ? (
            <ul className="kae-remarks" aria-label="Worth a look">
              {remarks.map(({ message, line: at }, i) => (
                <li key={i}>
                  {at ? (
                    <button type="button" onClick={() => field.current?.goToLine(at)}>
                      <span className="kae-at">Line {at}</span>
                      <span>{message}</span>
                    </button>
                  ) : (
                    <p>{message}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
