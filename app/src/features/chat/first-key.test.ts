// The chat's key as the very first key: the commands and the chat's code are not loaded yet.
import { fireEvent, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useShell } from "../../lib/store";
import { runFor, useGlobalShortcuts } from "../workspace/shortcuts";
import { useWorkspace } from "../workspace/store";
import { boxIsWanted, takeWantedBox } from "./focus";

it("takes the cursor out of the page in the same moment, and hands the words typed meanwhile to the box", () => {
  useWorkspace.setState({ ready: true });
  useShell.setState({ chatOpen: false });
  const page = document.body.appendChild(document.createElement("textarea"));
  page.focus();
  renderHook(() => useGlobalShortcuts());
  runFor("chat-dock")!();
  expect(boxIsWanted()).toBe(true);
  expect(document.activeElement).not.toBe(page);
  fireEvent.change(document.activeElement!, { target: { value: "hello" } });

  const box = document.body.appendChild(document.createElement("textarea"));
  let given = "";
  takeWantedBox(box, (words) => (given = words));
  expect(given).toBe("hello");
  expect(page.value).toBe("");
  expect(boxIsWanted()).toBe(false);
});

it("keeps the words when the key is pressed again before the box is there", () => {
  useShell.setState({ chatOpen: false });
  runFor("chat-dock")!();
  fireEvent.change(document.activeElement!, { target: { value: "first" } });
  runFor("chat-dock")!();
  expect(useShell.getState().chatOpen).toBe(false);
  // The next opening goes on from them.
  runFor("chat-dock")!();
  expect((document.activeElement as HTMLTextAreaElement).value).toBe("first");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });

  // A box that comes while nobody waits has them too, and leaves the cursor where it is.
  const box = document.body.appendChild(document.createElement("textarea"));
  const given: string[] = [];
  takeWantedBox(box, (words) => given.push(words));
  takeWantedBox(box, (words) => given.push(words));
  expect(given).toEqual(["first"]);
  expect(document.activeElement).not.toBe(box);
});
