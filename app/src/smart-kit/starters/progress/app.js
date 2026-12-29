// Goal progress: one bar for each note with the tag. The note's properties are "now"
// (how far you are), "goal" (how far you want to get), and if you like "unit" (books,
// km), "step" (what the + adds) and "by" (a date). Both numbers can be typed here.
(function () {
  "use strict";
  const { h } = kit;
  const D = kit.dates;
  const { prop } = kit.ui;
  const content = document.getElementById("content");
  const number = (note, key, fallback) => {
    const n = parseFloat(prop(note, key));
    return isFinite(n) ? n : fallback;
  };
  // Adding 0.1 again and again must not show 0.30000000000000004.
  const tidy = (n) => Number(n.toFixed(6));

  function goal(note, page) {
    const now = number(note, "now", 0);
    const goal = number(note, "goal", 0);
    const step = Math.abs(number(note, "step", 1)) || 1;
    const by = D.dateInfo(prop(note, "by"));
    const set = (key, old) => (e) => {
      const n = parseFloat(e.target.value);
      if (isFinite(n) && n !== old) page.update(note, { [key]: n });
      else e.target.value = String(old);
    };
    const field = (key, value, label) => h("input", { type: "number", step: "any", value: String(value), "aria-label": label + " of " + note.title, onChange: set(key, value) });
    const move = (sign, text, label) => h("button.kit-btn.step", { type: "button", "aria-label": label + " " + note.title, disabled: sign < 0 && now <= 0, onClick: () => page.update(note, { now: tidy(Math.max(0, now + sign * step)) }) }, text);
    const part = goal > 0 ? now / goal : 0;
    const facts = [goal > 0 ? (part >= 1 ? "Reached" : kit.format.percent(part)) : "Set how far you want to get", by.iso ? "by " + by.label + (part < 1 ? ", " + D.describeDays(by.days) : "") : null];
    return h(
      "li.goal",
      { key: note.id },
      h("button.kit-link", { type: "button", onClick: () => kit.ui.open(note.id) }, note.title),
      h("div.count", {}, move(-1, "−", "Less of"), field("now", now, "Now"), "of", field("goal", goal, "Goal"), prop(note, "unit", null), move(1, "+", "More of")),
      kit.ui.meterView(part, note.title),
      h("div.facts", {}, facts.filter(Boolean).join(" · ")),
    );
  }

  let all = false;
  kit.ui.notes({
    tag: "goal",
    sort: (a, b) => a.title.localeCompare(b.title),
    empty: {
      title: "No goals yet",
      text: (tag) => "Name something you want to reach. It becomes a note tagged #" + tag + " that keeps how far you are.",
      add: { label: "Name of the goal", example: "Read 12 books", button: "Add goal", props: { now: 0, goal: 12 } },
    },
    draw(notes, page) {
      const shown = all ? notes : notes.slice(0, 20);
      kit.render(content, [
        h("ul", { key: "goals", role: "list" }, shown.map((n) => goal(n, page))),
        kit.moreView(shown.length, notes.length, () => {
          all = true;
          page.redraw();
        }),
        page.addView({ label: "Add a goal", props: { now: 0, goal: 10 } }),
      ]);
    },
  });
})();
