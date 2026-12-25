// The version of a deck that was given: a named version of its file, whose name says where and when. It is an entry in the vault's history, so
// it stays as it was however much the deck changes, through packing and in a backup.

import type { CommitInfo, VaultClient } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";

export interface GivenVersion {
  /** Names the version for `client.version`. */
  id: string;
  name: string;
  /** When it was kept, in milliseconds since 1970. */
  at: number;
}

const listeners = new Set<(deck: string) => void>();

/** Calls `listener` with the deck a version was just kept of; answers how to stop. */
export function onGiven(listener: (deck: string) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Says that a version of the deck was just kept. */
export const tellGiven = (deck: string): void => [...listeners].forEach((listener) => listener(deck));

/** What a version kept today is called when nobody says otherwise: "Given on Friday 25 December". */
export const givenName = (at = new Date()): string => `Given on ${at.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "")}`;

/** Whether this vault keeps named versions at all (the browser preview has no history). */
export const canKeepGiven = (client: Pick<VaultClient, "kind"> & Partial<Pick<VaultClient, "nameVersion">>): boolean => client.kind !== "preview" && client.nameVersion !== undefined;

/** Keeps the deck as it is now, what is typed in an open editor included, under `name`. */
export async function keepGiven(client: VaultClient, deck: string, name?: string): Promise<void> {
  await flushPath(deck);
  await client.nameVersion(deck, name?.trim() || givenName());
  tellGiven(deck);
}

/** The most entries looked through where the vault cannot list the named ones alone. */
const MOST = 1000;

/** The versions of the deck that were given a name, the latest first. */
export async function givenVersions(client: VaultClient, deck: string): Promise<GivenVersion[]> {
  const entries: CommitInfo[] = client.namedVersions ? await client.namedVersions(deck) : await client.history(deck, MOST);
  return entries.flatMap(({ id, label, time }) => (label ? [{ id, name: label, at: time }] : []));
}
