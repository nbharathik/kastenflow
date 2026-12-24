import { beforeEach, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import { activityOf } from "../health/activity";
import { showDeckSaving } from "./deck-saving";
import { useDecks } from "./store";

beforeEach(() => useShell.setState({ saveStates: {} }));

const foot = () => activityOf({ saves: useShell.getState().saveStates, commitError: null, health: null }).label;

it("says in the foot of the window what the deck's own bar says", () => {
  let say = () => {};
  const session = { state: { saving: { status: "saved" }, deck: { title: "Talk" } } as never, subscribe: (listener: () => void) => ((say = listener), () => {}) };
  const now = (status: string, title = "Talk") => {
    session.state = { saving: { status, message: "", theirs: "" }, deck: { title } } as never;
    say();
  };
  const stop = showDeckSaving("decks/talk.deck", session);
  expect(foot()).toBe("Saved");
  now("unsaved");
  expect(foot()).toBe("Saving…");
  now("saving");
  expect(foot()).toBe("Saving…");
  now("error");
  expect(foot()).toBe("Failed");
  now("saved");
  expect(foot()).toBe("Saved");
  now("unsaved");
  stop();
  expect(foot()).toBe("Saved");
});

it("reads the names of the decks again when this one is saved under another", () => {
  const load = vi.fn(async () => {});
  useDecks.setState({ load });
  let say = () => {};
  const at = (status: string, title: string) => ({ saving: { status }, deck: { title } }) as never;
  const session = { state: at("saved", "Untitled presentation"), subscribe: (listener: () => void) => ((say = listener), () => {}) };
  showDeckSaving("decks/talk.deck", session);
  session.state = at("unsaved", "Why search fails");
  say();
  expect(load).not.toHaveBeenCalled();
  session.state = at("saved", "Why search fails");
  say();
  say();
  expect(load).toHaveBeenCalledTimes(1);
});
