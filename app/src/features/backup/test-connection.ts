// "Test connection": reaches the repository now and says what came of it. On
// GitHub it also says who can read the repository and whether this sign-in may
// write to it; any other host is only reached, as a sync would. Nothing is
// changed there.

import { invoke } from "@tauri-apps/api/core";

import type { BackupCommands, RepoCheck } from "../../lib/vault/backup-types";
import { githubPage } from "./back-up-now";
import { httpsOrigin, message } from "./parts";

export interface Tested {
  tone: "ok" | "warning" | "failing";
  text: string;
}

const call = <K extends keyof BackupCommands>(name: K, args: BackupCommands[K]["args"]) => invoke<BackupCommands[K]["result"]>(name, args);

/** "0.4 seconds". */
export const tookWords = (ms: number): string => {
  const seconds = Math.max(0.1, ms / 1000).toFixed(1);
  return `${seconds} ${seconds === "1.0" ? "second" : "seconds"}`;
};

const READERS: Record<RepoCheck["visibility"], string> = {
  private: "It is private.",
  public: "It is public: anyone can read it.",
  unknown: "GitHub did not say who can read it.",
};

/** What GitHub said of the repository, in plain sentences. */
export function describeCheck(name: string, found: RepoCheck, ms: number): Tested {
  if (!found.exists) return { tone: "failing", text: `GitHub shows no repository called ${name} to this sign-in. It may have been renamed or deleted.` };
  const may = found.writable ? "This sign-in may write to it." : "This sign-in may not write to it, so nothing can be sent.";
  return {
    tone: !found.writable ? "failing" : found.visibility === "private" ? "ok" : "warning",
    text: `Reached ${name} in ${tookWords(ms)}. ${READERS[found.visibility]} ${may}`,
  };
}

export async function testConnection(remote: string): Promise<Tested> {
  const started = performance.now();
  // An SSH address signs in with a key, which says nothing about what GitHub shows this sign-in.
  const repo = httpsOrigin(remote) ? githubPage(remote)?.replace("https://github.com/", "") : undefined;
  try {
    if (!repo) {
      await call("backup_reach", {});
      return { tone: "ok", text: `Reached the repository in ${tookWords(performance.now() - started)}.` };
    }
    const found = await call("github_repo_check", { repo });
    const said = describeCheck(repo, found, performance.now() - started);
    // Found public: this look also holds the sync until the person has chosen.
    if (found.visibility === "public") await call("github_repo_visibility", { repo });
    return said;
  } catch (err) {
    return { tone: "failing", text: message(err) };
  }
}
