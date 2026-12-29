// The guardrails' stand-in for the browser preview and the tests: a session
// of Claude Code with a change of every kind, and one of Codex in a copy. What
// is restored, kept or undone here is remembered until the page reloads.

import type { ChangedFile, CommitInfo, VaultClient } from "../../../lib/vault/types";
import { counted } from "../guard/report";
import type { GuardBackend } from "../guard/backend";
import type { CopyChange, FileWhat, ForeignSetting, GuardChange, GuardFile, GuardSession, TerminalInfo } from "../types";

export const DEMO_SESSION = "demo-session";
export const DEMO_COPY = "demo-copy";

interface Sample {
  kind: GuardChange["kind"];
  title: string;
  what: FileWhat;
  before: string | null;
  after: string | null;
  shared?: boolean;
  /** Undoing it meets a later edit. */
  clash?: string;
}

const TEXT = "# Reading list\n\n- Ahrens, How to Take Smart Notes\n- Bush, As We May Think\n";

const SAMPLES: Sample[] = [
  { kind: "outside", title: "Reading list", what: "edited", before: TEXT, after: TEXT.replace("Bush, As We May Think", "Bush, As We May Think (1945)\n- Engelbart, Augmenting Human Intellect") },
  { kind: "tool", title: "Trip to Lisbon", what: "added", before: null, after: "# Trip to Lisbon\n\nFlights on Friday, back on Monday.\n" },
  { kind: "outside", title: "Meeting notes with the reading group about the next three papers", what: "edited", before: "# Meeting notes\n\nNext time: chapter 3.\n", after: "# Meeting notes\n\nNext time: chapter 4.\n", shared: true },
  { kind: "putBack", title: "Old ideas", what: "added", before: null, after: "# Old ideas\n\nA box of cards by topic.\n" },
  { kind: "outside", title: "scratch.txt", what: "added", before: null, after: "one\ntwo\n" },
  { kind: "tool", title: "Weekly plan", what: "edited", before: "- [ ] Write the summary\n", after: "- [x] Write the summary\n- [ ] Send it round\n", clash: "The same lines were edited later." },
  { kind: "putBack", title: "config.json", what: "edited", before: '{ "agentMode": "autonomous" }\n', after: '{ "agentMode": "balanced" }\n' },
];

const pathOf = (title: string) => (title.includes(".") ? title : `library/${title.toLowerCase().replace(/\s+/g, "-")}.md`);

const RULES = "<!-- kastenflow:begin -->\n# This vault\n\nChange pages only with the `kasten` command.\nRead `kasten help` first.\n<!-- kastenflow:end -->\n";
const FILES: GuardFile[] = [
  { path: "AGENTS.md", about: "The rules every agent reads first.", state: "missing", before: null, after: RULES },
  { path: "CLAUDE.md", about: "Points Claude Code to the same rules.", state: "missing", before: "# Notes for Claude\n\nWrite in British English.\n", after: "# Notes for Claude\n\nWrite in British English.\n\n@AGENTS.md\n" },
  { path: ".claude/settings.json", about: "Turns off changing files directly in Claude Code.", state: "missing", before: null, after: '{\n  "permissions": {\n    "deny": ["Edit(/**)"],\n    "allow": ["Bash(kasten *)"]\n  }\n}\n' },
  { path: ".codex/config.toml", about: "Codex may read here, and asks before anything else.", state: "missing", before: null, after: 'approval_policy = "on-request"\nsandbox_mode = "read-only"\n' },
];

const COPY: CopyChange[] = [
  { path: "library/reading-list.md", title: "Reading list", what: "edited", before: TEXT, after: `${TEXT}- Luhmann, Communicating with Slip Boxes\n`, conflict: true, refused: false },
  { path: "library/slip-box.md", title: "Slip box", what: "added", before: null, after: "# Slip box\n\nOne idea on each card.\n", conflict: false, refused: false },
  { path: "library/weekly-plan.md", title: "Weekly plan", what: "edited", before: "- [ ] Tidy the inbox\n", after: "- [x] Tidy the inbox\n", conflict: false, refused: false },
  { path: ".kasten/config.json", title: "config.json", what: "edited", before: "{}\n", after: '{ "agentMode": "autonomous" }\n', conflict: false, refused: true },
];

const session = (id: string, client: string, started: number, more: Partial<GuardSession> = {}): GuardSession => ({
  id,
  client,
  started,
  ended: null,
  cutShort: false,
  before: "start",
  after: null,
  copy: null,
  copySettled: false,
  kept: [],
  historyMended: 0,
  ...more,
});

export interface GuardDemo extends GuardBackend {
  /** Lets the open vault answer for the changes made up here, and undo them. */
  lend(client: VaultClient): void;
  /** What the person did, in order. */
  readonly did: string[];
}

export function guardDemo({ now = Date.now(), agreed = false, starts = [] as ForeignSetting[] } = {}): GuardDemo {
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  const did: string[] = [];
  const files = new Map<string, ChangedFile[]>();
  const undos: CommitInfo[] = [];
  let yes = agreed;
  let settled = false;

  const changes: GuardChange[] = SAMPLES.map((s, i) => {
    const path = pathOf(s.title);
    const commit = `guard-${i}`;
    files.set(commit, [{ path, before: s.before, after: s.after }]);
    return { commit, time: now - (i + 1) * 4 * 60_000, kind: s.kind, summary: s.kind === "putBack" ? `put back: 1 file after Claude Code (outside: ${s.title})` : `${s.kind === "tool" ? "edit" : "outside"}: ${s.title}`, files: [{ path, title: s.title, what: s.what, from: null }], undone: false, kept: false, shared: s.shared ?? false };
  });
  const main = session(DEMO_SESSION, "claude-code", now - 40 * 60_000, { historyMended: 1 });
  const copy = () => session(DEMO_COPY, "codex", now - 26 * 3_600_000, { ended: now - 25 * 3_600_000, copy: "copy", copySettled: settled });

  /** Undoes a change, or the undo of one. */
  const undo = (id: string): void => {
    did.push(`undo ${id}`);
    const change = changes.find((c) => c.commit === id);
    const undone = undos.find((c) => c.id === id);
    const of = change ?? changes.find((c) => c.commit === undone?.undoes);
    if (of) of.undone = change !== undefined;
    undos.unshift({ id: `undo-${undos.length}`, summary: `undo: ${of?.summary ?? id}`, message: "", author: "You", time: now, agent: false, session: null, op: "undo", approvedBy: null, undoes: id });
    tell();
  };

  const info = (): TerminalInfo => ({
    agents: [
      { id: "claude-code", label: "Claude Code", found: true, install: "", docs: "https://code.claude.com/docs/en/setup" },
      { id: "codex", label: "Codex", found: true, install: "", docs: "https://github.com/openai/codex#readme" },
    ],
    agreed: yes,
    files: yes ? "ready" : "missing",
    history: true,
    leftOut: 3,
    protectUrl: "https://github.com/example/notes/settings/rules",
    starts,
    mark: starts.length > 0 ? "mark" : "",
  });

  return {
    did,
    info: async () => info(),
    guardPreview: async () => (yes ? FILES.map((f) => ({ ...f, state: "ready" as const, before: f.after })) : FILES),
    agree: async () => {
      did.push("agree");
      yes = true;
    },
    guardRemove: async () => {
      did.push("remove");
      yes = false;
    },
    sessions: async () => [main, copy()],
    report: async (id) => counted(id === DEMO_COPY ? { session: copy(), changes: [], count: 0, toLookAt: 0, waiting: 0 } : { session: main, changes: changes.map((c) => ({ ...c })), count: 0, toLookAt: 0, waiting: 2 }),
    undoAll: async () => {
      const open = changes.filter((c) => c.kind !== "putBack" && !c.undone && !c.shared);
      const clash = (c: GuardChange) => SAMPLES[changes.indexOf(c)]?.clash;
      const back = open.filter((c) => !clash(c)).map((c) => c.commit);
      back.forEach(undo);
      return { reverted: back, conflicts: open.filter(clash).map((c) => ({ commit: c.commit, summary: c.summary, path: c.files[0]!.path, detail: clash(c)! })) };
    },
    keep: async (_session, commits) => {
      did.push(`keep ${commits.join(" ")}`);
      for (const change of changes) if (commits.includes(change.commit)) change.kept = true;
      tell();
    },
    copyReport: async () => ({ session: copy(), changes: settled ? [] : COPY }),
    copyApply: async (_session, picks) => {
      did.push(`apply ${JSON.stringify(picks)}`);
      settled = true;
      tell();
      return "copy-commit";
    },
    copyDiscard: async () => {
      did.push("discard");
      settled = true;
      tell();
    },
    onSession: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    lend(client) {
      const own = { changes: client.commitChanges.bind(client), history: client.history.bind(client), undo: client.undoCommit.bind(client) };
      client.commitChanges = async (id) => files.get(id) ?? own.changes(id);
      client.history = async (path, limit) => [...(path === null ? undos : []), ...(await own.history(path, limit))];
      client.undoCommit = async (id) => {
        if (!files.has(id) && !undos.some((c) => c.id === id)) return own.undo(id);
        undo(id);
        return { reverted: [id], conflict: null };
      };
    },
  };
}
