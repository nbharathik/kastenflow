// Replacing in many pages against the preview vault: what is shown before
// anything is written, leaving pages out, a page that changed meanwhile, and
// the command that opens it.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReplaceScope } from "../../../lib/vault/replace-types";
import { COMMANDS } from "../../workspace/overlays/commands";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { useReplaceMany } from "./replace-state";
import { ReplaceMount } from "./ReplaceMount";
import { ReplacePanel } from "./ReplacePanel";

const FILES = {
  "projects/app/_project.md": "---\ntitle: App\ntype: project\n---\nThe quokka app\n",
  "projects/app/pages/one.md": "---\ntitle: One\n---\nA quokka and a Quokka\n",
  "projects/app-old/_project.md": "---\ntitle: Old app\ntype: project\n---\nquokka\n",
  "library/two.md": "---\ntitle: Quokka facts\n---\nquokka\n",
  "library/shut.md": "---\ntitle: Shut\nlocked: true\n---\nquokka\n",
};

let vault: MemoryVault;
let onClose = vi.fn();
const text = async (path: string) => (await vault.read(path)).text;
const open = (scope: ReplaceScope, query = "quokka") => render(<ReplacePanel query={query} scope={scope} onClose={onClose} />);
const type = (label: string, value: string) => act(async () => void fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } }));
const pages = async () => within(await screen.findByRole("list", { name: "Pages to replace in" }));
const status = () => screen.getByRole("status").textContent;
const names = async () => (await pages()).getAllByRole("checkbox").map((box) => (box as HTMLInputElement).labels![0]!.textContent);

beforeEach(async () => {
  localStorage.clear();
  onClose = vi.fn();
  vault = new MemoryVault(FILES);
  useReplaceMany.setState({ request: null });
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

describe("replacing in many pages", () => {
  it("shows old and new, replaces in the pages ticked, and says so", async () => {
    open({ kind: "vault" });
    await type("Replace with", "wombat");
    expect(await names()).toEqual(["ShutLocked, so left out", "Quokka facts1 match", "Old app1 match", "App1 match", "One2 matches"]);
    await waitFor(() => expect(status()).toBe("5 matches in 4 pages"));
    screen.getByText("Also in the title of 1 page.", { exact: false });
    const list = await pages();
    const one = list.getByRole("checkbox", { name: /^One/ }).closest("li")!;
    expect([one.querySelector("del")!.textContent, one.querySelector("ins")!.textContent]).toEqual(["quokka", "wombat"]);

    fireEvent.click(list.getByRole("checkbox", { name: /^Old app/ }));
    // A locked page cannot be ticked.
    fireEvent.click(list.getByRole("checkbox", { name: /^Shut/ }));
    expect(list.getByRole<HTMLInputElement>("checkbox", { name: /^Shut/ }).checked).toBe(false);
    expect(status()).toBe("4 matches in 3 pages");
    fireEvent.click(screen.getByRole("button", { name: "Replace 4" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());

    expect(await text("projects/app/pages/one.md")).toContain("A wombat and a wombat");
    expect(await text("projects/app-old/_project.md")).toBe(FILES["projects/app-old/_project.md"]);
    expect(await text("library/shut.md")).toBe(FILES["library/shut.md"]);
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Replaced 4 matches in 3 pages"]);
  });

  it("looks again when a page changed, says so, and has written nothing", async () => {
    open({ kind: "project", slug: "app" });
    await type("Replace with", "wombat");
    await pages();
    const was = await vault.read("projects/app/pages/one.md");
    await vault.saveBody(was.meta.path, "quokka quokka quokka\n", was.hash);
    fireEvent.click(screen.getByRole("button", { name: "Replace 3" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Some pages changed since the preview, so nothing was replaced/);
    await screen.findByRole("button", { name: "Replace 4" });
    expect(await text("projects/app/_project.md")).toBe(FILES["projects/app/_project.md"]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("goes from the pages found to the whole vault", async () => {
    open({ kind: "pages", paths: ["library/two.md"] });
    expect(await names()).toEqual(["Quokka facts1 match"]);
    fireEvent.click(screen.getByRole("radio", { name: "Whole vault" }));
    await waitFor(() => expect(status()).toBe("5 matches in 4 pages"));
  });

  it("says in words when there are too many pages, and does not replace", async () => {
    const row = (i: number) => ({ path: `library/${i}.md`, title: `P${i}`, hash: "h", count: 1, samples: [], titleHit: false, locked: false });
    vi.spyOn(vault, "findWithin").mockResolvedValue(Array.from({ length: 201 }, (_, i) => row(i)));
    const replace = vi.spyOn(vault, "replaceWithin");
    open({ kind: "vault" });
    await screen.findByText(/More than 200 pages hold this/);
    fireEvent.click(screen.getByRole("button", { name: "Replace 200" }));
    expect(replace).not.toHaveBeenCalled();
  });

  it("works by keys: Enter goes on, arrows walk the pages, Escape closes", async () => {
    open({ kind: "project", slug: "app" });
    const boxes = (await pages()).getAllByRole("checkbox");
    const find = screen.getByRole("textbox", { name: "Find" });
    expect(document.activeElement).toBe(find);
    fireEvent.keyDown(find, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Replace with" }));
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Replace 3" }));
    act(() => boxes[0]!.focus());
    fireEvent.keyDown(boxes[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(boxes[1]);
    expect(boxes.map((box) => box.tabIndex)).toEqual([-1, 0]);
    fireEvent.keyDown(boxes[1]!, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the command", () => {
  it("opens on the project of the page in front, else on the vault", async () => {
    const run = () => act(async () => COMMANDS.find((c) => c.id === "replace-many")!.run());
    useWorkspace.setState({ place: { view: "page", path: "projects/app/pages/one.md" } });
    render(<ReplaceMount />);
    await run();
    await screen.findByRole("dialog", { name: "Replace in many pages" });
    expect(screen.getByRole("radio", { name: "Project App" }).getAttribute("aria-checked")).toBe("true");
    act(() => useReplaceMany.getState().close());
    useWorkspace.setState({ place: { view: "home" } });
    await run();
    await screen.findByText("In the whole vault");
    expect(screen.queryByRole("radio")).toBeNull();
  });
});
