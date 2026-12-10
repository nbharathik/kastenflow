import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { ScriptsDialog } from "./ScriptsDialog.tsx";
import type { ScriptFile, ScriptRun } from "./types.ts";

afterEach(cleanup);

const OK: ScriptRun = { ok: true, steps: [], logs: [], warnings: [], at: 0 };

/** The dialog on a deck with the given scripts saved beside it. */
async function open(files: Record<string, string>, extra: { save?: (file: string, text: string) => Promise<void> } = {}) {
  const host = new MemoryHost();
  const store = new Map(Object.entries(files));
  const hashOf = (text: string) => `h${text.length}`;
  const save = vi.fn(async (file: string, text: string, base: string | null) => {
    void base;
    await extra.save?.(file, text);
    store.set(file, text);
    return { hash: hashOf(text) };
  });
  const run = vi.fn(async () => OK);
  const apply = vi.fn(async () => ({ made: 1, replaced: 0, keptByHand: 0, changed: true }));
  host.scripts = {
    list: async (): Promise<ScriptFile[]> => [...store].map(([name, text]) => ({ name, text, hash: hashOf(text) })),
    save,
    run,
    apply,
  };
  const session = new EditorSession(await newDeck("Scripts", "Light"), host, { saveDelay: 60_000 });
  const onClose = vi.fn();
  render(<ScriptsDialog session={session} ui={new EditorUi()} onClose={onClose} />);
  return { session, host, save, run, apply, onClose };
}

const code = (name: string) => screen.getByLabelText(`Script ${name}`) as HTMLTextAreaElement;
const type = (name: string, text: string) => fireEvent.change(code(name), { target: { value: text } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("the scripts dialog", () => {
  it("does not drop edits on the way to another script: it asks, and Keep editing, Save or Discard each do what they say", async () => {
    const { save } = await open({ "a.js": "one", "b.js": "two" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    type("a", "one, edited");
    click("b");
    expect(screen.getByRole("alert").textContent).toContain("not saved");
    expect(code("a").value).toBe("one, edited");
    click("Keep editing");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(code("a").value).toBe("one, edited");
    click("b");
    click("Save and go on");
    await waitFor(() => expect(code("b").value).toBe("two"));
    expect(save).toHaveBeenCalledWith("a.js", "one, edited", "h3");
    // Back to a, edit, go to b and discard: a is as it was saved, not as it was edited.
    click("a");
    await waitFor(() => expect(code("a").value).toBe("one, edited"));
    type("a", "gone");
    click("b");
    click("Discard");
    await waitFor(() => expect(code("b").value).toBe("two"));
    click("a");
    expect(code("a").value).toBe("one, edited");
  });

  it("does not close over unsaved edits without asking either", async () => {
    const { onClose } = await open({ "a.js": "one" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    click("Done");
    expect(onClose).toHaveBeenCalledTimes(1);
    onClose.mockClear();
    type("a", "changed");
    click("Done");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("not saved");
    click("Discard");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lists a new script in the list at once, before it is saved", async () => {
    await open({ "a.js": "one" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    fireEvent.change(screen.getByLabelText("Name of a new script"), { target: { value: "Fresh" } });
    click("Add");
    // Add itself goes first through the question: "a" has no edits, so it goes straight on.
    expect(code("Fresh")).toBeTruthy();
    const list = screen.getByRole("navigation", { name: "Scripts and notes" });
    expect([...list.querySelectorAll("button")].map((b) => b.textContent)).toContain("Fresh");
    expect(list.querySelector('[aria-current="true"]')?.textContent).toBe("Fresh");
  });

  it("saves once however often Save is pressed, and is busy meanwhile", async () => {
    let finish: () => void = () => {};
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const { save } = await open({ "a.js": "one" }, { save: () => gate });
    await waitFor(() => expect(code("a").value).toBe("one"));
    type("a", "two");
    const button = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(screen.getByRole("status").textContent).toBe("Saved.");
  });

  it("runs a script that is saved without saving it again", async () => {
    const { save, run, apply } = await open({ "a.js": "one" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    click("Run");
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(run).toHaveBeenCalledWith("one", expect.anything());
    expect(save).not.toHaveBeenCalled();
  });

  it("takes the run into the editor as a step of its own history, before it lets go", async () => {
    const { session, host } = await open({ "a.js": "one" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    const adopt = vi.spyOn(session, "adopt").mockReturnValue(true);
    host.scripts!.apply = vi.fn(async () => ({ made: 1, replaced: 0, keptByHand: 0, changed: true, text: "the deck as the run wrote it" }));
    click("Run");
    await waitFor(() => expect(adopt).toHaveBeenCalledWith("the deck as the run wrote it"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Made 1 slide"));
  });

  it("saves what was changed before it runs it", async () => {
    const { save, run } = await open({ "a.js": "one" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    type("a", "two");
    click("Run");
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith("a.js", "two", "h3");
    expect(run).toHaveBeenCalledWith("two", expect.anything());
  });

  it("does not run when the deck could not be saved first, and says so", async () => {
    const { session, host, run, apply } = await open({ "a.js": "one" });
    await waitFor(() => expect(code("a").value).toBe("one"));
    host.answer = { status: "conflict", theirs: "{}" };
    session.run(() => session.core.apply("add_slide", { layout: "blank" }));
    click("Run");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("saved first"));
    expect(run).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });
});
