// A deck's saved versions for the editor's Deck → History…: the commits of the vault that changed the deck's file, and the file's text at one.
// Nothing here writes a deck: restoring is the editor's, which puts the old version in as an ordinary change that is saved as a new version.
// Naming the deck as it stands is the one write, and it is the vault's `name_version` op (an entry that changes no file).

import type { DeckHistoryHost, DeckVersion, VersionKind } from "@kasten-slides/react";

import type { CommitInfo, VaultClient } from "../../lib/vault/types";
import { tellGiven } from "./find/given";

/** The most versions listed. */
const MOST = 200;

/** Who made a commit, in words for a person: an assistant by its session's name, anyone else as "You". */
export function whoMade(commit: Pick<CommitInfo, "agent" | "author">): string {
  if (!commit.agent) return "You";
  const name = commit.author.replace(/^agent:/, "").trim();
  return name === "" ? "Assistant" : `Assistant (${name})`;
}

/** What a commit was, from the words the core writes it with; an ordinary change is none of these. */
function whatOf(commit: Pick<CommitInfo, "summary" | "label">): VersionKind | undefined {
  if (commit.label) return "name";
  if (/^deck: create\b/.test(commit.summary)) return "create";
  if (/^deck: import\b/.test(commit.summary)) return "import";
  if (/^restore:/.test(commit.summary)) return "restore";
  return undefined;
}

function versionOf(commit: CommitInfo): DeckVersion {
  const version: DeckVersion = { id: commit.id, time: commit.time, author: whoMade(commit), summary: commit.summary };
  if (commit.agent) version.assistant = true;
  const what = whatOf(commit);
  if (what) version.what = what;
  if (commit.label) version.label = commit.label;
  return version;
}

export function deckHistory(client: Pick<VaultClient, "history" | "version"> & Partial<Pick<VaultClient, "nameVersion" | "commitEdits" | "kind">>, path: string): DeckHistoryHost {
  // The browser preview keeps no named versions, so it does not offer to name one.
  const nameVersion = client.kind === "preview" ? undefined : client.nameVersion?.bind(client);
  return {
    async versions() {
      const log = await client.history(path, MOST);
      return log.filter((commit) => commit.merge !== true).map(versionOf);
    },
    // The vault gathers a person's saves into one version every few minutes: now is one, so that what a restore replaces is in the history.
    async keep() {
      await client.commitEdits?.();
    },
    async read(id) {
      return (await client.version(id, path)) ?? undefined;
    },
    ...(nameVersion
      ? {
          async name(label: string) {
            await nameVersion(path, label);
            tellGiven(path);
          },
        }
      : {}),
  };
}
