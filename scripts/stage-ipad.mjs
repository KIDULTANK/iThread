// Append the tested tablet preview AFTER the main build. The desktop PWA's
// precache must not include a second copy of the app or its service worker.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { unzipSync } from "fflate";

const root = resolve(import.meta.dirname, "..");
const target = resolve(root, "dist/ipad");
const zip = readFileSync(resolve(root, "previews/iThread-0.7.12-iPad-PWA.zip"));
if (
  createHash("sha256").update(zip).digest("hex") !==
  "a112b2137f42daffe00d3f4c87f715708c08dd959c67bbcf2880be79947d1b44"
)
  throw new Error("Unexpected iPad preview checksum");
const files = unzipSync(zip);
for (const required of ["index.html", "manifest.webmanifest", "sw.js", "apple-touch-icon.png"]) {
  if (!files[required]?.length) throw new Error(`Missing preview file: ${required}`);
}
for (const [path, bytes] of Object.entries(files)) {
  if (path.endsWith("/")) continue;
  const dest = resolve(target, path);
  if (!dest.startsWith(target + sep)) throw new Error(`Unsafe archive entry: ${path}`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, bytes);
}
console.log("Staged iThread 0.7.12 at ./ipad/index.html");
