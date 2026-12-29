// Which branch of the repository holds the notes. The desktop app sends to the
// vault's own branch, which is normally the repository's default one.

import type { GitHub, RepoInfo } from "./client";

/** Where the desktop app keeps an older history of a backup somebody rewrote: never the notes as they are now. */
const SET_ASIDE = /^kasten\/recovered-/;

/** The default branch if it holds a vault, else `main` if that does, else null: the computer has sent nothing yet. */
export async function findBranch(github: GitHub, repo: RepoInfo): Promise<string | null> {
  for (const branch of new Set([repo.defaultBranch, "main"])) if (!SET_ASIDE.test(branch) && (await github.holdsVault(repo, branch))) return branch;
  return null;
}
