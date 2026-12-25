// The page's menu is code of its own: the window draws without it, and it is
// fetched with the first page. Until it is there the menu has the row's own
// actions, and it fills in where it stands, open or not.

import { useEffect, useState } from "react";

type PageMenu = typeof import("./page-menu");

let loaded: PageMenu | null = null;
let loading: Promise<PageMenu> | null = null;

/** Fetches the menu, once; a fetch that failed is tried again with the next page. */
export function loadPageMenu(): Promise<PageMenu> {
  loading ??= import("./page-menu").then(
    (menu) => (loaded = menu),
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** The menu's code, for a page that is shown (`wanted`), or null until it is there. */
export function usePageMenu(wanted: boolean): PageMenu | null {
  const [menu, setMenu] = useState(loaded);
  useEffect(() => {
    if (!wanted || menu) return;
    let on = true;
    // Without it the row's own actions stay in the menu, and the next page asks again.
    loadPageMenu().then((got) => on && setMenu(got), () => {});
    return () => void (on = false);
  }, [wanted, menu]);
  return menu;
}
