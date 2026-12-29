import { describe, expect, it } from "vitest";

import { CUT_OFF, NoProgram, programIn, saidBy, titleFrom } from "./parse";

const PROGRAM = 'title("A queue");\nstep("In");\nplay(create(circle()));';

describe("the program in an answer", () => {
  it("is found in a block, with words around it or none", () => {
    for (const answer of [PROGRAM, `\`\`\`js\n${PROGRAM}\n\`\`\``, `Here it is:\r\n\r\n\`\`\`javascript\r\n${PROGRAM.replaceAll("\n", "\r\n")}\r\n\`\`\`\r\nEnjoy.`, `~~~~animation\n${PROGRAM}\n~~~~`]) expect(programIn(answer)).toBe(`${PROGRAM}\n`);
  });

  it("is the longest block when there are several", () => {
    expect(programIn(`\`\`\`js\nstep("a");\n\`\`\`\n\nand\n\n\`\`\`js\n${PROGRAM}\n\`\`\``)).toBe(`${PROGRAM}\n`);
  });

  it("is refused plainly when the answer was cut off", () => {
    expect(() => programIn(`\`\`\`js\n${PROGRAM}`)).toThrow(CUT_OFF);
    expect(() => programIn(PROGRAM, true)).toThrow(CUT_OFF);
  });

  it("is refused when there are only words", () => {
    expect(() => programIn("I cannot draw a pendulum.")).toThrow(NoProgram);
    expect(() => programIn("")).toThrow(NoProgram);
  });
});

describe("what a program says of itself", () => {
  it("reads the title and the description, with escapes and any quotes", () => {
    expect(saidBy(`title('It\\'s "one"');\n  description(\`Two\n lines \\u{1F600}\`)`)).toEqual({ title: `It's "one"`, description: "Two lines 😀" });
  });

  it("leaves out words the program works out, and other calls", () => {
    expect(saidBy('title(`Step ${n}`);\nsubtitle("no");\nx.description("no")')).toEqual({ title: null, description: null });
  });

  it("takes the title from the request when there is none", () => {
    expect(titleFrom("  how a\nqueue works ")).toBe("How a queue works");
    expect(titleFrom("x".repeat(80))).toHaveLength(59);
  });
});
