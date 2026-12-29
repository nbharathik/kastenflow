// How the text of a page looks: which font, how large, and where its line runs. Asked of the browser once for each look.

import { cssOf, faded, paintOf } from "./colour";
import { familiesOf, type Cut, type Fonts } from "./fonts";
import type { Pace } from "./pause";
import type { Look } from "./text";

export class Looks {
  private looks = new Map<string, Look>();
  private rises = new Map<string, { rise: number; tall: number }>();
  private view: Window;

  constructor(
    private readonly page: Document,
    private readonly fonts: Fonts,
    private readonly pace: Pace,
  ) {
    this.view = page.defaultView!;
  }

  /** How the text in `el` looks. */
  of(el: Element, alpha: number): Look {
    const s = this.view.getComputedStyle(el);
    const font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const spacing = Number.parseFloat(s.letterSpacing) || 0;
    const key = `${font}|${spacing}`;
    const paint = faded(paintOf(s.color), alpha);
    const whole = `${key}|${paint.join()}`;
    let look = this.looks.get(whole);
    if (!look) {
      const { rise, tall } = this.rises.get(font)!;
      look = { key, font, size: Number.parseFloat(s.fontSize), chain: this.fonts.chain(s.fontFamily, Number(s.fontWeight), s.fontStyle !== "normal"), spacing, paint, colour: cssOf(paint), rise, tall };
      this.looks.set(whole, look);
    }
    return look;
  }

  /** Which cuts of which fonts the text under `root` is set in, and for which characters. */
  async needs(root: HTMLElement): Promise<{ cut: Cut; text: Set<string> }[]> {
    const found = new Map<string, { cut: Cut; text: Set<string> }>();
    const walker = this.page.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node as Text).data;
      if (!text.trim() || !node.parentElement || node.parentElement.closest(".katex-mathml")) continue;
      const s = this.view.getComputedStyle(node.parentElement);
      const key = `${s.fontFamily}|${s.fontWeight}|${s.fontStyle}`;
      let need = found.get(key);
      if (!need) found.set(key, (need = { cut: { family: familiesOf(s.fontFamily)[0]!, weight: Number(s.fontWeight), italic: s.fontStyle !== "normal" }, text: new Set(" 0123456789.") }));
      for (const c of text.normalize("NFC")) need.text.add(c);
      await this.pace.step();
    }
    return [...found.values()];
  }

  /** Measures where the line of each font runs in a word's box, all at once: every change to the page lays it out again. */
  measure(root: HTMLElement): void {
    const host = this.page.createElement("div");
    host.style.cssText = "position:absolute;left:0;top:0;white-space:nowrap;line-height:normal";
    const probes: { key: string; text: Text; mark: HTMLElement }[] = [];
    const seen = new Set<string>();
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (!Array.from(el.childNodes).some((node) => node.nodeType === Node.TEXT_NODE) && el.tagName !== "LI") continue;
      const s = this.view.getComputedStyle(el);
      const key = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      if (this.rises.has(key) || seen.has(key)) continue;
      seen.add(key);
      const span = this.page.createElement("div");
      span.style.font = key;
      const mark = this.page.createElement("span");
      mark.style.cssText = "display:inline-block;width:1px;height:0";
      const text = this.page.createTextNode("x");
      span.append(text, mark);
      host.append(span);
      probes.push({ key, text, mark });
    }
    if (probes.length === 0) return;
    this.page.body.append(host);
    const range = this.page.createRange();
    for (const { key, text, mark } of probes) {
      range.selectNodeContents(text);
      const box = range.getBoundingClientRect();
      this.rises.set(key, { rise: mark.getBoundingClientRect().bottom - box.top, tall: box.height });
    }
    host.remove();
  }
}
