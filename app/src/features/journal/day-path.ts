// Where a journal day lives, said once for the window as the core says it once
// (journal_path.rs): the vault's journal has one page a day,
// `journal/2026/2026-10-02.md`, and a project's has its own in the project's
// folder, `projects/trip/journal/2026/2026-10-02.md`.

import type { Place } from "../workspace/tabs";

const DAY = /^(?:projects\/[^/]+\/)?journal\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/;

/** The day a journal page's path names, whether or not the page is there; null for any other path. */
export const journalDayOf = (path: string | null | undefined): string | null => DAY.exec(path ?? "")?.[1] ?? null;

/** The folder of the project whose journal `path` is, or is in; null for the vault's own and for anything else. */
export const journalOf = (path: string | null | undefined): string | null => /^projects\/([^/]+)\/journal(?=\/|$)/.exec(path ?? "")?.[1] ?? null;

/** The page of a day, whether or not it is there yet: in the vault's journal, or in that of the project in the folder `project`. */
export const journalPath = (day: string, project: string | null = null): string => `${project === null ? "" : `projects/${project}/`}journal/${day.slice(0, 4)}/${day}.md`;

/** A journal on today, whatever day that is by then. */
export const journalPlace = (project: string | null = null): Place => (project === null ? { view: "journal" } : { view: "journal", path: `projects/${project}/journal` });

/** The day a journal place shows: its page's day, or today. */
export const dayOfPath = (path: string | undefined, today: string): string => path?.match(/(\d{4}-\d{2}-\d{2})\.md$/)?.[1] ?? today;

/** The page a journal place shows, whether or not it is there yet. */
export const pageOfPlace = ({ path }: Pick<Place, "path">, today: string): string => (journalDayOf(path) === null ? journalPath(dayOfPath(path, today), journalOf(path)) : path!);
