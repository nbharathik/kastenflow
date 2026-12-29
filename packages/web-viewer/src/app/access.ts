// The checks when somebody signs in: is it a token of the right kind, which
// repository does it open, are the notes there, and may it write?

import { findBranch } from "../github/branch";
import type { GitHub, Repo, RepoInfo } from "../github/client";
import { sayTrouble, troubleOf } from "../github/errors";
import { checkToken, parseRepo } from "../github/token";
import type { Account } from "./session";

export type Access =
  | { ok: true; account: Account; /** What the person should know before going on. */ warnings: string[] }
  /** The token opens several repositories: which one? */
  | { ok: false; choose: RepoInfo[] }
  /** The branch asked for is not there; the notes are on this one. */
  | { ok: false; branch: string; why: string }
  | { ok: false; why: string; about: "token" | "repo" | "branch" | "notes" };

/** With no branch given, the one that holds the notes is found. */
export async function checkAccess(given: { token: string; repo: string; branch: string }, connect: (token: string) => GitHub): Promise<Access> {
  const pasted = checkToken(given.token);
  if (!pasted.ok) return { ok: false, why: pasted.why, about: "token" };
  const github = connect(pasted.token);
  const asked = given.branch.trim();
  try {
    let repo: Repo;
    if (given.repo.trim()) {
      const typed = parseRepo(given.repo);
      if (!typed) return { ok: false, why: "Write the repository as owner/name, or paste its address on GitHub.", about: "repo" };
      repo = typed;
    } else {
      const all = await github.repositories();
      const own = all.some((one) => one.private) ? all.filter((one) => one.private) : all;
      if (own.length === 0) return { ok: false, why: "This token opens no repository. Under Repository access, choose Only select repositories and pick your notes.", about: "token" };
      if (own.length > 1) return { ok: false, choose: own };
      repo = own[0]!;
    }
    const info = await github.repository(repo).catch((error: unknown) => {
      if (troubleOf(error) === "missing") return null;
      throw error;
    });
    if (!info) return { ok: false, why: `This token does not open ${repo.owner}/${repo.name}. Check the name, and that you chose this repository for the token.`, about: "repo" };
    const there = asked !== "" && (await github.hasBranch(info, asked));
    const branch = there ? asked : await findBranch(github, info);
    if (!branch) {
      const why = `Your computer has not sent any notes to ${info.owner}/${info.name} yet. Turn on GitHub sync in KastenFlow's Settings there, let it sync once, and try again.`;
      return { ok: false, why: asked ? `There is no branch named ${asked}. ${why}` : why, about: asked ? "branch" : "notes" };
    }
    if (asked && !there) return { ok: false, branch, why: `There is no branch named ${asked} in ${info.owner}/${info.name}. Your notes are on ${branch}.` };
    const warnings: string[] = [];
    if (!info.private) warnings.push("This repository is public: anyone can read these notes on GitHub. Make it private in its settings there.");
    if (!(await github.mayWrite(info))) warnings.push("This token may only read. To capture notes here, give it Contents: Read and write.");
    return { ok: true, account: { owner: info.owner, name: info.name, branch, token: pasted.token }, warnings };
  } catch (error) {
    const token = troubleOf(error) === "token";
    return { ok: false, why: token ? "GitHub does not accept this token. Copy it again, whole, or make a new one." : sayTrouble(error), about: "token" };
  }
}
