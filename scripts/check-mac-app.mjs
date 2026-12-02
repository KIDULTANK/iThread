import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const app = process.argv[2];
const profile = join(process.env.RUNNER_TEMP, "ithread-macos-smoke");
const native = join(profile, "Smoke.ithread");
const imported = join(profile, "幕布样例.mm");
const second = join(profile, "Second.ithread");
const marker = "iThread macOS smoke";
await mkdir(profile);
await writeFile(
  native,
  JSON.stringify({
    schemaVersion: 1,
    id: "macos-smoke",
    title: marker,
    root: { id: "root", topic: marker, children: [] },
  }),
);
const mm = '<map version="1.0.1"><node TEXT="幕布样例"><node TEXT="子主题"/></node></map>';
await writeFile(imported, mm);
await writeFile(
  second,
  JSON.stringify({
    schemaVersion: 1,
    id: "macos-second",
    title: "Second map",
    root: { id: "root", topic: "Second map", children: [] },
  }),
);

async function waitFor(label, check) {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    try {
      const result = await check();
      if (result) return result;
    } catch {
      // LaunchServices, the renderer and library import each complete asynchronously.
    }
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

// LaunchServices sends the same open-file event as Finder. The test profile contains only fixtures.
execFileSync("/usr/bin/open", ["-n", "-a", app, native, "--args", `--user-data-dir=${profile}`]);
const bridge = await waitFor("the native CLI bridge", async () =>
  JSON.parse(await readFile(join(profile, "cli-bridge.json"), "utf8")),
);
async function request(route, payload) {
  const response = await fetch(`${bridge.baseUrl}/__ithread_cli/v1/${route}`, {
    method: payload ? "POST" : "GET",
    headers: { Authorization: `Bearer ${bridge.token}`, "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(2000),
  });
  if (response.status === 204) return null;
  if (!response.ok) throw new Error(`CLI returned ${response.status}`);
  return response.json();
}
await waitFor("the offline editor", async () => (await request("status")).appConnected);
async function callCommand(command) {
  const { id } = await request("commands", command);
  const { payload } = await waitFor("the document query", async () => {
    const result = await request(`commands/${id}/result`);
    return result.status === "complete" ? result : null;
  });
  assert.equal(payload.ok, true);
  return payload.result;
}

async function getMap(mapId) {
  return (await callCommand({ action: "getMap", mapId })).map;
}
await waitFor("the Finder document at startup", async () => (await getMap()).root.topic === marker);
execFileSync("/usr/bin/open", ["-a", app, imported, second]);
await waitFor(
  "the second Finder document",
  async () => (await getMap("macos-second")).root.topic === "Second map",
);
const importId = await waitFor("the imported map in the library", async () => {
  const { maps } = await callCommand({ action: "listMaps" });
  return maps.find((map) => map.title === "幕布样例")?.id;
});
assert.equal((await getMap(importId)).root.children[0]?.topic, "子主题");
assert.equal(await readFile(imported, "utf8"), mm);
console.log(
  "Packaged editor opened a native map and imported a FreeMind branch via LaunchServices.",
);
