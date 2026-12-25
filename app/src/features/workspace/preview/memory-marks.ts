// The preview's newer calls on PDFs, highlights and the web (kasten-core's
// engine/source_files.rs, engine/text_marks.rs and the app's web client).

import type { AddedAsset } from "../../../lib/vault/asset-types";
import type { PageHighlights, TextHighlight } from "../../../lib/vault/annotation-types";
import type { FetchedSource, Highlight, NewHighlight, SourceChapter, SourceNotes, SourceRenamed } from "../../../lib/vault/source-types";
import type { NoteFile } from "../../../lib/vault/types";
import { MemoryProjectTrash } from "./memory-project-trash";

const notHere = () => new Error("The preview cannot do this yet");

export class MemoryMarks extends MemoryProjectTrash {
  async addHighlights(_source: string, _highlights: NewHighlight[], _linked: boolean): Promise<Highlight[]> {
    throw notHere();
  }

  async putBackHighlights(_source: string, _highlights: Highlight[]): Promise<void> {
    throw notHere();
  }

  async rereadHighlights(source: string, _texts: { id: string; text: string }[]): Promise<Highlight[]> {
    return this.highlights(source);
  }

  async renameSource(_source: string, _title: string): Promise<SourceRenamed> {
    throw notHere();
  }

  async trashSource(_source: string): Promise<string> {
    throw notHere();
  }

  async restoreSource(_trashed: string): Promise<string> {
    throw notHere();
  }

  async sourceNotes(_source: string, _chapters: SourceChapter[], _date: string): Promise<SourceNotes> {
    throw notHere();
  }

  async putBackTextHighlight(_note: string, _highlight: TextHighlight): Promise<void> {
    throw notHere();
  }

  async allTextHighlights(): Promise<PageHighlights[]> {
    return [];
  }

  async textHighlightCard(_note: string, _id: string, _date: string): Promise<NoteFile> {
    throw notHere();
  }

  async fetchSource(_url: string): Promise<FetchedSource> {
    throw new Error("The preview has no web access");
  }

  async fetchPicture(_url: string): Promise<AddedAsset> {
    throw new Error("The preview has no web access");
  }
}
