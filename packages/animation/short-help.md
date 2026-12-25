Write plain JavaScript, no imports, no async. The picture is 960 by 540; x and y are a thing's middle. The calls fill a timeline that is drawn at any moment.

    title("Every circle has a radius");
    description("A circle that grows.");  // for people who cannot see it, not drawn
    const c = circle({ r: 60, x: 480, y: 270 });
    play(create(c));
    step("Let it grow", { notes: "What the speaker says" });
    play(c.to({ r: 140, color: "accent2" }), fadeIn(text("r = 140", { at: below(c, 90) })));

`play(a, b)` runs together, one `play` after another. `step(name)` waits for a click. Let people change a number: `const m = slider("Slope", { from: -2, to: 2, value: 1 })`, read as `m.value` inside `graph.plot((x) => m.value * x)`, `text(() => ...)` or `always(() => { ... })`; `drag(thing)` moves a thing. Tables: `rows("sales")`, and `bars(rows("sales"), { x: "month", y: "amount" })`. Colours by name only: text muted accent accent2 to accent6 good bad line surface.

Three to six steps, one thing in each, words of 20 or larger, nothing over anything else. Look at the sheet of pictures and put every warning right. All names and three complete examples: the skill `kasten-animations`.
