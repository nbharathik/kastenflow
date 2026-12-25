// Calendar: the notes with the tag on a month, by their "date" ("end" makes it last
// several days). Click a day's number to add something to it.
(function () {
  "use strict";
  const D = kit.dates;
  const { prop } = kit.ui;
  const add = document.getElementById("add");
  let page = null;
  let picked = D.isoDate(new Date());

  const calendar = kit.components.calendar("#calendar", {
    label: "Calendar",
    data: [],
    onDay(iso) {
      picked = iso;
      page.redraw();
      add.querySelector("input").focus();
    },
  });

  function draw(notes, live) {
    calendar.setOptions({ weekStart: live.settings.start === "Sunday" ? 0 : 1, empty: notes.length ? "Nothing this month." : "Click a day to add to it. Notes tagged #" + live.tag + " with a date show here too." });
    calendar.update(notes.map((n) => ({ id: n.id, title: n.title, date: prop(n, "date"), end: prop(n, "end") })));
    const day = D.formatDate(picked, { format: { weekday: "short", year: undefined } });
    kit.render(add, live.addView({ label: "Add an event on " + day, props: () => ({ date: picked }) }));
  }

  page = kit.ui.notes({
    tag: "event",
    usable: (n) => !!D.dateInfo(prop(n, "date")).iso,
    always: () => true,
    draw,
  });
})();
