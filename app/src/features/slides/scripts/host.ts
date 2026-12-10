// The Slides editor's part of saved scripts inside Kasten: the scripts and notes kept beside a deck are read and saved through
// the vault's ops (the app's commands), a script runs in the window's sandbox (the same frame as a code picture: no network, no
// vault, one message out), and what it returned is applied to the deck's file by the app as one commit. The package never runs
// code or reads a file; it asks for these.

import type { ScriptApplied, ScriptFile, ScriptRun, ScriptsHost } from "@kasten-slides/react";
import { invoke } from "@tauri-apps/api/core";

import type { VaultClient } from "../../../lib/vault/types";
import { readInputs, RUN_MS } from "../generator/editor-host";
import { domFrameHost } from "../generator/frame";
import { type FrameHost, runCode } from "../generator/sandbox";

type Input = { name: string; kind: "asset" | "note"; value: string };

/** An `@input` line that is written wrong, with the line it is on (from 1). */
export class InputLineError extends Error {
  constructor(
    readonly line: number,
    readonly reason: string,
  ) {
    super(`Line ${line}: ${reason}`);
  }
}

/**
 * What a script reads, from its leading comment lines: `// @input rows asset assets/rows.csv` or `// @input page note notes/p.md`.
 * The path is the rest of the line, so it may have spaces in it. An `@input` line that is not written so is an error that names its
 * line (it is never skipped: the script would run without what it reads).
 */
export function inputsOf(code: string): Input[] {
  const out: Input[] = [];
  const lines = code.split("\n");
  for (const [index, line] of lines.entries()) {
    const text = line.trim();
    if (text === "") continue;
    if (!text.startsWith("//")) break;
    if (!/^\/\/\s*@input(\s|$)/.test(text)) continue;
    const found = /^\/\/\s*@input\s+(\S+)\s+(asset|note)\s+(.+?)\s*$/.exec(text);
    if (!found) throw new InputLineError(index + 1, "an input is written `// @input <name> asset <path in assets/>` or `// @input <name> note <note path>`.");
    const [, name, kind, value] = found;
    if (name && value && (kind === "asset" || kind === "note")) out.push({ name, kind, value });
  }
  return out;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Runs a script for the editor and answers with the slides it returned; never rejects. */
export async function runForEditor(client: Pick<VaultClient, "read">, code: string, theme: Record<string, string>, host: FrameHost = domFrameHost()): Promise<ScriptRun> {
  let inputs: { name: string; text: string }[];
  try {
    inputs = await readInputs(client, inputsOf(code));
  } catch (err) {
    return { ok: false, error: err instanceof InputLineError ? { message: err.reason, line: err.line } : { message: message(err) } };
  }
  const outcome = await runCode({ code, inputs: Object.fromEntries(inputs.map((i) => [i.name, i.text])), theme, timeoutMs: RUN_MS, mode: "steps" }, host);
  if (!outcome.ok) return outcome;
  try {
    return { ok: true, steps: JSON.parse(outcome.steps ?? "") as unknown, logs: outcome.logs, warnings: outcome.warnings, at: Date.now() };
  } catch {
    return { ok: false, error: { message: "The script did not return slides: end it with `return deck.done();`." } };
  }
}

/** The host member for saved scripts, for the deck at `deckPath`. */
export function scriptsHost(client: Pick<VaultClient, "read">, deckPath: string): { scripts: ScriptsHost } {
  return {
    scripts: {
      list: () => invoke<ScriptFile[]>("deck_scripts_list", { deck: deckPath }),
      save: (file, text, base) => invoke<{ hash: string }>("deck_script_save", { deck: deckPath, file, text, base }),
      run: (code, theme) => runForEditor(client, code, theme),
      apply: (script, steps, at) => invoke<ScriptApplied>("deck_script_apply", { deck: deckPath, script, steps, at }),
    },
  };
}
