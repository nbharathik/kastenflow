// The card beside commented words: answer, correct one's own, settle and take
// that back, words kept when it closes. The page and its editor are the
// window's own, the vault is the preview's.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { COMMANDS } from "../../workspace/overlays/commands";
import { NotePage } from "../../workspace/page/NotePage";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";

const PAGE = "library/plan.md";
const OTHER = "library/other.md";
const TEXT = "Book the guesthouse early.\n";
const SEED = { [PAGE]: `---\ntitle: Plan\n---\n${TEXT}`, [OTHER]: `---\ntitle: Other\n---\n${TEXT}` };

let vault: MemoryVault;
const run = (id: string) => act(async () => void (await COMMANDS.find((c) => c.id === id)!.run()));
const lines = () => [...document.querySelectorAll(".kasten-comment-words")].map((el) => el.textContent);
const card = () => screen.findByRole("dialog", { name: "Comments on these words" });

async function open(path = PAGE) {
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(path);
  const view = render(<NotePage client={vault} path={path} />);
  await waitFor(() => expect(document.querySelector(".ProseMirror")?.textContent).toContain("guesthouse"), { timeout: 30_000 });
  return view;
}
const about = (text: string) => vault.addComment(PAGE, { anchor: { section: "", nth: 1, quote: "guesthouse" }, text });

beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault({ ...SEED });
  useWorkspace.setState({ toasts: [] });
});
afterEach(cleanup);

describe("the comments in the page", () => {
  it("are answered, corrected and settled in a card, and settling can be undone", async () => {
    const asked = await about("Which on?");
    await open();
    await waitFor(() => expect(lines()).toEqual(["guesthouse"]));
    await run("next-comment");
    const box = within(await card());
    const field = box.getByRole("textbox", { name: "Answer" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "The one by the lake" } });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    await box.findByText("The one by the lake", { selector: ".kasten-said-text" });
    expect((await vault.comments(PAGE))[1]).toMatchObject({ replyTo: asked.id, text: "The one by the lake" });

    fireEvent.click(box.getAllByRole("button", { name: "Correct" })[0]!);
    fireEvent.change(box.getByRole("textbox", { name: "Correct your words" }), { target: { value: "Which one?" } });
    fireEvent.click(box.getByRole("button", { name: "Save" }));
    await box.findByText("Which one?", { selector: ".kasten-said-text" });

    fireEvent.click(box.getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(lines()).toEqual([]));
    expect(screen.queryByRole("dialog")).toBeNull();
    const notice = useWorkspace.getState().toasts.find((t) => t.text === "Comment resolved")!;
    await act(async () => void (await notice.action!.run()));
    await waitFor(() => expect(lines()).toEqual(["guesthouse"]));
    expect((await vault.read(PAGE)).text).toBe(SEED[PAGE]);
  }, 60_000);

  it("keep half-written words when Escape closes the card, and give the text the focus", async () => {
    await about("Which one?");
    await open();
    await waitFor(() => expect(lines()).toHaveLength(1));
    await run("next-comment");
    fireEvent.change(within(await card()).getByRole("textbox", { name: "Answer" }), { target: { value: "The one by" } });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Comments on these words" })).toBeNull());
    expect(document.activeElement).toBe(document.querySelector(".ProseMirror"));
    await run("prev-comment");
    expect((within(await card()).getByRole("textbox", { name: "Answer" }) as HTMLTextAreaElement).value).toBe("The one by");
  }, 60_000);

  it("begin with the words picked", async () => {
    await open();
    const words = document.querySelector(".ProseMirror p")!.firstChild!;
    act(() => document.querySelector<HTMLElement>(".ProseMirror")!.focus());
    const range = document.createRange();
    range.setStart(words, 9);
    range.setEnd(words, 19);
    act(() => {
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
    });
    // The text shows a moment before the page knows its editor.
    await vi.waitFor(async () => {
      await run("comment-here");
      await screen.findByRole("dialog", { name: "New comment" });
    }, 20_000);
    const box = within(screen.getByRole("dialog", { name: "New comment" }));
    fireEvent.change(box.getByRole("textbox"), { target: { value: "By the lake?" } });
    fireEvent.click(box.getByRole("button", { name: "Comment" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((await vault.comments(PAGE))[0]).toMatchObject({ text: "By the lake?", anchor: { quote: "guesthouse" } });
    expect(lines()).toEqual(["guesthouse"]);
  }, 60_000);

  it("are never shown on another page with the same words", async () => {
    await about("Which one?");
    const view = await open();
    await waitFor(() => expect(lines()).toHaveLength(1));
    view.rerender(<NotePage client={vault} path={OTHER} />);
    await waitFor(() => expect(screen.getByDisplayValue("Other")).toBeTruthy(), { timeout: 30_000 });
    await waitFor(() => expect(document.querySelector(".ProseMirror")?.textContent).toContain("guesthouse"), { timeout: 30_000 });
    expect(lines()).toEqual([]);
  }, 60_000);

  it("are the same in two places that show the page", async () => {
    await about("Which one?");
    await open();
    render(<NotePage client={vault} path={PAGE} />);
    await waitFor(() => expect(lines()).toHaveLength(2), { timeout: 30_000 });
    // Settled in one, it is settled in the other.
    await run("next-comment");
    fireEvent.click(within(await card()).getByRole("button", { name: "Resolve" }));
    await waitFor(() => expect(lines()).toEqual([]));
  }, 60_000);
});
