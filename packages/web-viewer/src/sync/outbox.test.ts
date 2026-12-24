import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeCapture } from "../capture/file";
import { FakeGitHub } from "../fake/github";
import { GitHub } from "../github/client";
import { troubleOf } from "../github/errors";
import { MemoryStore } from "../store/store";
import { Outbox } from "./outbox";

const repo = { owner: "sam", name: "notes" };
let hub: FakeGitHub;
let store: MemoryStore;
let sent: string[];

/** The page as it is after it was closed and opened again: only the store and GitHub are the same. */
const open = () => {
  const outbox = new Outbox({ store, sent: (c) => (sent.push(c.id), Promise.resolve()), changed: () => undefined, pause: () => Promise.resolve() });
  const github = new GitHub({ token: "github_pat_sample", fetch: hub.fetch });
  return { outbox, send: () => outbox.send(github, repo, "kasten-sync") };
};
const failure = (work: Promise<void>) => work.then(() => "none", troubleOf);
const kept = () => [...hub.files.keys()].filter((path) => path.startsWith("inbox/web/"));

beforeEach(() => {
  hub = new FakeGitHub({ "library/a.md": "A" });
  store = new MemoryStore();
  sent = [];
});

describe("captures waiting to be sent", () => {
  it("adds one new file each, in one commit each, and changes nothing else", async () => {
    const { outbox, send } = open();
    const one = makeCapture("One");
    await outbox.keep(one);
    await outbox.keep(makeCapture("Two", { day: "2026-10-07" }));
    await send();
    expect(kept()).toHaveLength(2);
    expect(hub.read(one.path)).toBe(one.text);
    expect(hub.commits.slice(1).map((c) => c.message)).toEqual(["Add a note from the web", "Add a journal line from the web"]);
    expect(hub.read("library/a.md")).toBe("A");
    expect(await outbox.waiting()).toEqual([]);
    expect(sent).toHaveLength(2);
  });

  it("keeps them while there is no connection, through closing the page", async () => {
    hub.offline = true;
    const first = open();
    await first.outbox.keep(makeCapture("Offline"));
    expect(await failure(first.send())).toBe("offline");
    hub.offline = false;
    const second = open();
    expect(await second.outbox.waiting()).toHaveLength(1);
    await second.send();
    expect(kept()).toHaveLength(1);
  });

  it("never sends one twice when the answer was lost, even after the computer has taken the file in", async () => {
    const first = open();
    const capture = makeCapture("Once");
    await first.outbox.keep(capture);
    hub.fail({ on: "PUT", lost: true });
    expect(await failure(first.send())).toBe("offline");
    hub.remove(capture.path);
    await open().send();
    expect(kept()).toEqual([]);
    expect(hub.log.filter((line) => line.startsWith("PUT"))).toHaveLength(1);
    expect(sent).toEqual([capture.id]);
  });

  it("sends each once when two calls come at the same time", async () => {
    const { outbox, send } = open();
    await outbox.keep(makeCapture("A"));
    const both = Promise.all([send(), send()]);
    await outbox.keep(makeCapture("B"));
    await both;
    expect(hub.log.filter((line) => line.startsWith("PUT"))).toHaveLength(2);
    expect(await outbox.waiting()).toEqual([]);
  });

  it("tries again when the branch moved, and counts a file that is there as sent", async () => {
    const { outbox, send } = open();
    await outbox.keep(makeCapture("A"));
    hub.fail({ on: "PUT", status: 409, times: 3 });
    await send();
    expect(kept()).toHaveLength(1);
    const again = makeCapture("B");
    hub.set(again.path, again.text);
    await outbox.keep(again);
    await send();
    expect(await outbox.waiting()).toEqual([]);
  });

  it("sends the others when GitHub does not take one, and says which", async () => {
    const { outbox, send } = open();
    const bad = makeCapture("A secret");
    await outbox.keep(bad);
    await outbox.keep(makeCapture("Good one"));
    await outbox.keep(makeCapture("Good two", { day: "2026-10-07" }));
    hub.fail({ on: bad.id, status: 409, message: "Repository rule violations found", times: 2 });
    await send();
    expect(kept()).toHaveLength(2);
    expect(await outbox.waiting()).toMatchObject([{ id: bad.id, stuck: "refused", typed: "A secret" }]);
    // It never holds up a later one, and goes once GitHub takes it.
    await outbox.keep(makeCapture("Later"));
    await open().send();
    expect(kept()).toHaveLength(3);
    await open().send();
    expect(kept()).toHaveLength(4);
    expect(await outbox.waiting()).toEqual([]);
  });

  it("goes past one whose branch keeps moving, and never sends a lost one twice", async () => {
    const { outbox, send } = open();
    const [lost, next] = [makeCapture("Lost"), makeCapture("Next")];
    await outbox.keep(lost);
    hub.fail({ on: "PUT", lost: true });
    await failure(send());
    hub.remove(lost.path);
    await outbox.keep(next);
    hub.fail({ on: "/commits", status: 409 });
    await send();
    expect(kept()).toEqual([next.path]);
    await send();
    expect(kept()).toEqual([next.path]);
    expect(await outbox.waiting()).toEqual([]);
  });

  it("lets go only of what GitHub refused", async () => {
    const { outbox, send } = open();
    const [bad, good] = [makeCapture("Bad", { now: new Date(1000) }), makeCapture("Good", { now: new Date(2000) })];
    await outbox.keep(bad);
    await outbox.keep(good);
    hub.fail({ on: bad.id, status: 422, message: "Repository rule violations found" });
    hub.fail({ on: good.id, status: 502 });
    expect(await failure(send())).toBe("server");
    await outbox.drop(good.id);
    await outbox.drop(bad.id);
    expect((await outbox.waiting()).map((c) => c.id)).toEqual([good.id]);
  });

  it.each([
    ["token", { status: 401 }],
    ["forbidden", { status: 403, message: "Resource not accessible by personal access token" }],
    ["wait", { status: 403, headers: { "retry-after": "30" } }],
    ["wait", { status: 429 }],
    ["wait", { status: 403, message: "You have exceeded a secondary rate limit" }],
    ["server", { status: 502 }],
    ["missing", { status: 404 }],
  ] as const)("keeps everything when GitHub says no (%s)", async (trouble, fault) => {
    const { outbox, send } = open();
    await outbox.keep(makeCapture("A"));
    await outbox.keep(makeCapture("B"));
    hub.fail({ on: "PUT", ...fault });
    expect(await failure(send())).toBe(trouble);
    expect(await outbox.waiting()).toHaveLength(2);
    await send();
    expect(kept()).toHaveLength(2);
    expect(await outbox.waiting()).toEqual([]);
  });
});

/** The browser's locks as two tabs see them: who asks for one that is held waits until it is free, or until the time given is up. */
function locks() {
  const waiting: (() => void)[] = [];
  let held = false;
  const request = async (_name: string, { signal }: { signal: AbortSignal }, work: () => Promise<void>) => {
    if (held)
      await new Promise<void>((resolve, reject) => {
        waiting.push(resolve);
        signal.addEventListener("abort", () => reject(signal.reason as Error));
      });
    held = true;
    try {
      await work();
    } finally {
      held = false;
      waiting.shift()?.();
    }
  };
  return { request } as unknown as LockManager;
}

describe("two open tabs", () => {
  const tab = (shared: LockManager, sent: () => Promise<void>, turn?: number) => {
    const outbox = new Outbox({ store, sent, changed: () => undefined, pause: () => Promise.resolve(), locks: shared, turn });
    const github = new GitHub({ token: "github_pat_sample", fetch: hub.fetch });
    return { outbox, send: () => outbox.send(github, repo, "kasten-sync") };
  };

  it("take turns", async () => {
    const shared = locks();
    let finish = () => undefined as void;
    const slow = tab(shared, () => new Promise((resolve) => (finish = resolve)));
    const quick = tab(shared, () => Promise.resolve());
    await slow.outbox.keep(makeCapture("Once"));
    const first = slow.send();
    await vi.waitFor(() => expect(kept()).toHaveLength(1));
    let done = false;
    const second = quick.send().then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(done).toBe(false);
    finish();
    await Promise.all([first, second]);
    expect(kept()).toHaveLength(1);
    expect(await quick.outbox.waiting()).toEqual([]);
  });

  it("do not wait for ever for one that fell asleep, and still send once", async () => {
    const shared = locks();
    const asleep = tab(shared, () => new Promise(() => undefined));
    const awake = tab(shared, () => Promise.resolve(), 30);
    await asleep.outbox.keep(makeCapture("From the tab that sleeps"));
    void asleep.send();
    await vi.waitFor(() => expect(kept()).toHaveLength(1));
    await awake.outbox.keep(makeCapture("From the other"));
    await awake.send();
    expect(kept()).toHaveLength(2);
    expect(hub.commits).toHaveLength(3);
    expect(await awake.outbox.waiting()).toEqual([]);
  });
});
