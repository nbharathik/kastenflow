import { describe, expect, it } from "vitest";

import type { NoteMeta, SourceInfo } from "../../lib/vault/types";
import { beingRead } from "./ContinueReading";

const pdf = (path: string): SourceInfo => ({ path, title: path, highlights: 0, bytes: 0, modified: 0 });
const note = (path: string, reading: string, modified: number) => ({ path, title: path, props: { reading }, tags: [], modified }) as unknown as NoteMeta;
const at = (path: string, page: number, pages: number, when: number) => ({ path, page, pages, at: when });

describe("what is being read", () => {
  it("is a PDF past its first page and before its last, and a page marked as Reading, the last one first", () => {
    const sources = ["a", "b", "c", "d"].map(pdf);
    const places = [at("a", 7, 12, 50), at("b", 12, 12, 40), at("c", 1, 9, 30), at("gone", 2, 9, 20), at("d", 3, 0, 10)];
    const read = beingRead(places, sources, [note("page", "Reading", 45), note("later", "Unread", 60)]);
    expect(read.map((r) => r.path)).toEqual(["a", "page", "d"]);
    expect(read[0]).toMatchObject({ page: 7, pages: 12 });
  });
});
