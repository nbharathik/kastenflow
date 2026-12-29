// What a program says and what goes wrong in it, in words its writer can act on.
(() => {
  "use strict";
  const A = window.__anim;
  const logs = (A.logs = []);
  for (const name of ["log", "info", "warn", "error", "debug"]) {
    console[name] = (...parts) => {
      if (logs.length >= 50) return;
      logs.push(parts.map((p) => {
        if (typeof p === "string") return p;
        try {
          return JSON.stringify(p) ?? String(p);
        } catch {
          return String(p);
        }
      }).join(" ").slice(0, 300));
    };
  }

  /** The fault in words a writer can act on. */
  A.faultWords = (error) => {
    const said = (error?.message ?? String(error)).replace(/^Failed to execute '\w+' on '\w+': /, "");
    const missing = /^(?:Can't find variable: )?([A-Za-z_$][\w$]*) is not defined$/.exec(said)?.[1] ?? /^Can't find variable: ([\w$]+)$/.exec(said)?.[1];
    if (missing) {
      const near = A.nearest(missing, A.names());
      return `There is no “${missing}” here.${near ? ` Did you mean “${near}”?` : ""}`;
    }
    const early = /access '([\w$]+)' before initialization|access uninitialized variable\.?|Cannot access uninitialized/.exec(said);
    if (early) return `“${early[1] ?? "This name"}” is used before it has a value.${A.names().includes(early[1]) ? ` It is also a function of the library: give your own value another name, such as “${early[1]}1”.` : ""}`;
    const call = /^([\w$.]+) is not a function/.exec(said)?.[1];
    if (call?.includes(".")) return `${said}. A thing has: to, moveTo, moveBy, place, point, add, toFront, toBack, hide, show.`;
    return `${error?.name && error.name !== "Error" ? `${error.name}: ` : ""}${said}`;
  };
})();
