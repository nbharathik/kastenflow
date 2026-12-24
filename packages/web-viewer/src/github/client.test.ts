import { describe, expect, it } from "vitest";

import { FakeGitHub } from "../fake/github";
import { GitHub } from "./client";
import { GitHubError, sayTrouble, troubleOf } from "./errors";
import { checkToken, parseRepo } from "./token";

const repo = { owner: "sam", name: "notes" };
const setUp = (files = { "a.md": "A", "b/c d.md": "C", ".kasten/x": "X" }) => {
  const hub = new FakeGitHub(files);
  return { hub, github: new GitHub({ token: "github_pat_sample", fetch: hub.fetch }) };
};

describe("GitHub", () => {
  it("gives every file in one call, and says when nothing changed without using up the hour", async () => {
    const { hub, github } = setUp();
    const first = await github.tree(repo, "kasten-sync");
    expect(first.entries!.map((e) => e.path)).toEqual(["a.md", "b/c d.md", ".kasten/x"]);
    // The hash is the one Git gives, so it names the content.
    expect(first.entries![0]!.sha).toBe("8c7e5a667f1b771847fe88c01c3de34413a1b220");
    const { left } = github.allowance;
    expect((await github.tree(repo, "kasten-sync", first.etag)).entries).toBeNull();
    expect(github.allowance.left).toBe(left);
    hub.set("new.md", "N");
    expect((await github.tree(repo, "kasten-sync", first.etag)).entries).toHaveLength(4);
    expect(await github.text(repo, first.entries![1]!.sha)).toBe("C");
  });

  it("walks a vault too large for one answer, without the folders nobody sees", async () => {
    const { hub, github } = setUp();
    hub.truncate = true;
    expect((await github.tree(repo, "kasten-sync")).entries!.map((e) => e.path).sort()).toEqual(["a.md", "b/c d.md"]);
  });

  it("sends the token in one header only, and never lets the browser keep an answer", async () => {
    const seen: [string, RequestInit][] = [];
    const github = new GitHub({ token: "github_pat_secret", fetch: (url, init) => (seen.push([url, init]), Promise.resolve(new Response("{}", { status: 500 }))) });
    const error: unknown = await github.repository(repo).catch((e: unknown) => e);
    const [[url, init]] = seen as [[string, RequestInit]];
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer github_pat_secret");
    expect(init).toMatchObject({ cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    expect(JSON.stringify(error) + String(error) + (error as Error).stack + sayTrouble(error)).not.toContain("secret");
  });

  it("knows when it may ask again", async () => {
    const { hub, github } = setUp();
    hub.left = 0;
    const error = await github.tree(repo, "kasten-sync").catch((e: unknown) => e as GitHubError);
    expect(troubleOf(error)).toBe("wait");
    expect(Math.abs((error as GitHubError).until - hub.resets)).toBeLessThan(1001);
    expect(sayTrouble(error)).toMatch(/Try again at \d\d:\d\d\./);
  });

  it("tells being asked to slow down from a token that may not", async () => {
    const { hub, github } = setUp();
    const ask = (message: string, status = 403) => {
      hub.fail({ status, message });
      return github.tree(repo, "kasten-sync").then(() => null, (e: unknown) => e as GitHubError);
    };
    // Only words say it: no time to wait, and requests of the hour still left.
    const slow = await ask("You have exceeded a secondary rate limit. Please wait a few minutes before you try again.");
    expect(troubleOf(slow)).toBe("wait");
    expect(slow!.until - Date.now()).toBeGreaterThan(55_000);
    expect(slow!.until - Date.now()).toBeLessThan(65_000);
    expect(troubleOf(await ask("Resource not accessible by personal access token"))).toBe("forbidden");
    expect(troubleOf(await ask("Repository rule violations found\n\nSecret detected in content", 409))).toBe("refused");
    expect(troubleOf(await ask("is at 1234 but expected 5678", 409))).toBe("conflict");
  });

  it("finds out what a token opens and whether it may write", async () => {
    const { hub, github } = setUp();
    expect(await github.repositories()).toEqual([{ ...repo, private: true, defaultBranch: "main" }]);
    expect([await github.hasBranch(repo, "kasten-sync"), await github.hasBranch(repo, "main")]).toEqual([true, false]);
    expect(await github.mayWrite(repo)).toBe(true);
    hub.writable = false;
    expect(await github.mayWrite(repo)).toBe(false);
    expect(hub.commits).toHaveLength(3);
  });
});

describe("what a person pastes", () => {
  it("takes only a token for one repository", () => {
    expect(checkToken(" github_pat_11ABCDEFG0123456789_abc\n")).toEqual({ ok: true, token: "github_pat_11ABCDEFG0123456789_abc" });
    for (const bad of ["", "ghp_0123456789012345678901234567890123456", "gho_x", "0123456789012345678901234567890123456789", "hello"]) expect(checkToken(bad).ok, bad).toBe(false);
  });

  it("reads a repository from its name or its address", () => {
    for (const typed of ["sam/notes", "https://github.com/sam/notes", "github.com/sam/notes.git", "git@github.com:sam/notes.git", "https://github.com/sam/notes/tree/main", " sam/notes "]) expect(parseRepo(typed), typed).toEqual(repo);
    for (const typed of ["notes", "", "a/b/../c?x", "https://evil.example/sam/notes", "sam/.."]) {
      const found = parseRepo(typed);
      expect(found === null || !found.name.includes(".."), typed).toBe(true);
    }
    expect(parseRepo("https://evil.example/sam/notes")).toBeNull();
  });
});
