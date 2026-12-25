// pdf.js for the reader, loaded with the first PDF opened: its code is big
// and many sessions never need it. Parsing runs in pdf.js's worker, off the
// window's thread. Scripts inside a PDF never run: pdf.js runs them only in
// its full viewer, which Kasten does not use.

import type { PDFDocumentProxy } from "pdfjs-dist";

type PdfJs = typeof import("pdfjs-dist");

let loading: Promise<PdfJs> | null = null;

/** pdf.js's legacy build: the same code with the newest JavaScript (such as
 * `Map.getOrInsertComputed`) filled in, which system webviews may lack. */
export function pdfjs(): Promise<PdfJs> {
  loading ??= Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs") as Promise<PdfJs>, import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return loading;
}

/** Asks for a PDF's password; `wrong` when the one just given was not right. */
export type AskPassword = (wrong: boolean) => Promise<string>;

export interface OpenOptions {
  /** What the PDF is known by, so that a password given once opens it again. */
  path?: string;
  /** Without it, a PDF that needs a password does not open. */
  ask?: AskPassword;
  /** Gives up opening it, as when its tab is closed while the password is asked for. */
  signal?: AbortSignal;
}

/** Passwords given since the app started, by path. They are never written down. */
const passwords = new Map<string, string>();

/** Opens a PDF from its bytes. pdf.js hands the buffer to its worker, so it
 * gets a copy and the caller's bytes stay usable. */
export async function openPdf(bytes: Uint8Array, { path, ask, signal }: OpenOptions = {}): Promise<PDFDocumentProxy> {
  const [lib, { AppDataFiles }] = await Promise.all([pdfjs(), import("./data-files")]);
  const known = path === undefined ? undefined : passwords.get(path);
  const task = lib.getDocument({
    data: bytes.slice(),
    verbosity: 0,
    ...(known === undefined ? {} : { password: known }),
    BinaryDataFactory: AppDataFiles,
    useWorkerFetch: false,
    // The factory finds them by name; pdf.js only asks when it has been given a place.
    cMapUrl: "app:/",
    standardFontDataUrl: "app:/",
    wasmUrl: "app:/",
  });
  signal?.addEventListener("abort", () => void task.destroy(), { once: true });
  let given: string | null = null;
  if (ask)
    task.onPassword = (answer: (password: string) => void, reason: number) => {
      void ask(reason === lib.PasswordResponses.INCORRECT_PASSWORD).then((password) => {
        given = password;
        answer(password);
      });
    };
  try {
    const doc = await task.promise;
    if (path !== undefined && given !== null) passwords.set(path, given);
    return doc;
  } catch (err) {
    // A file that does not open leaves nothing behind in the worker.
    void task.destroy();
    if (err instanceof Error && err.name === "PasswordException") throw new Error("it needs a password. Open it to type the password first", { cause: err });
    if (err instanceof Error && err.name === "InvalidPDFException") throw new Error("the file is damaged, or is not a PDF", { cause: err });
    throw err;
  }
}
