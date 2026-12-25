// The pages that carry a tag, as a table a chart of a deck can take its numbers from: a row for each page, its title first and then its
// properties. It is only read when a person asks for it.

import type { SlidesHost } from "@kasten-slides/react";

import { dayFrom } from "../../lib/dates";
import type { VaultClient } from "../../lib/vault/types";
import { applyView, notesWith, valueOf, vaultTags } from "../tags/model";
import { numbersOf } from "../tags/views/chart/data";
import { savedChart } from "../tags/views/chart/saved";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { tagCounts } from "../workspace/tree";

/** A property's value as the words of a cell; nothing for an empty one. */
function wordsOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(wordsOf).filter(Boolean).join(", ");
  return typeof value === "object" ? "" : String(value);
}

/** The host member for the numbers of a chart, on the vault's tags. */
export function chartSource(client: VaultClient): Required<Pick<SlidesHost, "chartTags">> {
  return {
    chartTags: {
      async list() {
        return vaultTags(tagCounts(useWorkspace.getState().notes), []).map(({ tag, count }) => ({ tag, count }));
      },
      async read(tag) {
        const notes = notesWith(useWorkspace.getState().notes, tag);
        if (notes.length === 0) return null;
        const schema = (await client.tagSchemas()).find((s) => s.name.toLowerCase() === tag.toLowerCase()) ?? null;
        const described = schema?.properties ?? [];
        const calculated = described.some((p) => p.type === "formula") ? await client.tagFormulas(schema?.name ?? tag, dayFrom(0)) : null;
        // The properties the tag describes, in its order, then any other its pages have.
        const keys = [...new Set([...described.map((p) => p.key), ...notes.flatMap((note) => Object.keys(note.props))])];
        const formulas = new Set(described.filter((p) => p.type === "formula").map((p) => p.key));
        return {
          columns: ["Title", ...keys],
          rows: applyView(notes, { name: "", type: "table" }, schema).map((note) => [titleOf(note), ...keys.map((key) => wordsOf(formulas.has(key) ? calculated?.values[note.path]?.[key] : valueOf(note, key)))]),
        };
      },
      async readView(tag, view) {
        const chart = await savedChart(client, tag, view);
        return chart && numbersOf(chart.data);
      },
    },
  };
}
