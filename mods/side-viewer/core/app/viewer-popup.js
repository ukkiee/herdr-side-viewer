// The viewer popup: a copy of the side viewer that Herdr shows above the window
// (openOverlay) when the conversation's tab has no side viewer to take the file (ADR 0006).
// No Herdr imports, so it runs under `node --test`; open-beside.js opens it and main.js
// becomes it.

import { pickedSplit } from "./path-picker.js";
import { viewerTabOf } from "./viewer-tab.js";
import { wordsOf } from "../i18n/i18n.js";

// The props of a viewer popup. `space` is the conversation's space value (machine.js), so the
// popup reads from that machine. `conversation` is the clicked conversation's pane address as
// panes() gives it, or null for a click from no pane. Overlay props are not stored (the popup
// is gone after a restart), so the address keeps its machine prefix here.
export function popupProps({ file, space, conversation }) {
  return { popup: true, file, space, conversation };
}

// What a copy's props say: { file, space, conversation } for a viewer popup, or null for any
// other copy (a viewer beside a conversation, a viewer tab, the path picker).
export function popupOf(props) {
  if (props?.popup !== true) return null;
  const text = (value) => (typeof value === "string" && value ? value : null);
  return { file: text(props.file), space: text(props.space), conversation: text(props.conversation) };
}

// What openOverlay gets for a popup of `file`: a dialog, centered and dimming the window, 0.8 of
// its width and height. Esc and a click beside a dialog close it.
export function popupOverlay({ file, space, conversation }) {
  return { mod: "side-viewer", kind: "dialog", width: 0.8, height: 0.8, props: popupProps({ file, space, conversation }) };
}

// The pane.split "Keep beside" asks for: the split a cmd-click made before there were popups
// (path-picker.js pickedSplit), right of the popup's conversation, for the file the popup shows
// now, with a new opening id so the new viewer remembers that conversation as its tab's sent
// conversation (sent-conversation.js takeOpening). Null without a conversation, or once its pane
// is gone from `panes` (Herdr's panes()): a split of a missing pane would not land beside it.
//   now: milliseconds; random: in [0, 1), as Math.random() gives
export function besideSplit({ file, space, conversation }, { panes, now, random }) {
  if (!conversation || !(panes ?? []).some((p) => p.pane === conversation)) return null;
  const id = `${Math.floor(now / 1000)}-beside-${Math.floor(random * 1e9)}`;
  return pickedSplit({ file, space, conversation, id });
}

// The notify() that says keep beside found no conversation pane to split: it closed while the
// popup was open, or Herdr refused the split. The popup stays. Worded by tr (i18n.js).
export function besideFailedNotice(tr) {
  const words = wordsOf(tr);
  return { title: words("alerts.besideFailedTitle"), body: words("alerts.besideFailedBody"), level: "warning" };
}

// What each kind of viewer can do. A popup only reads (ADR 0006): Esc or a click beside it
// closes it at once, so text typed or a box ticked there would be lost unsaved. It has no
// viewer pane to split a shell below, so no `>_`, and it takes no open request
// (request.js): the side viewer of a tab takes those, and a popup asking too would take one
// meant for it. main.js hides or ignores each feature this says no to.
//   edit: typing in the code view and the source, and cmd-S; checkbox: a click on a checkbox
//   saves the file; terminal: a shell code block's `>_`; requests: `side-viewer.show` takes
//   request.json; beside, close: the header's keep beside and × (machine.js headerActions,
//   which also wants a conversation for keep beside)
const FEATURES = {
  beside: { edit: true, checkbox: true, terminal: true, requests: true, beside: false, close: false },
  tab: { edit: true, checkbox: true, terminal: true, requests: true, beside: false, close: false },
  popup: { edit: false, checkbox: false, terminal: false, requests: false, beside: true, close: true },
};

// The features of the copy whose props are `props`: a viewer popup's (popupOf), a viewer
// tab's (viewer-tab.js viewerTabOf), or else a viewer beside a conversation's, as a copy
// drawn with no props is.
export function featuresOf(props) {
  const kind = popupOf(props) ? "popup" : viewerTabOf(props) ? "tab" : "beside";
  return { ...FEATURES[kind] };
}

// Where Herdr's shared state keeps the overlay id of the viewer popup shown last.
export const POPUP_KEY = "side-viewer.popup";

// The overlay id a popup starting with id `own` closes, so one popup is shown at a time:
// `shown`, shared(POPUP_KEY), when it is another popup's; else null. A value that is no
// overlay id (openOverlay gives a non-empty string) is ignored.
export function popupToClose({ shown, own }) {
  return typeof shown === "string" && shown && shown !== own ? shown : null;
}
