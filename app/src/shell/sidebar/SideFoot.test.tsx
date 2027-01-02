// The foot of the sidebar names the vault by its folder, whichever system the path is from.

import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { useWorkspace } from "../../features/workspace/store";
import type { VaultClient } from "../../lib/vault/types";
import { SideFoot } from "./SideFoot";

const named = (label: string): string | null | undefined => {
  useWorkspace.setState({ client: { kind: "vault", label } as VaultClient });
  const { container, unmount } = render(<SideFoot />);
  const name = container.querySelector(".side-vault-title")?.textContent;
  unmount();
  return name;
};

afterEach(() => {
  cleanup();
  useWorkspace.setState({ client: null });
});

it("says the folder's name, not where it lies", () => {
  expect(named("C:\\Users\\me\\Documents\\My Notes")).toBe("My Notes");
  expect(named("/home/me/Notes")).toBe("Notes");
  expect(named("D:\\")).toBe("D:");
});
