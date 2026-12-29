// The vault's own language, for every page that names none: `language` in the vault's settings. None until a person picks one.

import { useEffect } from "react";
import { create } from "zustand";

import type { VaultClient } from "../../../lib/vault/types";
import { isLanguage } from "../../export/language";
import { useWorkspace } from "../store";

interface Held {
  /** The vault the language was read from. */
  of: VaultClient | null;
  language: string | null;
}

const useHeld = create<Held>()(() => ({ of: null, language: null }));

/** The language the vault's settings name; null when they name none, or something that is no language. */
export async function vaultLanguage(client: Pick<VaultClient, "getConfig">): Promise<string | null> {
  const named = (await client.getConfig()).language;
  return typeof named === "string" && isLanguage(named) ? named.trim() : null;
}

/** The open vault's language, read once for the window and again in another vault. */
export function useVaultLanguage(): string | null {
  const client = useWorkspace((s) => s.client);
  const held = useHeld();
  useEffect(() => {
    if (!client || useHeld.getState().of === client) return;
    useHeld.setState({ of: client, language: null });
    vaultLanguage(client).then(
      (language) => useHeld.getState().of === client && useHeld.setState({ language }),
      // Settings that cannot be read name no language; the Settings view says what is wrong with them.
      () => {},
    );
  }, [client]);
  return held.of === client ? held.language : null;
}

/** Sets the vault's language, or with null leaves it unsaid. */
export async function setVaultLanguage(client: VaultClient, language: string | null): Promise<void> {
  if (language !== null && !isLanguage(language)) throw new Error(`“${language}” is not a language`);
  // Read again first: other settings are kept in the same file.
  await client.setConfig({ ...(await client.getConfig()), language });
  useHeld.setState({ of: client, language });
}
