// The person's own maths commands, from the vault's `templates/macros.tex`. The page brings the file along; formulas that are already
// drawn hear when it changes. KaTeX reads the commands itself (katex.ts).

let text = "";
const listeners = new Set<() => void>();

export const commandsText = (): string => text;

export function setCommands(next: string): void {
  if (next === text) return;
  text = next;
  for (const listener of [...listeners]) listener();
}

/** Calls `listener` when the commands change; returns how to stop. */
export function onCommands(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const START = /^[ \t]*(?=\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|[gex]?def)(?![A-Za-z]))/m;

/** Each command of the file as a `\gdef`, which KaTeX keeps for the formulas after it, also over a command it has already. */
export function definitions(file: string): string[] {
  const pieces = file.replace(/\r\n?/g, "\n").split(new RegExp(START, "gm")).filter((piece) => piece.startsWith("\\"));
  return pieces.map((piece) =>
    piece
      .replace(/^\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand)\*?\s*(?:\{\s*(\\[A-Za-z]+|\\.)\s*\}|(\\[A-Za-z]+|\\.))\s*(?:\[([0-9])\])?/, (_all, braced: string | undefined, plain: string | undefined, count: string | undefined) => {
        const args = Array.from({ length: Number(count ?? 0) }, (_one, at) => `#${at + 1}`).join("");
        return `\\gdef${braced ?? plain}${args}`;
      })
      .replace(/^\\DeclareMathOperator(\*?)\s*\{\s*(\\[A-Za-z]+)\s*\}\s*(\{[^\n]*\})/, "\\gdef$2{\\operatorname$1$3}")
      .replace(/^\\[ex]?def(?![A-Za-z])/, "\\gdef"),
  );
}
