// Focus timer: a round of work, then a rest. Pick what you work on from the notes with
// the tag, and each finished round is written into that note as a line (a setting).
// The running clock lives in the page only: closing the page ends the round.
(function () {
  "use strict";
  const { h } = kit;
  const content = document.getElementById("content");
  const R = 48;
  const ROUND = 2 * Math.PI * R;
  const pad = (n) => String(n).padStart(2, "0");

  let page = null;
  let resting = false;
  let endsAt = null; // the moment the round ends while it runs
  let left = null; // milliseconds left while it does not
  let rounds = 0;
  let note = ""; // the id of what is worked on

  const minutes = () => Math.max(resting ? 0 : 1, Number(resting ? kasten.setting("rest", 5) : kasten.setting("minutes", 25)) || 0);
  const whole = () => minutes() * 60000;
  const remaining = () => Math.max(0, endsAt !== null ? endsAt - Date.now() : left !== null ? left : whole());

  function start() {
    endsAt = Date.now() + remaining();
    left = null;
    page.redraw();
  }
  function pause() {
    left = remaining();
    endsAt = null;
    page.redraw();
  }
  function reset() {
    endsAt = left = null;
    resting = false;
    page.redraw();
  }

  /** The round is over: keep it in the note, then offer the rest (or the next round). */
  function finish() {
    const worked = !resting;
    const time = minutes();
    endsAt = left = null;
    if (worked) {
      rounds += 1;
      if (page.settings.log !== false && page.notes.some((n) => n.id === note)) write(note, time);
      kit.keys.announce("The round is done.");
    }
    resting = worked && Number(kasten.setting("rest", 5)) > 0;
    page.redraw();
  }
  function write(id, time) {
    const now = new Date();
    const md = "- " + kit.dates.isoDate(now) + " " + pad(now.getHours()) + ":" + pad(now.getMinutes()) + ", focused for " + kit.format.plural(time, "minute");
    kit.ui.save(kasten.append({ id, md }), "Could not write the round into the note");
  }

  function clock() {
    const ms = remaining();
    const s = Math.ceil(ms / 1000);
    const part = whole() ? ms / whole() : 0;
    const text = Math.floor(s / 60) + ":" + pad(s % 60);
    return h(
      "div.clock",
      { key: "clock", role: "timer", "aria-label": (resting ? "Rest, " : "Focus, ") + text + " left" },
      h("svg", { viewBox: "0 0 104 104", "aria-hidden": "true" }, h("circle", { cx: 52, cy: 52, r: R }), part > 0 ? h("circle.left", { cx: 52, cy: 52, r: R, "stroke-dasharray": ROUND.toFixed(2), "stroke-dashoffset": (ROUND * (1 - part)).toFixed(2) }) : null),
      h("div.time", { "aria-hidden": "true" }, text, h("small", {}, resting ? "Rest" : rounds ? kit.format.plural(rounds, "round") + " done" : "Focus")),
    );
  }

  function draw(notes, live) {
    if (note && !notes.some((n) => n.id === note)) note = "";
    const button = (text, run, kind) => h("button.kit-btn", { type: "button", "data-kind": kind || null, onClick: run }, text);
    const used = endsAt !== null || left !== null || resting;
    kit.render(
      content,
      h(
        "div.timer",
        {},
        clock(),
        h("div.kit-row", { key: "do" }, endsAt !== null ? button("Pause", pause) : button(left !== null ? "Go on" : resting ? "Start the rest" : "Start", start, "primary"), used ? button(resting ? "Skip the rest" : "Reset", reset) : null),
        notes.length
          ? h(
              "label.on",
              { key: "on" },
              "Working on",
              h("select", { onChange: (e) => ((note = e.target.value), live.redraw()) }, h("option", { value: "", selected: note === "" }, "Nothing in particular"), notes.map((n) => h("option", { key: n.id, value: n.id, selected: n.id === note }, n.title))),
            )
          : null,
        live.addView({ label: notes.length ? "Add something to work on" : "What are you working on?" }),
      ),
    );
  }

  page = kit.ui.notes({ tag: "focus", always: () => true, sort: (a, b) => a.title.localeCompare(b.title), draw });
  setInterval(() => {
    if (endsAt === null) return;
    if (remaining() === 0) finish();
    else if (!document.hidden) kit.render(content.querySelector(".timer").firstChild, clock().children);
  }, 250);
})();
