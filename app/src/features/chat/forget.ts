// Another vault was opened: its window must not show the chats of the one
// before. The window says so here without loading the chat, which has nothing
// to forget until it is loaded.

let forget: (() => void) | null = null;

/** Called by the chat's store as it loads: how it lets go of its threads. */
export function onForgetChats(run: () => void): void {
  forget = run;
}

export const forgetChats = (): void => forget?.();
