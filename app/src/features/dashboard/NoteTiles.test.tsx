import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { metaFor } from "../workspace/preview/note-meta";
import { useWorkspace } from "../workspace/store";
import { NoteTile } from "./NoteTiles";

afterEach(cleanup);

it("has the page's own picture on top, a colour of the page's, or one made from its title", async () => {
  const assetThumb = vi.fn(async () => new Uint8Array([1]));
  URL.createObjectURL = () => "blob:sea";
  useWorkspace.setState({ client: { assetThumb } as never });
  const top = (cover: string | null) => {
    const { container } = render(<NoteTile note={{ ...metaFor("library/trip.md", "# Trip\n", 0), cover }} />);
    return container.querySelector<HTMLElement>(".kasten-tile-cover")!.style;
  };
  const picture = top("../assets/sea.jpg");
  await waitFor(() => expect(picture.background).toContain("blob:sea"));
  expect(assetThumb).toHaveBeenCalledWith("assets/sea.jpg", expect.any(Number));
  expect(top("solid-red").background).toBe("rgb(224, 62, 62)");
  expect(top(null).background).toContain("color-mix");
});
