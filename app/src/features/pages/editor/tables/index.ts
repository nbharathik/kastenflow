// Simple (Markdown) tables: the plugins to `.use`, and what the block menu and
// the editor's set-up need from the rest.

import { keepAlign } from "./keep-align";
import { tableKeys } from "./keys";
import { cellSchemas } from "./schema";

export const tables = [cellSchemas, tableKeys, keepAlign].flat();

export { setTableLinks, tableMenuItems } from "./menu";
