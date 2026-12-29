// PDFs brought into the vault, dropped on the window or picked with Ctrl+O:
// each is kept in sources/ by the core, and the
// first opens in a reader tab. A PDF imported alone is offered to the
// references (pdf-offer.ts).

import { MAX_PDF_BYTES } from "../../lib/vault/assets";
import { useWorkspace, type OpenHow } from "../workspace/store";
import { useSources } from "./store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export const isPdfFile = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Whether a drag carries a PDF; its items' types are readable while it moves. */
export function carriesPdf(data: DataTransfer | null): boolean {
  return [...(data?.items ?? [])].some((item) => item.kind === "file" && item.type === "application/pdf");
}

/** Imports the PDFs among `files`, names any other file, and opens the first; returns their vault paths. */
export async function importPdfs(files: readonly File[], how: OpenHow = "tab"): Promise<string[]> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return [];
  const kept: string[] = [];
  const refused: string[] = [];
  // What is there already is opened, and said to be; without the list, all count as new.
  const known = new Set((await client.sources().catch(() => [])).map((s) => s.path));
  for (const file of files) {
    try {
      if (!isPdfFile(file)) throw new Error("it is not a PDF");
      // Refused before it is read into memory.
      if (file.size > MAX_PDF_BYTES) throw new Error(`it is over ${MAX_PDF_BYTES / 1024 / 1024} MB`);
      kept.push(await client.importSource(file.name, new Uint8Array(await file.arrayBuffer())));
    } catch (err) {
      // The reason may name the file itself.
      refused.push(`“${file.name}” was not imported: ${message(err).replace(`“${file.name}” `, "it ")}`);
    }
  }
  if (refused.length === 1) toast(refused[0]!, "failed");
  else if (refused.length > 1) toast(`${refused.length} files were not imported`, { failed: true, details: refused.join("\n") });
  if (kept.length > 0) {
    void useSources.getState().loadList();
    useWorkspace.getState().go({ view: "highlights", path: kept[0] }, how);
    const fresh = new Set(kept.filter((path) => !known.has(path))).size;
    if (fresh === 0) toast(kept.length > 1 ? "You have these PDFs already" : "You have this PDF already");
    else if (kept.length > 1) toast(`Imported ${fresh === 1 ? "1 PDF" : `${fresh} PDFs`} into sources/${fresh < kept.length ? `; ${kept.length - fresh} ${kept.length - fresh === 1 ? "was" : "were"} there already` : ""}`);
    // One PDF: offer to add its paper to the references, filled in from the PDF's own words.
    else void import("./pdf-offer").then((offer) => offer.offerPaper(kept[0]!));
  }
  return kept;
}

/** Asks for PDFs to import. */
export function pickPdfs(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/pdf,.pdf";
  input.multiple = true;
  input.addEventListener("change", () => void importPdfs([...(input.files ?? [])]));
  input.click();
}
