// Blocks of a page as they come to the slide: on a drag of words out of the page, on a copy, or from the host while a block is dragged by
// its handle (`host.takeBlocks`).

import type { PageBlocks } from "../host.ts";

/** The type a page editor of the host puts its blocks under, beside the HTML and the text that every program gets. */
export const PAGE_BLOCKS_TYPE = "application/x-kasten-blocks";

interface Carrier {
  readonly types?: Iterable<string>;
  getData(type: string): string;
}

/** Whether blocks of a page are being dragged: known while they are over the slide, before they can be read. */
export const hasBlocks = (data: Carrier | null | undefined): boolean => [...(data?.types ?? [])].includes(PAGE_BLOCKS_TYPE);

/** The blocks on a drop or a paste; null for anything else. */
export function readBlocks(data: Pick<Carrier, "getData"> | null | undefined): PageBlocks | null {
  const text = data?.getData(PAGE_BLOCKS_TYPE);
  if (!text) return null;
  try {
    const found = JSON.parse(text) as Partial<PageBlocks> | null;
    return typeof found?.page === "string" && found.page !== "" && typeof found.markdown === "string" && found.markdown.trim() !== "" ? { page: found.page, markdown: found.markdown } : null;
  } catch {
    return null;
  }
}
