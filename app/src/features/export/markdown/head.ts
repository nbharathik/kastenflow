// What stands in front of a page's Markdown: its title, language, tags and properties as YAML.

import type { ExportDoc } from "../types";

/** A YAML value: bare when nothing in it means something, else in quotes. */
export function yamlText(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  const plain = /^[\p{L}\p{N}](?:[\p{L}\p{N} _/.,()+-]*[\p{L}\p{N}).])?$/u.test(one);
  // Words and numbers YAML would read as something else than text.
  return plain && !/^(?:true|false|yes|no|on|off|null|y|n|[\d.,_:+-]+(?:e\d+)?|0[xo][\da-f]+)$/i.test(one) ? one : JSON.stringify(one);
}

const keyOf = (name: string): string => {
  const key = name.trim().toLowerCase().replace(/\s+/g, "_");
  return /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(key) ? key : JSON.stringify(key);
};

/** The frontmatter with its fences and an empty line after it; "" when there is nothing to say. */
export function headText(doc: Pick<ExportDoc, "title" | "lang" | "facts">, facts: boolean): string {
  const lines = new Map<string, string>();
  if (facts) lines.set("title", yamlText(doc.title));
  if (doc.lang) lines.set("language", doc.lang);
  for (const { name, text } of facts ? doc.facts : []) {
    const key = keyOf(name);
    if (lines.has(key)) continue;
    const tags = key === "tags" ? text.split(/,\s*/).map((tag) => tag.replace(/^#/, "")).filter(Boolean) : null;
    lines.set(key, tags ? `[${tags.map((tag) => (/,/.test(tag) ? JSON.stringify(tag) : yamlText(tag))).join(", ")}]` : /^\d+(?:\.\d+)?$/.test(text) ? text : yamlText(text));
  }
  return lines.size > 0 ? `---\n${[...lines].map(([key, value]) => `${key}: ${value}`).join("\n")}\n---\n\n` : "";
}
