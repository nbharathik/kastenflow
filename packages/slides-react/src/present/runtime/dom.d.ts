/** An element with a class, and words in it when they are given. */
export function make(doc: Document, tag: string, className: string, text?: string): HTMLElement;
/** Whether what is typed goes into this element: a field, or a text that can be edited. */
export function typingIn(element: EventTarget | null | undefined): boolean;
