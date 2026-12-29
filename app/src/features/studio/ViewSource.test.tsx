// The code under "Allow to run" is the code the allow is for: when an agent changes it while a person reads, the
// person sees the change.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("./studio-backend", () => ({ studioReadFile: vi.fn() }));

import { studioReadFile } from "./studio-backend";
import { ViewSource } from "./ViewSource";

afterEach(cleanup);

it("reads the file again when the code is another", async () => {
  vi.mocked(studioReadFile).mockResolvedValueOnce("old code").mockResolvedValueOnce("new code");
  const files = [{ path: "app/index.html", size: 8 }];
  const view = render(<ViewSource project="projects/lens/_project.md" files={files} version="a" />);
  await screen.findByText("old code");
  view.rerender(<ViewSource project="projects/lens/_project.md" files={files} version="b" />);
  await screen.findByText("new code");
  expect(screen.queryByText("old code")).toBeNull();
});
