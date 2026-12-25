# ANTI-PHILOSOPHY — Manuscript Command Center (v4.0)

Interactive offline-first editorial studio for Prabhat Singh's *ANTI-PHILOSOPHY* (`v28`: `111,199` words, `1,288` paragraphs, `6,798` lines, `67` models, `136` boardroom rulings).

## Quick Start
1. **Open the App Immediately:** Open `dist/index.html` in Chrome/Arc/Safari.
2. **Rebuild After Editing `src/` or `data/`:**
   ```bash
   python3 scripts/build_command_center.py
   ```
3. **Open in Antigravity:** Open this folder in Antigravity — it automatically reads `AGENTS.md` and `.agent/rules/anti-philosophy.md` for full manuscript, philosophical, and engineering context.

## Work Mode (Reader · TTS · Edit Commands)
- Click the gold **Work Mode** button in the top bar or press `W` / `Alt+W` (outside inputs).
- Full-screen focused reader for the active section with `P_ID` / `#P_Hash` and `L_ID` / `#L_Hash` chips, word counts, **Paragraph ↔ Line** toggle, and prev/next across sections.
- Built-in read-aloud with `Space` (play/pause), `←`/`→` (previous/next), `X` (stop), `0.5×–3×` rate, voice picker, and click-to-read-from-here. Output-only `window.speechSynthesis`; no microphone APIs.
- Command composer queues edits bound to the active paragraph/line target. Voice-locked targets allow only `ENDNOTE_ADD`, `FRAME_APPEND`, `FACT_CHECK`, `COMMENT`. Queue is stored locally in `ap_v28_user_cmds_queue_v1`, pushes to the **`User Commands`** tab when a sheet backend is linked, and always offers **Copy TSV** / **CSV** offline fallback.
- Top-bar clutter is collapsed into a single **Tools ▾** menu; the legacy dock starts collapsed and the guide strip is hidden.
- Full usage, column schema, and Apps Script redeploy steps: [`docs/WORK_MODE_AND_USER_COMMANDS.md`](docs/WORK_MODE_AND_USER_COMMANDS.md). Standalone backend copy: [`apps_script/Code.gs`](apps_script/Code.gs).

## Key Shortcuts
- `W` / `Alt+W` — Open Work Mode (see above for in-mode keys)
- `1`–`7` — Switch workspaces
- `⌘K` / `Ctrl+K` — Spotlight Search across 1,288 paras, 67 models, 136 rulings
- `Alt+D` — 6-Axis Forensic Hash Slop Radar & Prose Surgery
- `Alt+X` — 8-Tab Alien Telemetry Lab (Domino Cut Simulator, Shannon Info-Gain, Ebbinghaus Forgetting Curve, Epistemic Armor, *Raudra*-*Śānta* Arc, Breath Lab, Voice-DNA Drift, Pillar-Safe 85k Scalpel)
- `Alt+[` / `Alt+]` — Back / Forward navigation history
