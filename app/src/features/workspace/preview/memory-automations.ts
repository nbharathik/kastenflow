// The browser preview's automations: a stand-in for the app's clock and its
// agents, so the view can be tried without them. Three samples with runs in
// several states, kept until the page is loaded again. Nothing starts by
// itself here; Run plays a short run whose changes wait to be looked at.

import { isoDay } from "../../../lib/dates";
import type { AutomationOps } from "../../../lib/vault/automation-types";
import type { Health } from "../../../lib/vault/health-types";
import type { Automation, Draft, EngineInfo, Estimate, Run, Trial } from "../../automations/types";
import type { ApplyResult, ChangesView, FileChange, Recalculated } from "../../chat/types";
import { nextTime, sampleAutomations, sampleRuns, stepWords } from "./automation-samples";
import { MemorySearch } from "./memory-search";
import { contentHash, slugify } from "./vault-text";

/** How long a run seems to work. */
const WORKS = 1500;

const ENGINES: EngineInfo[] = [
  { engine: "claude-code", label: "Claude Code", ready: true, note: "Uses your own sign-in and counts towards your plan.", providers: [], models: ["haiku", "sonnet", "opus", "fable"], usual: null },
  { engine: "codex", label: "Codex", ready: false, note: "Codex is not installed on this computer.", providers: [], models: ["gpt-6.1-sol", "gpt-6-sol", "gpt-5.6-sol"], usual: null },
  { engine: "chat", label: "Built-in chat", ready: true, note: "Uses your own key; the provider bills you.", providers: ["Preview"], models: [], usual: null },
];

/** One of the preview's automations: what the file would hold, and what the computer keeps of it. */
interface Kept {
  path: string;
  draft: Draft;
  on: boolean;
  changed: boolean;
}

interface Held {
  run: Run;
  /** The pages it would make. */
  files: FileChange[];
}

/** A page that is not there yet, as a staged change. */
function newPage(title: string, body: string): FileChange {
  const path = `library/${slugify(title)}.md`;
  const lines = body.replace(/\n$/, "").split("\n");
  const diff = `--- a/${path}\n+++ b/${path}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => `+${line}\n`).join("")}`;
  return { path, kind: "note", title, new: true, before: null, after: body, diff, stale: false };
}

export class MemoryAutomations extends MemorySearch implements AutomationOps {
  private automationsMade: Kept[] | null = null;
  private runsHeld: Held[] = [];
  private readonly automationListeners = new Set<() => void>();

  /** The samples, made when they are first asked for. */
  private sampled(): Kept[] {
    if (!this.automationsMade) {
      this.automationsMade = sampleAutomations();
      this.runsHeld = sampleRuns(this.now()).map((run) => ({ run, files: run.changes ? [this.samplePage(run)] : [] }));
    }
    return this.automationsMade;
  }

  private samplePage(run: Pick<Run, "title">): FileChange {
    const notes = Object.keys(this.data.files).filter((path) => path.startsWith("library/")).slice(0, 5);
    const lines = notes.map((path) => `- [[${this.metaOf(path).title}]]`);
    return newPage(`${run.title}: this week`, `## Changed this week\n${lines.join("\n") || "Nothing changed."}\n\n## Next week\n- [ ] Pick the three things that matter\n`);
  }

  private automationAt(path: string): Kept {
    const found = this.sampled().find((a) => a.path === path);
    if (!found) throw new Error(`No automation at ${path}`);
    return found;
  }

  private runOf(id: string): Held {
    this.sampled();
    const found = this.runsHeld.find((h) => h.run.id === id);
    if (!found) throw new Error("That run is not in the history");
    return found;
  }

  /** A run whose changes wait for the person. */
  private waitingRun(id: string): Held {
    const found = this.runOf(id);
    if (found.run.state === "running") throw new Error("This automation is still running; stop it first");
    if (found.run.state !== "waiting") throw new Error("This run has no changes waiting");
    return found;
  }

  private automationView(kept: Kept): Automation {
    const { path, draft, on, changed } = kept;
    const runs = this.runsHeld.filter((h) => h.run.path === path).map((h) => h.run);
    return structuredClone({
      path,
      hash: contentHash(JSON.stringify(draft)),
      title: draft.title,
      draft,
      problem: null,
      on,
      changed,
      next: on ? nextTime(draft.when, this.now()) : null,
      last: runs[0] ?? null,
      waiting: runs.filter((r) => r.state === "waiting").length,
    });
  }

  private tellAutomations(): void {
    for (const heard of [...this.automationListeners]) heard();
  }

  private settleRun(held: Held, change: Partial<Run>): void {
    Object.assign(held.run, change);
    this.tellAutomations();
  }

  async automations(): Promise<Automation[]> {
    return this.sampled().map((a) => this.automationView(a)).sort((a, b) => a.title.localeCompare(b.title));
  }

  async automationSave(path: string | null, hash: string | null, draft: Draft): Promise<Automation> {
    const all = this.sampled();
    if (!draft.title.trim()) throw new Error("Give the automation a name");
    let kept: Kept;
    if (path === null) {
      const name = slugify(draft.title) || "automation";
      let free = `automations/${name}.md`;
      for (let n = 2; all.some((a) => a.path === free); n++) free = `automations/${name}-${n}.md`;
      kept = { path: free, draft: structuredClone(draft), on: false, changed: false };
      all.push(kept);
    } else {
      kept = this.automationAt(path);
      const before = this.automationView(kept).hash;
      if (hash !== null && hash !== before) throw new Error("This automation changed since it was read. Read it again and make the change on what it says now");
      kept.draft = structuredClone(draft);
      // What was turned on is not what it says now.
      if (kept.on && this.automationView(kept).hash !== before) Object.assign(kept, { on: false, changed: true });
    }
    this.tellAutomations();
    return this.automationView(kept);
  }

  async automationTrash(path: string): Promise<void> {
    const kept = this.automationAt(path);
    this.automationsMade = this.sampled().filter((a) => a !== kept);
    this.tellAutomations();
  }

  async automationSwitch(path: string, hash: string, on: boolean): Promise<Automation> {
    const kept = this.automationAt(path);
    if (on && hash !== this.automationView(kept).hash) throw new Error("This automation changed since you looked at it. Look at it again, then turn it on");
    Object.assign(kept, { on, changed: false });
    this.tellAutomations();
    return this.automationView(kept);
  }

  async automationTry(draft: Draft): Promise<Trial> {
    const makes = draft.steps.some((s) => s.kind === "fill" || s.kind === "create");
    const files = makes ? [this.samplePage(draft)] : [];
    const steps = draft.steps.map(stepWords);
    const asks = draft.steps.some((s) => s.kind === "ask");
    const needsNote = draft.when.kind === "capture" || draft.when.kind === "tag";
    return {
      steps,
      changes: { id: "", files, pictures: [], steps: files.map((f) => ({ summary: `Make the page ${f.title}`, paths: [f.path] })) },
      prompt: asks ? draft.prompt : null,
      notes: needsNote ? ["There is no new note to try it on, so the steps that change one are left out."] : [],
    };
  }

  async automationRun(path: string): Promise<Run> {
    const { draft } = this.automationAt(path);
    if (this.runsHeld.some((h) => h.run.path === path && h.run.state === "running")) throw new Error("This automation is already running");
    const started = this.now();
    const ask = draft.steps.find((s) => s.kind === "ask");
    const id = `preview-run-${this.runsHeld.length + 1}`;
    const run: Run = {
      id, path, title: draft.title, why: "button", state: "running", started, ended: null, subjects: [], engine: ask?.engine ?? null, session: `automation: ${draft.title}`,
      changes: null, proposals: [], read: [], wrote: [], did: [], said: "", turns: 0, tokens: 0, dollars: null, problem: null,
    };
    const held: Held = { run, files: [] };
    this.runsHeld.unshift(held);
    this.tellAutomations();
    setTimeout(() => {
      if (run.state !== "running") return;
      held.files = [this.samplePage(run)];
      this.settleRun(held, { state: "waiting", ended: this.now(), changes: id, did: draft.steps.map(stepWords), ...(ask ? { said: "Here is a first version.", turns: 4, tokens: 18_200, dollars: 0.06 } : {}) });
    }, WORKS);
    return structuredClone(run);
  }

  async automationStop(run: string): Promise<void> {
    const held = this.runOf(run);
    if (held.run.state === "running") this.settleRun(held, { state: "stopped", ended: this.now(), problem: "You stopped it" });
  }

  async automationRuns(path: string | null, limit: number): Promise<Run[]> {
    this.sampled();
    return structuredClone(this.runsHeld.map((h) => h.run).filter((r) => path === null || r.path === path).slice(0, limit));
  }

  async automationChanges(run: string): Promise<ChangesView> {
    const { run: { changes }, files } = this.runOf(run);
    return structuredClone({ id: changes ?? "", files, pictures: [], steps: files.map((f) => ({ summary: `Make the page ${f.title}`, paths: [f.path] })) });
  }

  async automationApply(run: string): Promise<ApplyResult> {
    const held = this.waitingRun(run);
    const paths: string[] = [];
    for (const { title, after } of held.files) paths.push((await this.create({ kind: "page", title, date: isoDay(new Date(this.now())), body: after })).meta.path);
    held.files = [];
    this.settleRun(held, { state: "applied", changes: null, wrote: paths });
    return { status: "applied", commit: null, paths };
  }

  async automationRecalc(run: string): Promise<Recalculated> {
    const held = this.waitingRun(run);
    held.files = [this.samplePage(held.run)];
    this.tellAutomations();
    return { dropped: [] };
  }

  async automationDiscard(run: string): Promise<void> {
    const held = this.waitingRun(run);
    held.files = [];
    this.settleRun(held, { state: "discarded", changes: null });
  }

  async automationEngines(): Promise<EngineInfo[]> {
    return structuredClone(ENGINES);
  }

  async automationEstimate({ when, steps, limits }: Draft): Promise<Estimate> {
    const asks = steps.some((s) => s.kind === "ask");
    const runs = when.kind === "time" ? { day: 30, week: (30 / 7) * Math.max(1, when.days?.length ?? 1), month: 1 }[when.every] : null;
    return { tokens: asks ? Math.min(20_000, limits.tokens) : 0, most: asks ? limits.tokens : 0, dollars: asks ? limits.dollars : null, runs: runs === null ? null : Math.round(runs) };
  }

  onAutomationsChanged(heard: () => void): () => void {
    this.automationListeners.add(heard);
    return () => void this.automationListeners.delete(heard);
  }

  override async vaultHealth(): Promise<Health> {
    const automations = (await this.automations()).flatMap(({ path, title, on, last }) =>
      on && last?.state === "failed" ? [{ path, title, problem: last.problem ?? "", when: last.ended ?? last.started }] : [],
    );
    return { ...(await super.vaultHealth()), automations };
  }
}
