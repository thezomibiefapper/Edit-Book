# Work Mode & User Commands

Work Mode is a single focused, full-screen surface in the Command Center (`dist/index.html`) for three jobs:

1. **Read** the manuscript with hash IDs and word counts (Paragraph ↔ Line view).
2. **Hear it** read aloud through output-only `window.speechSynthesis`.
3. **Queue edit commands** tied to the active `P_ID` / `P_Hash` / `L_ID` / `L_Hash`, then push them to the **`User Commands`** tab of the editorial Google Sheet.

It is fully usable offline. Nothing in Work Mode requires the network unless you press **Push to Sheet**, **Pull**, or open a linked sheet.

---

## 1. Opening and closing

| Where | How |
|---|---|
| Top bar | Gold **Work Mode** button (`#wm-launch-btn`) |
| Keyboard (outside inputs) | `W` or `Alt+W` |
| Inside Work Mode | `Esc` or the **Esc Exit** button |

While Work Mode is open, the legacy dock, guide strip, TTS dock, hub/type popovers, progress rail and toasts are hidden. Legacy global hotkeys (`1`–`7`, `T`, `Z`, `D`, `?`, `⌘K`) do not fire behind the overlay.

## 2. Keyboard shortcuts

| Key | Action |
|---|---|
| `Space` | Play / pause (resumes when paused) |
| `←` / `→` | Previous / next paragraph (Paragraph view) or line (Line view) |
| `X` | Stop reading aloud immediately |
| `Esc` | Close Work Mode (or close the Sheet Setup modal if it is open on top) |
| `Ctrl/⌘ + Enter` | Queue the command from the composer |
| `W` / `Alt+W` | Open Work Mode when closed (ignored while typing in a field) |

Arrow keys, `Space`, and typing keys belong to whichever control has focus (slider, voice select, action select, command textarea).

## 3. Reader

- **Sections:** `AN`, `INTRO`, `CH01`–`CH14`, `EPILOGUE`, `CHEAT` (18 total), selectable from the toolbar dropdown. The reader renders only the current section.
- **Paragraph view:** serif paragraphs with `P_ID`, `#P_Hash`, word count, and a `Voice-locked` chip where `voice_protected` is true.
- **Line view:** paragraphs grouped by header (`P_ID`, `#P_Hash`, paragraph words), then each line with `L_ID`, `#L_Hash`, line word count and text.
- **Granularity toggle:** `Paragraph` / `Line` in the Work Mode header. The current target is preserved when switching (a paragraph maps to its first line; a line maps back to its paragraph).
- **Prev / Next** step across the whole book and automatically switch section when crossing a section boundary.
- Progress readout shows `Para N / 1,288` (or `Line N / 6,798`), percent, and a thin gold progress bar. The last screen restores from `localStorage` (`ap_wm_pos_v1`, `ap_wm_view_v1`).
- **Click** any paragraph or line to make it the active target (gold outline). **▶ Read from here** re-targets and starts speech at that exact paragraph/line.

## 4. Read Aloud (TTS)

- **Engine:** direct `window.speechSynthesis` / `SpeechSynthesisUtterance` (output only). No microphone or recognition APIs are used anywhere in the app.
- **Play / Pause / Resume** (`Space`): reads from the active target to the end of the current section in the current granularity.
  - Paragraph view: chunks from the active paragraph onward.
  - Line view: chunks from the active line onward.
  - Text is split at sentence boundaries with a ~180-character chunk cap.
- **Stop** (`X` or Stop button): hard kill. Increments the session counter, calls `cancel()` twice (immediate + 60 ms), clears the queue and timers, keeps the active target. A watchdog also advances any utterance a browser silently drops instead of hanging.
- **Auto-advance:** as each chunk starts, the highlight and target move forward; the composer and queue chips follow the spoken paragraph/line.
- **Click while playing:** clicking a different paragraph/line restarts speech from the new target.
- **Rate:** `0.5×` to `3.0×` (slider step `0.05`, `−` / `+` buttons, and presets `0.75× 1× 1.25× 1.5× 2× 3×`). Changing rate while playing re-speaks the current chunk at the new rate.
- **Voice:** system voices with English voices sorted first, plus "System default". Changing voice while playing re-speaks the current chunk with the new voice.
- Preferences persist in `localStorage` under `ap_wm_tts_v1`.
- The legacy Audio Reader (`AtelierTTS` / `tts_studio_engine.js`, clamped at `2.2×`) is stopped whenever Work Mode opens. It remains available from **Tools ▾ → Audio Reader** outside Work Mode.

## 5. Edit Command composer

The active target card always shows the exact context sent with a command:

- `P_ID`, `#P_Hash`, section, word count, `Voice-locked` when applicable.
- In Line view (or when a line is clicked) also `L_ID`, `#L_Hash`.

### Voice-lock action policy

Source of truth: `BOOK_GRAPH.paragraphs[].voice_protected` (and the same flag already attached to each line/paragraph target).

| Target | Allowed actions | Default action |
|---|---|---|
| Voice-locked paragraph (`AN`–`CH05` and protected islands in `CH05`–`CH10`, `EPILOGUE`, etc.) | `ENDNOTE_ADD`, `FRAME_APPEND`, `FACT_CHECK`, `COMMENT` | `ENDNOTE_ADD` |
| Unlocked paragraph / line | `REWRITE`, `REPLACE`, `INSERT_AFTER`, `CUT`, plus the four above | `REWRITE` |

The lock is enforced in three places: the composer restricts the action dropdown and shows the lock note; `CloudSync.normalizeUserCommand` coerces any invalid action on a locked target; and the Apps Script backend rejects invalid locked actions (`rejected` count in the bulk response).

### Queue

- **Queue Command** (`Ctrl/⌘+Enter`): persists immediately to `localStorage` (`ap_v28_user_cmds_queue_v1`, via `CloudSync.addUserCommand`). No network is required to queue.
- **Queue list:** newest first. Each card shows action, `LOCKED` chip when applicable, sync state (`LOCAL`, `PUSHING`, `SHEET`, `FAILED`), command text, target chips and a short command ID; `×` deletes the command (and best-effort deletes it from a linked sheet).
- **Auto-push:** if a backend is linked and `autoSync` is enabled, a newly queued command is pushed immediately; otherwise it stays `LOCAL` until **Push to Sheet**.
- Sheet status pill: `Local only` when unlinked; otherwise shows provider (`Google Sheets`, `Firebase`, `Webhook`), pending count or `all synced`.

### Offline fallback tools

| Button | Behaviour |
|---|---|
| **Copy TSV** | Copies the whole queue as tab-separated values with the header row; paste directly into cell `A1` of the `User Commands` tab |
| **CSV** | Downloads `anti-philosophy-user-commands-YYYYMMDD-HHMM.csv` (UTF-8 with BOM) ready for **File → Import** in Google Sheets |
| **Sheet Setup** | Opens the Cloud Sync modal (web app URL, schema pill, **Copy Apps Script**) |
| **Push to Sheet** | Sends pending commands to the backend; when nothing is linked it opens Sheet Setup |
| **Pull** | Fetches rows from `User Commands` and merges them (newest local pending states are preserved) |

## 6. `User Commands` sheet tab

The sheet `ANTI-PHILOSOPHY v28 — Editorial Command Queue` (ID `1Tzm4s-d0CcVl-rWwOyNPIhw11w0h0HDDy6YZmT-Dizg`) needs one new tab named **`User Commands`**. The updated Apps Script creates it automatically the first time any Work Mode action arrives.

Columns (`A1:M1`):

| Column | Meaning |
|---|---|
| `Command_ID` | `UCMD-YYMMDD-HHMMSS-XXXX`, unique; upsert key |
| `Created_At` | ISO timestamp (UTC) |
| `Target_Type` | `PARA` or `LINE` |
| `Section` | `AN`, `INTRO`, `CH01` … `CHEAT` |
| `P_ID` / `P_Hash` | Paragraph ID / hash |
| `L_ID` / `L_Hash` | Line ID / hash (empty in Paragraph view) |
| `Voice_Locked` | `TRUE` / `FALSE` |
| `Action` | One of the eight actions above |
| `Status` | Always `QUEUED` until an editor/AI applies it |
| `Command_Text` | The instruction as typed |
| `Target_Excerpt` | Up to 600 characters of the target's raw text at queue time |

Apps Script actions (in `apps_script/Code.gs`, embedded in `cloud_sync.js` and copyable from **Sheet Setup → Copy Apps Script**):

- `GET  ?action=list_user_commands`
- `POST {action:"append_user_command", command:{...}}`
- `POST {action:"bulk_user_commands", commands:[...]}` (upsert by `Command_ID`, returns `count` and `rejected`)
- `POST {action:"delete_user_command", id:"UCMD-..."}`

Existing actions and tabs (`Commands`, `Research_Queue`, `External_Intel`, `Intel_Chunks`) are unchanged; `SCHEMA_VERSION` remains `2.0`.

### Updating the live Google Sheet (not done from this build)

This repository build has no credentials or Apps Script deployment access, so the live sheet has **not** been modified. To activate the tab:

1. Open the spreadsheet, then **Extensions → Apps Script**.
2. Open **Tools ▾ → Work Mode → Sheet Setup** (or the Cloud Sync button) and click **Copy Apps Script**, or copy the file [`apps_script/Code.gs`](../apps_script/Code.gs).
3. In the Apps Script editor replace `Code.gs` with the copied code and save.
4. **Deploy → Manage deployments → edit the active Web App deployment → New version → Deploy** (Web app, execute as yourself, access as before). Editing the script without creating a new deployment version keeps serving the old backend.
5. In **Sheet Setup**, paste the Web App URL (`https://script.google.com/macros/s/.../exec`) and click **Test & Connect**. The `User Commands` tab appears on the first push (or run any Work Mode list/push call once to trigger creation).
6. Queue a test command in Work Mode and press **Push to Sheet**; confirm its row appears in the `User Commands` tab and its queue chip reads `SHEET`.

Until step 5 is complete, commands remain in `localStorage` and can be moved with **Copy TSV** or **CSV**, or pushed automatically once the URL is linked.

## 7. Files added / changed

| File | Role |
|---|---|
| `src/work_mode_engine.js` | Work Mode overlay markup, reader, TTS controller, composer/queue UI, keyboard capture, `window.WorkMode` (`open`, `close`, `toggle`, `isOpen`) |
| `src/work_mode.css` | Top-bar cleanup (brand, gold Work Mode CTA, tab short labels, `Tools ▾` dropdown, hidden guide strip), full Work Mode overlay, darkened/light/parchment theme overrides, responsive rules |
| `src/cloud_sync.js` | `User Commands` client queue, normalization/voice-lock coercion, push/pull/delete API, Apps Script additions, updated tab list |
| `src/atelier_ux_engine.js` | `mountUtilityCluster` now renders the `Tools ▾` dropdown; all original utility button IDs are preserved inside it |
| `src/command_dock.js` | Legacy dock starts collapsed by default |
| `scripts/build_command_center.py` | Injects `work_mode.css` + `work_mode_engine.js`, gold Work Mode button, short tab labels |
| `apps_script/Code.gs` | Standalone copy of the embedded Apps Script backend |

## 8. Build and verify

```bash
python scripts/build_command_center.py
for f in src/*.js; do node --check "$f"; done
grep -ciE "SpeechRecognition|webkitSpeechRecognition|getUserMedia|MediaRecorder" dist/index.html   # must print 0
```

Note: the built-in legacy hotkeys still include `W` only in Work Mode; no legacy handler uses `W`, so there is no conflict.
