// Side viewer: shows one file in a pane beside the conversation. A cmd-click (link.js) or
// the path picker opens a file through open-beside.js: in the side viewer of the conversation's
// tab, else in a viewer popup, a copy of this view that Herdr shows above the window with the
// props of viewer-popup.js popupProps.
// This file holds the viewer's state and most of its talk with Herdr: reading, saving,
// taking open requests (request.js), watching and viewer tabs. The shown file is read on the
// machine of the viewer's space (machine.js) through file-access.js. Two parts that keep their
// own state and call Herdr themselves sit beside it: shell-pane.js (a shell code block's `>_`)
// and markdown-image-loader.js (the document's image copies). Drawing is in header.js,
// code-card.js and the views' modules (markdown-view.js, code-view.js,
// image-view.js, notice-view.js), which get what to show and callbacks from here.
// The decisions live in modules without Herdr imports, each with its own tests: document.js,
// views.js, image-copies.js, svg-preview.js, history.js, request.js, links.js,
// edit-state.js, viewer-tab.js, checkbox.js, markdown-blocks.js, code-blocks.js,
// markdown-images.js, terminal-insert.js, sent-conversation.js, machine.js,
// remote-results.js and file-probe.js.
import { View, div } from "gpui-kit";
import { v_flex, EditorState } from "gpui-base";
import { props, readTextFile, writeTextFile, nextCommand, home, appHome, theme, settings, exec, watchFolder, run, spaces, focused, panes, notify, shared, setShared, machines, closeOverlay } from "herdr";
// Herdr's built-in module: an image's size is read from its bytes, which readTextFile cannot give.
import * as fs from "fs/promises";
import { contentOf, failedContentOf } from "./core/domain/document.js";
import { failureOf, unavailable } from "./core/ports/remote-results.js";
import { readProbe, PROBE } from "./core/app/file-probe.js";
import { viewOf, blockerOf, showsLoading, refreshOf, waitsForRead, settledProbe, sameProbe, editable, editorOf, imageState, editedContentOf, blankSvg, sourceOnlySvg, rendersEmpty } from "./core/domain/views.js";
import { noEdits, typed, unsaved, shownText, saveOf, saved, diskRead, statusOf, discarded, overwritten, startSave, takeEdit, putEdit, checkboxToggled, writeFailed } from "./core/domain/edit-state.js";
import { handoffFile, handoffId, handoffText, handoffFrom, tabProps, viewerTabOf, tabName, placeAfter, newTabOf, ownTab, unplacedNotice } from "./core/app/viewer-tab.js";
import { toggleCheckbox } from "./core/domain/checkbox.js";
import { kindOf, copyName, sizeOf, staleCopies, olderCopies, FOLDER, LIST } from "./core/app/image-copies.js";
import { PREVIEW_FOLDER, previewName, pictureOf } from "./core/app/svg-preview.js";
import { start, open, back, canGoBack } from "./core/domain/history.js";
import { takeRequest } from "./core/app/request.js";
import { watchedFolder, linkAction, touches, unshownNotice } from "./core/domain/links.js";
import { renderHeader } from "./adapters/in/viewer/header.js";
import { renderMarkdown, renderChunk } from "./adapters/in/viewer/markdown-view.js";
import { MarkdownDocument } from "./adapters/in/viewer/markdown-document.js";
import { parseMemo, parsedOf } from "./adapters/in/logic/markdown-chunks.js";
import { CodeCards } from "./adapters/in/viewer/code-card.js";
import { ShellPane } from "./adapters/out/shell-pane.js";
import { renderCode } from "./adapters/in/viewer/code-view.js";
import { renderImage } from "./adapters/in/viewer/image-view.js";
import { renderNotice } from "./adapters/in/shared/notice-view.js";
import { MarkdownImages } from "./adapters/out/markdown-image-loader.js";
import { LANGS, translator, systemLang, askAgainAfter } from "./core/i18n/i18n.js";
import { machineOf } from "./core/app/machine.js";
import { accessOf } from "./adapters/out/file-access.js";
import { openBeside } from "./adapters/out/open-beside.js";
import { popupOf, besideSplit, besideFailedNotice, featuresOf, POPUP_KEY, popupToClose } from "./core/app/viewer-popup.js";
import { CONVERSATIONS_KEY, OPENINGS_KEY, afterStart, afterRequest } from "./core/app/sent-conversation.js";
import { PathPicker } from "./adapters/in/picker/picker-view.js";

// The mod's name, as `<mod>.<command>` reaches its showing copies.
const MOD = "side-viewer";

// Where the system's language is remembered in Herdr's shared state ("ko" | "en").
const LANG_KEY = "side-viewer.lang";

// The folder watch can miss a change, so the shown file is also read again this often.
const RECHECK_MS = 15000;
// Another machine's file has no folder watch: its checksum is asked for this often, and a
// check that takes longer than the timeout counts as the machine out of reach.
const REMOTE_CHECK_MS = 3000;
const REMOTE_CHECK_TIMEOUT_MS = 10000;
// What a read was on (readOn) when the viewer's space was not listed: no access.
const UNLISTED = "unlisted";

// Sets shared state `key` only when `after` differs from `before`: setting it draws every mod again.
function setChanged(key, before, after) {
  if (JSON.stringify(after) !== JSON.stringify(before)) setShared(key, after);
}

// How long a new viewer tab is looked for in spaces(), and how often.
const PLACE_WAIT_MS = 3000;
const PLACE_STEP_MS = 50;

export default class SideViewer extends View {
  init(given, cx) {
    // A viewer popup (viewer-popup.js) is a viewer above the window, closed with
    // closeOverlay(props().overlay). Any other copy Herdr shows as an overlay is the path
    // picker cmd-o opens (picker-view.js), not a viewer: it takes no requests, since it would
    // answer them itself, and reads no file.
    this.popup = popupOf(props()) ?? popupOf(given);
    if (!this.popup && (props()?.overlay ?? given?.overlay)) {
      this.picker = new PathPicker({ open: (pick, cx) => this.openPicked(pick, cx), tr: this.words() }, cx);
      this.askLang(cx, 0);
      return;
    }
    this.file = null;
    this.visits = start();
    // The id of the last open request this copy took (request.js).
    this.answered = null;
    this.content = { state: "none" };
    // Counts content replacements: the markdown element needs a new id to draw new text.
    this.generation = 0;
    // Counts reads, so one that finishes late cannot replace a newer one.
    this.reads = 0;
    // The file the last load was for: only a newly opened file shows "loading".
    this.loadedFile = null;
    // The file being read, and whether it has to be read once more when that read ends.
    this.reading = null;
    this.again = false;
    // The size and time of the shown text file at its last read (views.js, settledProbe).
    this.probed = null;
    // extensions.json, once it has been read.
    this.groups = null;
    // Whether this copy has already deleted the old image copies.
    this.swept = false;
    // Whether the markdown or svg view shows the source.
    this.raw = false;
    // The last preview of an edited svg (svg-preview.js), and the text being written as one.
    this.preview = null;
    this.previewing = null;
    this.rechecking = false;
    // The folder being watched, and a count that stops the loop of an earlier folder.
    this.watched = null;
    this.watchTurn = 0;
    // The remote check (checkRemote): whether its timer runs, whether a check is under way,
    // and the last mark it took, as { file, access, mark }.
    this.checking = false;
    this.marking = false;
    this.marked = null;
    // What the last read was on: its file access, or UNLISTED (checkPlace).
    this.readOn = null;
    // Another machine's home folder once it answered, as { access, folder } (headerHome), and
    // the access being asked.
    this.homeFor = null;
    this.learning = null;
    // The body's width, from its size report. Null until the first one.
    this.room = null;
    // Unsaved edits by file (edit-state.js). They live as long as this copy does.
    this.edits = noEdits();
    // Whether a save is under way: a second cmd+S waits for it instead of writing twice.
    this.saving = false;
    // Saves asked for during a save, as file -> whether it is the conflict's overwrite, taken
    // when it ends (takeSaves).
    this.saves = new Map();
    // Checkbox clicks that came during a save, as { file, line }, taken when it ends.
    this.clicks = [];
    // The parse of the last texts shown, shared by the drawing, the code cards and the image
    // copies, so each text is parsed once and never while drawing (markdown-chunks.js).
    this.parses = parseMemo();
    const parse = (text) => parsedOf(this.parses, text);
    // The markdown view's code block cards and their editor state (code-card.js).
    this.codeCards = new CodeCards(parse);
    // The markdown rendering's chunk views (markdown-document.js).
    this.document = new MarkdownDocument({ parse, draw: (part) => this.drawChunk(part), ring: () => run(`${MOD}.click`) });
    // The shell pane a shell code block's `>_` puts its command into (shell-pane.js).
    this.shellPane = new ShellPane();
    // The viewer's own keyboard target: cmd+S is heard on the root that tracks it, whether
    // it or the editor inside it holds the keyboard.
    this.focus = cx.focus_handle();
    // Copies of the images inside the shown markdown document (markdown-image-loader.js).
    this.images = new MarkdownImages({
      sweep: () => this.sweep(), dropOlder: (path) => this.dropOlder(path), access: () => this.access(), parse,
      changed: (image, cx) => this.document.imageChanged(image, cx),
    });
    // Whether this copy is a viewer tab, a tab whose only pane is it (viewer-tab.js), rather
    // than a viewer beside a conversation. Its props say so, and they never change.
    const tab = viewerTabOf(props()) ?? viewerTabOf(given);
    this.viewerTab = Boolean(tab);
    // What this kind of viewer can do (viewer-popup.js featuresOf): a popup only reads.
    this.features = featuresOf({ ...given, ...props() });
    // The space value its opener gave (machine.js), which never changes. Without one the
    // viewer is on this Mac.
    this.space = props()?.space ?? given?.space ?? null;
    // A viewer split off a conversation carries its opening (open-beside.js). Only
    // the first start of that opening changes the sent conversation (sent-conversation.js
    // takeOpening), however often this copy starts again. A popup carries none and leaves
    // the sent conversation alone.
    if (!this.popup) this.takeOpened(given);
    else this.replacePopup(given);
    // A viewer tab starts with an empty history, as every new copy does: back only returns
    // to files opened in this tab.
    this.show(given?.file ?? props()?.file, cx);
    if (tab?.handoff) this.receive(tab.handoff, cx);
    this.watch(cx);
    this.listen(cx);
    this.askLang(cx, 0);
  }

  // A new viewer tab taking the unsaved edits its opener handed over (viewer-tab.js). The
  // file's read may already be on screen, so the editor is brought up to the edits, and the
  // file is read again to compare the disk with the text the edits started from.
  receive(id, cx) {
    const path = `${appHome()}/data/side-viewer/${handoffFile(id)}`;
    cx.spawn(async (cx) => {
      const text = await readTextFile(path).catch(() => null);
      exec("rm", ["-f", path]).catch(() => null);
      const handoff = handoffFrom(text, { id, now: Date.now() });
      if (!handoff?.edit) return;
      this.edits = putEdit(this.edits, handoff.file, handoff.edit);
      const content = this.content;
      if (content.file === handoff.file && content.editor) {
        const shown = shownText(this.edits, content.file, content.text);
        if (content.editor.value() !== shown) content.editor.set_value(shown);
      }
      this.ensurePreview(cx);
      this.generation++;
      if (content.file === handoff.file) this.renderingFollows(cx);
      this.probed = null;
      this.load(cx);
      this.redraw(cx);
    });
  }

  // "Open in a new tab": a tab whose only pane is a viewer of this file, right after the tab
  // this viewer is in, and shown. The same file opens a new tab every time. Unsaved edits go
  // with it through a handoff file, and this viewer goes back to the disk text; when the
  // handoff cannot be written they stay here and the tab opens on the disk text.
  openTab(cx) {
    const file = this.file;
    if (!file) return;
    // Taken now, while the click is handled: focused() is this viewer's tab.
    const before = spaces();
    const place = placeAfter(before, focused());
    if (this.popup) {
      this.popupToTab(file, before, place, cx);
      return;
    }
    const { edit } = takeEdit(this.edits, file);
    cx.spawn(async (cx) => {
      const folder = `${appHome()}/data/side-viewer`;
      let handoff = null;
      if (edit) {
        const id = handoffId(Date.now(), Math.random());
        try {
          await exec("mkdir", ["-p", folder]);
          await writeTextFile(`${folder}/${handoffFile(id)}`, handoffText({ id, file, edit, now: Date.now() }), null);
          handoff = id;
        } catch {}
      }
      try {
        run("tab.new", {
          name: tabName(file), ...(place ? { space: place.space } : {}),
          mod: "side-viewer", props: tabProps({ file, handoff, space: this.space }),
        });
      } catch {
        if (handoff) exec("rm", ["-f", `${folder}/${handoffFile(handoff)}`]).catch(() => null);
        return;
      }
      if (handoff) this.handedOff(file, cx);
      if (place && !(await this.placeTab(before, place, cx))) notify(unplacedNotice(file, this.words()));
      this.redraw(cx);
    });
  }

  // One viewer popup at a time: a popup that opens while another is shown closes that one
  // (viewer-popup.js popupToClose) and leaves its own overlay id in shared state for the next.
  // The id is set only when it changes, since setting shared state draws every mod again; a
  // start again after a mod file is saved finds its own id there and does nothing.
  replacePopup(given) {
    const own = props()?.overlay ?? given?.overlay ?? null;
    const shown = shared(POPUP_KEY);
    const other = popupToClose({ shown, own });
    // herdr.d.ts does not say what closeOverlay does with another mod copy's id or one already
    // closed (Esc, a click beside it); whatever it does, this popup still opens.
    if (other) {
      try {
        closeOverlay(other);
      } catch {}
    }
    if (typeof own === "string" && own) setChanged(POPUP_KEY, shown, own);
  }

  // "Open in a new tab" on a viewer popup: the same viewer tab, with no edits to hand over.
  // tab.new runs in the click itself, not in a task that a closing popup would cancel first.
  // With a place, the tab is made unshown (focus: false) so the popup stays over this tab
  // until placeTab has moved the tab and shown it; the popup closes only then, since closing
  // it cancels this copy's tasks. A tab.new Herdr refuses keeps the popup and shows Herdr's
  // words, which a popup has no other place to show.
  popupToTab(file, before, place, cx) {
    try {
      run("tab.new", {
        name: tabName(file), ...(place ? { space: place.space, focus: false } : {}),
        mod: MOD, props: tabProps({ file, handoff: null, space: this.space }),
      });
    } catch (error) {
      notify({ title: this.words()("alerts.unplacedTitle"), body: String(error?.message ?? error), level: "warning" });
      return;
    }
    if (!place) {
      this.closePopup();
      return;
    }
    cx.spawn(async (cx) => {
      if (!(await this.placeTab(before, place, cx))) notify(unplacedNotice(file, this.words()));
      this.closePopup();
    });
  }

  // "Keep beside" on a viewer popup: a side viewer of the shown file right of the popup's
  // conversation, split as a cmd-click split one (viewer-popup.js besideSplit), then the popup
  // closes. When the conversation pane is gone or Herdr refuses the split, the popup stays and
  // says so.
  keepBeside() {
    if (!this.popup || !this.file) return;
    const split = besideSplit({ ...this.popup, file: this.file }, { panes: panes(), now: Date.now(), random: Math.random() });
    try {
      if (!split) throw new Error("no conversation pane");
      run("pane.split", split);
    } catch {
      notify(besideFailedNotice(this.words()));
      return;
    }
    this.closePopup();
  }

  // tab.new returns nothing and puts the tab where Herdr puts new tabs, so the new tab is
  // found by comparing the space's tabs, then moved after this viewer's tab and shown.
  // spaces() may lag the command, so it is asked again for a while. Returns whether the tab
  // was found.
  async placeTab(before, place, cx) {
    for (let waited = 0; waited <= PLACE_WAIT_MS; waited += PLACE_STEP_MS) {
      const id = newTabOf(before, spaces(), place.space);
      if (id) {
        try {
          run("tab.move", { id, index: place.index });
          run("tab.select", { id });
        } catch {}
        return true;
      }
      await cx.sleep(PLACE_STEP_MS);
    }
    return false;
  }

  // The edits of `file` went to a viewer tab: this viewer shows the disk text again.
  handedOff(file, cx) {
    this.edits = takeEdit(this.edits, file).edits;
    const content = this.content;
    if (content.file === file && content.editor && content.editor.value() !== content.text) {
      content.editor.set_value(content.text);
    }
    if (content.state === "markdown") this.generation++;
    if (content.file === file) this.renderingFollows(cx);
    this.probed = null;
    this.load(cx);
  }

  // The markdown rendering's code cards and pictures follow the text now shown. Whatever puts
  // text into the editor with set_value calls this itself: set_value is not seen to report a
  // "change" (edited).
  renderingFollows(cx) {
    const content = this.content;
    if (content.state !== "markdown") return;
    this.prepareCards(content.file, content, cx);
    this.images.prepare(content.file, shownText(this.edits, content.file, content.text), false, cx);
  }

  // A viewer tab's name follows the shown file: after a link, back, and an open request.
  // Not at the start, where tab.new already named it and the shown tab may still be the
  // opener's.
  nameTab() {
    if (!this.viewerTab || !this.file) return;
    const id = ownTab(focused(), panes());
    if (!id) return;
    try {
      run("tab.rename", { id, name: tabName(this.file) });
    } catch {}
  }

  // Taking files from open-beside.js while this copy is showing: `side-viewer.show` wakes it, and
  // the request waits in the data folder (request.js). Only a request for this viewer's space
  // is taken, since a file on another machine than the space's is not one it can show.
  listen(cx) {
    const files = {
      read: (path) => readTextFile(path),
      create: (path, text) => writeTextFile(path, text, null),
    };
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // pane.go gave this copy the keyboard (mod.json "focusable"), or a popup over it closed.
        if (command === "focus") {
          this.focus.focus();
          continue;
        }
        // A click inside the markdown rendering's chunks (markdown-document.js): every showing
        // copy hears it, and only the one with clicks waiting has work.
        if (command === "click") {
          this.document.act(cx);
          continue;
        }
        // A popup takes no request: the side viewer of a tab does (featuresOf).
        if (command !== "show" || !this.features.requests) continue;
        const folder = `${appHome()}/data/side-viewer`;
        const request = await takeRequest(files, { folder, answered: this.answered, now: Date.now(), space: this.space, spaces: spaces() });
        if (!request) continue;
        this.answered = request.id;
        this.keepSent(request.conversation);
        this.show(request.file, cx);
        this.nameTab();
        this.watch(cx);
      }
    });
  }

  // The sent conversation (sent-conversation.js afterRequest): `conversation`, the pane that
  // sent this viewer a file, is remembered for its tab; null, a request that names none, takes
  // this viewer's tab out. This copy's opening still kept with no tab (this.unfilled) gets the
  // tab of the conversation its props named once that pane shows. Setting shared state draws
  // every mod again, so each value is set only when it changes.
  keepSent(conversation) {
    const conversations = shared(CONVERSATIONS_KEY);
    const openings = shared(OPENINGS_KEY);
    const after = afterRequest({ conversation, unfilled: this.unfilled, props: props(), focused: focused(), panes: panes(), spaces: spaces(), conversations, openings });
    setChanged(CONVERSATIONS_KEY, conversations ?? {}, after.conversations ?? {});
    setChanged(OPENINGS_KEY, openings, after.openings);
    this.unfilled = after.unfilled;
  }

  // The opening in this copy's props, taken on its first start only (sent-conversation.js
  // afterStart): its conversation remembered for the tab, or the viewer's tab forgotten. An
  // opening left with no tab is kept in this.unfilled for the requests this copy takes.
  takeOpened(given) {
    const conversations = shared(CONVERSATIONS_KEY);
    const openings = shared(OPENINGS_KEY);
    const after = afterStart({ given, props: props(), focused: focused(), panes: panes(), spaces: spaces(), conversations, openings });
    setChanged(CONVERSATIONS_KEY, conversations ?? {}, after.conversations ?? {});
    setChanged(OPENINGS_KEY, openings, after.openings);
    this.unfilled = after.unfilled;
  }

  // The path picker's pick, opened as a cmd-click opens a file (open-beside.js): in the side
  // viewer of the conversation's tab, else in a viewer popup. The picker closes only once that
  // is settled: a closed copy's tasks are cancelled, and the wait would end with them.
  //   conversation: the conversation's pane id; space: its space value (machine.js)
  openPicked({ file, conversation, space }, cx) {
    cx.spawn((cx) => openBeside({ file, conversation, space, kind: "picker", sleep: (ms) => cx.sleep(ms), settle: () => closeOverlay(props().overlay) }));
  }

  // Changing the shown file. Every way of opening a file ends here, and it is the only place
  // that adds to the visit history.
  show(file, cx) {
    this.visits = open(this.visits, file);
    // Another file starts in the rendered view.
    if (this.visits.file !== this.file) this.raw = false;
    this.file = this.visits.file;
    this.load(cx);
  }

  // Returning to the file before this one. Not through show(), which would add the file
  // being left to the history again.
  goBack(cx) {
    if (!canGoBack(this.visits)) return;
    this.visits = back(this.visits);
    this.raw = false;
    this.file = this.visits.file;
    this.load(cx);
    this.nameTab();
    this.watch(cx);
  }

  // Reading the shown file into this.content.
  load(cx) {
    const file = this.file;
    const opened = showsLoading(this.loadedFile, file);
    this.loadedFile = file;
    if (!file) {
      // A read under way is left behind.
      this.reads++;
      this.reading = null;
      if (this.content.state !== "none") this.setContent(contentOf(null, null, null), cx);
      return;
    }
    // The watch reads the shown file again every few seconds: only a newly opened file
    // shows "loading", and a read that finds nothing new leaves the screen alone.
    if (opened) this.setContent({ state: "loading" }, cx);
    // A space not listed yet may be another machine's, so nothing is read until it is listed
    // (checkPlace reads then); a read under way is left behind.
    if (this.place().unlisted) {
      this.reads++;
      this.reading = null;
      this.readOn = UNLISTED;
      return;
    }
    // The same file is being read: let that read finish, then read once more.
    if (waitsForRead(this.reading, file)) {
      this.again = true;
      return;
    }
    const turn = ++this.reads;
    this.reading = file;
    this.again = false;
    this.readOn = this.access();
    this.learnHome(this.readOn, cx);
    cx.spawn(async (cx) => {
      let result;
      try {
        result = await this.read(file, opened ? null : this.probed);
      } catch (error) {
        // Another machine may refuse because it is out of reach or is a Windows machine,
        // which says so instead of "can't read" (remote-results.js).
        const access = this.access();
        const content = access.remote ? failedContentOf(failureOf(error), access.machine) : { state: "unreadable" };
        result = { content, probe: null };
      }
      // Another file was opened meanwhile, and its own read is under way.
      if (turn !== this.reads) return;
      this.reading = null;
      this.probed = result.probe;
      // A file with unsaved edits is not read again over them: a changed or deleted file
      // shows in the header's status instead (edit-state.js). Only a screen without its editor takes the read,
      // and a notice there gives way to the editor of the edits (views.js, editedContentOf).
      const read = diskRead(this.edits, file, result.text);
      this.edits = read.edits;
      const shown = this.content.file === file && this.content.editor;
      const content = read.step === "keep"
        ? editedContentOf(file, result.content, viewOf(file, this.groups), this.edits[file]?.disk)
        : result.content;
      if (result.content === null || read.step === "show" || !shown) this.apply(file, content, cx);
      else this.redraw(cx);
      if (this.again) this.load(cx);
    });
  }

  // Puts a finished read of `file` on screen. Null means the file is as it was at the last read.
  // `text` stays the disk text; a file with unsaved edits shows those instead (edit-state.js),
  // so a read never drops them.
  apply(file, content, cx) {
    // Before the early returns below: unchanged markdown (null) still needs new cards
    // after a change of theme.
    this.prepareCards(file, content ?? this.content, cx);
    const shown = this.content;
    // Unchanged code is compared all the same, so its colors follow a change of theme.
    const next = content ?? (shown.state === "code" ? { state: "code", text: shown.text, language: shown.language } : null);
    if (!next) return;
    const syntax = this.syntax();
    if (next.state === "code" || next.state === "svg") next.theme = Object.values(syntax).join(" ");
    const step = refreshOf(shown, next);
    if (step === "keep") return;
    if (step === "retext") {
      shown.text = next.text;
      if (next.state === "svg") Object.assign(shown, { path: next.path, size: next.size });
      const text = shownText(this.edits, shown.file, next.text);
      if (shown.editor.value() !== text) shown.editor.set_value(text);
      this.redraw(cx);
      return;
    }
    next.file = file;
    // Editor state cannot be created while drawing, so it is made here, once the text is in.
    const options = editorOf(next.state);
    if (options) next.editor = this.makeEditor(next, syntax, options);
    this.setContent(next, cx);
  }

  // Makes the code cards' editor state for the markdown `content` of `file` shows, with its
  // unsaved edits; any other content leaves no cards. Editor state cannot be made while
  // drawing, so this runs after a read and on an edit.
  prepareCards(file, content, cx) {
    const text = content.state === "markdown" ? shownText(this.edits, file, content.text) : "";
    const font = settings()?.font_family;
    const look = { syntax: this.syntax(), font: typeof font === "string" && font ? font : null };
    if (this.codeCards.prepare(text, look)) this.redraw(cx);
  }

  // Replacing this.content. The code view's editor state is released when it goes, and the
  // generation moves on so the markdown element draws the new text.
  setContent(content, cx) {
    this.content?.editor?.release();
    this.content = content;
    this.generation++;
    this.redraw(cx);
    if (content.state === "markdown") this.images.prepare(content.file, shownText(this.edits, content.file, content.text), true, cx);
    this.ensurePreview(cx);
  }

  // What to show for a file, as { content, probe, text }: the view's content or the state of a
  // notice, what to remember of the file's size and time for the next read, and the text found
  // on disk (null: the file is gone; undefined: not read). The size is asked first, so a file
  // too large to draw is never read. `known` is what the last read remembered: text that still
  // has that size and time is not read again (content: null).
  async read(file, known) {
    const found = viewOf(file, await this.listed());
    if (!found) return { content: { state: "unsupported" }, probe: null };
    const access = this.access();
    if (access.remote && unavailable(machines(), access.machine)) {
      return { content: failedContentOf("unreachable", access.machine), probe: null };
    }
    const probe = readProbe((await access.run("sh", ["-c", PROBE, "sh", file])).stdout);
    // An image goes on: its bytes are not read again anyway, and showing it has to touch
    // its copy, or the 30-day cleanup would take it. An svg's text goes with it, for edits.
    if (found.view === "image") {
      const blocker = blockerOf(found, probe, file);
      if (blocker) return { content: { state: blocker }, probe: null, text: blocker === "missing" ? null : undefined };
      // An svg with nothing in it yet has no picture to copy, only its source to write in.
      if (blankSvg(file, probe)) {
        const text = await access.read(file);
        return { content: text === null ? { state: "missing" } : sourceOnlySvg(text), probe: null, text };
      }
      const content = await this.readImage(access, file, probe);
      return { content, probe: null, text: content.text };
    }
    if (sameProbe(known, file, probe)) return { content: null, probe: known };
    const remembered = settledProbe(file, probe, Math.floor(Date.now() / 1000));
    const blocker = blockerOf(found, probe, file);
    if (blocker) {
      return { content: { state: blocker }, probe: remembered, text: blocker === "missing" ? null : undefined };
    }
    const text = await access.read(file);
    return { content: contentOf(file, text, found), probe: remembered, text };
  }

  // This viewer's machine (machine.js), asked again at each use: a viewer that starts before
  // Herdr lists its space is `unlisted`, on no machine, until it does.
  place() {
    return machineOf({ space: this.space }, spaces());
  }

  // The file access of this viewer's machine (file-access.js).
  access() {
    return accessOf(this.place().machine);
  }

  // The home folder the header shortens to `~`: this Mac's, or another machine's once it has
  // answered (learnHome); until then a remote folder is shown whole.
  headerHome(access) {
    if (!access.remote) return home();
    return this.homeFor?.access === access ? this.homeFor.folder : null;
  }

  learnHome(access, cx) {
    if (!access.remote || this.homeFor?.access === access || this.learning === access) return;
    this.learning = access;
    cx.spawn(async (cx) => {
      const folder = await access.home().catch(() => null);
      if (this.learning === access) this.learning = null;
      if (!folder) return;
      this.homeFor = { access, folder };
      this.redraw(cx);
    });
  }

  // The name of the shown file's machine while it cannot be reached, for the header's status
  // over unsaved edits; null on this Mac or while it can.
  away(access) {
    if (!access.remote) return null;
    const marked = this.marked;
    const lost = unavailable(machines(), access.machine)
      || (marked?.file === this.file && marked.access === access && marked.mark === "unreachable");
    return lost ? access.machine : null;
  }

  // The listed extensions by group (extensions.json). The installed mod's own list is the
  // one read, because a mod cannot import JSON or ask where its files are.
  async listed() {
    if (!this.groups) {
      try {
        this.groups = JSON.parse(await readTextFile(`${appHome()}/mods/side-viewer/extensions.json`));
      } catch {
        this.groups = null;
      }
    }
    return this.groups;
  }

  // An image is drawn from a copy in the data folder on this Mac, made through `access` from
  // the file on its machine. Only a file whose bytes are an image's is copied, so nothing else
  // can be pulled into the app home through here.
  async readImage(access, file, probe) {
    const kind = kindOf(file, probe.head);
    if (!kind) return { state: "unsupported" };
    const path = `${FOLDER}/${copyName(access.key(file), probe, kind)}`;
    const copied = await access.copy(file, `${appHome()}/${path}`, probe.bytes);
    if (copied.code !== 0) return { state: "unreadable" };
    // The same copy as the one on screen: its size, and an svg's text, are known, so the
    // file is not read again. The name holds the size and time, so the bytes are the same.
    const drawn = this.content.state === "image" || this.content.state === "svg";
    const shown = drawn && this.content.path === path ? this.content : null;
    let size = shown?.size ?? null;
    if (!shown) {
      try {
        size = sizeOf(await fs.readFile(`${appHome()}/${path}`));
      } catch {}
    }
    this.sweep().catch(() => null);
    if (!shown) this.dropOlder(path).catch(() => null);
    const state = imageState(file, kind, probe.bytes);
    if (state !== "svg") return { state, path, size };
    const text = shown?.text ?? await access.read(file);
    // Gone between the probe and the read: the next read says so.
    if (text === null) return { state: "missing" };
    return { state, path, size, text };
  }

  // Deleting the earlier copies of the image whose copy is at `path`, a path under `under`
  // (the disk copies' folder, or the svg previews').
  async dropOlder(path, under = FOLDER) {
    const folder = `${appHome()}/${under}`;
    const listing = await exec("sh", ["-c", LIST, "sh", folder]);
    const older = olderCopies(listing.stdout, path.slice(under.length + 1));
    if (older.length) await exec("rm", ["-f", ...older.map((name) => `${folder}/${name}`)]);
  }

  // Deleting copies and svg previews not shown for 30 days. Once per viewer is enough.
  async sweep() {
    if (this.swept) return;
    this.swept = true;
    for (const under of [FOLDER, PREVIEW_FOLDER]) {
      const folder = `${appHome()}/${under}`;
      const listing = await exec("sh", ["-c", LIST, "sh", folder]);
      const stale = staleCopies(listing.stdout, Math.floor(Date.now() / 1000));
      if (stale.length) await exec("rm", ["-f", ...stale.map((name) => `${folder}/${name}`)]);
    }
  }

  // An svg shown rendered with unsaved edits is drawn from a preview of the edited text in the
  // data folder, never from the file, which keeps its disk text until a save. The rendering
  // shows "loading" until the preview of the text on screen is written.
  ensurePreview(cx) {
    const content = this.content;
    if (content.state !== "svg" || this.raw) return;
    const text = shownText(this.edits, content.file, content.text);
    // Blank text has nothing to draw: its rendering is the empty notice.
    if (rendersEmpty(text)) return;
    if (pictureOf(content, text, this.preview) || this.previewing === text) return;
    this.previewing = text;
    const file = content.file;
    const path = `${PREVIEW_FOLDER}/${previewName(file, text)}`;
    cx.spawn(async (cx) => {
      const full = `${appHome()}/${path}`;
      let preview;
      try {
        // Private like the disk copies (image-copies.js, COPY).
        await exec("sh", ["-c", 'umask 077; mkdir -p "$1"', "sh", `${appHome()}/${PREVIEW_FOLDER}`]);
        // writeTextFile creates only with null and replaces only the text it is given. The
        // same name holds the same text, so a preview already there is only touched for the
        // 30-day cleanup.
        const there = await readTextFile(full).catch(() => null);
        if (there === text) await exec("touch", [full]);
        else await writeTextFile(full, text, there);
        let size = null;
        try {
          size = sizeOf(await fs.readFile(full));
        } catch {}
        preview = { file, text, path, size };
      } catch {
        // Drawn as a file that cannot be read, until the text changes again.
        preview = { file, text, path: null, size: null };
      }
      if (this.previewing === text) this.previewing = null;
      this.preview = preview;
      // A preview written after the text changed again is not on screen: the earlier ones are
      // deleted only by the preview that is.
      const current = this.content.file === file && shownText(this.edits, file, this.content.text) === text;
      if (current && preview.path) this.dropOlder(path, PREVIEW_FOLDER).catch(() => null);
      this.ensurePreview(cx);
      this.redraw(cx);
    });
  }

  // The code view's colors under the theme of the moment.
  syntax() {
    const t = theme();
    return {
      keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3,
      number: t.ansi1, constant: t.ansi6, boolean: t.ansi1, operator: t.muted, punctuation: t.muted,
    };
  }

  // Editor state for the code view and the markdown source, holding the file's unsaved edits
  // if it has any. `options` comes from views.js (editorOf). A language of null, or one the
  // editor does not know, draws as plain text.
  makeEditor(content, syntax, options) {
    const font = settings()?.font_family;
    const editor = EditorState.new({
      value: shownText(this.edits, content.file, content.text), ...options, readonly: !this.features.edit,
      ...(content.language ? { language: content.language } : {}),
      ...(typeof font === "string" && font ? { font_family: font } : {}),
      syntax,
    });
    editor.on("change", (_event, cx) => this.edited(editor, cx));
    return editor;
  }

  // The editor's text changed by typing. Text put in with set_value is followed by its
  // caller (renderingFollows). An editor that is no longer on screen is ignored: its content
  // has been replaced.
  edited(editor, cx) {
    const content = this.content;
    if (content.editor !== editor) return;
    const was = unsaved(this.edits, content.file);
    this.edits = typed(this.edits, content.file, content.text, editor.value());
    // The rendering draws the edited text, and the markdown element needs a new id for it.
    if (content.state === "markdown") this.generation++;
    if (content.state === "markdown") this.prepareCards(content.file, content, cx);
    if (content.state === "markdown") this.images.prepare(content.file, editor.value(), false, cx);
    if (unsaved(this.edits, content.file) !== was) this.redraw(cx);
  }

  // Writes the shown file's unsaved edits through the file access of the viewer's machine.
  // Returns false when there is nothing to save. A file that no longer holds the text the edit
  // started from is not written, and its text goes to diskRead (changed or deleted); a refused
  // or failed save keeps the edits, and the header's status says why (edit-state.js), a machine
  // out of reach among the reasons. Asked during another save, it waits for that one to end
  // (takeSaves). A viewer whose space is not listed yet writes nothing: the file may be
  // another machine's.
  save(cx, file = this.file) {
    if (!saveOf(this.edits, file)) return false;
    if (this.place().unlisted) return true;
    if (this.saving) {
      if (!this.saves.has(file)) this.saves.set(file, false);
      return true;
    }
    const start = startSave(this.edits, file);
    this.edits = start.edits;
    const request = start.write;
    if (!request) {
      this.redraw(cx);
      return true;
    }
    this.saving = true;
    cx.spawn(async (cx) => {
      try {
        const access = this.access();
        const outcome = access.remote && unavailable(machines(), access.machine)
          ? { saved: false, failure: { reason: "unreachable" } }
          : await access.write(request.path, request.text, request.expected);
        if (outcome.saved) {
          this.edits = saved(this.edits, request.path, request.text);
          if (this.content.file === request.path) this.content.text = request.text;
        } else {
          this.edits = outcome.failure
            ? writeFailed(this.edits, request.path, outcome.failure, access.machine)
            : diskRead(this.edits, request.path, outcome.disk).edits;
        }
      } finally {
        this.saving = false;
        this.redraw(cx);
        this.takeClicks(cx);
        this.takeSaves(cx);
      }
    });
    return true;
  }

  // The saves asked for during a save, in order. One that starts a save makes the rest wait
  // for it again.
  takeSaves(cx) {
    const saves = this.saves;
    this.saves = new Map();
    for (const [file, overwrite] of saves) {
      if (overwrite) this.overwrite(cx, file);
      else this.save(cx, file);
    }
  }

  // A click on a checkbox in the rendering, at source line `line` (checkbox.js). A file
  // without edits is saved at once; with edits, the click joins them (edit-state.js).
  toggleCheckbox(line, cx) {
    if (!this.features.checkbox) return;
    const content = this.content;
    const file = content.file;
    if (content.state !== "markdown" || !file) return;
    // Taken against the text a save under way writes, the click would be left unsaved, or
    // undone by the save; it waits for the save to end (takeClicks).
    if (this.saving) {
      this.clicks.push({ file, line });
      return;
    }
    const text = toggleCheckbox(shownText(this.edits, file, content.text), line);
    if (text === null) return;
    const click = checkboxToggled(this.edits, file, content.text, text);
    this.edits = click.edits;
    // The source's editor holds the same text, for when it is shown.
    if (content.editor && content.editor.value() !== text) content.editor.set_value(text);
    this.generation++;
    this.prepareCards(file, content, cx);
    this.images.prepare(file, text, false, cx);
    if (click.write) this.save(cx);
    this.redraw(cx);
  }

  // The checkbox clicks that waited for a save, in order. Clicks on a file no longer shown
  // are dropped.
  takeClicks(cx) {
    const clicks = this.clicks;
    this.clicks = [];
    for (const { file, line } of clicks) if (file === this.content.file) this.toggleCheckbox(line, cx);
  }

  // The conflict's "read again", which discards the edits. The editor goes back to the last read at
  // once, and the read that follows puts the disk's text on screen.
  discard(cx) {
    const file = this.file;
    this.edits = discarded(this.edits, file);
    const content = this.content;
    if (content.file === file && content.editor && content.editor.value() !== content.text) {
      content.editor.set_value(content.text);
    }
    if (content.state === "markdown") this.generation++;
    if (content.file === file) this.renderingFollows(cx);
    this.probed = null;
    this.load(cx);
    this.redraw(cx);
  }

  // The conflict's "overwrite": a save that expects the disk text the conflict found. During
  // another save it waits, since the save under way may change what the status says.
  overwrite(cx, file = this.file) {
    if (this.saving) {
      this.saves.set(file, true);
      return;
    }
    this.edits = overwritten(this.edits, file);
    // My text was already what the disk holds: nothing to write, only the screen to catch up.
    if (!saveOf(this.edits, file)) {
      if (file === this.file) {
        this.probed = null;
        this.load(cx);
      }
    } else {
      this.save(cx, file);
    }
    this.redraw(cx);
  }

  // Keys reach here while the viewer or the editor inside it holds the keyboard.
  keyDown(event, cx) {
    // Herdr's Esc closes the top dialog, but the editor of the source or the code view may
    // keep the key from it, so a popup closes itself as well.
    if (this.popup && event.key === "escape") {
      this.closePopup();
      cx.stop_propagation();
      return;
    }
    if (this.features.edit && event.keystroke === "cmd-s" && this.save(cx)) cx.stop_propagation();
  }

  // The header's ×, and Esc, on a viewer popup.
  closePopup() {
    closeOverlay(props().overlay);
  }

  toggleRaw(cx) {
    this.raw = !this.raw;
    // The source's editor leaves the screen and takes the keyboard with it; the viewer keeps
    // it, so cmd+S still saves from the rendering.
    if (!this.raw) this.focus.focus();
    // An svg edited in the source is drawn from its edited text.
    this.ensurePreview(cx);
    this.redraw(cx);
  }

  // The app macOS opens the file with, as a double click in Finder would.
  openDefaultApp(_cx) {
    if (this.file) exec("open", [this.file]).catch(() => null);
  }

  // A shell code block's `>_`: into the shell pane below this viewer, which starts in the
  // folder of the conversation that sent the file (else the tab's agent), or in the document's
  // folder when the viewer is a tab of its own.
  insertIntoTerminal(command, cx) {
    this.shellPane.insert(command, { file: this.file, viewerTab: this.viewerTab === true, tr: this.words() }, cx);
  }

  revealInFinder(_cx) {
    if (this.file) exec("open", ["-R", this.file]).catch(() => null);
  }

  // A click on a link in the markdown view. links.js decides; a file on this Mac that is not
  // markdown is only shown in Finder, never opened. On another machine `~` is that machine's
  // home, and a file the viewer cannot show is announced.
  followLink(url, cx) {
    const access = this.access();
    if (!access.remote) return this.takeLink(linkAction(url, this.file, home(), this.groups), cx);
    const file = this.file;
    cx.spawn(async (cx) => {
      const folder = await access.home().catch(() => null);
      this.takeLink(linkAction(url, file, folder, this.groups, true), cx);
    });
  }

  // Carries out linkAction's `step`.
  takeLink(step, cx) {
    if (step.action === "show") {
      this.show(step.file, cx);
      this.nameTab();
      this.watch(cx);
    } else if (step.action === "system") {
      exec("open", [step.url]).catch(() => null);
    } else if (step.action === "reveal") {
      exec("open", ["-R", step.file]).catch(() => null);
    } else if (step.action === "unshown") {
      notify(unshownNotice(step.file, this.words()));
    }
  }

  // Keeps the folder watch on the shown file's folder, and starts the slow recheck and the
  // remote check once. Call it again whenever this.file may have changed: it does nothing if
  // the folder is the same. A file in the home folder or the root is not watched, only
  // rechecked (links.js). Another machine's file, or one whose machine is not known yet, has no
  // folder here to watch: the remote check follows it instead.
  watch(cx) {
    if (!this.rechecking) {
      this.rechecking = true;
      cx.timer.every(RECHECK_MS, (cx) => {
        this.watch(cx);
        if (this.file) this.load(cx);
      });
    }
    this.remoteTimer(cx);
    const place = this.place();
    const folder = place.remote || place.unlisted ? null : watchedFolder(this.file, home());
    if (folder === this.watched) return;
    this.watched = folder;
    // A loop for an earlier folder sees a newer turn and stops.
    const turn = ++this.watchTurn;
    if (!folder) return;
    cx.spawn(async (cx) => {
      while (turn === this.watchTurn) {
        let paths;
        try {
          paths = await watchFolder(folder);
        } catch {
          // The folder cannot be watched (it may be gone). Forget it so the recheck tries again.
          if (turn === this.watchTurn) this.watched = null;
          return;
        }
        if (turn !== this.watchTurn) return;
        if (touches(paths, this.file)) this.load(cx);
      }
    });
  }

  // The remote check's timer: it runs only while the viewer is on another machine or on one not
  // known yet, and the 15-second recheck (watch) starts it again when that begins.
  remoteTimer(cx) {
    if (this.checking) return;
    const place = this.place();
    if (!place.remote && !place.unlisted) return;
    this.checking = true;
    cx.timer.after(REMOTE_CHECK_MS, (cx) => {
      this.checking = false;
      this.checkPlace(cx);
      this.checkRemote(cx);
      this.remoteTimer(cx);
    });
  }

  // The shown file is read again at once when its machine is not the one its last read was
  // on: Herdr has listed the viewer's space since, or lists it on another machine.
  checkPlace(cx) {
    if (!this.file) return;
    const now = this.place().unlisted ? UNLISTED : this.access();
    if (now === this.readOn) return;
    this.probed = null;
    this.watch(cx);
    this.load(cx);
  }

  // The remote check: another machine's shown file is read again only when its mark changes
  // (file-access.js mark, remote-results.js). Being out of reach is a mark too, so losing the
  // machine reads the file into the "can't reach" notice, and getting it back reads it again;
  // a file with unsaved edits is never read over them (load). The first mark of a file is only
  // taken, since showing it has just read it. A check still under way skips its turn.
  checkRemote(cx) {
    const file = this.file;
    const access = this.access();
    if (!file || !access.remote || this.marking) return;
    this.marking = true;
    cx.spawn(async (cx) => {
      let mark;
      if (unavailable(machines(), access.machine)) mark = "unreachable";
      else {
        try {
          mark = await access.mark(file, { timeout: REMOTE_CHECK_TIMEOUT_MS });
        } catch (error) {
          mark = failureOf(error);
        }
      }
      this.marking = false;
      if (file !== this.file) return;
      const last = this.marked;
      this.marked = { file, access, mark };
      if (last?.file !== file || last.access !== access || last.mark === mark) return;
      this.probed = null;
      this.load(cx);
    });
  }

  // The image view's width, from its size report.
  setRoom(width, cx) {
    if (width === this.room) return;
    this.room = width;
    this.redraw(cx);
  }

  // Every redraw the viewer asks for goes through here: the markdown rendering's chunk views
  // follow what it shows first (markdown-document.js). They can't be made or changed while
  // drawing, nor from work a render() woke, so this is where they keep up.
  redraw(cx) {
    this.syncDocument(cx);
    cx.notify();
  }

  syncDocument(cx) {
    const want = this.documentWanted();
    if (this.document && want !== undefined) this.document.sync(want, cx);
  }

  // What the markdown rendering shows, as markdown-document.js compares it: null when it is
  // not shown, undefined while the source is, so its views stay for when it is shown again.
  documentWanted() {
    const content = this.content;
    if (content?.state !== "markdown") return null;
    if (this.raw) return undefined;
    return {
      file: content.file, text: shownText(this.edits, content.file, content.text),
      generation: this.generation, cards: this.codeCards.version, lang: this.words().lang,
    };
  }

  // One chunk of the markdown rendering, drawn in the chunk's own view (markdown-document.js).
  // Its clicks run in the chunk's call, so the viewer's work for them goes through the
  // document's post(), which hands it to a call of the viewer's.
  drawChunk(part) {
    return renderChunk(theme(), {
      blocks: part.blocks, start: part.start, doc: part.doc, generation: part.generation,
      onLink: (url) => this.document.post((cx) => this.followLink(url, cx)),
      takeCard: this.codeCards.drawing(part.from),
      images: this.images.forDocument(part.file),
      onTerminal: this.features.terminal ? (command) => this.document.post((cx) => this.insertIntoTerminal(command, cx)) : null,
      onCheckbox: (line) => this.document.post((cx) => this.toggleCheckbox(line, cx)),
      tr: this.words(),
    });
  }

  // What the header shows, and where its clicks go (header.js).
  // A file whose machine is not known yet has no actions of this Mac either.
  header(tr) {
    const place = this.place();
    const access = accessOf(place.machine);
    return {
      file: this.file,
      home: this.headerHome(access),
      canGoBack: canGoBack(this.visits),
      state: this.content.state,
      raw: this.raw,
      remote: access.remote || Boolean(place.unlisted),
      popup: Boolean(this.popup),
      conversation: this.popup?.conversation ?? null,
      status: statusOf(this.edits, this.file, tr, this.away(access)),
      tr,
      onBack: (cx) => this.goBack(cx),
      onToggleRaw: (cx) => this.toggleRaw(cx),
      onSave: (cx) => this.save(cx),
      onDiscard: (cx) => this.discard(cx),
      onOverwrite: (cx) => this.overwrite(cx),
      onBeside: () => this.keepBeside(),
      onNewTab: (cx) => this.openTab(cx),
      onDefaultApp: (cx) => this.openDefaultApp(cx),
      onFinder: (cx) => this.revealInFinder(cx),
      onClose: () => this.closePopup(),
    };
  }

  // The body, by what this.content holds. tr: the viewer's translator (i18n.js).
  renderBody(t, tr) {
    const content = this.content;
    // The code view and the markdown and svg sources are the same editable editor; sources
    // wrap their lines (views.js, editorOf).
    if (editable(content.state, this.raw)) return renderCode(t, content);
    if (content.state === "markdown") {
      const text = shownText(this.edits, content.file, content.text);
      const shown = this.document.shown(content.file);
      // A chunk view Herdr refuses to mount is drawn here instead: slower, but the document
      // still shows whole.
      const chunks = shown.views.map((view, index) => {
        try {
          return div().w_full().min_w(0).child(view);
        } catch {
          return this.drawChunk(this.document.parts[index]);
        }
      });
      return renderMarkdown(t, {
        file: this.file, empty: rendersEmpty(text), chunks, doc: shown.doc,
        generation: shown.generation, onLink: (url, cx) => this.followLink(url, cx), tr,
      });
    }
    if (content.state === "image" || content.state === "svg") {
      // An svg draws its disk copy, or the preview of its unsaved edits (svg-preview.js).
      // With no text yet, the notice says it is empty; the source is a click away.
      const text = content.state === "svg" ? shownText(this.edits, content.file, content.text) : null;
      if (content.state === "svg" && rendersEmpty(text)) return renderNotice(t, "empty", tr);
      const picture = content.state === "svg" ? pictureOf(content, text, this.preview) : content;
      if (!picture) return renderNotice(t, "loading", tr);
      if (!picture.path) return renderNotice(t, "unreadable", tr);
      return renderImage(t, { content: picture, room: this.room, onRoom: (width, cx) => this.setRoom(width, cx) });
    }
    // The whole content, so the "can't reach" notice can name its machine (document.js).
    return renderNotice(t, content, tr);
  }

  // The system's language, read once when the copy starts and remembered in Herdr's shared
  // state for every copy, viewer tabs and later viewers too. Writing it there redraws every
  // copy, so a viewer showing another language switches at once. A read that fails leaves the
  // language as it was (English when nothing was ever read) and asks again (askAgainAfter).
  askLang(cx, attempt) {
    cx.spawn(async (cx) => {
      const read = await exec("defaults", ["read", "-g", "AppleLanguages"], { timeout: 5000 }).catch(() => null);
      const lang = systemLang(read);
      if (!lang) {
        cx.timer.after(askAgainAfter(attempt), (cx) => this.askLang(cx, attempt + 1));
        return;
      }
      if (shared(LANG_KEY) !== lang) setShared(LANG_KEY, lang);
      this.syncDocument(cx);
    });
  }

  // The viewer's translator (i18n.js): the remembered language, English until one is known.
  // Asked for at the moment the words are needed, so a notification written after a wait
  // speaks the language of that moment.
  words() {
    const remembered = shared(LANG_KEY);
    const lang = LANGS.includes(remembered) ? remembered : "en";
    if (this.tr?.lang !== lang) this.tr = translator(lang);
    return this.tr;
  }

  render(_cx) {
    const t = theme();
    const tr = this.words();
    if (this.picker) return this.picker.renderPicker(t, tr);
    return v_flex().id("side-viewer").size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .track_focus(this.focus).on_key_down((event, cx) => this.keyDown(event, cx))
      .child(renderHeader(t, this.header(tr)))
      .child(this.renderBody(t, tr));
  }
}
