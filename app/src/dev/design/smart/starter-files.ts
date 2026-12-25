// The starters as they lie in the repository, each put together into one page
// that needs nothing else: the design page has no app that could serve files.

import type { PageSetting, SettingType, SettingValue } from "../../../lib/vault/smart-types";

const raw = import.meta.glob(["../../../smart-kit/*.{js,css}", "../../../smart-kit/{lib,components,data}/*.js", "../../../smart-kit/starters/*/*.{html,js,css,yaml}"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const files = new Map(Object.entries(raw).map(([path, text]) => [path.replace(/^.*\/smart-kit\//, ""), text]));

export const STARTERS: string[] = [...files.keys()].flatMap((path) => /^starters\/([^/]+)\/index\.html$/.exec(path)?.[1] ?? []).sort();

/** Text inside an element of its own kind: it cannot end it. */
const inside = (text: string) => text.replace(/<\/(script|style)/gi, "<\\/$1");

/** The page of a starter, with the kit and its own files written into it. */
export function pageOf(starter: string): string {
  const find = (address: string) => files.get(address.replace(/^smart:\/\/kit\/\d+\//, "")) ?? files.get(`starters/${starter}/${address}`) ?? "";
  return (files.get(`starters/${starter}/index.html`) ?? "")
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, address: string) => `<style>${inside(find(address))}</style>`)
    .replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, address: string) => `<script>${inside(find(address))}</script>`);
}

export function heightOfStarter(starter: string): number | null {
  const height = /^size:\s*\n(?:\s+.*\n)*?\s+height:\s*(\d+)/m.exec(files.get(`starters/${starter}/smart.yaml`) ?? "")?.[1];
  return height ? Number(height) : null;
}

const EMPTY: Record<SettingType, SettingValue> = { text: "", number: 0, color: "accent", tag: "", choice: "", toggle: false, date: "" };

/** One value of the starters' own YAML: a quoted or bare word, a number, true or false, or a short list. */
function scalar(text: string): SettingValue {
  const plain = text.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (plain !== text.trim()) return plain;
  if (plain === "true" || plain === "false") return plain === "true";
  return plain !== "" && Number.isFinite(Number(plain)) ? Number(plain) : plain;
}

/** The settings a starter declares, one `- { … }` a line, as every starter writes them. */
export function settingsOf(starter: string): PageSetting[] {
  const yaml = files.get(`starters/${starter}/smart.yaml`) ?? "";
  return [...yaml.matchAll(/^\s*- \{(.*)\}\s*$/gm)].flatMap(([, body]) => {
    const fields = new Map([...body!.matchAll(/(\w+):\s*("[^"]*"|\[[^\]]*\]|[^,]+)/g)].map(([, key, value]) => [key!, value!.trim()]));
    const type = fields.get("type") as SettingType | undefined;
    const key = fields.get("key");
    if (!type || !key || !(type in EMPTY)) return [];
    const options = (fields.get("options") ?? "[]").slice(1, -1).split(",").map((one) => String(scalar(one))).filter(Boolean);
    const number = (name: string) => (fields.has(name) ? Number(fields.get(name)) : null);
    const usual = fields.has("default") ? scalar(fields.get("default")!) : (options[0] ?? EMPTY[type]);
    return [{ key, label: String(scalar(fields.get("label") ?? key)), type, options, min: number("min"), max: number("max"), default: usual, value: usual }];
  });
}
