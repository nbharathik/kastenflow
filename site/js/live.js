// The talk and the animation: a picture each, until somebody starts one. Then a
// closed frame takes the picture's place. It may run scripts and nothing else:
// it has no address of its own, so it cannot reach this page or its storage.

/** The page to run: its dark one where this page is dark and there is one. */
const addressOf = (start, dark) => (dark && start.dataset.darkHref) || start.getAttribute("href");

/** Whether the page is dark, by the visitor's choice or else the system's. */
const isDark = (doc) => {
  const chosen = doc.documentElement.dataset.theme;
  return chosen ? chosen === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};

export function setupLive(doc = document) {
  for (const root of doc.querySelectorAll("[data-live]")) setupOne(root, doc);
}

function setupOne(root, doc) {
  const start = root.querySelector("[data-start]");
  const slides = [...root.querySelectorAll("[data-slide]")];
  const title = start.querySelector("img").alt;
  let frame = null;

  function run(slide = 0) {
    // The talk reads the slide in its address once, as it starts, so each slide asked for gets a frame of its own.
    const next = doc.createElement("iframe");
    next.setAttribute("sandbox", "allow-scripts");
    next.allowFullscreen = true;
    next.title = title;
    next.src = addressOf(start, isDark(doc)) + (slides.length ? `#/${slide}` : "");
    next.addEventListener("load", () => next.focus());
    (frame ?? start).replaceWith(next);
    frame = next;
    frame.focus();
  }

  // With a modifier key the links do what links do: open in a tab of their own.
  const plain = (event) => !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
  start.addEventListener("click", (event) => {
    if (!plain(event)) return;
    event.preventDefault();
    run();
  });
  for (const link of slides) {
    link.addEventListener("click", (event) => {
      if (!plain(event)) return;
      event.preventDefault();
      run(Number(link.dataset.slide));
    });
  }

  // An animation in the page's colours changes with them.
  if (!("themed" in root.dataset)) return;
  const again = () => {
    if (frame && frame.getAttribute("src") !== addressOf(start, isDark(doc))) frame.src = addressOf(start, isDark(doc));
  };
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", again);
  new doc.defaultView.MutationObserver(again).observe(doc.documentElement, { attributeFilter: ["data-theme"] });
}
