// Simple (Markdown) tables: the plugins to `.use`, and what the block menu and
// the editor's set-up need from the rest.

import { tableKeys } from "./keys";
import { cellSchemas } from "./schema";
import { tableView } from "./table-view";

export const tables = [cellSchemas, tableView, tableKeys].flat();

export { setTableLinks, tableMenuItems } from "./menu";
