// What the app and an AI assistant see of a picture: the still of a moment as an SVG of its own, and a report of what stands where, so
// that words outside the picture, words over words, small or pale words can be told in words.
(() => {
  "use strict";
  const A = window.__anim;
  const { round } = A;

  const DROP = ["data-hit", "data-target", "data-w", "role", "tabindex", "aria-label", "aria-valuenow", "aria-valuemin", "aria-valuemax", "aria-valuetext", "aria-checked", "style", "id"];
  /** The picture as SVG text without anything of the frame: what is hidden is left out, and each line of words keeps its width. */
  const cleanCopy = () => {
    const copy = A.root.cloneNode(true);
    for (const node of [...copy.querySelectorAll('[display="none"],[data-hit]')]) node.remove();
    for (const span of copy.querySelectorAll("tspan[data-w]")) {
      // Fonts are not loaded in an SVG shown as a picture: with its length written in, a line has its place whatever font draws it.
      if (Number(span.dataset.w) > 8) {
        span.setAttribute("textLength", span.dataset.w);
        span.setAttribute("lengthAdjust", "spacingAndGlyphs");
      }
    }
    for (const node of copy.querySelectorAll("*")) {
      for (const name of DROP) node.removeAttribute(name);
      // In one order always, so the same picture is the same text however it was reached.
      const names = node.getAttributeNames();
      if (names.every((name, i) => !i || names[i - 1] < name)) continue;
      const values = names.sort().map((name) => [name, node.getAttribute(name)]);
      for (const [name] of values) node.removeAttribute(name);
      for (const [name, value] of values) node.setAttribute(name, value);
    }
    for (const text of copy.querySelectorAll("text")) if (/^\s|\s{2}|\s$/.test(text.textContent)) text.setAttribute("xml:space", "preserve");
    // A group that holds nothing any more, and one that says nothing.
    for (const g of [...copy.querySelectorAll("g")].reverse()) {
      if (!g.firstChild) g.remove();
      else if (g.attributes.length === 0) g.replaceWith(...g.childNodes);
    }
    return copy;
  };
  const byLibrary = (node) => node === A.stage || node.nodeName === "SCRIPT" || node.nodeName === "STYLE";
  /** Whether the program made a page of its own (HTML), beside the things of the library. */
  A.hasPage = () => [...document.body.childNodes].some((n) => !byLibrary(n) && (n.nodeType === 1 || n.textContent.trim())) || [...A.stage.childNodes].some((n) => n !== A.root && !n.classList?.contains("layer"));

  /** What `seal.js` keeps out, said in words. */
  A.keptOut = (name) => (/frame|object|embed|portal/.test(name) ? "A page in a frame is not shown here." : `A <${name}> does nothing here and was left out: the picture can load nothing.${name === "link" ? " Write the styles in a <style>." : ""}`);

  /** What a page of the program's own cannot have here, said in words. */
  A.lookOver = () => {
    A.stage.className = "over";
    const nodes = [...document.querySelectorAll("body *")];
    const by = nodes.flatMap((node) => node.getAttributeNames().filter((name) => /^on/i.test(name)))[0];
    if (by) A.warn(`${by}="..." in HTML does not run here. Give the element an id and write document.getElementById("...").${by.toLowerCase()} = () => { ... }.`, null);
    if (nodes.some((node) => /^\s*(?:https?:)?\/\//i.test(node.getAttribute("src") ?? ""))) A.warn('A picture from the web is not loaded here. Make it an input of the file and write picture("name").', null);
    if (nodes.some((node) => node.nodeName === "SCRIPT")) A.warn("A <script> in HTML does not run here. Write its code in the program itself.", null);
  };

  A.still = () => {
    const layers = [...A.stage.querySelectorAll("canvas.layer")];
    const pictures = layers.map((c) => `<image x="0" y="0" width="${A.W}" height="${A.H}" href="${c.toDataURL("image/png")}"/>`).join("");
    const inside = new XMLSerializer().serializeToString(cleanCopy()).replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/ xmlns="[^"]*"/g, "");
    const page = A.hasPage() ? pageText() : "";
    return { svg: `${pictures}${page}${inside}`, plain: !page && !layers.length };
  };
  /** The program's own page as markup that stands by itself: its styles with it, its canvases as pictures. */
  const pageText = () => {
    const body = document.body.cloneNode(true);
    const [mine, theirs] = [body.querySelectorAll("canvas"), document.body.querySelectorAll("canvas")];
    mine.forEach((canvas, i) => {
      const from = theirs[i];
      if (from.classList.contains("layer")) return canvas.remove();
      const image = document.createElement("img");
      image.src = from.toDataURL("image/png");
      image.setAttribute("style", `${from.getAttribute("style") ?? ""}`);
      for (const c of from.classList) image.classList.add(c);
      if (from.id) image.id = from.id;
      canvas.replaceWith(image);
    });
    // Animations are held at this moment: their values are written in.
    const [a, b] = [body.querySelectorAll("*"), document.body.querySelectorAll("*")];
    const moving = new Set((document.getAnimations?.() ?? []).map((m) => m.effect?.target).filter(Boolean));
    if (a.length === b.length) b.forEach((node, i) => {
      if (!moving.has(node)) return;
      const now = getComputedStyle(node);
      a[i].setAttribute("style", `${node.getAttribute("style") ?? ""};animation:none;transition:none;transform:${now.transform};opacity:${now.opacity};color:${now.color};background-color:${now.backgroundColor};left:${now.left};top:${now.top};width:${now.width};height:${now.height}`);
    });
    body.querySelector("#things")?.remove();
    for (const script of body.querySelectorAll("script")) script.remove();
    const styles = [...document.head.querySelectorAll("style")].filter((s) => !s.dataset.own).map((s) => s.textContent).join("\n");
    // A `body` again, so that what the page's styles say of theirs holds in the picture too.
    const holder = document.createElement("body");
    const own = document.body.getBoundingClientRect();
    holder.setAttribute("style", `color:${A.css("text")};font-family:${A.theme.font};${document.body.getAttribute("style") ?? ""};position:relative;box-sizing:border-box;width:${round(own.width)}px;height:${round(own.height)}px;overflow:hidden`);
    if (styles) holder.appendChild(Object.assign(document.createElement("style"), { textContent: styles }));
    holder.append(...body.childNodes);
    return `<foreignObject x="0" y="0" width="${A.W}" height="${A.H}">${new XMLSerializer().serializeToString(holder)}</foreignObject>`;
  };

  // --- The report ------------------------------------------------------------------------------------------------------------------------------
  const solid = (node) => {
    let part = 1;
    for (let n = node; n && n !== A.stage && n.nodeType === 1; n = n.parentNode) {
      if (n.getAttribute("display") === "none") return 0;
      part *= n.ownerSVGElement ? Number(n.getAttribute("opacity") ?? 1) : Number(getComputedStyle(n).opacity);
    }
    return part;
  };
  const ownerOf = (node) => {
    for (let n = node; n; n = n.parentNode) if (n.__thing) return n.__thing;
    return null;
  };
  const lineOf = (node) => ownerOf(node)?.line ?? null;
  const nameOf = (thing) => (thing?.name ? `“${thing.name}”` : `a ${{ rect: "box", path: "curve", codeLine: "line" }[thing?.kind] ?? thing?.kind ?? "shape"}`);

  /** Whether a shape painted later hides a good part of a line of words: asked at a few points of the letters. */
  const hides = ({ node, colour, picture }, [l, t, r, b]) => {
    if (picture) return true;
    if (!colour || colour[3] < 0.5) return false;
    const back = node.getScreenCTM().inverse();
    let hit = 0;
    for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const y of [0.35, 0.5, 0.65]) if (node.isPointInFill(onScreen(l + (r - l) * x, t + (b - t) * y).matrixTransform(back))) hit++;
    return hit >= 3;
  };
  /** Whether a line painted later runs through the letters: through the middle of them, and not only along their edge. */
  const strikes = (node, [l, t, r, b]) => {
    const length = node.getTotalLength();
    const to = node.getScreenCTM();
    const [from, till] = [t + (b - t) * 0.3, b - (b - t) * 0.3];
    const count = Math.min(400, Math.ceil(length / 3));
    let run = 0;
    for (let i = 0; i <= count; i++) {
      const p = inPicture(node.getPointAtLength((length * i) / count).matrixTransform(to));
      const inside = p.x > l + 2 && p.x < r - 2 && p.y > from && p.y < till;
      run = inside ? run + 1 : 0;
      if (run >= 2) return true;
    }
    return false;
  };
  const scale = () => A.W / (A.real.width() || A.W);
  const onScreen = (x, y) => new DOMPoint(x / scale(), y / scale());
  const inPicture = (p) => ({ x: p.x * scale(), y: p.y * scale() });
  /** The contrast of words of a page with what stands behind them, or 21 where that is a picture and cannot be told. */
  const contrastOf = (node, colour, paper) => {
    const layers = [];
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (style.backgroundImage !== "none") return 21;
      const c = A.rgba(style.backgroundColor);
      if (c && c[3] > 0) layers.push(c);
      if (c && c[3] > 0.99) break;
    }
    if (!(layers.at(-1)?.[3] > 0.99) && document.querySelector("canvas")) return 21;
    let ground = paper;
    for (const c of layers.reverse()) ground = A.over(c, ground);
    const ink = A.rgba(colour) ?? [0, 0, 0, 1];
    return round(A.contrast(A.over(ink, ground), ground));
  };
  /** What is in the picture at this moment, in its own units. */
  A.report = () => {
    // Measured against the frame itself: a page of the program's own can put everything else anywhere.
    const frame = { left: 0, top: 0 };
    const k = A.W / (A.real.width() || A.W);
    const place = (r) => [round((r.left - frame.left) * k), round((r.top - frame.top) * k), round((r.right - frame.left) * k), round((r.bottom - frame.top) * k)];
    const paper = A.rgba("background") ?? [255, 255, 255, 1];
    const words = [];
    const shapes = [];
    let seen = 0;
    const nodes = [...A.root.querySelectorAll("path,image,text")];
    nodes.forEach((node, order) => {
      if (node.hasAttribute("data-hit") || node.parentNode.__thing?.name === "tip") return;
      const part = solid(node);
      if (part < 0.05) return;
      const box = place(node.getBoundingClientRect());
      if (box[2] <= 0 || box[3] <= 0 || box[0] >= A.W || box[1] >= A.H) {
        if (node.nodeName !== "text") return;
      } else seen++;
      if (node.nodeName !== "text") {
        const fill = node.nodeName === "image" ? null : A.rgba(node.getAttribute("fill"));
        const line = node.nodeName === "path" ? A.rgba(node.getAttribute("stroke")) : null;
        if (fill || line || node.nodeName === "image") {
          const strong = (name) => Number(node.getAttribute(`${name}-opacity`) ?? 1) * part;
          shapes.push({ node, order, box, thing: ownerOf(node), colour: fill && [fill[0], fill[1], fill[2], strong("fill")], line: line && strong("stroke") > 0.35, picture: node.nodeName === "image" });
        }
        return;
      }
      const said = node.textContent.trim();
      if (!said || part < 0.4) return;
      const m = node.getScreenCTM();
      const size = Number(node.getAttribute("font-size")) * Math.hypot(m.a, m.b) * k;
      for (const span of node.children.length ? [node] : []) {
        // The room of the letters themselves, without the space between lines.
        const h = box[3] - box[1];
        const lines = new Set([...span.children].map((c) => c.getAttribute("y"))).size || 1;
        const trim = Math.min(h * 0.16, (size * 0.25) / 1);
        words.push({ node, text: said.slice(0, 60), box: [box[0], box[1] + trim, box[2], box[3] - trim], size: round(size), solid: round(part), lines, line: lineOf(node), order, weight: Number(node.getAttribute("font-weight") ?? 400), fill: A.rgba(node.getAttribute("fill")) });
      }
    });
    for (const word of words) {
      const mid = [(word.box[0] + word.box[2]) / 2, (word.box[1] + word.box[3]) / 2];
      let ground = paper;
      for (const shape of shapes) if (shape.colour && shape.order < word.order && mid[0] > shape.box[0] && mid[0] < shape.box[2] && mid[1] > shape.box[1] && mid[1] < shape.box[3]) ground = A.over(shape.colour, ground);
      word.contrast = word.fill ? round(A.contrast(A.over([word.fill[0], word.fill[1], word.fill[2], 1], ground), ground)) : 21;
      const over = shapes.filter((s) => s.order > word.order && s.box[0] < word.box[2] && s.box[2] > word.box[0] && s.box[1] < word.box[3] && s.box[3] > word.box[1]);
      const cover = over.find((s) => hides(s, word.box)) ?? over.find((s) => s.line && strikes(s.node, word.box));
      if (cover) word.under = { by: nameOf(cover.thing), line: cover.thing?.line ?? null, struck: !hides(cover, word.box) };
      delete word.fill;
      delete word.order;
      delete word.node;
    }
    if (A.hasPage()) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest("svg#things,script,style") || !node.textContent.trim()) continue;
        const part = solid(parent);
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (part < 0.4 || !r.width) continue;
        const style = getComputedStyle(parent);
        words.push({ text: node.textContent.trim().slice(0, 60), box: place(r), size: round(Number.parseFloat(style.fontSize) * k), solid: round(part), lines: 1, line: null, weight: Number(style.fontWeight) || 400, contrast: contrastOf(parent, style.color, paper) });
      }
      seen += document.body.querySelectorAll("*").length > 2 ? 1 : 0;
    }
    // Whole things that are cut off by the edge. A curve or a line may run out of the picture on purpose, and so may what covers it all.
    const out = [];
    for (const thing of A.things) {
      if (!["circle", "ellipse", "rect", "formula", "picture", "icon", "control"].includes(thing.kind) || !thing.node.isConnected || solid(thing.node) < 0.4) continue;
      const [l, t, r, b] = thing.stageBox();
      const over = Math.max(-l, -t, r - A.W, b - A.H);
      if (over > 4 && r > 0 && b > 0 && l < A.W && t < A.H && !((l <= 0 && r >= A.W) || (t <= 0 && b >= A.H))) out.push({ name: `The ${thing.name ?? thing.kind}`, line: thing.line });
    }
    // A canvas layer counts as something to see when any of it is painted.
    for (const canvas of A.stage.querySelectorAll("canvas")) {
      const small = document.createElement("canvas");
      small.width = 48;
      small.height = 27;
      const ctx = small.getContext("2d");
      ctx.drawImage(canvas, 0, 0, 48, 27);
      if (ctx.getImageData(0, 0, 48, 27).data.some((v, i) => i % 4 === 3 && v > 8)) seen++;
    }
    return { words, seen, out: out.slice(0, 20), cost: round(A.cost ?? 0) };
  };
  /** A short mark of what is drawn now: two moments with the same mark look the same. */
  A.mark = () => {
    let text = "";
    try {
      text = A.still().svg;
    } catch {
      return "";
    }
    let h = 5381;
    for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
    return `${h.toString(36)}-${text.length}`;
  };
})();
