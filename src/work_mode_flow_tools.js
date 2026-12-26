/* ============================================================================
 * ANTI-PHILOSOPHY Work Mode v7.0 — Author Flow Superpowers
 * Exposes: window.WorkModeFlowTools
 *
 * Four high-impact author flow tools mounted directly into Work Mode:
 *   1. Auto-Read Cruise Mode (toggleCruise, Shift+C)
 *      Watches TTS playback (#wm-big-tts-btn[data-state] & speechSynthesis)
 *      and auto-advances to the next paragraph after a 450ms breath pause.
 *   2. Spotlight Focus Dimmer (toggleSpotlight, D)
 *      Toggles .wm-spotlight-mode on #work-mode to dim non-active paragraphs
 *      to 20% opacity and elevate the active paragraph with a crisp gold halo.
 *   3. Per-Paragraph Marginalia Scratchpad (#wm-marginalia-box)
 *      Collapsible private author notes in the right rail keyed by active p_id,
 *      auto-saved to localStorage, with Promote to Command & Export (.md).
 *   4. Live 111k -> 85k Word-Budget Pill (#wm-word-budget-pill)
 *      Sums words queued for CUT / BACKMATTER / DELETE in CommandDock and
 *      localStorage, showing live progress toward the 85k target.
 *
 * Pure output-only TTS watching. Zero audio input APIs.
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;
  if (!doc) return;

  var STYLE_ID = 'wm-flow-tools-style';
  var CRUISE_PILL_ID = 'wm-cruise-pill';
  var SPOTLIGHT_BTN_ID = 'wm-spotlight-btn';
  var BUDGET_PILL_ID = 'wm-word-budget-pill';
  var MARGINALIA_ID = 'wm-marginalia-box';
  var MARGINALIA_TEXT_ID = 'wm-marginalia-textarea';
  var MARGINALIA_PID_ID = 'wm-marginalia-pid';
  var MARGINALIA_STATUS_ID = 'wm-marginalia-status';
  var MARGINALIA_COUNT_ID = 'wm-marginalia-count';

  var MARGINALIA_KEY = 'ap_wm_marginalia_v1';
  var SPOTLIGHT_KEY = 'ap_wm_spotlight_v1';
  var FALLBACK_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var CD_QUEUE_KEYS = ['ap_command_dock_v1', 'ap_v28_command_dock_v1', 'command_dock_cmds'];
  var POS_KEY = 'ap_wm_pos_v1';

  var DEFAULT_TOTAL_WORDS = 111199;
  var TARGET_WORDS = 85000;
  var CRUISE_PAUSE_MS = 450;
  var CRUISE_POLL_MS = 250;

  var state = {
    mounted: false,
    cruise: false,
    spotlight: false,
    collapsed: false,
    activePid: '',
    activeSection: '',
    lastTtsState: 'idle',
    wasSpeaking: false,
    cruiseTimer: null,
    cruisePoll: null,
    budgetTimer: null,
    manualStopUntil: 0,
    observers: [],
    saveFlashTimer: null
  };

  /* -------------------------------------------------------------------------- */
  /*  Storage & utility helpers                                                 */
  /* -------------------------------------------------------------------------- */
  function $(id) { return doc.getElementById(id); }

  function lsGet(key) {
    try { return global.localStorage ? global.localStorage.getItem(key) : null; } catch (e) { return null; }
  }

  function lsSet(key, val) {
    try { if (global.localStorage) global.localStorage.setItem(key, val); } catch (e) { /* quota / private */ }
  }

  function wordCount(text) {
    var t = String(text || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function fmtNum(n) {
    return Math.round(Number(n) || 0).toLocaleString('en-US');
  }

  function isWorkModeOpen() {
    if (global.WorkMode && typeof global.WorkMode.isOpen === 'function') {
      try { return !!global.WorkMode.isOpen(); } catch (e) { /* fall through */ }
    }
    var wm = $('work-mode');
    if (!wm) return false;
    return !wm.hidden && wm.style.display !== 'none' && wm.getAttribute('aria-hidden') !== 'true';
  }

  function isEditable(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function showToast(msg, isErr) {
    var el = $('wm-flow-toast');
    if (!el) {
      el = doc.createElement('div');
      el.id = 'wm-flow-toast';
      el.className = 'wm-flow-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      doc.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.classList.toggle('is-err', !!isErr);
    el.classList.add('is-visible');
    if (el.__timer) global.clearTimeout(el.__timer);
    el.__timer = global.setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2400);
  }

  /* -------------------------------------------------------------------------- */
  /*  Styles                                                                    */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if ($(STYLE_ID)) return;
    var st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      /* Toolbar flow pills */
      '.wm-flow-group {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-wrap: wrap;',
      '}',
      '.wm-flow-pill {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  padding: 4px 10px;',
      '  border-radius: 999px;',
      '  border: 1px solid rgba(212, 175, 106, 0.28);',
      '  background: rgba(15, 18, 28, 0.72);',
      '  color: rgba(235, 232, 224, 0.9);',
      '  font: 600 11.5px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  letter-spacing: 0.02em;',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '  transition: background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease, color 0.16s ease;',
      '}',
      '.wm-flow-pill:hover {',
      '  border-color: rgba(212, 175, 106, 0.6);',
      '  background: rgba(212, 175, 106, 0.14);',
      '}',
      '.wm-flow-pill.is-active {',
      '  border-color: rgba(212, 175, 106, 0.85);',
      '  background: rgba(212, 175, 106, 0.2);',
      '  color: #f6e3b4;',
      '}',

      /* Cruise ON pulsing indicator */
      '@keyframes wmCruisePulse {',
      '  0%, 100% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.45), 0 0 10px rgba(212, 175, 106, 0.25); }',
      '  50% { box-shadow: 0 0 0 5px rgba(56, 189, 248, 0), 0 0 16px rgba(56, 189, 248, 0.45); }',
      '}',
      '.wm-cruise-pill.is-on {',
      '  border-color: rgba(56, 189, 248, 0.85);',
      '  background: linear-gradient(135deg, rgba(56, 189, 248, 0.24), rgba(212, 175, 106, 0.2));',
      '  color: #e0f4ff;',
      '  animation: wmCruisePulse 1.8s ease-in-out infinite;',
      '}',

      /* Word budget pill */
      '.wm-budget-pill {',
      '  cursor: default;',
      '  border-color: rgba(16, 185, 129, 0.34);',
      '  background: rgba(10, 26, 22, 0.68);',
      '  color: #c8f5e3;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.wm-budget-pill.is-target-hit {',
      '  border-color: rgba(52, 211, 153, 0.85);',
      '  background: rgba(16, 185, 129, 0.22);',
      '  color: #ecfdf5;',
      '}',
      '.wm-budget-pill .wm-budget-track {',
      '  display: inline-block;',
      '  width: 34px;',
      '  height: 4px;',
      '  border-radius: 99px;',
      '  background: rgba(255, 255, 255, 0.14);',
      '  overflow: hidden;',
      '  vertical-align: middle;',
      '}',
      '.wm-budget-pill .wm-budget-fill {',
      '  display: block;',
      '  height: 100%;',
      '  width: 0%;',
      '  border-radius: 99px;',
      '  background: linear-gradient(90deg, #34d399, #d4af6a);',
      '  transition: width 0.25s ease;',
      '}',

      /* Spotlight Focus Dimmer */
      '#work-mode.wm-spotlight-mode .wm-para,',
      '#work-mode.wm-spotlight-mode .wm-line {',
      '  transition: opacity 0.22s ease, box-shadow 0.22s ease, transform 0.22s ease, background-color 0.22s ease;',
      '}',
      '#work-mode.wm-spotlight-mode .wm-para:not(.is-active),',
      '#work-mode.wm-spotlight-mode .wm-line:not(.is-active) {',
      '  opacity: 0.2;',
      '}',
      '#work-mode.wm-spotlight-mode .wm-para:not(.is-active):hover,',
      '#work-mode.wm-spotlight-mode .wm-line:not(.is-active):hover {',
      '  opacity: 0.62;',
      '}',
      '#work-mode.wm-spotlight-mode .wm-para.is-active,',
      '#work-mode.wm-spotlight-mode .wm-line.is-active {',
      '  opacity: 1;',
      '  position: relative;',
      '  z-index: 2;',
      '  border-radius: 10px;',
      '  box-shadow: 0 0 0 1px rgba(212, 175, 106, 0.58), 0 0 28px rgba(212, 175, 106, 0.16);',
      '}',

      /* Marginalia scratchpad card */
      '.wm-marginalia-card {',
      '  margin-top: 10px;',
      '  border: 1px solid rgba(212, 175, 106, 0.25);',
      '  border-radius: 10px;',
      '  background: rgba(14, 16, 24, 0.55);',
      '  overflow: hidden;',
      '}',
      '.wm-marginalia-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  width: 100%;',
      '  padding: 9px 12px;',
      '  border: 0;',
      '  background: transparent;',
      '  color: inherit;',
      '  font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  cursor: pointer;',
      '  text-align: left;',
      '}',
      '.wm-marginalia-head:hover {',
      '  background: rgba(212, 175, 106, 0.08);',
      '}',
      '.wm-marginalia-head-left {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  min-width: 0;',
      '}',
      '.wm-marginalia-pid {',
      '  padding: 1px 6px;',
      '  border-radius: 5px;',
      '  background: rgba(212, 175, 106, 0.16);',
      '  color: #ebd090;',
      '  font: 600 10.5px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;',
      '}',
      '.wm-marginalia-count {',
      '  padding: 1px 6px;',
      '  border-radius: 999px;',
      '  background: rgba(255, 255, 255, 0.1);',
      '  font-size: 10px;',
      '  opacity: 0.85;',
      '}',
      '.wm-marginalia-body {',
      '  padding: 0 12px 11px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '}',
      '.wm-marginalia-body[hidden] {',
      '  display: none;',
      '}',
      '.wm-marginalia-textarea {',
      '  width: 100%;',
      '  min-height: 76px;',
      '  max-height: 220px;',
      '  resize: vertical;',
      '  padding: 8px 10px;',
      '  border-radius: 7px;',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  background: rgba(6, 8, 14, 0.65);',
      '  color: inherit;',
      '  font: 400 12.5px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  box-sizing: border-box;',
      '}',
      '.wm-marginalia-textarea:focus {',
      '  outline: none;',
      '  border-color: rgba(212, 175, 106, 0.65);',
      '}',
      '.wm-marginalia-meta {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  font-size: 10.5px;',
      '  opacity: 0.72;',
      '}',
      '.wm-marginalia-actions {',
      '  display: flex;',
      '  gap: 6px;',
      '  flex-wrap: wrap;',
      '}',
      '.wm-marginalia-btn {',
      '  flex: 1 1 auto;',
      '  padding: 6px 8px;',
      '  border-radius: 7px;',
      '  border: 1px solid rgba(212, 175, 106, 0.34);',
      '  background: rgba(212, 175, 106, 0.12);',
      '  color: inherit;',
      '  font: 600 11px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '}',
      '.wm-marginalia-btn:hover {',
      '  background: rgba(212, 175, 106, 0.24);',
      '  border-color: rgba(212, 175, 106, 0.65);',
      '}',
      '.wm-marginalia-btn.is-secondary {',
      '  border-color: rgba(255, 255, 255, 0.18);',
      '  background: rgba(255, 255, 255, 0.06);',
      '}',
      '.wm-marginalia-btn.is-secondary:hover {',
      '  background: rgba(255, 255, 255, 0.13);',
      '}',

      /* Subtle floating toast */
      '.wm-flow-toast {',
      '  position: fixed;',
      '  left: 50%;',
      '  bottom: 22px;',
      '  transform: translateX(-50%) translateY(12px);',
      '  z-index: 99999;',
      '  padding: 8px 14px;',
      '  border-radius: 999px;',
      '  background: rgba(14, 17, 26, 0.94);',
      '  border: 1px solid rgba(212, 175, 106, 0.45);',
      '  color: #f3efe6;',
      '  font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: opacity 0.18s ease, transform 0.18s ease;',
      '}',
      '.wm-flow-toast.is-err { border-color: rgba(248, 113, 113, 0.75); color: #fecaca; }',
      '.wm-flow-toast.is-visible { opacity: 1; transform: translateX(-50%) translateY(0); }',

      '@media (prefers-reduced-motion: reduce) {',
      '  .wm-cruise-pill.is-on { animation: none; }',
      '}'
    ].join('\n');
    doc.head.appendChild(st);
  }

  /* -------------------------------------------------------------------------- */
  /*  Active paragraph lookup (BOOK_GRAPH + DOM)                                */
  /* -------------------------------------------------------------------------- */
  function getParagraphById(pid) {
    var g = global.BOOK_GRAPH;
    if (!pid || !g || !Array.isArray(g.paragraphs)) return null;
    for (var i = 0; i < g.paragraphs.length; i++) {
      if (String(g.paragraphs[i].p_id || '') === String(pid)) return g.paragraphs[i];
    }
    return null;
  }

  function getParagraphWordCount(p) {
    if (!p) return 0;
    if (typeof p.word_count === 'number' && p.word_count > 0) return p.word_count;
    var lines = p.lines || [];
    var total = 0;
    for (var i = 0; i < lines.length; i++) total += wordCount(lines[i].text);
    return total;
  }

  function getParagraphExcerpt(p) {
    if (!p) return '';
    var lines = p.lines || [];
    var parts = [];
    for (var i = 0; i < lines.length; i++) {
      var t = String(lines[i].text || '').trim();
      if (t) parts.push(t);
    }
    var full = parts.join(' ');
    return full.length > 260 ? full.slice(0, 259) + '…' : full;
  }

  function detectActiveTarget() {
    var wm = $('work-mode');
    var pid = '';
    var section = '';
    if (wm) {
      var activePara = wm.querySelector('.wm-para.is-active[data-pid]');
      if (activePara) pid = activePara.getAttribute('data-pid') || '';
      if (!pid) {
        var activeGroup = wm.querySelector('.wm-group.is-active-group[data-pid]');
        if (activeGroup) pid = activeGroup.getAttribute('data-pid') || '';
      }
      var sel = $('wm-section-select');
      if (sel && sel.value) section = sel.value;
    }
    if (!pid) {
      try {
        var pos = JSON.parse(lsGet(POS_KEY) || 'null');
        if (pos && pos.p_id) pid = String(pos.p_id);
        if (!section && pos && pos.section) section = String(pos.section);
      } catch (e) { /* ignore */ }
    }
    if (pid) {
      var p = getParagraphById(pid);
      if (p && p.section) section = String(p.section);
    }
    return { p_id: pid, section: section };
  }

  /* -------------------------------------------------------------------------- */
  /*  Feature 1: Auto-Read Cruise Mode (toggleCruise, Shift+C)                  */
  /* -------------------------------------------------------------------------- */
  function getTtsState() {
    var bigBtn = $('wm-big-tts-btn');
    if (bigBtn) {
      var attr = bigBtn.getAttribute('data-state');
      if (attr) return attr;
    }
    var pill = $('wm-tts-status');
    if (pill) {
      var pattr = pill.getAttribute('data-state');
      if (pattr) return pattr;
    }
    try {
      if (global.speechSynthesis && global.speechSynthesis.speaking) {
        return global.speechSynthesis.paused ? 'paused' : 'playing';
      }
    } catch (e) { /* ignore */ }
    return 'idle';
  }

  function clearCruiseTimer() {
    if (state.cruiseTimer) {
      global.clearTimeout(state.cruiseTimer);
      state.cruiseTimer = null;
    }
  }

  function renderCruisePill() {
    var pill = $(CRUISE_PILL_ID);
    if (!pill) return;
    pill.classList.toggle('is-on', state.cruise);
    pill.classList.toggle('is-active', state.cruise);
    pill.setAttribute('aria-pressed', state.cruise ? 'true' : 'false');
    pill.textContent = state.cruise ? '🚗 CRUISE ON' : '🚗 Cruise';
    pill.title = state.cruise
      ? 'Auto-Read Cruise ON — auto-advances after 450ms pause (Shift+C to stop)'
      : 'Auto-Read Cruise Mode: auto-advance paragraphs hands-free (Shift+C)';
  }

  function startSpeakingCurrent() {
    var ttsBtn = $('wm-big-tts-btn') || $('wm-tts-play-btn');
    if (!ttsBtn) return false;
    var cur = getTtsState();
    if (cur === 'playing') return true;
    ttsBtn.click();
    return true;
  }

  function stepNextParagraph() {
    var nextBtn = $('wm-big-next-btn') || $('wm-next-btn');
    if (!nextBtn || nextBtn.disabled) return false;
    nextBtn.click();
    return true;
  }

  function scheduleCruiseAdvance() {
    if (!state.cruise || !isWorkModeOpen()) return;
    if (Date.now() < state.manualStopUntil) return;
    clearCruiseTimer();
    state.cruiseTimer = global.setTimeout(function () {
      state.cruiseTimer = null;
      if (!state.cruise || !isWorkModeOpen()) return;
      var cur = getTtsState();
      if (cur === 'playing' || cur === 'paused') return;
      var stepped = stepNextParagraph();
      if (!stepped) {
        setCruise(false, { silent: true });
        showToast('Cruise complete — end of manuscript reached');
        return;
      }
      global.setTimeout(function () {
        if (!state.cruise || !isWorkModeOpen()) return;
        if (getTtsState() !== 'playing') startSpeakingCurrent();
      }, 90);
    }, CRUISE_PAUSE_MS);
  }

  function evaluateCruiseTransition() {
    var ttsState = getTtsState();
    var speaking = false;
    try { speaking = !!(global.speechSynthesis && global.speechSynthesis.speaking); } catch (e) { /* ignore */ }

    var prev = state.lastTtsState;
    var prevSpeaking = state.wasSpeaking;
    state.lastTtsState = ttsState;
    state.wasSpeaking = speaking;

    if (!state.cruise) return;
    if (ttsState === 'playing' || speaking) {
      clearCruiseTimer();
      return;
    }
    if (ttsState === 'paused') {
      clearCruiseTimer();
      return;
    }
    var endedNaturally = (prev === 'playing' && ttsState === 'idle') || (prevSpeaking && !speaking && ttsState === 'idle');
    if (endedNaturally) {
      scheduleCruiseAdvance();
    }
  }

  function startCruiseMonitor() {
    if (state.cruisePoll) return;
    state.cruisePoll = global.setInterval(evaluateCruiseTransition, CRUISE_POLL_MS);
  }

  function stopCruiseMonitor() {
    if (state.cruisePoll) {
      global.clearInterval(state.cruisePoll);
      state.cruisePoll = null;
    }
  }

  function setCruise(enabled, opts) {
    opts = opts || {};
    var next = !!enabled;
    state.cruise = next;
    clearCruiseTimer();
    renderCruisePill();
    if (next) {
      startCruiseMonitor();
      state.lastTtsState = getTtsState();
      if (!opts.silent) showToast('🚗 Cruise Mode ON (Shift+C to stop)');
      if (state.lastTtsState === 'idle') {
        startSpeakingCurrent();
      }
    } else {
      stopCruiseMonitor();
      if (!opts.silent) showToast('Cruise Mode OFF');
    }
    return state.cruise;
  }

  function toggleCruise() {
    return setCruise(!state.cruise);
  }

  /* -------------------------------------------------------------------------- */
  /*  Feature 2: Spotlight Focus Dimmer (toggleSpotlight, D)                    */
  /* -------------------------------------------------------------------------- */
  function applySpotlight() {
    var wm = $('work-mode');
    if (wm) wm.classList.toggle('wm-spotlight-mode', state.spotlight);
    var btn = $(SPOTLIGHT_BTN_ID);
    if (btn) {
      btn.classList.toggle('is-active', state.spotlight);
      btn.setAttribute('aria-pressed', state.spotlight ? 'true' : 'false');
      btn.textContent = state.spotlight ? '🔦 Focus ON' : '🔦 Spotlight';
      btn.title = state.spotlight
        ? 'Spotlight Focus ON — non-active paragraphs dimmed to 20% (D)'
        : 'Spotlight Focus Dimmer — dim non-active paragraphs to 20% (D)';
    }
  }

  function setSpotlight(enabled, opts) {
    opts = opts || {};
    state.spotlight = !!enabled;
    lsSet(SPOTLIGHT_KEY, state.spotlight ? '1' : '0');
    applySpotlight();
    if (!opts.silent) {
      showToast(state.spotlight ? '🔦 Spotlight Focus ON' : 'Spotlight Focus OFF');
    }
    return state.spotlight;
  }

  function toggleSpotlight() {
    return setSpotlight(!state.spotlight);
  }

  /* -------------------------------------------------------------------------- */
  /*  Feature 3: Per-Paragraph Marginalia Scratchpad (#wm-marginalia-box)       */
  /* -------------------------------------------------------------------------- */
  function readMarginaliaStore() {
    try {
      var parsed = JSON.parse(lsGet(MARGINALIA_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
  }

  function writeMarginaliaStore(store) {
    lsSet(MARGINALIA_KEY, JSON.stringify(store));
  }

  function countMarginaliaEntries(store) {
    var s = store || readMarginaliaStore();
    var keys = Object.keys(s);
    var n = 0;
    for (var i = 0; i < keys.length; i++) {
      var entry = s[keys[i]];
      var txt = typeof entry === 'string' ? entry : (entry && entry.text) || '';
      if (String(txt).trim()) n += 1;
    }
    return n;
  }

  function getMarginaliaFor(pid) {
    if (!pid) return '';
    var store = readMarginaliaStore();
    var entry = store[pid];
    if (typeof entry === 'string') return entry;
    return entry && typeof entry.text === 'string' ? entry.text : '';
  }

  function saveMarginaliaFor(pid, text, section) {
    if (!pid) return;
    var store = readMarginaliaStore();
    var val = String(text || '');
    if (!val.trim()) {
      delete store[pid];
    } else {
      store[pid] = {
        text: val,
        section: section || state.activeSection || '',
        updatedAt: new Date().toISOString()
      };
    }
    writeMarginaliaStore(store);
    var countEl = $(MARGINALIA_COUNT_ID);
    if (countEl) countEl.textContent = String(countMarginaliaEntries(store));
    var statusEl = $(MARGINALIA_STATUS_ID);
    if (statusEl) {
      statusEl.textContent = val.trim() ? ('Saved · ' + wordCount(val) + 'w') : 'Empty';
      if (state.saveFlashTimer) global.clearTimeout(state.saveFlashTimer);
      state.saveFlashTimer = global.setTimeout(function () {
        var el = $(MARGINALIA_STATUS_ID);
        if (el && el.textContent.indexOf('Saved') === 0) {
          el.textContent = wordCount(val) + 'w · auto-saved';
        }
      }, 900);
    }
  }

  function syncMarginaliaTarget() {
    var target = detectActiveTarget();
    var pid = target.p_id || '';
    var section = target.section || '';
    var changed = pid !== state.activePid;
    state.activePid = pid;
    state.activeSection = section;

    var pidEl = $(MARGINALIA_PID_ID);
    if (pidEl) pidEl.textContent = pid || '—';

    var countEl = $(MARGINALIA_COUNT_ID);
    if (countEl) countEl.textContent = String(countMarginaliaEntries());

    var ta = $(MARGINALIA_TEXT_ID);
    if (ta && (changed || doc.activeElement !== ta)) {
      var savedText = getMarginaliaFor(pid);
      if (ta.value !== savedText) ta.value = savedText;
      var statusEl = $(MARGINALIA_STATUS_ID);
      if (statusEl) statusEl.textContent = savedText.trim() ? (wordCount(savedText) + 'w · auto-saved') : 'Auto-saves on type';
    }
  }

  function promoteNoteToCommand() {
    syncMarginaliaTarget();
    var pid = state.activePid;
    var ta = $(MARGINALIA_TEXT_ID);
    var note = ta ? String(ta.value || '').trim() : getMarginaliaFor(pid).trim();
    if (!note) {
      showToast('Write a marginalia note first.', true);
      if (ta) ta.focus();
      return null;
    }
    var p = getParagraphById(pid);
    var overrides = {
      target_type: 'PARA',
      p_id: pid || null,
      section: (p && p.section) || state.activeSection || null,
      voice_locked: !!(p && p.voice_protected),
      excerpt: getParagraphExcerpt(p),
      intent: 'Marginalia Note'
    };

    if (global.CommandDock && typeof global.CommandDock.queueCommand === 'function') {
      try {
        var cmd = global.CommandDock.queueCommand(note, overrides);
        updateWordBudgetPill();
        showToast('📥 Promoted note for ' + (pid || 'target') + ' to CommandDock');
        return cmd;
      } catch (e) {
        showToast('Could not queue via CommandDock: ' + (e && e.message || e), true);
      }
    }

    var wmInput = $('wm-command-input');
    if (wmInput) {
      wmInput.value = note;
      wmInput.dispatchEvent(new Event('input', { bubbles: true }));
      wmInput.focus();
      showToast('Copied note into Edit Command box for ' + (pid || 'target'));
      return { p_id: pid, command_text: note, fallback: true };
    }

    showToast('CommandDock not available in this view.', true);
    return null;
  }

  function exportAllNotesMarkdown() {
    var store = readMarginaliaStore();
    var pids = Object.keys(store).sort();
    var lines = [
      '# ANTI-PHILOSOPHY — Author Marginalia Notes',
      '',
      '_Exported: ' + new Date().toISOString() + '_',
      ''
    ];
    var count = 0;
    for (var i = 0; i < pids.length; i++) {
      var pid = pids[i];
      var entry = store[pid];
      var text = typeof entry === 'string' ? entry : (entry && entry.text) || '';
      if (!String(text).trim()) continue;
      count += 1;
      var sec = (entry && entry.section) || '';
      var updated = (entry && entry.updatedAt) ? (' · ' + entry.updatedAt) : '';
      lines.push('## ' + pid + (sec ? ' (' + sec + ')' : ''));
      if (updated) lines.push('_Updated' + updated + '_');
      lines.push('');
      lines.push(String(text).trim());
      lines.push('');
    }
    if (!count) {
      showToast('No marginalia notes to export yet.', true);
      return '';
    }
    var md = lines.join('\n');

    try {
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        global.navigator.clipboard.writeText(md).catch(function () {});
      }
    } catch (e) { /* ignore */ }

    try {
      var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = 'anti_philosophy_marginalia_' + new Date().toISOString().slice(0, 10) + '.md';
      doc.body.appendChild(a);
      a.click();
      doc.body.removeChild(a);
      global.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (e2) { /* ignore */ }

    showToast('📋 Exported ' + count + ' marginalia note' + (count === 1 ? '' : 's') + ' (.md)');
    return md;
  }

  function buildMarginaliaBox() {
    if ($(MARGINALIA_ID)) return $(MARGINALIA_ID);
    var box = doc.createElement('section');
    box.id = MARGINALIA_ID;
    box.className = 'wm-card wm-marginalia-card';
    box.setAttribute('aria-label', 'Per-paragraph marginalia scratchpad');
    box.innerHTML =
      '<button type="button" class="wm-marginalia-head" id="wm-marginalia-toggle" aria-expanded="true">' +
        '<span class="wm-marginalia-head-left">' +
          '<span>📝 Marginalia</span>' +
          '<span class="wm-marginalia-pid" id="' + MARGINALIA_PID_ID + '">—</span>' +
        '</span>' +
        '<span class="wm-marginalia-count" id="' + MARGINALIA_COUNT_ID + '" title="Total saved notes">0</span>' +
      '</button>' +
      '<div class="wm-marginalia-body" id="wm-marginalia-body">' +
        '<textarea id="' + MARGINALIA_TEXT_ID + '" class="wm-marginalia-textarea" rows="3" placeholder="Private note for this paragraph… (auto-saved locally)"></textarea>' +
        '<div class="wm-marginalia-meta">' +
          '<span id="' + MARGINALIA_STATUS_ID + '">Auto-saves on type</span>' +
          '<span>localStorage</span>' +
        '</div>' +
        '<div class="wm-marginalia-actions">' +
          '<button type="button" class="wm-marginalia-btn" id="wm-marginalia-promote-btn" title="Send this note straight to CommandDock for the active paragraph">📥 Promote Note to Command</button>' +
          '<button type="button" class="wm-marginalia-btn is-secondary" id="wm-marginalia-export-btn" title="Export all marginalia notes as Markdown">📋 Export All Notes (.md)</button>' +
        '</div>' +
      '</div>';

    var toggleBtn = box.querySelector('#wm-marginalia-toggle');
    var bodyEl = box.querySelector('#wm-marginalia-body');
    toggleBtn.addEventListener('click', function () {
      state.collapsed = !state.collapsed;
      bodyEl.hidden = state.collapsed;
      toggleBtn.setAttribute('aria-expanded', state.collapsed ? 'false' : 'true');
    });

    var ta = box.querySelector('#' + MARGINALIA_TEXT_ID);
    ta.addEventListener('input', function () {
      if (!state.activePid) syncMarginaliaTarget();
      saveMarginaliaFor(state.activePid, ta.value, state.activeSection);
    });

    box.querySelector('#wm-marginalia-promote-btn').addEventListener('click', promoteNoteToCommand);
    box.querySelector('#wm-marginalia-export-btn').addEventListener('click', exportAllNotesMarkdown);
    return box;
  }

  /* -------------------------------------------------------------------------- */
  /*  Feature 4: Live 111k -> 85k Word-Budget Pill (#wm-word-budget-pill)       */
  /* -------------------------------------------------------------------------- */
  function getManuscriptTotalWords() {
    var g = global.BOOK_GRAPH;
    if (g && Array.isArray(g.paragraphs) && g.paragraphs.length) {
      var sum = 0;
      for (var i = 0; i < g.paragraphs.length; i++) sum += getParagraphWordCount(g.paragraphs[i]);
      if (sum > 0) return sum;
    }
    return DEFAULT_TOTAL_WORDS;
  }

  function collectQueuedCommands() {
    var out = [];
    var seen = {};
    function pushList(list) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c || typeof c !== 'object') continue;
        var id = String(c.id || c.Command_ID || ('idx_' + i + '_' + (c.p_id || c.P_ID || '') + '_' + (c.command_text || c.Command_Text || '').slice(0, 24)));
        if (seen[id]) continue;
        seen[id] = true;
        out.push(c);
      }
    }
    if (global.CommandDock && typeof global.CommandDock.getCommands === 'function') {
      try { pushList(global.CommandDock.getCommands()); } catch (e) { /* ignore */ }
    }
    if (global.CloudSync && typeof global.CloudSync.getUserCommands === 'function') {
      try { pushList(global.CloudSync.getUserCommands()); } catch (e) { /* ignore */ }
    }
    var keys = [FALLBACK_QUEUE_KEY].concat(CD_QUEUE_KEYS);
    for (var k = 0; k < keys.length; k++) {
      var raw = lsGet(keys[k]);
      if (!raw) continue;
      try { pushList(JSON.parse(raw)); } catch (e) { /* ignore */ }
    }
    return out;
  }

  function isCutAction(cmd) {
    var action = String(cmd.action || cmd.Action || '').toUpperCase();
    var intent = String(cmd.intent || '').toUpperCase();
    if (/\b(CUT|BACKMATTER|DELETE)\b/.test(action)) return true;
    if (/\b(CUT|BACKMATTER|DELETE)\b/.test(intent)) return true;
    if (action && /^(ENDNOTE_ADD|FRAME_APPEND|FACT_CHECK|COMMENT|INSERT_AFTER)$/.test(action)) return false;
    var text = String(cmd.command_text || cmd.Command_Text || '').trim().toUpperCase();
    return /^(CUT|BACKMATTER|MOVE TO BACKMATTER|DELETE|REMOVE)\b/.test(text);
  }

  function computeWordBudgetStats() {
    var totalWords = getManuscriptTotalWords();
    var cmds = collectQueuedCommands();
    var countedTargets = {};
    var queuedCutWords = 0;
    var cutCmdCount = 0;

    for (var i = 0; i < cmds.length; i++) {
      var c = cmds[i];
      var status = String(c.status || c.Status || 'PENDING').toUpperCase();
      if (status === 'DONE' || status === 'APPLIED' || status === 'CANCELLED' || status === 'DISMISSED') continue;
      if (!isCutAction(c)) continue;
      cutCmdCount += 1;

      var pid = String(c.p_id || c.P_ID || '');
      var lid = String(c.l_id || c.L_ID || '');
      var targetKey = lid ? ('L:' + lid) : (pid ? ('P:' + pid) : ('C:' + i));
      if (countedTargets[targetKey]) continue;
      countedTargets[targetKey] = true;

      var w = 0;
      if (pid) {
        var p = getParagraphById(pid);
        if (p) {
          if (lid && Array.isArray(p.lines)) {
            for (var j = 0; j < p.lines.length; j++) {
              if (String(p.lines[j].line_id || '') === lid) {
                w = wordCount(p.lines[j].text);
                break;
              }
            }
          }
          if (!w) w = getParagraphWordCount(p);
        }
      }
      if (!w) w = wordCount(c.excerpt || c.target_excerpt || c.Target_Excerpt || '');
      queuedCutWords += w;
    }

    var needed = Math.max(0, totalWords - TARGET_WORDS);
    var projected = Math.max(0, totalWords - queuedCutWords);
    var pct = needed > 0 ? Math.min(100, (queuedCutWords / needed) * 100) : 100;

    return {
      totalWords: totalWords,
      targetWords: TARGET_WORDS,
      queuedCutWords: queuedCutWords,
      cutCmdCount: cutCmdCount,
      needed: needed,
      projected: projected,
      progressPct: Math.round(pct)
    };
  }

  function updateWordBudgetPill() {
    var pill = $(BUDGET_PILL_ID);
    if (!pill) return null;
    var stats = computeWordBudgetStats();
    var hit = stats.projected <= stats.targetWords;
    pill.classList.toggle('is-target-hit', hit);
    var label = '📉 ' + fmtNum(stats.totalWords) + 'w → ' + Math.round(stats.targetWords / 1000) + 'k target (-' + fmtNum(stats.queuedCutWords) + ' words queued)';
    pill.innerHTML =
      '<span>' + label + '</span>' +
      '<span class="wm-budget-track" aria-hidden="true"><span class="wm-budget-fill" style="width:' + stats.progressPct + '%"></span></span>';
    pill.title = stats.cutCmdCount + ' CUT/BACKMATTER/DELETE command' + (stats.cutCmdCount === 1 ? '' : 's') +
      ' queued · Projected: ' + fmtNum(stats.projected) + 'w (' + stats.progressPct + '% of -' + fmtNum(stats.needed) + 'w goal)';
    return stats;
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Mounting & Observers                                                  */
  /* -------------------------------------------------------------------------- */
  function mountControls() {
    var wm = $('work-mode');
    if (!wm) return false;
    injectStyles();

    var toolbarRight = wm.querySelector('.wm-toolbar-right') || wm.querySelector('.wm-header-right') || wm.querySelector('#wm-big-nav-bar');
    if (toolbarRight && !$('wm-flow-group')) {
      var group = doc.createElement('div');
      group.id = 'wm-flow-group';
      group.className = 'wm-flow-group';

      var cruisePill = doc.createElement('button');
      cruisePill.type = 'button';
      cruisePill.id = CRUISE_PILL_ID;
      cruisePill.className = 'wm-flow-pill wm-cruise-pill';
      cruisePill.setAttribute('aria-pressed', 'false');
      cruisePill.addEventListener('click', toggleCruise);

      var spotBtn = doc.createElement('button');
      spotBtn.type = 'button';
      spotBtn.id = SPOTLIGHT_BTN_ID;
      spotBtn.className = 'wm-flow-pill';
      spotBtn.setAttribute('aria-pressed', 'false');
      spotBtn.addEventListener('click', toggleSpotlight);

      var budgetPill = doc.createElement('span');
      budgetPill.id = BUDGET_PILL_ID;
      budgetPill.className = 'wm-flow-pill wm-budget-pill';
      budgetPill.setAttribute('aria-live', 'polite');

      group.appendChild(cruisePill);
      group.appendChild(spotBtn);
      group.appendChild(budgetPill);
      toolbarRight.insertBefore(group, toolbarRight.firstChild);
    }

    var composePanel = wm.querySelector('.wm-rail-panel[data-rail-panel="compose"]') || wm.querySelector('.wm-rail');
    if (composePanel && !$(MARGINALIA_ID)) {
      composePanel.appendChild(buildMarginaliaBox());
    }

    if (!state.mounted) {
      state.mounted = true;
      state.spotlight = lsGet(SPOTLIGHT_KEY) === '1';

      // Watch TTS state attribute on #wm-big-tts-btn
      var bigTts = $('wm-big-tts-btn');
      if (bigTts && global.MutationObserver) {
        var ttsObs = new global.MutationObserver(evaluateCruiseTransition);
        ttsObs.observe(bigTts, { attributes: true, attributeFilter: ['data-state'] });
        state.observers.push(ttsObs);
      }

      // Detect manual stops so cruise doesn't restart after Stop click
      var stopBtn = $('wm-tts-stop-btn');
      if (stopBtn) {
        stopBtn.addEventListener('click', function () {
          state.manualStopUntil = Date.now() + 2000;
          clearCruiseTimer();
        });
      }

      // Watch active paragraph changes for marginalia syncing
      var reader = $('wm-reader');
      if (reader && global.MutationObserver) {
        var readerObs = new global.MutationObserver(syncMarginaliaTarget);
        readerObs.observe(reader, { subtree: true, attributes: true, attributeFilter: ['class', 'data-pid'], childList: true });
        state.observers.push(readerObs);
      }

      // Refresh budget pill on queue events and localStorage changes
      global.addEventListener('storage', function () {
        updateWordBudgetPill();
        syncMarginaliaTarget();
      });
      if (global.StudioBus && typeof global.StudioBus.on === 'function') {
        try {
          global.StudioBus.on('command:queued', updateWordBudgetPill);
          global.StudioBus.on('command:deleted', updateWordBudgetPill);
        } catch (e) { /* ignore */ }
      }
      if (!state.budgetTimer) {
        state.budgetTimer = global.setInterval(updateWordBudgetPill, 3000);
      }
    }

    renderCruisePill();
    applySpotlight();
    syncMarginaliaTarget();
    updateWordBudgetPill();
    return true;
  }

  function onKeyDown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (!isWorkModeOpen()) return;
    if (doc.getElementById('ap-v28-cloud-sync-modal')) return;
    var target = (e.target && e.target.nodeType === 1) ? e.target : doc.activeElement;
    if (isEditable(target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    var key = e.key || '';
    var low = key.toLowerCase();

    if (low === 'x') {
      state.manualStopUntil = Date.now() + 2000;
      clearCruiseTimer();
      return;
    }

    // Shift+C -> Auto-Read Cruise Mode
    if (e.shiftKey && low === 'c') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mountControls();
      toggleCruise();
      return;
    }

    // D -> Spotlight Focus Dimmer
    if (!e.shiftKey && low === 'd') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mountControls();
      toggleSpotlight();
      return;
    }
  }

  function init() {
    global.addEventListener('keydown', onKeyDown, true);
    mountControls();
    if (global.MutationObserver && doc.body) {
      var bodyObs = new global.MutationObserver(function () {
        var wm = $('work-mode');
        if (wm && !$(CRUISE_PILL_ID)) {
          state.mounted = false;
          mountControls();
        }
      });
      bodyObs.observe(doc.body, { childList: true });
      state.observers.push(bodyObs);
    }
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.WorkModeFlowTools = {
    version: '7.0',
    mount: mountControls,
    toggleCruise: toggleCruise,
    setCruise: setCruise,
    isCruiseOn: function () { return state.cruise; },
    toggleSpotlight: toggleSpotlight,
    setSpotlight: setSpotlight,
    isSpotlightOn: function () { return state.spotlight; },
    syncMarginalia: syncMarginaliaTarget,
    promoteNoteToCommand: promoteNoteToCommand,
    exportAllNotesMarkdown: exportAllNotesMarkdown,
    getMarginalia: readMarginaliaStore,
    refreshWordBudget: updateWordBudgetPill,
    getWordBudgetStats: computeWordBudgetStats
  };
})(window);
