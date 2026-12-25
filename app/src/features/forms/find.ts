// The forms of the vault. A form stands in the text of a page, so the search
// says which pages may hold one and their lines which do. Asked when a list
// of forms is opened, never before. The small window for a quick note asks
// too, so the two lines that matter are read here, without the widgets' code.

import type { VaultClient } from "../../lib/vault/types";

export interface FoundForm {
  path: string;
  /** The page's name in the drafts (drafts.ts). */
  page: string;
  title: string;
  /** The tag its pages get, without `#`; empty when it says none yet. */
  tag: string;
}

/** Pages looked at. */
const MOST = 60;

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*widget\b[^\n]*\n([\s\S]*?)\n {0,3}\1/gim;

/** The tag of each form among a page's widgets; one inside a box is part of that widget. */
export function formsIn(markdown: string): string[] {
  return [...markdown.replace(/\r\n?/g, "\n").matchAll(FENCE)].flatMap(([, , lines]) => {
    const said = lines!.split("\n").filter((line) => line.trim() !== "" && !line.trim().startsWith("#"));
    if (!/^\s*form\s*(:|$)/i.test(said[0] ?? "")) return [];
    const tag = said.map((line) => /^\s*tag\s*:\s*#?(.*)$/i.exec(line)?.[1]).find((found) => found !== undefined);
    return [tag?.trim() ?? ""];
  });
}

/** Every page with a form, by title; with `tag` only those that add to it. Its first form speaks for a page. */
export async function findForms(client: VaultClient, tag?: string): Promise<FoundForm[]> {
  const { hits } = await client.findNotes({ query: '"widget form"', limit: MOST });
  const files = await Promise.all(hits.map(({ path }) => client.read(path).catch(() => null)));
  return files
    .flatMap((file) => {
      const forms = file && file.meta.kind !== "template" ? formsIn(file.text) : [];
      const adds = tag === undefined ? forms[0] : forms.find((one) => one.toLowerCase() === tag.toLowerCase());
      return file && adds !== undefined ? [{ path: file.meta.path, page: file.meta.id ?? file.meta.path, title: file.meta.title || "Untitled", tag: adds }] : [];
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
