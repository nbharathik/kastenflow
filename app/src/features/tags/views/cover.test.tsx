import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { metaFor } from "../../workspace/preview/note-meta";
import { useWorkspace } from "../../workspace/store";
import { useCover } from "./cover";

const note = (cover: string | null): NoteMeta => ({ ...metaFor("library/a.md", "", 0), cover });
const assetThumb = vi.fn(async (path: string): Promise<Uint8Array | undefined> => (path.endsWith(".svg") ? undefined : new Uint8Array([1])));

beforeEach(() => {
  assetThumb.mockClear();
  let n = 0;
  URL.createObjectURL = () => `blob:${n++}`;
  useWorkspace.setState({ client: { assetThumb } as unknown as VaultClient });
});
afterEach(cleanup);

it("shows a small copy of a picture, asked for once however many cards show it", async () => {
  const cards = [1, 2, 3].map(() => renderHook(() => useCover(note("../assets/photo.jpg"), true)));
  expect(cards[0]!.result.current).toBe("var(--color-soft)");
  await waitFor(() => expect(cards.map((c) => c.result.current)).toEqual(Array(3).fill('center / cover no-repeat url("blob:0")')));
  // Scrolled away and back: it is there in the first drawing.
  cards[0]!.unmount();
  expect(renderHook(() => useCover(note("../assets/photo.jpg"), true)).result.current).toContain("blob:0");
  expect(assetThumb.mock.calls).toEqual([["assets/photo.jpg", 1024]]);
});

it("shows a copy that comes just as the card has been drawn", async () => {
  let give = () => {};
  const copy = {
    then(ready: (bytes: Uint8Array) => void) {
      return new Promise<void>((done) => {
        give = () => {
          ready(new Uint8Array([1]));
          done();
        };
      });
    },
  };
  assetThumb.mockReturnValueOnce(copy as unknown as Promise<Uint8Array>);
  const drawn = renderHook(() => {
    const cover = useCover(note("../assets/photo.jpg"), true);
    // Between the drawing and what follows it.
    useLayoutEffect(() => give(), []);
    return cover;
  });
  await waitFor(() => expect(drawn.result.current).toContain("blob:0"));
});

it("shows a picture that has no small copy as itself, and asks for nothing it does not show", async () => {
  const drawn = renderHook(() => useCover(note("../assets/plan.svg"), true));
  await waitFor(() => expect(drawn.result.current).toContain("plan.svg"));
  assetThumb.mockClear();
  expect(renderHook(() => useCover(note("solid-red"), true)).result.current).toBe("rgb(224 62 62)");
  expect(renderHook(() => useCover(note(null), true)).result.current).toBeNull();
  expect(renderHook(() => useCover(note("../assets/other.jpg"), false)).result.current).toBeNull();
  expect(assetThumb).not.toHaveBeenCalled();
});
