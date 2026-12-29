// Habit tracker: one row for each note with the tag, one box for each day. A ticked
// day is kept in the note itself, in its property "days" (a list of dates), so the
// record stays yours and can be read, changed or charted anywhere else.
(function () {
  "use strict";
  const { h } = kit;
  const D = kit.dates;
  const { prop } = kit.ui;
  const content = document.getElementById("content");
  const daysOf = (n) => [].concat(prop(n, "days", [])).map((d) => String(d).slice(0, 10));

  /** Days in a row up to today; a day that is not over yet does not break it. */
  function streak(days, today) {
    const has = new Set(days);
    let day = has.has(today) ? today : D.addDays(today, -1);
    let count = 0;
    for (; has.has(day); day = D.addDays(day, -1)) count += 1;
    return count;
  }

  function toggle(page, note, day) {
    const days = daysOf(note);
    page.update(note, { days: days.includes(day) ? days.filter((d) => d !== day) : days.concat(day).sort() });
  }

  function row(note, shown, today, page) {
    const days = daysOf(note);
    const run = streak(days, today);
    return h(
      "tr",
      { key: note.id },
      h("th", { scope: "row" }, h("button.kit-link", { type: "button", onClick: () => kit.ui.open(note.id) }, note.title)),
      shown.map((day) =>
        h("td", { key: day }, h("button.day", { type: "button", "data-roving": "", "aria-pressed": String(days.includes(day)), "aria-label": note.title + ", " + D.formatDate(day, { format: { weekday: "long", year: undefined } }), onClick: () => toggle(page, note, day) })),
      ),
      h("td.streak", { title: "Days in a row" }, run ? kit.format.plural(run, "day") : ""),
    );
  }

  const SHOWN = 30;
  let all = false;
  let shownDays = 0;
  function draw(notes, page) {
    const today = D.isoDate(new Date());
    shownDays = Math.max(7, Math.min(31, Number(page.settings.days) || 14));
    const shown = Array.from({ length: shownDays }, (_, i) => D.addDays(today, i - shownDays + 1));
    const head = (day) => {
      const letter = D.formatDate(day, { format: { weekday: "narrow", month: undefined, day: undefined, year: undefined } });
      return h("th", { key: day, scope: "col", "data-today": day === today ? "true" : null, title: D.formatDate(day) }, letter, h("br"), String(Number(day.slice(8))));
    };
    kit.render(
      content,
      h(
        "div.habits",
        {},
        h("div.grid-wrap", { key: "grid" }, h("table", {}, h("caption.kit-sr", {}, "Habits by day"), h("thead", {}, h("tr", {}, h("td"), shown.map(head), h("td"))), h("tbody", {}, (all ? notes : notes.slice(0, SHOWN)).map((n) => row(n, shown, today, page))))),
        all ? null : kit.moreView(Math.min(SHOWN, notes.length), notes.length, () => ((all = true), page.redraw())),
        page.addView({ label: "Add a habit" }),
      ),
    );
    boxes.refresh();
  }

  // Left and right walk the days, up and down the habits.
  const boxes = kit.keys.roving(content, { selector: ".day", orientation: "horizontal" });
  const step = (by) => (e) => {
    const all = Array.from(content.querySelectorAll(".day"));
    const to = all[all.indexOf(e.target) + by * shownDays];
    if (!e.target.classList.contains("day") || !to) return;
    e.preventDefault();
    to.focus();
  };
  kit.keys.onKeys(content, { ArrowUp: step(-1), ArrowDown: step(1) });

  const page = kit.ui.notes({
    tag: "habit",
    sort: (a, b) => a.title.localeCompare(b.title),
    empty: {
      title: "No habits yet",
      text: (tag) => "Name one thing to do every day. It becomes a note tagged #" + tag + ", and the days you tick are kept in it.",
      add: { label: "Name of the habit", example: "Read ten pages", button: "Add habit" },
    },
    draw,
  });
  // A page left open overnight moves on to the new day.
  setInterval(() => document.hidden || content.contains(document.activeElement) || page.redraw(), 60000);
})();
