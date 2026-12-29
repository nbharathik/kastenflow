import { describe, expect, it } from "vitest";

import { citationText, loadsBibliography, referenceList } from "./cite-insert";

describe("citationText", () => {
  it("writes the whole command in plain text", () => {
    expect(citationText("As shown by ", ".", "knuth84")).toBe("\\cite{knuth84}");
    expect(citationText("", "", "a:b")).toBe("\\cite{a:b}");
  });

  it("adds only the key inside the braces of a citation", () => {
    expect(citationText("see \\cite{", "}", "k")).toBe("k");
    expect(citationText("see \\cite{a", "}", "k")).toBe(",k");
    expect(citationText("see \\cite{a,", "}", "k")).toBe("k");
    expect(citationText("see \\cite{a, ", "}", "k")).toBe("k");
    expect(citationText("\\citep[p. 3]{a", "} more", "k")).toBe(",k");
    expect(citationText("\\textcite*{", "}", "k")).toBe("k");
  });

  it("puts a comma after the key when more keys follow it", () => {
    expect(citationText("\\cite{a,", "b}", "k")).toBe("k,");
    expect(citationText("\\cite{", "b}", "k")).toBe("k,");
    expect(citationText("\\cite{a,", ",b}", "k")).toBe("k");
  });

  it("does not mistake other braces for a citation", () => {
    expect(citationText("\\label{", "}", "k")).toBe("\\cite{k}");
    expect(citationText("\\cite{a} and {", "}", "k")).toBe("\\cite{k}");
    expect(citationText("\\cite{a", "", "k")).toBe("\\cite{k}");
  });
});

describe("referenceList", () => {
  const main = "\\documentclass{article}\n\\begin{document}\nHi\n\\end{document}\n";

  it("goes before the end of a main file that shows no references", () => {
    const list = referenceList(main)!;
    const text = main.slice(0, list.at) + list.insert + main.slice(list.at);
    expect(text).toBe("\\documentclass{article}\n\\begin{document}\nHi\n\n\\bibliographystyle{plain}\n\\bibliography{references}\n\\end{document}\n");
    expect(loadsBibliography(text)).toBe(true);
    expect(referenceList(text)).toBeNull();
  });

  it("stands in a frame on slides", () => {
    expect(referenceList(main.replace("article", "beamer"))!.insert).toContain("\\begin{frame}[allowframebreaks]{References}");
  });

  it("is left to the person in a chapter, and in a document made of several files", () => {
    expect(referenceList("\\chapter{One}\n")).toBeNull();
    expect(referenceList(main.replace("Hi", "\\input{end}"))).toBeNull();
    expect(referenceList(main.replace("Hi", "% \\bibliography{old}"))).not.toBeNull();
  });
});
