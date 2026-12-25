// The overlay a person draws a box on. `pickArea` runs inside the tab (the
// browser sends its text there), so it uses nothing but what it holds itself.
// It reads nothing of the page: it says where the box is, and the background
// takes the picture once the overlay is gone.
/** Runs in the page. Dims it until a box was drawn, or Escape was pressed. */
export function pickArea() {
    const id = "kasten-area-overlay";
    document.getElementById(id)?.remove();
    const cover = document.createElement("div");
    cover.id = id;
    cover.tabIndex = -1;
    cover.setAttribute("role", "dialog");
    cover.setAttribute("aria-label", "Drag over the area to keep in KastenFlow. Escape cancels.");
    // Set one by one: a page's own rules on styles do not hold these up. `all` keeps the page's look away.
    const style = (el, rules) => {
        for (const [name, value] of Object.entries(rules))
            el.style.setProperty(name, value, "important");
    };
    style(cover, { all: "initial", position: "fixed", inset: "0", width: "100%", height: "100%", "max-width": "none", "max-height": "none", margin: "0", padding: "0", border: "0", background: "rgba(20, 20, 20, 0.32)", cursor: "crosshair", "z-index": "2147483647", overflow: "hidden", "touch-action": "none", "user-select": "none", outline: "none" });
    const hint = document.createElement("div");
    hint.textContent = "Drag over the area to keep. Escape cancels.";
    style(hint, { all: "initial", position: "absolute", top: "16px", left: "50%", transform: "translateX(-50%)", padding: "8px 12px", "border-radius": "8px", background: "#1f1f1f", color: "#ffffff", font: "13px/1.4 system-ui, sans-serif", "white-space": "nowrap", "pointer-events": "none" });
    const box = document.createElement("div");
    // Its shadow dims everything around it, and nothing in it.
    style(box, { all: "initial", position: "absolute", display: "none", "box-sizing": "border-box", outline: "1px solid #ffffff", "box-shadow": "0 0 0 200vmax rgba(20, 20, 20, 0.45)", "pointer-events": "none" });
    cover.append(box, hint);
    let from = null;
    const rect = (event) => {
        const x = Math.max(0, Math.min(event.clientX, innerWidth));
        const y = Math.max(0, Math.min(event.clientY, innerHeight));
        return { x: Math.min(x, from.x), y: Math.min(y, from.y), width: Math.abs(x - from.x), height: Math.abs(y - from.y) };
    };
    const end = () => {
        cover.remove();
        removeEventListener("keydown", key, true);
    };
    const key = (event) => {
        // Asked for again, a new overlay took this one's place: the key is that one's.
        if (!cover.isConnected)
            return removeEventListener("keydown", key, true);
        if (event.key !== "Escape")
            return;
        event.preventDefault();
        event.stopImmediatePropagation();
        end();
    };
    const reset = () => {
        from = null;
        style(box, { display: "none" });
        style(cover, { background: "rgba(20, 20, 20, 0.32)" });
    };
    cover.addEventListener("pointerdown", (event) => {
        if (event.button !== 0)
            return;
        event.preventDefault();
        from = { x: event.clientX, y: event.clientY };
        cover.setPointerCapture?.(event.pointerId);
        hint.remove();
    });
    cover.addEventListener("pointermove", (event) => {
        if (!from)
            return;
        const { x, y, width, height } = rect(event);
        style(cover, { background: "transparent" });
        style(box, { display: "block", left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    });
    cover.addEventListener("pointercancel", reset);
    cover.addEventListener("pointerup", (event) => {
        if (!from)
            return;
        const drawn = rect(event);
        // A click, or a hand that shook: draw again.
        if (drawn.width < 8 || drawn.height < 8)
            return reset();
        end();
        // Pinched larger, the window shows a part of the page: the picture is of that part.
        const view = window.visualViewport;
        const pinched = view && view.scale > 1.01 ? view : null;
        const area = { ...drawn, x: drawn.x - (pinched?.offsetLeft ?? 0), y: drawn.y - (pinched?.offsetTop ?? 0), viewWidth: pinched?.width ?? innerWidth, viewHeight: pinched?.height ?? innerHeight };
        const { runtime } = globalThis.chrome;
        // An extension that was updated meanwhile hears nothing: the person draws the box again.
        const tell = () => void runtime.sendMessage({ kind: "kasten-area", ...area }).catch(() => { });
        // Two frames on, the page is drawn without the overlay.
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(tell, 30)));
    });
    // The page stays where it is while a box is drawn.
    cover.addEventListener("wheel", (event) => event.preventDefault(), { passive: false });
    addEventListener("keydown", key, true);
    document.documentElement.append(cover);
    cover.focus({ preventScroll: true });
}
