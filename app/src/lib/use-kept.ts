// What a view keeps while its tab is only hidden, and frees when it is
// closed (undo, unsaved work, an open file). The hook lives with the slide
// editor, which needs it too and never imports from here.

export { useGone, useKept, useNews } from "@kasten-slides/react/use-kept";
