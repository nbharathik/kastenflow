// Chats belong to the vault they were started in: with another vault they are
// forgotten here. The chat's code loads later than the window, and says for
// itself what there is to forget; before that, there is nothing.

let forget: (() => void) | null = null;

/** What the chat does when another vault is opened. */
export const onOtherVault = (run: () => void): void => {
  forget = run;
};

export const forgetChats = (): void => forget?.();
