import { useState } from "react";

import { Modal } from "../../../ui/Modal";
import { insertKept } from "./keep-acts";
import { KeptSlides } from "./KeptSlides";
import type { SlideRef } from "./slide-ref";

/** Insert, Kept slide…: the kept slides over an editor; the ones chosen go after the slide `after`. */
export function InsertKept({ path, after, onClose }: { path: string; after: string; onClose(): void }) {
  const [busy, setBusy] = useState(false);
  const insert = async (refs: SlideRef[]) => {
    if (busy) return;
    setBusy(true);
    if (await insertKept(refs, path, after)) onClose();
    else setBusy(false);
  };
  return (
    <Modal label="Insert a kept slide" onClose={onClose} className="flex h-[min(720px,86vh)] w-[min(960px,94vw)] flex-col p-5">
      <div aria-busy={busy} className="min-h-0 flex-1 overflow-auto">
        <KeptSlides onPick={(refs) => void insert(refs)} />
      </div>
    </Modal>
  );
}
