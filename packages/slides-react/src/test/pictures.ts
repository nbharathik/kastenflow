// jsdom loads no pictures and never says so. A browser always answers, with "load" or with "error", and code that asks how large
// a picture is waits for that. So a picture that only the code has, and that is given an address in memory, answers here as one
// that cannot be opened. One that stands on the page is left alone, and a test file that runs without a page has none.

if (typeof HTMLImageElement !== "undefined") {
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src")!;
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    ...src,
    set(this: HTMLImageElement, value: string) {
      src.set!.call(this, value);
      if (String(value).startsWith("blob:")) queueMicrotask(() => void (this.isConnected || this.dispatchEvent(new Event("error"))));
    },
  });
}
