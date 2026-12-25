import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { renamedInLink } from "../../pages/editor/project-view";
import { useWorkspace } from "../../workspace/store";
import { projectNote } from "../hub/test-support";
import { writeRenamed } from "./rename-view";

describe("a view's name in a link", () => {
  it("changes in any case, and everything else stays as it is written", () => {
    expect(renamedInLink("Trip#view:By topic", "By Topic", "Themes")).toBe("Trip#view:Themes");
    expect(renamedInLink("#View: by topic |Here", "By topic", "Themes")).toBe("#View: Themes |Here");
    expect(renamedInLink("Trip#view:By topic 2", "By topic", "Themes")).toBeNull();
    expect(renamedInLink("Trip#By topic", "By topic", "Themes")).toBeNull();
    expect(renamedInLink("Trip", "By topic", "Themes")).toBeNull();
  });
});

const PROJECT = "projects/trip/_project.md";
const page = (path: string, title: string, project: string | null): NoteMeta => projectNote(project ?? "none", title, { path, kind: "page", project });

/** A vault of pages whose blocks are their paragraphs. */
function vault(texts: Record<string, string>, over: Record<string, unknown> = {}) {
  const notes = [
    projectNote("trip", "Trip", { props: { overview: ['{"name":"Old","type":"table","scope":"project"}'] } }),
    projectNote("work", "Work"),
    page("projects/trip/pages/a.md", "A", "trip"),
    page("projects/work/pages/b.md", "B", "work"),
    page("projects/work/pages/c.md", "C", "work"),
  ];
  const client = {
    kind: "vault",
    label: "test",
    list: vi.fn(async () => notes),
    backlinks: vi.fn(async () => [{ path: "projects/work/pages/b.md" }, { path: "projects/work/pages/c.md" }]),
    read: vi.fn(async (path: string) => ({ meta: notes.find((n) => n.path === path)!, text: texts[path] ?? "", hash: "h" })),
    pageBlocks: vi.fn(async (path: string) => ({ blocks: (texts[path] ?? "").split("\n\n").map((text, i) => ({ id: `b${i + 1}`, hash: `h${i + 1}`, kind: text.startsWith("```") ? "code" : "paragraph", text: text.length > 400 ? `${text.slice(0, 400)}…` : text })) })),
    runBatch: vi.fn(async (changes: unknown[]) => ({ changes: changes.length, results: [], commit: "c1" })),
    updateProps: vi.fn(async (path: string, props: Record<string, unknown>) => ({ meta: { ...notes.find((n) => n.path === path)!, props }, text: "", hash: "h2" })),
    ...over,
  };
  useWorkspace.setState({ client: client as unknown as VaultClient, notes, toasts: [], refresh: vi.fn(async () => {}) });
  return client;
}

const NEXT = ['{"name":"New","type":"table","scope":"project"}'];
const texts = () => useWorkspace.getState().toasts.map((t) => t.text);

describe("renaming a view that pages show", () => {
  beforeEach(() => localStorage.clear());

  it("writes the project and every page that names the view in one batch, and leaves code and other projects alone", async () => {
    const client = vault({
      "projects/trip/pages/a.md": "Words\n\n![[#view:Old]]\n\n```\n![[Trip#view:Old]]\n```",
      "projects/work/pages/b.md": "![[Trip#view:old|Plan]]",
      "projects/work/pages/c.md": "![[#view:Old]] and [[Trip]]",
    });
    await writeRenamed(PROJECT, NEXT, "Old", "New");
    expect(client.runBatch).toHaveBeenCalledTimes(1);
    expect(client.runBatch.mock.calls[0]![0]).toEqual([
      { kind: "update_props", path: PROJECT, props: { overview: NEXT } },
      { kind: "edit_page", path: "projects/trip/pages/a.md", steps: [{ op: "replace", block: { block: "b2", hash: "h2" }, markdown: "![[#view:New]]" }] },
      { kind: "edit_page", path: "projects/work/pages/b.md", steps: [{ op: "replace", block: { block: "b1", hash: "h1" }, markdown: "![[Trip#view:New|Plan]]" }] },
    ]);
    expect(client.updateProps).not.toHaveBeenCalled();
    expect(texts()).toEqual(["Renamed the view to “New”, in 2 pages too"]);
    expect(useWorkspace.getState().toasts[0]!.action?.label).toBe("Undo");
  });

  it("says which links it leaves when they stand in a long paragraph", async () => {
    const client = vault({ "projects/trip/pages/a.md": `${"word ".repeat(100)}[[Trip#view:Old]]` });
    await writeRenamed(PROJECT, NEXT, "Old", "New");
    expect(client.runBatch).not.toHaveBeenCalled();
    expect(client.updateProps).toHaveBeenCalledWith(PROJECT, { overview: NEXT });
    expect(texts()[0]).toBe("1 page still names it “Old”: the link stands in a long paragraph or a very long page");
  });

  it("gives the view its name without history too, and says what stays", async () => {
    const client = vault({ "projects/trip/pages/a.md": "![[#view:Old]]" }, { runBatch: vi.fn(async () => Promise.reject(new Error("A batch is undone as one step, which needs the vault's history. Turn on history first"))) });
    await writeRenamed(PROJECT, NEXT, "Old", "New");
    expect(client.updateProps).toHaveBeenCalledTimes(1);
    expect(texts()[0]).toContain("1 page still names it “Old”");
  });

  it("writes nothing when the batch is refused", async () => {
    const client = vault({ "projects/trip/pages/a.md": "![[#view:Old]]" }, { runBatch: vi.fn(async () => Promise.reject(new Error("The block changed since you read it"))) });
    await expect(writeRenamed(PROJECT, NEXT, "Old", "New")).rejects.toThrow("changed since");
    expect(client.updateProps).not.toHaveBeenCalled();
  });
});
