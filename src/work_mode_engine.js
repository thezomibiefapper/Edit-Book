/* ============================================================================
 * ANTI-PHILOSOPHY v28 - Work Mode Engine (window.WorkMode)
 *
 * One focused, full-screen surface for three jobs:
 *   1. Read the manuscript (Paragraph <-> Line granularity) with hash IDs + word counts.
 *   2. Hear it read aloud through output-only window.speechSynthesis, with an
 *      instant Stop, pause/resume, 0.5x-5x rate and voice selection.
 *   3. Queue edit commands bound to the active P_ID / P_Hash / L_ID / L_Hash.
 *      Commands persist locally and push to the "User Commands" sheet tab when
 *      CloudSync is configured; Copy TSV / CSV / Sheet Setup always work offline.
 *
 * Voice-lock policy (source of truth: BOOK_GRAPH.paragraphs[].voice_protected):
 *   locked targets  -> ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, COMMENT (default ENDNOTE_ADD)
 *   unlocked targets -> all of the above + REWRITE, REPLACE, INSERT_AFTER, CUT
 *
 * Keyboard while Work Mode is open (capture-phase, window level):
 *   R / Space = play/pause · Left/K/P = previous · Right/J/N = next · X = stop speech
 *   [ / ] = slower/faster TTS (-/+0.25x, 0.5x-5x) · Esc = exit
 *   G or / = Jump palette · C = Compose · Q = Queue panel · T = cycle theme
 *   Ctrl/Cmd+Enter in the command box = queue command
 * Closed: W or Alt+W opens Work Mode (ignored while typing in a field).
 *
 * Extras: word-level karaoke highlight while speaking, book-spine minimap
 * (voice-lock + queued-command map, click to jump), live prose telemetry for
 * the active target, speaking ETA, instruction templates, AI brief export,
 * undo for deleted commands, draft autosave, reader text-size control.
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;
  if (!doc) return;

  var OVERLAY_ID = 'work-mode';
  var TOAST_ID = 'wm-toast';
  var VIEW_KEY = 'ap_wm_view_v1';
  var TTS_PREFS_KEY = 'ap_wm_tts_v1';
  var POS_KEY = 'ap_wm_pos_v1';
  var RAIL_TAB_KEY = 'ap_wm_rail_tab_v1';
  var LAST_CMD_KEY = 'ap_wm_last_cmd_v1';
  var FALLBACK_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var FALLBACK_COLUMNS = [
    'Command_ID', 'Created_At', 'Target_Type', 'Section', 'P_ID', 'P_Hash',
    'L_ID', 'L_Hash', 'Voice_Locked', 'Action', 'Status', 'Command_Text', 'Target_Excerpt'
  ];

  var RATE_MIN = 0.5;
  var RATE_MAX = 6.0;
  var RATE_STEP = 0.05;
  var RATE_KEY_STEP = 0.25;
  var DEFAULT_RATE = 6.0;
  var CHUNK_MAX = 180;
  var EXCERPT_MAX = 600;
  var PRESETS = [1.0, 1.5, 2.0, 3.0, 4.0, 6.0];
  var FONT_MIN = 16;
  var FONT_MAX = 27;
  var FONT_STEP = 1;
  var FONT_DEFAULT = 19;

  var THEME_LABELS = { obsidian: 'Obsidian', parchment: 'Parchment', midnight: 'Midnight' };
  var THEME_ORDER = ['obsidian', 'parchment', 'midnight'];
  var BOOK_TITLE = 'ANTI-PHILOSOPHY';

  // One-click instruction scaffolds. A template only appears when the current
  // voice-lock policy allows at least one of its actions; the first allowed
  // action in the list becomes the selected action when the chip is clicked.
  var TEMPLATES = [
    { id: 'tighten', label: 'Tighten', actions: ['REWRITE'], text: 'Tighten this passage: keep the claim and the voice, cut filler and repeated setup, and end on the sharpest sentence.' },
    { id: 'deslop', label: 'De-slop', actions: ['REWRITE'], text: 'Strip AI-style filler, cliches, and throat-clearing. Preserve the argument, the cadence, and every direct quote.' },
    { id: 'cut', label: 'Cut filler', actions: ['REWRITE'], text: 'Cut whatever repeats an earlier point or only warms up the paragraph. Keep what is new and end clean.' },
    { id: 'claim', label: 'Sharpen claim', actions: ['REWRITE', 'REPLACE'], text: 'Sharpen the central claim so it lands in one sentence. Keep the supporting example and remove hedging.' },
    { id: 'bridge', label: 'Bridge', actions: ['INSERT_AFTER'], text: 'Add one short bridge after this target that carries the idea into the next paragraph without announcing the move.' },
    { id: 'factcheck', label: 'Fact-check', actions: ['FACT_CHECK'], text: 'Verify every factual, historical, or citation claim here. Flag unsupported assertions and supply exact sources.' },
    { id: 'endnote', label: 'Endnote', actions: ['ENDNOTE_ADD'], text: 'Draft an endnote anchored here with the source, context, or caveat. Do not alter the paragraph itself.' },
    { id: 'frame', label: 'Frame note', actions: ['FRAME_APPEND'], text: 'Append a short framing note that situates this passage without changing its words.' },
    { id: 'comment', label: 'Comment', actions: ['COMMENT'], text: 'Leave an editorial note on what works, what drags, and the single highest-leverage fix.' }
  ];

  var LOCKED_ACTIONS = ['ENDNOTE_ADD', 'FRAME_APPEND', 'FACT_CHECK', 'COMMENT'];
  var UNLOCKED_ACTIONS = ['REWRITE', 'REPLACE', 'INSERT_AFTER', 'CUT', 'ENDNOTE_ADD', 'FRAME_APPEND', 'FACT_CHECK', 'COMMENT'];
  var ACTION_LABELS = {
    REWRITE: 'Rewrite',
    REPLACE: 'Replace',
    INSERT_AFTER: 'Insert after',
    CUT: 'Cut',
    ENDNOTE_ADD: 'Endnote add',
    FRAME_APPEND: 'Frame append',
    FACT_CHECK: 'Fact check',
    COMMENT: 'Comment'
  };
  var ACTION_PLACEHOLDERS = {
    REWRITE: 'Rewrite instruction: keep the argument, tighten the prose, no em-dashes or AI clichés...',
    REPLACE: 'Replace the target with: ...',
    INSERT_AFTER: 'Insert after the target: ...',
    CUT: 'Cut the target and say why: ...',
    ENDNOTE_ADD: 'Endnote to add (anchored here, prose untouched): ...',
    FRAME_APPEND: 'Framing note to append (prose untouched): ...',
    FACT_CHECK: 'Claim to fact-check: ...',
    COMMENT: 'Editorial note for the editor / AI: ...'
  };

  var ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.6v14.8L20 12 7 4.6z"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.6" width="4.2" height="14.8" rx="1"/><rect x="13.8" y="4.6" width="4.2" height="14.8" rx="1"/></svg>';
  var ICON_STOP = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  var ICON_SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.3"/><path d="M20 20l-4.3-4.3"/></svg>';
  var ICON_PALETTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.3 0 2-.8 2-1.8 0-.8-.5-1.3-.5-2.1 0-1 .8-1.8 1.9-1.8h1.8a3.6 3.6 0 0 0 3.6-3.6c0-4.7-4-8.3-8.8-8.3Z"/><circle cx="7.9" cy="11.6" r="1.1" fill="currentColor" stroke="none"/><circle cx="10.4" cy="7.8" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="7.7" r="1.1" fill="currentColor" stroke="none"/></svg>';
  var ICON_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="5" y="10.4" width="14" height="10" rx="2.4"/><path d="M8 10.4V8a4 4 0 0 1 8 0v2.4"/></svg>';
  var ICON_PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4.2-1 10-10a2.2 2.2 0 0 0-3.1-3.1l-10 10L4 20Z"/><path d="M13.6 7.4l3 3"/></svg>';
  var ICON_STACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h10"/></svg>';
  var ICON_ARROW_R = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  var root = null;
  var state = {
    booted: false,
    open: false,
    view: 'para',
    paras: [],
    paraById: {},
    paraOrder: {},
    parasBySection: {},
    sections: [],
    sectionMeta: {},
    lineIndex: {},
    lineOrder: {},
    flatLines: [],
    section: '',
    paraId: '',
    lineId: '',
    ctx: null,
    lastFocus: null,
    toastTimer: null,
    toastAction: null,
    statusTimer: null,
    resizeObserver: null,
    themeObserver: null,
    spineGeom: null,
    draftTimer: null,
    undo: null,
    cfgSig: '',
    railTab: 'compose',
    activeTemplate: '',
    prefs: { rate: DEFAULT_RATE, voiceURI: '', fontSize: FONT_DEFAULT },
    jump: { open: false, results: [], sel: 0, lastFocus: null },
    spine: { geom: null, hoverIdx: -1 },
    tts: {
      playing: false,
      paused: false,
      error: '',
      session: 0,
      queue: [],
      qIdx: 0,
      currentText: '',
      voices: [],
      resumeGuardTimer: null,
      speakDelayTimer: null,
      chunkWatchTimer: null,
      chunkToken: 0,
      hlHost: null,
      hlFull: '',
      hlWords: [],
      hlWordStarts: [],
      hlActive: -1,
      hlCStart: 0,
      hlChunkW0: -1,
      hlChunkW1: -1,
      karaokeTimer: null,
      karaokeGotBoundary: false
    }
  };

  /* -------------------------------------------------------------------------- */
  /*  Small utilities                                                           */
  /* -------------------------------------------------------------------------- */
  function $(id) { return doc.getElementById(id); }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hashOf(id) {
    var s = String(id || '');
    var i = s.lastIndexOf('-');
    return i > -1 ? s.slice(i + 1) : s;
  }

  function countWords(text) {
    var t = String(text || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function lib() { return global.WorkModeLib || null; }

  function normalizeSpace(text) {
    var L = lib();
    if (L && typeof L.normalizeSpace === 'function') return L.normalizeSpace(text);
    return String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
  }

  function fmtDuration(seconds) {
    var L = lib();
    if (L && typeof L.formatDuration === 'function') return L.formatDuration(seconds);
    var s = Math.max(0, Math.round(Number(seconds) || 0));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60), sec = s % 60;
    if (m < 60) return m + 'm' + (sec ? ' ' + String(sec).padStart(2, '0') + 's' : '');
    return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
  }

  function estimateSeconds(words, rate) {
    var r = clamp(Number(rate !== undefined ? rate : state.prefs.rate) || 1, RATE_MIN, RATE_MAX);
    var L = lib();
    if (L && typeof L.estimateSeconds === 'function' && r <= 3) return L.estimateSeconds(words, r);
    return Math.round((Math.max(0, Number(words) || 0) * 600) / (172 * r)) / 10;
  }

  function splitChunksWithOffsets(text, maxLen) {
    var norm = normalizeSpace(text);
    if (!norm) return [];
    var L = lib();
    if (L && typeof L.splitChunks === 'function') return L.splitChunks(norm, maxLen || CHUNK_MAX);
    // Fallback: single chunk covering the whole text (offsets stay exact).
    return [{ text: norm, start: 0, end: norm.length }];
  }

  function storageGet(key) {
    try { return global.localStorage ? global.localStorage.getItem(key) : null; } catch (e) { return null; }
  }

  function storageSet(key, val) {
    try { if (global.localStorage) global.localStorage.setItem(key, val); } catch (e) { /* quota / private mode */ }
  }

  function prefersReducedMotion() {
    try { return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }

  function fmtRate(r) {
    var n = Math.round(Number(r) * 100) / 100;
    var s = n.toFixed(2);
    if (s.charAt(s.length - 1) === '0') s = s.slice(0, -1);
    return s;
  }

  function genCmdId() {
    var d = new Date();
    var stamp = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' +
      String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0');
    var rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'UCMD-' + stamp + '-' + rnd;
  }

  function paraText(p) {
    if (!p) return '';
    // Read permanent saved swap if present (non-destructive: BOOK_GRAPH stays immutable for Def D restore)
    if (global.WorkModeLab && typeof global.WorkModeLab.getSavedText === 'function') {
      var saved = global.WorkModeLab.getSavedText(p.p_id);
      if (saved) return saved;
    }
    var parts = [];
    var lines = p.lines || [];
    for (var i = 0; i < lines.length; i++) {
      var t = normalizeSpace(lines[i].text || '');
      if (t) parts.push(t);
    }
    return parts.join(' ');
  }

  /* -------------------------------------------------------------------------- */
  /*  Index (BOOK_GRAPH)                                                        */
  /* -------------------------------------------------------------------------- */
  function buildIndex() {
    var g = global.BOOK_GRAPH;
    if (!g || !Array.isArray(g.paragraphs) || !g.paragraphs.length) return false;
    state.paras = g.paragraphs;
    state.paraById = {};
    state.paraOrder = {};
    state.parasBySection = {};
    state.sections = [];
    state.sectionMeta = {};
    state.lineIndex = {};
    state.lineOrder = {};
    state.flatLines = [];

    for (var i = 0; i < g.paragraphs.length; i++) {
      var p = g.paragraphs[i];
      var pid = String(p.p_id || '');
      if (!pid) continue;
      state.paraById[pid] = p;
      state.paraOrder[pid] = i;
      var sec = String(p.section || '');
      if (!state.parasBySection[sec]) {
        state.parasBySection[sec] = [];
        state.sections.push(sec);
        state.sectionMeta[sec] = { title: p.section_title || sec, words: 0, paras: 0 };
      }
      state.parasBySection[sec].push(p);
      state.sectionMeta[sec].words += Number(p.word_count) || countWords(paraText(p));
      state.sectionMeta[sec].paras += 1;

      var lines = p.lines || [];
      for (var j = 0; j < lines.length; j++) {
        var ln = lines[j];
        var lid = String(ln.line_id || '');
        if (!lid) continue;
        var rec = { para: p, line: ln, lineIdx: j, words: countWords(ln.text), text: normalizeSpace(ln.text) };
        state.lineIndex[lid] = rec;
        state.lineOrder[lid] = state.flatLines.length;
        state.flatLines.push(rec);
      }
    }
    return state.paras.length > 0;
  }

  /* -------------------------------------------------------------------------- */
  /*  Prefs / position                                                          */
  /* -------------------------------------------------------------------------- */
  function loadPrefs() {
    state.prefs = { rate: DEFAULT_RATE, voiceURI: '', fontSize: FONT_DEFAULT };
    try {
      var raw = storageGet(TTS_PREFS_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          var r = Number(p.rate);
          if (isFinite(r)) state.prefs.rate = Math.round(clamp(r, RATE_MIN, RATE_MAX) * 100) / 100;
          if (typeof p.voiceURI === 'string') state.prefs.voiceURI = p.voiceURI;
          var fs = Number(p.fontSize);
          if (isFinite(fs) && fs > 0) state.prefs.fontSize = Math.round(clamp(fs, FONT_MIN, FONT_MAX) * 10) / 10;
        }
      }
      if (!storageGet('ap_tts_6x_migrated_v1')) {
        state.prefs.rate = DEFAULT_RATE;
        storageSet('ap_tts_6x_migrated_v1', '1');
        savePrefs();
      }
    } catch (e) { /* ignore */ }
    var v = storageGet(VIEW_KEY);
    state.view = v === 'line' ? 'line' : 'para';
    state.railTab = storageGet(RAIL_TAB_KEY) === 'queue' ? 'queue' : 'compose';
  }

  function savePrefs() {
    storageSet(TTS_PREFS_KEY, JSON.stringify({ rate: state.prefs.rate, voiceURI: state.prefs.voiceURI, fontSize: state.prefs.fontSize }));
  }

  function applyReaderFont() {
    if (!root) return;
    var px = Math.round(clamp(Number(state.prefs.fontSize) || FONT_DEFAULT, FONT_MIN, FONT_MAX) * 10) / 10;
    root.style.setProperty('--wm-read-size', px + 'px');
    var dec = $('wm-font-dec-btn');
    var inc = $('wm-font-inc-btn');
    if (dec) dec.disabled = px <= FONT_MIN + 0.01;
    if (inc) inc.disabled = px >= FONT_MAX - 0.01;
  }

  function setReaderFont(delta) {
    var prev = Math.round(clamp(Number(state.prefs.fontSize) || FONT_DEFAULT, FONT_MIN, FONT_MAX) * 10) / 10;
    var next = Math.round(clamp(prev + delta, FONT_MIN, FONT_MAX) * 10) / 10;
    if (next === prev) return;
    state.prefs.fontSize = next;
    savePrefs();
    applyReaderFont();
    drawSpine();
  }

  function savePos() {
    if (!state.paraId) return;
    storageSet(POS_KEY, JSON.stringify({ p_id: state.paraId, l_id: state.view === 'line' ? state.lineId : '', section: state.section, view: state.view }));
  }

  function restorePosition() {
    var saved = null;
    try {
      var raw = storageGet(POS_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (e) { saved = null; }

    var p = saved && saved.p_id ? state.paraById[saved.p_id] : null;
    if (p) {
      state.paraId = p.p_id;
      state.section = p.section || state.sections[0] || '';
      if (state.view === 'line') {
        var lid = saved && saved.l_id && state.lineIndex[saved.l_id] && state.lineIndex[saved.l_id].para.p_id === p.p_id ? saved.l_id : '';
        state.lineId = lid || ((p.lines && p.lines[0]) ? p.lines[0].line_id : '');
      } else {
        state.lineId = '';
      }
      return;
    }
    var firstSec = state.sections[0] || '';
    var firstParas = state.parasBySection[firstSec] || [];
    var fp = firstParas[0] || state.paras[0];
    state.section = firstSec;
    state.paraId = fp ? fp.p_id : '';
    state.lineId = (state.view === 'line' && fp && fp.lines && fp.lines[0]) ? fp.lines[0].line_id : '';
  }

  /* -------------------------------------------------------------------------- */
  /*  Toast                                                                     */
  /* -------------------------------------------------------------------------- */
  function hideToast() {
    var el = $(TOAST_ID);
    if (!el) return;
    el.classList.remove('is-visible');
    if (state.toastTimer) { clearTimeout(state.toastTimer); state.toastTimer = null; }
    state.toastAction = null;
  }

  /**
   * Toast with optional single action button (used for Undo after delete).
   * wmToast('Command removed', false, 'Undo', function(){ ... })
   */
  function wmToast(msg, isError, actionLabel, actionFn) {
    var el = $(TOAST_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wm-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      doc.body.appendChild(el);
    }
    el.innerHTML = '';
    var span = doc.createElement('span');
    span.className = 'wm-toast-msg';
    span.textContent = String(msg || '');
    el.appendChild(span);
    state.toastAction = null;
    if (typeof actionFn === 'function' && actionLabel) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'wm-toast-act';
      btn.textContent = String(actionLabel);
      var fn = actionFn;
      btn.addEventListener('click', function () {
        state.toastAction = null;
        hideToast();
        try { fn(); } catch (e) { /* ignore */ }
      });
      el.appendChild(btn);
      state.toastAction = fn;
    }
    el.classList.toggle('is-error', !!isError);
    el.classList.toggle('has-action', el.children.length > 1);
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      el.classList.remove('is-visible');
      state.toastTimer = null;
      state.toastAction = null;
    }, typeof actionFn === 'function' ? 6000 : (isError ? 3600 : 2600));
  }

  /* -------------------------------------------------------------------------- */
  /*  CloudSync helpers (User Commands)                                         */
  /* -------------------------------------------------------------------------- */
  function cloudSync() { return global.CloudSync || null; }

  function cloudConfig() {
    var cs = cloudSync();
    if (!cs || typeof cs.getConfig !== 'function') return null;
    try { return cs.getConfig(); } catch (e) { return null; }
  }

  function isCloudConfigured() {
    var cs = cloudSync();
    if (!cs) return false;
    if (typeof cs.isConnected === 'function') {
      try { return !!cs.isConnected(); } catch (e) { /* fall through */ }
    }
    var cfg = cloudConfig();
    if (!cfg) return false;
    if (cfg.provider === 'sheets') return /^https?:\/\//i.test(String(cfg.sheetWebAppUrl || '').trim());
    if (cfg.provider === 'firebase') return /^https?:\/\//i.test(String(cfg.firebaseDbUrl || '').trim());
    if (cfg.provider === 'webhook') return /^https?:\/\//i.test(String(cfg.webhookUrl || '').trim());
    return false;
  }

  function configSignature() {
    var cfg = cloudConfig();
    if (!cfg) return 'none';
    return [cfg.provider, cfg.sheetWebAppUrl, cfg.firebaseDbUrl, cfg.webhookUrl, cfg.connectionStatus, cfg.lastSyncAt].join('|');
  }

  function fallbackQueueRead() {
    try {
      var raw = storageGet(FALLBACK_QUEUE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function fallbackQueueWrite(arr) {
    storageSet(FALLBACK_QUEUE_KEY, JSON.stringify(arr));
  }

  function fallbackQueueAdd(cmd) {
    var now = new Date().toISOString();
    var q = fallbackQueueRead();
    q.unshift({
      id: cmd.id, Command_ID: cmd.id,
      created_at: now, Created_At: now,
      target_type: cmd.target_type, Target_Type: cmd.target_type,
      section: cmd.section, Section: cmd.section,
      p_id: cmd.p_id, P_ID: cmd.p_id, p_hash: cmd.p_hash, P_Hash: cmd.p_hash,
      l_id: cmd.l_id, L_ID: cmd.l_id, l_hash: cmd.l_hash, L_Hash: cmd.l_hash,
      voice_locked: !!cmd.voice_locked, Voice_Locked: !!cmd.voice_locked,
      action: cmd.action, Action: cmd.action,
      status: 'QUEUED', Status: 'QUEUED',
      command_text: cmd.command_text, Command_Text: cmd.command_text,
      target_excerpt: cmd.target_excerpt, Target_Excerpt: cmd.target_excerpt,
      sync_state: 'local_only', sync_error: ''
    });
    fallbackQueueWrite(q);
  }

  function readQueue() {
    var cs = cloudSync();
    if (cs && typeof cs.getUserCommands === 'function') {
      try {
        var q = cs.getUserCommands();
        return Array.isArray(q) ? q : [];
      } catch (e) { /* fall through */ }
    }
    return fallbackQueueRead();
  }

  function openSheetSetup() {
    var cs = cloudSync();
    if (cs && typeof cs.openModal === 'function') {
      try {
        cs.openModal();
        // Move focus into the modal so typing never lands in the composer hidden behind it.
        global.setTimeout(function () {
          var modal = doc.getElementById('ap-v28-cloud-sync-modal');
          if (!modal) return;
          var first = modal.querySelector('.ap-cs-close, button, [href], input, select, textarea');
          if (first && typeof first.focus === 'function') {
            try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          }
        }, 30);
        return;
      } catch (e) { /* fall through */ }
    }
    wmToast('CloudSync is not available in this build.', true);
  }

  /* -------------------------------------------------------------------------- */
  /*  Speech (output-only window.speechSynthesis)                               */
  /* -------------------------------------------------------------------------- */
  function getSynth() {
    try { return global.speechSynthesis || null; } catch (e) { return null; }
  }

  function clearResumeGuard() {
    if (state.tts.resumeGuardTimer) { clearTimeout(state.tts.resumeGuardTimer); state.tts.resumeGuardTimer = null; }
  }

  function clearSpeakDelay() {
    if (state.tts.speakDelayTimer) { clearTimeout(state.tts.speakDelayTimer); state.tts.speakDelayTimer = null; }
  }

  function clearChunkWatch() {
    if (state.tts.chunkWatchTimer) { clearTimeout(state.tts.chunkWatchTimer); state.tts.chunkWatchTimer = null; }
  }

  function splitChunks(text) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    var sentences = clean.match(/[^.!?\u2026]+[.!?\u2026]+["'\u201d\u2019)\]]*\s*|[^.!?\u2026]+$/g) || [clean];
    var out = [];
    var cur = '';
    for (var i = 0; i < sentences.length; i++) {
      var s = String(sentences[i] || '').trim();
      if (!s) continue;
      if (s.length > CHUNK_MAX) {
        if (cur) { out.push(cur); cur = ''; }
        var words = s.split(' ');
        var buf = '';
        for (var w = 0; w < words.length; w++) {
          var word = words[w];
          if (buf && (buf + ' ' + word).length > CHUNK_MAX) { out.push(buf); buf = word; }
          else buf = buf ? buf + ' ' + word : word;
        }
        if (buf) out.push(buf);
        continue;
      }
      if (cur && (cur + ' ' + s).length > CHUNK_MAX) { out.push(cur); cur = s; }
      else cur = cur ? cur + ' ' + s : s;
    }
    if (cur) out.push(cur);
    return out;
  }

  /**
   * Queue speech from the active target to the end of the current section.
   * Paragraph view -> paragraphs from the active one onward.
   * Line view      -> lines from the active one onward.
   * Each item keeps the p_id / line_id it came from so the active highlight follows speech.
   */
  function buildSpeechQueue() {
    var q = [];
    var p = state.paraById[state.paraId];
    if (!p) return q;
    var paras = state.parasBySection[state.section] || [];
    var i, j, text;

    if (state.view === 'line') {
      var startLid = state.lineId;
      if (!startLid || !state.lineIndex[startLid]) startLid = (p.lines && p.lines[0]) ? p.lines[0].line_id : '';
      var startedLine = false;
      for (i = 0; i < paras.length; i++) {
        var pp = paras[i];
        var lines = pp.lines || [];
        for (j = 0; j < lines.length; j++) {
          var lid = lines[j].line_id;
          if (lid === startLid) startedLine = true;
          if (!startedLine) continue;
          text = String(lines[j].text || '');
          var lineChunks = splitChunks(text);
          for (var c = 0; c < lineChunks.length; c++) q.push({ pId: pp.p_id, lId: lid, text: lineChunks[c] });
        }
      }
      return q;
    }

    var startedPara = false;
    for (i = 0; i < paras.length; i++) {
      var pk = paras[i];
      if (pk.p_id === state.paraId) startedPara = true;
      if (!startedPara) continue;
      var chunks = splitChunks(paraText(pk));
      for (var k = 0; k < chunks.length; k++) q.push({ pId: pk.p_id, lId: '', text: chunks[k] });
    }
    return q;
  }

  function ttsCancelHard() {
    var synth = getSynth();
    if (!synth) return;
    try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }
    try { synth.cancel(); } catch (e2) { /* ignore */ }
    try {
      global.setTimeout(function () {
        try { synth.cancel(); } catch (e3) { /* ignore */ }
      }, 60);
    } catch (e4) { /* ignore */ }
  }

  function stopTts() {
    clearResumeGuard();
    clearSpeakDelay();
    clearChunkWatch();
    karaokeReset();
    state.tts.chunkToken += 1;
    state.tts.session += 1;
    state.tts.playing = false;
    state.tts.paused = false;
    state.tts.error = '';
    state.tts.queue = [];
    state.tts.qIdx = 0;
    state.tts.currentText = '';
    ttsCancelHard();
    if (state.booted) renderTts();
  }

  function pauseTts() {
    var synth = getSynth();
    if (!state.tts.playing || state.tts.paused) return;
    clearResumeGuard();
    clearKaraokeTimer();
    state.tts.paused = true;
    try { if (synth && synth.speaking) synth.pause(); } catch (e) { /* ignore */ }
    renderTts();
  }

  function resumeTts() {
    var synth = getSynth();
    if (!state.tts.playing || !state.tts.paused) return;
    var mySession = state.tts.session;
    state.tts.paused = false;
    try { if (synth) synth.resume(); } catch (e) { /* ignore */ }
    renderTts();
    if (state.tts.hlHost && !state.tts.karaokeGotBoundary) karaokeStartFallback();
    clearResumeGuard();
    // Some engines ignore resume() after pause; if nothing is speaking shortly after, re-speak the chunk.
    state.tts.resumeGuardTimer = global.setTimeout(function () {
      state.tts.resumeGuardTimer = null;
      if (state.tts.session !== mySession || !state.tts.playing || state.tts.paused) return;
      var s = getSynth();
      if (!s) return;
      var stuck = false;
      try { stuck = !!s.paused || (!s.speaking && !s.pending); } catch (e) { /* ignore */ }
      if (stuck) speakCurrentAfterCancel();
    }, 450);
  }

  function restartCurrentChunk() {
    if (!state.tts.playing) return;
    clearResumeGuard();
    state.tts.paused = false;
    speakCurrentAfterCancel();
  }

  /**
   * Cancel the in-flight utterance and speak the chunk at qIdx again.
   * A tiny delay avoids the Chrome race where speak() immediately after cancel() is swallowed.
   */
  function speakCurrentAfterCancel() {
    clearSpeakDelay();
    clearChunkWatch();
    state.tts.chunkToken += 1;
    state.tts.session += 1;
    var mySession = state.tts.session;
    var synth = getSynth();
    if (synth) {
      try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }
      try { synth.cancel(); } catch (e2) { /* ignore */ }
    }
    renderTts();
    state.tts.speakDelayTimer = global.setTimeout(function () {
      state.tts.speakDelayTimer = null;
      if (state.tts.session !== mySession || !state.tts.playing || state.tts.paused) return;
      speakCurrent();
    }, 55);
  }

  function startTts() {
    if (!state.booted) return;
    var synth = getSynth();
    if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') {
      wmToast('Speech synthesis is not supported in this browser.', true);
      return;
    }
    clearResumeGuard();
    var q = buildSpeechQueue();
    if (!q.length) {
      wmToast('Nothing to read from this target.', true);
      return;
    }
    karaokeReset();
    state.tts.queue = q;
    state.tts.qIdx = 0;
    state.tts.playing = true;
    state.tts.paused = false;
    state.tts.error = '';
    state.tts.currentText = q[0].text;
    renderTts();
    speakCurrentAfterCancel();
  }

  function finishTts() {
    clearResumeGuard();
    clearSpeakDelay();
    clearChunkWatch();
    karaokeReset();
    state.tts.chunkToken += 1;
    state.tts.session += 1;
    state.tts.playing = false;
    state.tts.paused = false;
    state.tts.queue = [];
    state.tts.qIdx = 0;
    state.tts.currentText = '';
    renderTts();
    wmToast('End of section reached');
  }

  /* -------------------------------------------------------------------------- */
  /*  Karaoke word highlight (TTS boundary events + estimated fallback)         */
  /* -------------------------------------------------------------------------- */
  function splitWordsFallback(text) {
    var out = [];
    var re = /\S+/g;
    var m;
    while ((m = re.exec(text)) !== null) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    return out;
  }

  function wordsFor(text) {
    var L = lib();
    if (L && typeof L.splitWords === 'function') {
      try { return L.splitWords(text) || []; } catch (e) { /* fall back */ }
    }
    return splitWordsFallback(text);
  }

  function wordAt(words, charIndex) {
    var L = lib();
    if (L && typeof L.wordAtCharIndex === 'function') {
      try { return L.wordAtCharIndex(words, charIndex); } catch (e) { /* fall back */ }
    }
    if (!words || !words.length) return -1;
    var lo = 0, hi = words.length - 1, ans = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (words[mid].start <= charIndex) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }

  function clearKaraokeTimer() {
    if (state.tts.karaokeTimer) { clearInterval(state.tts.karaokeTimer); state.tts.karaokeTimer = null; }
  }

  function karaokeReset() {
    clearKaraokeTimer();
    var t = state.tts;
    if (t.hlHost) {
      try {
        if (t.hlHost.__wmSpans) {
          t.hlHost.textContent = t.hlFull;
          t.hlHost.__wmSpans = null;
        }
        t.hlHost.classList.remove('is-karaoke');
      } catch (e) { /* host was detached or already replaced */ }
    }
    t.hlHost = null;
    t.hlFull = '';
    t.hlWords = [];
    t.hlWordStarts = [];
    t.hlActive = -1;
    t.hlCStart = 0;
    t.hlChunkW0 = -1;
    t.hlChunkW1 = -1;
    t.karaokeCursor = 0;
    t.karaokeGotBoundary = false;
  }

  function karaokeHostFor(item) {
    var reader = $('wm-reader');
    if (!reader || !item || !item.pId) return null;
    var pid = String(item.pId).replace(/"/g, '\\"');
    if (state.view === 'para') {
      var para = reader.querySelector('.wm-para[data-pid="' + pid + '"]');
      return para ? para.querySelector('.wm-para-text') : null;
    }
    if (item.lId) {
      var lid = String(item.lId).replace(/"/g, '\\"');
      var line = reader.querySelector('.wm-line[data-lid="' + lid + '"]');
      return line ? line.querySelector('.wm-line-text') : null;
    }
    return null;
  }

  /**
   * Wrap the target text element's words in spans (once per host) and mark
   * the words belonging to the chunk that is about to be spoken.
   */
  function karaokePrepare(item) {
    if (!item || !state.tts.playing) { karaokeReset(); return; }
    var t = state.tts;
    var host = karaokeHostFor(item);
    if (!host) { karaokeReset(); return; }
    var full = normalizeSpace(host.textContent);
    if (!full) { karaokeReset(); return; }

    if (t.hlHost !== host || t.hlFull !== full || !host.__wmSpans) {
      karaokeReset();
      var words = wordsFor(full);
      if (!words.length) return;
      var spans = [];
      var frag = doc.createDocumentFragment();
      var cursor = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (w.start > cursor) frag.appendChild(doc.createTextNode(full.slice(cursor, w.start)));
        var sp = doc.createElement('span');
        sp.className = 'wm-word';
        sp.textContent = full.slice(w.start, w.end);
        frag.appendChild(sp);
        spans.push(sp);
        cursor = w.end;
      }
      if (cursor < full.length) frag.appendChild(doc.createTextNode(full.slice(cursor)));
      host.textContent = '';
      host.appendChild(frag);
      host.__wmSpans = spans;
      host.classList.add('is-karaoke');
      t.hlHost = host;
      t.hlFull = full;
      t.hlWords = words;
      t.hlWordStarts = words.map(function (x) { return x.start; });
      t.hlActive = -1;
      t.karaokeCursor = 0;
    }

    // Locate the chunk inside the target text (chunks are sequential, so search forward first).
    var cStart = t.hlFull.indexOf(item.text, Math.max(0, (t.karaokeCursor || 0) - 1));
    if (cStart < 0) cStart = t.hlFull.indexOf(item.text);
    if (cStart < 0) cStart = t.karaokeCursor || 0;
    t.karaokeCursor = cStart + item.text.length;
    t.hlCStart = cStart;
    var cEnd = cStart + item.text.length;
    var w0 = -1, w1 = -1;
    for (var k = 0; k < t.hlWords.length; k++) {
      var ww = t.hlWords[k];
      if (ww.end > cStart && ww.start < cEnd) { if (w0 < 0) w0 = k; w1 = k; }
    }
    if (w0 < 0) { w0 = 0; w1 = t.hlWords.length - 1; }
    t.hlChunkW0 = w0;
    t.hlChunkW1 = w1;
    t.karaokeGotBoundary = false;
    karaokeMark(w0);
    karaokeStartFallback();
  }

  function karaokeMark(idx) {
    var t = state.tts;
    var host = t.hlHost;
    if (!host || !host.__wmSpans) return;
    var spans = host.__wmSpans;
    if (idx < 0) idx = 0;
    if (idx >= spans.length) idx = spans.length - 1;
    if (idx === t.hlActive) return;
    if (t.hlActive >= 0 && spans[t.hlActive]) spans[t.hlActive].classList.remove('is-speaking');
    t.hlActive = idx;
    var sp = spans[idx];
    if (!sp) return;
    sp.classList.add('is-speaking');

    // Keep the currently spoken word comfortably visible inside #wm-reader-scroll,
    // clearing both the top bars and the floating User Commands composer if open.
    var now = Date.now();
    if (t.lastWordScrollAt && (now - t.lastWordScrollAt) < 180) return;
    var scroller = $('wm-reader-scroll');
    if (!scroller || !sp.getBoundingClientRect) return;
    var sRect = scroller.getBoundingClientRect();
    var wRect = sp.getBoundingClientRect();
    var composer = doc.getElementById('wmc-root');
    var composerH = (composer && composer.classList.contains('is-open'))
      ? Math.max(150, composer.getBoundingClientRect().height + 28)
      : 90;
    var safeTop = sRect.top + 64;
    var safeBottom = sRect.bottom - composerH;
    if (wRect.top < safeTop || wRect.bottom > safeBottom) {
      t.lastWordScrollAt = now;
      var targetOffset = (wRect.top - sRect.top) - Math.max(72, (sRect.height - composerH) * 0.35);
      var nextTop = Math.max(0, scroller.scrollTop + targetOffset);
      try {
        scroller.scrollTo({
          top: nextTop,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
      } catch (_e) {
        scroller.scrollTop = nextTop;
      }
    }
  }

  function karaokeOnBoundary(ev) {
    if (!ev || typeof ev.charIndex !== 'number') return;
    var t = state.tts;
    if (!t.hlHost || !t.hlWords || !t.hlWords.length) return;
    if (ev.name && ev.name !== 'word') return;
    t.karaokeGotBoundary = true;
    clearKaraokeTimer();
    var wi = wordAt(t.hlWords, t.hlCStart + ev.charIndex);
    if (wi < t.hlChunkW0) wi = t.hlChunkW0;
    if (wi > t.hlChunkW1) wi = t.hlChunkW1;
    karaokeMark(wi);
  }

  /**
   * Engines that do not fire boundary events still get a karaoke sweep based on
   * the estimated duration of the chunk. A boundary event, when it arrives,
   * cancels the timer and switches to exact positions.
   */
  function karaokeStartFallback() {
    clearKaraokeTimer();
    var t = state.tts;
    if (t.hlChunkW0 < 0 || t.hlChunkW1 < t.hlChunkW0) return;
    var w0 = t.hlChunkW0, w1 = t.hlChunkW1;
    var count = w1 - w0 + 1;
    var durMs = Math.max(900, estimateSeconds(count, state.prefs.rate) * 1000);
    var started = Date.now();
    var token = t.chunkToken;
    t.karaokeTimer = global.setInterval(function () {
      if (!state.tts.playing || state.tts.paused || state.tts.chunkToken !== token) return;
      if (state.tts.karaokeGotBoundary) { clearKaraokeTimer(); return; }
      var frac = clamp((Date.now() - started) / durMs, 0, 1);
      var idx = w0 + Math.min(count - 1, Math.floor(frac * count));
      karaokeMark(idx);
    }, 110);
  }

  function speakCurrent() {
    var synth = getSynth();
    if (!synth || !state.tts.playing || state.tts.paused) return;
    if (state.tts.qIdx >= state.tts.queue.length) { finishTts(); return; }

    var item = state.tts.queue[state.tts.qIdx];
    // Move the reading target forward with the speech (no restart, no extra toast).
    if (item.pId && item.pId !== state.paraId) {
      applyTarget(item.pId, item.lId || null, { fromTts: true });
    } else if (item.lId && state.view === 'line' && item.lId !== state.lineId) {
      applyTarget(item.pId, item.lId, { fromTts: true });
    }

    clearChunkWatch();
    var token = ++state.tts.chunkToken;
    state.tts.currentText = item.text;
    var session = state.tts.session;
    var u;
    try {
      u = new global.SpeechSynthesisUtterance(item.text);
    } catch (e) {
      state.tts.error = 'Speech engine error';
      state.tts.playing = false;
      state.tts.paused = false;
      renderTts();
      wmToast('Speech engine error.', true);
      return;
    }
    u.rate = clamp(state.prefs.rate, RATE_MIN, 6);
    u.pitch = 1;
    u.volume = 1;
    if (state.prefs.voiceURI) {
      var chosen = null;
      for (var i = 0; i < state.tts.voices.length; i++) {
        if (state.tts.voices[i].voiceURI === state.prefs.voiceURI) { chosen = state.tts.voices[i]; break; }
      }
      if (chosen) {
        try { u.voice = chosen; u.lang = chosen.lang || ''; } catch (e2) { /* voice may be unavailable */ }
      }
    }
    function stillCurrent() {
      return session === state.tts.session && token === state.tts.chunkToken && state.tts.playing;
    }
    function advanceChunk() {
      if (!stillCurrent()) return;
      clearChunkWatch();
      if (state.tts.qIdx < state.tts.queue.length - 1) {
        state.tts.qIdx += 1;
        if (!state.tts.paused) speakCurrent();
      } else {
        finishTts();
      }
    }
    u.onend = advanceChunk;
    u.onboundary = function (ev) {
      if (!stillCurrent()) return;
      karaokeOnBoundary(ev);
    };
    u.onerror = function (ev) {
      if (session !== state.tts.session || token !== state.tts.chunkToken) return;
      var err = ev && ev.error ? String(ev.error) : 'unknown';
      if (err === 'canceled' || err === 'interrupted' || err === 'aborted') return;
      clearChunkWatch();
      karaokeReset();
      state.tts.chunkToken += 1;
      state.tts.error = err;
      state.tts.playing = false;
      state.tts.paused = false;
      renderTts();
      wmToast('Speech error: ' + err, true);
    };

    renderTts();
    karaokePrepare(item);
    try {
      synth.speak(u);
    } catch (e3) {
      clearChunkWatch();
      karaokeReset();
      state.tts.chunkToken += 1;
      state.tts.error = String((e3 && e3.message) || e3);
      state.tts.playing = false;
      state.tts.paused = false;
      renderTts();
      wmToast('Could not start speech.', true);
      return;
    }
    // Watchdog: some Chromium builds silently drop an utterance (no onend, not speaking).
    // If the engine reports idle 1.8s after speak(), move to the next chunk instead of hanging.
    state.tts.chunkWatchTimer = global.setTimeout(function () {
      state.tts.chunkWatchTimer = null;
      if (!stillCurrent() || state.tts.paused) return;
      var s = getSynth();
      if (!s) return;
      var idle = false;
      try { idle = !s.speaking && !s.pending && !s.paused; } catch (e4) { /* ignore */ }
      if (idle) advanceChunk();
    }, 1800);
  }

  function togglePlay() {
    if (!state.booted) return;
    if (state.tts.playing && !state.tts.paused) { pauseTts(); return; }
    if (state.tts.playing && state.tts.paused) { resumeTts(); return; }
    startTts();
  }

  function setRate(rate, opts) {
    opts = opts || {};
    var r = Math.round(clamp(Number(rate), RATE_MIN, RATE_MAX) * 100) / 100;
    if (!isFinite(r)) r = DEFAULT_RATE;
    var changed = Math.abs(r - state.prefs.rate) > 0.0001;
    state.prefs.rate = r;
    if (changed) savePrefs();
    renderTts();
    if (changed && opts.applyToSpeech !== false && state.tts.playing) {
      restartCurrentChunk();
    }
  }

  function setVoice(uri) {
    state.prefs.voiceURI = String(uri || '');
    savePrefs();
    if (state.tts.playing) restartCurrentChunk();
  }

  function loadVoices() {
    var synth = getSynth();
    var list = [];
    if (synth && typeof synth.getVoices === 'function') {
      try { list = synth.getVoices() || []; } catch (e) { list = []; }
    }
    list = Array.prototype.slice.call(list);
    list.sort(function (a, b) {
      var ae = /^en/i.test(a.lang || '') ? 0 : 1;
      var be = /^en/i.test(b.lang || '') ? 0 : 1;
      if (ae !== be) return ae - be;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    state.tts.voices = list;
    var sel = $('wm-voice-select');
    if (!sel) return;
    var saved = state.prefs.voiceURI;
    var found = false;
    var html = '<option value="">System default</option>';
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var uri = String(v.voiceURI || v.name || '');
      if (uri === saved) found = true;
      html += '<option value="' + esc(uri) + '">' + esc(v.name || uri) + (v.lang ? ' · ' + esc(v.lang) : '') + '</option>';
    }
    if (saved && !found) {
      html += '<option value="' + esc(saved) + '">Saved voice (not loaded yet)</option>';
      found = true;
    }
    sel.innerHTML = html;
    sel.value = found && saved ? saved : '';
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM template                                                              */
  /* -------------------------------------------------------------------------- */
  function overlayHtml() {
    var presetsHtml = PRESETS.map(function (r) {
      return '<button type="button" class="wm-preset-btn" data-rate="' + r + '" title="Set speech rate to ' + r + 'x">' + r + '×</button>';
    }).join('');

    return '' +
      '<div class="wm-shell">' +
        '<header class="wm-header">' +
          '<div class="wm-header-left">' +
            '<span class="wm-mark" aria-hidden="true">' +
              '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M12 2.5L20 12L12 21.5L4 12L12 2.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/></svg>' +
            '</span>' +
            '<span class="wm-title">Work Mode</span>' +
            '<span class="wm-title-badge">Reader · TTS · Commands</span>' +
            '<span class="wm-header-sub" id="wm-header-sub"></span>' +
          '</div>' +
          '<div class="wm-viewtoggle" role="group" aria-label="Reading granularity">' +
            '<button type="button" class="wm-toggle-btn is-active" id="wm-view-para-btn" aria-pressed="true" title="Paragraph view"><span class="wm-toggle-kind">P</span>Paragraph</button>' +
            '<button type="button" class="wm-toggle-btn" id="wm-view-line-btn" aria-pressed="false" title="Line view"><span class="wm-toggle-kind">L</span>Line</button>' +
          '</div>' +
          '<select class="wm-section-select wm-fs-section-select" id="wm-fs-section-select" aria-label="Change chapter" title="Change chapter (works in Full Screen)"></select>' +
          '<div class="wm-header-right">' +
            '<div class="wm-fontctl" role="group" aria-label="Reader text size">' +
              '<button type="button" class="wm-icon-btn wm-font-btn" id="wm-font-dec-btn" title="Smaller reader text" aria-label="Decrease reader text size">A−</button>' +
              '<button type="button" class="wm-icon-btn wm-font-btn" id="wm-font-inc-btn" title="Larger reader text" aria-label="Increase reader text size">A+</button>' +
            '</div>' +
            '<button type="button" class="wm-icon-btn wm-hdr-action-btn" id="wm-rail-collapse-btn" title="Toggle right panel (S or \\)" aria-label="Toggle right panel" aria-pressed="false">Hide Panel</button>' +
            '<button type="button" class="wm-icon-btn wm-hdr-action-btn" id="wm-fullscreen-btn" title="Toggle Full-Screen Focus Mode (Z)" aria-label="Toggle full screen" aria-pressed="false">Full Screen</button>' +
            '<button type="button" class="wm-icon-btn" id="wm-theme-btn" title="Cycle theme: Obsidian → Parchment → Midnight (T)" aria-label="Cycle theme">' + ICON_PALETTE + '</button>' +
            '<button type="button" class="wm-exit-btn" id="wm-exit-btn" hidden aria-hidden="true"></button>' +
          '</div>' +
        '</header>' +
        '<div class="wm-progress" aria-hidden="true"><div class="wm-progress-fill" id="wm-progress-fill"></div></div>' +
        '<div class="wm-body">' +
          '<section class="wm-reader-pane" aria-label="Manuscript reader">' +
            '<div class="wm-toolbar">' +
              '<div class="wm-nav-group">' +
                '<button type="button" class="wm-nav-btn" id="wm-prev-btn" title="Previous (← / K / P)" aria-label="Previous paragraph (ArrowLeft, K, or P)">‹</button>' +
                '<button type="button" class="wm-nav-btn" id="wm-next-btn" title="Next (→ / J / N)" aria-label="Next paragraph (ArrowRight, J, or N)">›</button>' +
                '<select class="wm-section-select" id="wm-section-select" aria-label="Jump to section" title="Jump to section"></select>' +
              '</div>' +
              '<div class="wm-toolbar-right">' +
                '<button type="button" class="wm-jump-btn" id="wm-jump-btn" title="Jump to paragraph, line, section, hash, or text (G or /)">' + ICON_SEARCH + '<span class="wm-jump-btn-label">Jump</span><kbd>/</kbd></button>' +
                '<div class="wm-reader-meta" id="wm-reader-meta"></div>' +
              '</div>' +
            '</div>' +
            '<div class="wm-reader-stage" id="wm-reader-stage">' +
              '<div class="wm-spine" id="wm-spine" title="Book spine: gold = voice-locked, pink tick = queued command, bright bar = current. Click to jump.">' +
                '<canvas id="wm-spine-canvas" aria-label="Book spine minimap"></canvas>' +
                '<div class="wm-spine-tip" id="wm-spine-tip" hidden></div>' +
              '</div>' +
              '<div class="wm-reader-scroll" id="wm-reader-scroll" tabindex="-1">' +
                '<div class="wm-reader" id="wm-reader"></div>' +
              '</div>' +
            '</div>' +
            '<nav class="wm-big-nav-bar" id="wm-big-nav-bar" aria-label="Big reader navigation and read aloud">' +
              '<button type="button" class="wm-big-nav-btn wm-big-prev" id="wm-big-prev-btn" title="Previous (← / K / P)" aria-label="Previous (ArrowLeft, K, or P)">' +
                '<span class="wm-big-nav-arrow" aria-hidden="true">‹</span>' +
                '<span class="wm-big-nav-body">' +
                  '<span class="wm-big-nav-top"><strong>Previous</strong> <kbd class="wm-kbd-badge">← / K</kbd></span>' +
                  '<span class="wm-big-nav-preview" id="wm-big-prev-preview">—</span>' +
                '</span>' +
              '</button>' +
              '<div class="wm-dock-tts" aria-label="Read aloud controls">' +
                '<button type="button" class="wm-tts-btn wm-tts-play" id="wm-tts-play-btn" title="Play / Pause (R / Space)">' + ICON_PLAY + '<span>Play</span></button>' +
                '<button type="button" class="wm-tts-btn wm-tts-stop" id="wm-tts-stop-btn" title="Stop speech (X)" disabled>' + ICON_STOP + '<span>Stop</span></button>' +
                '<div class="wm-rate-row wm-dock-rate-row">' +
                  '<button type="button" class="wm-rate-step" id="wm-rate-dec-btn" title="Slower (-0.05x, or press [ for -0.25x)" aria-label="Slower">−</button>' +
                  '<input type="range" id="wm-rate-slider" min="' + RATE_MIN + '" max="6" step="' + RATE_STEP + '" value="' + DEFAULT_RATE + '" aria-label="Speech rate (0.5x to 6x)" />' +
                  '<button type="button" class="wm-rate-step" id="wm-rate-inc-btn" title="Faster (+0.05x, or press ] for +0.25x)" aria-label="Faster">+</button>' +
                  '<span class="wm-rate-readout" id="wm-rate-readout" title="Speech rate (0.5x to 6x)">' + fmtRate(DEFAULT_RATE) + '×</span>' +
                '</div>' +
                '<select class="wm-select wm-dock-voice-select" id="wm-voice-select" aria-label="Speech voice"><option value="">System default</option></select>' +
                '<span class="wm-status-pill" id="wm-tts-status" data-state="idle" title="Playback status">Ready</span>' +
              '</div>' +
              '<button type="button" class="wm-big-nav-btn wm-big-next" id="wm-big-next-btn" title="Next (→ / J / N)" aria-label="Next (ArrowRight, J, or N)">' +
                '<span class="wm-big-nav-body">' +
                  '<span class="wm-big-nav-top"><strong>Next</strong> <kbd class="wm-kbd-badge">→ / J</kbd></span>' +
                  '<span class="wm-big-nav-preview" id="wm-big-next-preview">—</span>' +
                '</span>' +
                '<span class="wm-big-nav-arrow" aria-hidden="true">›</span>' +
              '</button>' +
              '<div class="wm-big-nav-hints" aria-label="Work Mode keyboard shortcuts">' +
                '<span><kbd>←/K/P</kbd> prev</span>' +
                '<span><kbd>→/J/N</kbd> next</span>' +
                '<span><kbd>R/Space</kbd> read</span>' +
                '<span><kbd>X</kbd> stop</span>' +
                '<span><kbd>[</kbd><kbd>]</kbd> speed ±0.25×</span>' +
                '<span><kbd>G</kbd>/<kbd>/</kbd> jump</span>' +
                '<span><kbd>C</kbd> compose</span>' +
                '<span><kbd>Q</kbd> queue</span>' +
              '</div>' +
            '</nav>' +
          '</section>' +
          '<aside class="wm-rail" aria-label="Workbench" hidden>' +
            '<div class="wm-rail-tabs" role="tablist" aria-label="Workbench panels">' +
              '<button type="button" class="wm-rail-tab is-active" id="wm-rail-tab-compose" data-wm-rail="compose" role="tab" aria-selected="true" title="Read aloud + edit command (C)">Compose</button>' +
              '<button type="button" class="wm-rail-tab" id="wm-rail-tab-queue" data-wm-rail="queue" role="tab" aria-selected="false" title="Queued commands (Q)">Queue <span class="wm-count" id="wm-rail-qcount">0</span></button>' +
            '</div>' +
            '<div class="wm-rail-panel" data-rail-panel="compose">' +
            '<section class="wm-card wm-tts-card" aria-label="Read aloud">' +
              '<div class="wm-caption" id="wm-tts-caption" aria-live="off"></div>' +
              '<div class="wm-tts-eta" id="wm-tts-eta"></div>' +
              '<div class="wm-presets" id="wm-presets" role="group" aria-label="Speed presets (1x to 6x)">' + presetsHtml + '</div>' +
            '</section>' +
            '<section class="wm-card wm-cmd-card" aria-label="Queue an edit command">' +
              '<div class="wm-card-head">' +
                '<span class="wm-card-title">Edit Command</span>' +
                '<span class="wm-target-badge" id="wm-target-badge">PARA TARGET</span>' +
              '</div>' +
              '<div class="wm-target-card" id="wm-target-card"></div>' +
              '<div class="wm-lock-note" id="wm-lock-note" hidden></div>' +
              '<div class="wm-templates" id="wm-templates" role="group" aria-label="Instruction templates"></div>' +
              '<div class="wm-lint" id="wm-lint" aria-label="Prose telemetry for the active target"></div>' +
              '<div class="wm-field-row">' +
                '<label for="wm-action-select">Action</label>' +
                '<select class="wm-select" id="wm-action-select" aria-label="Command action"></select>' +
              '</div>' +
              '<textarea id="wm-command-input" rows="3" spellcheck="false" placeholder="Describe the edit for this paragraph... (Ctrl+Enter to queue)" aria-label="Command text"></textarea>' +
              '<div class="wm-compose-foot">' +
                '<span class="wm-hint" id="wm-compose-hint">Ctrl/⌘+Enter · draft autosaved</span>' +
                '<button type="button" class="wm-btn wm-btn-primary" id="wm-queue-btn" title="Queue command (Ctrl/Cmd+Enter)">Queue Command</button>' +
              '</div>' +
            '</section>' +
            '</div>' +
            '<div class="wm-rail-panel" data-rail-panel="queue" hidden>' +
              '<section class="wm-card wm-queue-card" aria-label="Command queue">' +
                '<div class="wm-queue-head">' +
                  '<span class="wm-card-title">Queue <span class="wm-count" id="wm-queue-count">0</span></span>' +
                  '<span class="wm-sheet-status"><span class="wm-sheet-state" id="wm-sheet-state" title=""><span class="wm-dot" id="wm-sheet-dot"></span><span id="wm-sheet-text">Local only</span></span></span>' +
                '</div>' +
                '<div class="wm-queue-tools">' +
                  '<button type="button" class="wm-tool-btn is-accent" id="wm-push-btn" title="Push pending commands to the User Commands sheet tab">Push to Sheet</button>' +
                  '<button type="button" class="wm-tool-btn" id="wm-pull-btn" title="Pull commands from the User Commands sheet tab">Pull</button>' +
                  '<button type="button" class="wm-tool-btn" id="wm-copy-tsv-btn" title="Copy the queue as TSV (paste into the User Commands tab)">Copy TSV</button>' +
                  '<button type="button" class="wm-tool-btn" id="wm-csv-btn" title="Download the queue as CSV">CSV</button>' +
                  '<button type="button" class="wm-tool-btn" id="wm-brief-btn" title="Copy an AI-ready Markdown brief of every queued command">AI Brief</button>' +
                  '<button type="button" class="wm-tool-btn" id="wm-connect-btn" title="Cloud Sync settings and Apps Script code">Sheet Setup</button>' +
                '</div>' +
                '<div class="wm-queue-list" id="wm-queue-list"></div>' +
              '</section>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>' +
      '<div class="wm-jump" id="wm-jump" hidden>' +
        '<div class="wm-jump-card" role="dialog" aria-modal="true" aria-label="Jump to a target or search the manuscript">' +
          '<div class="wm-jump-inputrow">' +
            '<span class="wm-jump-ico" aria-hidden="true">' + ICON_SEARCH + '</span>' +
            '<input type="text" id="wm-jump-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Jump: P0841 · L04548 · CH09 · #hash · chapter 9 · or search text…" aria-label="Jump or search" />' +
            '<kbd>Esc</kbd>' +
          '</div>' +
          '<div class="wm-jump-results" id="wm-jump-results" role="listbox" aria-label="Jump results"></div>' +
          '<div class="wm-jump-foot">' +
            '<span><kbd>←/K/P</kbd> <kbd>→/J/N</kbd> prev/next</span>' +
            '<span><kbd>R</kbd>/<kbd>Space</kbd> read</span>' +
            '<span><kbd>X</kbd> stop</span>' +
            '<span><kbd>[</kbd><kbd>]</kbd> speed</span>' +
            '<span><kbd>↑</kbd><kbd>↓</kbd> move</span>' +
            '<span><kbd>Enter</kbd> open</span>' +
            '<span><kbd>/</kbd>/<kbd>G</kbd> jump</span>' +
            '<span><kbd>T</kbd> theme</span>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function ensureBigNavStyles() {
    if (doc.getElementById('wm-big-nav-styles')) return;
    var st = doc.createElement('style');
    st.id = 'wm-big-nav-styles';
    st.textContent = [
      '.wm-big-nav-bar {',
      '  position: sticky; bottom: 0; z-index: 12;',
      '  display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);',
      '  align-items: stretch; gap: 10px;',
      '  padding: 10px 14px 8px;',
      '  background: var(--bg-panel-glass, rgba(13, 17, 25, 0.92));',
      '  backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);',
      '  border-top: 1px solid var(--border-strong, rgba(212, 175, 106, 0.28));',
      '  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.28);',
      '}',
      '.wm-big-nav-btn, .wm-big-tts-btn {',
      '  appearance: none; cursor: pointer; text-align: left;',
      '  border-radius: 12px; padding: 10px 14px;',
      '  border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.14));',
      '  background: var(--bg-elevated, rgba(255, 255, 255, 0.05));',
      '  color: var(--ink-primary, #f5f1e8);',
      '  transition: background 140ms ease, border-color 140ms ease, transform 100ms ease, opacity 140ms ease;',
      '  min-width: 0;',
      '}',
      '.wm-big-nav-btn { display: flex; align-items: center; gap: 10px; }',
      '.wm-big-next { justify-content: flex-end; text-align: right; }',
      '.wm-big-nav-btn:hover:not(:disabled) { border-color: var(--accent-gold, #d4af6a); background: rgba(212, 175, 106, 0.12); transform: translateY(-1px); }',
      '.wm-big-nav-btn:disabled { opacity: 0.4; cursor: not-allowed; transform: none; }',
      '.wm-big-nav-arrow { font-size: 22px; line-height: 1; font-weight: 700; color: var(--accent-gold, #d4af6a); flex: 0 0 auto; }',
      '.wm-big-nav-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; overflow: hidden; }',
      '.wm-big-nav-top { display: flex; align-items: center; gap: 6px; font-size: 13px; white-space: nowrap; }',
      '.wm-big-next .wm-big-nav-top { justify-content: flex-end; }',
      '.wm-big-nav-preview { font-size: 11px; color: var(--ink-muted, #9aa4b2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }',
      '.wm-big-tts-btn {',
      '  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;',
      '  min-width: 168px; padding: 10px 18px; text-align: center;',
      '  background: linear-gradient(135deg, rgba(212, 175, 106, 0.24), rgba(56, 189, 248, 0.18));',
      '  border-color: var(--accent-gold, rgba(212, 175, 106, 0.55));',
      '}',
      '.wm-big-tts-btn:hover { background: linear-gradient(135deg, rgba(212, 175, 106, 0.34), rgba(56, 189, 248, 0.26)); transform: translateY(-1px); }',
      '.wm-big-tts-btn[data-state="playing"] { border-color: var(--accent-cyan, #38bdf8); box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.22); }',
      '.wm-big-tts-main { font-size: 14px; font-weight: 700; letter-spacing: 0.01em; white-space: nowrap; }',
      '.wm-big-tts-sub { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-family: var(--font-mono, monospace); color: var(--ink-secondary, #d8dee9); white-space: nowrap; }',
      '.wm-kbd-badge {',
      '  display: inline-block; padding: 1px 5px; border-radius: 5px;',
      '  font-family: var(--font-mono, monospace); font-size: 10px; font-weight: 600; line-height: 1.35;',
      '  background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.18);',
      '  color: var(--ink-secondary, #cbd5e1);',
      '}',
      '.wm-big-nav-hints {',
      '  grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 12px;',
      '  padding-top: 2px; font-size: 10.5px; color: var(--ink-muted, #94a3b8);',
      '}',
      '.wm-big-nav-hints kbd { padding: 0 4px; border-radius: 4px; font-family: var(--font-mono, monospace); font-size: 9.5px; background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.14); }',
      '.wm-presets { display: flex; flex-wrap: wrap; gap: 4px; }',
      '.wm-presets .wm-preset-btn { padding: 3px 6px; font-size: 11px; }',
      '@media (max-width: 780px) {',
      '  .wm-big-nav-bar { grid-template-columns: 1fr 1fr; }',
      '  .wm-big-tts-btn { grid-column: 1 / -1; order: -1; min-width: 0; }',
      '}'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(st);
  }

  function ensureDom() {
    ensureBigNavStyles();
    if (root) return root;
    root = $(OVERLAY_ID);
    if (!root) {
      root = doc.createElement('div');
      root.id = OVERLAY_ID;
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-label', 'Work Mode - reader, read aloud, and edit commands');
      root.setAttribute('aria-hidden', 'true');
      root.innerHTML = overlayHtml();
      doc.body.appendChild(root);
    }
    bindEvents();
    return root;
  }

  /* -------------------------------------------------------------------------- */
  /*  Reader rendering                                                          */
  /* -------------------------------------------------------------------------- */
  function renderSectionSelect() {
    var sel = $('wm-section-select');
    if (!sel) return;
    var html = '';
    for (var i = 0; i < state.sections.length; i++) {
      var sec = state.sections[i];
      var meta = state.sectionMeta[sec] || { title: sec };
      html += '<option value="' + esc(sec) + '">' + (i + 1) + '. ' + esc(meta.title) + '</option>';
    }
    sel.innerHTML = html;
    sel.value = state.section;
    var fsSel = $('wm-fs-section-select');
    if (fsSel) {
      fsSel.innerHTML = html;
      fsSel.value = state.section;
    }
  }

  function paraItemHtml(p) {
    var words = Number(p.word_count) || countWords(paraText(p));
    var chips = '<span class="wm-chip wm-chip-id" title="Paragraph ID">' + esc(p.p_id) + '</span>' +
      '<span class="wm-chip" title="Paragraph hash (P_Hash)">#' + esc(hashOf(p.p_id)) + '</span>' +
      '<span class="wm-chip wm-chip-soft" title="Word count">' + esc(words) + ' words</span>' +
      (p.voice_protected ? '<span class="wm-chip wm-chip-lock" title="Voice-locked: only ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, COMMENT allowed">Voice-locked</span>' : '');
    return '<article class="wm-para' + (p.is_heading ? ' is-heading' : '') + '" data-pid="' + esc(p.p_id) + '">' +
      '<div class="wm-para-meta">' + chips +
        '<span class="wm-para-actions"><button type="button" class="wm-mini-btn wm-read-here-btn" title="Read aloud from this paragraph">▶ Read from here</button></span>' +
      '</div>' +
      '<p class="wm-para-text">' + esc(paraText(p)) + '</p>' +
      (p.image ? '<figure class="wm-para-figure"><img src="' + esc(p.image) + '" alt="' + esc(p.image_alt || '') + '" class="wm-para-img" loading="lazy" />' + (p.image_caption ? '<figcaption class="wm-para-figcaption">' + esc(p.image_caption) + '</figcaption>' : '') + '</figure>' : '') +
      '</article>';
  }

  function lineGroupHtml(p) {
    var pWords = Number(p.word_count) || countWords(paraText(p));
    var lines = p.lines || [];
    var html = '<section class="wm-group" data-pid="' + esc(p.p_id) + '">' +
      '<div class="wm-group-head">' +
        '<span class="wm-chip wm-chip-id" title="Paragraph ID">' + esc(p.p_id) + '</span>' +
        '<span class="wm-chip" title="Paragraph hash (P_Hash)">#' + esc(hashOf(p.p_id)) + '</span>' +
        '<span class="wm-chip wm-chip-soft" title="Paragraph word count">' + esc(pWords) + ' words</span>' +
        (p.voice_protected ? '<span class="wm-chip wm-chip-lock" title="Voice-locked paragraph">Voice-locked</span>' : '') +
        '<button type="button" class="wm-mini-btn" data-read-pid="' + esc(p.p_id) + '" title="Read aloud from the first line of this paragraph">▶ Read</button>' +
      '</div>';
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      html += '<div class="wm-line" data-lid="' + esc(ln.line_id) + '" data-pid="' + esc(p.p_id) + '">' +
        '<div class="wm-line-meta">' +
          '<span class="wm-chip wm-chip-id" title="Line ID">' + esc(ln.line_id) + '</span>' +
          '<span class="wm-chip" title="Line hash (L_Hash)">#' + esc(hashOf(ln.line_id)) + '</span>' +
          '<span class="wm-chip wm-chip-soft" title="Line word count">' + esc(countWords(ln.text)) + ' words</span>' +
        '</div>' +
        '<p class="wm-line-text">' + esc(ln.text) + '</p>' +
        '</div>';
    }
    return html + '</section>';
  }

  function renderReader() {
    var host = $('wm-reader');
    if (!host) return;
    var sec = state.section;
    var paras = state.parasBySection[sec] || [];
    var meta = state.sectionMeta[sec] || { title: sec, words: 0, paras: 0 };
    var html = '<header class="wm-section-opener">' +
      '<div class="wm-section-kicker">' + esc(sec) + ' · Section</div>' +
      '<h2 class="wm-section-title">' + esc(meta.title) + '</h2>' +
      '<div class="wm-section-meta">' + esc(meta.paras) + ' paragraphs · ' + esc(Number(meta.words).toLocaleString('en-US')) + ' words</div>' +
      '</header>';
    var i;
    if (state.view === 'para') {
      for (i = 0; i < paras.length; i++) html += paraItemHtml(paras[i]);
    } else {
      for (i = 0; i < paras.length; i++) html += lineGroupHtml(paras[i]);
    }
    var secIdx = state.sections.indexOf(sec);
    if (secIdx >= 0 && secIdx < state.sections.length - 1) {
      var nextSec = state.sections[secIdx + 1];
      var nextMeta = state.sectionMeta[nextSec] || { title: nextSec };
      html += '<div class="wm-reader-end"><button type="button" class="wm-end-btn" data-next-section="' + esc(nextSec) + '">Next section: ' + esc(nextMeta.title) + ' →</button></div>';
    }
    host.innerHTML = html;
  }

  function scrollActiveIntoView(el) {
    if (!el) return;
    var scroller = $('wm-reader-scroll');
    if (!scroller) return;
    var sRect = scroller.getBoundingClientRect();
    var eRect = el.getBoundingClientRect();
    if (eRect.top >= sRect.top + 12 && eRect.bottom <= sRect.bottom - 16) return;
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    } catch (e) {
      try { el.scrollIntoView(); } catch (e2) { /* ignore */ }
    }
  }

  function updateActiveClasses(opts) {
    opts = opts || {};
    var reader = $('wm-reader');
    if (!reader) return;
    var el = null;
    if (state.view === 'para') {
      var paras = reader.querySelectorAll('.wm-para');
      for (var i = 0; i < paras.length; i++) {
        var on = paras[i].getAttribute('data-pid') === state.paraId;
        paras[i].classList.toggle('is-active', on);
        if (on) el = paras[i];
      }
    } else {
      var activePara = state.paraId;
      var recActive = state.lineId ? state.lineIndex[state.lineId] : null;
      if (recActive) activePara = recActive.para.p_id;
      var groups = reader.querySelectorAll('.wm-group');
      for (var g = 0; g < groups.length; g++) {
        groups[g].classList.toggle('is-active-group', groups[g].getAttribute('data-pid') === activePara);
      }
      var lines = reader.querySelectorAll('.wm-line');
      for (var l = 0; l < lines.length; l++) {
        var onL = lines[l].getAttribute('data-lid') === state.lineId;
        lines[l].classList.toggle('is-active', onL);
        if (onL) el = lines[l];
      }
    }
    if (el && opts.scroll !== false) scrollActiveIntoView(el);
  }

  function renderToolbar() {
    var sel = $('wm-section-select');
    if (sel) sel.value = state.section;
    var fsSel = $('wm-fs-section-select');
    if (fsSel) fsSel.value = state.section;

    var total = state.view === 'para' ? state.paras.length : state.flatLines.length;
    var idx;
    if (state.view === 'para') {
      idx = state.paraOrder[state.paraId];
      if (idx == null) idx = 0;
    } else {
      idx = state.lineId != null ? state.lineOrder[state.lineId] : undefined;
      if (idx == null) idx = 0;
    }
    var pct = total ? ((idx + 1) / total) * 100 : 0;
    var metaEl = $('wm-reader-meta');
    if (metaEl) {
      var label = state.view === 'para' ? 'Para' : 'Line';
      metaEl.innerHTML = '<b>' + label + ' ' + (idx + 1).toLocaleString('en-US') + '</b> / ' + total.toLocaleString('en-US') + ' · ' + pct.toFixed(1) + '%';
    }
    var fill = $('wm-progress-fill');
    if (fill) fill.style.width = pct.toFixed(2) + '%';
    var prev = $('wm-prev-btn');
    var next = $('wm-next-btn');
    if (prev) prev.disabled = idx <= 0;
    if (next) next.disabled = idx >= total - 1;
    var sub = $('wm-header-sub');
    if (sub) {
      var sm = state.sectionMeta[state.section];
      sub.textContent = 'ANTI-PHILOSOPHY · ' + (sm ? sm.title : '');
    }
    renderBigNav();
  }

  function bigNavSnippet(text, maxLen) {
    var s = normalizeSpace(text || '');
    var lim = maxLen || 42;
    if (!s) return '';
    return s.length > lim ? s.slice(0, lim - 1).trim() + '…' : s;
  }

  function bigNavLabelAt(idx) {
    if (state.view === 'para') {
      if (idx < 0 || idx >= state.paras.length) return null;
      var p = state.paras[idx];
      var pid = String(p.p_id || '');
      var snip = bigNavSnippet(paraText(p), 38);
      return { id: pid, text: pid + (snip ? ' · ' + snip : '') };
    }
    if (idx < 0 || idx >= state.flatLines.length) return null;
    var rec = state.flatLines[idx];
    var lid = String((rec.line && rec.line.line_id) || '');
    var lsnip = bigNavSnippet(rec.text, 34);
    return { id: lid, text: lid + (lsnip ? ' · ' + lsnip : '') };
  }

  function renderBigNav() {
    var prevBtn = $('wm-big-prev-btn');
    var nextBtn = $('wm-big-next-btn');
    var prevPreview = $('wm-big-prev-preview');
    var nextPreview = $('wm-big-next-preview');
    var ttsBtn = $('wm-big-tts-btn');
    var ttsLabel = $('wm-big-tts-label');
    var ttsRate = $('wm-big-tts-rate');

    var total = state.view === 'para' ? state.paras.length : state.flatLines.length;
    var idx;
    if (state.view === 'para') {
      idx = state.paraOrder[state.paraId];
      if (idx == null) idx = 0;
    } else {
      idx = state.lineId != null ? state.lineOrder[state.lineId] : undefined;
      if (idx == null) idx = 0;
    }

    var prevInfo = idx > 0 ? bigNavLabelAt(idx - 1) : null;
    var nextInfo = idx < total - 1 ? bigNavLabelAt(idx + 1) : null;

    if (prevBtn) {
      prevBtn.disabled = !prevInfo;
      prevBtn.title = prevInfo ? ('Previous: ' + prevInfo.id + ' (← / K / P)') : 'At start of manuscript';
      prevBtn.setAttribute('aria-label', prevInfo ? ('Previous ' + prevInfo.text + ' (ArrowLeft, K, or P)') : 'Previous (at start)');
    }
    if (prevPreview) prevPreview.textContent = prevInfo ? prevInfo.text : 'Start of manuscript';

    if (nextBtn) {
      nextBtn.disabled = !nextInfo;
      nextBtn.title = nextInfo ? ('Next: ' + nextInfo.id + ' (→ / J / N)') : 'At end of manuscript';
      nextBtn.setAttribute('aria-label', nextInfo ? ('Next ' + nextInfo.text + ' (ArrowRight, J, or N)') : 'Next (at end)');
    }
    if (nextPreview) nextPreview.textContent = nextInfo ? nextInfo.text : 'End of manuscript';

    if (ttsBtn) {
      var playing = state.tts.playing;
      var paused = state.tts.paused;
      var rateTxt = fmtRate(state.prefs.rate) + '×';
      var st = state.tts.error ? 'error' : (playing ? (paused ? 'paused' : 'playing') : 'idle');
      ttsBtn.setAttribute('data-state', st);
      if (ttsLabel) {
        if (playing && !paused) ttsLabel.textContent = '⏸ Pause';
        else if (playing && paused) ttsLabel.textContent = '🔊 Resume';
        else ttsLabel.textContent = '🔊 Read';
      }
      if (ttsRate) ttsRate.textContent = rateTxt;
      ttsBtn.title = (playing && !paused ? 'Pause speech' : (playing && paused ? 'Resume speech' : 'Read aloud from active target')) + ' (' + rateTxt + ', R / Space)';
      ttsBtn.setAttribute('aria-label', ttsBtn.title);
    }
  }

  function syncViewButtons() {
    var pb = $('wm-view-para-btn');
    var lb = $('wm-view-line-btn');
    if (pb) {
      pb.classList.toggle('is-active', state.view === 'para');
      pb.setAttribute('aria-pressed', state.view === 'para' ? 'true' : 'false');
    }
    if (lb) {
      lb.classList.toggle('is-active', state.view === 'line');
      lb.setAttribute('aria-pressed', state.view === 'line' ? 'true' : 'false');
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Target model + composer                                                   */
  /* -------------------------------------------------------------------------- */
  function currentTargetContext() {
    var p = state.paraById[state.paraId];
    if (!p) return null;
    var isLine = state.view === 'line';
    var rec = isLine && state.lineId ? state.lineIndex[state.lineId] : null;
    if (isLine && !rec) isLine = false;
    var locked = !!p.voice_protected;
    var excerpt = isLine ? rec.text : paraText(p);
    return {
      target_type: isLine ? 'LINE' : 'PARA',
      section: p.section,
      p: p,
      p_id: p.p_id,
      p_hash: hashOf(p.p_id),
      l_id: isLine ? rec.line.line_id : '',
      l_hash: isLine ? hashOf(rec.line.line_id) : '',
      voice_locked: locked,
      excerpt: excerpt,
      words: isLine ? rec.words : (Number(p.word_count) || countWords(excerpt)),
      actions: locked ? LOCKED_ACTIONS.slice() : UNLOCKED_ACTIONS.slice(),
      defaultAction: locked ? 'ENDNOTE_ADD' : 'REWRITE'
    };
  }

  function actionLabel(a) {
    return ACTION_LABELS[a] || a;
  }

  function updateActionPlaceholder(action) {
    var input = $('wm-command-input');
    if (!input) return;
    input.placeholder = ACTION_PLACEHOLDERS[action] || 'Describe the edit...';
  }

  function renderComposer() {
    var ctx = currentTargetContext();
    if (!ctx) return;
    state.ctx = ctx;

    var badge = $('wm-target-badge');
    if (badge) badge.textContent = ctx.target_type === 'LINE' ? 'LINE TARGET' : 'PARA TARGET';

    var card = $('wm-target-card');
    if (card) {
      card.innerHTML = '<span class="wm-chip wm-chip-id" title="Paragraph ID (P_ID)">' + esc(ctx.p_id) + '</span>' +
        '<span class="wm-chip" title="Paragraph hash (P_Hash)">#' + esc(ctx.p_hash) + '</span>' +
        (ctx.target_type === 'LINE'
          ? '<span class="wm-chip wm-chip-id" title="Line ID (L_ID)">' + esc(ctx.l_id) + '</span><span class="wm-chip" title="Line hash (L_Hash)">#' + esc(ctx.l_hash) + '</span>'
          : '') +
        '<span class="wm-chip wm-chip-soft" title="Section">' + esc(ctx.section) + '</span>' +
        '<span class="wm-chip wm-chip-soft" title="Word count">' + esc(ctx.words) + ' words</span>' +
        (ctx.voice_locked ? '<span class="wm-chip wm-chip-lock" title="Voice-locked paragraph">Voice-locked</span>' : '');
    }

    var note = $('wm-lock-note');
    if (note) {
      note.hidden = !ctx.voice_locked;
      note.textContent = ctx.voice_locked
        ? 'Voice-locked paragraph: raw prose stays untouched. Only ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, and COMMENT are allowed here.'
        : '';
    }

    var sel = $('wm-action-select');
    var chosen = '';
    if (sel) {
      var prev = sel.value;
      var wanted = ctx.actions.indexOf(prev) >= 0 ? prev : ctx.defaultAction;
      var html = '';
      for (var i = 0; i < ctx.actions.length; i++) {
        var a = ctx.actions[i];
        html += '<option value="' + a + '">' + esc(actionLabel(a)) + ' · ' + a + '</option>';
      }
      sel.innerHTML = html;
      sel.value = wanted;
      updateActionPlaceholder(wanted);
      chosen = wanted;
    }
    // Keep a draft action that is still legal for this target (e.g. after restoring a draft).
    if (chosen) { /* no-op: template chips and lint follow below */ }

    renderTemplates(ctx);
    renderLint(ctx);
    renderEta();
  }

  function submitCommand() {
    if (!state.open) return;
    var ctx = state.ctx || currentTargetContext();
    if (!ctx) { wmToast('No target selected.', true); return; }
    var input = $('wm-command-input');
    var text = input ? String(input.value || '').trim() : '';
    if (!text) {
      wmToast('Write the edit instruction first.', true);
      if (input) { try { input.focus(); } catch (e) { /* ignore */ } }
      return;
    }
    var sel = $('wm-action-select');
    var action = sel ? String(sel.value || ctx.defaultAction) : ctx.defaultAction;
    if (ctx.actions.indexOf(action) < 0) action = ctx.defaultAction;

    var cmd = {
      id: genCmdId(),
      target_type: ctx.target_type,
      section: ctx.section,
      p_id: ctx.p_id,
      p_hash: ctx.p_hash,
      l_id: ctx.l_id,
      l_hash: ctx.l_hash,
      voice_locked: ctx.voice_locked,
      action: action,
      command_text: text,
      target_excerpt: ctx.excerpt.slice(0, EXCERPT_MAX)
    };

    var cs = cloudSync();
    if (cs && typeof cs.addUserCommand === 'function') {
      try { cs.addUserCommand(cmd); } catch (e) { fallbackQueueAdd(cmd); }
    } else {
      fallbackQueueAdd(cmd);
    }

    if (input) {
      input.value = '';
      try { input.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    clearDraftStorage();
    syncTemplateActive();
    renderQueue();
    drawSpine();
    var configured = isCloudConfigured();
    wmToast('Queued ' + action + ' on ' + (ctx.l_id || ctx.p_id) + (configured ? '' : ' · saved locally (sheet not linked)'));
  }

  /* -------------------------------------------------------------------------- */
  /*  Queue rendering + tools                                                   */
  /* -------------------------------------------------------------------------- */
  function columnValue(c, col) {
    switch (col) {
      case 'Command_ID': return c.id || c.Command_ID || '';
      case 'Created_At': return c.created_at || c.Created_At || '';
      case 'Target_Type': return c.target_type || c.Target_Type || '';
      case 'Section': return c.section || c.Section || '';
      case 'P_ID': return c.p_id || c.P_ID || '';
      case 'P_Hash': return c.p_hash || c.P_Hash || hashOf(c.p_id || c.P_ID);
      case 'L_ID': return c.l_id || c.L_ID || '';
      case 'L_Hash': return c.l_hash || c.L_Hash || hashOf(c.l_id || c.L_ID);
      case 'Voice_Locked': {
        var v = c.voice_locked !== undefined ? c.voice_locked : c.Voice_Locked;
        return v === true || String(v).toLowerCase() === 'true' ? 'TRUE' : 'FALSE';
      }
      case 'Action': return c.action || c.Action || '';
      case 'Status': return c.status || c.Status || 'QUEUED';
      case 'Command_Text': return c.command_text || c.Command_Text || '';
      case 'Target_Excerpt': return c.target_excerpt || c.Target_Excerpt || '';
      default: return '';
    }
  }

  function queueColumns() {
    var cs = cloudSync();
    if (cs && Array.isArray(cs.USER_COMMAND_COLUMNS) && cs.USER_COMMAND_COLUMNS.length) return cs.USER_COMMAND_COLUMNS;
    return FALLBACK_COLUMNS;
  }

  function tsvCell(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[\t\r\n]+/g, ' ');
  }

  function csvCell(value) {
    var s = String(value === null || value === undefined ? '' : value);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function queueToTSV(rows) {
    var cols = queueColumns();
    var out = [cols.join('\t')];
    for (var i = 0; i < rows.length; i++) {
      var cells = [];
      for (var c = 0; c < cols.length; c++) cells.push(tsvCell(columnValue(rows[i], cols[c])));
      out.push(cells.join('\t'));
    }
    return out.join('\r\n');
  }

  function queueToCSV(rows) {
    var cols = queueColumns();
    var out = [cols.map(csvCell).join(',')];
    for (var i = 0; i < rows.length; i++) {
      var cells = [];
      for (var c = 0; c < cols.length; c++) cells.push(csvCell(columnValue(rows[i], cols[c])));
      out.push(cells.join(','));
    }
    return out.join('\r\n');
  }

  function legacyCopyBool(text) {
    try {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      doc.body.appendChild(ta);
      ta.select();
      var ok = doc.execCommand('copy');
      doc.body.removeChild(ta);
      return !!ok;
    } catch (e) {
      return false;
    }
  }

  /**
   * Copy text via the async clipboard when available, falling back to execCommand.
   * Calls cb(true) on success or cb(false) when the browser blocks clipboard access.
   */
  function copyPlain(text, cb) {
    function finish(ok) { if (typeof cb === 'function') cb(!!ok); }
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        global.navigator.clipboard.writeText(text).then(function () { finish(true); }, function () { finish(legacyCopyBool(text)); });
        return;
      }
    } catch (e) { /* fall through to legacy path */ }
    finish(legacyCopyBool(text));
  }

  function downloadText(filename, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
      var url = global.URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      global.setTimeout(function () {
        try { doc.body.removeChild(a); } catch (e) { /* ignore */ }
        try { global.URL.revokeObjectURL(url); } catch (e2) { /* ignore */ }
      }, 600);
      return true;
    } catch (e) {
      wmToast('Download failed: ' + ((e && e.message) || e), true);
      return false;
    }
  }

  function stampForFile() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function downloadCsv(rows) {
    try {
      var csv = '\ufeff' + queueToCSV(rows);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var url = global.URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = 'anti-philosophy-user-commands-' + stampForFile() + '.csv';
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      global.setTimeout(function () {
        try { doc.body.removeChild(a); } catch (e) { /* ignore */ }
        try { global.URL.revokeObjectURL(url); } catch (e2) { /* ignore */ }
      }, 600);
      wmToast('CSV downloaded (' + rows.length + ' command' + (rows.length === 1 ? '' : 's') + ')');
    } catch (e) {
      wmToast('CSV download failed: ' + ((e && e.message) || e), true);
    }
  }

  function queueItemHtml(c) {
    var sync = String(c.sync_state || 'local_only');
    var syncCls = sync === 'synced' ? 'is-synced' : (sync === 'pending_sync' ? 'is-pending' : (sync === 'error' ? 'is-error' : ''));
    var syncLabel = sync === 'synced' ? 'SHEET' : (sync === 'pending_sync' ? 'PUSHING' : (sync === 'error' ? 'FAILED' : 'LOCAL'));
    var fullId = String(c.id || c.Command_ID || '');
    var tail = fullId.length > 16 ? '…' + fullId.slice(-12) : fullId;
    var pId = c.p_id || c.P_ID || '';
    var lId = c.l_id || c.L_ID || '';
    var target = (c.target_type || c.Target_Type) === 'LINE'
      ? '<span class="wm-chip">LINE</span><span class="wm-chip">' + esc(lId) + '</span><span class="wm-chip">#' + esc(c.l_hash || c.L_Hash || hashOf(lId)) + '</span><span class="wm-chip wm-chip-soft">P ' + esc(pId) + '</span>'
      : '<span class="wm-chip">PARA</span><span class="wm-chip">' + esc(pId) + '</span><span class="wm-chip">#' + esc(c.p_hash || c.P_Hash || hashOf(pId)) + '</span>';
    var lock = (c.voice_locked === true || c.Voice_Locked === true || String(c.voice_locked || c.Voice_Locked).toLowerCase() === 'true')
      ? '<span class="wm-chip wm-chip-lock">LOCKED</span>' : '';
    return '<article class="wm-queue-item" data-cmd-id="' + esc(fullId) + '">' +
      '<div class="wm-qi-top">' +
        '<span class="wm-qi-action">' + esc(c.action || c.Action || 'COMMENT') + '</span>' +
        lock +
        '<span class="wm-qi-sync ' + syncCls + '" title="' + esc(c.sync_error || sync) + '">' + syncLabel + '</span>' +
        '<button type="button" class="wm-qi-del" data-wm-del="' + esc(fullId) + '" title="Delete command" aria-label="Delete command">×</button>' +
      '</div>' +
      '<p class="wm-qi-text">' + esc(c.command_text || c.Command_Text || '') + '</p>' +
      '<div class="wm-qi-target">' + target + '<span class="wm-qi-id" title="' + esc(fullId) + '">' + esc(tail) + '</span></div>' +
      '</article>';
  }

  function renderQueue() {
    if (!state.booted) return;
    var q = readQueue();
    var i;

    var countEl = $('wm-queue-count');
    if (countEl) countEl.textContent = String(q.length);
    var badgeEl = $('wm-rail-qcount');
    if (badgeEl) badgeEl.textContent = String(q.length);
    var qtab = $('wm-rail-tab-queue');
    if (qtab) qtab.title = q.length ? (q.length + ' queued command' + (q.length === 1 ? '' : 's') + ' (Q)') : 'Queued commands (Q)';

    var configured = isCloudConfigured();
    var cfg = cloudConfig();
    var pending = 0;
    var failed = 0;
    for (i = 0; i < q.length; i++) {
      if (q[i].sync_state !== 'synced') pending++;
      if (q[i].sync_state === 'error') failed++;
    }

    var dot = $('wm-sheet-dot');
    var text = $('wm-sheet-text');
    var stateEl = $('wm-sheet-state');
    if (dot && text) {
      dot.className = 'wm-dot' + (configured ? ' is-connected' : '') + (configured && failed > 0 ? ' is-error' : '');
      var label;
      if (configured) {
        var pname = (cfg && cfg.provider === 'firebase') ? 'Firebase' : ((cfg && cfg.provider === 'webhook') ? 'Webhook' : 'Google Sheets');
        label = pname + ' linked' + (pending ? ' · ' + pending + ' pending' : (q.length ? ' · all synced' : ''));
      } else {
        label = 'Local only' + (q.length ? ' · ' + q.length + ' in this browser' : '');
      }
      text.textContent = label;
      if (stateEl) {
        stateEl.title = configured
          ? 'Commands push to the "User Commands" tab through your configured Web App.'
          : 'Not linked. Open Sheet Setup to paste your Apps Script Web App URL, or use Copy TSV / CSV.';
      }
    }

    var pushBtn = $('wm-push-btn');
    if (pushBtn) {
      pushBtn.disabled = q.length === 0 || (configured && pending === 0);
      pushBtn.textContent = (configured && pending) ? 'Push to Sheet (' + pending + ')' : 'Push to Sheet';
      pushBtn.classList.toggle('is-accent', configured && pending > 0);
    }
    var pullBtn = $('wm-pull-btn');
    if (pullBtn) pullBtn.disabled = !configured;
    var copyBtn = $('wm-copy-tsv-btn');
    if (copyBtn) copyBtn.disabled = q.length === 0;
    var csvBtn = $('wm-csv-btn');
    if (csvBtn) csvBtn.disabled = q.length === 0;
    var connectBtn = $('wm-connect-btn');
    if (connectBtn) connectBtn.classList.toggle('is-accent', !configured);

    var list = $('wm-queue-list');
    if (!list) { drawSpine(); return; }
    if (!q.length) {
      list.innerHTML = '<div class="wm-queue-empty">No commands queued yet. Pick an action, describe the edit, then press <b>Queue Command</b> (Ctrl/⌘+Enter).</div>';
      drawSpine();
      return;
    }
    var html = '';
    for (i = 0; i < q.length; i++) html += queueItemHtml(q[i]);
    list.innerHTML = html;
    drawSpine();
  }

  function onPush() {
    var cs = cloudSync();
    if (!isCloudConfigured() || !cs || typeof cs.pushUserCommands !== 'function') {
      wmToast('No sheet linked yet. Opening Sheet Setup...');
      openSheetSetup();
      return;
    }
    var pending = readQueue().filter(function (c) { return c.sync_state !== 'synced'; });
    if (!pending.length) { wmToast('Queue already synced to the sheet.'); return; }
    var btn = $('wm-push-btn');
    if (btn) btn.disabled = true;
    cs.pushUserCommands().then(function (res) {
      if (res && res.ok) {
        wmToast('Pushed ' + res.count + ' command' + (res.count === 1 ? '' : 's') + ' to "User Commands".' + (res.rejected ? ' ' + res.rejected + ' rejected by the server.' : ''));
      } else if (res && res.skipped) {
        wmToast(res.reason || 'Push skipped.', true);
      } else {
        wmToast('Push failed: ' + ((res && res.error) || 'unknown error'), true);
      }
      renderQueue();
    });
  }

  function onPull() {
    var cs = cloudSync();
    if (!isCloudConfigured() || !cs || typeof cs.pullUserCommands !== 'function') {
      wmToast('No sheet linked yet. Opening Sheet Setup...');
      openSheetSetup();
      return;
    }
    var btn = $('wm-pull-btn');
    if (btn) btn.disabled = true;
    cs.pullUserCommands().then(function (sum) {
      wmToast('Pulled from "User Commands": ' + (sum.added || 0) + ' new, ' + (sum.updated || 0) + ' updated.');
      renderQueue();
    }, function (err) {
      wmToast('Pull failed: ' + ((err && err.message) || err), true);
      renderQueue();
    });
  }

  function onCopyTsv() {
    var q = readQueue();
    if (!q.length) { wmToast('Queue is empty.', true); return; }
    copyPlain(queueToTSV(q), function (ok) {
      if (ok) wmToast('TSV copied to clipboard');
      else wmToast('Copy blocked by browser. Use CSV instead.', true);
    });
  }

  function onDownloadCsv() {
    var q = readQueue();
    if (!q.length) { wmToast('Queue is empty.', true); return; }
    downloadCsv(q);
  }

  function onDeleteCommand(id) {
    var q = readQueue();
    var idx = -1, removed = null;
    for (var i = 0; i < q.length; i++) {
      if (String(q[i].id || q[i].Command_ID || '') === String(id)) { idx = i; removed = q[i]; break; }
    }
    var cs = cloudSync();
    if (cs && typeof cs.deleteUserCommand === 'function') {
      try { cs.deleteUserCommand(id); } catch (e) { /* fall through */ }
    } else {
      fallbackQueueWrite(fallbackQueueRead().filter(function (c) { return (c.id || c.Command_ID) !== id; }));
    }
    state.undo = removed ? { cmd: removed, idx: idx } : null;
    renderQueue();
    drawSpine();
    if (removed) wmToast('Command removed', false, 'Undo', undoDelete);
    else wmToast('Command removed');
  }

  /* -------------------------------------------------------------------------- */
  /*  TTS UI                                                                    */
  /* -------------------------------------------------------------------------- */
  function renderTts() {
    if (!state.booted) return;
    var playBtn = $('wm-tts-play-btn');
    var stopBtn = $('wm-tts-stop-btn');
    var pill = $('wm-tts-status');
    var cap = $('wm-tts-caption');
    var slider = $('wm-rate-slider');
    var readout = $('wm-rate-readout');
    var playing = state.tts.playing;
    var paused = state.tts.paused;

    if (playBtn) {
      if (playing && !paused) {
        playBtn.innerHTML = ICON_PAUSE + '<span>Pause</span>';
        playBtn.title = 'Pause (R / Space)';
      } else if (playing && paused) {
        playBtn.innerHTML = ICON_PLAY + '<span>Resume</span>';
        playBtn.title = 'Resume (R / Space)';
      } else {
        playBtn.innerHTML = ICON_PLAY + '<span>Play</span>';
        playBtn.title = 'Play from the active target (R / Space)';
      }
    }
    if (stopBtn) {
      stopBtn.disabled = !playing;
      stopBtn.classList.toggle('is-armed', playing);
      stopBtn.title = playing ? 'Stop speech now (X)' : 'Nothing playing';
    }
    if (pill) {
      var st = state.tts.error ? 'error' : (playing ? (paused ? 'paused' : 'playing') : 'idle');
      pill.setAttribute('data-state', st);
      pill.textContent = state.tts.error ? 'Error' : (playing ? (paused ? 'Paused' : 'Speaking') : 'Ready');
      pill.title = state.tts.error ? ('Speech error: ' + state.tts.error) : 'Playback status';
    }
    if (cap) {
      var txt = playing ? (state.tts.currentText || '') : '';
      cap.textContent = txt;
      cap.classList.toggle('is-visible', !!txt);
    }
    if (slider) {
      if (doc.activeElement !== slider) slider.value = String(state.prefs.rate);
      slider.setAttribute('aria-valuetext', fmtRate(state.prefs.rate) + 'x');
    }
    if (readout) readout.textContent = fmtRate(state.prefs.rate) + '×';

    var presets = $('wm-presets');
    if (presets) {
      var btns = presets.querySelectorAll('.wm-preset-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', Math.abs(Number(btns[i].getAttribute('data-rate')) - state.prefs.rate) < 0.005);
      }
    }
    renderBigNav();
    renderEta();
  }

  /* -------------------------------------------------------------------------- */
  /*  Target application / navigation                                           */
  /* -------------------------------------------------------------------------- */
  function applyTarget(pid, lid, opts) {
    opts = opts || {};
    var p = state.paraById[pid];
    if (!p) return;
    var prevPara = state.paraId;
    var prevLine = state.lineId;
    var prevSection = state.section;

    var sectionChanged = prevSection !== p.section;
    state.section = p.section;
    state.paraId = pid;
    if (state.view === 'line') {
      if (lid && state.lineIndex[lid] && state.lineIndex[lid].para.p_id === pid) {
        state.lineId = lid;
      } else if (pid === prevPara && prevLine && state.lineIndex[prevLine]) {
        state.lineId = prevLine;
      } else {
        state.lineId = (p.lines && p.lines[0]) ? p.lines[0].line_id : '';
      }
    } else {
      state.lineId = '';
    }

    if (sectionChanged || opts.rerender) renderReader();
    updateActiveClasses({ scroll: opts.scroll !== false });
    renderToolbar();
    renderComposer();
    savePos();

    if (!opts.fromTts && !opts.suppressRestart && state.tts.playing) {
      startTts();
    }
  }

  function selectPara(pid, opts) {
    applyTarget(pid, null, opts);
  }

  function selectLine(lid) {
    var rec = state.lineIndex[lid];
    if (!rec) return;
    applyTarget(rec.para.p_id, lid);
  }

  function readFromHere(pid, lid) {
    applyTarget(pid, lid || null, { suppressRestart: true });
    startTts();
  }

  function step(delta) {
    if (!state.open) return;
    if (state.view === 'para') {
      var idx = state.paraOrder[state.paraId];
      if (idx == null) idx = 0;
      var ni = clamp(idx + delta, 0, state.paras.length - 1);
      if (ni === idx) return;
      applyTarget(state.paras[ni].p_id, null);
    } else {
      var li = state.lineOrder[state.lineId];
      if (li == null) {
        var p = state.paraById[state.paraId];
        li = (p && p.lines && p.lines[0] && state.lineOrder[p.lines[0].line_id] != null) ? state.lineOrder[p.lines[0].line_id] : 0;
      }
      var nl = clamp(li + delta, 0, state.flatLines.length - 1);
      if (nl === li) return;
      var rec = state.flatLines[nl];
      applyTarget(rec.para.p_id, rec.line.line_id);
    }
  }

  function jumpSection(sec) {
    var paras = state.parasBySection[sec];
    if (!paras || !paras.length) return;
    state.section = sec;
    renderReader();
    applyTarget(paras[0].p_id, null, { scroll: false });
    var scroller = $('wm-reader-scroll');
    if (scroller) scroller.scrollTop = 0;
  }

  function setView(view) {
    view = view === 'line' ? 'line' : 'para';
    if (state.view === view) return;
    state.view = view;
    storageSet(VIEW_KEY, view);
    syncViewButtons();
    var p = state.paraById[state.paraId];
    if (view === 'line') {
      if (!(state.lineId && state.lineIndex[state.lineId])) {
        state.lineId = (p && p.lines && p.lines[0]) ? p.lines[0].line_id : '';
      }
    } else {
      state.lineId = '';
    }
    if (!state.open) return;
    renderReader();
    applyTarget(state.paraId, view === 'line' ? state.lineId : null, { rerender: true });
    savePos();
  }

  /* -------------------------------------------------------------------------- */
  /*  Rail panels, theme, reader font, composer focus                           */
  /* -------------------------------------------------------------------------- */
  function setRailTab(tab, opts) {
    opts = opts || {};
    tab = tab === 'queue' ? 'queue' : 'compose';
    if (state.railTab !== tab || opts.force) {
      state.railTab = tab;
      storageSet(RAIL_TAB_KEY, tab);
    }
    if (!root) return;
    var tabs = root.querySelectorAll('.wm-rail-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-wm-rail') === tab;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    var panels = root.querySelectorAll('.wm-rail-panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].hidden = panels[j].getAttribute('data-rail-panel') !== tab;
    }
    if (tab === 'queue') renderQueue();
  }

  function focusComposer() {
    setRailTab('compose');
    var input = $('wm-command-input');
    if (!input) return;
    try { input.focus({ preventScroll: true }); } catch (e) { try { input.focus(); } catch (e2) { /* ignore */ } }
  }

  function cycleTheme() {
    var cur = doc.documentElement.getAttribute('data-theme') || 'obsidian';
    var idx = THEME_ORDER.indexOf(cur);
    var next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    var ux = global.AtelierUX;
    var usedApi = false;
    if (ux && typeof ux.setTheme === 'function') {
      try { ux.setTheme(next); usedApi = true; } catch (e) { usedApi = false; }
    }
    if (!usedApi) doc.documentElement.setAttribute('data-theme', next);
    wmToast('Theme: ' + (THEME_LABELS[next] || next));
    drawSpine();
    return next;
  }

  /* -------------------------------------------------------------------------- */
  /*  Instruction templates, prose telemetry, draft autosave                    */
  /* -------------------------------------------------------------------------- */
  function allowedTemplateAction(tpl, allowed) {
    for (var i = 0; i < tpl.actions.length; i++) {
      if (allowed.indexOf(tpl.actions[i]) >= 0) return tpl.actions[i];
    }
    return '';
  }

  function renderTemplates(ctx) {
    var host = $('wm-templates');
    if (!host) return;
    var html = '<span class="wm-templates-label">Templates</span>';
    var count = 0;
    for (var i = 0; i < TEMPLATES.length; i++) {
      var tpl = TEMPLATES[i];
      var act = allowedTemplateAction(tpl, ctx.actions);
      if (!act) continue;
      count++;
      html += '<button type="button" class="wm-tpl-chip" data-tpl="' + esc(tpl.id) + '" title="' + esc(tpl.text) + '">' + esc(tpl.label) + '</button>';
    }
    host.innerHTML = count ? html : '';
    host.hidden = count === 0;
    syncTemplateActive();
  }

  function findTemplate(id) {
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
    return null;
  }

  function applyTemplate(id) {
    if (!state.open) return;
    var ctx = currentTargetContext();
    if (!ctx) return;
    var tpl = findTemplate(id);
    if (!tpl) return;
    var act = allowedTemplateAction(tpl, ctx.actions);
    if (!act) { wmToast('That template is not allowed on a voice-locked target.', true); return; }
    var sel = $('wm-action-select');
    if (sel) { sel.value = act; updateActionPlaceholder(act); }
    var input = $('wm-command-input');
    if (input) {
      input.value = tpl.text;
      try {
        input.focus({ preventScroll: true });
        input.setSelectionRange(input.value.length, input.value.length);
      } catch (e) { /* ignore */ }
    }
    syncTemplateActive();
    saveDraftSoon();
    wmToast('Template loaded: ' + tpl.label + ' · ' + act);
  }

  function syncTemplateActive() {
    var host = $('wm-templates');
    var input = $('wm-command-input');
    if (!host || !input) return;
    var text = String(input.value || '').trim();
    var chips = host.querySelectorAll('.wm-tpl-chip');
    for (var i = 0; i < chips.length; i++) {
      var tpl = findTemplate(chips[i].getAttribute('data-tpl'));
      chips[i].classList.toggle('is-active', !!(tpl && text && text === tpl.text.trim()));
    }
  }

  var LINT_CLICHES_FALLBACK = [
    'moreover', 'furthermore', 'crucial', 'crucially', 'delve', 'tapestry', 'navigate the', 'landscape of',
    'realm of', 'testament to', 'underscore', 'pivotal', 'intricate', 'foster', 'leverage', 'myriad',
    'it is worth noting', 'in conclusion', 'ultimately', 'at the end of the day', 'game-changer',
    'paradigm shift', 'unpack', 'nuanced', 'multifaceted', 'holistic', 'robust', 'seamless', 'vibrant',
    'profound', 'embark', 'journey'
  ];

  function localProseTelemetry(text) {
    var t = normalizeSpace(text);
    var words = t ? t.split(' ').length : 0;
    var raw = t.match(/[^.!?\u2026]+[.!?\u2026]+["'\u201d\u2019)\]]*/g) || (t ? [t] : []);
    var clean = [];
    for (var i = 0; i < raw.length; i++) {
      var s = String(raw[i]).trim();
      if (s) clean.push(s);
    }
    var sentCount = clean.length || (words ? 1 : 0);
    var longS = 0, maxS = 0;
    for (var k = 0; k < clean.length; k++) {
      var w = countWords(clean[k]);
      if (w > maxS) maxS = w;
      if (w > 32) longS++;
    }
    var em = (t.match(/\u2014/g) || []).length;
    var lower = ' ' + t.toLowerCase() + ' ';
    var cl = [];
    for (var c = 0; c < LINT_CLICHES_FALLBACK.length; c++) {
      var term = LINT_CLICHES_FALLBACK[c];
      var pat = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var m = lower.match(new RegExp('(^|[^a-z])' + pat + '(?=$|[^a-z])', 'g'));
      if (m && m.length) cl.push({ term: term, count: m.length });
    }
    return {
      stats: {
        words: words, sentences: sentCount,
        avgSentenceWords: sentCount ? Math.round((words / sentCount) * 10) / 10 : 0,
        longestSentenceWords: maxS
      },
      lint: { emDashes: em, cliches: cl, longSentences: longS }
    };
  }

  function renderLint(ctx) {
    var host = $('wm-lint');
    if (!host) return;
    var text = ctx && ctx.excerpt ? ctx.excerpt : '';
    var L = lib();
    var data = null;
    if (L && typeof L.lintProse === 'function') {
      try {
        var lint = L.lintProse(text) || {};
        var stats = (typeof L.proseStats === 'function') ? (L.proseStats(text) || {}) : {};
        data = { stats: stats, lint: lint };
      } catch (e) { data = null; }
    }
    if (!data) data = localProseTelemetry(text);
    var st = data.stats || {};
    var ln = data.lint || {};
    var em = Number(ln.emDashes) || 0;
    var cliches = Array.isArray(ln.cliches) ? ln.cliches : [];
    var longS = typeof ln.longSentences === 'number' ? ln.longSentences : (Array.isArray(ln.longSentences) ? ln.longSentences.length : 0);
    var clicheTotal = 0, terms = [];
    for (var i = 0; i < cliches.length; i++) {
      var c = cliches[i];
      if (typeof c === 'number') { clicheTotal += 1; }
      else { clicheTotal += (Number(c.count) || 1); if (c.term) terms.push(String(c.term)); }
    }
    var html = '';
    var sent = Number(st.sentences) || 0;
    var avg = Number(st.avgSentenceWords);
    var flesch = Number(st.fleschReadingEase);
    if (isFinite(avg) && avg > 0) {
      html += '<span class="wm-lint-chip" title="Sentences · average words per sentence' + (isFinite(flesch) ? ' · Flesch Reading Ease ' + Math.round(flesch) : '') + '">' +
        (sent || 1) + ' sent · Ø ' + (Math.round(avg * 10) / 10) + 'w' + (isFinite(flesch) ? ' · Flesch ' + Math.round(flesch) : '') + '</span>';
    }
    if (em > 0) html += '<span class="wm-lint-chip is-warn" title="Standing rule: no em-dashes in manuscript prose">' + em + ' em-dash' + (em === 1 ? '' : 'es') + '</span>';
    if (clicheTotal > 0) html += '<span class="wm-lint-chip is-warn" title="AI clichés: ' + esc(terms.join(', ')) + '">' + clicheTotal + ' cliché' + (clicheTotal === 1 ? '' : 's') + '</span>';
    if (longS > 0) html += '<span class="wm-lint-chip is-warn" title="Sentences longer than 32 words">' + longS + ' long sentence' + (longS === 1 ? '' : 's') + '</span>';
    if (em === 0 && clicheTotal === 0 && longS === 0 && isFinite(avg) && avg > 0) {
      html += '<span class="wm-lint-chip is-good" title="No em-dashes, no tracked AI clichés, no sentence over 32 words">Clean prose</span>';
    }
    host.innerHTML = html;
    host.hidden = !html;
  }

  function clearDraftStorage() {
    if (state.draftTimer) { clearTimeout(state.draftTimer); state.draftTimer = null; }
    try { if (global.localStorage) global.localStorage.removeItem(LAST_CMD_KEY); } catch (e) { /* ignore */ }
  }

  function saveDraftNow() {
    if (state.draftTimer) { clearTimeout(state.draftTimer); state.draftTimer = null; }
    if (!state.booted) return;
    var input = $('wm-command-input');
    if (!input) return;
    var text = String(input.value || '');
    if (!text.trim()) { clearDraftStorage(); return; }
    var sel = $('wm-action-select');
    storageSet(LAST_CMD_KEY, JSON.stringify({ text: text, action: sel ? sel.value : '', p_id: state.paraId || '' }));
  }

  function saveDraftSoon() {
    if (state.draftTimer) clearTimeout(state.draftTimer);
    state.draftTimer = global.setTimeout(function () { state.draftTimer = null; saveDraftNow(); }, 220);
  }

  function restoreDraft() {
    var raw = storageGet(LAST_CMD_KEY);
    if (!raw) return;
    var d = null;
    try { d = JSON.parse(raw); } catch (e) { d = null; }
    if (!d || !d.text) return;
    var input = $('wm-command-input');
    if (input && !String(input.value || '').trim()) input.value = String(d.text);
    if (d.action) {
      var sel = $('wm-action-select');
      if (sel) {
        var ok = false;
        for (var i = 0; i < sel.options.length; i++) if (sel.options[i].value === d.action) { ok = true; break; }
        if (ok) { sel.value = d.action; updateActionPlaceholder(d.action); }
      }
    }
    syncTemplateActive();
  }

  /* -------------------------------------------------------------------------- */
  /*  Jump / search palette (G, /, or the Jump button)                          */
  /* -------------------------------------------------------------------------- */
  function makeJumpResult(kind, p, rec) {
    var id = kind === 'line' ? rec.line.line_id : p.p_id;
    var src = kind === 'line' ? rec.text : paraText(p);
    var ex = src.length > 96 ? src.slice(0, 93).trim() + '…' : src;
    var words = kind === 'line' ? rec.words : (Number(p.word_count) || countWords(paraText(p)));
    return {
      kind: kind, pId: p.p_id, lId: kind === 'line' ? rec.line.line_id : '',
      section: p.section, hash: hashOf(id), label: id,
      sub: p.section + ' · ' + (p.is_heading ? 'Heading' : (words + ' words')),
      excerpt: ex, score: 0
    };
  }

  function localSearchTargets(query, limit) {
    var raw = String(query || '').trim();
    if (!raw) return [];
    var lim = limit || 8;
    var out = [];
    var up = raw.replace(/^#/, '').toUpperCase();
    var mP = up.match(/^P(\d{1,4})(?:-([0-9A-F]{4,8}))?$/);
    if (mP) {
      var pn = String(parseInt(mP[1], 10)).padStart(4, '0');
      for (var i = 0; i < state.paras.length && out.length < lim; i++) {
        var p = state.paras[i];
        if (String(p.p_id).toUpperCase().indexOf('P' + pn) === 0) out.push(makeJumpResult('para', p, null));
      }
      if (out.length) return out;
    }
    var mL = up.match(/^L(\d{1,5})(?:-([0-9A-F]{4,8}))?$/);
    if (mL && state.flatLines.length) {
      var ln = String(parseInt(mL[1], 10)).padStart(5, '0');
      for (var k = 0; k < state.flatLines.length && out.length < lim; k++) {
        var rec = state.flatLines[k];
        if (String(rec.line.line_id).toUpperCase().indexOf('L' + ln) === 0) out.push(makeJumpResult('line', rec.para, rec));
      }
      if (out.length) return out;
    }
    var needle = raw.replace(/^#/, '').toLowerCase();
    if (needle.length >= 2) {
      for (var j = 0; j < state.paras.length && out.length < lim; j++) {
        var pp = state.paras[j];
        var txt = paraText(pp).toLowerCase();
        if (String(pp.p_id).toLowerCase().indexOf(needle) >= 0 || txt.indexOf(needle) >= 0) out.push(makeJumpResult('para', pp, null));
      }
    }
    return out;
  }

  function openJump() {
    if (!state.open) return;
    var el = $('wm-jump');
    var inp = $('wm-jump-input');
    if (state.jump.open) {
      if (inp) { try { inp.focus(); inp.select(); } catch (e) { /* ignore */ } }
      return;
    }
    state.jump.open = true;
    state.jump.lastFocus = doc.activeElement && doc.activeElement.focus ? doc.activeElement : null;
    if (el) { el.hidden = false; el.classList.add('is-open'); }
    if (inp) inp.value = '';
    state.jump.query = '';
    state.jump.results = [];
    state.jump.sel = 0;
    renderJumpResults();
    if (inp) { try { inp.focus({ preventScroll: true }); } catch (e2) { try { inp.focus(); } catch (e3) { /* ignore */ } } }
    // Re-focus after the overlay paints (some engines drop focus on a just-shown element).
    global.setTimeout(function () {
      if (!state.jump.open) return;
      var cur = $('wm-jump-input');
      if (cur && doc.activeElement !== cur) { try { cur.focus(); } catch (e4) { /* ignore */ } }
    }, 30);
  }

  function closeJump(restoreFocus) {
    if (!state.jump.open) return;
    state.jump.open = false;
    var el = $('wm-jump');
    if (el) { el.hidden = true; el.classList.remove('is-open'); }
    state.jump.results = [];
    state.jump.sel = 0;
    if (restoreFocus === false) { state.jump.lastFocus = null; return; }
    var lf = state.jump.lastFocus;
    state.jump.lastFocus = null;
    try {
      if (lf && lf !== doc.body && doc.contains(lf) && typeof lf.focus === 'function') lf.focus({ preventScroll: true });
      else { var sc = $('wm-reader-scroll'); if (sc) sc.focus({ preventScroll: true }); }
    } catch (e) { /* ignore */ }
  }

  function renderJumpResults() {
    var host = $('wm-jump-results');
    if (!host) return;
    var q = String(state.jump.query || '');
    var res = state.jump.results || [];
    var html = '';
    if (!q.trim()) {
      html += '<div class="wm-jump-empty">Type an ID, hash, section, chapter number, or any words from the text.</div><div class="wm-jump-quick" role="group" aria-label="Jump to section">';
      for (var s = 0; s < state.sections.length; s++) {
        var sec = state.sections[s];
        var sm = state.sectionMeta[sec] || { title: sec, paras: 0 };
        html += '<button type="button" class="wm-jump-chip' + (sec === state.section ? ' is-current' : '') + '" data-jump-sec="' + esc(sec) + '" title="' + esc(sm.title + ' · ' + sm.paras + ' paragraphs') + '">' + esc(sec) + '</button>';
      }
      html += '</div>';
      host.innerHTML = html;
      return;
    }
    if (!res.length) {
      host.innerHTML = '<div class="wm-jump-empty">No paragraph, line, section, hash, or text matches <b>“' + esc(q) + '”</b>.</div>';
      return;
    }
    var sel = clamp(Number(state.jump.sel) || 0, 0, res.length - 1);
    for (var i = 0; i < res.length; i++) {
      var r = res[i] || {};
      var kind = String(r.kind || 'para').toLowerCase();
      html += '<button type="button" class="wm-jump-item' + (i === sel ? ' is-sel' : '') + '" role="option" aria-selected="' + (i === sel ? 'true' : 'false') + '" data-jump-idx="' + i + '">' +
        '<span class="wm-jump-kind wm-kind-' + esc(kind) + '">' + esc(kind.toUpperCase()) + '</span>' +
        '<span class="wm-jump-main"><span class="wm-jump-label">' + esc(r.label || r.pId || '') + '</span><span class="wm-jump-sub">' + esc(r.sub || '') + '</span></span>' +
        '<span class="wm-jump-excerpt">' + esc(r.excerpt || '') + '</span>' +
        '</button>';
    }
    host.innerHTML = html;
  }

  function moveJumpSel(delta) {
    var res = state.jump.results || [];
    if (!res.length) return;
    var next = clamp((Number(state.jump.sel) || 0) + delta, 0, res.length - 1);
    if (next === state.jump.sel) return;
    state.jump.sel = next;
    var host = $('wm-jump-results');
    if (!host) return;
    var items = host.querySelectorAll('.wm-jump-item');
    for (var i = 0; i < items.length; i++) {
      var on = i === next;
      items[i].classList.toggle('is-sel', on);
      items[i].setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && items[i].scrollIntoView) { try { items[i].scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ } }
    }
  }

  function onJumpInput() {
    var inp = $('wm-jump-input');
    state.jump.query = inp ? String(inp.value || '') : '';
    var q = state.jump.query;
    var res = [];
    if (q.trim()) {
      var L = lib();
      if (L && typeof L.searchTargets === 'function') {
        try { res = L.searchTargets(q, state.paras, 9) || []; } catch (e) { res = []; }
      }
      if (!res.length) res = localSearchTargets(q, 9);
    }
    state.jump.results = res;
    state.jump.sel = 0;
    renderJumpResults();
  }

  function goToTarget(pid, lid) {
    var p = state.paraById[pid];
    if (!p) return false;
    var wantLine = !!(lid && state.lineIndex[lid] && state.lineIndex[lid].para.p_id === pid);
    if (wantLine && state.view !== 'line') {
      state.view = 'line';
      storageSet(VIEW_KEY, 'line');
      syncViewButtons();
    } else if (!wantLine && state.view !== 'para') {
      state.view = 'para';
      storageSet(VIEW_KEY, 'para');
      syncViewButtons();
    }
    state.section = p.section;
    renderReader();
    applyTarget(pid, wantLine ? lid : null, { scroll: true });
    drawSpine();
    return true;
  }

  function chooseJump(idx) {
    var res = state.jump.results || [];
    var r = res[idx];
    if (!r) return;
    closeJump(false);
    var ok = goToTarget(r.pId, r.kind === 'line' ? r.lId : '');
    if (ok) wmToast((r.kind === 'line' ? 'Line ' : 'Paragraph ') + (r.label || r.pId));
    var sc = $('wm-reader-scroll');
    if (sc) { try { sc.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }

  /* -------------------------------------------------------------------------- */
  /*  Book spine minimap                                                        */
  /* -------------------------------------------------------------------------- */
  function cssVarColor(name, fallback) {
    try {
      var v = global.getComputedStyle(root).getPropertyValue(name);
      v = String(v || '').trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }

  function drawSpine() {
    var canvas = $('wm-spine-canvas');
    if (!canvas || !state.paras.length) return;
    var cssW = 24;
    var cssH = Math.max(80, Math.round(canvas.clientHeight || (canvas.parentElement ? canvas.parentElement.clientHeight : 0) || 300));
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var pxW = Math.round(cssW * dpr), pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) { canvas.width = pxW; canvas.height = pxH; }
    var ctx;
    try { ctx = canvas.getContext('2d'); } catch (e) { return; }
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var gold = cssVarColor('--accent-gold', '#d4af6a');
    var ink = cssVarColor('--ink-primary', '#f5f1e8');
    var rose = cssVarColor('--accent-rose', '#fb7185');

    var padY = 8;
    var usable = Math.max(1, cssH - padY * 2);
    var total = state.paras.length;
    var railW = 6;
    var railX = Math.round((cssW - railW) / 2) - 2;
    var tickX = Math.round(cssW / 2) + 3;

    var q = readQueue();
    var queued = {};
    for (var qi = 0; qi < q.length; qi++) {
      var qp = String(q[qi].p_id || q[qi].P_ID || '');
      if (qp) queued[qp] = (queued[qp] || 0) + 1;
    }

    // faint full-height track
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = ink;
    ctx.fillRect(railX, padY, railW, usable);
    ctx.globalAlpha = 1;

    var lastSec = '';
    for (var i = 0; i < total; i++) {
      var p = state.paras[i];
      var y = padY + (i / total) * usable;
      var h = usable / total;
      if (p.section !== lastSec) {
        lastSec = p.section;
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = ink;
        ctx.fillRect(1, y, cssW - 2, 1);
      }
      ctx.globalAlpha = p.voice_protected ? 0.78 : 0.34;
      ctx.fillStyle = p.voice_protected ? gold : ink;
      ctx.fillRect(railX, y, railW, Math.max(1, h + 0.15));
    }

    // queued-command ticks (one tick per queued command, capped height)
    ctx.globalAlpha = 1;
    ctx.fillStyle = rose;
    for (var pid in queued) {
      if (!Object.prototype.hasOwnProperty.call(queued, pid)) continue;
      var idx = state.paraOrder[pid];
      if (idx == null) continue;
      var qy = padY + (idx / total) * usable;
      var qh = Math.max(2.5, (usable / total) * 1.8);
      ctx.fillRect(tickX, qy, 3.5, qh);
    }

    // current target marker
    var curIdx = state.paraId ? state.paraOrder[state.paraId] : null;
    if (curIdx == null && state.lineId && state.lineIndex[state.lineId]) curIdx = state.paraOrder[state.lineIndex[state.lineId].para.p_id];
    if (curIdx != null) {
      var cy = padY + (curIdx / total) * usable;
      var ch = Math.max(3, (usable / total) * 1.4);
      ctx.save();
      ctx.shadowColor = gold;
      ctx.shadowBlur = 7;
      ctx.fillStyle = gold;
      ctx.fillRect(railX - 4, cy, railW + 8, ch);
      ctx.restore();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.moveTo(cssW - 1, cy + ch / 2);
      ctx.lineTo(cssW - 6, cy + ch / 2 - 3);
      ctx.lineTo(cssW - 6, cy + ch / 2 + 3);
      ctx.closePath();
      ctx.fill();
    }
    state.spineGeom = { padY: padY, usable: usable, total: total };
  }

  function spineIndexFromEvent(e) {
    var canvas = $('wm-spine-canvas');
    if (!canvas) return -1;
    var rect = canvas.getBoundingClientRect();
    if (!rect.height) return -1;
    var padY = 8;
    var usable = Math.max(1, rect.height - padY * 2);
    var frac = clamp((e.clientY - rect.top - padY) / usable, 0, 0.999999);
    return Math.floor(frac * state.paras.length);
  }

  function onSpineMove(e) {
    var idx = spineIndexFromEvent(e);
    var tip = $('wm-spine-tip');
    if (idx < 0 || idx >= state.paras.length) { if (tip) tip.hidden = true; return; }
    var p = state.paras[idx];
    var q = readQueue();
    var cnt = 0;
    for (var i = 0; i < q.length; i++) if (String(q[i].p_id || q[i].P_ID || '') === p.p_id) cnt++;
    var label = p.section + ' · ' + p.p_id + (p.voice_protected ? ' · voice-locked' : '') + (cnt ? ' · ' + cnt + ' queued' : '');
    if (!tip) return;
    tip.textContent = label;
    tip.hidden = false;
    var stage = $('wm-reader-stage');
    var pr = stage ? stage.getBoundingClientRect() : null;
    var top = pr ? clamp(e.clientY - pr.top - 13, 4, Math.max(4, pr.height - 32)) : 0;
    tip.style.top = top + 'px';
  }

  function onSpineClick(e) {
    var idx = spineIndexFromEvent(e);
    if (idx < 0 || idx >= state.paras.length) return;
    var p = state.paras[idx];
    applyTarget(p.p_id, null);
    syncViewButtons();
  }

  /* -------------------------------------------------------------------------- */
  /*  Speaking ETA                                                              */
  /* -------------------------------------------------------------------------- */
  function renderEta() {
    var el = $('wm-tts-eta');
    if (!el) return;
    var rate = state.prefs.rate;
    var q = state.tts.queue || [];
    if (state.tts.playing && q.length) {
      var remWords = 0;
      for (var i = state.tts.qIdx; i < q.length; i++) remWords += countWords(q[i].text);
      var secs = estimateSeconds(remWords, rate);
      el.innerHTML = '<span class="wm-eta-main">≈ ' + esc(fmtDuration(secs)) + ' left</span><span class="wm-eta-sub">chunk ' + (state.tts.qIdx + 1) + ' / ' + q.length + ' · ' + esc(fmtRate(rate)) + '×</span>';
      return;
    }
    var ctx = state.ctx;
    var words = ctx ? Number(ctx.words) || 0 : 0;
    if (words > 0) {
      el.innerHTML = '<span class="wm-eta-main">Active target ≈ ' + esc(fmtDuration(estimateSeconds(words, rate))) + '</span><span class="wm-eta-sub">' + words.toLocaleString('en-US') + ' words at ' + esc(fmtRate(rate)) + '×</span>';
    } else {
      el.textContent = '';
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  AI Brief export, undo delete                                              */
  /* -------------------------------------------------------------------------- */
  function briefFallback(q) {
    var out = [];
    out.push('# ANTI-PHILOSOPHY — User Command Brief');
    out.push('');
    out.push('Generated: ' + new Date().toISOString());
    out.push('Commands: ' + q.length);
    out.push('');
    out.push('Rules:');
    out.push('- Voice-locked targets (voice_protected = true): only ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, COMMENT are allowed. Never rewrite raw prose.');
    out.push('- No em-dashes (U+2014), no AI clichés, no markdown bold in manuscript prose.');
    out.push('- Apply each command only to the target P_ID / L_ID / hash given.');
    out.push('');
    for (var i = 0; i < q.length; i++) {
      var c = q[i] || {};
      var id = c.id || c.Command_ID || ('CMD-' + (i + 1));
      var action = c.action || c.Action || 'COMMENT';
      var pid = c.p_id || c.P_ID || '';
      var lid = c.l_id || c.L_ID || '';
      var locked = c.voice_locked === true || c.Voice_Locked === true || String(c.voice_locked || c.Voice_Locked).toLowerCase() === 'true';
      var body = String(c.command_text || c.Command_Text || '').replace(/```/g, '`\u200b``');
      var ex = String(c.target_excerpt || c.Target_Excerpt || '').replace(/```/g, '`\u200b``');
      out.push('## ' + (i + 1) + '. ' + action + ' · ' + id);
      out.push('');
      out.push('- Target: ' + ((c.target_type || c.Target_Type) === 'LINE' ? 'LINE ' + lid + ' (L_Hash #' + (c.l_hash || c.L_Hash || hashOf(lid)) + ') / ' : '') + (pid ? 'PARA ' + pid + ' (P_Hash #' + (c.p_hash || c.P_Hash || hashOf(pid)) + ')' : 'n/a'));
      out.push('- Section: ' + (c.section || c.Section || ''));
      out.push('- Voice-locked: ' + (locked ? 'yes' : 'no'));
      out.push('- Status: ' + (c.status || c.Status || 'QUEUED'));
      out.push('');
      out.push('**Instruction:** ' + body);
      out.push('');
      if (ex.trim()) { out.push('**Target excerpt:**'); out.push(''); out.push('> ' + ex.replace(/\r?\n/g, '\n> ')); out.push(''); }
    }
    return out.join('\n').trim() + '\n';
  }

  function onAiBrief() {
    var q = readQueue();
    if (!q.length) { wmToast('Queue is empty.', true); return; }
    var md = '';
    var L = lib();
    if (L && typeof L.buildAiBrief === 'function') {
      try { md = L.buildAiBrief(q, { generatedAt: new Date().toISOString(), title: 'ANTI-PHILOSOPHY — User Command Brief' }) || ''; } catch (e) { md = ''; }
    }
    if (!md) md = briefFallback(q);
    copyPlain(md, function (ok) {
      if (ok) {
        wmToast('AI brief copied (' + q.length + ' command' + (q.length === 1 ? '' : 's') + ' · Markdown)');
      } else {
        var okDl = downloadText('anti-philosophy-ai-brief-' + stampForFile() + '.md', md, 'text/markdown;charset=utf-8');
        if (okDl) wmToast('Clipboard blocked — AI brief downloaded (.md)');
      }
    });
  }

  function fallbackQueueInsert(cmd, idx) {
    var q = fallbackQueueRead();
    var pos = clamp(Number(idx) || 0, 0, q.length);
    q.splice(pos, 0, cmd);
    fallbackQueueWrite(q);
  }

  function undoDelete() {
    var u = state.undo;
    if (!u || !u.cmd) { wmToast('Nothing to undo.', true); return; }
    state.undo = null;
    var c = u.cmd;
    var cs = cloudSync();
    var restored = false;
    if (cs && typeof cs.addUserCommand === 'function') {
      try {
        cs.addUserCommand({
          id: c.id || c.Command_ID,
          created_at: c.created_at || c.Created_At,
          target_type: c.target_type || c.Target_Type,
          section: c.section || c.Section,
          p_id: c.p_id || c.P_ID,
          p_hash: c.p_hash || c.P_Hash,
          l_id: c.l_id || c.L_ID,
          l_hash: c.l_hash || c.L_Hash,
          voice_locked: c.voice_locked !== undefined ? c.voice_locked : c.Voice_Locked,
          action: c.action || c.Action,
          command_text: c.command_text || c.Command_Text,
          target_excerpt: c.target_excerpt || c.Target_Excerpt
        });
        restored = true;
      } catch (e) { restored = false; }
    }
    if (!restored) fallbackQueueInsert(c, u.idx);
    renderQueue();
    drawSpine();
    wmToast('Command restored');
  }

  /* -------------------------------------------------------------------------- */
  /*  Open / close                                                              */
  /* -------------------------------------------------------------------------- */
  function open() {
    if (state.open) return;
    if (!state.booted) {
      if (!buildIndex()) {
        // BOOK_GRAPH is injected just after this script; retry once the page finishes bootstrapping.
        if (!state._retryOpen) {
          state._retryOpen = true;
          global.setTimeout(function () { state._retryOpen = false; open(); }, 180);
        }
        return;
      }
      loadPrefs();
      restorePosition();
      ensureDom();
      state.booted = true;

      var cs = cloudSync();
      if (cs && typeof cs.onChange === 'function') {
        cs.onChange(function (snapshot) {
          if (!state.open) return;
          var type = snapshot && snapshot.type ? String(snapshot.type) : '';
          if (/^user_command|^init|^config|^sync/.test(type)) renderQueue();
        });
      }
      var synth = getSynth();
      if (synth) {
        try {
          if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', loadVoices);
          else synth.onvoiceschanged = loadVoices;
        } catch (e) { /* ignore */ }
        loadVoices();
        global.setTimeout(loadVoices, 350);
        global.setTimeout(loadVoices, 1400);
      }
    }

    state.lastFocus = doc.activeElement && doc.activeElement.focus ? doc.activeElement : null;
    // Never let the legacy audio reader talk over Work Mode.
    try {
      if (global.AtelierTTS && typeof global.AtelierTTS.stop === 'function') global.AtelierTTS.stop();
    } catch (e2) { /* ignore */ }

    state.open = true;
    restorePosition();
    doc.body.classList.add('work-mode-open');
    if (root) {
      root.classList.add('is-open');
      root.setAttribute('aria-hidden', 'false');
    }
    renderSectionSelect();
    renderReader();
    syncViewButtons();
    updateActiveClasses({ scroll: false });
    renderToolbar();
    renderComposer();
    renderTts();
    renderQueue();

    state.cfgSig = configSignature();
    if (state.statusTimer) clearInterval(state.statusTimer);
    state.statusTimer = global.setInterval(function () {
      if (!state.open) return;
      var sig = configSignature();
      if (sig !== state.cfgSig) {
        state.cfgSig = sig;
        renderQueue();
      }
    }, 1500);

    var scroller = $('wm-reader-scroll');
    if (scroller) {
      try { scroller.focus({ preventScroll: true }); } catch (e3) { try { scroller.focus(); } catch (e4) { /* ignore */ } }
    }
    var activeEl = root ? root.querySelector(state.view === 'para' ? '.wm-para.is-active' : '.wm-line.is-active') : null;
    if (activeEl) scrollActiveIntoView(activeEl);

    try {
      if (global.StudioBus && typeof global.StudioBus.emit === 'function') {
        global.StudioBus.emit('workmode:open', { p_id: state.paraId, l_id: state.lineId, view: state.view });
      }
    } catch (e5) { /* ignore */ }
  }

  function close() {
    if (!state.open) return;
    stopTts();
    state.open = false;
    doc.body.classList.remove('work-mode-open');
    if (root) {
      root.classList.remove('is-open');
      root.setAttribute('aria-hidden', 'true');
    }
    if (state.statusTimer) { clearInterval(state.statusTimer); state.statusTimer = null; }
    var toastEl = $(TOAST_ID);
    if (toastEl) toastEl.classList.remove('is-visible');
    savePos();
    try {
      if (state.lastFocus && state.lastFocus !== doc.body && state.lastFocus.focus && doc.contains(state.lastFocus)) {
        state.lastFocus.focus({ preventScroll: true });
      } else if (doc.activeElement && typeof doc.activeElement.blur === 'function') {
        doc.activeElement.blur();
      }
    } catch (e) { /* ignore */ }
    try {
      if (global.StudioBus && typeof global.StudioBus.emit === 'function') {
        global.StudioBus.emit('workmode:close', { p_id: state.paraId, l_id: state.lineId, view: state.view });
      }
    } catch (e2) { /* ignore */ }
  }

  function toggle() {
    if (state.open) close(); else open();
  }

  /* -------------------------------------------------------------------------- */
  /*  Events                                                                    */
  /* -------------------------------------------------------------------------- */
  function isEditable(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = String(node.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (node.isContentEditable) return true;
    return !!(node.closest && node.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
  }

  function isOverlayButton(node) {
    if (!node || node.nodeType !== 1 || !root) return false;
    var el = node.closest ? node.closest('button, a[href]') : null;
    return !!(el && root.contains(el));
  }

  function bindEvents() {
    if (!root) return;

    $('wm-exit-btn').addEventListener('click', close);
    $('wm-view-para-btn').addEventListener('click', function () { setView('para'); });
    $('wm-view-line-btn').addEventListener('click', function () { setView('line'); });
    $('wm-prev-btn').addEventListener('click', function () { step(-1); });
    $('wm-next-btn').addEventListener('click', function () { step(1); });
    var bigPrev = $('wm-big-prev-btn');
    if (bigPrev) bigPrev.addEventListener('click', function () { step(-1); });
    var bigNext = $('wm-big-next-btn');
    if (bigNext) bigNext.addEventListener('click', function () { step(1); });
    var bigTts = $('wm-big-tts-btn');
    if (bigTts) bigTts.addEventListener('click', togglePlay);
    $('wm-section-select').addEventListener('change', function (e) { jumpSection(e.target.value); });
    var fsSec = $('wm-fs-section-select');
    if (fsSec) fsSec.addEventListener('change', function (e) { jumpSection(e.target.value); });

    // Header: reader text size + theme
    $('wm-font-dec-btn').addEventListener('click', function () { setReaderFont(-FONT_STEP); });
    $('wm-font-inc-btn').addEventListener('click', function () { setReaderFont(FONT_STEP); });
    $('wm-theme-btn').addEventListener('click', cycleTheme);

    // Jump palette
    $('wm-jump-btn').addEventListener('click', openJump);
    $('wm-jump-input').addEventListener('input', onJumpInput);
    $('wm-jump-results').addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var chip = t.closest('[data-jump-sec]');
      if (chip) {
        closeJump(false);
        jumpSection(chip.getAttribute('data-jump-sec'));
        var sc = $('wm-reader-scroll');
        if (sc) { try { sc.focus({ preventScroll: true }); } catch (e2) { /* ignore */ } }
        return;
      }
      var item = t.closest('[data-jump-idx]');
      if (item) chooseJump(Number(item.getAttribute('data-jump-idx')));
    });
    $('wm-jump').addEventListener('mousedown', function (e) {
      if (e.target === $('wm-jump')) closeJump(true);
    });

    // Book spine minimap
    var spineCanvas = $('wm-spine-canvas');
    if (spineCanvas) {
      spineCanvas.addEventListener('mousemove', onSpineMove);
      spineCanvas.addEventListener('mouseleave', function () { var tip = $('wm-spine-tip'); if (tip) tip.hidden = true; });
      spineCanvas.addEventListener('click', onSpineClick);
    }

    // Rail tabs
    var railTabs = root.querySelectorAll('.wm-rail-tab');
    for (var rt = 0; rt < railTabs.length; rt++) {
      railTabs[rt].addEventListener('click', function (e) {
        setRailTab(e.currentTarget.getAttribute('data-wm-rail'));
      });
    }

    var railCollapseBtn = $('wm-rail-collapse-btn');
    if (railCollapseBtn && !railCollapseBtn.__wmBound) {
      railCollapseBtn.__wmBound = true;
      try {
        if (global.localStorage && global.localStorage.getItem('wm_rail_collapsed_v1') === '1') {
          root.classList.add('is-rail-collapsed');
          railCollapseBtn.setAttribute('aria-pressed', 'true');
          railCollapseBtn.textContent = 'Show Panel';
          var initBody = root.querySelector('.wm-body');
          var initRail = root.querySelector('.wm-rail');
          if (initBody) initBody.style.setProperty('grid-template-columns', 'minmax(0, 1fr)', 'important');
          if (initRail) initRail.style.display = 'none';
        }
      } catch (_e) {}
      railCollapseBtn.addEventListener('click', function () {
        toggleRailCollapsed();
      });
    }

    var fsBtn = $('wm-fullscreen-btn');
    if (fsBtn && !fsBtn.__wmBound) {
      fsBtn.__wmBound = true;
      fsBtn.addEventListener('click', function () {
        toggleWmFullscreen();
      });
    }

    $('wm-reader').addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var endBtn = t.closest('[data-next-section]');
      if (endBtn) { jumpSection(endBtn.getAttribute('data-next-section')); return; }
      var groupRead = t.closest('[data-read-pid]');
      if (groupRead) {
        var rpid = groupRead.getAttribute('data-read-pid');
        var rp = state.paraById[rpid];
        var rlid = (state.view === 'line' && rp && rp.lines && rp.lines[0]) ? rp.lines[0].line_id : null;
        readFromHere(rpid, rlid);
        return;
      }
      var hereBtn = t.closest('.wm-read-here-btn');
      if (hereBtn) {
        var hostPara = hereBtn.closest('.wm-para');
        if (hostPara) readFromHere(hostPara.getAttribute('data-pid'), null);
        return;
      }
      var lineEl = t.closest('.wm-line');
      if (lineEl) { applyTarget(lineEl.getAttribute('data-pid'), lineEl.getAttribute('data-lid')); return; }
      var paraEl = t.closest('.wm-para');
      if (paraEl) { applyTarget(paraEl.getAttribute('data-pid'), null); return; }
      var groupEl = t.closest('.wm-group');
      if (groupEl) { applyTarget(groupEl.getAttribute('data-pid'), null); return; }
    });

    // TTS controls
    $('wm-tts-play-btn').addEventListener('click', togglePlay);
    $('wm-tts-stop-btn').addEventListener('click', function () {
      if (!state.tts.playing) return;
      stopTts();
      wmToast('Speech stopped');
    });
    $('wm-rate-dec-btn').addEventListener('click', function () { setRate(state.prefs.rate - RATE_STEP); });
    $('wm-rate-inc-btn').addEventListener('click', function () { setRate(state.prefs.rate + RATE_STEP); });
    var slider = $('wm-rate-slider');
    slider.addEventListener('input', function () {
      var ro = $('wm-rate-readout');
      if (ro) ro.textContent = fmtRate(slider.value) + '×';
    });
    slider.addEventListener('change', function () { setRate(slider.value); });
    $('wm-presets').addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.wm-preset-btn') : null;
      if (b) setRate(Number(b.getAttribute('data-rate')));
    });
    $('wm-voice-select').addEventListener('change', function (e) { setVoice(e.target.value); });

    // Composer
    $('wm-queue-btn').addEventListener('click', submitCommand);
    $('wm-action-select').addEventListener('change', function (e) { updateActionPlaceholder(e.target.value); saveDraftSoon(); });
    var cmdInput = $('wm-command-input');
    cmdInput.addEventListener('input', function () { syncTemplateActive(); saveDraftSoon(); });
    $('wm-templates').addEventListener('click', function (e) {
      var chip = e.target && e.target.closest ? e.target.closest('[data-tpl]') : null;
      if (chip) applyTemplate(chip.getAttribute('data-tpl'));
    });

    // Queue tools
    $('wm-push-btn').addEventListener('click', onPush);
    $('wm-pull-btn').addEventListener('click', onPull);
    $('wm-copy-tsv-btn').addEventListener('click', onCopyTsv);
    $('wm-csv-btn').addEventListener('click', onDownloadCsv);
    $('wm-brief-btn').addEventListener('click', onAiBrief);
    $('wm-connect-btn').addEventListener('click', openSheetSetup);
    $('wm-queue-list').addEventListener('click', function (e) {
      var del = e.target && e.target.closest ? e.target.closest('[data-wm-del]') : null;
      if (del) onDeleteCommand(del.getAttribute('data-wm-del'));
    });

    // Refresh status when returning to the tab (CloudSync modal may have changed the config).
    global.addEventListener('focus', function () {
      if (!state.open) return;
      var sig = configSignature();
      if (sig !== state.cfgSig) { state.cfgSig = sig; renderQueue(); }
    });
  }

  function onKeyDown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    var key = e.key || '';
    var low = key.toLowerCase();
    var target = (e.target && e.target.nodeType === 1) ? e.target : doc.activeElement;

    if (!state.open) {
      if (e.ctrlKey || e.metaKey) return;
      if (isEditable(target) || isEditable(doc.activeElement)) return;
      if (!(low === 'w' || e.code === 'KeyW')) return;
      if (e.altKey || !e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        open();
      }
      return;
    }

    // Work Mode is open: it owns the keyboard, except while the CloudSync modal is stacked above it.
    if (doc.getElementById('ap-v28-cloud-sync-modal')) return;
    // Ctrl/Cmd+S: Backup ALL manuscript edits straight to the connected Google Sheet
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (low === 's' || e.code === 'KeyS')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.backupEditsToSheet === 'function') {
        global.WorkModeLab.backupEditsToSheet();
      }
      return;
    }
    if (key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (target && target.classList && target.classList.contains('wml-inline-editor')) {
        if (global.WorkModeLab && typeof global.WorkModeLab.finishInlineEdit === 'function') {
          global.WorkModeLab.finishInlineEdit(false);
        }
        return;
      }
      if (state.jump.open) {
        closeJump(true);
        return;
      }
      var wmcEl = doc.getElementById('wmc-root');
      if (wmcEl && wmcEl.classList.contains('is-open') && global.WorkModeComposer && typeof global.WorkModeComposer.close === 'function') {
        global.WorkModeComposer.close();
        return;
      }
      var wmRootFs = doc.getElementById('work-mode');
      if (wmRootFs && wmRootFs.classList.contains('is-wm-fullscreen')) {
        toggleWmFullscreen(false);
        return;
      }
      // Work Mode is now the standalone app — never exit to the removed outer shell.
      return;
    }

    if (isEditable(target)) {
      if (state.jump.open && target && target.id === 'wm-jump-input') {
        if (key === 'ArrowDown') {
          e.preventDefault();
          e.stopImmediatePropagation();
          moveJumpSel(1);
          return;
        }
        if (key === 'ArrowUp') {
          e.preventDefault();
          e.stopImmediatePropagation();
          moveJumpSel(-1);
          return;
        }
        if (key === 'Enter') {
          e.preventDefault();
          e.stopImmediatePropagation();
          var jres = state.jump.results || [];
          if (jres.length) {
            chooseJump(clamp(Number(state.jump.sel) || 0, 0, jres.length - 1));
          }
          return;
        }
      }
      // Cmd/Ctrl+K would otherwise open the legacy Spotlight palette on top of Work Mode.
      if ((e.ctrlKey || e.metaKey) && low === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 'Enter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        submitCommand();
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) {
      // Allow normal browser shortcuts (DevTools, reload, copy, zoom, tab switch).
      // Only swallow Cmd/Ctrl+K so legacy Spotlight doesn't pop over Work Mode.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && low === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      return;
    }

    if (isOverlayButton(target) && (key === 'Enter' || key === ' ' || e.code === 'Space')) return;

    if (key === ' ' || e.code === 'Space' || low === 'r') {
      e.preventDefault();
      e.stopImmediatePropagation();
      togglePlay();
      return;
    }
    if (key === 'ArrowLeft' || low === 'k' || low === 'p') {
      e.preventDefault();
      e.stopImmediatePropagation();
      step(-1);
      return;
    }
    if (key === 'ArrowRight' || low === 'j' || low === 'n') {
      e.preventDefault();
      e.stopImmediatePropagation();
      step(1);
      return;
    }
    if (key === '[') {
      e.preventDefault();
      e.stopImmediatePropagation();
      setRate(state.prefs.rate - RATE_KEY_STEP);
      wmToast('Speed: ' + fmtRate(state.prefs.rate) + '×');
      return;
    }
    if (key === ']') {
      e.preventDefault();
      e.stopImmediatePropagation();
      setRate(state.prefs.rate + RATE_KEY_STEP);
      wmToast('Speed: ' + fmtRate(state.prefs.rate) + '×');
      return;
    }
    if (low === 'x') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (state.tts.playing) {
        stopTts();
        wmToast('Speech stopped');
      }
      return;
    }
    if (key === 'Tab' || /^F\d+$/.test(key)) return;

    // Prabhat Forensic Voice-DNA (~20% calibration pass): Shift+, (<)
    if (e.shiftKey && (key === '<' || key === ',' || e.code === 'Comma')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.quickMyVoice === 'function') {
        global.WorkModeLab.quickMyVoice();
      }
      return;
    }
    // Sovereign Finitude Philosophy Override: Shift+. (>)
    if (e.shiftKey && (key === '>' || key === '.' || e.code === 'Period')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.quickSovereign === 'function') {
        global.WorkModeLab.quickSovereign();
      }
      return;
    }
    // Variation Forge & Restore Default: Shift+/ (?), or F to generate; Shift+F opens drawer; D restores original
    if (e.shiftKey && (key === '?' || key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.quickVariation === 'function') {
        global.WorkModeLab.quickVariation();
      }
      return;
    }
    if (low === 'f' && e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.open === 'function') {
        global.WorkModeLab.open('variety');
      }
      return;
    }
    if (low === 'f' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.quickVariation === 'function') {
        global.WorkModeLab.quickVariation();
      }
      return;
    }
    if (low === 'd' && !e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.restoreDefault === 'function') {
        global.WorkModeLab.restoreDefault();
      }
      return;
    }

    // New Work Mode hotkeys: Jump palette, Compose, Queue, Theme
    if (low === 'g' || (key === '/' && !e.shiftKey)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openJump();
      return;
    }
    if (low === 'c') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeComposer && typeof global.WorkModeComposer.open === 'function') {
        setTimeout(function () { global.WorkModeComposer.open(); }, 0);
      } else {
        focusComposer();
      }
      return;
    }
    if (low === 's' || key === '\\') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleRailCollapsed();
      return;
    }
    if (low === 'z') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleWmFullscreen();
      return;
    }
    if (low === 'q') {
      e.preventDefault();
      e.stopImmediatePropagation();
      setRailTab('queue');
      return;
    }
    if (low === 't') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cycleTheme();
      return;
    }

    // Swallow everything else so legacy global hotkeys never leak through behind the overlay.
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  function toggleRailCollapsed(force) {
    var rootEl = ensureDom() || root || $(OVERLAY_ID);
    if (!rootEl) return;
    var next = typeof force === 'boolean' ? force : !rootEl.classList.contains('is-rail-collapsed');
    rootEl.classList.toggle('is-rail-collapsed', next);
    var bodyEl = rootEl.querySelector('.wm-body');
    var railEl = rootEl.querySelector('.wm-rail');
    var resizerEl = doc.getElementById('wmp-rail-resizer');
    var hideRail = next || rootEl.classList.contains('is-wm-fullscreen');
    if (bodyEl) {
      if (hideRail) bodyEl.style.setProperty('grid-template-columns', 'minmax(0, 1fr)', 'important');
      else bodyEl.style.removeProperty('grid-template-columns');
    }
    if (railEl) railEl.style.display = hideRail ? 'none' : '';
    if (resizerEl) resizerEl.style.display = hideRail ? 'none' : '';
    var btn = $('wm-rail-collapse-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      btn.textContent = next ? 'Show Panel' : 'Hide Panel';
    }
    try {
      if (global.localStorage) global.localStorage.setItem('wm_rail_collapsed_v1', next ? '1' : '0');
    } catch (_e) {}
    wmToast(next ? 'Panel hidden (S to show)' : 'Panel shown');
  }

  function toggleWmFullscreen(force) {
    var rootEl = ensureDom() || root || $(OVERLAY_ID);
    if (!rootEl) return;
    var next = typeof force === 'boolean' ? force : !rootEl.classList.contains('is-wm-fullscreen');
    rootEl.classList.toggle('is-wm-fullscreen', next);
    var bodyEl = rootEl.querySelector('.wm-body');
    var railEl = rootEl.querySelector('.wm-rail');
    var resizerEl = doc.getElementById('wmp-rail-resizer');
    var hideRail = next || rootEl.classList.contains('is-rail-collapsed');
    if (bodyEl) {
      if (hideRail) bodyEl.style.setProperty('grid-template-columns', 'minmax(0, 1fr)', 'important');
      else bodyEl.style.removeProperty('grid-template-columns');
    }
    if (railEl) railEl.style.display = hideRail ? 'none' : '';
    if (resizerEl) resizerEl.style.display = hideRail ? 'none' : '';
    var btn = $('wm-fullscreen-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      btn.textContent = next ? 'Exit Full' : 'Full Screen';
    }
    try {
      if (next && doc.documentElement && doc.documentElement.requestFullscreen && !doc.fullscreenElement) {
        doc.documentElement.requestFullscreen().catch(function () {});
      } else if (!next && doc.fullscreenElement && doc.exitFullscreen) {
        doc.exitFullscreen().catch(function () {});
      }
    } catch (_e) {}
    wmToast(next ? 'Full-Screen Focus ON (Z or Esc to exit)' : 'Full-Screen Focus OFF');
  }

  function bindLaunchButton() {
    var btn = $('wm-launch-btn');
    if (btn && !btn.__wmBound) {
      btn.__wmBound = true;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        open();
      });
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Expose + init                                                             */
  /* -------------------------------------------------------------------------- */
  global.addEventListener('keydown', onKeyDown, true);

  function init() {
    bindLaunchButton();
    // The button is static in the built HTML; retry briefly in case the script loads first.
    if (!document.getElementById('wm-launch-btn')) {
      var tries = 0;
      var timer = global.setInterval(function () {
        tries++;
        bindLaunchButton();
        if (document.getElementById('wm-launch-btn') || tries > 20) global.clearInterval(timer);
      }, 150);
    }
    // Always open Work Mode immediately (the old multi-tab outer shell has been removed).
    global.setTimeout(function () {
      if (typeof open === 'function' && !state.open) {
        try { open(); } catch (e) { /* wait for graph */ }
      }
    }, 60);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();

  global.WorkMode = {
    open: open,
    close: close,
    toggle: toggle,
    selectPara: selectPara,
    stopTts: stopTts,
    isOpen: function () { return state.open; },
    version: '1.0'
  };
})(window);
