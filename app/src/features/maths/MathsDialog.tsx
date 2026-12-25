// "Your maths commands": the file of `\newcommand` lines as it is, with every command drawn as it will look and every line that
// cannot be used named with what is wrong. Saving is one commit. A file that changed since it was opened is never written over: the
// dialog says so and keeps what was typed.

import "katex/dist/katex.min.css";
import "./maths.css";

import { katexMacros, type MathCommand, readMathCommands } from "@kasten-slides/animation/maths";
import katex from "katex";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";

import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { KATEX } from "../pages/editor/blocks/katex-limits";
import { useWorkspace } from "../workspace/store";
import { useMathsDialog } from "./commands";

const EXAMPLE = "\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand{\\norm}[1]{\\lVert #1 \\rVert}\n";
const LETTERS = "xyzabcdef";

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** A command as it looks with x, y, … in its places, or what KaTeX says is wrong with it. */
function drawn(command: MathCommand, macros: Record<string, string>): { html: string } | { fault: string } {
  const tex = `${command.name}${[...LETTERS.slice(0, command.args)].map((letter) => `{${letter}}`).join("")}`;
  try {
    return { html: katex.renderToString(tex, { ...KATEX, throwOnError: true, macros: { ...macros } }) };
  } catch (error) {
    return { fault: message(error).replace(/^KaTeX parse error:\s*/, "").replace(/^Undefined control sequence: (\\\S+)/, "$1 is not a command").replace(/ at (position \d+|end of input):.*$/s, "") };
  }
}

/** What the text gives: the commands that work, and the lines that do not, in their order. */
function check(text: string) {
  const { commands, mistakes } = readMathCommands(text);
  const macros = katexMacros(commands);
  const good: { command: MathCommand; html: string }[] = [];
  const bad = [...mistakes];
  for (const command of commands) {
    const made = drawn(command, macros);
    if ("html" in made) good.push({ command, html: made.html });
    else bad.push({ line: command.line, message: `${command.name} cannot be drawn: ${made.fault}` });
  }
  return { good, bad: bad.sort((a, b) => a.line - b.line) };
}

export default function MathsDialog() {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [base, setBase] = useState({ text: "", hash: "" });
  /** The file as it is now, when it changed since it was opened. */
  const [other, setOther] = useState<{ text: string; hash: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const read = useDeferredValue(text);
  const { good, bad } = useMemo(() => check(read ?? ""), [read]);
  const close = () => useMathsDialog.setState({ open: false });
  const dirty = text !== null && text !== base.text;

  useEffect(() => {
    let gone = false;
    const { client } = useWorkspace.getState();
    if (!client?.mathMacros) return setError("Your commands can only be kept in the app.");
    client.mathMacros().then(
      (file) => {
        if (gone) return;
        setBase(file);
        setText(file.text);
      },
      (err) => !gone && setError(message(err)),
    );
    return () => {
      gone = true;
    };
  }, []);
  const ready = text !== null;
  useEffect(() => {
    field.current?.focus();
  }, [ready]);

  const save = async (from: string) => {
    const { client, toast } = useWorkspace.getState();
    if (busy || text === null || !client?.saveMathMacros) return;
    if (!dirty && !other) return close();
    setBusy(true);
    setError(null);
    try {
      const saved = await client.saveMathMacros(from, text);
      if (saved.kind === "changed") return setOther(saved.file);
      toast("Saved your maths commands");
      close();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  /** To a line of the text, from the list of what is wrong. */
  const go = (line: number) => {
    const area = field.current;
    if (!area || text === null) return;
    const start = text.split("\n").slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    const end = text.indexOf("\n", start);
    area.focus();
    area.setSelectionRange(start, end < 0 ? text.length : end);
  };

  return (
    <Modal labelledBy={`${id}-title`} describedBy={`${id}-about`} onClose={close} className="ui-dialog maths-dialog">
      <h2 id={`${id}-title`} className="ui-dialog-title">
        Your maths commands
      </h2>
      <p id={`${id}-about`} className="maths-about">
        Write a command once, as in LaTeX. Pages, slides, exports and new LaTeX documents use it.
      </p>
      <div className="maths-parts">
        <textarea
          ref={field}
          className="maths-text"
          aria-label="Commands, one on each line"
          spellCheck={false}
          value={text ?? ""}
          disabled={!ready}
          placeholder={EXAMPLE}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void save(base.hash);
            }
          }}
        />
        <ul className="maths-list" aria-label="How they look">
          {good.map(({ command, html }) => (
            <li key={command.name}>
              <code>{command.name}</code>
              {/* KaTeX's own drawing, with nothing in it trusted. */}
              <span dangerouslySetInnerHTML={{ __html: html }} />
            </li>
          ))}
          {good.length === 0 && <li className="maths-none">Each command is shown here as it will look.</li>}
        </ul>
      </div>
      {bad.length > 0 && (
        <ul className="maths-bad" aria-label="Lines that are not used">
          {bad.map((mistake) => (
            <li key={`${mistake.line}-${mistake.message}`}>
              <button type="button" onClick={() => go(mistake.line)}>
                Line {mistake.line}
              </button>
              <span>{mistake.message}</span>
            </li>
          ))}
        </ul>
      )}
      <div role="status">
        {other && (
          <p className="maths-other">
            The commands were changed somewhere else while this was open. Yours are not saved yet.
            <Button
              onClick={() => {
                setBase(other);
                setText(other.text);
                setOther(null);
              }}
            >
              Show the other version
            </Button>
          </p>
        )}
        {error && <p className="maths-error">{error}</p>}
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={close}>Cancel</Button>
        <Button tone="primary" disabled={!ready || busy || !dirty} onClick={() => void save(other ? other.hash : base.hash)}>
          {other ? "Save mine over it" : "Save"}
        </Button>
      </footer>
    </Modal>
  );
}
