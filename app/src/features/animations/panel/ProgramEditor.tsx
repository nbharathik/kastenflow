// The program of an animation beside what it draws. The picture follows what is typed after a moment; what the check finds stands below it.

import { AnimationView, type CheckResult, type AnimationSettings } from "@kasten-slides/animation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { CodeEditor } from "../../smart/author/CodeEditor";
import { useWorkspace } from "../../workspace/store";
import { checkCode, fileOf } from "../draw";
import { assetInputs } from "../use-animation";
import { usePageTheme } from "../VaultAnimation";
import { Remarks } from "./Remarks";

/** How long nothing is typed before the program runs again. */
const PAUSE = 700;

interface Props {
  settings: AnimationSettings;
  /** The program it begins with. */
  initial: string;
  /** Counts the times `initial` was replaced from outside. */
  revision?: number;
  /** Shows the code; without it only what the program draws and `side`. */
  editing: boolean;
  /** Whether it may run by itself; one nobody here has seen waits for Play, and is not looked over before. */
  trusted?: boolean;
  onTrust?(): void;
  onChange(code: string): void;
  onSave(): void;
  side?: ReactNode;
}

export function ProgramEditor({ settings, initial, revision = 0, editing, trusted = true, onTrust, onChange, onSave, side }: Props) {
  const client = useWorkspace((s) => s.client);
  const theme = usePageTheme();
  const [code, setCode] = useState(initial);
  const [ran, setRan] = useState(initial);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>();

  useEffect(() => {
    setCode(initial);
    setRan(initial);
  }, [initial, revision]);
  useEffect(() => {
    if (code === ran) return;
    const wait = setTimeout(() => setRan(code), PAUSE);
    return () => clearTimeout(wait);
  }, [code, ran]);

  const file = useMemo(() => {
    try {
      return fileOf(settings, ran);
    } catch {
      return null;
    }
  }, [settings, ran]);
  useEffect(() => {
    if (!client || !file) return;
    const stop = new AbortController();
    void assetInputs(client, file).then((found) => !stop.signal.aborted && setInputs(found));
    // What was typed here is the person's own.
    if (trusted || ran !== initial) checkCode(client, file, stop.signal).then(
      (found) => !stop.signal.aborted && setResult(found),
      // Only a stop ends up here: a newer program is being looked at.
      () => {},
    );
    return () => stop.abort();
  }, [client, file, trusted, ran, initial]);

  return (
    <div className="kasten-animation-panel-body" data-code={editing || undefined}>
      <div>
        {file ? <AnimationView file={file} inputs={inputs} theme={theme} trusted={trusted || ran !== initial} onTrust={onTrust} /> : <p role="status">This program cannot be kept: it holds a character a file cannot keep, or is too long.</p>}
        <Remarks result={result} />
      </div>
      <div className="kasten-animation-panel-side">
        {editing ? (
          <CodeEditor
            path="animation.js"
            initial={initial}
            revision={revision}
            onChange={(text) => {
              setCode(text);
              onChange(text);
            }}
            onSave={onSave}
          />
        ) : (
          side
        )}
      </div>
    </div>
  );
}
