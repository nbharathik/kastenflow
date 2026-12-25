// The keyboard is the show's: a key that nothing in the picture has a use for is handed on. The pointer is told of as well, for a
// second window that follows this one, and for the row of buttons that comes with it.
(() => {
  "use strict";
  const A = window.__anim;
  const { real } = A;
  const post = (message) => real.post(message, "*");

  let told = 0;
  const typing = () => {
    const at = document.activeElement;
    return Boolean(at && (at.isContentEditable || at.nodeName === "TEXTAREA" || at.nodeName === "SELECT" || (at.nodeName === "INPUT" && !/^(?:button|checkbox|radio|range|submit|reset|color)$/.test(at.type))));
  };
  // What a show has a use for: its letters, its figures (a slide's number) and the marks that clickers type.
  const KEYS = new Set([..."aAbBdDeEgGhHlLmMnNoOpPqQrRsStTvVwWfFzZ0123456789?.,:;/+=-", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "Escape", " ", "Enter"]);
  real.listen.call(window, "keydown", (e) => {
    if (e.taken || e.defaultPrevented || typing() || e.ctrlKey || e.metaKey || e.altKey || !KEYS.has(e.key)) return;
    e.preventDefault();
    post({ type: "key", key: e.key, shift: e.shiftKey });
  });
  for (const kind of ["pointerdown", "pointermove", "pointerup"]) {
    let sent = 0;
    real.listen.call(window, kind, (e) => {
      if (A.echo) return;
      if (kind === "pointerup") real.later(() => post({ type: "focus", typing: typing() }), 0);
      // An own page listens to the pointer itself, so the other window is told where it goes.
      if (!A.webNow || (kind === "pointermove" && real.now() - sent < 30)) return;
      sent = real.now();
      post({ type: "pointer", kind, x: e.clientX, y: e.clientY, down: e.buttons > 0 });
    }, true);
  }
  real.listen.call(window, "pointermove", () => {
    if (real.now() - told < 200) return;
    told = real.now();
    post({ type: "over" });
  }, true);
})();
