// "Language" in a page's menu: what the page is written in, kept as `language` in its frontmatter when a person picks one.

import { languageName } from "../../export/language";
import { pageFor } from "../page/open-page";
import { setLayout, usePageLayouts } from "../page/page-layout";
import { useWorkspace } from "../store";
import { LanguagePicker } from "./LanguagePicker";
import { usePageLanguage } from "./page-language";
import { useVaultLanguage } from "./vault-language";

function PageLanguage({ path, onClose }: { path: string; onClose: () => void }) {
  const session = pageFor(path);
  const own = usePageLanguage(path)?.own ?? null;
  const vault = useVaultLanguage();
  if (!session) return null;
  const set = (language: string | null) => {
    setLayout(session, "language", language);
    return true;
  };
  return (
    <LanguagePicker
      label="Language of this page"
      value={own}
      none={{ label: "Same as the vault", detail: vault ? languageName(vault) : "Not set" }}
      onClose={onClose}
      onPick={(language) => {
        const { toast } = useWorkspace.getState();
        const now = () => usePageLayouts.getState().of.get(session)?.language ?? null;
        set(language);
        toast(language ? `This page is in ${languageName(language)}` : "This page is in the vault's language", {
          label: "Undo",
          run: () => set(own),
          fits: () => now() === language,
          again: () => set(language),
          fitsAgain: () => now() === own,
        });
      }}
    />
  );
}

export default PageLanguage;
