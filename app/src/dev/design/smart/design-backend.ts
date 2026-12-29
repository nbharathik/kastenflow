// An app for smart pages that is only this window: it answers a page from the
// sample notes, keeps what the page writes until the window is loaded again,
// and can be told to be in any of the states a smart page can be in.

import type { ErrorLog, ErrorReport, PageSetting, SettingValue } from "../../../lib/vault/smart-types";
import { bridgeError } from "../../../lib/vault/smart-types";
import type { PageInfo, SmartBackend, Trust } from "../../../features/smart/backend";
import type { VaultCall } from "../../../features/smart/schema";
import { NO_REVISION, useRevision } from "../../../features/workspace/revision";
import door from "./door.html?url";
import { sampleNotes, type SampleNote } from "./sample-notes";
import { heightOfStarter, pageOf, settingsOf } from "./starter-files";

export type StateId = "running" | "loading" | "unread" | "no-view" | "maker" | "changed" | "vault" | "off" | "unfinished" | "refused" | "slow" | "loop" | "errors";

const TRUST: Partial<Record<StateId, Partial<Trust>>> = {
  maker: { needsAllow: true, allowed: false, madeBy: "claude-code" },
  changed: { needsAllow: true, allowed: false, madeBy: "claude-code", changed: true },
  vault: { needsAllow: true, allowed: false, vaultBlocked: true },
  unfinished: { unfinished: true },
};

const never = <T>(): Promise<T> => new Promise(() => {});
const TASK = /^\s*[-*] \[([ xX])\] (.*)$/;

export class DesignBackend implements SmartBackend {
  private notes: SampleNote[];
  private settings: PageSetting[];
  private log: ErrorLog = { records: [] };
  private frames = 0;
  private code = 0;

  constructor(
    private readonly starter: string,
    private state: StateId = "running",
    withNotes = true,
  ) {
    this.notes = withNotes ? sampleNotes() : [];
    this.settings = settingsOf(starter);
    if (state === "errors" || state === "loop") this.log = { records: [{ time: new Date().toISOString(), kind: "error", message: "TypeError: notes.sort is not a function", source: "app.js", line: 41 }] };
  }

  /** The vault changed, as the core would say it. */
  private revised(): void {
    const { revision } = useRevision.getState();
    useRevision.setState({ revision: { ...NO_REVISION, ...revision, all: revision.all + 1, notes: revision.notes + 1 } });
  }

  /** The page's code is another now, as after an edit. */
  edit(): void {
    this.code += 1;
    this.revised();
  }

  address(_frame: string): string {
    const first = { slow: "for (const from = Date.now(); Date.now() - from < 30000;);", loop: "addEventListener('load', () => setTimeout(() => location.reload(), 150));" }[this.state as string];
    const html = pageOf(this.starter).replace("<head>", () => (first ? `<head><script>${first}</script>` : "<head>"));
    return `${door}#${encodeURIComponent(html)}`;
  }
  async openFrame(): Promise<string> {
    if (this.state === "refused") throw new Error("The folder of this page could not be read.");
    return `design-${(this.frames += 1)}`;
  }
  async closeFrame(): Promise<void> {}
  async frameLoaded(): Promise<void> {}
  async runAgain(): Promise<void> {
    this.state = "running";
  }
  async setSetting(_page: string, key: string, value: SettingValue | null): Promise<void> {
    this.settings = this.settings.map((one) => (one.key === key ? { ...one, value: value ?? one.default } : one));
    this.revised();
  }

  async call(_page: string, call: VaultCall): Promise<unknown> {
    const tagged = (tag?: string) => this.notes.filter((n) => !tag || n.tags.includes(tag.replace(/^#/, "")));
    const found = (id: string) => {
      const note = this.notes.find((n) => n.id === id || n.path === id || n.title === id);
      if (!note) throw bridgeError("not_found", `There is no note “${id}”.`);
      return note;
    };
    const wrote = (note: SampleNote) => {
      this.revised();
      return { ...note };
    };
    switch (call.kind) {
      case "query":
        return tagged(call.args.tag).slice(0, call.args.limit);
      case "list":
        return tagged(call.args.tag);
      case "read":
        return { ...found(call.args.id), text: found(call.args.id).body };
      case "search":
        return this.notes.filter((n) => n.title.toLowerCase().includes(call.args.q.toLowerCase())).slice(0, call.args.limit);
      case "tasks":
        return tagged(call.args.tag).flatMap((note) => {
          let index = -1;
          return note.body.split("\n").flatMap((text, line) => {
            const task = TASK.exec(text);
            if (!task) return [];
            index += 1;
            return [{ id: note.id, path: note.path, title: note.title, line, index, done: task[1] !== " ", text: task[2], due: note.props.due ?? null, at: null }];
          });
        });
      case "update": {
        const note = found(call.args.id);
        note.props = { ...note.props, ...call.args.props };
        return wrote(note);
      }
      case "addTags": {
        const note = found(call.args.id);
        note.tags = [...new Set([...note.tags, ...call.args.tags])];
        return wrote(note);
      }
      case "append": {
        const note = found(call.args.id);
        note.body = `${note.body}\n${call.args.md}`.trim();
        return wrote(note);
      }
      case "toggleTodo": {
        const note = found(call.args.id);
        let at = -1;
        note.body = note.body.replace(/^(\s*[-*] \[)([ xX])(\])/gm, (all, open: string, mark: string, close: string) => ((at += 1) === call.args.index ? `${open}${mark === " " ? "x" : " "}${close}` : all));
        return wrote(note);
      }
      case "createNote": {
        const { title, tags = [], props = {}, body = "" } = call.args;
        const note: SampleNote = { id: `01NEW${this.notes.length}`, path: `library/${title}.md`, title, type: "note", project: null, tags, props, created: new Date().toISOString(), updated: new Date().toISOString(), excerpt: body, body };
        this.notes = [...this.notes, note];
        return wrote(note);
      }
      case "open":
        console.info("The page opened", call.args.target);
        return {};
      default:
        return null;
    }
  }

  async report(_page: string, report: ErrorReport): Promise<ErrorLog> {
    this.log = { records: [...this.log.records, { ...report, time: new Date().toISOString() }] };
    return this.log;
  }
  async errors(): Promise<ErrorLog> {
    return this.log;
  }
  async clearErrors(): Promise<void> {
    this.log = { records: [] };
  }
  info(path: string): Promise<PageInfo> {
    if (this.state === "loading") return never();
    if (this.state === "unread") return Promise.reject(new Error("That is not a smart page."));
    return Promise.resolve({ id: "01DESIGN", path, title: this.starter, ready: this.state !== "no-view", height: heightOfStarter(this.starter), maxHeight: null, problems: this.state === "no-view" ? ["The folder has no index.html, so there is nothing to show."] : [], webImages: false, views: [], settings: this.settings });
  }
  async setWebImages(): Promise<void> {}
  async trust(): Promise<Trust> {
    return { madeBy: null, needsAllow: false, allowed: true, code: String(this.code), ...TRUST[this.state] };
  }
  async allowRun(): Promise<void> {
    this.state = "running";
  }
  async runEnabled(): Promise<boolean> {
    return this.state !== "off";
  }
  async setRunEnabled(): Promise<void> {
    this.state = "running";
  }
  async projectSettings(): Promise<Record<string, "on" | "off">> {
    return {};
  }
  async setProjectSetting(): Promise<void> {}
  async history(): Promise<[]> {
    return [];
  }
  async restoreVersion() {
    return { written: [], trashed: [], commit: null };
  }
}
