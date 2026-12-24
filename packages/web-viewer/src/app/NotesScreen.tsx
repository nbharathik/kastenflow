// The vault to walk through: the inbox, recent notes, projects, the library,
// tags and other folders, each a list of its own.

import { dayOf } from "../core/dates";
import { changedAt, type NoteInfo } from "../core/note";
import { dayName, type Folder } from "../core/vault";
import { useApp, useSession, useToday } from "./context";
import { Empty, Go, Group, Icon, Long, NoteIcon, Row, Title } from "./parts";
import type { ListName } from "./routes";
import { Screen, StatusLine } from "./Screen";

const PEEK = 5;

export function NoteRow({ note, place = false }: { note: NoteInfo; /** Say where it lies. */ place?: boolean }) {
  const today = useToday();
  const waiting = useSession((s) => s.waiting.has(note.path));
  const vault = useSession((s) => s.vault);
  const at = changedAt(note);
  return (
    <Row
      to={{ at: "note", id: note.path }}
      icon={<NoteIcon note={note} />}
      title={<Title of={note.title} />}
      under={note.excerpt || undefined}
      side={waiting ? <span className="waiting">Waiting to send</span> : place && vault.placeOf(note) ? vault.placeOf(note) : at ? dayName(dayOf(new Date(at)), today) : undefined}
    />
  );
}

function Peek({ name, id, notes, place }: { name: string; id: ListName; notes: readonly NoteInfo[]; place?: boolean }) {
  if (notes.length === 0) return null;
  return (
    <Group name={name} count={notes.length > PEEK ? notes.length : undefined}>
      {notes.slice(0, PEEK).map((note) => (
        <NoteRow key={note.path} note={note} place={place} />
      ))}
      {notes.length > PEEK && (
        <li>
          <Go to={{ at: "list", id }} className="row more">
            Show all
          </Go>
        </li>
      )}
    </Group>
  );
}

export function NotesScreen() {
  const vault = useSession((s) => s.vault);
  const checked = useSession((s) => s.sync.checked);
  const recent = vault.recent(Infinity).filter((note) => !note.path.startsWith("inbox/")).slice(0, PEEK);
  const { nav } = useApp();
  return (
    <Screen
      route={{ at: "notes" }}
      title="Notes"
      side={
        <Go to={{ at: "settings" }} className="icon-button" label="Settings">
          <Icon name="settings" />
        </Go>
      }
    >
      <StatusLine />
      {vault.shown.length === 0 && checked > 0 && (
        <Empty icon="page" title="No notes yet">
          <p>Notes you write in KastenFlow on your computer show up here once they are sent to GitHub.</p>
          <button type="button" className="button plain" onClick={() => nav.tab("capture")}>
            Capture the first one
          </button>
        </Empty>
      )}
      <Peek name="Inbox" id="inbox" notes={vault.inbox} />
      {recent.length > 0 && vault.shown.length > PEEK && (
        <Group name="Recent">
          {recent.map((note) => (
            <NoteRow key={note.path} note={note} place />
          ))}
        </Group>
      )}
      {vault.projects.length > 0 && (
        <Group name="Projects">
          <Long items={vault.projects}>
            {(project) => (
              <Row key={project.path} to={{ at: "note", id: project.path }} icon={<NoteIcon note={project} />} title={project.title} side={vault.under(project).length || undefined} />
            )}
          </Long>
        </Group>
      )}
      <Peek name="Library" id="library" notes={vault.library} />
      {vault.folders.length > 0 && (
        <Group name="Folders">
          {vault.folders.map((folder) => (
            <FolderRow key={folder.path} folder={folder} />
          ))}
        </Group>
      )}
      {vault.tags.length > 0 && (
        <section className="group">
          <h2 className="group-name">Tags</h2>
          <div className="tags">
            {vault.tags.slice(0, 40).map(({ tag, count }) => (
              <Go key={tag} to={{ at: "tag", id: tag }} className="tag">
                {tag} <span className="count">{count}</span>
              </Go>
            ))}
          </div>
        </section>
      )}
      {(vault.chats.length > 0 || vault.archived.length > 0) && (
        <Group name="More">
          {vault.chats.length > 0 && <Row to={{ at: "list", id: "chats" }} icon={<Icon name="chat" className="soft" />} title="Chats" side={vault.chats.length} />}
          {vault.archived.length > 0 && <Row to={{ at: "list", id: "archived" }} icon={<Icon name="archive" className="soft" />} title="Archived projects" side={vault.archived.length} />}
        </Group>
      )}
    </Screen>
  );
}

const FolderRow = ({ folder }: { folder: Folder }) => <Row to={{ at: "folder", id: folder.path }} icon={<Icon name="folder" className="soft" />} title={folder.name} side={folder.count} />;

const NAMES: Record<ListName, string> = { inbox: "Inbox", library: "Library", recent: "Recent", chats: "Chats", archived: "Archived projects" };

export function ListScreen({ id }: { id: ListName }) {
  const vault = useSession((s) => s.vault);
  const notes = id === "recent" ? vault.recent(200) : vault[id];
  return (
    <Screen route={{ at: "list", id }} title={NAMES[id]}>
      <StatusLine />
      {notes.length === 0 && <Empty icon={id === "inbox" ? "inbox" : "page"} title="Nothing here" />}
      <ul className="rows">
        <Long items={notes}>{(note) => <NoteRow key={note.path} note={note} />}</Long>
      </ul>
    </Screen>
  );
}

export function FolderScreen({ id }: { id: string }) {
  const vault = useSession((s) => s.vault);
  const find = (folders: readonly Folder[]): Folder | undefined => {
    for (const folder of folders) {
      if (folder.path === id) return folder;
      if (id.startsWith(`${folder.path}/`)) return find(folder.folders);
    }
  };
  const folder = find(vault.folders);
  return (
    <Screen route={{ at: "folder", id }} title={id.split("/").pop() ?? id}>
      {!folder && <Empty icon="folder" title="This folder is not here any more" />}
      <ul className="rows">
        {folder?.folders.map((inner) => <FolderRow key={inner.path} folder={inner} />)}
        <Long items={folder?.notes ?? []}>{(note) => <NoteRow key={note.path} note={note} />}</Long>
      </ul>
    </Screen>
  );
}

export function TagScreen({ id }: { id: string }) {
  const vault = useSession((s) => s.vault);
  const notes = vault.tagged(id);
  return (
    <Screen route={{ at: "tag", id }} title={`#${id}`}>
      {notes.length === 0 ? (
        <Empty icon="tag" title="No notes with this tag" />
      ) : (
        <p className="whisper">Its table, board and calendar open in KastenFlow on your computer.</p>
      )}
      <ul className="rows">
        <Long items={notes}>{(note) => <NoteRow key={note.path} note={note} place />}</Long>
      </ul>
    </Screen>
  );
}
