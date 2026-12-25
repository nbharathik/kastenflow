// Views in a page: a fixed list of pages shown as a list, table, gallery or
// board. One list for the editor to `.use`, after toggles, callouts and columns,
// so that each of those holds its blocks already when a view is looked for.

import { pagesViewSchema } from "./node";
import { remarkPagesView } from "./remark";
import { pagesViewKeys, pagesViewView } from "./view";

export const pagesViews = [remarkPagesView, pagesViewSchema, pagesViewView, pagesViewKeys].flat();
