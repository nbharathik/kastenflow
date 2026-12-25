// The question before many pages, or a project, go to the trash.

import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { counted } from "../../library/bulk";
import { ProjectsTake } from "../../projects/trash/ProjectsTake";

export function TrashQuestion({ paths, noun, onConfirm, onClose }: { paths: readonly string[]; noun: string; onConfirm(): void; onClose(): void }) {
  return (
    <ConfirmDialog title={`Move ${counted(paths, noun)} to the trash?`} confirm="Move to trash" danger alert onConfirm={onConfirm} onClose={onClose}>
      <ProjectsTake paths={paths} />
      <p>They go to the vault's .trash folder with their sub-pages, and each one can come back from Trash.</p>
    </ConfirmDialog>
  );
}
