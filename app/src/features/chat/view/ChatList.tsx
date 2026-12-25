// The list of chats, in the Chat view's column and under the name of a chat
// beside the pages: searched by name and by what was said, the pinned ones
// first, then by when they were last used. A chat that works pulses a dot; one
// that stopped short, failed, or finished while you were elsewhere says so.

import "../threads.css";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { useToday } from "../../../lib/use-today";
import { PointMenu } from "../../../shell/PointMenu";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { SearchField } from "../../../ui/SearchField";
import { useListField, useListKeys } from "../../../ui/useListKeys";
import { saveChat } from "../actions";
import { deleteChat, renameChat } from "../delete-chat";
import { usePins } from "../pins";
import { plainLine } from "../said-line";
import { useChat } from "../store";
import type { ThreadStatus } from "../thread";
import { STATUS_WORDS, useUnread } from "../unread";
import { ArchivedList } from "./ArchivedList";
import { foundIn, groupChats, useChatRows, type ChatRow } from "./chat-rows";
import { newChat } from "./new-chat";
import { NameField } from "./NameField";
import { useSaid } from "./use-said";
import { usePlaceState } from "../../workspace/place-state";

interface Props {
  active: string;
  /** The list has its view's keys before it is clicked (the Chat view's column). */
  main?: boolean;
  autoFocus?: boolean;
  /** A chat was opened or begun: a panel goes away then. */
  onDone?: () => void;
}

export function ChatList({ active, main = false, autoFocus = false, onDone }: Props) {
  const all = useChatRows(active);
  const pins = usePins((s) => s.ids);
  const today = useToday();
  const [query, setQuery] = usePlaceState("chat search", "");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const said = useSaid(query);
  const searching = query.trim() !== "";

  // The open chat and the pinned ones stay in the list even when archived, so they are never lost from view.
  const [listed, archived] = useMemo(() => {
    const away = (row: ChatRow) => row.archived && row.id !== active && !pins.includes(row.id);
    return [all.filter((row) => !away(row)).map((row) => (row.archived ? { ...row, archived: false } : row)), all.filter(away)];
  }, [all, active, pins]);
  // Read when the query changes or the list does, not as an answer streams.
  const lines = useMemo(() => {
    const found = new Map<string, string>();
    for (const row of searching ? all : []) {
      const line = foundIn(row, query, said);
      if (line !== null) found.set(row.id, line);
    }
    return found;
  }, [all, query, said, searching]);
  const groups = useMemo(() => groupChats(searching ? [...listed, ...archived].filter((row) => lines.has(row.id)) : listed, pins, today), [listed, archived, pins, today, lines, searching]);
  const count = groups.reduce((n, group) => n + group.rows.length, 0);

  const byId = (id: string) => all.find((row) => row.id === id);
  const open = (id: string) => {
    useChat.getState().open(id);
    onDone?.();
  };
  const begin = () => {
    newChat();
    onDone?.();
  };
  const remove = (ids: string[]) => ids.forEach((id) => byId(id)?.empty === false && void deleteChat(id));
  const rows = useMemo(() => groups.map((group) => ({ id: group.id, items: group.rows.map((row) => row.id) })), [groups]);
  const keys = useListKeys({
    rows,
    main,
    onOpen: open,
    onNew: begin,
    onFilter: () => box.current?.querySelector("input")?.focus(),
    actions: { trash: remove },
    onMenu: (id, at) => byId(id)?.empty === false && setMenu({ id, ...at }),
    textOf: (id) => byId(id)?.title ?? "",
  });
  const field = useListField(keys, "grid");
  // The best find is ready for Enter.
  const first = searching ? (groups[0]?.rows[0]?.id ?? null) : null;
  useEffect(() => {
    if (first !== null) keys.goTo(first, false);
  }, [first, query, keys]);

  const onName = useCallback((id: string, title: string | null) => {
    setRenaming(null);
    if (title !== null) void renameChat(id, title);
  }, []);
  const line = (row: ChatRow) => (
    <ChatLine
      key={row.id}
      id={row.id}
      title={row.title}
      status={row.status}
      streaming={row.streaming}
      empty={row.empty}
      open={row.id === active}
      pinned={pins.includes(row.id)}
      line={lines.get(row.id) ?? ""}
      renaming={renaming === row.id}
      onMore={setMenu}
      onName={onName}
    />
  );
  const chosen = menu ? byId(menu.id) : undefined;

  return (
    <div ref={box} className="kasten-chat-list">
      <div className="kasten-chat-list-top">
        <SearchField value={query} onChange={setQuery} placeholder="Search chats" input={{ ...field, autoFocus }} />
        <IconButton icon="compose" label="New chat" onClick={begin} />
      </div>
      <div className="kasten-chat-list-rows">
        {searching && (
          <p className="kasten-chat-list-count" role="status">
            {count === 0 ? "No chat has those words" : `${count} found`}
          </p>
        )}
        <RowList label="Chats" keys={keys} size="nav" still={searching}>
          {groups.map((group) => (
            <RowGroup key={group.id} id={group.id} name={group.name}>
              {/* What a search found has rows of two heights, and is short; the whole list may be long. */}
              {searching ? group.rows.map(line) : <RowWindow ids={group.rows.map((row) => row.id)} height={28}>{(id) => line(group.rows.find((row) => row.id === id)!)}</RowWindow>}
            </RowGroup>
          ))}
        </RowList>
        {!searching && <ArchivedList rows={archived} active={active} onOpen={open} />}
      </div>
      {menu && chosen && (
        <PointMenu
          x={menu.x}
          y={menu.y}
          label={`More for ${chosen.title}`}
          onClose={() => setMenu(null)}
          items={[
            { label: "Rename", icon: <Icon name="edit" className="size-4" />, onSelect: () => setRenaming(chosen.id) },
            { label: pins.includes(chosen.id) ? "Unpin" : "Pin to the top", icon: <Icon name={pins.includes(chosen.id) ? "pin-off" : "pin"} className="size-4" />, onSelect: () => usePins.getState().pin(chosen.id, !pins.includes(chosen.id)) },
            {
              label: "Save as a note",
              icon: <Icon name="download" className="size-4" />,
              onSelect: () =>
                void useChat
                  .getState()
                  .adopt(chosen.id)
                  .then((there) => (there ? saveChat(chosen.id) : null)),
            },
            "divider",
            // It goes under Archived, saved, and can be brought back; deleting for good is done there.
            { label: "Delete", icon: <Icon name="trash" className="size-4" />, danger: true, onSelect: () => remove([chosen.id]) },
          ]}
        />
      )}
    </div>
  );
}

interface LineProps {
  id: string;
  title: string;
  status: ThreadStatus;
  streaming: boolean;
  empty: boolean;
  open: boolean;
  pinned: boolean;
  /** The line the words searched for were said in. */
  line: string;
  renaming: boolean;
  onMore(menu: { id: string; x: number; y: number }): void;
  onName(id: string, title: string | null): void;
}

const ChatLine = memo(function ChatLine({ id, title, status, streaming, empty, open, pinned, line, renaming, onMore, onName }: LineProps) {
  const unseen = useUnread((s) => s.unseen[id]);
  const word = status === "done" ? (unseen ? STATUS_WORDS.done : "") : STATUS_WORDS[status];
  const more = (event: MouseEvent<HTMLButtonElement>) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    onMore({ id, x: left, y: bottom + 4 });
  };
  return (
    <Row
      id={id}
      title={title}
      active={open}
      data-status={status}
      aria-description={[open && "Open now", word].filter(Boolean).join(", ") || undefined}
      mark={
        streaming ? (
          <span className="kasten-chat-live" role="img" aria-label="Answering" />
        ) : unseen ? (
          <span className="kasten-chat-unseen" role="img" aria-label="Not seen yet" data-outcome={unseen} />
        ) : (
          <Icon name="chat" className="size-3.5" />
        )
      }
      detail={line ? plainLine(line) : undefined}
      facts={
        word ? (
          <span className="kasten-chat-thread-status" data-status={status}>
            {word}
          </span>
        ) : undefined
      }
      actions={
        empty ? undefined : (
          <>
            <IconButton size="sm" icon={pinned ? "pin-off" : "pin"} label={pinned ? `Unpin ${title}` : `Pin ${title}`} title={pinned ? "Unpin" : "Pin to the top"} onClick={() => usePins.getState().pin(id, !pinned)} />
            <IconButton size="sm" icon="more" label={`More for ${title}`} title="More" aria-haspopup="menu" onClick={more} />
          </>
        )
      }
    >
      {renaming ? <NameField name={title} onDone={(next) => onName(id, next)} /> : undefined}
    </Row>
  );
});
