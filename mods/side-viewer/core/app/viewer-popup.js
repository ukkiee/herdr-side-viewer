// The viewer popup: a copy of the side viewer that Herdr shows above the window
// (openOverlay) when the conversation's tab has no side viewer to take the file (ADR 0006).
// No Herdr imports, so it runs under `node --test`; open-beside.js opens it and main.js
// becomes it.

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
