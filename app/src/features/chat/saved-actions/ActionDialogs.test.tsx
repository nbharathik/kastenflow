// Keeping a question as an AI action, with a field for what changes, and
// running it: the field is asked for first.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { previewCatalog } from "../preview/actions";
import ActionDialogs from "./ActionDialogs";
import { askToSaveAction, fieldsFor, useActionDialogs } from "./dialogs";

let vault: MemoryVault;
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({ "library/a.md": "---\ntitle: A\n---\n" });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

it("keeps a question with a field, and asks for the field before it runs", async () => {
  render(<ActionDialogs />);
  act(() => askToSaveAction("Quiz me on cells. Five questions."));
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Name" }).value).toBe("Quiz me on cells");
  fireEvent.click(button("Make a field"));
  expect(screen.getByRole("alert").textContent).toBe("Select the words in the text first");
  const words = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "What it asks" });
  words.setSelectionRange(11, 16);
  fireEvent.click(button("Make a field"));
  const field = screen.getByRole("textbox", { name: "Field name" });
  fireEvent.change(field, { target: { value: "" } });
  expect(button("Save action").disabled).toBe(true);
  fireEvent.change(field, { target: { value: "Topic" } });
  expect(words.value).toBe("Quiz me on {{Topic}}. Five questions.");
  await act(async () => fireEvent.click(button("Save action")));
  expect(screen.queryByRole("dialog")).toBeNull();

  const mine = (await previewCatalog(vault)).actions.find((a) => a.slug === "quiz-me-on-cells")!;
  expect(mine).toMatchObject({ title: "Quiz me on cells", fields: ["Topic"], instruction: "Quiz me on {{Topic}}. Five questions." });

  let asked: Promise<string | null>;
  act(() => void (asked = fieldsFor(mine)));
  fireEvent.change(screen.getByRole("textbox", { name: "Topic" }), { target: { value: "rivers" } });
  act(() => fireEvent.click(button("Continue")));
  expect(await asked!).toBe("Quiz me on rivers. Five questions.");
  act(() => void (asked = fieldsFor(mine)));
  act(() => fireEvent.click(button("Cancel")));
  expect(await asked!).toBeNull();
  expect(useActionDialogs.getState()).toEqual({ saving: null, asking: null });
});
