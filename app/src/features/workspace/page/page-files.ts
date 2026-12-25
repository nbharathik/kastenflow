// A page's files: what is pasted or dropped into it is kept in the vault's
// assets/ folder by the core and linked relative to the page; the pictures
// it links to are shown through the asset protocol.

import { keepFile, relativeLink, resolveLink } from "../../../lib/vault/assets";
import { fileUrl } from "../../../lib/vault/file-url";
import type { VaultClient } from "../../../lib/vault/types";
import type { FileProvider } from "../../pages/editor/files";
import { useWorkspace } from "../store";

/** Files for the page at `notePath()`, read each time: a rename moves it. */
export function pageFiles(client: VaultClient, notePath: () => string, now: () => Date = () => new Date()): FileProvider {
  return {
    async save(file) {
      try {
        const path = await keepFile(client, file, now());
        return relativeLink(notePath(), path);
      } catch (err) {
        useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
        throw err;
      }
    },
    url(src) {
      const path = resolveLink(notePath(), src);
      return (path && fileUrl(path)) || src;
    },
    path: (src) => resolveLink(notePath(), src),
    link: (path) => relativeLink(notePath(), path),
    async keepWeb(address) {
      const { path } = await client.fetchPicture(address);
      return relativeLink(notePath(), path);
    },
    late(links) {
      const path = notePath();
      const [what, are] = links.length === 1 ? ["The file you added", "is"] : [`The ${links.length} files you added`, "are"];
      const { toast, openPath } = useWorkspace.getState();
      client.append(path, links.join("\n\n")).then(
        (note) => toast(`${what} to “${note.meta.title}” ${are} at the end of the page, as it was closed while saving them`, { label: "Open", run: () => openPath(note.meta.path) }),
        (err: unknown) => toast(`${what} ${are} in the vault’s assets folder but could not be linked: ${err instanceof Error ? err.message : String(err)}`, "failed"),
      );
    },
  };
}
