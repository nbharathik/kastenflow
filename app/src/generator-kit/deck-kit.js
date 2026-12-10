// The builder of a deck's saved script: small helpers that make typed slide steps, so a script can turn a note's headings,
// a CSV or a few numbers into slides in a few lines. Everything here is a pure function over text and numbers (no page, no
// network, no files). It runs in the sandboxed frame of the runner, which hands the script one builder per run, and what the
// script returns (`deck.done()`) is only data: slides in the spec the deck tools use (layout, slots, elements, notes),
// which the app checks again and applies through the deck's own operations. Boxes are in a 960 by 540 page; the app scales
// them to the deck's page.
(function (global) {
  "use strict";

  var MOST_SLIDES = 100;
  // Where a table, chart or picture goes under a slide's title, on a 960 by 540 page.
  var AREA = { x: 64, y: 150, w: 832, h: 340 };
  var FIELDS = { notes: 1, steps: 1, hidden: 1, backup: 1, elements: 1, image: 1, slots: 1 };
  // The chart kinds, by the name a script gives (`bar` is `column`): what `kind` the element has, the mark and stacking its spec adds,
  // and the hole of a doughnut. The same names `set_chart_data` takes.
  var KINDS = {
    column: { kind: "bar" },
    bar: { kind: "bar" },
    stackedcolumn: { kind: "bar", mark: "bar", stack: true },
    line: { kind: "line" },
    area: { kind: "line", mark: "area" },
    stackedarea: { kind: "line", mark: "area", stack: true },
    pie: { kind: "pie" },
    doughnut: { kind: "pie", mark: "arc", hole: 0.5 },
    donut: { kind: "pie", mark: "arc", hole: 0.5 },
    scatter: { kind: "line", mark: "point" },
    combo: { kind: "bar" },
  };
  var KIND_NAMES = "column, stackedColumn, line, area, stackedArea, pie, doughnut, scatter or combo";
  var FENCE = /^\s*(```|~~~)/;
  var LIST_ITEM = /^\s*([-*+]|\d+[.)])\s/;

  // Words for a slot: a list becomes bullets (an item that is a list item already, such as `1. Step`, stays as it is) and the
  // lines of a fenced code block stay as they are, so the block is one block.
  function words(value) {
    if (Array.isArray(value)) {
      var inFence = false;
      return value
        .map(function (item) {
          var line = String(item);
          if (FENCE.test(line)) {
            inFence = !inFence;
            return line;
          }
          if (inFence || LIST_ITEM.test(line)) return line;
          return "- " + line;
        })
        .join("\n");
    }
    return value === undefined || value === null ? "" : String(value);
  }

  function box(opts) {
    var o = opts || {};
    return {
      x: typeof o.x === "number" ? o.x : AREA.x,
      y: typeof o.y === "number" ? o.y : AREA.y,
      w: typeof o.w === "number" ? o.w : AREA.w,
      h: typeof o.h === "number" ? o.h : AREA.h,
    };
  }

  function cell(value, bold) {
    var run = { t: value === undefined || value === null ? "" : String(value) };
    if (bold) run.b = true;
    return { text: { paragraphs: [{ runs: [run] }] } };
  }

  // Rows as arrays of cells (the first is the header), or as objects (the keys, in the order they first appear, are the header).
  function grid(rows) {
    if (!Array.isArray(rows) || rows.length === 0) throw new Error("table needs a list of rows");
    rows.forEach(function (row, i) {
      if (row === null || typeof row !== "object") throw new Error("table row " + (i + 1) + " must be a list of cells or an object");
    });
    if (rows.every(Array.isArray)) return rows;
    var keys = [];
    rows.forEach(function (row) {
      if (Array.isArray(row)) throw new Error("table rows must be all lists of cells or all objects");
      Object.keys(row).forEach(function (key) {
        if (keys.indexOf(key) < 0) keys.push(key);
      });
    });
    return [keys].concat(
      rows.map(function (row) {
        return keys.map(function (key) {
          return row[key];
        });
      }),
    );
  }

  function table(rows, opts) {
    var o = opts || {};
    var all = grid(rows);
    var columns = all.reduce(function (most, row) {
      return Math.max(most, row.length);
    }, 1);
    var b = box(o);
    var header = o.header !== false;
    var rowHeight = Math.min(36, Math.max(20, b.h / all.length));
    var element = {
      type: "table",
      x: b.x,
      y: b.y,
      w: b.w,
      h: Math.min(b.h, Math.round(rowHeight * all.length)),
      columns: [],
      headerRow: header,
      rows: all.map(function (row, r) {
        var cells = [];
        for (var c = 0; c < columns; c++) cells.push(cell(row[c], header && r === 0));
        return { cells: cells };
      }),
    };
    for (var i = 0; i < columns; i++) element.columns.push(Math.round((b.w / columns) * 100) / 100);
    return element;
  }

  // Data as `{categories, series: [{name, values}]}`, `{labels, values, name?}`, or rows whose first line names the series.
  function seriesOf(data) {
    if (Array.isArray(data)) {
      var rows = grid(data);
      var names = rows[0].slice(1).map(String);
      return {
        categories: rows.slice(1).map(function (row) {
          return String(row[0]);
        }),
        series: names.map(function (name, i) {
          return {
            name: name,
            values: rows.slice(1).map(function (row) {
              return row[i + 1];
            }),
          };
        }),
      };
    }
    if (data && Array.isArray(data.labels) && Array.isArray(data.values)) {
      return { categories: data.labels.map(String), series: [{ name: data.name || "Series", values: data.values }] };
    }
    if (data && Array.isArray(data.categories) && Array.isArray(data.series)) {
      return { categories: data.categories.map(String), series: data.series };
    }
    throw new Error("chart needs {categories, series: [{name, values}]}, {labels, values} or rows with a header line");
  }

  // A number from a number or a number written as text; anything else (empty, text, NaN) is a mistake the script is told about.
  function num(value) {
    var n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
    if (!isFinite(n)) throw new Error("chart values must be numbers: " + String(value));
    return n;
  }

  // The series as the chart element keeps them: numbers (read from text where they are text), a name for each, and what is kept
  // of `color`, `x` (a scatter chart's horizontal numbers) and `mark` (which series of a combo are lines).
  function seriesFor(series, scatterX, lines) {
    return series.map(function (one, i) {
      if (!one || typeof one !== "object" || !Array.isArray(one.values)) throw new Error("chart series " + (i + 1) + " needs values: a list of numbers");
      var out = { name: String(one.name === undefined || one.name === null || one.name === "" ? "Series " + (i + 1) : one.name), values: one.values.map(num) };
      if (typeof one.color === "string") out.color = one.color;
      var x = Array.isArray(one.x) ? one.x : scatterX;
      if (x) out.x = x.map(num);
      if (lines) out.mark = lines.indexOf(out.name) >= 0 ? "line" : "bar";
      return out;
    });
  }

  // A chart: `kind` is column (or bar), stackedColumn, line, area, stackedArea, pie, doughnut, scatter or combo (`lines` names the
  // series it draws as lines); `title`, `xTitle`, `yTitle`, `format`, `labels`, `legend` and `alt` set the rest.
  function chart(data, opts) {
    var o = opts || {};
    var name = o.kind === undefined ? "bar" : String(o.kind);
    var key = name.replace(/[^A-Za-z]/g, "").toLowerCase();
    var shape = Object.prototype.hasOwnProperty.call(KINDS, key) ? KINDS[key] : null;
    if (!shape) throw new Error("chart kind is " + KIND_NAMES + ", not " + name);
    var s = seriesOf(data);
    var scatter = shape.mark === "point";
    // A scatter chart's first column is the horizontal number of every point.
    var series = seriesFor(s.series, scatter ? s.categories : null, key === "combo" ? (Array.isArray(o.lines) ? o.lines.map(String) : []) : null);
    var b = box(o);
    var element = { type: "chart", x: b.x, y: b.y, w: b.w, h: b.h, kind: shape.kind, categories: s.categories, series: series, labels: o.labels !== false };
    if (o.title) element.title = String(o.title);
    if (typeof o.legend === "boolean") element.legend = o.legend;
    var spec = {};
    if (shape.mark) spec.mark = shape.mark;
    if (shape.hole) spec.innerRadius = shape.hole;
    var y = {};
    if (shape.stack) y.stack = true;
    if (o.yTitle) y.title = String(o.yTitle);
    if (o.format) y.format = String(o.format);
    var encoding = {};
    if (Object.keys(y).length > 0) encoding.y = y;
    if (o.xTitle) encoding.x = { title: String(o.xTitle) };
    if (Object.keys(encoding).length > 0) spec.encoding = encoding;
    if (Object.keys(spec).length > 0) element.spec = spec;
    element.alt = o.alt || o.title || "A " + name + " chart";
    return element;
  }

  function image(path, alt, opts) {
    if (typeof path !== "string" || path === "") throw new Error("image needs the picture's path, such as assets/figure.png");
    var b = box(opts);
    return { type: "image", x: b.x, y: b.y, w: b.w, h: b.h, src: path, alt: alt === undefined ? "" : String(alt) };
  }

  // A Markdown text as its headings: [{level, title, lines}], the lines of body under each, empty ones left out. A `#` line inside a
  // fenced code block is code, not a heading, and the block's lines stay as they are (with their fences and blank lines, so the block
  // stays whole). What comes before the first heading is `intro` (a property of the list: `headings(text).intro`, its lines).
  function headings(text) {
    var out = [];
    out.intro = [];
    var current = null;
    var fence = null;
    String(text)
      .split(/\r?\n/)
      .forEach(function (line) {
        var edge = FENCE.exec(line);
        var into = current ? current.lines : out.intro;
        if (fence !== null) {
          into.push(line);
          if (edge && edge[1] === fence && line.trim().replace(/[`~]/g, "") === "") fence = null;
          return;
        }
        if (edge) {
          fence = edge[1];
          into.push(line.trim());
          return;
        }
        var m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
        if (m) {
          current = { level: m[1].length, title: m[2], lines: [] };
          out.push(current);
        } else if (line.trim() !== "") {
          into.push(line.replace(/^\s*[-*]\s+/, "").trim());
        }
      });
    return out;
  }

  function createDeckKit(theme) {
    var slides = [];

    function handle(spec) {
      var self = {
        spec: spec,
        add: function (element) {
          spec.elements = (spec.elements || []).concat([element]);
          return self;
        },
        table: function (rows, opts) {
          return self.add(table(rows, opts));
        },
        chart: function (data, opts) {
          return self.add(chart(data, opts));
        },
        image: function (path, alt, opts) {
          return self.add(image(path, alt, opts));
        },
        notes: function (text) {
          spec.notes = String(text);
          return self;
        },
      };
      return self;
    }

    var deck = {
      theme: theme,
      table: table,
      chart: chart,
      image: image,
      headings: headings,
      // A slide of a layout of the deck's theme: `title`, `body`, `subtitle` ... are the words of its slots (a list is bullets);
      // `notes`, `steps`, `hidden`, `backup`, `elements` and `image` are the slide's own.
      slide: function (layout, fields) {
        if (slides.length >= MOST_SLIDES) throw new Error("A script makes at most " + MOST_SLIDES + " slides.");
        var f = fields || {};
        var spec = { layout: layout || "title-body" };
        var slots = {};
        Object.keys(f).forEach(function (key) {
          if (FIELDS[key]) {
            // The slide's picture is `{src, alt?}`; a path alone is taken as the src.
            if (key === "image" && typeof f[key] === "string") spec.image = { src: f[key] };
            else if (key !== "slots") spec[key] = f[key];
          } else {
            slots[key] = words(f[key]);
          }
        });
        var named = f.slots || {};
        Object.keys(named).forEach(function (key) {
          slots[key] = words(named[key]);
        });
        if (Object.keys(slots).length > 0) spec.slots = slots;
        slides.push(spec);
        return handle(spec);
      },
      // What the script returns.
      done: function () {
        return { slides: slides };
      },
    };
    return deck;
  }

  global.createDeckKit = createDeckKit;
})(window);
