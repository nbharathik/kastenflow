// Bringing newer numbers into an animation: only what changed is written, a source that is gone costs nothing, and one Undo takes it back.

import { type AnimationInput, readAnimation } from "@kasten-slides/animation/file";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AnimationDoc } from "../../../lib/vault/animation-types";
import type { VaultClient } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { changeInputs, takeBackInputs } from "./change";
import { readCsv } from "./csv";
import { InputsSection } from "./InputsSection";
import { refreshInputs, staleInputs } from "./refresh";

// The frame a program runs in is not here; a still that says what it was drawn from stands for it.
vi.mock("@kasten-slides/animation", async () => {
  const file = await import("@kasten-slides/animation/file");
  return {
    ...file,
    stillOf: async (it: import("@kasten-slides/animation/file").AnimationFile, { inputs }: { inputs: Record<string, string> }) => {
      const of = await file.drawnFrom(it);
      return { still: `<text>${of} ${Object.values(inputs).join(" ").replace(/\s+/g, " ")}</text>`, settings: { still: { of, step: 0, time: 0 }, steps: [] } };
    },
  };
});

let client: VaultClient;
let page: string;
let pageId: string;
const TABLE = (jan: number) => `## Sales\n\n| Month | Sum |\n| --- | --- |\n| Jan | ${jan} |\n`;

const write = async (body: string) => {
  const note = await client.read(page);
  await client.saveBody(page, body, note.hash);
};
const make = (inputs: unknown[], code = 'rows("sales");') => client.createAnimation({ settings: { title: "Chart", inputs: inputs as AnimationInput[], own: { kept: [1] } }, code });
const fromPage = (extra = {}) => ({ name: "sales", kind: "table", label: "Sales", value: "Month,Sum\nJan,3", from: { kind: "table", page: pageId, index: 0, heading: "Sales", note: "kept" }, unknown: { kept: true }, ...extra });
const inputsOf = (doc: AnimationDoc) => readAnimation(doc.text).settings.inputs!;

beforeEach(async () => {
  client = new MemoryVault({}) as unknown as VaultClient;
  const made = await client.create({ kind: "page", title: "Budget", date: "2026-01-01", body: TABLE(3) });
  page = made.meta.path;
  pageId = made.meta.id!;
  useWorkspace.setState({ client, notes: await client.list(), toasts: [], place: { view: "page", path: page } });
});

afterEach(cleanup);

describe("refreshing the inputs", () => {
  it("writes nothing while the numbers are the same", async () => {
    const made = await make([fromPage()]);
    const edit = vi.spyOn(client, "editAnimation");
    expect(await staleInputs(client, readAnimation(made.text))).toEqual([]);
    expect(await refreshInputs(client, made.path)).toMatchObject({ doc: { hash: made.hash }, changed: [], missing: [] });
    expect(edit).not.toHaveBeenCalled();
  });

  it("changes only what changed, keeps keys nobody knows, and draws the still in the same change", async () => {
    const typed = { name: "typed", kind: "table", value: "a\n1", more: 1 };
    const made = await make([typed, fromPage()]);
    await write(TABLE(4));
    await client.rename(page, "Budget 2026");
    expect(await staleInputs(client, readAnimation(made.text))).toEqual(["sales"]);
    expect((await client.animation(made.path)).hash).toBe(made.hash);
    const edit = vi.spyOn(client, "editAnimation");
    const { doc, changed } = await refreshInputs(client, made.path);
    expect(changed).toEqual(["sales"]);
    expect(edit).toHaveBeenCalledOnce();
    expect(edit.mock.calls[0]![2]).toBe(made.hash);
    expect(inputsOf(doc)).toEqual([typed, fromPage({ value: "Month,Sum\nJan,4" })]);
    const file = readAnimation(doc.text);
    expect(file.settings.own).toEqual({ kept: [1] });
    expect(file.still).toContain(file.settings.still!.of);
    const back = await takeBackInputs(client, { before: made, after: doc });
    expect(back.text).toBe(made.text);
  });

  it("keeps the old value of a source that is gone, and names it", async () => {
    const made = await make([fromPage(), { name: "papers", kind: "table", value: "Title\nA", from: { kind: "tag", tag: "nobody" } }, { name: "file", kind: "table", asset: "assets/gone.csv" }]);
    await client.trash(page);
    const { doc, changed, missing } = await refreshInputs(client, made.path);
    expect(changed).toEqual([]);
    expect(missing).toEqual(["sales", "papers", "file"]);
    expect(doc.text).toBe(made.text);
  });

  it("takes a vault that cannot be read for no answer, not for an empty one", async () => {
    const made = await make([fromPage()]);
    vi.spyOn(client, "read").mockRejectedValue(new Error("busy"));
    await expect(refreshInputs(client, made.path)).rejects.toThrow("busy");
    expect((await client.animation(made.path)).hash).toBe(made.hash);
  });

  it("draws a CSV file of the vault again as it is now", async () => {
    const asset = await client.saveAsset("sales.csv", new TextEncoder().encode("a,b\n1,2"));
    const made = await make([{ name: "sales", kind: "table", asset }]);
    const first = await refreshInputs(client, made.path);
    expect(first.changed).toEqual(["sales"]);
    expect(first.doc.text).toContain("a,b 1,2");
    expect((await refreshInputs(client, made.path)).changed).toEqual([]);
  });

  it("makes two changes asked for together one after the other", async () => {
    const made = await make([{ name: "a", kind: "text", value: "1" }]);
    const add = (name: string) => changeInputs(client, made.path, (now) => [...now, { name, kind: "text", value: name }]);
    await Promise.all([add("b"), add("c")]);
    expect(inputsOf(await client.animation(made.path)).map((input) => input.name)).toEqual(["a", "b", "c"]);
  });
});

function Panel({ first }: { first: AnimationDoc }) {
  const [doc, setDoc] = useState(first);
  return <InputsSection doc={doc} file={readAnimation(doc.text)} onChanged={setDoc} />;
}

describe("the inputs in the panel", () => {
  const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
  const open = async (made: AnimationDoc) => act(async () => void render(<Panel first={made} />));

  it("offers what the program asks for first, and fills it from this page's table", async () => {
    const made = await make([{ name: "speed", kind: "number", value: "2" }]);
    await open(made);
    expect(screen.getAllByRole("listitem")[0]!.textContent).toContain("The program asks for a table");
    await press("Choose data for sales");
    const dialog = await screen.findByRole("dialog", { name: "Data for sales" });
    await within(dialog).findByRole("option");
    await act(async () => void fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Enter" }));
    await waitFor(async () => expect(inputsOf(await client.animation(made.path))).toHaveLength(2));
    expect(inputsOf(await client.animation(made.path))[1]).toEqual({ name: "sales", kind: "table", value: "Month,Sum\nJan,3", from: { kind: "table", page: pageId, index: 0, heading: "Sales" }, label: "Sales" });
    expect(await screen.findByRole("table")).toBeTruthy();
    expect(screen.queryByText(/The program asks/)).toBeNull();
  });

  it("changes a number in place, refuses words for it, and Undo brings the old one back", async () => {
    const made = await make([{ name: "speed", kind: "number", value: "2" }], "");
    await open(made);
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "speed" });
    await act(async () => {
      fireEvent.change(field, { target: { value: "fast" } });
      fireEvent.blur(field);
    });
    expect(screen.getByRole("alert").textContent).toContain("number");
    expect((await client.animation(made.path)).hash).toBe(made.hash);
    await act(async () => {
      fireEvent.change(field, { target: { value: "3.5" } });
      fireEvent.keyDown(field, { key: "Enter" });
    });
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Changed speed"]));
    expect(inputsOf(await client.animation(made.path))[0]!.value).toBe("3.5");
    await act(async () => void (await useWorkspace.getState().toasts[0]!.action!.run()));
    expect((await client.animation(made.path)).text).toBe(made.text);
    expect(field.value).toBe("2");
  });

  it("says that newer data is there, and brings it in when asked", async () => {
    const made = await make([fromPage()]);
    await write(TABLE(9));
    await open(made);
    await screen.findByText("Newer data for Sales");
    expect((await client.animation(made.path)).hash).toBe(made.hash);
    await press("Update");
    await waitFor(async () => expect(readCsv(inputsOf(await client.animation(made.path))[0]!.value!)[1]).toEqual(["Jan", "9"]));
    await waitFor(() => expect(screen.queryByText("Newer data for Sales")).toBeNull());
    await press("Remove Sales");
    await waitFor(async () => expect(inputsOf(await client.animation(made.path))).toEqual([]));
  });
});
