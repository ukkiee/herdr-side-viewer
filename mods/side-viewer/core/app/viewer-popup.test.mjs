// node --test: what a viewer popup is given when it opens, and how a copy knows it is one,
// without Herdr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { popupProps, popupOf, popupOverlay } from "./viewer-popup.js";
import { tabProps } from "./viewer-tab.js";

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
