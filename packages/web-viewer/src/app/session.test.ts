import { beforeEach, describe, expect, it, vi } from "vitest";

import { Library } from "../engine/library";
import { FakeGitHub } from "../fake/github";
import { GitHub } from "../github/client";
import { MemoryStore } from "../store/store";
import { Session, type Account } from "./session";

const account: Account = { owner: "sam", name: "notes", branch: "main", token: "github_pat_sample" };
let hub: FakeGitHub;
/** What is on the device: it stays when the page is closed. */
let disk: { own: Map<string, Map<string, unknown>>; notes: Map<string, Map<string, unknown>> };

const open = () => new Session({ own: new MemoryStore(disk.own), pictures: new MemoryStore(disk.notes), engine: () => new Library(new MemoryStore(disk.notes)), github: (token) => new GitHub({ token, fetch: hub.fetch }), gather: 0 });
/** Lets what was started and not waited for come to its end. */
const settle = async (session?: Session) => {
  await new Promise((resolve) => setTimeout(resolve, 60));
  if (session) await vi.waitFor(() => expect([session.get().sync.phase, session.get().sending === "now"]).toEqual(["idle", false]), { timeout: 5000 });
  await new Promise((resolve) => setTimeout(resolve, 20));
};
const left = () => [...disk.own, ...disk.notes].filter(([, rows]) => rows.size > 0).map(([table]) => table);

beforeEach(() => {
  // All tabs of these tests live in one process, where one that never ends would keep the browser's lock for every test after it.
  vi.stubGlobal("navigator", {});
  hub = new FakeGitHub({ "library/a.md": "---\ntitle: Harbour\n---\nThe lighthouse ![](../assets/p.png)", "assets/p.png": "PNG" });
  disk = { own: new Map(), notes: new Map() };
});

describe("a session", () => {
  it("takes a capture before the notes are open", async () => {
    await open().signIn(account);
    const never = new Promise<never>(() => undefined);
    const session = new Session({ own: new MemoryStore(disk.own), pictures: new MemoryStore(disk.notes), engine: () => ({ open: () => never, addSent: () => never }) as never, github: (token) => new GitHub({ token, fetch: hub.fetch }), gather: 0 });
    void session.start();
    await vi.waitFor(() => expect(session.get().status).toBe("in"));
    const path = await session.capture("Before anything else");
    expect(session.get().waiting.has(path)).toBe(true);
  });

  it("signs in, reads, and is there again after a reload without a connection", async () => {
    const first = open();
    await first.start();
    expect(first.get().status).toBe("out");
    await first.signIn(account);
    await settle(first);
    expect(first.get().vault.library.map((n) => n.title)).toEqual(["Harbour"]);
    hub.offline = true;
    const second = open();
    await second.start();
    expect(second.get()).toMatchObject({ status: "in", place: { owner: "sam", name: "notes", branch: "main" } });
    expect(second.get().vault.library).toHaveLength(1);
    expect(JSON.stringify(second.get())).not.toContain("github_pat");
    await second.refresh();
    expect(second.get().sync).toMatchObject({ phase: "idle", trouble: "offline" });
  });

  it("captures online and offline, shows it at once, and sends it once the connection is back", async () => {
    const session = open();
    await session.signIn(account);
    await settle(session);
    hub.offline = true;
    const path = await session.capture("Went for a walk", "2026-10-07");
    await settle(session);
    expect(session.get().waiting.has(path)).toBe(true);
    expect(session.get().sending).toBe("offline");
    expect(session.get().vault.lines.get("2026-10-07")).toHaveLength(1);
    const later = open();
    await later.start();
    expect(later.get().waiting.size).toBe(1);
    hub.offline = false;
    await later.refresh();
    await settle(later);
    expect(later.get().waiting.size).toBe(0);
    expect(later.get().vault.lines.get("2026-10-07")).toHaveLength(1);
    expect(hub.files.has(path)).toBe(true);
  });

  it("keeps notes and captures through a token that has run out", async () => {
    const session = open();
    await session.signIn(account);
    await settle(session);
    hub.options.token = "github_pat_new";
    await session.capture("Still here");
    await session.refresh();
    expect([session.get().sync.trouble, session.get().sending, session.get().vault.library.length]).toEqual(["token", "token", 1]);
    await session.renewToken("github_pat_new");
    await settle(session);
    expect([session.get().sync.trouble, session.get().sending, session.get().waiting.size]).toEqual([null, "", 0]);
  });

  it("signs out leaving nothing behind, not even from work that was still under way", async () => {
    const session = open();
    await session.signIn(account);
    await settle(session);
    await session.capture("On its way");
    for (let i = 0; i < 200; i++) hub.set(`library/more${i}.md`, `More ${i}`);
    const busy = session.refresh();
    const picture = session.pictures.address("assets/p.png", session.get().files.get("assets/p.png")!.sha).catch(() => "");
    await session.signOut();
    await Promise.all([busy, picture]);
    await settle();
    expect(session.get()).toMatchObject({ status: "out", place: null });
    expect(session.get().vault.notes).toEqual([]);
    expect(left()).toEqual([]);
    const next = open();
    await next.start();
    expect(next.get().status).toBe("out");
  });

  it("signs out at once while the engine is busy, and starts no other", async () => {
    await open().signIn(account);
    const never = new Promise<never>(() => undefined);
    const end = vi.fn();
    const engine = vi.fn(() => ({ open: () => never, addSent: () => never, destroy: () => never, end }) as never);
    const told = vi.fn(() => expect(disk.own.size).toBe(0));
    const session = new Session({ own: new MemoryStore(disk.own), pictures: new MemoryStore(disk.notes), engine, github: (token) => new GitHub({ token, fetch: hub.fetch }), gather: 0, tell: told });
    void session.start();
    await vi.waitFor(() => expect(session.get().status).toBe("in"));
    await session.signOut();
    void session.engine;
    expect([session.get().status, left(), end.mock.calls.length, engine.mock.calls.length, told.mock.calls]).toEqual(["out", [], 1, 1, [["out"]]]);
  });

  it("deletes all it can when one part is held, says so, and can be asked again", async () => {
    const first = open();
    await first.signIn(account);
    await settle(first);
    expect(left()).toContain("texts");
    const pictures = new MemoryStore(disk.notes);
    const own = new MemoryStore(disk.own);
    const held = vi.spyOn(own, "destroy").mockRejectedValueOnce(new Error("held"));
    const session = new Session({ own, pictures, engine: () => new Library(new MemoryStore(disk.notes)), github: (token) => new GitHub({ token, fetch: hub.fetch }), gather: 0 });
    await session.start();
    await expect(session.signOut()).rejects.toThrow("held");
    expect(disk.notes.size).toBe(0);
    held.mockRestore();
    await session.signOut();
    expect([session.get().status, left()]).toEqual(["out", []]);
  });

  it("deletes notes that were left without an account, before the next one signs in", async () => {
    disk.notes.set("texts", new Map([["library/old.md", { path: "library/old.md", sha: "1", text: "x" }]]));
    disk.own.set("outbox", new Map([["1", { id: "1" }]]));
    const sweep = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      disk.notes.clear();
    });
    const session = new Session({ own: new MemoryStore(disk.own), pictures: new MemoryStore(disk.notes), engine: () => (expect(disk.notes.size).toBe(0), new Library(new MemoryStore(disk.notes))), github: (token) => new GitHub({ token, fetch: hub.fetch }), gather: 0, sweep });
    await session.start();
    expect(session.get().status).toBe("out");
    // What a person wrote and nobody has yet is not swept away.
    expect(left()).toContain("outbox");
    disk.own.clear();
    await session.signIn(account);
    await settle(session);
    expect([sweep.mock.calls.length, session.get().vault.library.map((n) => n.title)]).toEqual([1, ["Harbour"]]);
  });

  it("does not bring back a line whose answer was lost and which the computer has taken in", async () => {
    const session = open();
    await session.signIn(account);
    await settle(session);
    hub.fail({ on: "PUT", lost: true });
    const path = await session.capture("Ghost line", "2026-10-07");
    await settle(session);
    expect(session.get().waiting.has(path)).toBe(true);
    hub.remove(path);
    await session.refresh();
    await settle(session);
    expect(session.get().waiting.size).toBe(0);
    expect(session.get().vault.at(path)).toBeUndefined();
    const later = open();
    await later.start();
    expect(later.get().vault.at(path)).toBeUndefined();
  });

  it("shows in every open tab what one of them captured and sent", async () => {
    const tabs: Session[] = [];
    const tab = () => {
      const session: Session = new Session({
        own: new MemoryStore(disk.own),
        pictures: new MemoryStore(disk.notes),
        engine: () => new Library(new MemoryStore(disk.notes)),
        github: (token) => new GitHub({ token, fetch: hub.fetch }),
        gather: 0,
        tell: (news) => news !== "out" && tabs.filter((other) => other !== session).forEach((other) => void other.hear(news)),
      });
      tabs.push(session);
      return session;
    };
    const one = tab();
    await one.signIn(account);
    await settle(one);
    const two = tab();
    await two.start();
    hub.offline = true;
    const path = await one.capture("From the first tab");
    await settle(one);
    expect(two.get().waiting.has(path)).toBe(true);
    hub.offline = false;
    await one.refresh();
    await settle(two);
    expect([one.get().waiting.size, two.get().waiting.size]).toEqual([0, 0]);
    expect(two.get().vault.at(path)).toBeDefined();
    expect(hub.log.filter((line) => line.startsWith("PUT"))).toHaveLength(1);
  });

  it("keeps to the time GitHub gave, unless a person asks", async () => {
    const session = open();
    await session.signIn(account);
    await settle(session);
    hub.fail({ on: "PUT", status: 403, headers: { "retry-after": "600" } });
    await session.capture("One");
    await settle(session);
    expect(session.get().sending).toBe("wait");
    await session.capture("Two");
    await session.refresh(false);
    await settle(session);
    expect(session.get().waiting.size).toBe(2);
    expect(hub.log.filter((line) => line.startsWith("PUT"))).toHaveLength(1);
    await session.refresh();
    expect([session.get().waiting.size, session.get().sending]).toEqual([0, ""]);
  });

  it("finds the notes by itself when its branch is gone, and sends there what waits, each once", async () => {
    hub.options.branch = "old";
    hub.set(".kasten/config.yaml", "name: Notes");
    const first = open();
    await first.signIn({ ...account, branch: "old" });
    await settle(first);
    hub.fail({ on: "PUT", lost: true });
    const arrived = await first.capture("Arrived, but nobody said so");
    hub.offline = true;
    const waits = await first.capture("Still waits");
    await settle(first);
    expect(first.get().waiting.size).toBe(2);
    hub.offline = false;
    hub.options.branch = "main";
    const later = open();
    await later.start();
    expect(later.get().place?.branch).toBe("old");
    await later.refresh();
    await settle(later);
    expect(later.get()).toMatchObject({ place: { branch: "main" }, sync: { trouble: null }, sending: "" });
    expect([later.get().waiting.size, hub.files.has(arrived), hub.files.has(waits)]).toEqual([0, true, true]);
    expect(hub.commits.filter((commit) => commit.path === arrived)).toHaveLength(1);
    expect(later.get().vault.library).toHaveLength(1);
    const after = open();
    await after.start();
    expect(after.get().place?.branch).toBe("main");
  });

  it("stays where it is while no branch holds notes, and keeps what waits", async () => {
    const session = open();
    await session.signIn({ ...account, branch: "old" });
    await session.capture("Keep me");
    await settle(session);
    await session.refresh();
    expect(session.get()).toMatchObject({ place: { branch: "old" }, sync: { trouble: "missing" }, sending: "missing" });
    expect(session.get().waiting.size).toBe(1);
  });

  it("reads another branch without mixing the two", async () => {
    const session = open();
    hub.options.branch = "old";
    await session.signIn({ ...account, branch: "old" });
    await settle(session);
    hub.options.branch = "main";
    hub.remove("library/a.md");
    hub.set("library/b.md", "---\ntitle: Station\n---\n");
    await session.changeBranch("main");
    await settle(session);
    expect(session.get().vault.library.map((n) => n.title)).toEqual(["Station"]);
  });
});
