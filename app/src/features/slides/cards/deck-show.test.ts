import { beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { leftAt, resetDeckUi } from "../deck-ui";
import { presentDeckAt, rehearseDeck, useShowsOver } from "./deck-show";

const slides = vi.hoisted(() => {
  interface Host {
    willPresent?(deck: unknown): Promise<(() => void) | undefined>;
    save(): Promise<unknown>;
  }
  const sessions: Session[] = [];
  class Session {
    deck = { slides: [{ id: "a" }, { id: "b" }] };
    state = { slideId: "a" };
    disposed = false;
    constructor(
      _engine: unknown,
      readonly host: Host,
    ) {
      sessions.push(this);
    }
    goTo(id: string) {
      this.state.slideId = id;
    }
    async dispose() {
      this.disposed = true;
    }
  }
  return { sessions, EditorSession: Session, presentDeck: vi.fn(), presenting: vi.fn(() => false), nothingToShow: vi.fn((): string | null => null) };
});
vi.mock("@kasten-slides/react", () => slides);
vi.mock("@kasten-slides/wasm", () => ({ loadSlides: async () => {}, DeckEngine: { open: () => ({}) } }));
const save = vi.hoisted(() => vi.fn());
vi.mock("../kasten-host", () => ({ kastenHost: () => ({ save, willPresent: async () => undefined }) }));

const PATH = "library/lamps.deck";
const toast = vi.fn();

beforeEach(() => {
  slides.sessions.length = 0;
  slides.presentDeck.mockReset();
  toast.mockReset();
  resetDeckUi();
  useWorkspace.setState({ client: { deck: async () => ({ text: "{}", hash: "h" }) } as unknown as VaultClient, toast });
});

/** The show runs, stops at the second slide and is over. */
async function runToTheSecond() {
  const [session] = slides.sessions;
  const over = await session!.host.willPresent!(session!.deck);
  session!.goTo("b");
  over!();
  await vi.waitFor(() => expect(session!.disposed).toBe(true));
}

describe("a deck shown from its card", () => {
  it("begins at the slide asked for, writes nothing, and goes on where the talk stopped", async () => {
    await presentDeckAt(PATH, { slide: "a", at: 0 });
    expect(slides.presentDeck.mock.calls[0]!.slice(2)).toEqual(["current", {}]);
    await slides.sessions[0]!.host.save();
    expect(save).not.toHaveBeenCalled();
    await runToTheSecond();
    expect(leftAt(PATH)).toEqual({ slide: "b", at: 1 });
  });

  it("is rehearsed from the start with the presenter's window, and leaves the deck where it was", async () => {
    const before = useShowsOver.getState().count;
    await rehearseDeck(PATH);
    expect(slides.presentDeck.mock.calls[0]!.slice(2)).toEqual(["start", { presenter: true, rehearse: true }]);
    await runToTheSecond();
    expect(leftAt(PATH)).toBeUndefined();
    expect(useShowsOver.getState().count).toBe(before + 1);
  });

  it("says why it did not start, and can be started again", async () => {
    slides.presentDeck.mockRejectedValueOnce(new Error("no window"));
    await presentDeckAt(PATH);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Presenting failed: no window", "failed");
    expect(slides.sessions[0]!.disposed).toBe(true);
    await presentDeckAt(PATH);
    expect(slides.presentDeck).toHaveBeenCalledTimes(2);
  });
});
