// Lists as word processors put them on the clipboard: Word writes a paragraph
// per item and says the level in its style, Word on the web a list per item.
// Both become one list with its levels, which the page can read.

interface Item {
  el: HTMLElement;
  /** From 1. */
  level: number;
  ordered: boolean;
  start: number;
  content: Node[];
}

const styleOf = (el: Element) => el.getAttribute("style") ?? "";

/** The first number of an ordered list, from the mark Word drew: `3.`, `c)`, `iv.`; null for a bullet. */
function numberOf(mark: string): number | null {
  const found = /^\(?(\d+|[a-z]{1,5})[.)]?$/i.exec(mark.trim());
  // Word's round bullet in the Courier font is the letter o.
  if (!found || mark.trim() === "o" || mark.trim() === "§") return null;
  return /^\d/.test(found[1]!) ? Number(found[1]) : 1;
}

function wordItem(el: HTMLElement): Item | null {
  const style = styleOf(el);
  const level = /mso-list:\s*l\d+\s+level(\d+)/i.exec(style);
  if (!level) return null;
  const mark = [...el.querySelectorAll("span")].find((span) => /mso-list:\s*ignore/i.test(styleOf(span)));
  const start = numberOf((mark?.textContent ?? "").replace(/\u00a0/g, " "));
  mark?.remove();
  return { el, level: Number(level[1]), ordered: start !== null, start: start ?? 1, content: [...el.childNodes] };
}

function webItem(wrapper: HTMLElement): Item | null {
  const lists = wrapper.querySelectorAll("ul, ol");
  const li = wrapper.querySelector("li");
  if (lists.length !== 1 || !li || wrapper.querySelectorAll("li").length !== 1) return null;
  const level = Number(li.dataset.ariaLevel ?? li.getAttribute("aria-level") ?? 1) || 1;
  return { el: wrapper, level, ordered: lists[0]!.tagName === "OL", start: Number(lists[0]!.getAttribute("start") ?? 1) || 1, content: [...li.childNodes] };
}

/** Puts `items`, which stand side by side, in the place of the first, as one list. */
function build(doc: Document, items: Item[]): void {
  const listFor = (item: Item) => {
    const list = doc.createElement(item.ordered ? "ol" : "ul");
    if (item.ordered && item.start !== 1) list.setAttribute("start", String(item.start));
    return list;
  };
  const open: { list: HTMLElement; level: number; ordered: boolean }[] = [];
  for (const item of items) {
    while (open.length > 1 && open[open.length - 1]!.level > item.level) open.pop();
    let last = open[open.length - 1];
    if (!last || (last.level < item.level && last.list.lastElementChild) || last.ordered !== item.ordered) {
      const list = listFor(item);
      if (last && last.level < item.level) last.list.lastElementChild!.append(list);
      else if (last) {
        last.list.after(list);
        open.pop();
      } else items[0]!.el.before(list);
      last = { list, level: item.level, ordered: item.ordered };
      open.push(last);
    }
    const li = doc.createElement("li");
    li.append(...item.content);
    last.list.append(li);
  }
  for (const item of items) item.el.remove();
}

/** Turns the lists of Word, and of Word on the web, into lists. */
export function officeLists(body: HTMLElement): void {
  const doc = body.ownerDocument;
  const all = [
    ...[...body.querySelectorAll<HTMLElement>("p, h1, h2, h3, h4, h5, h6, div")].filter((el) => /mso-list:\s*l\d/i.test(styleOf(el))).map(wordItem),
    ...[...body.querySelectorAll<HTMLElement>(".ListContainerWrapper")].map(webItem),
  ].filter((item): item is Item => item !== null);
  let run: Item[] = [];
  for (const item of all) {
    const last = run[run.length - 1];
    if (last && last.el.nextElementSibling !== item.el) {
      build(doc, run);
      run = [];
    }
    run.push(item);
  }
  if (run.length > 0) build(doc, run);
}
