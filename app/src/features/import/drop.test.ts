import { describe, expect, it } from "vitest";

import { carriesNotes } from "./carries";
import { copyDrop, readDrop } from "./drop";

/** A dropped file or folder, as the webview hands it over. */
function fileEntry(name: string): FileSystemEntry {
  const file = new File([name], name);
  return { name, isFile: true, isDirectory: false, file: (done: (f: File) => void) => done(file) } as unknown as FileSystemEntry;
}

function folderEntry(name: string, children: FileSystemEntry[]): FileSystemEntry {
  return {
    name,
    isFile: false,
    isDirectory: true,
    createReader: () => {
      // Entries come in batches, then an empty one.
      const batches = [children.slice(0, 1), children.slice(1), []];
      return { readEntries: (done: (e: FileSystemEntry[]) => void) => done(batches.shift() ?? []) };
    },
  } as unknown as FileSystemEntry;
}

describe("a drop of notes", () => {
  it("reads a folder with its own name, and only the names of what is hidden", async () => {
    const obsidian = folderEntry(".obsidian", [fileEntry("daily-notes.json"), fileEntry("workspace"), folderEntry("plugins", [folderEntry("periodic-notes", [fileEntry("main.js"), fileEntry("data.json")])])]);
    const trip = folderEntry("Trip", [fileEntry("Day one.md"), folderEntry("img", [fileEntry("map.png")]), folderEntry(".secret", [fileEntry("a.md")]), obsidian]);
    const { name, files } = await readDrop([trip]);
    expect(name).toBe("Trip");
    expect(files.map((f) => f.rel)).toEqual(["Day one.md", "img/map.png", ".secret", ".obsidian/daily-notes.json", ".obsidian/plugins/periodic-notes/data.json"]);
    expect(files[2]!.file.size).toBe(0);
  });

  it("hands files over in pieces, and stops when told to", async () => {
    const big = new File([new Uint8Array(9 * 1024 * 1024).fill(7)], "big.zip");
    const files = [{ rel: "big.zip", file: big }, { rel: "empty.md", file: new File([], "empty.md") }];
    const got = new Map<string, number[]>();
    const hand = async (rel: string, first: boolean, bytes: Uint8Array) => void (first ? got.set(rel, [bytes.length]) : got.get(rel)!.push(bytes.length));
    const steps: number[] = [];
    await copyDrop(files, hand, (done) => steps.push(done) > 0);
    const mb = 1024 * 1024;
    expect(got.get("big.zip")).toEqual([4 * mb, 4 * mb, mb]);
    expect(got.get("empty.md")).toEqual([0]);
    expect(steps.at(-1)).toBe(9 * mb);
    got.clear();
    await expect(copyDrop(files, hand, (done) => done < 4 * mb)).rejects.toThrow("stopped");
    expect(got.get("big.zip")).toEqual([4 * mb]);
  });

  it("names loose files as a group", async () => {
    const { name, files } = await readDrop([fileEntry("One.md"), fileEntry("Two.md")]);
    expect(name).toBe("");
    expect(files.map((f) => f.rel)).toEqual(["One.md", "Two.md"]);
  });

  it("is told apart from a PDF", () => {
    const drop = (names: string[]) => ({ files: names.map((n) => new File([""], n)), items: [] }) as unknown as DataTransfer;
    for (const notes of ["Notes.md", "Export.zip", "Trips.enex", "roam.json"]) expect(carriesNotes(drop([notes]))).toBe(true);
    expect(carriesNotes(drop(["Paper.pdf"]))).toBe(false);
  });
});
