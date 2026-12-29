// What a chat has used, in words.

import type { Used } from "./types";

const count = (n: number) => n.toLocaleString("en");

/** "This chat used 12,400 tokens in and 1,200 out, 8,000 of those in from the cache." */
export function usedLine({ input, output, cached }: Used): string {
  return `This chat used ${count(input)} tokens in and ${count(output)} out${cached > 0 ? `, ${count(cached)} of those in from the cache` : ""}.`;
}
