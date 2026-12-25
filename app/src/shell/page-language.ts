// The page menu's "Language": which language the page is written in, for the
// voice that reads it out and the spelling check. A page says nothing until
// somebody picks one; then its frontmatter has `language: da`.

import { languagesWith } from "@kasten-slides/react/languages";

import type { ReactNode } from "react";

import { pageFor } from "../features/workspace/page/open-page";
import { LANGUAGE, setLayout } from "../features/workspace/page/page-layout";
import type { MenuEntry } from "./menu-types";

/** The row with every language under it, `now` marked; none for a page that is not open. */
export function languageRows(path: string, now: string | null | undefined, icon: ReactNode): MenuEntry[] {
  if (now === undefined) return [];
  const choose = (code: string | null) => {
    const session = pageFor(path);
    if (session) setLayout(session, LANGUAGE, code);
  };
  const row = (code: string | null, label: string, hint?: string): MenuEntry => ({ label, ...(hint ? { hint } : {}), checked: now === code, onSelect: () => choose(code) });
  return [
    {
      label: "Language",
      icon,
      submenu: [row(null, "Not said"), "divider", ...languagesWith(now).map((l) => row(l.code, l.name, l.english === l.name ? undefined : l.english))],
    },
  ];
}
