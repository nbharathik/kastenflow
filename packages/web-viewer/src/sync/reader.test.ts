import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeCapture } from "../capture/file";
import type { NoteInfo } from "../core/note";
import { Library } from "../engine/library";
import { connect, serve } from "../engine/protocol";
import { FakeGitHub } from "../fake/github";
import { GitHub, type Entry } from "../github/client";
import { troubleOf } from "../github/errors";
import { MemoryStore } from "../store/store";
import { Reader, type SyncState } from "./reader";

const VAULT: Record<string, string> = {
  "library/trip.md": "---\nid: T\ntitle: Trip plan\ntags: [travel]\n---\nTo the harbour.\n\n![[Costs]]\n\n![](../assets/map.png)\n",
  "library/costs.md": "---\ntitle: Costs\n---\n## Food\nMarket [@doe2020]\n\n## Beds\nTent",
  "projects/a/_project.md": "---\ntitle: Alpha\n---\n[[Trip plan]] is next.",
  "journal/2026/2026-10-07.md": "- [ ] Pack [[Trip plan]]",
  "sources/references.bib": "@article{doe2020, author={Doe, Jane and M{\\\"u}ller, Max}, title={Tents}, year=2020}",
  "assets/map.png": "PNG",
  "templates/page.md": "template",
  ".kasten/trash/old.md": "deleted thought",
  ".kasten/config.yaml": "x: y",
};

let hub: FakeGitHub;
let disk: Map<string, Map<string, unknown>>;
let store: MemoryStore;
let clock: number;
let waits: number[];

/** The page as it is after a reload: the same device, a new everything else. */
async function open() {
  const channel = new MessageChannel();
  serve(channel.port2 as never, new Library(store, () => clock));
  channel.port1.start();
  channel.port2.start();
  const engine = connect(channel.port1 as never);
  const notes = new Map<string, NoteInfo>();
  const seen = { files: [] as Entry[], states: [] as SyncState[] };
  const github = new GitHub({ token: "github_pat_sample", fetch: hub.fetch, now: () => clock });
  const reader = new Reader({
    engine,
    github: () => github,
    repo: { owner: "sam", name: "notes" },
    branch: "kasten-sync",
    now: () => clock,
    pause: (ms) => (ms > 500 && waits.push(ms), (clock += ms), Promise.resolve()),
    hooks: {
      notes: (changed, removed) => (changed.forEach((n) => notes.set(n.path, n)), removed.forEach((p) => notes.delete(p))),
      files: (files) => (seen.files = files),
      state: (state) => seen.states.push(state),
    },
  });
  const opened = await engine.open();
  opened.notes.forEach((n) => notes.set(n.path, n));
  reader.start(opened, 0);
  return { engine, reader, notes, github, seen, close: () => (channel.port1.close(), channel.port2.close()) };
}
const blobs = () => hub.log.filter((line) => line.includes("/git/blobs/") || line.includes("/graphql")).length;

beforeEach(() => {
  clock = 1_790_000_000_000;
  waits = [];
  hub = new FakeGitHub(VAULT, { now: () => clock });
  disk = new Map();
  store = new MemoryStore(disk);
});

describe("reading the vault", () => {
  it("fetches every note once and nothing private, and draws a note with what it points at", async () => {
    const { engine, reader, notes, seen } = await open();
    await reader.refresh();
    expect([...notes.keys()].sort()).toEqual(["journal/2026/2026-10-07.md", "library/costs.md", "library/trip.md", "projects/a/_project.md"]);
    expect(seen.files.map((f) => f.path)).toEqual(["sources/references.bib", "assets/map.png"]);
    expect(JSON.stringify([await store.all("texts"), await store.get("state", "tree")])).not.toMatch(/deleted thought|template|\.kasten/);
    const drawn = (await engine.page("library/trip.md"))!;
    expect(drawn.page.blocks.map((b) => b.type)).toEqual(["paragraph", "embed", "figure"]);
    expect(drawn.backlinks.map((b) => [b.title, b.context]).sort()).toEqual([
      ["2026-10-07", "Pack Trip plan"],
      ["Alpha", "Trip plan is next."],
    ]);
    const food = await engine.embed("library/costs.md", "food");
    expect(JSON.stringify(food)).toContain("(Doe and Müller, 2020)");
    expect(JSON.stringify(food)).not.toContain("Beds");
    expect((await engine.search("harb", 10)).rows).toMatchObject([{ title: "Trip plan", place: "Library" }]);
  });

  it("opens without a connection after the first time, everything still there", async () => {
    const first = await open();
    await first.reader.refresh();
    hub.offline = true;
    const { engine, reader, notes, seen } = await open();
    expect(notes.size).toBe(4);
    expect((await engine.page("library/costs.md"))!.page.blocks).toHaveLength(4);
    expect((await engine.search("tent", 10)).rows).toHaveLength(1);
    expect(await reader.refresh().then(() => "", troubleOf)).toBe("offline");
    expect(seen.states.at(-1)).toMatchObject({ phase: "idle", trouble: "offline" });
    expect(notes.size).toBe(4);
  });

  it("fetches only what changed on the next visit, and forgets what is gone", async () => {
    await (await open()).reader.refresh();
    const before = blobs();
    const { reader, notes, engine } = await open();
    await reader.refresh();
    expect(blobs()).toBe(before);
    hub.set("library/costs.md", "---\ntitle: Costs\n---\nCheaper caravan");
    hub.remove("library/trip.md");
    await reader.refresh();
    expect(blobs()).toBe(before + 1);
    expect([notes.has("library/trip.md"), await engine.page("library/trip.md")]).toEqual([false, null]);
    expect((await engine.search("tent", 5)).rows).toEqual([]);
    expect((await engine.search("caravan", 5)).rows).toHaveLength(1);
    expect((await (await open()).engine.search("harbour", 5)).rows).toEqual([]);
  });

  it("goes on where it stopped", async () => {
    hub.bulk = false;
    hub.fail({ on: "/git/blobs/", offline: true });
    const first = await open();
    expect(await first.reader.refresh().then(() => "", troubleOf)).toBe("offline");
    const { reader, notes } = await open();
    await reader.refresh();
    expect(notes.size).toBe(4);
  });

  it("shows one note at once while the rest still comes", async () => {
    hub.fail({ on: "/graphql", offline: true });
    const { reader, engine } = await open();
    await reader.refresh().catch(() => undefined);
    expect(await engine.page("library/costs.md")).toBeNull();
    expect(await reader.fetchNow("library/costs.md")).toBe(true);
    expect((await engine.page("library/costs.md"))!.info.title).toBe("Costs");
    expect(await reader.fetchNow("library/none.md")).toBe(false);
  });
});

describe("GitHub's limits", () => {
  it("reads thousands of notes in few requests", async () => {
    for (let i = 0; i < 2000; i++) hub.set(`library/n${i}.md`, `Note ${i}`);
    const { reader, notes } = await open();
    await reader.refresh();
    expect(notes.size).toBe(2004);
    expect(blobs()).toBeLessThan(50);
    expect(waits).toEqual([]);
  }, 30_000);

  it("waits until GitHub allows more, says so, leaves some for the person, and goes on", async () => {
    hub = new FakeGitHub({}, { now: () => clock, limit: 400 });
    hub.bulk = false;
    for (let i = 0; i < 600; i++) hub.set(`library/n${i}.md`, `Note ${i}`);
    const { reader, notes, seen } = await open();
    await reader.refresh();
    expect(notes.size).toBe(600);
    expect(waits.length).toBeGreaterThan(0);
    const waiting = seen.states.filter((s) => s.phase === "waiting");
    expect(waiting[0]).toMatchObject({ trouble: "wait", total: 600 });
    expect(waiting[0]!.until).toBeGreaterThan(1_790_000_000_000);
    expect(hub.log.length).toBeLessThan(620);
    expect(seen.states.at(-1)).toMatchObject({ phase: "idle", trouble: null, done: 600 });
  }, 30_000);

  it("waits at the very first request too, says until when, and goes on by itself", async () => {
    hub.left = 0;
    const { reader, notes, seen } = await open();
    await reader.refresh();
    expect(notes.size).toBe(4);
    expect(waits).toHaveLength(1);
    const waiting = seen.states.find((s) => s.phase === "waiting")!;
    expect(waiting).toMatchObject({ trouble: "wait", total: 0 });
    expect(waiting.until).toBeGreaterThanOrEqual(1_790_000_000_000 + 3_600_000);
    expect(seen.states.at(-1)).toMatchObject({ phase: "idle", trouble: null });
  });

  it("asks again during a wait only when a person wants it, and then with every lane", async () => {
    for (let i = 0; i < 400; i++) hub.set(`library/n${i}.md`, `Note ${i}`);
    const until = clock + 3_600_000;
    const github = new GitHub({ token: "github_pat_sample", fetch: hub.fetch, now: () => clock });
    const engine = new Library(store, () => clock);
    const states: SyncState[] = [];
    const never = () => new Promise<void>(() => undefined);
    const reader = new Reader({ engine, github: () => github, repo: { owner: "sam", name: "notes" }, branch: "kasten-sync", now: () => clock, pause: never, hooks: { notes: () => undefined, files: () => undefined, state: (s) => states.push(s) } });
    reader.start(await engine.open(), 0);
    hub.fail({ on: "/graphql", status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(until / 1000) }, times: 5 });
    const done = reader.refresh();
    await vi.waitFor(() => expect(hub.log.filter((l) => l.includes("/graphql"))).toHaveLength(5));
    await vi.waitFor(() => expect(states.at(-1)).toMatchObject({ phase: "waiting", until }));
    const asked = hub.log.length;
    void reader.refresh(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(hub.log).toHaveLength(asked);
    void reader.refresh();
    await done;
    expect(states.at(-1)).toMatchObject({ phase: "idle", done: 405 });
  });

  it("does not ask for more, one by one, when many at once are too many", async () => {
    hub.fail({ on: "/graphql", status: 403, message: "You have exceeded a secondary rate limit" });
    const { reader, notes } = await open();
    await reader.refresh();
    expect(notes.size).toBe(4);
    expect(waits).toEqual([60_000]);
    expect(hub.log.filter((line) => line.includes("/git/blobs/"))).toEqual([]);
  });

  it("obeys when told to slow down, and tries a fault again", async () => {
    hub.fail({ on: "/graphql", status: 429, headers: { "retry-after": "7" } });
    hub.fail({ on: "/graphql", status: 502 });
    const { reader, notes } = await open();
    await reader.refresh();
    expect(notes.size).toBe(4);
    expect(waits).toEqual([7000, 1000]);
  });

  it.each([
    ["token", 401],
    ["forbidden", 403],
    ["missing", 404],
  ] as const)("keeps what is here when the branch is closed to it (%s)", async (trouble, status) => {
    await (await open()).reader.refresh();
    const { reader, notes } = await open();
    hub.fail({ on: "/git/trees/", status });
    expect(await reader.refresh().then(() => "", troubleOf)).toBe(trouble);
    expect(notes.size).toBe(4);
  });
});

it("shows a capture at once, even while GitHub still answers with the branch as it was", async () => {
  const { reader, engine, notes } = await open();
  await reader.refresh();
  const capture = makeCapture("Bring the big tent", { now: new Date(clock) });
  const infos = await engine.addSent({ path: capture.path, sha: "x", text: capture.text });
  expect(infos[0]!.title).toBe("Bring the big tent");
  hub.set("library/new.md", "New");
  await reader.refresh();
  expect((await (await open()).engine.open()).notes.some((n) => n.path === capture.path)).toBe(true);
  hub.set(capture.path, capture.text);
  clock += 3_600_000;
  await reader.refresh();
  expect(notes.get(capture.path)?.sha).not.toBe("x");
  hub.remove(capture.path);
  await reader.refresh();
  expect(notes.has(capture.path)).toBe(false);
});

it("forgets a capture the computer took in at once, though GitHub says that nothing changed", async () => {
  const { reader, engine, notes } = await open();
  await reader.refresh();
  const capture = makeCapture("Ghost line", { now: new Date(clock) });
  (await engine.addSent({ path: capture.path, sha: "x", text: capture.text })).forEach((n) => notes.set(n.path, n));
  reader.forget();
  // Sent and taken away again before anybody looked: the branch is as it was.
  await reader.refresh();
  expect(notes.has(capture.path)).toBe(true);
  clock += 130_000;
  await reader.refresh();
  expect(notes.has(capture.path)).toBe(false);
  expect((await (await open()).engine.open()).notes.some((n) => n.path === capture.path)).toBe(false);
  const before = hub.left;
  await reader.refresh();
  expect(hub.left).toBe(before);
});

it("leaves nothing behind", async () => {
  const { reader, engine } = await open();
  await reader.refresh();
  await engine.destroy();
  expect(disk.size).toBe(0);
  await expect(engine.page("library/trip.md")).rejects.toThrow("could not be read");
});
