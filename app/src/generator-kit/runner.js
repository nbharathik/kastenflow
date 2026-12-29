// The runner of a code picture: it lives in a sandboxed frame (scripts and nothing else, no network, no
// vault, no way to any command) and does one thing. It says it is ready, takes one message with the code,
// the text of the inputs and the deck's colours, runs the code as the body of a function
// (kit, inputs, theme), and answers with one message: the SVG the code returned, or the error with the
// line of the code it came from. The window that owns the frame ends it after the answer, or when the
// time is up, so a program that never ends is cut off from outside.
(function () {
  "use strict";

  // The lines the wrapper adds before the code, so a line number is the code's own.
  var OFFSET = 2;
  var MAX_SVG = 1024 * 1024;
  var MAX_STEPS = 1024 * 1024;
  var MOST_LOGS = 50;
  var LOG_CHARS = 300;

  var logs = [];
  var current = null;
  var finished = false;
  var unread = null;

  // The ways out of the frame, taken away before any code runs. The frame's policy allows no request (`connect-src 'none'`), but
  // Chromium does not hold a peer connection's traffic to it, so these are gone from the code's world as well: it can draw, and
  // it cannot call out. The kit needs none of them. A page the code writes into a frame inside this one would be a new world with all of
  // them again: there no script runs, because the policy asks every script for a word (its nonce) that the code is never given.
  // What reports on the policy is gone too, because a report quotes it.
  var WAYS_OUT = ["ReportingObserver", "RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebSocket", "WebTransport", "EventSource", "fetch", "fetchLater", "WebSocketStream", "PaymentRequest", "PresentationRequest", "XMLHttpRequest"];

  function takeAway(target, name) {
    try {
      Object.defineProperty(target, name, { value: undefined, writable: false, configurable: true });
    } catch (e) {
      try {
        target[name] = undefined;
      } catch (e2) {
        // Left as it is: there is nothing more to try.
      }
    }
  }

  WAYS_OUT.forEach(function (name) {
    takeAway(window, name);
  });
  takeAway(window.navigator, "sendBeacon");
  if (typeof Navigator === "function") takeAway(Navigator.prototype, "sendBeacon");

  window.addEventListener("securitypolicyviolation", function (event) {
    event.stopImmediatePropagation();
  }, true);
  var seal = window.__seal;
  delete window.__seal;
  var nonce = document.currentScript ? document.currentScript.nonce : "";
  Array.prototype.forEach.call(document.querySelectorAll("head meta, script"), function (node) {
    node.remove();
  });
  // The code's own script gets the word; after that nobody can ask an element for it, and no other script runs in this page or in
  // one inside it.
  var make = document.createElement.bind(document);
  function lock() {
    var policy = make("meta");
    policy.httpEquiv = "Content-Security-Policy";
    policy.content = "script-src 'none'";
    document.head.appendChild(policy);
    policy.remove();
  }
  function hideNonce() {
    [HTMLElement, SVGElement].forEach(function (kind) {
      Object.defineProperty(kind.prototype, "nonce", { value: "", writable: true, configurable: true });
    });
    Object.defineProperty(document, "currentScript", { value: null, configurable: true });
  }

  function post(message) {
    window.parent.postMessage(message, "*");
  }

  function short(text, limit) {
    return String(text).slice(0, limit);
  }

  function fail(id, message, line, column) {
    if (finished) return;
    finished = true;
    post({
      type: "error",
      id: id,
      message: short(message, 500),
      line: typeof line === "number" && line > 0 ? line : null,
      column: typeof column === "number" && column > 0 ? column : null,
    });
  }

  // The window writes a call to this into every loop and function of the code (with its line) before it sends it: work that still goes on
  // when the time of the run is up ends itself, because in some web views the window cannot act while it does.
  var ends = Infinity;
  var calls = 0;
  var every = 1;
  var clock = performance.now.bind(performance);
  var looked = clock();
  Object.defineProperty(window, "__loop", {
    configurable: true,
    value: function (line, inCall) {
      if (++calls < every) return;
      calls = 0;
      var now = clock();
      // The clock is looked at less often while the calls are quick, and at each one when they are slow.
      every = now - looked > 20 ? 1 : now - looked > 2 ? Math.max(1, every >> 2) : Math.min(32, every * 2);
      looked = now;
      if (now < ends) return;
      every = 1;
      var message = inCall ? "This function was still working when the time of a run was up. Check that it does not call itself without an end." : "This loop did not come to an end in the time a run has.";
      fail(current, message, line);
      throw new Error(message);
    },
  });

  // Where in the code a stack says an error came from.
  function lineIn(stack) {
    var match = /generator\.js:(\d+):(\d+)/.exec(String(stack || ""));
    return match ? { line: Number(match[1]) - OFFSET, column: Number(match[2]) } : null;
  }

  function describe(err) {
    // Chromium tells of a mistake in the writing as if it were ours: "Failed to execute 'appendChild' on 'Node': ...".
    if (err && err.message) return (err.name ? err.name + ": " : "") + String(err.message).replace(/^Failed to execute 'appendChild' on 'Node': /, "");
    return String(err);
  }

  ["log", "info", "warn", "error", "debug"].forEach(function (name) {
    console[name] = function () {
      if (logs.length >= MOST_LOGS) return;
      var parts = Array.prototype.map.call(arguments, function (part) {
        if (typeof part === "string") return part;
        try {
          return JSON.stringify(part);
        } catch (e) {
          return String(part);
        }
      });
      logs.push(short(parts.join(" "), LOG_CHARS));
    };
  });

  // A syntax error in the code, or an error in something it started that is no longer waited for.
  window.addEventListener("error", function (event) {
    if (current === null) return;
    if (unread && !(event.error instanceof SyntaxError)) {
      event.preventDefault();
      fail(current, "This line cannot be read. Write it in a simpler way.", unread);
      return;
    }
    var at = event.error && lineIn(event.error.stack);
    var line = at ? at.line : event.lineno - OFFSET;
    fail(current, event.error ? describe(event.error) : event.message, line, at ? at.column : event.colno);
    event.preventDefault();
  });

  window.addEventListener("unhandledrejection", function (event) {
    if (current === null) return;
    var at = lineIn(event.reason && event.reason.stack);
    fail(current, describe(event.reason), at && at.line, at && at.column);
    event.preventDefault();
  });

  function svgOf(result) {
    if (typeof result === "string") return result;
    if (result && typeof result.svg === "string") return result.svg;
    return null;
  }

  // What a deck's saved script returns, as JSON text: `{slides: [...]}`. A script may return `deck.done()`, the deck builder
  // itself, a list of slides, or nothing (then what it built is taken).
  function stepsOf(result, deck) {
    var value = result === undefined || result === null ? deck : result;
    if (value && typeof value.done === "function") value = value.done();
    if (Array.isArray(value)) value = { slides: value };
    if (!value || !Array.isArray(value.slides)) throw new Error("The script must return deck.done(): the slides it made.");
    var text = JSON.stringify(value);
    if (text.length > MAX_STEPS) throw new Error("The slides the script made are larger than 1 MB.");
    return text;
  }

  function run(job) {
    current = job.id;
    if (typeof job.limitMs === "number") ends = clock() + job.limitMs;
    var kit = window.createKit(job.theme || {});
    var inputs = job.inputs && typeof job.inputs === "object" ? job.inputs : {};
    // A saved script of a deck builds slides: it is also given the deck builder, and answers with steps and not a picture.
    var wantsSteps = job.mode === "steps";
    var deck = wantsSteps && window.createDeckKit ? window.createDeckKit(kit.theme) : undefined;
    // Without the builder a script of a deck cannot run: it is told so, and not asked for a picture it was never to make.
    if (wantsSteps && !deck) {
      fail(job.id, "The deck builder did not load, so the script was not run.");
      return;
    }
    // Without the seal nothing runs.
    if (!seal) {
      fail(job.id, "The frame could not be closed, so the code was not run.");
      return;
    }
    seal(function (name) {
      var said = "<" + name + "> cannot be used here: the code reaches nothing outside its frame.";
      if (kit.warnings.length < 20 && kit.warnings.indexOf(said) < 0) kit.warnings.push(said);
    });
    var script = make("script");
    script.nonce = nonce;
    hideNonce();
    // Code the window could not read has no guard: it is only read here, to hear what is wrong with it, and never run.
    script.textContent = '"use strict";' + (job.unread ? "throw 0;" : "") + '\nasync function __generator(kit, inputs, theme, deck) {\n' + job.code + "\n}\n//# sourceURL=generator.js";
    unread = job.unread;
    document.head.appendChild(script);
    lock();
    // A syntax error has already been told by the error event above.
    if (finished) return;
    if (typeof window.__generator !== "function") {
      fail(job.id, "The code could not be read.");
      return;
    }
    Promise.resolve()
      .then(function () {
        return window.__generator(kit, inputs, kit.theme, deck);
      })
      .then(function (result) {
        if (deck) {
          var steps = stepsOf(result, deck);
          if (finished) return;
          finished = true;
          post({ type: "result", id: job.id, steps: steps, logs: logs, warnings: kit.warnings });
          return;
        }
        var svg = svgOf(result);
        if (svg === null) throw new Error("The code must return the SVG text, for example: return kit.svg(400, 300, body).");
        if (svg.length > MAX_SVG) throw new Error("The picture is larger than 1 MB.");
        if (!/<svg[\s>]/.test(svg)) throw new Error("What the code returned is not an SVG: it has no <svg> element.");
        if (finished) return;
        finished = true;
        post({ type: "result", id: job.id, svg: svg, logs: logs, warnings: kit.warnings });
      })
      .catch(function (err) {
        var at = lineIn(err && err.stack);
        fail(job.id, describe(err), at && at.line, at && at.column);
      });
  }

  window.addEventListener("message", function (event) {
    // Only the window that holds this frame may tell it what to run.
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.type !== "run" || typeof data.id !== "string" || typeof data.code !== "string") return;
    // One run in a frame: the next code gets a frame of its own.
    if (current !== null) return;
    run(data);
  });

  post({ type: "ready" });
})();
