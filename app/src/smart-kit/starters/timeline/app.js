// Timeline: the dated notes with one tag (a setting, see smart.yaml), in lanes, with a
// line for today. Each note needs the property "date", or "date" and "end" for a
// range, and can have "lane" and "announced" (false for an estimate).
(function () {
  "use strict";
  const { prop } = kit.ui;
  const timeline = kit.components.timeline("#content", { label: "Events by lane", data: [] });

  function toItem(n) {
    const item = { id: n.id, title: n.title, lane: prop(n, "lane", "Events") };
    if (String(prop(n, "announced")).toLowerCase() === "false") item.announced = false;
    if (prop(n, "end")) {
      item.start = prop(n, "date");
      item.end = prop(n, "end");
    } else item.date = prop(n, "date");
    return item;
  }

  kit.ui.notes({
    tag: "event",
    usable: (n) => !!kit.dates.dateInfo(prop(n, "date")).iso,
    empty: {
      title: "No events yet",
      text: (tag, others) => (others ? "The notes tagged #" + tag + " have no date yet. Give one the property date to see it here." : "Tag a note #" + tag + " and give it a date, or make the first one here."),
      add: { label: "Name of the event", example: "Kick-off", button: "Add event", date: true, props: (day) => ({ date: day || kit.dates.isoDate(new Date()) }) },
    },
    draw: (notes) => timeline.update(notes.map(toItem)),
  });
})();
