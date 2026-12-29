// What the menu of a chart does: a slide, a picture, its numbers. Loaded when
// one of them is chosen.

import type { VaultClient } from "../../../../lib/vault/types";
import { pngOfSvg } from "../../../diagrams/picture";
import { copyText } from "../../../references/copy";
import { useDecks } from "../../../slides/store";
import { useWorkspace } from "../../../workspace/store";
import { numbersOf, type ChartData } from "./data";
import { chartPicture } from "./picture";
import { savedChart } from "./saved";
import { putOnSlide } from "./to-slide";

function vault(): VaultClient {
  const { client } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  return client;
}

/** On a slide of its own at the end of the deck, or in a new one. A saved chart goes there as it is saved, whatever Search holds now, so that the slide finds the same numbers again. */
export async function toSlide(path: string | null, shown: ChartData, title: string, from: { tag: string; view: string } | null): Promise<void> {
  const client = vault();
  const data = (from && (await savedChart(client, from.tag, from.view))?.data) ?? shown;
  const to = await putOnSlide(client, path, { data, title: from?.view ?? title, from });
  await useDecks.getState().load();
  const { toast, openPath } = useWorkspace.getState();
  toast("The chart is on a new slide", { label: "Open", run: () => (openPath(to), true) });
}

/** The numbers with tabs between, as a spreadsheet takes them. */
export async function copyNumbers(data: ChartData): Promise<void> {
  const { columns, rows } = numbersOf(data);
  const plain = (cell: string) => cell.replace(/[\t\n]+/g, " ");
  await copyText([columns, ...rows].map((row) => row.map(plain).join("\t")).join("\n"), "Copied the numbers");
}

export async function savePicture(data: ChartData, title: string, as: "png" | "svg"): Promise<void> {
  const svg = chartPicture(data, title);
  if (!svg) return;
  const bytes = as === "svg" ? new TextEncoder().encode(svg) : await pngOfSvg(svg, 2);
  const where = await vault().saveDownload(`${title.replace(/[\\/:*?"<>|#]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Chart"}.${as}`, bytes, as === "svg" ? "image/svg+xml" : "image/png");
  useWorkspace.getState().toast(`Saved ${where}`);
}
