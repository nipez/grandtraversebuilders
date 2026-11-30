/**
 * Unit + integration checks for functions/_middleware.js redirect logic.
 *
 * Usage:
 *   node scripts/test-middleware-redirects.mjs
 *   BASE_URL=http://127.0.0.1:8788 node scripts/test-middleware-redirects.mjs
 *
 * Without BASE_URL: pure unit tests of resolveSpecialRedirect / onRequest.
 * With BASE_URL: also curl each URL and assert a single 301 hop to HTTP 200.
 */

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  decodeAndNormalize,
  onRequest,
  resolveSpecialRedirect,
  stripOptionalSuffix,
} from "../functions/_middleware.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const BASE_URL = process.env.BASE_URL || "";

let passed = 0;
let failed = 0;
const lines = [];

function log(msg) {
  lines.push(msg);
  console.log(msg);
}

function assert(cond, msg) {
  if (cond) {
    passed++;
    log(`  PASS  ${msg}`);
  } else {
    failed++;
    log(`  FAIL  ${msg}`);
  }
}

function mockContext(pathname, { nextStatus = 200 } = {}) {
  return {
    request: new Request(`https://grandtraversebuilders.com${pathname}`),
    env: {
      ASSETS: {
        fetch: async () =>
          new Response("<html>404</html>", {
            status: 200,
            headers: { "content-type": "text/html" },
          }),
      },
    },
    next: async () =>
      new Response("ok", {
        status: nextStatus,
        headers: { "content-type": "text/plain" },
      }),
  };
}

log("=== Unit: decodeAndNormalize / stripOptionalSuffix ===");
assert(
  decodeAndNormalize("/business/h%c3%b6rmann-innovative-door-systems") ===
    "/business/hörmann-innovative-door-systems",
  "lowercase %c3%b6 decodes to NFC ö"
);
assert(
  decodeAndNormalize("/business/H%C3%B6rmann-innovative-door-systems.html") ===
    "/business/Hörmann-innovative-door-systems.html",
  "mixed-case path + uppercase %C3%B6"
);
assert(
  decodeAndNormalize("/business/ho%CC%88rmann-innovative-door-systems") ===
    "/business/hörmann-innovative-door-systems",
  "NFD o+combining-diaeresis normalizes to NFC ö"
);
assert(
  stripOptionalSuffix("/business/kräm-construction-design/") ===
    "/business/kräm-construction-design",
  "strip trailing slash"
);
assert(
  stripOptionalSuffix("/business/kräm-construction-design.html") ===
    "/business/kräm-construction-design",
  "strip trailing .html"
);

log("");
log("=== Unit: resolveSpecialRedirect (umlaut + JS-fragment) ===");
const umlautCases = [
  [
    "/business/h%c3%b6rmann-innovative-door-systems",
    "/business/hormann-innovative-door-systems",
  ],
  [
    "/business/H%C3%B6rmann-innovative-door-systems.html",
    "/business/hormann-innovative-door-systems",
  ],
  [
    "/business/kr%c3%a4m-construction-design/",
    "/business/kram-construction-design",
  ],
  [
    "/business/hörmann-innovative-door-systems",
    "/business/hormann-innovative-door-systems",
  ],
  [
    "/business/ho%CC%88rmann-innovative-door-systems",
    "/business/hormann-innovative-door-systems",
  ],
  [
    "/business/kra%CC%88m-construction-design.html",
    "/business/kram-construction-design",
  ],
];
for (const [path, dest] of umlautCases) {
  assert(
    resolveSpecialRedirect(path) === dest,
    `${path} → ${dest}`
  );
}

assert(
  resolveSpecialRedirect("/business/'+encodeURIComponent(b.s)+'") === "/",
  "/business/'+encodeURIComponent(b.s)+' → /"
);
assert(
  resolveSpecialRedirect("/business/${b.s}") === "/",
  "existing template leak ${b.s} still → /"
);
assert(
  resolveSpecialRedirect("/category/undefined") === "/categories",
  "existing category undefined still → /categories"
);

log("");
log("=== Unit: unaffected paths return null (fall through) ===");
const unaffected = [
  "/business/advantage-electric",
  "/category/electrical-contractors",
  "/blog/",
  "/sitemap.xml",
  "/07a8cebdaa07da33e0ad820b1a1ec2de.txt",
];
for (const path of unaffected) {
  assert(
    resolveSpecialRedirect(path) === null,
    `${path} → null (no redirect)`
  );
}

log("");
log("=== Unit: onRequest status / Location ===");
async function checkOnRequest(path, expectStatus, expectLocation) {
  const res = await onRequest(mockContext(path));
  const loc = res.headers.get("location");
  const okStatus = res.status === expectStatus;
  const okLoc =
    expectLocation == null
      ? true
      : loc === `https://grandtraversebuilders.com${expectLocation}`;
  assert(
    okStatus && okLoc,
    `onRequest(${path}) → ${expectStatus}${
      expectLocation ? ` Location=${expectLocation}` : ""
    } (got ${res.status}${loc ? ` ${loc}` : ""})`
  );
}

await checkOnRequest(
  "/business/h%c3%b6rmann-innovative-door-systems",
  301,
  "/business/hormann-innovative-door-systems"
);
await checkOnRequest(
  "/business/H%C3%B6rmann-innovative-door-systems.html",
  301,
  "/business/hormann-innovative-door-systems"
);
await checkOnRequest(
  "/business/kr%c3%a4m-construction-design/",
  301,
  "/business/kram-construction-design"
);
await checkOnRequest(
  "/business/'+encodeURIComponent(b.s)+'",
  301,
  "/"
);
await checkOnRequest("/07a8cebdaa07da33e0ad820b1a1ec2de.txt", 200, null);
await checkOnRequest("/business/advantage-electric", 200, null);

log("");
log("=== Static targets exist on disk (200 candidates) ===");
const targets = [
  "business/hormann-innovative-door-systems.html",
  "business/kram-construction-design.html",
  "business/advantage-electric.html",
  "category/electrical-contractors.html",
  "index.html",
  "sitemap.xml",
  "07a8cebdaa07da33e0ad820b1a1ec2de.txt",
];
for (const rel of targets) {
  assert(existsSync(join(ROOT, rel)), `exists ${rel}`);
}

if (BASE_URL) {
  log("");
  log(`=== Live hop checks against ${BASE_URL} ===`);
  async function hopCheck(path, expectFinalPath) {
    const url = new URL(path, BASE_URL).toString();
    // First request: expect exactly one 301
    const r1 = await fetch(url, { redirect: "manual" });
    const loc = r1.headers.get("location");
    let locPath = null;
    try {
      locPath = loc ? new URL(loc).pathname : null;
    } catch {
      locPath = loc;
    }
    assert(
      r1.status === 301 && locPath === expectFinalPath,
      `GET ${path} → 301 ${expectFinalPath} (got ${r1.status} ${locPath})`
    );
    if (r1.status !== 301 || !loc) return;

    // Follow Location once; expect 200 and no further redirect
    const r2 = await fetch(loc, { redirect: "manual" });
    const loc2 = r2.headers.get("location");
    assert(
      r2.status === 200 && !loc2,
      `  follow → 200 no further redirect (got ${r2.status}${
        loc2 ? ` → ${loc2}` : ""
      })`
    );
  }

  await hopCheck(
    "/business/h%c3%b6rmann-innovative-door-systems",
    "/business/hormann-innovative-door-systems"
  );
  await hopCheck(
    "/business/H%C3%B6rmann-innovative-door-systems.html",
    "/business/hormann-innovative-door-systems"
  );
  await hopCheck(
    "/business/kr%c3%a4m-construction-design/",
    "/business/kram-construction-design"
  );
  await hopCheck("/business/'+encodeURIComponent(b.s)+'", "/");

  async function ok200(path) {
    const r = await fetch(new URL(path, BASE_URL), { redirect: "manual" });
    assert(
      r.status === 200,
      `GET ${path} → 200 (got ${r.status})`
    );
  }
  await ok200("/business/advantage-electric");
  await ok200("/category/electrical-contractors");
  await ok200("/blog/");
  await ok200("/sitemap.xml");
  await ok200("/07a8cebdaa07da33e0ad820b1a1ec2de.txt");
} else {
  log("");
  log("(Skipping live hop checks — set BASE_URL to enable wrangler integration)");
}

log("");
log(`=== Summary: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
