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
