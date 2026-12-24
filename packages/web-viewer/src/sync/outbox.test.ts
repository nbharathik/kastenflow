import { beforeEach, describe, expect, it } from "vitest";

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

  it.each([
    ["token", { status: 401 }],
    ["forbidden", { status: 403, message: "Resource not accessible by personal access token" }],
    ["wait", { status: 403, headers: { "retry-after": "30" } }],
    ["wait", { status: 429 }],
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
