// What the editor's Scripts panel asks of its host. A deck keeps scripts (JavaScript that builds slides) as plain files beside
// it; the host reads and saves them, runs one in a sandbox (the package never runs code or reads a file), and applies what it
// returned to the deck's file as one change. The editor then receives the new version, so the slides show in the filmstrip.

/** One file saved beside the deck: a script (`results.js`) or a note (`design.txt`, `resume.txt`). */
export interface ScriptFile {
  name: string;
  text: string;
  /** What a save of this file is made against. */
  hash: string;
}

/** Where in the script something went wrong. */
export interface ScriptError {
  message: string;
  line?: number;
  column?: number;
}

/** What running a script came to: the slides it returned (typed steps, as JSON), or the error with its line. */
export type ScriptRun = { ok: true; steps: unknown; logs: string[]; warnings: string[]; at: number } | { ok: false; error: ScriptError };

/** What applying a run did to the deck. */
export interface ScriptApplied {
  made: number;
  replaced: number;
  keptByHand: number;
  changed: boolean;
  /** The deck's file as the run left it: the editor takes it in as one step of undo (without it, the file's change is read as an outside edit). */
  text?: string;
}

export interface ScriptsHost {
  /** The scripts and notes saved beside the deck. */
  list(): Promise<ScriptFile[]>;
  /** Saves one whole. `base` is the hash it was read with; null for a new file. Resolves to the new hash. */
  save(file: string, text: string, base: string | null): Promise<{ hash: string }>;
  /** Runs the script's code in the host's sandbox, reading what its `@input` lines name; `theme` is the deck's colours by token. Never rejects. */
  run(code: string, theme: Record<string, string>): Promise<ScriptRun>;
  /** Applies what a run returned to the deck's file: only the slides the script made before and nobody changed are replaced. */
  apply(script: string, steps: unknown, at: number): Promise<ScriptApplied>;
}
