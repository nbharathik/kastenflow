// This week: seven days with what is on each: the notes with the tag by their "date",
// and to-dos from anywhere in your notes that have a day. Tick a to-do here and it is
// ticked in its note.
(function () {
  "use strict";
  const { h } = kit;
  const D = kit.dates;
  const { prop } = kit.ui;
  const content = document.getElementById("content");
  const REFRESH_MS = 60000;
  const SHOWN = 8; // things a day shows until it is opened
  const opened = {};
  let page = null;
  let shift = 0; // weeks from this one
  let tasks = [];
  let asked = 0;

  /** The to-dos, each with its place among its note's to-dos (what a tick is sent as). */
  async function loadTasks() {
    const mine = ++asked;
    if (page.settings.todos === false) tasks = [];
    else {
      try {
        const rows = await kasten.tasks({});
        if (mine !== asked) return;
        const seen = {};
        tasks = rows.slice().sort((a, b) => a.line - b.line).map((t) => Object.assign({}, t, { index: (seen[t.path] = (seen[t.path] === undefined ? -1 : seen[t.path]) + 1) }));
      } catch (error) {
        if (!error.retryable) kit.ui.say("Could not read your to-dos: " + error.message, "failed");
        return;
      }
    }
    page.redraw();
  }

  async function tick(task) {
    task.done = !task.done; // shown at once; the to-dos are read again after
    page.redraw();
    await kit.ui.save(kasten.toggle(task.path, task.index), "Could not tick it");
    loadTasks();
  }

  const dayName = (iso) => D.formatDate(iso, { format: { weekday: "short", month: undefined, day: undefined, year: undefined } }) + " " + Number(iso.slice(8));
  const link = (target, text) => h("button.kit-link", { type: "button", onClick: () => kit.ui.open(target) }, text);
  const event = (n) => h("li", { key: "n" + n.id }, h("span.dot", { "aria-hidden": "true" }), link(n.id, n.title));
  const todo = (t) =>
    h("li", { key: t.path + t.index, "data-done": t.done ? "true" : null }, h("input", { type: "checkbox", checked: t.done, "aria-label": t.text, onChange: () => tick(t) }), link(t.path, t.text || t.title));

  /** What is on a day, cut short when it is a lot. */
  function things(day, list, live) {
    const shown = opened[day] || list.length <= SHOWN + 1 ? list : list.slice(0, SHOWN);
    const more = list.length - shown.length;
    const open = () => ((opened[day] = true), live.redraw());
    return h("ul.things", { role: "list" }, shown, more ? h("li", { key: "more" }, h("button.kit-link.kit-muted", { type: "button", onClick: open }, more + " more")) : null);
  }

  function draw(notes, live) {
    const today = D.isoDate(new Date());
    const back = (D.parseDate(today).getDay() - (live.settings.start === "Sunday" ? 0 : 1) + 7) % 7;
    const first = D.addDays(today, shift * 7 - back);
    const days = Array.from({ length: 7 }, (_, i) => D.addDays(first, i));
    const on = (iso) => {
      const events = notes.filter((n) => {
        const from = D.dateInfo(prop(n, "date")).iso;
        const to = D.dateInfo(prop(n, "end")).iso || from;
        return from && D.compareDates(from, iso) <= 0 && D.compareDates(to, iso) >= 0;
      });
      return events.map(event).concat(tasks.filter((t) => t.due && String(t.due).slice(0, 10) === iso).map(todo));
    };
    const late = shift === 0 ? tasks.filter((t) => t.due && !t.done && D.compareDates(String(t.due).slice(0, 10), days[0]) < 0) : [];
    const rows = days.map((iso) => ({ iso, things: on(iso) }));
    const go = (to) => () => {
      shift = to;
      live.redraw();
    };
    const nav = (text, label, to) => h("button.kit-btn", { type: "button", "data-kind": "quiet", "aria-label": label, onClick: go(to) }, text);
    const short = (iso) => D.formatDate(iso, { format: { year: undefined } });
    kit.render(content, [
      h("div.bar", { key: "bar" }, h("span", { "aria-live": "polite" }, short(days[0]) + " to " + short(days[6])), shift ? nav("Today", "This week", 0) : null, nav("‹", "The week before", shift - 1), nav("›", "The week after", shift + 1)),
      h(
        "ul.week",
        { key: "week", role: "list" },
        late.length ? h("li", { key: "late", "data-late": "true" }, h("span.name", {}, "Earlier"), things("late", late.map(todo), live)) : null,
        rows.map((r) => h("li", { key: r.iso, "data-today": r.iso === today ? "true" : null }, h("span.name", { "aria-current": r.iso === today ? "date" : null }, dayName(r.iso)), things(r.iso, r.things, live))),
      ),
      late.length || rows.some((r) => r.things.length) ? null : h("p.kit-muted.hint", { key: "hint" }, "Nothing here yet. Give a to-do a day, or tag a note #" + live.tag + " and give it a date."),
      h("div", { key: "new" }, live.addView({ label: "Add an event", date: true, props: (day) => ({ date: day || today }) })),
    ]);
  }

  page = kit.ui.notes({ tag: "event", always: () => true, draw });
  kasten.onSettings(loadTasks);
  // To-dos cannot be watched, so they are read again when you come back and once a minute.
  const again = () => document.hidden || loadTasks();
  document.addEventListener("visibilitychange", again);
  window.addEventListener("focus", again);
  setInterval(again, REFRESH_MS);
})();
