// Bringing one thing back from the trash: each kind of file has its own op.

import type { VaultClient } from "../../lib/vault/types";

/** Restores what went to the trash as `trashed`; what the vault says of it now, or an error. */
export function restoreFrom(client: VaultClient, trashed: string): Promise<unknown> {
  if (trashed.endsWith(".canvas")) return client.restoreBoard(trashed);
  if (trashed.endsWith(".deck")) return client.restoreDeck(trashed);
  if (trashed.endsWith(".animation.svg")) return client.restoreAnimation(trashed);
  if (trashed.endsWith(".drawio") || trashed.endsWith(".drawio.svg")) return client.restoreDiagram(trashed);
  if (/^\.trash\/[^/]+\/sources\/.+\.pdf$/i.test(trashed)) return client.restoreSource(trashed);
  // Only a saved collection (`views/*.yaml`) is trashed as a YAML file.
  if (trashed.endsWith(".yaml")) return client.restoreCollection(trashed);
  return client.restore(trashed);
}
