// A text far too long for a slide is not taken, on the slide or in the box being written, and it says so.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";

import { textBox } from "../factory.ts";
import { openDeck } from "../filmstrip/test-support.ts";
import { Workspace } from "../SlidesEditor.tsx";
import { forget } from "./store.ts";
import { MOST_TEXT } from "./too-long.ts";

afterEach(cleanup);
beforeEach(forget);
beforeAll(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
});

const carrying = (text: string) => ({ clipboardData: { getData: (type: string) => (type === "text/plain" ? text : ""), files: [] } });
const long = "Words of a whole book. ".repeat(MOST_TEXT / 20);

it("does not take a text that is too long for a slide, and says where it can go", async () => {
  const { session, ui, host } = await openDeck({ slides: 1 });
  session.slides.add({ layout: "blank" });
  const [id] = session.elements.insert([textBox({ x: 100, y: 100, w: 300, h: 60 }, "Some words")]) as [string];
  session.select([]);
  const { container } = render(<Workspace session={session} ui={ui} />);
  const { deck } = session.state;

  fireEvent.paste(container.querySelector(".ks-stage")!, carrying(long));
  expect(session.state.deck).toBe(deck);
  expect(host.notices).toEqual([expect.stringMatching(/too long for a slide, which takes up to 50,000 characters\. Paste it in a page, or in the speaker notes\./)]);

  act(() => session.startEditing(id));
  const box = container.querySelector(".ks-text-layer .ProseMirror")!;
  fireEvent.paste(box, carrying(long));
  expect(box.textContent).toBe("Some words");
  expect(host.notices).toHaveLength(2);
  fireEvent.paste(box, carrying(" and more"));
  expect(box.textContent).toBe("Some words and more");
});
