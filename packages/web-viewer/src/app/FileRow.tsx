// One line of a list for a file that is no note: its name and what it is.

import type { FileInfo } from "../core/files";
import { useSession } from "./context";
import { FILE_WORDS } from "./page/Embed";
import { FILE_ICONS } from "./page/PageView";
import { Icon, Row } from "./parts";

/** Kinds that only KastenFlow opens; any other file can be saved and opened with the phone's own apps. */
export const OWN_KINDS: ReadonlySet<string> = new Set(["deck", "board", "diagram", "database", "latex"]);

export function FileRow({ file, place = false }: { file: FileInfo; /** Say where it lies. */ place?: boolean }) {
  const where = useSession((s) => (place ? s.vault.placeOfFile(file) : ""));
  return (
    <Row
      to={{ at: "file", id: file.path }}
      icon={<Icon name={FILE_ICONS[file.kind]} className="soft" />}
      title={file.title}
      under={file.kind === "deck" ? FILE_WORDS.deck : OWN_KINDS.has(file.kind) ? `${FILE_WORDS[file.kind]}, on your computer` : file.kind === "pdf" ? FILE_WORDS.pdf : undefined}
      side={where || undefined}
    />
  );
}
