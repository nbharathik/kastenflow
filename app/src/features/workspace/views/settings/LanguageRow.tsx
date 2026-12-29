// The vault's own language, for the pages that name none.

import { lazy, Suspense, useState } from "react";

import { Button } from "../../../../ui/Button";
import { languageName } from "../../../export/language";
import { setVaultLanguage, useVaultLanguage } from "../../language/vault-language";
import { useWorkspace } from "../../store";
import { resetOf, Row } from "./parts";

const LanguagePicker = lazy(() => import("../../language/LanguagePicker").then((m) => ({ default: m.LanguagePicker })));

export function LanguageRow() {
  const client = useWorkspace((s) => s.client);
  const language = useVaultLanguage();
  const [picking, setPicking] = useState(false);
  const choose = (next: string | null) => {
    if (client) setVaultLanguage(client, next).catch((err: unknown) => useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed"));
  };
  return (
    <Row id="pages.language" {...resetOf(language ?? "", "", () => choose(null))}>
      <Button size="sm" aria-haspopup="dialog" onClick={() => setPicking(true)}>
        {language ? languageName(language) : "Not set"}
      </Button>
      {picking && (
        <Suspense fallback={null}>
          <LanguagePicker label="Language of this vault" value={language} none={{ label: "Not set", detail: "Each page names its own" }} onPick={choose} onClose={() => setPicking(false)} />
        </Suspense>
      )}
    </Row>
  );
}
