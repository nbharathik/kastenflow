/** What our remark plugins use of the processor they run in. It owns the contents of the extension lists. */
export interface RemarkProcessor {
  parse(text: string): unknown;
  runSync(tree: unknown, file: string): unknown;
  data(): {
    micromarkExtensions?: unknown[];
    fromMarkdownExtensions?: unknown[];
    toMarkdownExtensions?: unknown[];
  };
}
