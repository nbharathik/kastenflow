// A PDF on the web, kept in one step: the app fetches it into sources/, it
// opens in the reader, and its paper is offered to the references. Loaded when
// first asked for.

import { useWorkspace } from "../workspace/store";
import { useSources } from "./store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Fetches the PDF at `url`, opens it and offers its paper; `title` is what the tab it was seen in was called. Throws what the app says when it does not come. */
export async function fetchPdf(url: string, title?: string): Promise<{ path: string }> {
  const { client, go, toast } = useWorkspace.getState();
  if (!client) throw new Error("No vault is open");
  const { path, already } = await client.fetchSource(url, title);
  void useSources.getState().loadList();
  go({ view: "highlights", path }, "tab");
  if (already) toast("This PDF was already kept");
  else void import("./pdf-offer").then((offer) => offer.offerPaper(path));
  return { path };
}

/** `fetchPdf` for a button: says why when it does not come, with a way to try again. */
export async function keepPdf(url: string, title?: string): Promise<void> {
  const { toast } = useWorkspace.getState();
  try {
    await fetchPdf(url, title);
  } catch (err) {
    toast(`The PDF was not kept: ${message(err)}`, { failed: true, again: () => keepPdf(url, title) });
  }
}
