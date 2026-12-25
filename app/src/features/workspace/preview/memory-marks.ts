// The preview's newer calls on PDFs, highlights and the web (kasten-core's
// engine/source_files.rs, engine/text_marks.rs and the app's web client).

import type { AddedAsset } from "../../../lib/vault/asset-types";
import type { FetchedSource } from "../../../lib/vault/source-types";
import { MemorySourceFiles } from "./memory-source-files";

export class MemoryMarks extends MemorySourceFiles {
  async fetchSource(_url: string): Promise<FetchedSource> {
    throw new Error("The preview has no web access");
  }

  async fetchPicture(_url: string): Promise<AddedAsset> {
    throw new Error("The preview has no web access");
  }
}
