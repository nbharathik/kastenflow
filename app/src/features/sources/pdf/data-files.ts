// What pdf.js needs beside its code for some PDFs: the character maps of
// Chinese, Japanese and Korean fonts, without which their words cannot be
// drawn or read, the decoders of pictures in scanned pages, and the usual
// fonts a PDF may name without bringing them. They come with the app, and
// each is read only when a PDF asks for it.

const FILES: Record<string, string> = {
  ...import.meta.glob<string>("/node_modules/pdfjs-dist/cmaps/*.bcmap", { query: "?url&no-inline", import: "default", eager: true }),
  ...import.meta.glob<string>("/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm", { query: "?url&no-inline", import: "default", eager: true }),
  ...import.meta.glob<string>("/node_modules/pdfjs-dist/standard_fonts/Foxit*.pfb", { query: "?url&no-inline", import: "default", eager: true }),
};

const byName = new Map(Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1), url]));

/** pdf.js asks it for a file by name. */
export class AppDataFiles {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = byName.get(filename);
    if (!url) throw new Error(`The app has no ${filename}`);
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${filename} could not be read`);
    return new Uint8Array(await answer.arrayBuffer());
  }
}
