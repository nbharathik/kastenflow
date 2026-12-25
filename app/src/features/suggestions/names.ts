// Who suggests something, as the page says it.

import { clientWords } from "../smart/words";

/** "Claude Code" for `claude-code`; a change made outside the app by nobody it knows comes from another program. */
export const nameOf = (client: string): string => (client === "outside" ? "Another program" : clientWords(client));
