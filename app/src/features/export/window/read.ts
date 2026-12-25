// Reads the pages of an export, with what is being typed in them saved first.

import type { VaultClient } from "../../../lib/vault/types";
import { notSavedWords } from "../../workspace/page/not-saved";
import { flushOpenPage } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { vaultLanguage } from "../../workspace/language/vault-language";
import { collectPages } from "../collect";
import type { ExportJob, ExportSet } from "../types";
import type { Pages } from "./choices";

/** The pages with their comments and properties; what is not wanted is left out later (`chosen`). */
export async function readPages(client: VaultClient, { list, title }: Pick<Pages, "list" | "title">, theme: "light" | "dark", job: ExportJob): Promise<ExportSet> {
  const left = await flushOpenPage();
  job.signal?.throwIfAborted();
  // Settings that cannot be read name no language, which keeps no page from being exported.
  const lang = await vaultLanguage(client).catch(() => null);
  const set = await collectPages(client, useWorkspace.getState().notes, list, title, { ...job, theme, lang, comments: true, facts: true });
  job.signal?.throwIfAborted();
  const unsaved = left.filter((file) => list.some((page) => page.path === file.path));
  return unsaved.length === 0 ? set : { ...set, missed: [`${notSavedWords(unsaved)}: the words typed last are not in the export`, ...set.missed] };
}
