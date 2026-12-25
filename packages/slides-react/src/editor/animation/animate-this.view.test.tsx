import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { REPLACES_KEY } from "../../animation/undecided.ts";
import { animateThisCommands } from "../commands/animation-this.ts";
import { type Kit, mountDialogs } from "../dialogs/test-kit.tsx";
import { AnimateThisDialog } from "./AnimateThisDialog.tsx";
import { ReplaceBars } from "./replace/ReplaceBars.tsx";

let kit: Kit | null = null;
afterEach(() => {
  cleanup();
  void kit?.session.dispose();
  kit = null;
});

const list = { type: "text", id: "l", x: 100, y: 120, w: 400, h: 200, text: { paragraphs: [{ runs: [{ t: "One" }] }, { runs: [{ t: "Two" }] }] } } as Element;
const moving = { type: "image", id: "m", x: 100, y: 120, w: 400, h: 200, src: "assets/m.animation.svg", [REPLACES_KEY]: ["l"] } as unknown as Element;

it("asks the assistant with the line the person wrote or picked, and changes nothing itself", async () => {
  kit = await mountDialogs({ elements: [list] });
  const { session, ui, host } = kit;
  const command = animateThisCommands[0]!;
  expect(command.enabled?.(session.state, ui.state, host)).toBe(false);
  const ask = vi.fn();
  Object.assign(host, { animations: { ask } });
  expect(command.enabled?.(session.state, ui.state, host)).toBe(true);
  const { revision } = session.state;
  const onClose = vi.fn();
  render(<AnimateThisDialog session={session} ui={ui} onClose={onClose} />);
  fireEvent.click(screen.getByRole("button", { name: "Bring out each point in turn" }));
  expect(screen.getByLabelText<HTMLInputElement>("How should it move?").value).toBe("Bring out each point in turn");
  fireEvent.click(screen.getByRole("button", { name: "Animate" }));
  expect(onClose).toHaveBeenCalled();
  expect(ask.mock.calls[0]?.[0].prompt).toContain("How it should move: Bring out each point in turn");
  expect(session.state.revision).toBe(revision);
});

it("lets the person look at either and keep one", async () => {
  kit = await mountDialogs({ elements: [list, moving] });
  const { session } = kit;
  render(<ReplaceBars session={session} zoom={1} />);
  // The original is not shown, so it is not picked either.
  expect(session.state.selection).toEqual(["m"]);
  fireEvent.click(screen.getByRole("button", { name: "Original" }));
  expect(screen.getByRole("button", { name: "Original" }).getAttribute("aria-pressed")).toBe("true");
  expect(session.scope.map((e) => e.id)).toEqual(["l"]);
  fireEvent.click(screen.getByRole("button", { name: "Keep the animation" }));
  expect(session.slide.elements.map((e) => e.id)).toEqual(["m"]);
  expect(screen.queryByRole("toolbar")).toBeNull();
  act(() => session.undo());
  fireEvent.click(screen.getByRole("button", { name: "Keep the original" }));
  expect(session.slide.elements.map((e) => e.id)).toEqual(["l"]);
});
