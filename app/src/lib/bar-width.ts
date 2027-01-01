// How much room a scroll bar takes on this computer, for the styles: `--bar`.
// Nothing where it lies over what it scrolls (a Mac), about 10 px on Windows.
// The boxes that keep its room (styles.css) take it off their own margin, so
// that both sides look the same.

let drawnAt = 0;

/** Reads the width, and again when the window is zoomed, which changes it. */
export function watchBarWidth(): void {
  measure();
  window.addEventListener("resize", () => {
    if (window.devicePixelRatio !== drawnAt) measure();
  });
}

function measure(): void {
  drawnAt = window.devicePixelRatio;
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;visibility:hidden;width:60px;height:60px;overflow:scroll";
  document.body.append(box);
  document.documentElement.style.setProperty("--bar", `${box.offsetWidth - box.clientWidth}px`);
  box.remove();
}
