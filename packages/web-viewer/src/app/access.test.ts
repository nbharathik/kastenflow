import { describe, expect, it } from "vitest";

import { FakeGitHub, type FakeOptions } from "../fake/github";
import { GitHub } from "../github/client";
import { checkAccess } from "./access";

const TOKEN = "github_pat_11ABCDEFG0123456789_abc";
const check = (given: Partial<{ token: string; repo: string; branch: string }> = {}, options: FakeOptions = {}, change?: (hub: FakeGitHub) => void) => {
  const hub = new FakeGitHub({ "a.md": "A" }, { token: TOKEN, ...options });
  change?.(hub);
  return checkAccess({ token: TOKEN, repo: "", branch: "", ...given }, (token) => new GitHub({ token, fetch: hub.fetch }));
};

describe("signing in", () => {
  it("finds the one repository a token opens, by itself", async () => {
    expect(await check()).toEqual({ ok: true, account: { owner: "sam", name: "notes", branch: "kasten-sync", token: TOKEN }, warnings: [] });
    expect(await check({ repo: "https://github.com/Sam/Notes" })).toMatchObject({ ok: true, account: { owner: "sam", name: "notes" } });
  });

  it("says what is wrong, and where", async () => {
    expect(await check({ token: "ghp_abc" })).toMatchObject({ ok: false, about: "token", why: expect.stringContaining("classic") });
    expect(await check({ token: `${TOKEN}x` })).toMatchObject({ ok: false, about: "token", why: expect.stringContaining("does not accept") });
    expect(await check({ repo: "sam/other" })).toMatchObject({ ok: false, about: "repo", why: expect.stringContaining("sam/other") });
    expect(await check({ repo: "notes" })).toMatchObject({ ok: false, about: "repo" });
    expect(await check({ branch: "gone" })).toMatchObject({ ok: false, about: "branch" });
    expect(await check({}, { branch: "main" })).toMatchObject({ ok: false, branch: "main" });
    expect(await check({}, {}, (hub) => (hub.offline = true))).toMatchObject({ ok: false, why: "No connection to GitHub right now." });
  });

  it("warns about a public repository and a token that may only read, and changes nothing", async () => {
    let hub!: FakeGitHub;
    const access = await check({}, { private: false }, (made) => ((hub = made).writable = false));
    expect(access).toMatchObject({ ok: true, warnings: [expect.stringContaining("public"), expect.stringContaining("only read")] });
    expect([...hub.files.keys()]).toEqual(["a.md"]);
  });
});
