// Settings over the app: what is behind it stays as it was, Escape closes one
// thing at a time, and a half-filled form is asked about first.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { CLAUDE, resetChat, scriptedChat } from "../../../chat/test-kit";
import { MemoryVault } from "../../preview/memory-vault";
import { useWorkspace } from "../../store";
import { openSettingsAt, useSettingsJump } from "./jump";
import { useDrafts } from "./leaving";
import { SettingsWindow } from "./SettingsWindow";

/** The app as far as Settings knows it: a page being written, and the window over it. */
function App() {
  const open = useSettingsJump((s) => s.open);
  const [text, setText] = useState("What I was writing");
  return (
    <>
      <div data-testid="column" style={{ overflow: "auto" }}>
        <textarea aria-label="Page" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      {open && <SettingsWindow />}
    </>
  );
}

// The window loads what it holds when it first opens; from then on it is there at once.
beforeAll(async () => {
  resetChat(scriptedChat([]));
  render(<SettingsWindow />);
  const early = screen.getByRole("textbox", { name: "Search settings" });
  // Before that it has the search already, and what is typed there is searched for.
  expect(document.activeElement).toBe(early);
  fireEvent.change(early, { target: { value: "zoom" } });
  expect(await screen.findByRole("heading", { name: "Search results" }, { timeout: 60_000 })).toBeTruthy();
  const field = screen.getByRole("textbox", { name: "Search settings" }) as HTMLInputElement;
  expect([field.value, document.activeElement, field.selectionStart]).toEqual(["zoom", field, 4]);
  cleanup();
}, 90_000);

beforeEach(async () => {
  localStorage.clear();
  useSettingsJump.setState({ open: false, target: null, typed: "" });
  useDrafts.setState({ count: 0, found: 0, asked: null });
  resetChat(scriptedChat([CLAUDE]));
  await useWorkspace.getState().connect({ client: new MemoryVault({ "library/a.md": "---\ntitle: A\n---\n", "library/b.md": "---\ntitle: B\n---\n" }) });
  useWorkspace.getState().go({ view: "page", path: "library/a.md" });
  useWorkspace.getState().go({ view: "page", path: "library/b.md" });
});
afterEach(cleanup);

const dialog = () => screen.queryByRole("dialog", { name: "Settings" });
const search = () => within(dialog()!).getByRole("textbox", { name: "Search settings" }) as HTMLInputElement;
const escape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

describe("the Settings window", () => {
  it("leaves the text, the cursor, the scroll, the tabs and Back as they were, and gives the focus back", async () => {
    render(<App />);
    const page = screen.getByRole("textbox", { name: "Page" }) as HTMLTextAreaElement;
    page.focus();
    page.setSelectionRange(5, 9);
    screen.getByTestId("column").scrollTop = 70;
    const { layout, place } = useWorkspace.getState();

    act(() => openSettingsAt("backup"));
    expect(dialog()).toBeTruthy();
    await waitFor(() => expect(dialog()!.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Pages" }));
    escape();
    expect(dialog()).toBeNull();

    await waitFor(() => expect(document.activeElement).toBe(page));
    expect([page.value, page.selectionStart, page.selectionEnd]).toEqual(["What I was writing", 5, 9]);
    expect(screen.getByTestId("column").scrollTop).toBe(70);
    expect(useWorkspace.getState().layout).toBe(layout);
    expect(useWorkspace.getState().place).toBe(place);
  });

  it("has the focus in its search, which the first Escape clears and the second leaves", async () => {
    render(<App />);
    act(() => openSettingsAt());
    await waitFor(() => expect(document.activeElement).toBe(search()));
    fireEvent.change(search(), { target: { value: "zoom" } });
    escape();
    expect(search().value).toBe("");
    expect(dialog()).toBeTruthy();
    escape();
    expect(dialog()).toBeNull();
  });

  it("closes only the question or the form on top with Escape", async () => {
    render(<App />);
    act(() => openSettingsAt("shortcuts"));
    const change = within(dialog()!).getByRole("button", { name: "Change the key for Journal" });
    fireEvent.click(change);
    fireEvent.keyDown(change, { key: "Escape" });
    expect(dialog()).toBeTruthy();
    escape();
    expect(dialog()).toBeNull();
  });

  it("asks before it forgets what was typed in a form, and closes at once without", async () => {
    render(<App />);
    act(() => openSettingsAt("ai"));
    fireEvent.click(await within(dialog()!).findByRole("button", { name: "Add an AI" }));
    const key = () => within(dialog()!).getByLabelText("Key") as HTMLInputElement;
    fireEvent.change(key(), { target: { value: "sk-half" } });
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Close settings" }));
    const asked = screen.getByRole("alertdialog", { name: "Leave without saving?" });
    fireEvent.click(within(asked).getByRole("button", { name: "Cancel" }));
    expect(key().value).toBe("sk-half");

    fireEvent.click(within(dialog()!).getByRole("button", { name: "Close settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(dialog()).toBeNull();
    expect(useDrafts.getState().count).toBe(0);
  });

  it("keeps a half-filled form through a search, and asks before a link takes it away", async () => {
    render(<App />);
    act(() => openSettingsAt("ai"));
    fireEvent.click(await within(dialog()!).findByRole("button", { name: "Add an AI" }));
    const key = () => within(dialog()!).getByLabelText("Key") as HTMLInputElement;
    fireEvent.change(key(), { target: { value: "sk-half" } });
    search().focus();
    fireEvent.change(search(), { target: { value: "zoom" } });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(dialog()!).getByRole("heading", { name: "Search results" })).toBeTruthy();
    escape();
    expect(search().value).toBe("");
    expect(key().value).toBe("sk-half");
    expect(key().closest("[hidden]")).toBeNull();

    act(() => openSettingsAt("pages"));
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Leave without saving?" })).getByRole("button", { name: "Cancel" }));
    expect(key().value).toBe("sk-half");
    act(() => openSettingsAt("pages"));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(within(dialog()!).getByRole("heading", { level: 2, name: "Pages" })).toBeTruthy();
  });

  it("asks before another provider's form takes the place of a half-filled one, and gives the focus back after it", async () => {
    render(<App />);
    act(() => openSettingsAt("ai"));
    const button = (name: string) => within(dialog()!).getByRole("button", { name });
    fireEvent.click(await within(dialog()!).findByRole("button", { name: "Add an AI" }));
    const key = () => within(dialog()!).getByLabelText("Key") as HTMLInputElement;
    fireEvent.change(key(), { target: { value: "sk-half" } });
    fireEvent.click(button(`Change ${CLAUDE.name}`));
    fireEvent.click(within(screen.getByRole("alertdialog", { name: "Leave without saving?" })).getByRole("button", { name: "Cancel" }));
    expect(key().value).toBe("sk-half");
    fireEvent.click(button(`Change ${CLAUDE.name}`));
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(within(dialog()!).getByRole("form", { name: `Change ${CLAUDE.name}` })).toBeTruthy();
    expect(key().value).toBe("");

    key().focus();
    escape();
    expect(document.activeElement).toBe(button(`Change ${CLAUDE.name}`));
    fireEvent.click(button(`Remove ${CLAUDE.name}`));
    escape();
    expect(document.activeElement).toBe(button(`Remove ${CLAUDE.name}`));
    fireEvent.click(button(`Remove ${CLAUDE.name}`));
    await act(async () => fireEvent.click(button("Remove")));
    expect(document.activeElement).toBe(button("Add an AI"));
  });

  it("keeps the keys when what had the focus goes away", async () => {
    render(<App />);
    act(() => openSettingsAt("pages"));
    const outside = vi.fn();
    document.addEventListener("keydown", outside);
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
    expect(document.activeElement).toBe(search());
    document.removeEventListener("keydown", outside);
    // The page behind looks at where the focus is, and at whether the key was taken.
    expect(outside.mock.calls[0]![0].defaultPrevented).toBe(true);
  });

  it("closes when a page is opened from it", () => {
    render(<App />);
    act(() => openSettingsAt());
    act(() => useWorkspace.getState().go({ view: "page", path: "library/a.md" }));
    expect(dialog()).toBeNull();
  });
});
