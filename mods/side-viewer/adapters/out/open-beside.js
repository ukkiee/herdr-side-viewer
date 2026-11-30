// Opening a file for the path picker (main.js openPicked) and a cmd-click (link.js). A side
// viewer showing in the conversation's tab takes it as a request (request.js) within about
// 0.4 s, else it opens in a viewer popup above the window (viewer-popup.js); no pane is split.
// The request carries the space value, so only a viewer of the conversation's space takes the
// file, and the conversation, which that viewer remembers as the tab's sent conversation. The
// popup gets the same two, so it reads from that space's machine.
import { run, panes, exec, appHome, readTextFile, writeTextFile, openOverlay } from "herdr";
import { openTargetOf, pickedRequest } from "../../core/app/path-picker.js";
import { REQUEST_FILE, answerFile, CLEAR_ANSWERS } from "../../core/app/request.js";
import { popupOverlay } from "../../core/app/viewer-popup.js";

// Opens `file`. Resolves true once a viewer took it or the popup opened. A popup Herdr
// refuses rejects with Herdr's error, which the caller lets through: the click then stops
// with a toast and the error shows in `herdr-app status`.
//   conversation: the conversation's pane address, or null (a layout's terminal block)
//   space: its space value (machine.js)
//   kind: the opener's word in the id ("picker", "link")
//   sleep(ms): waits; a view has cx.sleep, a link handler has no cx and runs `sleep`
//   settle(): runs once it is settled where the file goes, after the popup opened
export async function openBeside({ file, conversation, space, kind, sleep, settle = () => {} }) {
  const at = Math.floor(Date.now() / 1000);
  const id = `${at}-${kind}-${Math.random().toString(36).slice(2, 10)}`;
  // The popup opens before settle() runs: the path picker's settle closes the picker, and a
  // closed copy's tasks are cancelled.
  const popup = () => {
    openOverlay(popupOverlay({ file, space, conversation }));
    settle();
    return true;
  };
  if (openTargetOf({ conversation, panes: panes() }).popup) return popup();
  const folder = `${appHome()}/data/side-viewer`;
  const answer = `${folder}/${answerFile(id)}`;
  const taken = async () => (await readTextFile(answer).catch(() => null)) !== null;
  try {
    await exec("sh", ["-c", CLEAR_ANSWERS, "sh", folder]).catch(() => null);
    const request = `${folder}/${REQUEST_FILE}`;
    const before = await readTextFile(request).catch(() => null);
    await writeTextFile(request, `${JSON.stringify(pickedRequest({ id, file, at, space, conversation }))}\n`, before);
    run("side-viewer.show");
    for (let tries = 8; tries > 0; tries--) {
      await sleep(50);
      if (await taken()) {
        settle();
        return true;
      }
    }
  } catch {}
  // Taking the answer's name ends the request, so a viewer that wakes now cannot take the
  // file as well as the popup, whatever cut the wait short. A viewer that took it first
  // leaves the name taken.
  try {
    await writeTextFile(answer, `${id}\n`, null);
  } catch {
    if (await taken()) {
      settle();
      return true;
    }
  }
  return popup();
}
