// Choosing a starter in the gallery, and "Edit code" in a smart page's header.

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePlugins } from "../../../plugins/registry";
import { FakeBackend } from "../test-support/fake-frame";
import { FakeObserver } from "../test-support/observer";
import { SmartPage } from "../SmartPage";
import { chooseStarter } from "./starter-picker";
import { FakeAuthor } from "./test-support/fake-author";

const flows = vi.hoisted(() => ({ newSmartPage: vi.fn(async () => null), turnIntoSmartPage: vi.fn(async () => true) }));
vi.mock("./flows", () => flows);

const closers: (() => void)[] = [];
const open = (options: Parameters<typeof chooseStarter>[0]) => {
  const close = chooseStarter(options);
  closers.push(close);
  return close;
};

beforeEach(() => {
  FakeObserver.reset();
  vi.stubGlobal("IntersectionObserver", FakeObserver);
});
afterEach(async () => {
  cleanup();
  closers.splice(0).forEach((close) => close());
  // Let the lists the tests left open unmount themselves before the next test.
  await new Promise((resolve) => setTimeout(resolve, 5));
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const names = () => screen.getAllByRole("option").map((o) => o.querySelector(".block-gallery-name")!.textContent);
const current = () => screen.getByRole("option", { selected: true }).querySelector(".block-gallery-name")!.textContent;
const search = () => screen.getByRole("combobox", { name: "Search blocks" });

describe("choosing a starter in the gallery", () => {
  beforeEach(() => usePlugins.setState({ on: { smart: true } }));
  afterEach(() => usePlugins.setState({ on: {} }));

  it("lists the starters by group, the person's own last, with search focused and the first ready to take", async () => {
    open({ backend: new FakeAuthor() });
    await screen.findAllByRole("option");
    expect(names()).toEqual(["Tracker", "Dashboard", "Reading"]);
    expect(document.activeElement).toBe(search());
    expect(current()).toBe("Tracker");
    expect(search().getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { selected: true }).id);
  });

  it("makes the page from the starter that is clicked, and closes", async () => {
    open({ backend: new FakeAuthor() });
    fireEvent.click(await screen.findByRole("option", { name: /Dashboard/ }));
    expect(flows.newSmartPage).toHaveBeenCalledWith("dashboard", expect.anything(), undefined);
    await waitFor(() => expect(screen.queryByRole("listbox", { name: "New smart page" })).toBeNull());
  });

  it("walks the grid with the arrow keys and takes a template of the person's own with Enter", async () => {
    open({ backend: new FakeAuthor() });
    await screen.findAllByRole("option");
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    fireEvent.keyDown(search(), { key: "ArrowRight" });
    fireEvent.keyDown(search(), { key: "ArrowRight" });
    expect(current()).toBe("Reading");
    fireEvent.keyDown(search(), { key: "Enter" });
    expect(flows.newSmartPage).toHaveBeenCalledWith("mine:reading", expect.anything(), undefined);
  });

  it("narrows by typing, over every group", async () => {
    open({ backend: new FakeAuthor() });
    await screen.findAllByRole("option");
    fireEvent.click(screen.getByRole("button", { name: "Track" }));
    expect(names()).toEqual(["Tracker"]);
    fireEvent.change(search(), { target: { value: "dash" } });
    expect(names()).toEqual(["Dashboard"]);
    fireEvent.change(search(), { target: { value: "zzz" } });
    expect(screen.getByText("Nothing matches “zzz”")).toBeTruthy();
  });

  it("turns a page into a smart page when asked to, and tells its owner", async () => {
    const onDone = vi.fn();
    open({ turnInto: "library/a.md", onDone, backend: new FakeAuthor() });
    fireEvent.click(await screen.findByRole("option", { name: /Dashboard/ }));
    expect(flows.turnIntoSmartPage).toHaveBeenCalledWith("library/a.md", "dashboard", expect.anything());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.queryByRole("listbox", { name: "Turn into smart page" })).toBeNull();
  });

  it("offers to turn smart pages on while they are off, and makes nothing until then", async () => {
    usePlugins.setState({ on: {} });
    open({ backend: new FakeAuthor() });
    await screen.findAllByRole("option");
    fireEvent.keyDown(search(), { key: "Enter" });
    const button = await screen.findByRole("button", { name: "Turn on smart pages" });
    expect(document.activeElement).toBe(button);
    expect(flows.newSmartPage).not.toHaveBeenCalled();
    fireEvent.keyDown(button, { key: "Escape" });
    expect(document.activeElement).toBe(search());
  });

  it("says why it could not list, with Try again", async () => {
    const author = new FakeAuthor();
    author.starters = async () => {
      throw new Error("The app did not answer.");
    };
    open({ backend: author });
    expect((await screen.findByRole("alert")).textContent).toContain("The app did not answer.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("closes with Escape", async () => {
    open({ backend: new FakeAuthor() });
    // Its list is drawn before it hears the keys; once the starters are there, it does.
    await screen.findAllByRole("option");
    fireEvent.keyDown(search(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox", { name: "New smart page" })).toBeNull());
  });
});

describe("Edit code in a smart page", () => {
  const mount = (side: "smart" | "code", onSide = vi.fn()) => ({ onSide, ...render(<SmartPage pagePath="library/t.md" pageId="01T" title="T" side={side} onSide={onSide} backend={new FakeBackend()} author={new FakeAuthor()} />) });

  it("is a button next to Reload, outside the Smart · Notes · History switch", () => {
    const { onSide } = mount("smart");
    const group = screen.getByRole("group", { name: "Smart page" });
    expect(group.querySelectorAll("button")).toHaveLength(3);
    const edit = screen.getByRole("button", { name: "Edit code" });
    expect(group.contains(edit)).toBe(false);
    expect(edit.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(edit);
    expect(onSide).toHaveBeenCalledWith("code");
  });

  it("opens the editor on the code side and goes back from the same button", async () => {
    const { onSide } = mount("code");
    expect(screen.getByRole("button", { name: "Edit code" }).getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByRole("navigation", { name: "Files of this page" }, { timeout: 8000 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit code" }));
    expect(onSide).toHaveBeenCalledWith("smart");
  });

  it("offers a starter on a smart page that has no view yet", async () => {
    const backend = new FakeBackend();
    backend.pageInfo = { ready: false };
    render(<SmartPage pagePath="library/t.md" pageId="01T" title="T" side="smart" onSide={vi.fn()} backend={backend} author={new FakeAuthor()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Start from a starter" }));
    expect(await screen.findByRole("listbox", { name: "Turn into smart page" })).toBeTruthy();
  });
});
