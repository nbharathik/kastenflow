// Gallery: the notes with one tag (a setting, see smart.yaml) as a grid of pictures.
// Each note can have the properties "image" (a picture in this page's assets folder,
// for example assets/sketch.png) and "caption".
(function () {
  "use strict";
  const { prop } = kit.ui;
  const gallery = kit.components.gallery("#content", { label: "Pictures", limit: 60, data: [] });

  kit.ui.notes({
    tag: "picture",
    empty: { title: "No pictures yet", text: (tag) => "Put a picture in this page's assets folder, tag a note #" + tag + " and set its image property to the file, for example assets/sketch.png." },
    draw(notes, page) {
      gallery.setOptions({ columns: page.settings.columns || undefined });
      gallery.update(notes.map((n) => ({ id: n.id, title: n.title, src: prop(n, "image"), caption: prop(n, "caption") })));
    },
  });
})();
