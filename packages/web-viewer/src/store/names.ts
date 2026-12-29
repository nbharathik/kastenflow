// The names of everything the viewer keeps in the browser. The site it lies
// on may hold other pages, so every name is its own.

export const DATABASES = {
  /** The notes, what is known of them, the search index and pictures. */
  notes: "kasten-viewer-notes",
  /** The token, the settings, the draft and what waits to be sent. */
  own: "kasten-viewer-own",
  /** What another app shared, until the page takes it. */
  shared: "kasten-viewer-shared",
} as const;

/** The start of the name of every cache of the page's own files. */
export const CACHE = "kasten-viewer-page-";
