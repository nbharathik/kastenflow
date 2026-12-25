// What an item is given from a list that opens where it was asked for: a tag,
// a whiteboard, a day to come back, a collection, or for several items a place.

import { useEffect, useState, type RefObject } from "react";

import { addDays, dateOf, dayFrom, shortDay } from "../../lib/dates";
import { readTyped } from "../../lib/typed-day";
import type { Collection } from "../../lib/vault/collection-types";
import type { BoardInfo } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { useBoards } from "../boards/store";
import { cleanTag } from "../library/bulk";
import { Picker, type PickerOption } from "../library/Picker";
import { iconOf, titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { isArchived } from "../workspace/project-order";
import { useWorkspace } from "../workspace/store";
import { noteAt, projects, tagCounts } from "../workspace/tree";
import { fileIn, putOff, putOnBoard, putOnNewBoard } from "./finishing";
import { joinCollection, tagItems } from "./item-actions";
import { joinTags, whyNotJoin } from "./join";
import { laterDay, type Later } from "./queue";

export type Asked = "tag" | "board" | "later" | "collection" | "project";

interface Props {
  what: Asked;
  /** The items it is for, as they were when it was asked. */
  paths: readonly string[];
  /** Clicks inside this leave it open. */
  within: RefObject<HTMLElement | null>;
  below?: boolean;
  onClose(): void;
}

const LATER: readonly { key: Later; label: string }[] = [
  { key: "tomorrow", label: "Tomorrow" },
  { key: "week", label: "In a week" },
  { key: "month", label: "In a month" },
];

export function ItemPicker({ what, ...rest }: Props) {
  if (what === "tag") return <TagPicker {...rest} />;
  if (what === "board") return <BoardPicker {...rest} />;
  if (what === "later") return <LaterPicker {...rest} />;
  if (what === "collection") return <CollectionPicker {...rest} />;
  return <ProjectPicker {...rest} />;
}

type OneProps = Omit<Props, "what">;

function TagPicker({ paths, onClose, ...place }: OneProps) {
  const notes = useWorkspace((s) => s.notes);
  const add = (tag: string) => {
    onClose();
    void tagItems(paths, tag);
  };
  return (
    <Picker
      {...place}
      onClose={onClose}
      label="Add tag"
      placeholder="Find or type a tag…"
      options={tagCounts(notes).map((t) => ({ key: t.tag, label: `#${t.tag}`, detail: t.count.toLocaleString() }))}
      onPick={add}
      create={{
        label: (text) => (cleanTag(text) ? `New tag #${cleanTag(text)}` : null),
        prompt: "Type the new tag's name",
        run: (text) => {
          const tag = cleanTag(text);
          if (tag) add(tag);
        },
      }}
    />
  );
}

function BoardPicker({ paths, onClose, ...place }: OneProps) {
  const client = useWorkspace((s) => s.client);
  const known = useBoards((s) => (s.loaded ? s.list : null));
  const [boards, setBoards] = useState<readonly BoardInfo[] | null>(known);
  useEffect(() => {
    let live = true;
    client?.boards().then(
      (list) => live && setBoards(list),
      () => live && setBoards((was) => was ?? []),
    );
    return () => {
      live = false;
    };
  }, [client]);
  return (
    <Picker
      {...place}
      onClose={onClose}
      label="Add to board"
      placeholder="Find a whiteboard…"
      options={boards?.map((b) => ({ key: b.path, label: b.title, icon: lineIcon("board"), detail: b.nodes.toLocaleString() })) ?? null}
      empty="No whiteboards yet"
      onPick={(path) => {
        const board = boards?.find((b) => b.path === path);
        onClose();
        if (board) void putOnBoard(paths, board);
      }}
      create={{
        label: (text) => (text.trim() ? `New whiteboard “${text.trim()}”` : "New whiteboard…"),
        prompt: "Name the new whiteboard",
        run: (text) => {
          onClose();
          void putOnNewBoard(paths, text.trim());
        },
      }}
    />
  );
}

/** The day after today that was typed. On a Friday, "friday" means the next one: nothing is put off until today. */
function dayOn(text: string, today: string, weekStart: number): string | null {
  const day = readTyped(text, { weekStart })?.value;
  if (!day || day > today) return day ?? null;
  const next = readTyped(text, { weekStart, now: dateOf(dayFrom(1)) })?.value;
  return day === today && next === addDays(today, 7) ? next : null;
}

/** Tomorrow, a week or a month on, or a day typed in one's own words. */
function LaterPicker({ paths, onClose, ...place }: OneProps) {
  const today = dayFrom(0);
  const weekStart = usePrefs((s) => s.weekStart);
  const pick = (day: string) => {
    onClose();
    void putOff(paths, day);
  };
  return (
    <Picker
      {...place}
      onClose={onClose}
      label="Put off until"
      placeholder="Type a day: 2 oct, next friday…"
      options={LATER.map(({ key, label }) => ({ key, label, detail: shortDay(laterDay(key, today)) }))}
      onPick={(key) => pick(laterDay(key as Later, today))}
      create={{
        label: (text) => {
          const day = dayOn(text, today, weekStart);
          return day && `Put off until ${shortDay(day)}`;
        },
        run: (text) => {
          const day = dayOn(text, today, weekStart);
          if (day) pick(day);
        },
      }}
    />
  );
}

/** A collection that asks for nothing but tags: the item gains them. */
function CollectionPicker({ paths, onClose, ...place }: OneProps) {
  const client = useWorkspace((s) => s.client);
  const [list, setList] = useState<Collection[] | null>(null);
  useEffect(() => {
    let live = true;
    client?.collections().then(
      (found) => live && setList(found),
      () => live && setList([]),
    );
    return () => {
      live = false;
    };
  }, [client]);
  const options: PickerOption[] | null =
    list?.map((collection) => {
      const why = whyNotJoin(collection);
      return { key: collection.path, label: collection.name, icon: collection.icon ?? undefined, detail: why ?? joinTags(collection)?.map((t) => `#${t}`).join(" "), disabled: why !== null };
    }) ?? null;
  return (
    <Picker
      {...place}
      onClose={onClose}
      label="Add to collection"
      placeholder="Find a collection…"
      options={options}
      empty="No saved collections yet"
      onPick={(path) => {
        const found = list?.find((c) => c.path === path);
        const card = noteAt(useWorkspace.getState().notes, paths[0]!);
        onClose();
        if (found && card) void joinCollection(card, found);
      }}
    />
  );
}

function ProjectPicker({ paths, onClose, ...place }: OneProps) {
  const notes = useWorkspace((s) => s.notes);
  const options: PickerOption[] = [
    { key: "", label: "Pages", detail: "No project" },
    ...projects(notes)
      .filter((p) => !isArchived(p))
      .map((p) => ({ key: p.project ?? "", label: titleOf(p), icon: iconOf(p) })),
  ];
  return (
    <Picker
      {...place}
      onClose={onClose}
      label="Move to"
      placeholder="Find a project…"
      options={options}
      onPick={(key) => {
        onClose();
        void fileIn(paths, key || null);
      }}
    />
  );
}
