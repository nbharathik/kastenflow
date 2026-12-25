import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { DEFAULT_KEYS } from "../shortcuts/keymap";
import { COMMANDS } from "../workspace/overlays/commands";
import { PAGE_COMMANDS } from "../workspace/overlays/page-commands";
import { useUnread } from "../chat/unread";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { kept } from "../workspace/vault-window";
import { doneBy, hasLink, isNewVault, useStartHere, useStartWatch } from "./model";
import { STEPS } from "./places";
import { showMe, stopShowing } from "./show-me";
import ShowMe from "./ShowMe";
import { StartHere } from "./StartHere";

const note = (path: string, kind: string, more: Partial<NoteMeta> = {}) => ({ path, kind, title: path, created: null, modified: Date.now(), ...more }) as NoteMeta;

function Home() {
  useStartWatch();
  return <StartHere />;
}

async function open(files: Record<string, string> = {}) {
  const client = new MemoryVault(files);
  await act(async () => useWorkspace.getState().connect({ client }));
  render(<Home />);
  return client;
}

beforeEach(() => {
  localStorage.clear();
  useStartHere.setState({ record: null });
  useUnread.setState({ working: 0 });
});
afterEach(() => {
  cleanup();
  stopShowing();
  document.body.innerHTML = "";
});

describe("the steps", () => {
  it("name commands that are there", () => {
    const ids = new Set([...COMMANDS, ...PAGE_COMMANDS].map((c) => c.id));
    for (const { command } of STEPS) if (command) expect(ids.has(command) || command in DEFAULT_KEYS, command).toBe(true);
  });

  it("are done by what was not there at the start", () => {
    const had = new Set(["library/kit.md"]);
    expect(doneBy(had, [note("library/kit.md", "page")], [])).toEqual([]);
    expect(doneBy(had, [note("library/welcome-to-kasten.md", "page")], [])).toEqual([]);
    expect(doneBy(had, [note("library/a.md", "page"), note("inbox/b.md", "card"), note("projects/c/_project.md", "project")], [{ path: "library/d.deck" }])).toEqual(["page", "note", "project", "slide"]);
  });

  it("know a link from two brackets", () => {
    expect(hasLink("See [[Roadmap]].")).toBe(true);
    expect(hasLink("Type `[[` to link")).toBe(false);
  });
});

describe("the list", () => {
  it("is for a vault made just now, not for one in use", () => {
    expect(isNewVault([])).toBe(true);
    expect(isNewVault([note("a.md", "page", { created: "2020-01-01T00:00:00Z" })])).toBe(false);
    expect(isNewVault(Array.from({ length: 16 }, (_, i) => note(`${i}.md`, "page")))).toBe(false);
    expect(isNewVault(Array.from({ length: 40 }, (_, i) => note(`templates/${i}.md`, "template", { created: "2020-01-01T00:00:00Z" })))).toBe(true);
  });

  it("ticks a page and a link as they are written, and an ask", async () => {
    await open();
    expect(screen.getByText("0 of 6")).toBeTruthy();
    await act(async () => void (await useWorkspace.getState().create({ kind: "page", title: "One", body: "Alone\n" }, false)));
    expect(await screen.findByText("1 of 6")).toBeTruthy();
    await act(async () => void (await useWorkspace.getState().create({ kind: "page", title: "Two", body: "See [[One]].\n" }, false)));
    expect(await screen.findByText("2 of 6")).toBeTruthy();
    act(() => useUnread.getState().setWorking(1));
    expect(await screen.findByText("3 of 6")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show me: Write a page" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show me: Start a project" })).toBeTruthy();
  });

  it("ticks a link written on the Welcome page, not the page itself", async () => {
    const client = await open();
    await act(async () => void (await useWorkspace.getState().takeTour()));
    expect(screen.getByText("0 of 6")).toBeTruthy();
    await act(async () => useWorkspace.getState().noteChanged((await client.append("library/welcome-to-kasten.md", "See [[Roadmap]].")).meta));
    expect(await screen.findByText("1 of 6")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show me: Link two pages" })).toBeNull();
  });

  it("stays closed, and writes nothing into the vault", async () => {
    const client = await open();
    const before = (await client.list()).map((n) => n.path);
    fireEvent.click(screen.getByRole("button", { name: "Close Start here" }));
    expect(screen.queryByText("Start here")).toBeNull();
    expect((await client.list()).map((n) => n.path)).toEqual(before);
    expect((kept()?.startHere as { closed: boolean }).closed).toBe(true);
  });
});

describe("Show me", () => {
  it("points at the place, gives it the focus, and goes with the next press", async () => {
    const field = document.createElement("textarea");
    field.dataset.captureBox = "";
    field.getBoundingClientRect = () => new DOMRect(100, 100, 300, 36);
    document.body.append(field);
    render(<ShowMe />);
    act(() => showMe(STEPS.find((s) => s.id === "note")!));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("press Enter"));
    expect(document.activeElement).toBe(field);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("puts the caret where a link is typed, not in the title", async () => {
    await open();
    const editor = document.createElement("div");
    editor.className = "ProseMirror";
    editor.tabIndex = 0;
    editor.getBoundingClientRect = () => new DOMRect(100, 100, 300, 36);
    document.body.append(editor);
    act(() => showMe(STEPS.find((s) => s.id === "link")!));
    await waitFor(() => expect(document.activeElement).toBe(editor));
  });
});
