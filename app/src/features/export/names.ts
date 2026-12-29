// Names for the files an export writes.

/** A name without what a file system refuses, not too long, never empty. */
export function fileStem(title: string, other = "Untitled"): string {
  const printable = [...title].map((c) => (c.charCodeAt(0) < 32 ? " " : c)).join("");
  const clean = printable.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+|[. ]+$/g, "");
  // Windows keeps these names for itself, whatever follows the dot.
  return /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `${clean}_` : clean.slice(0, 80).trim() || other;
}
