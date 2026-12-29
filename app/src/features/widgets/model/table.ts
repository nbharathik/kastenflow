// The one table of parts, `parts.json`, which the core reads too, and the
// settings of a part read by its types and defaults.

import parts from "../../../../../crates/kasten-core/src/widget/parts.json";

import type { Part } from "./types";
import { amountOf, numberOf } from "./values";

export { daysLine, daysOf, numberOf, secondsOf } from "./values";

export interface SettingInfo {
  type: "zone" | "choice" | "yesno" | "moment" | "duration" | "text" | "number" | "name" | "where" | "days" | "cells" | "calc" | "option" | "numbers" | "formula";
  about: string;
  repeat?: boolean;
  options?: readonly string[];
  default?: string;
  min?: number;
  max?: number;
}

export interface PartInfo {
  /** `widget`: stands alone or in a box. `box`: holds parts. `part`: belongs in a box. */
  level: "widget" | "box" | "part";
  about: string;
  title: string;
  children?: readonly string[];
  settings: Readonly<Record<string, SettingInfo>>;
  example?: string;
}

const TABLE = new Map(Object.entries(parts.parts as unknown as Record<string, PartInfo>));

export const LIMITS: { bytes: number; parts: number; depth: number; rows: number } = parts.limits;
export const VERSION: number = parts.version;
export const KINDS: readonly string[] = [...TABLE.keys()];

export function infoOf(kind: string): PartInfo | undefined {
  return TABLE.get(kind);
}

export function isKnown(kind: string): boolean {
  return TABLE.has(kind);
}

/** What the table says of one setting of a kind. */
export function settingOf(kind: string, key: string): SettingInfo | undefined {
  const settings = TABLE.get(kind)?.settings;
  return settings && Object.hasOwn(settings, key) ? settings[key] : undefined;
}

export function isBox(kind: string): boolean {
  return TABLE.get(kind)?.level === "box";
}

/** The value as it is written; the first line counts when there are two. No default. */
export function one(part: Part, key: string): string | undefined {
  return part.settings.find((setting) => setting.key === key)?.value;
}

/** Every line of a setting that may stand more than once, without the empty ones. */
export function all(part: Part, key: string): string[] {
  return part.settings.filter((setting) => setting.key === key && setting.value !== "").map((setting) => setting.value);
}

/** A setting's number, held to what the table allows, or its default. */
export function num(part: Part, key: string): number | undefined {
  const info = settingOf(part.kind, key);
  const value = amountOf(one(part, key) ?? "")?.value ?? (info?.default === undefined ? undefined : numberOf(info.default));
  if (value === undefined) return undefined;
  return Math.min(info?.max ?? Infinity, Math.max(info?.min ?? -Infinity, value));
}

/** Yes or no as written, or undefined when it is neither. */
export function yesNo(text: string): boolean | undefined {
  const word = text.trim().toLowerCase();
  if (["yes", "true", "on", "1"].includes(word)) return true;
  if (["no", "false", "off", "0"].includes(word)) return false;
  return undefined;
}

export function yes(part: Part, key: string): boolean {
  return yesNo(one(part, key) ?? "") ?? settingOf(part.kind, key)?.default === "yes";
}

/** A choice's value, or its default when it is none of the options. A setting without options comes back as it stands. */
export function pick(part: Part, key: string): string | undefined {
  const info = settingOf(part.kind, key);
  const value = one(part, key);
  if (!info?.options) return value || info?.default;
  const word = value?.trim().toLowerCase();
  return info.options.find((option) => option === word) ?? info.default;
}

/** The cells of a row; `\|` is a bar inside a cell. */
export function cells(line: string): string[] {
  if (line.trim() === "") return [];
  return line.split(/(?<!\\)\|/).map((cell) => cell.replaceAll("\\|", "|").trim());
}

export function cellsLine(row: readonly string[]): string {
  return row.map((cell) => cell.replace(/\s+/g, " ").trim().replaceAll("|", "\\|")).join(" | ").trim();
}

/** `Mile = 1.609` as its label and value; an option without a value is its own. */
export function optionOf(line: string): { label: string; value: number | string } {
  const cut = line.lastIndexOf("=");
  const label = (cut < 0 ? line : line.slice(0, cut)).trim();
  const value = cut < 0 ? "" : line.slice(cut + 1).trim();
  if (label === "" || value === "") return { label: label || value, value: label || value };
  return { label, value: numberOf(value) ?? value };
}

/** The numbers of `1, 3`, in order, each once. */
export function numbersOf(text: string): number[] {
  return [...new Set((text.match(/\d+/g) ?? []).map(Number))].filter((n) => n > 0).sort((a, b) => a - b);
}
