// Tracker: a timeline, countdowns and status cards from the notes with one tag (a
// setting, see smart.yaml). Each note can have the properties "date" (a deadline) or
// "date" and "end" (a range), "event" (the lane), "announced" (false for an
// estimate), "aoe" (true for anywhere on Earth) and "status".
(function () {
  "use strict";
  const { prop } = kit.ui;
  const NEXT_UP = 6;
  const is = (v, word) => String(v).toLowerCase() === word;

  /** A note as a kit item: dated, in a lane, maybe an estimate. */
  function toItem(n) {
    const item = { id: n.id, title: n.title, lane: prop(n, "event", "Deadlines"), aoe: is(prop(n, "aoe"), "true") };
    if (is(prop(n, "announced"), "false")) item.announced = false;
    if (prop(n, "end") !== undefined) {
      item.start = prop(n, "date");
      item.end = prop(n, "end");
    } else item.date = prop(n, "date");
    return item;
  }

  const timeline = kit.components.timeline("#timeline", { label: "Dates by lane", data: [] });
  const next = kit.components.countdown("#countdowns", { label: "Next up", data: [], quiet: true, empty: "Nothing coming up." });
  const cards = kit.components.kanban("#cards", { label: "Status", data: [], limit: 10 });
  const statusSection = document.getElementById("status-section");

  function draw(notes) {
    const items = notes.map(toItem);
    timeline.update(items);
    next.update(items.filter((it) => !it.end && kit.dates.daysUntil(it.date) >= 0).sort((a, b) => kit.dates.compareDates(a.date, b.date)).slice(0, NEXT_UP));
    const withStatus = notes.filter((n) => prop(n, "status")).map((n) => ({ id: n.id, title: n.title, status: String(prop(n, "status")), note: kit.dates.formatDate(prop(n, "date")) }));
    statusSection.hidden = !withStatus.length;
    cards.update(withStatus);
  }

  kit.ui.notes({
    tag: "deadline",
    usable: (n) => !!kit.dates.dateInfo(prop(n, "date")).iso,
    empty: {
      title: "No deadlines yet",
      text: (tag, others) => (others ? "The notes tagged #" + tag + " have no date yet. Give one the property date to see it here." : "Tag a note #" + tag + " and give it a date, or make the first one here."),
      add: { label: "What is due", example: "Send the draft", button: "Add deadline", date: true, props: (day) => ({ date: day || kit.dates.addDays(kit.dates.isoDate(new Date()), 7), status: "To do" }) },
    },
    draw,
  });
})();
