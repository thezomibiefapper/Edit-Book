# ANTI-PHILOSOPHY — Agent & Antigravity Master Context

## 1. Project Identity & Manuscript State
- **Author:** Prabhat Singh
- **Title:** *ANTI-PHILOSOPHY: The Death of Academic Philosophy and the Birth of Philosophy 2.0*
- **Current Baseline:** `v28` (`111,199` words, `1,288` paragraphs, `6,798` lines, `67` mental models, `122` thinkers, `18` sections).
- **Live Editorial Google Sheet:** `ANTI-PHILOSOPHY v28 — Editorial Command Queue`
  - **Spreadsheet ID:** `1Tzm4s-d0CcVl-rWwOyNPIhw11w0h0HDDy6YZmT-Dizg`
  - **URL:** `https://docs.google.com/spreadsheets/d/1Tzm4s-d0CcVl-rWwOyNPIhw11w0h0HDDy6YZmT-Dizg/edit`
  - **Synced State:** `External_Intel` rows `2–137` (`75` Phase 3 + `61` Boardroom Rulings R1–R6 = `136` dossiers); `Commands` rows `2–62` (`CMD-BRD-01`–`CMD-BRD-61`).

## 2. Hard Standing Rules (NEVER VIOLATE)
1. **Voice-Lock Protection:** `AN`, `INTRO`, `CH01`–`CH05` raw prose are **VOICE-LOCKED**. Never rewrite or flatten their raw voice; use `ENDNOTE_ADD` or `FRAME_APPEND` only.
2. **Zero Self-Help / LLM Slop:** Cold, sharp, descriptive naturalism only. Zero imperative self-help advice (*"you should"*, *"embrace"*, *"remember to"*), zero AI transitions (*"Moreover,"*, *"Crucially,"*, *"Ultimately,"*), zero em-dashes (`—`), zero markdown `**` leaks in prose.
3. **Zero Microphone / SpeechRecognition APIs:** `SpeechRecognition`, `webkitSpeechRecognition`, `getUserMedia`, and `MediaRecorder` are strictly banned (`0` hits allowed). `window.speechSynthesis` (TTS read-aloud output) is explicitly allowed and used in `src/tts_studio_engine.js`.
4. **Ultra-Short Replies & Direct Execution:** Execute directly into code/files/sheets without asking permission; confirm in 2–4 razor-short lines.

## 3. The 10 Final Core Philosophical Theories (Post-Boardroom Rounds 1–6)
1. **Symmetric Naturalism & Missing If** — Zero teleology or moral exceptionalism; deterministic causal accounting.
2. **Parameterized Constitutional Adequacy** — 5-Axiom constitutional hardware baseline (`CMD-BRD-36`, `CMD-BRD-57`).
3. **Unified Precision-Error Engine** — 5-to-1 predictive processing unification (`CMD-BRD-50`).
4. **Agonistic Dominance vs. Pure Everyday Sadism Split** — Bifurcated via Chester et al. 2019 (`CMD-BRD-53`, `CMD-BRD-54`), Nietzschean *Agon* boundary (`CMD-BRD-56`).
5. **Industrialized Mirror & Hostile-Scaffold Ablation** — Upgraded Clean-Room Test against algorithmic hijack (`CMD-BRD-51`, `CMD-BRD-58`).
6. **"Village Elects the Wolf" Capture & Scaled Reverse Dominance** — Prestige/Dominance capture + Boehm reverse dominance at scale (`CMD-BRD-45`, `CMD-BRD-46`).
7. **MMP 3-Gear Protocol + Anti-Arbitrage Circuit-Breaker** — Mixed Martial Philosophy operational architecture.
8. **2D+ Dopameter + T+Post Wanting/Liking Gate + Anti-Optimization Clause** (`CMD-BRD-55`).
9. **2-Axis Light-Cone Tensor & Prior-Pruning Apoptosis** — Active inference prior pruning (`CMD-BRD-41`).
10. **Non-Redemptive *Śānta* Witnessing (Pain-Threshold Abort) & *Raudra*-to-*Śānta* Epilogue** — Abhinavagupta non-redemptive *Śānta Rasa* (`CMD-BRD-49`, `CMD-BRD-59`).

## 4. Publishing Architecture (Round 6 Freeze)
- **Two-Layer Architecture (`CMD-BRD-60`):** `78k–88k` razor-tight Main Text + Backmatter Bunker for technical/academic proofs.
- **Pre-v29 Gates (`CMD-BRD-61`):** Legal/Vaknin clinical separation gate (Sam Vaknin framed strictly as phenomenological typology, cold-empathy debunked in `CMD-BRD-35`), Canonical Chapter Freeze, and `<=12` Core Engine Model Pruning (`CMD-BRD-52`).

## 5. Command Center v4.0 Architecture & Build Workflow
- **Source Modules (`src/`):**
  - `atelier_lux_theme.css` — 3 themes (`obsidian`, `parchment`, `midnight`), AAA contrast, locked z-index layers.
  - `graph_engine.js`, `mental_models_view.js`, `para_xray_view.js`, `line_analysis_view.js`, `manuscript_atlas_view.js`, `dialectic_sources_view.js` — 7 core interactive tabs.
  - `cloud_sync.js`, `command_dock.js` — Bidirectional Google Sheets sync & command queue.
  - `tts_studio_engine.js` — Output-only `window.speechSynthesis` audiobook studio with `cleanForSpeech`, live caption ticker, `Space`/`Alt+Arrow` shortcuts.
  - `work_mode_engine.js` + `work_mode.css` — Full-screen Work Mode (`W` / gold top-bar button): windowed section reader with `Paragraph ↔ Line` toggle and hash chips, independent output-only TTS (play/pause, hard stop `X`, `0.5×–3×`, voices, watchdog), local queue `ap_v28_user_cmds_queue_v1`, push/pull to the `User Commands` sheet tab (`CloudSync.getUserCommands/addUserCommand/deleteUserCommand/pushUserCommands/pullUserCommands`), offline `Copy TSV` / `CSV`. Legacy utility buttons live inside a single `Tools ▾` dropdown; legacy dock defaults collapsed; guide strip hidden. Docs: `docs/WORK_MODE_AND_USER_COMMANDS.md`, backend copy: `apps_script/Code.gs`.
  - `work_mode_composer.js` — Floating Antigravity-style bottom-center popup prompt box in Work Mode defaulting to **`User Commands`** (`[USER_COMMAND]`). Pressing `Enter` sends commentary straight to the Google Sheet `User Commands` tab (`Shift+Enter` for newline). **AI pull rule:** when the user asks to "pull the latest commentaries", read the `User Commands` sheet tab (or `ap_v28_user_cmds_queue_v1`) and implement each commentary bound to its exact `P_ID`/`L_ID` hash while strictly honoring Voice-Lock protection (`AN–CH05`).
  - `work_mode_lab.js` — 16-Axis Deep Structural AI Slop Radar v2 (antithesis/not-X-but-Y, tricolons, LLM closures, rhythmic cadence & end-rhyme jingles, participle tails, signposts, colon-punches, 233-term lexical fingerprint, false-nuance hedging, anthropomorphism, self-help drift, chiasmus, nominalization, anaphora, transitions, punctuation), `New Variety` (6 offline variants), and `Raw Stream` (3-step rawness dial). Preview-only; never mutates raw prose.
  - `work_mode_intel.js` — Right-rail Connections & Outside Intel panel (`Summary` | `Links` | `Critics` | `Outside`) surfacing all `1,288` para verdicts, `864` direct external links, `136` dossiers/Boardroom Rulings R1–R6, `2,019` curated graph edges, `33` dialectic contrasts, `122` thinkers, and `11` structural seams with one-click **`Send to Composer →`**.
  - `atelier_ux_engine.js` — `⌘K` Spotlight Palette with category filter pills, Zen mode, typography tuner.
  - `prose_surgery_engine.js` — 6-Axis Forensic Hash Slop Radar across all `1,110` prose para hashes & `6,218` line hashes (`Alt+D`), 16 detectors, 5 deterministic variations, red/green diff.
  - `atelier_intuitiveness_engine.js` — Contextual guide strip, `←/→` navigation history (`Alt+[/]`), `🧭 Hub`, persistent Resume, `1–7` tab keys.
  - `alien_graph_physics.js` — Tarjan Domino Collapse Simulator (`89` pillars, `17` dead wood), Shannon Info-Gain Curve (`8` Zero-Info Plateaus, `3` Supernovas), Ebbinghaus Forgetting Gaps (`145` gaps).
  - `alien_argument_xray.js` — Epistemic Armor (`104` unarmed claims), Cohesion Seams (`49` broken edit seams), *Raudra*-to-*Śānta* Arc (`6` late polemic relapses), Audiobook Breath/Choke-Line Lab (`252` choke lines).
  - `atelier_alien_lab.js` — Unified 8-tab Alien Intelligence Command Deck (`Alt+X`) + Pillar-Safe 85k Cut Scalpel.
- **Build Command:**
  ```bash
  python3 scripts/build_command_center.py
  ```
  Outputs self-contained single-file web app to `dist/index.html`.
- **Verification Command:**
  ```bash
  node --check src/*.js && ! grep -iE "SpeechRecognition|webkitSpeechRecognition|getUserMedia|MediaRecorder" dist/index.html
  ```
