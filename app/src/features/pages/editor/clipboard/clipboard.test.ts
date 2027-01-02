import { AllSelection, TextSelection, type Selection } from "@milkdown/kit/prose/state";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();
// jsdom has no ClipboardEvent, which the editor's upload step asks for.
beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));
afterAll(() => void vi.unstubAllGlobals());

const CARET = "\u2038";

/** The page after pasting at the `^` in `page`. */
function paste(page: string, data: { html?: string; text?: string; vscode?: string; plain?: boolean }): string {
  editor.open(`${page.replace("^", CARET)}\n`);
  const at = findText(editor.doc, CARET);
  const { view } = editor;
  view.dispatch(view.state.tr.delete(at, at + 1));
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
  const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
  const types: Record<string, string | undefined> = { "text/html": data.html, "text/plain": data.text, "vscode-editor-data": data.vscode };
  Object.assign(event, { clipboardData: { files: [], getData: (type: string) => types[type] ?? "" } });
  const { input } = view as unknown as { input: { shiftKey: boolean } };
  input.shiftKey = data.plain === true;
  view.dom.dispatchEvent(event);
  input.shiftKey = false;
  expect(event.defaultPrevented).toBe(true);
  return editor.save().trimEnd();
}

describe("pasting text", () => {
  it("reads it as Markdown, and what is no paragraph stands on its own", () => {
    expect(paste("one ^two", { text: "**b** and" })).toBe("one **b** andtwo");
    expect(paste("one^", { text: "> [!warning]- Note\n> body" })).toBe("one\n\n> [!warning]- Note\n> body");
    expect(paste("one^", { text: "- [x] done\n- [ ] open\n  - under" })).toBe("one\n\n- [x] done\n- [ ] open\n  - under");
    expect(paste("^", { text: "# T\n\ntext\n\n- a\n- b" })).toBe("# T\n\ntext\n\n- a\n- b");
    expect(paste("one ^two", { text: "a\n\nb" })).toBe("one a\n\nbtwo");
  });

  it("puts the items of a list beside the item it is pasted in", () => {
    expect(paste("- one\n- ^\n- four", { text: "- two\n- three" })).toBe("- one\n- two\n- three\n- four");
    expect(paste("- one^\n- four", { text: "- two\n- three" })).toBe("- one\n- two\n- three\n- four");
    expect(paste("- one^ and\n- four", { text: "- two\n- three" })).toBe("- one\n- two\n- three\n- and\n- four");
  });

  it("makes a table of text lined up with tabs", () => {
    expect(paste("^", { text: "Name\tPrice\nTea\t2\nMilk\t1\n" })).toBe("| Name | Price |\n| --- | --- |\n| Tea | 2 |\n| Milk | 1 |");
    expect(paste("^", { text: "\tone\n\ttwo" })).not.toContain("|");
  });

  it("pastes the words alone with Ctrl+Shift+V", () => {
    expect(paste("^", { text: "**b** and\n- c", html: "<b>b</b>", plain: true })).toBe("\\*\\*b\\*\\* and\\\n\\- c");
  });

  it("is one line in a cell and in a title", () => {
    expect(paste("| a | b |\n| - | - |\n| ^ | c |", { text: "- x\n- y" })).toContain("| x<br>y | c |");
    expect(paste("> [!tip] a^\n> body", { text: "- x\n- y" })).toBe("> [!tip] ax y\n> body");
  });
});

describe("pasting from other apps", () => {
  const html = (text: string, page = "^") => paste(page, { html: text, text: "x" });

  it("keeps ticked and open boxes", () => {
    const boxes = '<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" checked disabled> done</li><li class="task-list-item"><input type="checkbox" disabled> open</li></ul>';
    expect(html(boxes)).toBe("- [x] done\n- [ ] open");
    expect(html(boxes, "one^")).toBe("one\n\n- [x] done\n- [ ] open");
    const docs = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><ul style="list-style:none"><li dir="ltr" role="checkbox" aria-checked="true" aria-level="1"><img src="data:," role="presentation"/><p role="presentation"><span style="font-weight:700">done</span></p></li><li role="checkbox" aria-checked="false" aria-level="1"><img src="data:,"/><p>open</p></li></ul></b>';
    expect(html(docs)).toBe("- [x] **done**\n- [ ] open");
  });

  it("keeps the ticks of boxes said in characters", () => {
    expect(paste("^", { text: "[x] one\n[ ] two" })).toBe("- [x] one\n- [ ] two");
    expect(paste("^", { text: "☑ one\n☐ two\n" })).toBe("- [x] one\n- [ ] two");
    expect(html("<ul><li>[x] one<ul><li>[ ] under</li></ul></li><li>two</li></ul>")).toBe("- [x] one\n  - [ ] under\n- two");
    // Not every line is one: the words stay as they are.
    expect(paste("^", { text: "☑ one\ntwo" })).toBe("☑ one\ntwo");
  });

  it("writes the links of a document plainly", () => {
    expect(html('<p><a href="https://example.com/?a=1&amp;b=2"><span style="text-decoration:underline">link</span></a></p>')).toBe("[link](https://example.com/?a=1&b=2)");
    expect(html('<p><a href="https://example.com/?a=1&amp;amp;b">odd</a></p>')).toBe("[odd](https://example.com/?a=1\\&amp;b)");
  });

  it("reads nested lists of Google Docs", () => {
    expect(html('<b style="font-weight:normal;" id="docs-internal-guid-2"><ul><li aria-level="1"><p>a</p></li><ul><li aria-level="2"><p>b</p></li></ul><li aria-level="1"><p>c</p></li></ul><p>end</p></b>')).toBe("- a\n  - b\n- c\n\nend");
  });

  it("reads the lists of Word", () => {
    const item = (level: number, mark: string, text: string) =>
      `<p class=MsoListParagraphCxSpMiddle style='text-indent:-.25in;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${mark}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
    expect(html(`<html><body><!--StartFragment--><p class=MsoNormal>Intro</p>${item(1, "1.", "one")}${item(2, "·", "under")}${item(2, "o", "more")}${item(1, "2.", "<b>two</b>")}<p class=MsoNormal>End</p><!--EndFragment--></body></html>`)).toBe("Intro\n\n1. one\n   - under\n   - more\n2. **two**\n\nEnd");
    const web = (tag: string, level: number, text: string) => `<div class="ListContainerWrapper"><${tag}><li data-aria-level="${level}"><p>${text}</p></li></${tag}></div>`;
    expect(html(web("ul", 1, "a") + web("ul", 2, "b") + web("ul", 1, "c"))).toBe("- a\n  - b\n- c");
  });

  it("reads tables of spreadsheets, with their gaps and joined cells", () => {
    expect(html("<table><colgroup><col></colgroup><tbody><tr><td>Name</td><td>Price</td></tr><tr><td>Tea</td><td></td></tr><tr><td colspan=2>All<br>of it</td></tr></tbody></table>")).toBe("| Name | Price |\n| --- | --- |\n| Tea |  |\n| All<br>of it |  |");
    expect(html("<table><tr><td><p>only</p><p>a box</p></td></tr></table>")).toBe("only\n\na box");
  });

  it("keeps code and its language", () => {
    expect(html('<div class="highlight highlight-source-js"><pre><span>let</span> a = 1;\nlet b;\n</pre></div>')).toBe("```js\nlet a = 1;\nlet b;\n```");
    expect(html('<pre><code class="language-python hljs">x = 1</code></pre>')).toBe("```python\nx = 1\n```");
    expect(html('<pre><div><span>bash</span><button>Copy code</button></div><code class="language-bash">npm i</code></pre>')).toBe("```bash\nnpm i\n```");
    expect(html('<div style="font-family: Consolas, monospace; white-space: pre;"><div><span>a {</span></div><div><span>  b</span></div></div>')).toBe("```\na {\n  b\n```");
    expect(paste("^", { text: "const a = 1;\nconst b = 2;", vscode: '{"mode":"typescriptreact"}' })).toBe("```tsx\nconst a = 1;\nconst b = 2;\n```");
    expect(paste("see ^", { text: "run", vscode: '{"mode":"typescript"}' })).toBe("see `run`");
  });

  it("reads formulas from web pages", () => {
    const katex = '<span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math></span><span class="katex-html">x2</span></span>';
    expect(html(`<p>so ${katex} it is</p>`)).toBe("so $x^2$ it is");
    expect(html(`<span class="katex-display">${katex}</span>`)).toBe("$$\nx^2\n$$");
  });
});

describe("copying", () => {
  const PAGE = "# T\n\ntext **b** ==m== $x$ and [[Page]]\n\n- [x] done\n  - under\n- [ ] open\n\n$$\ny^2\n$$\n\n> [!tip]- Title **b**\n> body\n\n```js\nlet a;\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n";
  const copied = (selection: Selection = new AllSelection(editor.doc)) => {
    const { view } = editor;
    view.dispatch(view.state.tr.setSelection(selection));
    return view.serializeForClipboard(view.state.selection.content());
  };

  it("gives Markdown, and HTML that a page reads back whole", () => {
    editor.open(PAGE);
    const { dom, text } = copied();
    expect(text).toBe(PAGE.trimEnd());
    const copy = dom.innerHTML;
    expect(copy).toContain('<input type="checkbox" disabled="" checked=""> done');
    expect(copy).toContain(">$x$</span>");
    expect(paste("^", { html: copy, text })).toBe(PAGE.trimEnd().replace("| - | - |", "| --- | --- |"));
  });

  it("gives links to others as the words they show, and to a page as links", () => {
    const page = "see [[Page]], [[Page#Part|my words]], [[sources/paper.pdf]] and [[#view:Today]]";
    editor.open(`${page}\n`);
    const { dom, text } = copied();
    expect(dom.textContent).toBe("see Page, my words, paper.pdf and Today");
    const html = dom.innerHTML;
    expect(paste("^", { html, text })).toBe(page);
  });

  it("gives an animation as the picture it is, without a frame or its program", () => {
    const page = "![A ball](../assets/ball.animation.svg)";
    editor.open(`one\n\n${page}\n\ntwo\n`);
    const { dom, text } = copied();
    expect(text).toBe(`one\n\n${page}\n\ntwo`);
    expect(dom.querySelector("img")?.getAttribute("src")).toBe("../assets/ball.animation.svg");
    expect(dom.querySelectorAll("iframe, script, svg")).toHaveLength(0);
    expect(paste("^", { html: dom.innerHTML, text })).toBe(`one\n\n${page}\n\ntwo`);
  });

  it("keeps the number of a picked item, in the text and pasted back", () => {
    editor.open("1. one\n2. two\n   1. under\n").caret("two");
    editor.press("Escape");
    const { dom, text } = copied(editor.view.state.selection);
    expect(text).toBe("1. two\n   1. under");
    const html = dom.innerHTML;
    expect(paste("last\n\n^", { html, text })).toBe("last\n\n1. two\n   1. under");
    expect(paste("1. a^\n2. b", { html, text })).toBe("1. a\n2. two\n   1. under\n3. b");
  });

  it("gives only the words of a piece of a line", () => {
    editor.open("some **bold** words\n");
    const at = findText(editor.doc, "bold");
    expect(copied(TextSelection.create(editor.doc, at, at + 4)).text).toBe("bold");
  });
});
