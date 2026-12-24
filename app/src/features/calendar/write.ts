// Property writes from the calendar, through the core's `update_props` op.
// The pages open on the note have what is typed in them saved first and then
// take the change in, so their next save builds on the new version instead of
// merging or conflicting, as the right panel does.

import type { NoteFile, VaultClient } from "../../lib/vault/types";
import { flushPath, takeIn } from "../workspace/page/open-page";

export async function writeProps(client: VaultClient, path: string, props: Record<string, unknown>): Promise<NoteFile> {
  await flushPath(path);
  const saved = await client.updateProps(path, props);
  takeIn(saved);
  return saved;
}
