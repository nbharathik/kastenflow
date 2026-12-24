// Search as it is typed, over every note on this device.

import { useEffect, useRef, useState } from "react";

import type { Results } from "../engine/library";
import { useApp, useSession } from "./context";
import { FileRow } from "./FileRow";
import { NoteRow } from "./NotesScreen";
import { Empty, Go, Group, Icon, NoteIcon, Row, Title } from "./parts";
import { Screen, StatusLine } from "./Screen";

const MOST = 40;
/** Files shown above the notes until a person wants them all. */
const FILES = 3;

export function SearchScreen({ shown }: { shown: boolean }) {
  const { session } = useApp();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [most, setMost] = useState(MOST);
  const [found, setFound] = useState<(Results & { text: string }) | null>(null);
  const [allFiles, setAllFiles] = useState(false);
  const vault = useSession((s) => s.vault);
  useEffect(() => {
    if (shown) field.current?.focus({ preventScroll: true });
  }, [shown]);
  // The index of many notes takes a moment to open: until then, what is found so far, and another look soon.
  const [round, setRound] = useState(0);
  const unready = found?.ready === false;
  useEffect(() => {
    if (!unready) return;
    const timer = setTimeout(() => setRound((n) => n + 1), 1000);
    return () => clearTimeout(timer);
  }, [unready, round]);
  useEffect(() => {
    if (!text.trim()) return setFound(null);
    let gone = false;
    // A short breath between keys, so a fast typist's words are looked for once.
    const timer = setTimeout(() => {
      session.engine.search(text, most).then(
        (answer) => !gone && setFound({ text, ...answer }),
        () => undefined,
      );
    }, 60);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [session, text, most, vault, round]);
  return (
    <Screen
      route={{ at: "search" }}
      title="Search"
      className="search"
      top={
        <form
          role="search"
          className="search-field"
          onSubmit={(event) => {
            event.preventDefault();
            field.current?.blur();
          }}
        >
          <Icon name="search" />
          <input
            ref={field}
            type="search"
            value={text}
            placeholder="Words, or #tag"
            aria-label="Search your notes"
            enterKeyHint="search"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => {
              setText(event.target.value);
              setMost(MOST);
              setAllFiles(false);
            }}
          />
          {text && (
            <button
              type="button"
              className="icon-button"
              aria-label="Clear"
              onClick={() => {
                setText("");
                field.current?.focus();
              }}
            >
              <Icon name="close" />
            </button>
          )}
        </form>
      }
    >
      <StatusLine />
      <p className="unseen" role="status">
        {found ? `${found.files.length + found.rows.length + found.more} found` : ""}
      </p>
      {unready && <p className="whisper">Getting the search ready. There may be more.</p>}
      {found && found.ready && found.rows.length + found.files.length === 0 && (
        <Empty icon="search" title="Nothing found">
          <p>Every word has to be in the note. Try fewer of them.</p>
        </Empty>
      )}
      {found && found.files.length > 0 && (
        <Group name="Files" count={found.files.length > FILES ? found.files.length : undefined}>
          {found.files.slice(0, allFiles ? 100 : FILES).map((file) => (
            <FileRow key={file.path} file={file} place />
          ))}
          {found.files.length > FILES && !allFiles && (
            <li>
              <button type="button" className="row more" onClick={() => setAllFiles(true)}>
                Show all files
              </button>
            </li>
          )}
        </Group>
      )}
      {found && found.files.length > 0 && found.rows.length > 0 && <h2 className="group-name notes-name">Notes</h2>}
      {found && found.rows.length > 0 && (
        <ul className="rows results">
          {found.rows.map((row) => (
            <Row
              key={row.path}
              to={{ at: "note", id: row.path }}
              icon={<NoteIcon note={row} />}
              title={<Title of={row.title} />}
              under={row.pieces.map((piece, i) => (piece.found ? <mark key={i}>{piece.text}</mark> : piece.text))}
              side={row.archived ? "Archived" : row.place || undefined}
            />
          ))}
          {found.more > 0 && (
            <li>
              <button type="button" className="row more" onClick={() => setMost(most + 100)}>
                Show more
              </button>
            </li>
          )}
        </ul>
      )}
      {!found && !text && (
        <>
          {vault.tags.length > 0 && (
            <div className="tags">
              {vault.tags.slice(0, 12).map(({ tag }) => (
                <Go key={tag} to={{ at: "tag", id: tag }} className="tag">
                  {tag}
                </Go>
              ))}
            </div>
          )}
          {vault.recent(8).length > 0 && (
            <Group name="Recent">
              {vault.recent(8).map((note) => (
                <NoteRow key={note.path} note={note} place />
              ))}
            </Group>
          )}
        </>
      )}
    </Screen>
  );
}
