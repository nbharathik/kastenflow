import { describe, expect, it } from "vitest";

import { byFit, filesIn, namedBy } from "./files";
import { readNote } from "./note";
import { Vault } from "./vault";

const PATHS = [
  "library/talk.deck",
  "library/map.canvas",
  "library/thesis/main.tex",
  "library/thesis/chapters/one.tex",
  "library/thesis/main.pdf",
  "library/loose.tex",
  "projects/seaside/latex/paper/main.tex",
  "projects/seaside/latex/letter/letter.tex",
  "projects/seaside/latex/letter/parts/end.tex",
  "projects/seaside/diagrams/flow.drawio",
  "projects/seaside/diagrams/flow.drawio.svg",
  "projects/old/decks/old talk.deck",
  "sources/paper.pdf",
  "sources/references.bib",
  "assets/photo.png",
  "assets/budget 2026.xlsx",
  "tags/book.yaml",
  "teaching/latex-notes/kasten-latex.yaml",
  "teaching/latex-notes/notes.tex",
  "teaching/week 1.deck",
];
const files = filesIn(PATHS);
const found = (words: string) => files.filter((file) => namedBy(file, words)).sort(byFit(words)).map((file) => file.path);

describe("files that are no notes", () => {
  it("lists what a person looks for by name, a LaTeX document as one", () => {
    expect(files.map((file) => `${file.kind} ${file.title}`).sort()).toEqual([
      "board map",
      "deck old talk",
      "deck talk",
      "deck week 1",
      "diagram flow",
      "latex latex-notes",
      "latex letter",
      "latex loose",
      "latex paper",
      "latex thesis",
      "other budget 2026.xlsx",
      "pdf paper.pdf",
    ]);
    expect(files.find((file) => file.title === "letter")).toMatchObject({ path: "projects/seaside/latex/letter/letter.tex", project: "seaside", holds: "projects/seaside/latex/letter" });
  });

  it("gives each a place: the library, its project, its folder, or the files", () => {
    const note = (path: string, front: string) => readNote(path, "s", `---\n${front}\n---\n`).info;
    const vault = new Vault([note("projects/seaside/_project.md", "title: Seaside trip"), note("projects/old/_project.md", "title: Old\nprops:\n  archived: true")], files);
    expect(vault.libraryFiles.map((f) => f.title)).toEqual(["loose", "map", "talk", "thesis"]);
    expect(vault.projectFiles("seaside").map((f) => f.title)).toEqual(["flow", "letter", "paper"]);
    expect(vault.folders).toMatchObject([{ name: "teaching", count: 2, files: [{ title: "latex-notes" }, { title: "week 1" }] }]);
    expect(vault.files.map((f) => f.title)).toEqual(["budget 2026.xlsx", "paper.pdf"]);
    expect(files.filter((f) => vault.isArchivedFile(f)).map((f) => f.title)).toEqual(["old talk"]);
    expect(vault.placeOfFile(files.find((f) => f.title === "paper")!)).toBe("Seaside trip");
  });

  it("finds them by the words of their names", () => {
    expect(found("thesis")).toEqual(["library/thesis/main.tex"]);
    expect(found("thesus")).toEqual(["library/thesis/main.tex"]);
    expect(found("paper")).toEqual(["projects/seaside/latex/paper/main.tex", "sources/paper.pdf"]);
    expect(found("2026 budg")).toEqual(["assets/budget 2026.xlsx"]);
    expect(found("talk missing")).toEqual([]);
    expect(found("")).toEqual([]);
  });
});

it("takes a note for a journal line only when it was captured as one", () => {
  const text = "---\ntitle: Meeting\ncapture: web\njournal: 2026-12-20\n---\nHello";
  const own = readNote("library/meeting.md", "s", text).info;
  expect(own.journal).toBe("");
  expect(new Vault([own]).library).toHaveLength(1);
  expect(readNote("inbox/web/a.md", "s", text.replace("capture: web\n", "")).info.journal).toBe("");
  expect(readNote("inbox/web/a.md", "s", text).info.journal).toBe("2026-12-20");
});
