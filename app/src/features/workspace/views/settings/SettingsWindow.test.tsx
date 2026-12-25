// Settings over the app: what is behind it stays as it was, Escape closes one
// thing at a time, and a half-filled form is asked about first.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CLAUDE, resetChat, scriptedChat } from "../../../chat/test-kit";
import { MemoryVault } from "../../preview/memory-vault";
import { useWorkspace } from "../../store";
import { useDrafts } from "./drafts";
import { openSettingsAt, useSettingsJump } from "./jump";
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

beforeEach(async () => {
  localStorage.clear();
  useSettingsJump.setState({ open: false, target: null });
  useDrafts.setState({ count: 0, asked: null });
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
    fireEvent.click(await within(dialog()!).findByRole("button", { name: "Add a provider" }));
    const key = () => within(dialog()!).getByLabelText(/^API key/) as HTMLInputElement;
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

  it("closes when a page is opened from it", () => {
    render(<App />);
    act(() => openSettingsAt());
    act(() => useWorkspace.getState().go({ view: "page", path: "library/a.md" }));
    expect(dialog()).toBeNull();
  });
});
