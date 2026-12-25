import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { useSelectedWords, type SelectionEditor } from "./use-selected-words";

it("gives the words selected last, also when the editor hears of the selection after it", async () => {
  let quote = "few ter";
  const editor = { current: { selectedWords: () => ({ words: { quote, from: 1 } }) } as unknown as SelectionEditor };
  const { result } = renderHook(() => useSelectedWords(editor, 0, 100));
  // ProseMirror puts its listener on again with every change, and so after this one.
  const late = () => void (quote = "few terms");
  document.addEventListener("selectionchange", late);
  act(() => void document.dispatchEvent(new Event("selectionchange")));
  await waitFor(() => expect(result.current?.quote).toBe("few terms"));
  document.removeEventListener("selectionchange", late);
});
