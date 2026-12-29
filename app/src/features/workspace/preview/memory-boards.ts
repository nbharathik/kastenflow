// The browser preview's whiteboards, on MemoryNesting: board files, their
// edits (board-changes.ts), and boards in the trash. Inside the app the
// core does this (kasten-core's board module and engine/boards.rs).

import type { BoardAdded, BoardApplied, BoardChange, BoardInfo, BoardMoved, BoardTemplate, BoardView, NoteFile, Trashed } from "../../../lib/vault/types";
import { asNote, asSticky, SHIPPED, turnedInto, withExtras } from "./board-notes";
import { applyChanges, connect } from "./board-changes";
import { extras, relinkBoards, sourceOf, takenOff } from "./board-extras";
import { followBoard, followOnBoards, nameOf } from "./board-names";
import { addFiles, addSticky, boardTitle, findNode, group, readCanvas, viewBoard, writeCanvas, type Canvas } from "./memory-extras";
import { MemoryNesting } from "./memory-nesting";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { slugify, stamps } from "./vault-text";

type Turned = NonNullable<BoardApplied["turned"]>;

const folderOf = (project: string | null) => (project ? `projects/${project}/boards` : "library");

function checkedTitle(title: string): string {
  const name = title.trim();
  if (!name || /[[\]|\n\r]/.test(name)) throw new Error("A title needs some text and no [ ] or | characters");
  return name;
}

export class MemoryBoards extends MemoryNesting {
  protected canvas(path: string) {
    const text = this.data.boards?.[path];
    if (text === undefined) throw new Error(`No board at ${path}`);
    return readCanvas(text);
  }

  private saveCanvas(path: string, canvas: ReturnType<typeof readCanvas>): void {
    (this.data.boards ??= {})[path] = writeCanvas(canvas);
    this.persist();
  }

  async boards(): Promise<BoardInfo[]> {
    // One time for the whole list: a clock that ticks between two boards would make the later one look newer, and
    // which of a page's maps is its own would then change from one listing to the next.
    const now = this.now();
    return Object.entries(this.data.boards ?? {})
      .filter(([path]) => !path.startsWith("templates/"))
      .map(([path, text]) => {
        const canvas = readCanvas(text);
        const project = path.startsWith("projects/") ? (path.split("/")[1] ?? null) : null;
        const source = sourceOf(canvas)?.page;
        return { path, title: boardTitle(path, canvas), project, nodes: canvas.nodes.length, modified: this.changedAt(path, text, now), ...(source ? { source } : {}) };
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  async board(path: string): Promise<BoardView> {
    return viewBoard(path, this.canvas(path), await this.list(), (file) => this.fileTitle(file));
  }

  /** A card's title for a file that is not a note: a nested board's title,
   * or a kept file's name; undefined when there is no such file. */
  private fileTitle(file: string): string | undefined {
    const text = this.data.boards?.[file];
    if (text !== undefined) return boardTitle(file, readCanvas(text));
    return this.keeps(file) ? file.slice(file.lastIndexOf("/") + 1) : undefined;
  }

  /** Whether the vault holds `file`, neither a note nor a board, such as a
   * picture in assets/. */
  protected keeps(_file: string): boolean {
    return false;
  }

  override async trash(path: string): Promise<string> {
    if (!path.endsWith(".canvas")) return super.trash(path);
    const text = this.data.boards?.[path];
    if (text === undefined) throw new Error(`No board at ${path}`);
    const when = this.freeStamp();
    const trashed = `.trash/${when}/${path}`;
    this.data.trash[trashed] = { text, when, original: path };
    delete this.data.boards![path];
    this.persist();
    return trashed;
  }

  override async listTrash(): Promise<Trashed[]> {
    return (await super.listTrash()).map((t) => (t.original.endsWith(".canvas") ? { ...t, title: boardTitle(t.original, readCanvas(this.data.trash[t.trashed]!.text)) } : t));
  }

  override async restore(trashed: string): Promise<NoteFile> {
    if (trashed.endsWith(".canvas")) throw new Error(`${trashed} is a board; restore it as one`);
    return super.restore(trashed);
  }

  async restoreBoard(trashed: string): Promise<string> {
    const entry = this.data.trash[trashed];
    if (!entry || !entry.original.endsWith(".canvas")) throw new Error(`No board at ${trashed}`);
    const boards = (this.data.boards ??= {});
    const stem = entry.original.replace(/\.canvas$/, "");
    let target = entry.original;
    for (let n = 2; boards[target] !== undefined; n++) target = `${stem}-${n}.canvas`;
    boards[target] = entry.text;
    delete this.data.trash[trashed];
    this.persist();
    return target;
  }

  /** How many boards show each file, by path. */
  protected boardCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const text of Object.values(this.data.boards ?? {})) {
      const files = new Set(readCanvas(text).nodes.filter((n) => n.type === "file").map((n) => String(n.file)));
      for (const f of files) counts.set(f, (counts.get(f) ?? 0) + 1);
    }
    return counts;
  }

  async boardsWith(path: string): Promise<BoardInfo[]> {
    const showing = (text: string) => readCanvas(text).nodes.some((n) => n.type === "file" && n.file === path);
    const paths = new Set(Object.entries(this.data.boards ?? {}).filter(([, text]) => showing(text)).map(([board]) => board));
    return (await this.boards()).filter((b) => paths.has(b.path));
  }

  async boardApply(board: string, changes: BoardChange[]): Promise<BoardApplied> {
    const notes = new Set((await this.list()).map((n) => n.path));
    for (const change of changes) {
      if (change.kind === "card" && !notes.has(change.path.trim()) && !this.fileTitle(change.path.trim())) throw new Error(`No file ${change.path.trim()} in this vault`);
    }
    const before = this.canvas(board);
    const canvas = this.canvas(board);
    const { swaps, turned } = await this.turnNotes(board, canvas, changes);
    const made = applyChanges(canvas, swaps);
    this.saveCanvas(board, canvas);
    const taken = takenOff(before, canvas);
    return { made, ...(taken ? { taken } : {}), ...(turned.nodes.length > 0 ? { turned } : {}), board: await this.board(board) };
  }

  /** Makes and takes back notes: every `note` and `unnote` as the `swap` it comes to (the core's engine/board_notes.rs). */
  private async turnNotes(board: string, canvas: Canvas, changes: readonly BoardChange[]): Promise<{ swaps: BoardChange[]; turned: Turned }> {
    const swaps: BoardChange[] = [];
    const turned: Turned = { nodes: [], notes: [] };
    for (const change of changes) {
      let nodes: Record<string, unknown>[] = [];
      if (change.kind === "note") {
        for (const node of canvas.nodes) {
          const text = String(node.text ?? "").trim();
          if (!change.ids.includes(String(node.id)) || node.type !== "text" || !text) continue;
          const { title, body } = asNote(text, change.todo === true);
          const project = board.startsWith("projects/") ? board.split("/")[1]! : null;
          const made = await this.create({ kind: "card", title, date: stamps(this.now()).stamp.slice(0, 10), ...(project ? { project } : {}) });
          const note = this.put(made.meta.path, `${splitFrontmatter(made.text).prefix}${body}`);
          turned.notes.push({ path: note.meta.path, hash: note.hash });
          nodes.push(turnedInto(node, { type: "file", file: note.meta.path }));
        }
      } else if (change.kind === "unnote") {
        for (const node of canvas.nodes) {
          const file = String(node.file ?? "");
          if (!change.ids.includes(String(node.id)) || !this.data.files[file]) continue;
          const note = await this.read(file);
          nodes.push(turnedInto(node, { type: "text", text: asSticky(note.meta.title, splitFrontmatter(note.text).body) }));
        }
      } else if (change.kind === "swap") {
        nodes = change.nodes;
        for (const note of change.made ?? []) {
          if (!this.data.files[note.path]) continue;
          if ((await this.read(note.path)).hash === note.hash) await this.trash(note.path);
          else turned.notes.push(note);
        }
      } else {
        swaps.push(change);
        continue;
      }
      if (nodes.length === 0) throw new Error(change.kind === "note" ? "There is no sticky with words in it here" : "There is no note here");
      const ids = new Set(nodes.map((node) => node.id));
      turned.nodes.push(...canvas.nodes.filter((node) => ids.has(node.id)).map((node) => withExtras(canvas, node)));
      swaps.push({ kind: "swap", nodes });
    }
    return { swaps, turned };
  }

  async boardTemplates(): Promise<BoardTemplate[]> {
    const own = Object.keys(this.data.boards ?? {}).filter((path) => path.startsWith("templates/"));
    const all = [...Object.entries(SHIPPED), ...own.map((path) => [path, this.data.boards![path]!] as const)];
    return all.map(([id, text]) => ({ id, title: boardTitle(id, readCanvas(text)), own: own.includes(id), board: viewBoard(id, readCanvas(text), []) }));
  }

  async createBoardFrom(title: string, project: string | null, template: string): Promise<string> {
    const text = SHIPPED[template] ?? (template.startsWith("templates/") ? this.data.boards?.[template] : undefined);
    if (text === undefined) throw new Error(`No board template ${template}`);
    const name = checkedTitle(title);
    const canvas = readCanvas(text);
    extras(canvas).title = name;
    const path = this.freeBoard(folderOf(project), slugify(name));
    this.saveCanvas(path, canvas);
    return path;
  }

  async saveBoardTemplate(path: string, title: string): Promise<string> {
    const name = checkedTitle(title);
    const canvas = this.canvas(path);
    const all = extras(canvas);
    all.title = name;
    delete all.source;
    const target = this.freeBoard("templates/boards", slugify(name));
    this.saveCanvas(target, canvas);
    return target;
  }

  private freeBoard(dir: string, stem: string): string {
    let path = `${dir}/${stem}.canvas`;
    for (let n = 2; this.data.boards?.[path] !== undefined; n++) path = `${dir}/${stem}-${n}.canvas`;
    return path;
  }

  async createBoard(title: string, project: string | null): Promise<string> {
    const name = checkedTitle(title);
    const path = this.freeBoard(folderOf(project), slugify(name));
    this.saveCanvas(path, { nodes: [], edges: [], "x-kasten": { title: name } });
    return path;
  }

  /** Puts the board at `target` as `title`, and what named it goes there. */
  private async resettle(path: string, target: string, title: string): Promise<BoardMoved> {
    const boards = this.data.boards!;
    const canvas = this.canvas(path);
    const was = { path, title: boardTitle(path, canvas) };
    const follow = followBoard(was, target, (await this.boards()).filter((b) => b.path !== path));
    if (title !== was.title || boardTitle(target, canvas) !== title) extras(canvas).title = title;
    delete boards[path];
    boards[target] = writeCanvas(canvas);
    const relinked = new Set<string>();
    for (const [note, file] of Object.entries(this.data.files)) {
      const parts = splitFrontmatter(file.text);
      const body = follow(parts.body);
      if (body === null) continue;
      this.put(note, parts.prefix + body);
      relinked.add(note);
    }
    for (const changed of [...relinkBoards(boards, [[path, target]]), ...followOnBoards(boards, follow)]) relinked.add(changed);
    this.persist();
    return { path: target, moves: path === target ? [] : [[path, target]], relinked: [...relinked] };
  }

  async renameBoard(path: string, title: string): Promise<BoardMoved> {
    const name = checkedTitle(title);
    if (boardTitle(path, this.canvas(path)) === name) return { path, moves: [], relinked: [] };
    const stem = slugify(name);
    const now = nameOf(path).replace(/\.canvas$/, "").toLowerCase();
    const keeps = now === stem || (now.startsWith(`${stem}-`) && /^\d{1,3}$/.test(now.slice(stem.length + 1)));
    return this.resettle(path, keeps ? path : this.freeBoard(path.slice(0, path.lastIndexOf("/")), stem), name);
  }

  async moveBoard(path: string, project: string | null): Promise<BoardMoved> {
    const title = boardTitle(path, this.canvas(path));
    const dir = folderOf(project);
    if (path.slice(0, path.lastIndexOf("/")) === dir) return { path, moves: [], relinked: [] };
    return this.resettle(path, this.freeBoard(dir, nameOf(path).replace(/\.canvas$/, "")), title);
  }

  async duplicateBoard(path: string): Promise<string> {
    const canvas = this.canvas(path);
    const title = boardTitle(path, canvas);
    const taken = new Set((await this.boards()).map((b) => b.title.toLowerCase()));
    let name = `${title} copy`;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${title} copy ${n}`;
    const all = extras(canvas);
    all.title = name;
    // A copy of a page's mind map is a board of its own.
    delete all.source;
    const target = this.freeBoard(path.slice(0, path.lastIndexOf("/")), slugify(name));
    this.saveCanvas(target, canvas);
    return target;
  }

  async addToBoard(board: string, notes: string[]): Promise<BoardAdded> {
    const canvas = this.canvas(board);
    const added = addFiles(canvas, notes);
    this.saveCanvas(board, canvas);
    return added;
  }

  async addSticky(board: string, text: string, at?: [number, number]): Promise<string> {
    const canvas = this.canvas(board);
    const id = addSticky(canvas, text, at);
    this.saveCanvas(board, canvas);
    return id;
  }

  async connect(board: string, from: string, to: string, label?: string): Promise<string> {
    const view = await this.board(board);
    const canvas = this.canvas(board);
    const id = connect(canvas, findNode(view, from), findNode(view, to), label);
    this.saveCanvas(board, canvas);
    return id;
  }

  async group(board: string, nodes: string[], label: string): Promise<string> {
    const view = await this.board(board);
    const canvas = this.canvas(board);
    const id = group(canvas, nodes.map((n) => findNode(view, n)), label);
    this.saveCanvas(board, canvas);
    return id;
  }
}
