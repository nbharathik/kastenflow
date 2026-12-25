// Simple (Markdown) tables: the plugins to `.use`, and what the block menu and
// the editor's set-up need from the rest.

import { keepAlign } from "./keep-align";
import { tableKeys } from "./keys";
import { cellSchemas } from "./schema";
import { tableSum } from "./sum";
import { tableView } from "./view";

export const tables = [cellSchemas, tableView, tableSum, tableKeys, keepAlign].flat();

export { setTableLinks, tableMenuItems } from "./menu";
