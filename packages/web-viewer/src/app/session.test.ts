import { beforeEach, describe, expect, it, vi } from "vitest";

import { Library } from "../engine/library";
import { FakeGitHub } from "../fake/github";
import { GitHub } from "../github/client";
import { MemoryStore } from "../store/store";
import { Session, type Account } from "./session";

const account: Account = { owner: "sam", name: "notes", branch: "kasten-sync", token: "github_pat_sample" };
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
    expect(second.get()).toMatchObject({ status: "in", place: { owner: "sam", name: "notes", branch: "kasten-sync" } });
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

  it("reads another branch without mixing the two", async () => {
    const session = open();
    await session.signIn(account);
    await settle(session);
    hub.options.branch = "main";
    hub.remove("library/a.md");
    hub.set("library/b.md", "---\ntitle: Station\n---\n");
    await session.changeBranch("main");
    await settle(session);
    expect(session.get().vault.library.map((n) => n.title)).toEqual(["Station"]);
  });
});
