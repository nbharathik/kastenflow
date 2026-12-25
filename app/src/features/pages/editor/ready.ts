// Whether a page editor is ready, for those that must not load the editor's
// code to ask (the window's frame, a page's session). The pool answers once
// its code is there.

type Readiness = () => Promise<void> | null;

let readiness: Readiness = () => null;

export const setReadiness = (answer: Readiness): void => void (readiness = answer);

/** Null when a page can be drawn at once (or nothing is known yet), else what settles when it can. */
export const editorSoon = (): Promise<void> | null => readiness();
