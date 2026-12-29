// A line being typed, as a program at a terminal reads it: letters show as
// they come, Backspace takes one back, Enter hands the line over.

const BACKSPACE = "\u007f";
const ESC = "\u001b";
/** Arrows, the marks around pasted text and the like, which do nothing here. */
const KEYS = new RegExp(`${ESC}(?:\\[[0-9;?]*[A-Za-z~]|O.|\r)`, "g");

export class Line {
  text = "";

  constructor(
    private readonly print: (text: string) => void,
    private readonly enter: (line: string) => void,
    private readonly interrupt: () => void,
  ) {}

  typed(data: string): void {
    for (const char of data.replace(KEYS, "")) this.one(char);
  }

  private one(char: string): void {
    if (char === "\r") {
      const line = this.text;
      this.text = "";
      this.enter(line);
    } else if (char === "\u0003") {
      this.text = "";
      this.interrupt();
    } else if (char === BACKSPACE) {
      if (this.text) this.print("\b \b");
      this.text = this.text.slice(0, -1);
    } else if (char >= " ") {
      this.text += char;
      this.print(char);
    }
  }
}
