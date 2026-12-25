// Map: the notes with one tag (a setting, see smart.yaml) as pins on a world map.
// Each note needs the properties "lat" and "lon" (degrees) and can have "country"
// (a part of the world to highlight, for example Europe) and "when" (a line shown
// beside the place).
(function () {
  "use strict";
  const { prop } = kit.ui;
  const map = kit.components.map("#content", { label: "Places", data: { pins: [], highlight: [] } });
  const placed = (n) => isFinite(parseFloat(prop(n, "lat"))) && isFinite(parseFloat(prop(n, "lon")));

  kit.ui.notes({
    tag: "place",
    usable: placed,
    empty: {
      title: "No places yet",
      text: (tag, others) => (others ? "The notes tagged #" + tag + " have no position yet. " : "Tag a note #" + tag + ". ") + "Give it the properties lat and lon in degrees (for example 38.7 and -9.1) to pin it.",
    },
    draw(notes, page) {
      const countries = notes.map((n) => prop(n, "country")).filter(Boolean).map(String);
      map.setOptions({ fit: page.settings.near ? "content" : "world" });
      map.update({
        pins: notes.map((n) => ({ id: n.id, label: n.title, lat: Number(prop(n, "lat")), lon: Number(prop(n, "lon")), note: prop(n, "when") })),
        highlight: countries.filter((c, i) => countries.indexOf(c) === i),
      });
    },
  });
})();
