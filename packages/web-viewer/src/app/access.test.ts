import { describe, expect, it } from "vitest";

import { FakeGitHub, type FakeOptions } from "../fake/github";
import { GitHub } from "../github/client";
import { checkAccess } from "./access";

const TOKEN = "github_pat_11ABCDEFG0123456789_abc";
const check = (given: Partial<{ token: string; repo: string; branch: string }> = {}, options: FakeOptions = {}, change?: (hub: FakeGitHub) => void) => {
  const hub = new FakeGitHub({ "a.md": "A", ".kasten/config.yaml": "name: Notes" }, { token: TOKEN, ...options });
  change?.(hub);
  return checkAccess({ token: TOKEN, repo: "", branch: "", ...given }, (token) => new GitHub({ token, fetch: hub.fetch }));
};

describe("signing in", () => {
  it("finds the one repository a token opens, by itself", async () => {
    expect(await check()).toEqual({ ok: true, account: { owner: "sam", name: "notes", branch: "main", token: TOKEN }, warnings: [] });
    expect(await check({ repo: "https://github.com/Sam/Notes" })).toMatchObject({ ok: true, account: { owner: "sam", name: "notes" } });
  });

  it("finds the branch with the notes: the default one, else main", async () => {
    const on = (branch: string, defaultBranch: string) => check({}, { branch, defaultBranch }, (hub) => hub.others.add(defaultBranch === branch ? "main" : defaultBranch));
    expect(await on("trunk", "trunk")).toMatchObject({ ok: true, account: { branch: "trunk" } });
    expect(await on("main", "trunk")).toMatchObject({ ok: true, account: { branch: "main" } });
    // What a rewritten backup left behind is not the notes, even as the default branch.
    const aside = "kasten/recovered-2026-10-07";
    expect(await on(aside, aside)).toMatchObject({ ok: false, about: "notes" });
    expect(await check({ branch: " notes " }, { branch: "notes" })).toMatchObject({ ok: true, account: { branch: "notes" } });
  });

  it("says plainly that the computer has sent nothing yet", async () => {
    const why = expect.stringContaining("has not sent any notes to sam/notes yet") as string;
    expect(await check({}, {}, (hub) => hub.remove(".kasten/config.yaml"))).toMatchObject({ ok: false, about: "notes", why });
    expect(await check({}, {}, (hub) => hub.fail({ on: "/git/trees/", status: 409, message: "Git Repository is empty." }))).toMatchObject({ ok: false, about: "notes", why });
  });

  it("says what is wrong, and where", async () => {
    expect(await check({ token: "ghp_abc" })).toMatchObject({ ok: false, about: "token", why: expect.stringContaining("classic") });
    expect(await check({ token: `${TOKEN}x` })).toMatchObject({ ok: false, about: "token", why: expect.stringContaining("does not accept") });
    expect(await check({ repo: "sam/other" })).toMatchObject({ ok: false, about: "repo", why: expect.stringContaining("sam/other") });
    expect(await check({ repo: "notes" })).toMatchObject({ ok: false, about: "repo" });
    expect(await check({ branch: "gone" }, {}, (hub) => hub.remove(".kasten/config.yaml"))).toMatchObject({ ok: false, about: "branch" });
    expect(await check({ branch: "other" })).toMatchObject({ ok: false, branch: "main", why: expect.stringContaining("no branch named other") });
    expect(await check({}, {}, (hub) => (hub.offline = true))).toMatchObject({ ok: false, why: "No connection to GitHub right now." });
  });

  it("warns about a public repository and a token that may only read, and changes nothing", async () => {
    let hub!: FakeGitHub;
    const access = await check({}, { private: false }, (made) => ((hub = made).writable = false));
    expect(access).toMatchObject({ ok: true, warnings: [expect.stringContaining("public"), expect.stringContaining("only read")] });
    expect([...hub.files.keys()]).toEqual(["a.md", ".kasten/config.yaml"]);
  });
});
