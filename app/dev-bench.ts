// The benchmark harness's results writer: `POST /__bench` on the dev and
// preview servers saves a report under dev/perf/results/. Loopback only, and
// never part of a build.

import { mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { Connect, Plugin } from "vite";

import { resultsFile } from "./src/dev/bench/results-file.ts";

const MAX_BYTES = 2 * 1024 * 1024;
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function answer(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

/**
 * Another site open in the same browser also posts from loopback, so the page
 * must be this server's own: its Origin (sent on every cross-site POST) names
 * this host, and the JSON content type makes a cross-site request ask first,
 * which this server never answers.
 */
export function ownPage(headers: IncomingMessage["headers"]): boolean {
  if (!(headers["content-type"] ?? "").startsWith("application/json")) return false;
  const origin = headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === headers.host;
  } catch {
    return false;
  }
}

const handler: Connect.NextHandleFunction = (req: IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
  if (req.method !== "POST") return next();
  if (!LOOPBACK.has(req.socket.remoteAddress ?? "")) return answer(res, 403, { ok: false, error: "Loopback only" });
  if (!ownPage(req.headers)) return answer(res, 403, { ok: false, error: "This server's own page only" });
  const chunks: Buffer[] = [];
  let size = 0;
  let refused = false;
  req.on("data", (chunk: Buffer) => {
    if (refused) return;
    size += chunk.length;
    if (size > MAX_BYTES) {
      refused = true;
      answer(res, 413, { ok: false, error: "Report too large" });
      return;
    }
    chunks.push(chunk);
  });
  req.on("end", () => {
    if (refused) return;
    try {
      const report = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { scenario: unknown; env: unknown };
      const file = resultsFile(report, new Date());
      const target = resolve(root, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, JSON.stringify(report, null, 2) + "\n");
      answer(res, 200, { ok: true, file });
    } catch (error) {
      answer(res, 400, { ok: false, error: error instanceof Error ? error.message : "Bad report" });
    }
  });
};

export function benchResults(): Plugin {
  return {
    name: "kasten-bench-results",
    configureServer(server) {
      server.middlewares.use("/__bench", handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use("/__bench", handler);
    },
  };
}
