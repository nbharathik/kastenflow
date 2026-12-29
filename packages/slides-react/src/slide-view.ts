// A slide drawn, and nothing else: for the small pictures of decks in lists, which must not load the editor or the show.

export { SlideView } from "./render/SlideView.tsx";
// How long a talk takes: by its last rehearsal, or else by its notes.
export { aboutHowLong } from "./present/talk-pace.ts";
export { lastRunFor, revisionOf } from "./present/rehearsal.ts";
