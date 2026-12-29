// The dialogs and lists for copying slides, the kept ones and the versions that were given: what the keys do, what is said, and its Undo.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { resetPreviews } from "../previews";
import { useDecks } from "../store";
import { askCopyTo, askSlides, closeSlideAsk } from "./asks";
import { lastLook } from "./copy-look";
import { GivenVersions } from "./GivenVersions";
import { keepSlides, keptDeckOf } from "./kept";
import { keepHost } from "./keep-host";
import { KeptSlides } from "./KeptSlides";
import SlideAsks from "./SlideAsks";
import { deckText, loadEngine, notesOf, parsed, ref } from "./test-decks";

vi.mock("@kasten-slides/react/slide-view", () => ({ SlideView: () => <div /> }));

const A = "library/a.deck";
const B = "library/b.deck";

beforeAll(loadEngine);
beforeEach(() => {
  localStorage.clear();
  resetPreviews();
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  closeSlideAsk();
});

async function open(files: Record<string, string>): Promise<MemoryVault> {
  const vault = new MemoryVault(files);
  useWorkspace.setState({ client: vault });
  await useDecks.getState().load();
  return vault;
}
const toast = () => useWorkspace.getState().toasts.at(-1);

describe("Copy to…", () => {
  it("copies to the deck typed for on Enter, and says so with Open and Undo", async () => {
    const vault = await open({ [A]: deckText("A", 3), [B]: deckText("B", 1) });
    const done = vi.fn();
    askCopyTo([ref(A, "s-a0001"), ref(A, "s-a0002")], done);
    render(<SlideAsks />);
    const field = screen.getByRole("combobox");
    // The deck they are all in is not among those they can go to.
    expect(screen.getAllByRole("option").map((one) => one.textContent)).toEqual([expect.stringContaining("New deck"), expect.stringContaining("B")]);
    fireEvent.change(field, { target: { value: "b" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(notesOf(await parsed(vault, B))).toEqual(["B 1", "A 1", "A 2"]);
    expect(toast()).toMatchObject({ text: "Copied 2 slides to “B”", also: { label: "Open" }, action: { label: "Undo" } });
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => void (await toast()!.action!.run()));
    await waitFor(async () => expect(notesOf(await parsed(vault, B))).toEqual(["B 1"]));
  });

  it("makes a new deck of what was typed when no deck is called that", async () => {
    const vault = await open({ [A]: deckText("A", 2) });
    askCopyTo([ref(A, "s-a0002")]);
    render(<SlideAsks />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Fresh" } });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    await waitFor(() => expect(toast()?.text).toBe("Copied 1 slide to “Fresh”"));
    expect((await vault.decks()).map((deck) => deck.title).sort()).toEqual(["A", "Fresh"]);
  });

  it("remembers the look that was chosen", async () => {
    await open({ [A]: deckText("A", 2), [B]: deckText("B", 1) });
    askCopyTo([ref(A, "s-a0002")]);
    render(<SlideAsks />);
    expect(screen.getByRole("radio", { name: "This deck's look" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Keep its own" }));
    expect(lastLook()).toBe("own");
  });

  it("stays open and says why when the slide is gone", async () => {
    await open({ [A]: deckText("A", 2), [B]: deckText("B", 1) });
    askCopyTo([{ ...ref(A, "s-gone"), title: "Lost" }]);
    render(<SlideAsks />);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
    await waitFor(() => expect(toast()).toMatchObject({ failed: true, text: expect.stringContaining("“Lost” is no longer in") }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("kept slides", () => {
  it("keeps a slide under its title when Enter is pressed", async () => {
    const vault = await open({ [A]: deckText("A", 2) });
    askSlides({ kind: "keep", slide: { ...ref(A, "s-a0001"), title: "The method" } });
    render(<SlideAsks />);
    const field = screen.getByRole("textbox") as HTMLInputElement;
    expect(field.value).toBe("The method");
    fireEvent.submit(field.form!);
    await waitFor(() => expect(toast()?.text).toBe("Kept the slide for use again"));
    expect(keptDeckOf(await vault.decks())?.slides).toBe(1);
  });

  it("is not there with nothing kept, and says how to keep one where an editor asks", async () => {
    await open({ [A]: deckText("A", 1) });
    const { container } = render(<KeptSlides />);
    expect(container.textContent).toBe("");
    cleanup();
    render(<KeptSlides onPick={() => {}} />);
    expect(screen.getByText(/No slide is kept yet/)).toBeTruthy();
  });

  it("gives the slide on Enter, and takes one out with Del, which can be undone", async () => {
    const vault = await open({ [A]: deckText("A", 2) });
    const { path, slides } = await keepSlides(vault, [ref(A, "s-a0001"), ref(A, "s-a0002")], ["One", "Two"]);
    await useDecks.getState().load();
    const pick = vi.fn();
    render(<KeptSlides onPick={pick} />);
    const list = await screen.findByRole("grid");
    act(() => list.focus());
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(pick.mock.calls[0]![0]).toMatchObject([{ deck: path, slide: expect.any(String) }]);
    fireEvent.keyDown(list, { key: "Delete" });
    await waitFor(() => expect(toast()?.text).toMatch(/^Took “(One|Two)” out/));
    expect((await parsed(vault, path)).slides).toHaveLength(1);
    await act(async () => void (await toast()!.action!.run()));
    await waitFor(async () => expect((await parsed(vault, path)).slides.map((one) => one.id)).toEqual(slides));
  });
});

describe("versions that were given", () => {
  /** A vault that keeps versions, as the preview's own does not. */
  async function withVersion(): Promise<MemoryVault> {
    const vault = await open({ [A]: deckText("A", 3) });
    const was = (await vault.deck(A)).text;
    Object.defineProperty(vault, "kind", { value: "vault" });
    Object.assign(vault, {
      nameVersion: vi.fn(async () => {}),
      namedVersions: async () => [{ id: "v1", label: "Given at the spring meeting", time: Date.now() }],
      version: async () => was,
    } satisfies Partial<Record<keyof VaultClient, unknown>>);
    const file = await vault.deck(A);
    await vault.saveDeck(A, deckText("A", 1), file.hash);
    return vault;
  }

  it("brings one back as one change with an Undo", async () => {
    const vault = await withVersion();
    render(<GivenVersions deck={A} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Bring/ }));
    await waitFor(() => expect(toast()?.text).toBe("The deck is again as in “Given at the spring meeting”"));
    expect((await parsed(vault, A)).slides).toHaveLength(3);
    await act(async () => void (await toast()!.action!.run()));
    await waitFor(async () => expect((await parsed(vault, A)).slides).toHaveLength(1));
  });

  it("shows one to look at, over the list that asked, and brings it back from there", async () => {
    const vault = await withVersion();
    const done = vi.fn();
    render(
      <>
        <GivenVersions deck={A} onDone={done} />
        <SlideAsks />
      </>,
    );
    fireEvent.click(await screen.findByText("Given at the spring meeting"));
    expect(done).toHaveBeenCalled();
    expect(await screen.findAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Bring this version back" }));
    await waitFor(async () => expect((await parsed(vault, A)).slides).toHaveLength(3));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("makes a new deck from one and leaves the deck alone", async () => {
    const vault = await withVersion();
    render(<GivenVersions deck={A} />);
    fireEvent.click(await screen.findByRole("button", { name: /^New deck/ }));
    await waitFor(() => expect(toast()?.text).toBe("Made “A, given at the spring meeting”"));
    expect((await vault.decks()).map((deck) => deck.slides).sort()).toEqual([1, 3]);
  });

  it("offers to keep the version after a talk, not after a try, and not where versions are not kept", async () => {
    const vault = await withVersion();
    const host = keepHost(vault, A);
    host.presented!(20_000);
    expect(toast()).toBeUndefined();
    host.presented!(20 * 60_000);
    expect(toast()).toMatchObject({ text: expect.stringContaining("Keep the version you gave as “Given on "), action: { label: "Keep" } });
    expect(keepHost(new MemoryVault({}), A).version).toBeUndefined();
  });
});
