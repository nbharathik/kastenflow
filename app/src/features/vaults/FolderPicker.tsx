// A folder browser for the vault chooser: places to start from,
// the path so far, and the folders in it, each marked as a Kasten vault, an
// Obsidian vault, a Logseq graph or a folder of notes. A click selects a folder, a double
// click (or Enter) goes into it, and Choose takes the selected folder, or
// the one open when none is. The arrow keys move along the list. It reads folder names only. Given `files`, it
// picks a file of that kind instead, such as a backup file; with `either`, a
// folder or such a file.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { browseFolders, type FolderKind, type FolderListing } from "../../lib/api";
import { Icon } from "../../ui/Icon";
import type { IconName } from "../../ui/icons";
import { Modal } from "../../ui/Modal";
import { focusIsLost } from "../../ui/place";

const KINDS: Record<FolderKind, { icon: IconName; badge: string | null }> = {
  kasten: { icon: "cards", badge: "KastenFlow vault" },
  obsidian: { icon: "folder", badge: "Obsidian vault" },
  logseq: { icon: "folder", badge: "Logseq graph" },
  notes: { icon: "folder", badge: "Notes" },
  folder: { icon: "folder", badge: null },
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The path as steps to click back to: `/`, `home`, `a` or `C:`, `Users`. */
export function crumbs(path: string): { label: string; path: string }[] {
  const windows = /^[A-Za-z]:[\\/]/.test(path) || (path.includes("\\") && !path.includes("/"));
  const sep = windows ? "\\" : "/";
  const parts = path.split(/[\\/]+/).filter(Boolean);
  if (windows) {
    return parts.map((label, i) => ({ label, path: i === 0 ? `${label}${sep}` : parts.slice(0, i + 1).join(sep) }));
  }
  return [{ label: "/", path: "/" }, ...parts.map((label, i) => ({ label, path: `/${parts.slice(0, i + 1).join("/")}` }))];
}

/** A file's size, as people say it. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The last name in a path. */
export const baseName = (path: string) => path.split(/[\\/]+/).filter(Boolean).pop() ?? path;

interface Props {
  title: string;
  /** Where to start; the documents folder when empty. */
  start?: string;
  /** What the pick is for, on its button: "Choose", "Open". */
  pickLabel?: string;
  /** Pick a file ending in `.files` rather than a folder; several as in `zip,json`. */
  files?: string;
  /** With `files`: a folder may be picked too. */
  either?: boolean;
  onPick(path: string): void;
  onClose(): void;
}

export function FolderPicker({ title, start, pickLabel = "Choose", files, either = false, onPick, onClose }: Props) {
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  /** The folder that was open before this one: going up, the keys go on from it. */
  const left = useRef<string | null>(null);

  const go = (path?: string) =>
    browseFolders(path, files).then(
      (found) => {
        left.current = listing?.path ?? null;
        setListing(found);
        setSelected(null);
        setError(null);
      },
      (err: unknown) => setError(message(err)),
    );

  // A start that no longer exists falls back to the documents folder.
  useEffect(() => {
    void browseFolders(start || undefined, files).then(setListing, () => go());
    // Only the first folder comes from `start`.
  }, []);

  // The row that was opened is gone with its list, and a dialog that has just opened has the focus itself: the keys go on in the
  // list, on the folder one came up from or the first. A button outside the list that was pressed keeps them.
  useEffect(() => {
    const now = document.activeElement;
    if (!listing || !(focusIsLost() || now === list.current || now?.getAttribute("role") === "dialog")) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const from = rows.find((row) => row.dataset.path === left.current) ?? rows[0];
    (from ?? list.current)?.focus();
  }, [listing]);

  /** Up, Down, Home and End along the rows; Backspace and Left go up a folder. */
  const onKeys = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if ((event.key === "Backspace" || event.key === "ArrowLeft") && listing?.parent) {
      event.preventDefault();
      return void go(listing.parent);
    }
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: Math.min(at + 1, rows.length - 1), ArrowUp: Math.max(at - 1, 0), Home: 0, End: rows.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    rows[to]?.focus();
  };

  // A file must be picked; a folder may be the one open.
  const fileOnly = files !== undefined && !either;
  const target = selected ?? (fileOnly ? null : (listing?.path ?? null));
  return (
    <Modal label={title} onClose={onClose} className="kasten-folder-picker">
      <header className="kasten-folder-picker-head">
        <h2>{title}</h2>
        <button type="button" className="kasten-folder-picker-close" aria-label="Close" onClick={onClose}>
          <Icon name="close" className="size-4" />
        </button>
      </header>
      <div className="kasten-folder-picker-body">
        <nav aria-label="Places" className="kasten-folder-picker-places">
          {listing?.places.map((place) => (
            <button key={place.path} type="button" aria-current={listing.path === place.path ? "location" : undefined} onClick={() => void go(place.path)}>
              <Icon name={place.label === "Home" ? "home" : place.label === "Desktop" ? "monitor" : "folder"} className="size-4" />
              {place.label}
            </button>
          ))}
        </nav>
        <div className="kasten-folder-picker-main">
          <div className="kasten-folder-picker-path">
            <button type="button" aria-label="Up one folder" title="Up one folder" disabled={!listing?.parent} onClick={() => listing?.parent && void go(listing.parent)}>
              <Icon name="chevron-up" className="size-4" />
            </button>
            <ol aria-label="Path">
              {listing &&
                crumbs(listing.path).map((step, i, all) => (
                  <li key={step.path}>
                    <button type="button" aria-current={i === all.length - 1 ? "location" : undefined} onClick={() => void go(step.path)}>
                      {step.label}
                    </button>
                  </li>
                ))}
            </ol>
          </div>
          {error && (
            <p role="alert" className="kasten-folder-picker-error">
              {error}
            </p>
          )}
          <ul ref={list} tabIndex={-1} aria-label="Folders" className="kasten-folder-picker-list" onKeyDown={onKeys}>
            {listing?.folders.length === 0 && !listing.files?.length && <li className="kasten-folder-picker-empty">{fileOnly ? "No folders or backup files here" : either ? "No folders or exports here" : "No folders here"}</li>}
            {listing?.folders.map((folder) => {
              const kind = KINDS[folder.kind];
              return (
                <li key={folder.path}>
                  <button
                    type="button"
                    data-path={folder.path}
                    aria-pressed={selected === folder.path}
                    title={`${folder.path}\nDouble-click to open`}
                    onClick={() => setSelected(folder.path)}
                    onDoubleClick={() => void go(folder.path)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      event.preventDefault();
                      void go(folder.path);
                    }}
                  >
                    <Icon name={kind.icon} className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                    {kind.badge && <span className={`kasten-folder-picker-badge is-${folder.kind}`}>{kind.badge}</span>}
                  </button>
                </li>
              );
            })}
            {listing?.files?.map((file) => (
              <li key={file.path}>
                <button type="button" aria-pressed={selected === file.path} title={file.path} onClick={() => setSelected(file.path)} onDoubleClick={() => onPick(file.path)}>
                  <Icon name="archive" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <span className="kasten-folder-picker-badge">{sizeOf(file.bytes)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <footer className="kasten-folder-picker-foot">
        <span className="min-w-0 flex-1 truncate font-mono text-12 text-muted" title={target ?? undefined}>
          {target}
        </span>
        <button type="button" className="kasten-folder-picker-cancel" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="kasten-folder-picker-pick" disabled={!target} onClick={() => target && onPick(target)}>
          {pickLabel} “{target ? baseName(target) : ""}”
        </button>
      </footer>
    </Modal>
  );
}
