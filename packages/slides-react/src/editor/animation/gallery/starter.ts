// The program "Write it myself" begins with: short, running, and with one of each thing a person needs next.

import type { AnimationHost } from "../../animation-host.ts";

const CODE = `// Make things, then say what happens to them, in order.
title("My animation");
const ball = circle({ r: 60, x: 300, y: 280, label: "A" });
play(create(ball));

step("It moves");
play(ball.to({ x: 660, color: "accent2" }));

step("It grows");
play(ball.to({ r: 110 }));
`;

/** The text of a new animation, with its picture and steps when the program could be drawn here. */
export async function starterText(animations: AnimationHost): Promise<string> {
  const { readAnimation, stillOf, writeAnimation } = await import("@kasten-slides/animation");
  const plain = writeAnimation({ settings: { title: "My animation", width: 960, height: 540 }, code: CODE });
  try {
    await animations.ready?.();
    const file = readAnimation(plain);
    const { still, settings } = await stillOf(file);
    return writeAnimation({ settings: { ...file.settings, ...settings }, code: CODE, still });
  } catch {
    // It is kept without its picture; the code editor draws it when the program runs there.
    return plain;
  }
}
