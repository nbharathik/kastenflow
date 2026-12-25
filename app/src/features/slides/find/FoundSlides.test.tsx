// The finder: slides by their words in groups by deck, the same slide once, picks that outlast a search, and what the keys do.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { deckUi } from "../deck-ui";
import { deckFilesChanged } from "../events";
import { useDecks } from "../store";
import { FoundSlides } from "./FoundSlides";
import { resetFound } from "./found";
import { SlideAsksHost } from "./SlideAsksHost";
import { deckText, loadEngine, parsed } from "./test-decks";
import { useTray } from "./tray";

beforeAll(loadEngine);

const A = "library/a.deck";
const B = "library/b.deck";
let client: MemoryVault;

/** A deck whose slides are called so. */
const talk = (title: string, slides: string[]) =>
  deckText(title, slides.length, "Light", (deck) =>
    deck.slides.forEach((slide, i) => {
      slide.notes = "";
      const box = slide.elements.find((element) => element.type === "text" && element.placeholder === "title") as { text: unknown };
      box.text = { paragraphs: [{ runs: [{ t: slides[i]! }] }] };
    }),
  );

beforeEach(async () => {
  resetFound();
  useTray.setState({ page: [], insert: [] });
  client = new MemoryVault({ [A]: talk("Alpha", ["Growth of kilns", "Costs"]), [B]: talk("Beta", ["Growth of kilns", "Kiln repairs", "Thanks"]) });
  useWorkspace.setState({ client, ready: true, toasts: [], openPath: vi.fn() });
  await useDecks.getState().load();
});
afterEach(cleanup);

const list = () => screen.findByRole("grid", { name: "Slides found" });
const cards = async () => within(await list()).getAllByRole("row").filter((row) => row.className.includes("sf-card"));
const key = async (name: string) => fireEvent.keyDown(await list(), { key: name });

describe("FoundSlides", () => {
  it("shows nothing while nothing is asked, and nothing when nothing is found", async () => {
    const search = vi.spyOn(client, "searchSlides");
    const { rerender, container } = render(<FoundSlides query="" />);
    expect(container.textContent).toBe("");
    expect(search).not.toHaveBeenCalled();
    rerender(<FoundSlides query="zebra" />);
    await waitFor(() => expect(search).toHaveBeenCalled());
    await act(async () => {});
    expect(container.textContent).toBe("");
  });

  it("shows the same slide once, counts what it shows, and marks the words", async () => {
    render(<FoundSlides query="kiln" />);
    expect(await cards()).toHaveLength(2);
    expect(screen.getByRole("heading", { name: /Slides 2/ })).toBeTruthy();
    expect(screen.getAllByText(/^kiln$/i, { selector: "mark" }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "in 2 decks" }));
    expect(await screen.findByRole("menuitem", { name: /Alpha, slide 1/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Beta, slide 1/ })).toBeTruthy();
  });

  it("opens the deck at the slide with Enter", async () => {
    render(<FoundSlides query="repairs" />);
    const [card] = await cards();
    await key("ArrowDown");
    if (!card!.hasAttribute("data-current")) await key("ArrowDown");
    await key("Enter");
    const id = (await parsed(client, B)).slides[1]!.id;
    expect(useWorkspace.getState().openPath).toHaveBeenCalledWith(B, "here");
    expect(deckUi(B)?.slideId).toBe(id);
  });

  it("shows a slide large with Space, goes on with the arrows and closes with Space", async () => {
    render(<FoundSlides query="repairs" />);
    fireEvent.pointerMove((await cards())[0]!);
    await key("ArrowDown");
    if (!(await cards())[0]!.hasAttribute("data-current")) await key("ArrowDown");
    await key(" ");
    const dialog = await screen.findByRole("dialog", { name: "Kiln repairs" });
    expect(within(dialog).getByText("slide 2 of 3 in Beta")).toBeTruthy();
    fireEvent.keyDown(within(dialog).getByText("Kiln repairs"), { key: " " });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps what is picked through another search and makes one deck of it, with one undo", async () => {
    const { rerender } = render(<FoundSlides query="costs" />);
    fireEvent.click((await cards())[0]!.querySelector("[data-pick]")!);
    expect(await screen.findByText("1 picked")).toBeTruthy();
    rerender(<FoundSlides query="thanks" />);
    await waitFor(async () => expect((await cards())[0]!.textContent).toContain("Thanks"));
    fireEvent.click((await cards())[0]!.querySelector("[data-pick]")!);
    expect(await screen.findByText("2 picked")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New deck from these" }));
    await waitFor(() => expect(useWorkspace.getState().openPath).toHaveBeenCalled());
    const path = vi.mocked(useWorkspace.getState().openPath).mock.calls[0]![0];
    expect((await parsed(client, path)).slides).toHaveLength(2);
    expect(screen.queryByText("2 picked")).toBeNull();
    const [toast] = useWorkspace.getState().toasts;
    expect(toast!.action?.label).toBe("Undo");
    await act(async () => void (await toast!.action!.run()));
    await expect(client.deck(path)).rejects.toThrow();
  });

  it("copies what is picked to a deck", async () => {
    render(
      <>
        <FoundSlides query="costs" />
        <SlideAsksHost />
      </>,
    );
    fireEvent.click((await cards())[0]!.querySelector("[data-pick]")!);
    fireEvent.click(await screen.findByRole("button", { name: "Copy to…" }));
    fireEvent.click(await screen.findByRole("option", { name: /Beta/ }));
    await waitFor(async () => expect((await parsed(client, B)).slides).toHaveLength(4));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says so in one line when it fails, and tries again", async () => {
    const search = vi.spyOn(client, "searchSlides").mockRejectedValueOnce(new Error("no index"));
    render(<FoundSlides query="costs" />);
    expect((await screen.findByRole("alert")).textContent).toContain("no index");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await cards()).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(search).toHaveBeenCalledTimes(2);
  });

  it("asks again while decks are being read and after a deck changes", async () => {
    const real = client.searchSlides.bind(client);
    const search = vi.spyOn(client, "searchSlides").mockImplementationOnce(async (ask) => ({ ...(await real(ask)), waiting: 3 }));
    render(<FoundSlides query="costs" />);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const file = await client.deck(B);
    await client.saveDeck(B, file.text.replace("Thanks", "Costs again"), file.hash);
    act(() => deckFilesChanged([B]));
    await waitFor(async () => expect(await cards()).toHaveLength(2), { timeout: 2000 });
  });

  it("gives an editor what is picked instead of opening it", async () => {
    const onPick = vi.fn();
    render(<FoundSlides query="costs" onPick={onPick} />);
    fireEvent.click((await cards())[0]!);
    expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ deck: A, title: "Costs", number: 2, of: 2 })]);
  });
});
