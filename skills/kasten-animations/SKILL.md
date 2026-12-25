---
name: kasten-animations
description: Write animations for KastenFlow slides and pages: small JavaScript programs, in the manner of Manim, that people can step through, drag and change live. Use when asked to animate, simulate or explain something in motion, or to make a slide or a page interactive.
---

# Writing an animation

With the KastenFlow tools, `animation` writes and places one in a single call (`make`, with a `page` and `under`, or a `deck` and `slide`), edits it (`change`) and shows it (`look`).

One idea, few things at a time. Write plain JavaScript: no imports, no `async`. The calls fill a timeline that can be drawn at any moment, forwards and backwards. The picture is 960 by 540 (`W`, `H`), 0,0 at the top left; `x` and `y` are a thing's middle.

## A story

```js
title("Every step doubles");
description("One circle, then two more each time: 1, 2, 4 and 8.");
const row1 = row(Array.from({ length: 4 }, (_, i) => circle({ r: 34, label: 2 ** i })), { gap: 40, y: 250 });
step("Start with one");
play(create(row1.children[0]));
for (let i = 1; i < 4; i++) {
  step(`Double it: ${2 ** i}`);
  play(fadeIn(row1.children[i], { from: "left" }));
  play(indicate(row1.children[i]));
}
step("They grow fast");
const says = text("Ten steps: 1,024", { at: below(row1, 50), size: 28, weight: 600 });
play(row1.to({ color: "good" }), write(says));
```

`step(name, { notes, next: "auto", loop: true })` waits for the presenter. `play(a, b)` runs together; one `play` after another is a sequence. A thing appears with its first `create`, `write`, `fadeIn` or `grow`; without one it is there from the start.

## Let people change a number

```js
title("What does the slope do?");
const m = slider("Slope", { from: -2, to: 2, value: 1, step: 0.1 });
const graph = axes({ x: [-5, 5], y: [-5, 5], w: 700, h: 320, at: [480, 270], grid: true });
graph.plot((x) => m.value * x);
text(() => `y = ${m.value.toFixed(1)} x`, { x: 760, y: 90, size: 26 });
step("Turn the slider");
play(m.to(2));
play(m.to(0.5));
```

A function in place of a value follows what it reads: `text(() => …)`, `graph.dot(() => [x.value, f(x.value)])`, `redraw(() => …)`. Or set things in `always(() => { … })`. `value(3)` is a number to move by hand.

## Something that moves by a rule

```js
title("Drag the ball and let it go");
const place = value(150);
const ball = simulate({
  start: () => ({ y: place.value, v: 0 }),
  step: (s, dt) => {
    s.v += 900 * dt;
    s.y += s.v * dt;
    if (s.y > 430) { s.y = 430; s.v *= -0.8; }
  },
});
line([200, 460], [760, 460], { color: "muted" });
const disc = circle({ x: 480, r: 30, color: "accent2" });
always(() => { disc.y = ball.y; });
drag(disc, (x, y) => { place.value = Math.min(430, y); }, { name: "Ball" });
```

## The names

- **Things:** circle dot ellipse rect square triangle line arrow arc polygon path curve text title caption formula icon picture group axes plot numberLine bars cells code brace
- **Options:** x y at left right top bottom, w h r, color fill stroke thickness dash round opacity rotate scale, label size weight align wrap, name
- **Places:** `at: above(a)`, `below(a, 20)`, `leftOf`, `rightOf`, `"top left"`, `center`; `row([...], { gap })`, `column`, `grid([...], { columns: 3 })`
- **Motion:** create write typeOut fadeIn fadeOut grow growUp growFrom to transform moveAlong indicate countTo swap; together chain stagger rest call; `play(…, { seconds: 1, ease: "out" })`, `wait(1)`
- **People:** slider toggle choice button drag onClick hover
- **Data:** `rows("sales")` is the table input called sales, a list of `{ month, amount }`; `inputs.name` is one as text; `picture("photo")`. `bars(rows("sales"), { x: "month", y: "amount" })` draws two of its columns
- **Colours:** text muted accent accent2 … accent6 good bad line surface background, `"accent/20"` for a tint. Never your own hex: these follow the slide and the dark theme.

`arrow(a, b)` and `line(a, b)` join things and follow them. `box.labelText` is the label. `chart.bars`, `list.cell(row, column)`, `lines.focus(2, 3)` are the parts of bars, cells and code. `brace(box, "right", { text: "h" })` marks a side. `formula("a^2 + b^2")` takes TeX; `transform(a, b)` of two moves the signs both have. `drag(thing, { x: [100, 800], y: 270 })`: along a line.

Need something else? `draw((t, s) => { s.ctx … })` draws on a canvas for the moment `t`. Ordinary HTML, CSS and canvas code works too, on a clock the app steps; write handlers in the program (`el.onclick = …`), not in the HTML. What goes on by itself is filmed for 8 seconds: set `seconds` in the settings to one whole turn.

## What makes a good one

1. Say in one sentence what people should understand, and make only that.
2. Three to six steps. Each says one thing, in its name; what you would explain goes into `notes`.
3. Words of 20 or larger. Nothing over anything else; leave the bottom 70 free when there are sliders.
4. Move what matters, dim the rest (`opacity: 0.3`). Keep the usual speed.
5. Give people one thing to change or drag when it teaches something.
6. True facts and numbers only.
7. Begin with `title("…")` and `description("…")`: what it shows, for people who cannot see it (not drawn).

After writing, look at the sheet of small pictures and every warning. Fix them and check again.

The file is `assets/<name>.animation.svg`, a picture with the program in it. A page shows it with `![What it shows](assets/<name>.animation.svg)`, a slide as a picture element with that `src`. For a slide use the tool `place_animation`: it runs the program once in KastenFlow's window, gives you the words of the check and the sheet, and places it only when it runs. `id` with new `code` changes one that is there.
