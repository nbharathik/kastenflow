// Getting the likely next pages ready while a peek is open.

import { getReady } from "../workspace/page/get-ready";

/** Reads a page ahead, with the code it opens with. It never fails: opening the page says what is wrong with it. */
export const warmPage = (path: string): Promise<void> => getReady(path);
