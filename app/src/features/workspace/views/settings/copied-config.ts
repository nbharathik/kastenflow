// The vault's settings as they are copied to show somebody: keys are never
// among them, as those are kept in the system's keychain, but an address
// written by hand can have a password or a token in it.

import type { VaultConfig } from "../../../../lib/vault/status-types";

/** `text` without what lets somebody in, when it is an address: its name and password, and the values after its `?`. */
function open(text: string): string {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || !URL.canParse(text)) return text;
  const url = new URL(text);
  if (!url.username && !url.password && !url.search) return text;
  // `git@host` names the account every git host shares; it is no secret by itself.
  if (url.password || url.username !== "git") url.username = "";
  url.password = "";
  for (const name of [...url.searchParams.keys()]) url.searchParams.set(name, "hidden");
  return url.href;
}

/** The settings as text, with nothing in them that lets somebody in. */
export const copiedConfig = (config: VaultConfig): string => JSON.stringify(config, (_, value: unknown) => (typeof value === "string" ? open(value) : value), 2);
