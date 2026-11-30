// node --test: where a picked or clicked file opens (open-file.js), with a Herdr stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { openFile } from "./open-file.js";
import { REQUEST_FILE, answerFile } from "./request.js";

const FOLDER = "/app/data/side-viewer";
const FILE = "/work/plan.md";

// A Herdr stand-in: files in a map, `side-viewer.show` heard by `viewer` (a copy on screen,
// listed in panes() or not), which takes the request by creating its answer file.
function openHost({ panes = [], viewer = null, refuse = false } = {}) {
  const files = new Map();
  const events = [];
  const host = {
    events,
    panes: () => panes,
    appHome: () => "/app",
    exec: async () => ({ code: 0, stdout: "" }),
    readTextFile: async (path) => {
      if (!files.has(path)) throw new Error("no file");
      return files.get(path);
    },
    writeTextFile: async (path, text, expected) => {
      if ((files.get(path) ?? null) !== expected) throw new Error("changed");
      files.set(path, text);
    },
    run: (command) => {
      events.push(command);
      if (command === "side-viewer.show" && viewer) {
        const { id } = JSON.parse(files.get(`${FOLDER}/${REQUEST_FILE}`));
        files.set(`${FOLDER}/${answerFile(id)}`, `${id}\n`);
      }
    },
    openOverlay: (overlay) => {
      if (refuse) throw new Error("overlay refused");
      events.push(["openOverlay", overlay.props.conversation]);
      return "o1";
    },
  };
  return host;
}

const opening = (host, more = {}) => {
  const settled = [];
  const failed = [];
  const result = openFile(host, {
    file: FILE, space: "s1", conversation: null, kind: "link", sleep: async () => {},
    settle: () => settled.push(true), fail: (error) => failed.push(error.message), ...more,
  });
  return result.then((opened) => ({ opened, settled: settled.length, failed }));
};

test("a click from no conversation pane asks the side viewer on screen first, one panes() does not list", async () => {
  const host = openHost({ panes: [], viewer: "layout copy" });
  assert.deepEqual(await opening(host), { opened: true, settled: 1, failed: [] });
  assert.deepEqual(host.events, ["side-viewer.show"]);
});

test("a click from no conversation pane that no viewer takes opens a popup without a conversation", async () => {
  const host = openHost({ panes: [] });
  let waits = 0;
  assert.deepEqual(await opening(host, { sleep: async () => { waits++; } }), { opened: true, settled: 1, failed: [] });
  assert.deepEqual(host.events, ["side-viewer.show", ["openOverlay", null]]);
  assert.equal(waits, 8);
});

test("a conversation whose tab shows no side viewer opens a popup at once, asking no viewer", async () => {
  const host = openHost({ panes: [{ pane: "p1", tab: "t1", terminal: "term1" }] });
  assert.deepEqual(await opening(host, { conversation: "p1" }), { opened: true, settled: 1, failed: [] });
  assert.deepEqual(host.events, [["openOverlay", "p1"]]);
});

test("a popup Herdr refuses resolves false and hands its error over, settling nothing", async () => {
  for (const conversation of ["p1", null]) {
    const host = openHost({ panes: [{ pane: "p1", tab: "t1", terminal: "term1" }], refuse: true });
    assert.deepEqual(await opening(host, { conversation }), { opened: false, settled: 0, failed: ["overlay refused"] });
  }
});
