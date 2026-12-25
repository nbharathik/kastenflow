// The forms of the vault. A form stands in the text of a page, so the search
// says which pages may hold one and their lines which do. Asked when a list
// of forms is opened, never before.

import type { VaultClient } from "../../lib/vault/types";
import { read } from "../widgets/model/read";
import { specOf, type FormSpec } from "./spec";

export interface FoundForm {
  path: string;
  /** The page's name in the drafts (drafts.ts). */
  page: string;
  title: string;
  spec: FormSpec;
}

/** Pages looked at. */
const MOST = 60;

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*widget\b[^\n]*\n([\s\S]*?)\n {0,3}\1/gim;

/** The forms among a page's widgets; one inside a box is part of that widget. */
export function formsIn(markdown: string): FormSpec[] {
  return [...markdown.replace(/\r\n?/g, "\n").matchAll(FENCE)].flatMap(([, , lines]) => {
    const { part } = read(lines!);
    return part?.kind === "form" ? [specOf(part)] : [];
  });
}

/** Every page with a form, by title; with `tag` only those that add to it. Its first form speaks for a page. */
export async function findForms(client: VaultClient, tag?: string): Promise<FoundForm[]> {
  const { hits } = await client.findNotes({ query: '"widget form"', limit: MOST });
  const files = await Promise.all(hits.map(({ path }) => client.read(path).catch(() => null)));
  return files
    .flatMap((file) => {
      const forms = file && file.meta.kind !== "template" ? formsIn(file.text) : [];
      const spec = tag === undefined ? forms[0] : forms.find((form) => form.tag.toLowerCase() === tag.toLowerCase());
      return file && spec ? [{ path: file.meta.path, page: file.meta.id ?? file.meta.path, title: file.meta.title || "Untitled", spec }] : [];
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
