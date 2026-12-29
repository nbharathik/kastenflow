// The right column: the item itself, whole, then where it probably belongs and
// what else can be done with it, each with its key. The foot stays in sight
// under a long text.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Kbd } from "../../ui/Kbd";
import { Markdown } from "../chat/markdown/Markdown";
import { startOf, titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { DuplicateNotice } from "./DuplicateNotice";
import { ItemPicker, type Asked } from "./ItemPicker";
import type { Read } from "./read-ahead";
import { SourceLine } from "./SourceLine";
import type { Home, Suggested } from "./suggest";

export type Act = "move" | "task" | "tag" | "board" | "page" | "journal" | "later" | "trash";

const ACTS: readonly { act: Act; keys: string; label: string; title: string }[] = [
  { act: "move", keys: "M", label: "Somewhere else", title: "Move it to a project or a page you choose" },
  { act: "task", keys: "A", label: "Task", title: "Make it a task, with its text in it" },
  { act: "tag", keys: "T", label: "Tag", title: "Add a tag; it stays here" },
  { act: "board", keys: "B", label: "Whiteboard", title: "Put it on a whiteboard" },
  { act: "page", keys: "P", label: "Page", title: "Keep it as a page, in Pages" },
  { act: "journal", keys: "Y", label: "Journal", title: "Write it into today's journal" },
  { act: "later", keys: "D", label: "Later", title: "Have it come back on a day" },
  { act: "trash", keys: "Del", label: "Trash", title: "Move to Trash" },
];

interface Props {
  item: NoteMeta;
  read: Read | null;
  home: Home | null;
  scroller: RefObject<HTMLDivElement | null>;
  /** In a narrow pane: back to the list. */
  onBack: (() => void) | null;
  onPlace(place: Suggested): void;
  onTag(tag: string): void;
  onAct(act: Act): void;
  more: MenuEntry[];
  asked: { what: Asked; paths: readonly string[] } | null;
  onAsked(): void;
}

export function ItemPane({ item, read, home, scroller, onBack, onPlace, onTag, onAct, more, asked, onAsked }: Props) {
  // Another item starts at its top.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [scroller, item.path]);
  return (
    <div ref={scroller} className="inbox-right">
      <article className="inbox-item">
        {onBack && (
          <button type="button" className="ui-btn is-quiet is-sm inbox-back" onClick={onBack}>
            <Icon name="back" className="size-4" />
            Inbox
          </button>
        )}
        <h2 className="inbox-title">{titleOf(item)}</h2>
        <SourceLine card={item} />
        <DuplicateNotice card={item} />
        <Text item={item} read={read} />
        <div className="inbox-foot">
          {home && <Places home={home} item={item} onPlace={onPlace} onTag={onTag} />}
          <Line onAct={onAct} more={more} asked={asked} onAsked={onAsked} />
        </div>
      </article>
    </div>
  );
}

/** The whole text, drawn from its Markdown; how it starts stands in until it has been read. */
function Text({ item, read }: { item: NoteMeta; read: Read | null }) {
  const text = read?.text ?? null;
  if (!(text ?? item.excerpt)) return null;
  return (
    <div role="region" aria-label="The whole text" className="inbox-text">
      {text === null ? <p>{startOf(item)}</p> : <Markdown text={text} onOpenTitle={(title, how) => void useWorkspace.getState().openTitle(title, how)} />}
    </div>
  );
}

/** For the eye: `aria-keyshortcuts` says it to a screen reader. */
const Cap = ({ keys }: { keys: string }) => (
  <span aria-hidden="true" className="inline-flex">
    <Kbd keys={keys} />
  </span>
);

function Places({ home, item, onPlace, onTag }: { home: Home; item: NoteMeta; onPlace(place: Suggested): void; onTag(tag: string): void }) {
  const letters = usePrefs((s) => s.singleKeys);
  const has = item.tags.map((t) => t.toLowerCase());
  const tags = home.tags.filter((tag) => !has.includes(tag.toLowerCase()));
  if (home.places.length === 0 && tags.length === 0) return null;
  return (
    <section aria-label="Suggested home" className="inbox-home">
      <p className="inbox-home-line">
        {home.places.length > 0 ? "Where it probably belongs" : "Notes like it are tagged"}
        {tags.map((tag) => (
          <button key={tag} type="button" title={`Add #${tag}`} onClick={() => onTag(tag)}>
            #{tag}
          </button>
        ))}
      </p>
      {home.places.map((place, i) => (
        <button key={place.key} type="button" className="inbox-place" aria-keyshortcuts={letters ? String(i + 1) : undefined} onClick={() => onPlace(place)}>
          <IconOrEmoji icon={place.icon} />
          <span className="inbox-place-name">{place.title}</span>
          <span className="inbox-place-in">{place.detail}</span>
          {letters && <Cap keys={String(i + 1)} />}
        </button>
      ))}
    </section>
  );
}

/** A list opens over the line, or under it where the text is too short for one above. */
const PICKER_ROOM = 320;

function Line({ onAct, more, asked, onAsked }: Pick<Props, "onAct" | "more" | "asked" | "onAsked">) {
  const letters = usePrefs((s) => s.singleKeys);
  const line = useRef<HTMLDivElement>(null);
  const [below, setBelow] = useState(false);
  // Before the list is seen: it is drawn where it has the room.
  useLayoutEffect(() => {
    const box = line.current?.getBoundingClientRect();
    const view = line.current?.closest(".inbox-right")?.getBoundingClientRect();
    if (asked && box && view) setBelow(box.top - view.top < PICKER_ROOM && view.bottom - box.bottom > box.top - view.top);
  }, [asked]);
  return (
    <div ref={line} role="toolbar" aria-label="What to do with it" className="inbox-line">
      {ACTS.map(({ act, keys, label, title }) => (
        <button key={act} type="button" title={title} aria-keyshortcuts={act === "trash" ? "Delete" : letters ? keys : undefined} onClick={() => onAct(act)}>
          {(letters || act === "trash") && <Cap keys={keys} />}
          {label}
        </button>
      ))}
      <Menu label="More" items={more} buttonClass="ui-icon-btn is-sm">
        <Icon name="more" className="size-[15px]" />
      </Menu>
      {asked && <ItemPicker {...asked} within={line} below={below} onClose={onAsked} />}
    </div>
  );
}
