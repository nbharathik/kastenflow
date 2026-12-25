// The fixture vault with one of everything (`fixtures/exports/vault`), read from disk for the tests of the exports.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import type { SourceInfo } from "../../../lib/vault/source-types";
import { draftSvg } from "../../workspace/preview/draft-svg";
import { MemoryVault } from "../../workspace/preview/memory-vault";

const ROOT = join(import.meta.dirname, "../../../../../fixtures/exports/vault");
export const EVERYTHING = "library/everything.md";

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

const PATHS = filesIn(ROOT).map((path) => relative(ROOT, path).split(sep).join("/"));
const bytesOf = (path: string): Uint8Array => new Uint8Array(readFileSync(join(ROOT, path)));
const TEXT = /\.(md|yaml|canvas|deck|bib)$/;

/** The preview's vault on the fixture's files, with the pictures and PDFs read from disk. */
export class EverythingVault extends MemoryVault {
  constructor() {
    super(Object.fromEntries(PATHS.filter((p) => TEXT.test(p)).map((p) => [p, readFileSync(join(ROOT, p), "utf8")])));
    for (const path of PATHS.filter((p) => p.endsWith(".drawio"))) {
      const xml = readFileSync(join(ROOT, path), "utf8");
      (this.data.diagrams ??= {})[path] = xml;
      (this.data.drawings ??= {})[`${path}.svg`] = draftSvg(xml) ?? "";
    }
  }

  override async readAsset(path: string): Promise<Uint8Array> {
    if (!PATHS.includes(path)) return super.readAsset(path);
    return bytesOf(path);
  }

  override async readSource(path: string): Promise<Uint8Array> {
    return PATHS.includes(path) ? bytesOf(path) : super.readSource(path);
  }

  override async sources(): Promise<SourceInfo[]> {
    return PATHS.filter((p) => p.endsWith(".pdf")).map((path) => ({ path, title: path.slice(path.lastIndexOf("/") + 1, -4), highlights: 0, bytes: bytesOf(path).length, modified: 0 }));
  }
}
