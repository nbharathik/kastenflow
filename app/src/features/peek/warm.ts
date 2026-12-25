// Getting the likely next pages ready while a peek is open.

import { readAhead } from "../workspace/page/read-ahead";
import { openKind } from "../workspace/open-kind";

/** Reads a page ahead; a whiteboard or a PDF is read when it is opened. */
export const warmPage = (path: string): Promise<unknown> | null => (openKind(path) === "page" ? readAhead(path) : null);
