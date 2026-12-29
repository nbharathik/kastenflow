import type { Deck } from "@kasten-slides/wasm";
import { DeckEngine } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { changedCount, compareDecks } from "./compare.ts";
import { DeckHistoryDialog } from "./DeckHistoryDialog.tsx";
import type { DeckVersion } from "./history-host.ts";

afterEach(cleanup);

const words = (t: string) => ({ paragraphs: [{ runs: [{ t }] }] });

/** A deck with a cover and `titles.length` slides, each a blank slide with a text box of its title. */
async function deckOf(titles: string[]): Promise<DeckEngine> {
  const engine = await newDeck("History", "Light");
  for (const title of titles) {
    const slide = engine.apply("add_slide", { layout: "blank" }).output.slide;
    engine.apply("add_elements", { slide, elements: [{ type: "text", id: `t-${title}`, x: 40, y: 40, w: 300, h: 60, text: words(title) }] as never });
  }
  return engine;
}

const slideTitles = (deck: Deck): string[] => deck.slides.slice(1).map((s) => (s.elements[0] as { text: { paragraphs: { runs: { t: string }[] }[] } }).text.paragraphs[0]!.runs[0]!.t);

describe("comparing two versions", () => {
  it("marks the slides that are the same, changed, added and removed, in the order of the newer with removed ones where they stood", async () => {
    const older = (await deckOf(["A", "B", "C"])).deck;
    // The newer one: A as it was, B changed in place, C gone, D new.
    const newer = structuredClone(older);
    const [cover, a, b] = newer.slides;
    (b!.elements[0] as { text: { paragraphs: { runs: { t: string }[] }[] } }).text.paragraphs[0]!.runs[0]!.t = "B, changed";
    newer.slides = [cover!, a!, b!, { ...structuredClone(a!), id: "s-new" }];
    const rows = compareDecks(older, newer);
    expect(rows.map((r) => [r.id === "s-new" ? "new" : older.slides.findIndex((s) => s.id === r.id), r.how])).toEqual([
      [0, "same"],
      [1, "same"],
      [2, "changed"],
      [3, "removed"],
      ["new", "added"],
    ]);
    expect(changedCount(rows)).toBe(3);
    expect(rows[3]?.after).toBeNull();
    expect(rows[4]?.before).toBeNull();
  });

  it("calls every slide changed when the theme changes, and none when nothing did", async () => {
    const deck = (await deckOf(["A"])).deck;
    expect(changedCount(compareDecks(deck, structuredClone(deck)))).toBe(0);
    const other = structuredClone(deck);
    other.theme.colors.accent1 = "#123456";
    expect(compareDecks(deck, other).every((r) => r.how === "changed")).toBe(true);
  });
});

describe("Deck → History", () => {
  /** An editor on the deck as it is now (cover, A, B, C), with a host that kept two earlier versions. */
  async function open(options: { versions?: DeckVersion[]; fail?: boolean; named?: string[]; edit?: (engine: DeckEngine) => void; name?: (label: string) => Promise<void> } = {}) {
    localStorage.clear();
    const old1 = await deckOf(["A"]);
    const old2 = await deckOf(["A", "B"]);
    const texts = new Map<string, string>([
      ["v1", old1.save()],
      ["v2", old2.save()],
    ]);
    const host = new MemoryHost();
    const listed: DeckVersion[] = [
      { id: "v2", time: Date.parse("2026-11-02T10:00:00Z"), author: "You", summary: "deck: save History" },
      { id: "v1", time: Date.parse("2026-11-02T09:00:00Z"), author: "Assistant (chat)", summary: "deck: save History", assistant: true },
    ];
    const names: string[] = options.named ?? [];
    host.history = {
      versions: async () => {
        if (options.fail) throw new Error("no history");
        return options.versions ?? [...names.map((label, i): DeckVersion => ({ id: `n${i}`, time: Date.parse("2026-11-02T11:00:00Z"), author: "You", summary: `version: ${label}`, what: "name", label })), ...listed];
      },
      read: async (id) => texts.get(id),
    };
    const sendName = options.name;
    if (sendName) {
      host.history.name = async (label) => {
        await sendName(label);
        names.push(label);
      };
    }
    const now = await deckOf(["A", "B", "C"]);
    options.edit?.(now);
    const session = new EditorSession(now, host, { saveDelay: 60_000 });
    const ui = new EditorUi();
    let closed = 0;
    render(<DeckHistoryDialog session={session} ui={ui} onClose={() => (closed += 1)} />);
    return { session, host, names, closed: () => closed };
  }

  it("lists the saved versions, newest first, and shows the slides that differ from the deck as it is now", async () => {
    await open();
    const select = (await screen.findByLabelText("Version")) as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(["v2", "v1"]);
    expect(select.options[1]?.textContent).toContain("Assistant (chat)");
    expect((screen.getByLabelText("Compare with") as HTMLSelectElement).value).toBe("current");
    await screen.findByText("1 of 4 slides differ.");
    const rows = document.querySelectorAll(".ks-hs-row.is-added, .ks-hs-row.is-changed, .ks-hs-row.is-removed");
    expect(rows).toHaveLength(1);
    expect(within(rows[0] as HTMLElement).getByText("Added")).toBeTruthy();
  });

  it("compares any two versions, and can show every slide", async () => {
    await open();
    await screen.findByText("1 of 4 slides differ.");
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "v1" } });
    fireEvent.change(screen.getByLabelText("Compare with"), { target: { value: "v2" } });
    await screen.findByText("1 of 3 slides differ.");
    fireEvent.click(screen.getByRole("checkbox", { name: /Only slides that differ/ }));
    expect(document.querySelectorAll(".ks-hs-row")).toHaveLength(3);
  });

  it("brings an old version back as one step that can be undone, saved as a new version, and closes", async () => {
    const { session, host, closed } = await open();
    await screen.findByText("1 of 4 slides differ.");
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "v1" } });
    await screen.findByText("2 of 4 slides differ.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore as new version" }));
    });
    expect(slideTitles(session.deck)).toEqual(["A"]);
    expect(session.state.undoLabel).toBeTruthy();
    expect(closed()).toBe(1);
    await waitFor(() => expect(host.saves.length).toBeGreaterThan(0));
    expect(DeckEngine.open(host.saves.at(-1)!).deck.slides).toHaveLength(2);
    act(() => session.undo());
    expect(slideTitles(session.deck)).toEqual(["A", "B", "C"]);
  });

  it("makes a version of the deck as it is before an old one takes its place", async () => {
    const { session, host } = await open();
    await screen.findByText("1 of 4 slides differ.");
    const kept: number[] = [];
    host.history!.keep = async () => void kept.push(DeckEngine.open(host.saves.at(-1)!).deck.slides.length);
    act(() => void session.slides.add({ layout: "blank" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore as new version" }));
    });
    // First what was on the slides, the slide added a moment ago too; then the version brought back.
    await waitFor(() => expect(kept).toEqual([5, 3]));
  });

  it("says who made each version and what it did, with how many slides it changed once that is read", async () => {
    await open({ named: ["Before the committee"] });
    const select = (await screen.findByLabelText("Version")) as HTMLSelectElement;
    // The newest is a name; the assistant's is the oldest, which made the deck: two slides, both new.
    await waitFor(() => expect(select.options[1]?.textContent).toContain("Added 1 slide"));
    expect(select.options[0]?.textContent).toContain("Named “Before the committee”");
    expect(select.options[2]?.textContent).toContain("Assistant (chat)");
    await waitFor(() => expect(select.options[2]?.textContent).toContain("Added 2 slides"));
  });

  it("names the deck as it is now: the unsaved edit is saved first, the name is sent, and the list is read again", async () => {
    const sent: string[] = [];
    const { session } = await open({ name: async (label) => void sent.push(label) });
    const saved = vi.spyOn(session, "flush");
    const field = (await screen.findByLabelText("Name the deck as it is now")) as HTMLInputElement;
    const button = screen.getByRole("button", { name: "Name it" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "  Sent to Anna " } });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(sent).toEqual(["Sent to Anna"]);
    expect(saved).toHaveBeenCalled();
    expect(field.value).toBe("");
    await waitFor(() => expect(((screen.getByLabelText("Version") as HTMLSelectElement).options[0]?.textContent ?? "")).toContain("Named “Sent to Anna”"));
  });

  it("reads and parses no version again when a version is named", async () => {
    const { host } = await open({ name: async () => undefined });
    const reads: string[] = [];
    const read = host.history!.read;
    host.history!.read = async (id) => {
      reads.push(id);
      return read(id);
    };
    const select = (await screen.findByLabelText("Version")) as HTMLSelectElement;
    await waitFor(() => expect(select.options[1]?.textContent).toContain("Added 2 slides"));
    await screen.findByText("1 of 4 slides differ.");
    const before = reads.length;
    expect(before).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Name the deck as it is now"), { target: { value: "Sent" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Name it" }));
    });
    await waitFor(() => expect(((screen.getByLabelText("Version") as HTMLSelectElement).options[0]?.textContent ?? "")).toContain("Named “Sent”"));
    await screen.findByText("1 of 4 slides differ.");
    expect(reads).toHaveLength(before);
  });

  it("says the version is brought back only once the deck is saved, and says so when it could not be saved", async () => {
    const { session, host, closed } = await open();
    const notices: string[] = [];
    host.notify = (message) => void notices.push(message);
    let finish: () => void = () => {};
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const save = host.save.bind(host);
    host.save = async (text, options) => {
      await gate;
      return save(text, options);
    };
    await screen.findByText("1 of 4 slides differ.");
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "v1" } });
    await screen.findByText("2 of 4 slides differ.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore as new version" }));
    });
    // The deck is changed on screen, but nothing is said or closed while it is still being written.
    expect(slideTitles(session.deck)).toEqual(["A"]);
    expect(notices).toEqual([]);
    expect(closed()).toBe(0);
    await act(async () => finish());
    await waitFor(() => expect(closed()).toBe(1));
    expect(notices.join(" ")).toContain("Brought back");

    cleanup();
    const refused = await open();
    refused.host.notify = (message) => void notices.push(message);
    refused.host.answer = { status: "conflict", theirs: "{}" };
    notices.length = 0;
    await screen.findByText("1 of 4 slides differ.");
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "v1" } });
    await screen.findByText("2 of 4 slides differ.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restore as new version" }));
    });
    expect((await screen.findByRole("alert")).textContent).toContain("could not be saved");
    expect(notices).toEqual([]);
    expect(refused.closed()).toBe(0);
  });

  it("offers no name box when the host cannot name a version, and says so when naming fails", async () => {
    await open();
    await screen.findByLabelText("Version");
    expect(screen.queryByLabelText("Name the deck as it is now")).toBeNull();
    cleanup();
    await open({
      name: async () => {
        throw new Error("The vault is busy");
      },
    });
    fireEvent.change(await screen.findByLabelText("Name the deck as it is now"), { target: { value: "x" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Name it" }));
    });
    expect((await screen.findByText("The vault is busy")).getAttribute("role")).toBe("alert");
  });

  it("brings back one slide from a version as one step that can be undone, saved as a new version", async () => {
    // The slide B was changed since version v2 (which had A and B).
    const { session, host } = await open({ edit: (engine) => engine.apply("set_notes", { slide: engine.deck.slides[2]!.id, notes: "changed since" }) });
    await screen.findByText(/slides? differ/);
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "v2" } });
    await screen.findByText("2 of 4 slides differ.");
    const rows = document.querySelectorAll(".ks-hs-row.is-changed");
    expect(rows).toHaveLength(1);
    await act(async () => {
      fireEvent.click(within(rows[0] as HTMLElement).getByRole("button", { name: "Restore this slide" }));
    });
    expect(session.deck.slides[2]?.notes ?? "").toBe("");
    expect(session.deck.slides).toHaveLength(4);
    expect(session.state.undoLabel).toBeTruthy();
    await waitFor(() => expect(host.saves.length).toBeGreaterThan(0));
    act(() => session.undo());
    expect(session.deck.slides[2]?.notes).toBe("changed since");
  });

  it("says so when there is no version, and when the versions cannot be read", async () => {
    await open({ versions: [] });
    expect(await screen.findByText(/no saved versions yet/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Restore as new version" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    await open({ fail: true });
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
