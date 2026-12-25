import { act, render, screen } from "@testing-library/react";

import { useShell } from "../../../../lib/store";
import type { MeaningApi } from "../../../meaning/client";
import { loadPalette, PaletteHost } from "./PaletteHost";

/** Opens the box as Ctrl+K does, with all of it loaded. */
export async function openPalette(meaning?: MeaningApi): Promise<void> {
  await loadPalette();
  useShell.setState({ paletteOpen: true, paletteQuery: "" });
  await act(async () => void render(<PaletteHost meaning={meaning} />));
}

export const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Search" });
