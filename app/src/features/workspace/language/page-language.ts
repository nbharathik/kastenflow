// What a page says of its language, for the row "Language" in its menu.

import { languageName } from "../../export/language";
import { pageFor } from "../page/open-page";
import { usePageLayouts } from "../page/page-layout";
import { useVaultLanguage } from "./vault-language";

/** What the row "Language" of the page at `path` shows, or undefined while the page is not open. */
export function usePageLanguage(path: string): { own: string | null; said: string } | undefined {
  // Looked up as the layouts change: a page that opens is there a moment after its menu.
  const layout = usePageLayouts((s) => {
    const session = pageFor(path);
    return session && s.of.get(session);
  });
  const vault = useVaultLanguage();
  if (!layout) return undefined;
  const shown = layout.language ?? vault;
  return { own: layout.language ?? null, said: shown ? languageName(shown) : "Not set" };
}
