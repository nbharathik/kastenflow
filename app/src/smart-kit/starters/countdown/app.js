// Countdown: how many days are left. The next day stands large, the ones after it in
// a list. Each note with the tag needs the property "date"; "yearly" (true) brings it
// back every year. A day set in the page's settings needs no note at all.
(function () {
  "use strict";
  const { h } = kit;
  const D = kit.dates;
  const { prop } = kit.ui;
  const content = document.getElementById("content");

  /** The day to count to: the date, or for a yearly one its next return. */
  function dayOf(note, today) {
    const iso = D.dateInfo(prop(note, "date")).iso;
    if (!iso || String(prop(note, "yearly")).toLowerCase() !== "true") return iso;
    const year = Number(today.slice(0, 4));
    // The 29th of February comes back on the 1st of March in most years.
    const on = (y) => (D.parseDate(y + iso.slice(4)) ? y + iso.slice(4) : y + "-03-01");
    return D.compareDates(on(year), today) >= 0 ? on(year) : on(year + 1);
  }

  const name = (item) => (item.id ? h("button.kit-link", { type: "button", onClick: () => kit.ui.open(item.id) }, item.title) : item.title);
  const long = (iso) => D.formatDate(iso, { format: { weekday: "long", month: "long" } });

  function first(item) {
    const n = Math.abs(item.days);
    return h(
      "div.next",
      { key: "next" },
      h("div.count", {}, n === 0 ? "Today" : String(n), n === 0 ? null : h("small", {}, (n === 1 ? "day" : "days") + (item.days < 0 ? " ago" : ""))),
      h("div.name", {}, name(item)),
      h("div.kit-muted", {}, long(item.iso)),
    );
  }
  const later = (item) => h("li", { key: item.id || "own" }, h("span", {}, name(item)), h("span.kit-muted", {}, D.formatDate(item.iso)), h("span", {}, D.describeDays(item.days)));

  const addDay = { label: "Name of the day", example: "Holiday", button: "Add day", date: true, props: (day) => ({ date: day || D.addDays(D.isoDate(new Date()), 30) }) };

  function draw(notes, page) {
    const today = D.isoDate(new Date());
    const items = notes.map((n) => ({ id: n.id, title: n.title, iso: dayOf(n, today) }));
    const own = D.dateInfo(page.settings.date).iso;
    if (own) items.push({ title: notes.length ? page.settings.title || "The day" : "", iso: own });
    items.forEach((item) => (item.days = D.daysUntil(item.iso, today)));
    const coming = items.filter((item) => item.days >= 0).sort((a, b) => a.days - b.days);
    const past = items.filter((item) => item.days < 0).sort((a, b) => b.days - a.days);
    // With nothing ahead, the day that went by last is what there is to show.
    const list = coming.length ? coming.concat(page.settings.past ? past : []) : page.settings.past ? past : past.slice(0, 1);
    kit.render(content, [
      first(list[0]),
      list.length > 1 ? h("ul.rest", { key: "rest", role: "list" }, list.slice(1, all ? undefined : 9).map(later)) : null,
      all ? null : kit.moreView(Math.min(list.length, 9), list.length, () => ((all = true), page.redraw())),
      page.addView(Object.assign({}, addDay, { label: "Add a day" })),
    ]);
  }

  let all = false;
  const page = kit.ui.notes({
    tag: "countdown",
    usable: (n) => !!D.dateInfo(prop(n, "date")).iso,
    always: (settings) => !!D.dateInfo(settings.date).iso,
    empty: {
      title: "Nothing to count down to yet",
      text: (tag, others) => (others ? "The notes tagged #" + tag + " have no date yet. Give one the property date." : "Name a day to look forward to. It becomes a note tagged #" + tag + "."),
      add: addDay,
    },
    draw,
  });
  setInterval(() => document.hidden || content.contains(document.activeElement) || page.redraw(), 60000);
})();
