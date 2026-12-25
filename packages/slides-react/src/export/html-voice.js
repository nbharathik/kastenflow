// The person's voice in the exported web page: each slide's sound plays with the slide, its steps come when they came as it was
// recorded, and when it ends the page goes on to the next. A browser plays no sound before it is clicked, so the page asks once
// whether to play. This file is pasted into the page (see html-runtime.ts), and tested as it stands.

/** How long a slide without a sound stays, in milliseconds. */
export const QUIET_MS = 5000;

/** When each of `steps` steps comes, in milliseconds: as recorded, and what was not recorded spread over the rest of the sound. */
export function stepTimes(clicks, steps, ms) {
  const times = clicks.slice(0, steps);
  const from = times.length > 0 ? times[times.length - 1] : 0;
  const left = steps - times.length;
  for (let n = 1; n <= left; n++) times.push(Math.round(from + (Math.max(0, ms - from) * n) / (left + 1)));
  return times;
}

const stepsOf = (section) => section.querySelectorAll(":scope > .fragment");
const taken = (section) => section.querySelectorAll(":scope > .fragment.visible").length;

/**
 * Puts the question and the button into `host` and plays from then on. `voice.slides` says by a slide's id which of `voice.sounds` it has
 * (`at`), how long that is (`ms`) and its `clicks`. `makeSound` is for tests.
 */
export function attachVoice(reveal, host, voice, loop, makeSound = () => new Audio()) {
  const doc = host.ownerDocument;
  const sound = makeSound();
  let on = false;
  let quiet = null;
  let frame = 0;
  let times = [];

  const press = (words, act) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "ks-voice-button";
    button.textContent = words;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      act();
    });
    return button;
  };
  const bar = doc.createElement("div");
  bar.className = "ks-voice-bar";
  const toggle = press("Play with voice", () => (on ? stop() : start()));
  bar.append(toggle);
  const asks = doc.createElement("div");
  asks.className = "ks-voice-ask";
  asks.setAttribute("role", "dialog");
  asks.setAttribute("aria-label", "This talk has a voice");
  const words = doc.createElement("p");
  words.textContent = "This talk has a voice. It goes from slide to slide by itself.";
  const play = press("Play the talk", () => start());
  play.classList.add("is-first");
  asks.append(words, play, press("Read it myself", () => asks.remove()));
  // The keys of the show are not for the question's buttons.
  for (const part of [asks, bar]) part.addEventListener("keydown", (event) => event.key !== "Escape" && (event.key === "Enter" || event.key === " ") && event.stopPropagation());
  host.append(bar, asks);

  function rest() {
    cancelAnimationFrame(frame);
    clearTimeout(quiet);
    sound.pause();
  }
  function stop() {
    on = false;
    rest();
    toggle.textContent = "Play with voice";
  }
  function start() {
    asks.remove();
    on = true;
    toggle.textContent = "Pause the voice";
    // Moving on by itself after some seconds would talk over it, and on a phone the slides in one long column would not follow it.
    reveal.configure({ autoSlide: 0, scrollActivationWidth: 0 });
    // Paused in the middle of this slide: on from there.
    if (sound.dataset.slide === idHere() && sound.currentTime > 0 && !sound.ended) run();
    else begin();
  }
  const idHere = () => reveal.getCurrentSlide()?.getAttribute("data-slide") ?? "";

  function begin() {
    rest();
    const section = reveal.getCurrentSlide();
    if (!section) return;
    const id = idHere();
    const take = voice.slides[id];
    const steps = stepsOf(section).length;
    if (!take) {
      const each = QUIET_MS / (steps + 1);
      const turn = () => (taken(section) < steps ? (reveal.nextFragment(), (quiet = setTimeout(turn, each))) : next());
      quiet = setTimeout(turn, each);
      return;
    }
    times = stepTimes(take.clicks, steps, take.ms);
    sound.dataset.slide = id;
    sound.src = voice.sounds[take.at];
    // Come to in the middle of its steps: from where they were said.
    const step = taken(section);
    if (step > 0) sound.currentTime = (times[step - 1] ?? 0) / 1000;
    run();
  }
  function run() {
    // A sound cut short by the next slide's is no refusal: that one plays.
    Promise.resolve(sound.play()).then(follow, (problem) => on && problem?.name !== "AbortError" && stop());
  }
  function follow() {
    if (!on) return;
    const section = reveal.getCurrentSlide();
    const step = section ? taken(section) : 0;
    if (section && step < times.length && sound.currentTime * 1000 >= times[step]) reveal.nextFragment();
    frame = requestAnimationFrame(follow);
  }
  function next() {
    const section = reveal.getCurrentSlide();
    while (section && taken(section) < stepsOf(section).length) reveal.nextFragment();
    const { h } = reveal.getIndices();
    if (h + 1 < reveal.getHorizontalSlides().length) reveal.slide(h + 1, 0);
    else if (loop) reveal.slide(0, 0);
    else stop();
  }
  sound.addEventListener("ended", () => on && next());
  reveal.on("slidechanged", () => on && begin());
  reveal.on("paused", rest);
  reveal.on("resumed", () => on && start());
  return { start, stop, playing: () => on };
}
