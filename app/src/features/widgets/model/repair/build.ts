// The loose tree as parts: finds what kind each one is, and puts settings and
// parts that stand in the wrong place where they were meant.

import { isBox, settingOf } from "../table";
import type { Loose } from "./loose";
import { isChildren, isTitle, isWrapper, kindOf, kindOfKey, settingFor, squash } from "./words";

/** A part whose values are still as they were written. */
export interface Rough {
  kind: string;
  title: string;
  given: { key: string; from: Loose }[];
  parts: Rough[];
}

const word = (key: string, value: string): Loose => ({ item: false, key, value, raw: `${key}: ${value}`, kids: [] });

/** What a list's line holds: its own key and value, and the lines under it. */
function membersOf(node: Loose): Loose[] {
  if (node.key === "" && node.value === "") return node.kids;
  // `- options: [a, b]` keeps its list; `- slider:` with settings under it is a head.
  if (node.key !== "" && node.value === "" && node.kids.length > 0 && !kindOfKey(node.key)) return [{ ...node, item: false }];
  return [{ ...node, item: false, kids: [] }, ...node.kids];
}

interface Head {
  kind: string;
  title: string;
  rest: Loose[];
}

const TYPE_KEYS = ["kind", "type", "widget", "component", "element"];
const FIELD_TYPES = ["number", "text", "day", "date", "string"];

function headOf(members: readonly Loose[]): Head | null {
  const [first] = members;
  if (!first) return null;
  const byKey = first.key !== "" && !TYPE_KEYS.includes(squash(first.key)) ? kindOfKey(first.key) : undefined;
  for (const key of TYPE_KEYS) {
    const said = members.find((one) => squash(one.key) === key && one.kids.length === 0 && one.value !== "");
    const meant = said && kindOf(said.value);
    if (!said || !meant) continue;
    // In `field: Amount` with `type: number` the type is the field's own.
    if (byKey && (FIELD_TYPES.includes(squash(said.value)) || settingFor(byKey[0], key))) continue;
    const rest = members.filter((one) => one !== said);
    // `bar` is a chart when it has something to draw.
    if (meant[0] === "progress" && rest.some((one) => ["data", "rows", "row", "labels", "by", "groupby", "values"].includes(squash(one.key)))) return { kind: "chart", title: "", rest };
    return { kind: meant[0], title: "", rest: meant[1] ? [word(meant[1], meant[2]!), ...rest] : rest };
  }
  const meant = byKey ?? (first.key === "" && !first.item && first.kids.length === 0 ? kindOf(first.value) : undefined);
  if (meant) {
    const rest = [...first.kids, ...members.slice(1)];
    return { kind: meant[0], title: byKey ? first.value : "", rest: meant[1] ? [word(meant[1], meant[2]!), ...rest] : rest };
  }
  // `{"widget": {…}}` says nothing itself.
  if (members.length === 1 && first.kids.length > 0 && !first.item) {
    const inner = headOf(first.kids);
    if (inner && (kindOf(first.key) || isWrapper(first.key))) return inner;
  }
  return guess(members);
}

/** The kind of a part that does not say it, by the settings it has. */
function guess(members: readonly Loose[]): Head | null {
  const has = (...keys: string[]) => members.some((one) => keys.includes(squash(one.key)));
  const kind = has("formula", "expression")
    ? "sum"
    : has("options", "option", "choices")
      ? "choice"
      : has("rows", "row", "headers") || members[0]!.raw.startsWith("|")
        ? "table"
        : has("steps", "step")
          ? "steps"
          : has("min") && has("max")
            ? "slider"
            : members.some((one) => (one.kids.length > 0 && isChildren("box", one.key)) || (one.item && headOf(membersOf(one)) !== null))
              ? "box"
              : has("value") && has("label", "title", "name", "unit")
                ? "field"
                : null;
  if (kind === null) return null;
  // `result: Distance` with an expression under it: the first line is its title.
  const [first, ...rest] = members;
  if (first && first.value !== "" && kindOf(first.key)?.[0] === kind && !settingFor(kind, first.key)) return { kind, title: first.value, rest: [...first.kids, ...rest] };
  return { kind, title: "", rest: [...members] };
}

/** The setting that a list right under a part of this kind fills. */
const LISTS: Readonly<Record<string, string>> = { steps: "step", choice: "option", table: "row", chart: "row", clock: "zone", habit: "done", text: "more" };

/** The parts that `members` make: mostly one, and more when others stand inside one that holds none. */
export function build(members: readonly Loose[]): Rough[] {
  const head = headOf(members);
  if (!head) return [];
  const part: Rough = { kind: head.kind, title: head.title, given: [], parts: [] };
  return isBox(head.kind) ? [box(part, head.rest)] : leaf(part, head.rest);
}

function leaf(part: Rough, members: readonly Loose[]): Rough[] {
  const { kind } = part;
  const list = LISTS[kind];
  const foreign: Loose[] = [];
  const take = (from: readonly Loose[]): void => {
    for (const [index, one] of from.entries()) {
      const headed = one.item && headOf(membersOf(one));
      if (one.item && !(list && !(headed && kindOfKey(one.key)))) {
        foreign.push(one);
      } else if (one.item) {
        part.given.push({ key: list!, from: one });
      } else if (isTitle(kind, one.key) && (part.title === "" || kind === "text")) {
        if (part.title === "") part.title = one.value;
        else part.given.push({ key: "more", from: one });
      } else if (isWrapper(one.key) && one.kids.length > 0) {
        take(one.kids);
      } else if (squash(one.key) === "labels" && (kind === "chart" || kind === "table")) {
        part.given.push({ key: "labels", from: one });
      } else if (settingFor(kind, one.key) || (kind === "metric" && one.key !== "")) {
        part.given.push({ key: settingFor(kind, one.key) ?? one.key.toLowerCase(), from: one });
      } else if (kindOfKey(one.key)) {
        // Another part begins; what follows is its own.
        foreign.push(...from.slice(index));
        return;
      } else if (one.kids.some((kid) => kid.item && headOf(membersOf(kid)))) {
        foreign.push(...one.kids);
      }
    }
  };
  take(members);
  return foreign.length === 0 ? [part] : [part, ...box({ kind: "box", title: "", given: [], parts: [] }, foreign).parts];
}

function box(part: Rough, members: readonly Loose[]): Rough {
  /** Each part's lines, or the words of a list that has none. */
  const groups: (Loose[] | Loose)[] = [];
  const last = () => {
    const group = groups[groups.length - 1];
    return Array.isArray(group) ? group : undefined;
  };
  const add = (one: Loose): void => {
    const inner = membersOf(one);
    // A list in a list is the parts of one column.
    if (one.item && one.key === "" && one.value === "" && inner.length > 0 && inner.every((kid) => kid.item)) groups.push([word("kind", "box"), ...inner]);
    else if (!one.item && one.kids.length > 0 && !kindOfKey(one.key)) groups.push([...one.kids, word("id", one.key)]);
    else if (one.item && one.kids.length === 0 && !headOf(inner)) groups.push(one);
    else groups.push(inner);
  };
  const take = (from: readonly Loose[]): void => {
    for (const one of from) {
      const group = last();
      const kind = group && headOf(group)?.kind;
      if (one.item) add(one);
      else if (groups.length === 0 && part.title === "" && isTitle(part.kind, one.key)) part.title = one.value;
      else if (one.kids.length > 0 && isChildren(part.kind, one.key)) one.kids.forEach(add);
      else if (isWrapper(one.key) && one.kids.length > 0) take(one.kids);
      else if (settingOf(part.kind, one.key.toLowerCase())) part.given.push({ key: one.key.toLowerCase(), from: one });
      else if (group && kind && !isBox(kind) && settingOf(kind, one.key.toLowerCase()) && !group.some((had) => had.key.toLowerCase() === one.key.toLowerCase())) group.push(one);
      else if (kindOfKey(one.key) || (one.key === "" && kindOf(one.value))) groups.push([{ ...one, kids: [] }, ...one.kids]);
      else if (group) group.push(one);
      else if (settingFor(part.kind, one.key)) part.given.push({ key: settingFor(part.kind, one.key)!, from: one });
    }
  };
  take(members);
  let words: Loose[] = [];
  const flush = () => {
    if (words.length > 1 || words.some((one) => /^\[[ x]?\]/i.test(one.raw))) part.parts.push({ kind: "steps", title: "", given: words.map((from) => ({ key: "step", from })), parts: [] });
    else for (const one of words) part.parts.push({ kind: "text", title: one.raw, given: [], parts: [] });
    words = [];
  };
  for (const group of groups) {
    if (!Array.isArray(group)) {
      words.push(group);
      continue;
    }
    flush();
    part.parts.push(...build(group));
  }
  flush();
  return part;
}
