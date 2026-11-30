// node --test: what a viewer popup is given when it opens, and how a copy knows it is one,
// without Herdr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { popupProps, popupOf, popupOverlay, besideSplit, featuresOf, popupToClose } from "./viewer-popup.js";
import { tabProps } from "./viewer-tab.js";
import { pickedSplit } from "./path-picker.js";

const FILE = "/work/notes/plan.md";

test("a popup's props name its file, its space and the clicked conversation, and say it is a popup", () => {
  assert.deepEqual(popupProps({ file: FILE, space: "s3", conversation: "studio/p7" }), { popup: true, file: FILE, space: "s3", conversation: "studio/p7" });
  assert.deepEqual(popupOf(popupProps({ file: FILE, space: "s3", conversation: "studio/p7" })), { file: FILE, space: "s3", conversation: "studio/p7" });
});

test("a popup opened from no conversation pane has no conversation", () => {
  assert.deepEqual(popupOf(popupProps({ file: FILE, space: "s1", conversation: null })), { file: FILE, space: "s1", conversation: null });
});

test("the props of a viewer beside a conversation, a viewer tab or the path picker are not a popup's", () => {
  const others = [null, undefined, {}, { file: FILE, space: "s1", conversation: "p1", id: "1-link-a" }, tabProps({ file: FILE, handoff: null }), { overlay: "o1" }, { popup: "yes", file: FILE }];
  for (const props of others) assert.equal(popupOf(props), null, JSON.stringify(props));
});

test("a popup opens as a dialog in the middle of the window, 0.8 of its width and height, with the popup's props", () => {
  const pick = { file: FILE, space: "s3", conversation: "studio/p7" };
  assert.deepEqual(popupOverlay(pick), { mod: "side-viewer", kind: "dialog", width: 0.8, height: 0.8, props: { popup: true, file: FILE, space: "s3", conversation: "studio/p7" } });
});

// panes() while the clicked conversation is still open.
const PANES = [{ pane: "studio/p7", tab: "tb1", mod: undefined }, { pane: "studio/p9", tab: "tb2" }];
const POPUP = { file: FILE, space: "s3", conversation: "studio/p7" };
const NOW = 1764500000000;

test("keep beside splits the popup's conversation as a cmd-click split it, for the shown file, with a new opening id", () => {
  const split = besideSplit(POPUP, { panes: PANES, now: NOW, random: 0.5 });
  const id = "1764500000-beside-500000000";
  assert.deepEqual(split, pickedSplit({ file: FILE, space: "s3", conversation: "studio/p7", id }));
  assert.deepEqual(split, { pane: "studio/p7", direction: "right", mod: "side-viewer", props: { file: FILE, space: "s3", conversation: "p7", id } });
  // The file a link inside the popup went on to is the one kept beside.
  assert.equal(besideSplit({ ...POPUP, file: "/work/notes/other.md" }, { panes: PANES, now: NOW, random: 0.5 }).props.file, "/work/notes/other.md");
});

test("each keep beside is an opening of its own, with an id a viewer takes (sent-conversation.js)", () => {
  const ids = [[NOW, 0.5], [NOW, 0.25], [NOW + 1000, 0.5]].map(([now, random]) => besideSplit(POPUP, { panes: PANES, now, random }).props.id);
  assert.equal(new Set(ids).size, 3);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]+$/);
});

test("a popup from no conversation pane, or whose conversation pane has closed, has nothing to split beside", () => {
  assert.equal(besideSplit({ ...POPUP, conversation: null }, { panes: PANES, now: NOW, random: 0.5 }), null);
  assert.equal(besideSplit(POPUP, { panes: [{ pane: "studio/p9", tab: "tb2" }], now: NOW, random: 0.5 }), null);
  assert.equal(besideSplit(POPUP, { panes: [], now: NOW, random: 0.5 }), null);
});

test("a viewer popup only reads: no typing, no checkbox clicks, no >_ and no open requests, with keep beside and ×", () => {
  assert.deepEqual(featuresOf(popupProps({ file: FILE, space: "s3", conversation: "studio/p7" })), { edit: false, checkbox: false, terminal: false, requests: false, beside: true, close: true });
  assert.deepEqual(featuresOf(popupProps({ file: FILE, space: "s1", conversation: null })), { edit: false, checkbox: false, terminal: false, requests: false, beside: true, close: true });
});

test("a viewer beside a conversation and a viewer tab still edit, save checkbox clicks, have >_ and take open requests, with no keep beside or ×", () => {
  const split = pickedSplit({ file: FILE, space: "s1", conversation: "p7", id: "1764500000-link-1" }).props;
  // herdr-app check draws a copy with no props at all.
  for (const props of [split, tabProps({ file: FILE, handoff: null }), null]) {
    assert.deepEqual(featuresOf(props), { edit: true, checkbox: true, terminal: true, requests: true, beside: false, close: false }, JSON.stringify(props));
  }
});

test("a popup that opens while another is shown closes that one: shared state holds another overlay's id", () => {
  assert.equal(popupToClose({ shown: "o4", own: "o7" }), "o4");
});

test("a popup closes nothing when shared state holds its own id, as on a start again after a mod file is saved, or no id", () => {
  assert.equal(popupToClose({ shown: "o7", own: "o7" }), null);
  assert.equal(popupToClose({ shown: undefined, own: "o7" }), null);
  assert.equal(popupToClose({ shown: null, own: "o7" }), null);
});

test("a popup ignores a shared value that is no overlay id", () => {
  for (const shown of ["", 4, {}, ["o4"], { id: "o4" }, true]) assert.equal(popupToClose({ shown, own: "o7" }), null, JSON.stringify(shown));
});
