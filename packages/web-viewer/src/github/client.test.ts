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
    const first = await github.tree(repo, "main");
    expect(first.entries!.map((e) => e.path)).toEqual(["a.md", "b/c d.md", ".kasten/x"]);
    // The hash is the one Git gives, so it names the content.
    expect(first.entries![0]!.sha).toBe("8c7e5a667f1b771847fe88c01c3de34413a1b220");
    const { left } = github.allowance;
    expect((await github.tree(repo, "main", first.etag)).entries).toBeNull();
    expect(github.allowance.left).toBe(left);
    hub.set("new.md", "N");
    expect((await github.tree(repo, "main", first.etag)).entries).toHaveLength(4);
    expect(await github.text(repo, first.entries![1]!.sha)).toBe("C");
  });

  it("walks a vault too large for one answer, without the folders nobody sees", async () => {
    const { hub, github } = setUp();
    hub.truncate = true;
    expect((await github.tree(repo, "main")).entries!.map((e) => e.path).sort()).toEqual(["a.md", "b/c d.md"]);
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
    const error = await github.tree(repo, "main").catch((e: unknown) => e as GitHubError);
    expect(troubleOf(error)).toBe("wait");
    expect(Math.abs((error as GitHubError).until - hub.resets)).toBeLessThan(1001);
    expect(sayTrouble(error)).toMatch(/Try again at \d\d:\d\d\./);
  });

  it("tells being asked to slow down from a token that may not", async () => {
    const { hub, github } = setUp();
    const ask = (message: string, status = 403) => {
      hub.fail({ status, message });
      return github.tree(repo, "main").then(() => null, (e: unknown) => e as GitHubError);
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
    expect([await github.hasBranch(repo, "main"), await github.hasBranch(repo, "gone")]).toEqual([true, false]);
    expect(await github.mayWrite(repo)).toBe(true);
    hub.writable = false;
    expect(await github.mayWrite(repo)).toBe(false);
    expect(hub.commits).toHaveLength(3);
  });
});

describe("what GitHub answers in special cases", () => {
  it("takes no branch by its old name: GitHub leads there to the new one, but reads no files by it", async () => {
    const { hub, github } = setUp();
    hub.oldNames.add("master");
    expect(await github.hasBranch(repo, "master")).toBe(false);
  });

  it("reads a branch with a slash in its name", async () => {
    const { hub, github } = setUp();
    hub.options.branch = "notes/home";
    expect(await github.hasBranch(repo, "notes/home")).toBe(true);
    expect((await github.tree(repo, "notes/home")).entries).toHaveLength(3);
  });

  it("knows an empty repository, which holds nothing yet, from a branch that moved", async () => {
    const { hub, github } = setUp();
    hub.fail({ status: 409, message: "Git Repository is empty.", times: 2 });
    expect(await github.tree(repo, "main").catch(troubleOf)).toBe("missing");
    expect(await github.holdsVault(repo, "main")).toBe(false);
  });

  it("tells a rule of the branch, and a file that is there, from any other no", async () => {
    const { hub, github } = setUp();
    const add = (status: number, message: string) => {
      hub.fail({ status, message });
      return github.addFile(repo, "main", "x.md", "X", "Add").catch(troubleOf);
    };
    expect(await add(409, "Could not create file: Changes must be made through a pull request.")).toBe("refused");
    expect(await add(422, 'Invalid request.\n\n"sha" wasn\'t supplied.')).toBe("exists");
    // Taken for "it is there", a capture would be let go.
    expect(await add(422, "No commit found for SHA: main")).toBe("odd");
  });

  it("waits when too many tries with a token that ran out have closed the door for a while", async () => {
    const { hub, github } = setUp();
    hub.fail({ status: 403, message: "Maximum number of login attempts exceeded. Please try again later." });
    expect(await github.tree(repo, "main").catch(troubleOf)).toBe("wait");
  });

  it("waits for the hour's end when the texts of many files are used up, however GitHub words it", async () => {
    const resets = Math.ceil(Date.now() / 1000) + 1800;
    const answer = () => new Response(JSON.stringify({ errors: [{ type: "RATE_LIMIT", message: "API rate limit already exceeded for user ID 1." }] }), { headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(resets) } });
    const github = new GitHub({ token: "github_pat_sample", fetch: () => Promise.resolve(answer()) });
    expect(await github.texts(repo, ["0".repeat(40)]).catch((e: unknown) => e)).toMatchObject({ trouble: "wait", until: resets * 1000 });
  });

  it("asks whether it may write in a way that no complaint about the text itself can spoil", async () => {
    const { hub, github } = setUp();
    hub.fail({ on: "POST", status: 422, message: "Validation Failed" });
    expect(await github.mayWrite(repo)).toBe(true);
  });
});

describe("what a person pastes", () => {
  it("takes only a token for one repository", () => {
    expect(checkToken(" github_pat_11ABCDEFG0123456789_abc\n")).toEqual({ ok: true, token: "github_pat_11ABCDEFG0123456789_abc" });
    for (const bad of ["", `ghp_${"0".repeat(36)}`, "gho_x", "0123456789012345678901234567890123456789", "hello"]) expect(checkToken(bad).ok, bad).toBe(false);
  });

  it("reads a repository from its name or its address", () => {
    for (const typed of ["sam/notes", "https://github.com/sam/notes", "github.com/sam/notes.git", "git@github.com:sam/notes.git", "https://github.com/sam/notes/tree/main", " sam/notes "]) expect(parseRepo(typed), typed).toEqual(repo);
    for (const typed of ["notes", "", "a/b/../c?x", "https://evil.example/sam/notes", "sam/.."]) {
      const found = parseRepo(typed);
      expect(found === null || !found.name.includes(".."), typed).toBe(true);
    }
    expect(parseRepo("https://evil.example/sam/notes")).toBeNull();
    expect(parseRepo("sam_acme/notes")).toEqual({ owner: "sam_acme", name: "notes" });
  });
});
