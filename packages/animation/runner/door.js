// The outer one of the two frames of an animation or a code picture. A frame may always lead itself to another address, and an address can carry words with it.
// What a frame inside another one may open is up to the outer one's policy, and this policy allows no address at all. So the program
// runs in the inner frame, and this page does nothing but hand messages through.
(() => {
  "use strict";
  const read = (id) => JSON.parse(document.getElementById(id).textContent || "null");
  const page = read("page");
  // An animation that stands alone in an exported page brings its own work with it: nobody outside has to say anything. One without words
  // for its button has none: the deck around it says when it goes on, and hears its keys.
  const job = read("job");
  const out = (message) => window.parent.postMessage(message, "*");
  const inner = document.createElement("iframe");
  inner.setAttribute("sandbox", "allow-scripts");
  inner.title = document.title;
  let spoke = false;
  let loads = 0;

  const give = (message) => inner.contentWindow?.postMessage(message, "*", (message.fonts ?? []).map((f) => f.data).filter((d) => d instanceof ArrayBuffer));

  // A web view that does not let the inner page in: it runs here instead, still sealed, without the second wall.
  const alone = () => {
    if (spoke || job) return;
    spoke = true;
    out({ type: "alone" });
    window.removeEventListener("message", hear);
    document.open();
    document.write(page);
    document.close();
  };

  // --- Standing alone: one button, for the beginning and for the next step ----------------------------------------------------------------
  const button = document.createElement("button");
  button.type = "button";
  button.hidden = true;
  let steps = [];
  let now = { step: 0, time: 0, playing: false };
  const label = () => {
    const last = now.step >= steps.length - 1;
    button.hidden = now.playing || steps.length === 0;
    button.textContent = !now.resting ? job.words.play : last ? job.words.again : job.words.next;
  };
  button.onclick = () => give({ type: "play" });
  // The page around it may have the still behind this frame, for a reader that runs nothing: it is covered once there is more to see.
  const cover = (on) => (document.documentElement.style.background = on ? job.load.theme.background : "");
  const own = (message) => {
    if (message.type === "ready") give({ ...job.load, sharp: Math.min(4, Math.max(0.5, (innerWidth / job.load.width) * (devicePixelRatio || 1))) });
    if (!job.words) return;
    if (message.type === "built") steps = message.steps;
    if (message.type === "state") now = message;
    if (message.type === "state" || message.type === "error") cover(message.type === "state");
    if (message.type === "error") steps = [];
    if (message.type === "key") {
      if ([" ", "Enter", "ArrowRight", "PageDown"].includes(message.key)) give({ type: now.playing ? "pause" : "play" });
      if (["ArrowLeft", "PageUp"].includes(message.key)) give({ type: "go", step: Math.max(0, now.step - 1), end: true, play: false });
    }
    label();
  };

  const hear = (e) => {
    if (!e.data || typeof e.data !== "object") return;
    if (e.source === inner.contentWindow) {
      spoke = true;
      if (job) own(e.data);
      out(e.data);
    } else if (e.source === window.parent) give(e.data);
  };
  window.addEventListener("message", hear);
  inner.addEventListener("load", () => {
    if (++loads > 1) out({ type: "error", message: "The program tried to leave its frame and was ended.", line: null });
  });
  document.addEventListener("securitypolicyviolation", (e) => e.effectiveDirective === "frame-src" && !spoke && alone());
  setTimeout(alone, 4000);
  inner.srcdoc = page;
  document.body.append(inner);
  if (job?.words) document.body.append(button);
})();
