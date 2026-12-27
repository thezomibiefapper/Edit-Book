/* ============================================================================
 * ANTI-PHILOSOPHY v8.0 - Work Mode Live Inline Rewriter & A/B Audio Compare
 * Exposes: window.WorkModeInlineStudio
 *
 * Non-destructive, 100% offline vanilla JS IIFE attached to #work-mode.
 * Zero mutation of window.BOOK_GRAPH or raw manuscript prose.
 * Output-only window.speechSynthesis for A/B audio comparison (0 input APIs).
 *
 * Storage key (localStorage): ap_wm_drafts_v8
 *
 * Public API:
 *   openEditor(pid), closeEditor(), toggleEditor(pid)
 *   computeLiveTelemetry(text, origText)
 *   buildWordDiff(beforeText, afterText)
 *   saveDraft(pid, slot, text, opts), getDraft(pid), getAllDrafts()
 *   importDrafts(obj, opts), deleteDraft(pid)
 *   promoteToQueue(pid, slot)
 *   playAudioCompare(origText, revText), stopAudioCompare()
 *   getCurrentRate(), isVoiceLocked(paraOrPid), maxBreathSpan(text)
 *   storageKey, version
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document || null;

  /* -------------------------------------------------------------------------- */
  /*  Constants                                                                 */
  /* -------------------------------------------------------------------------- */
  var VERSION = '8.0';
  var STORAGE_KEY = 'ap_wm_drafts_v8';
  var FALLBACK_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var STYLE_ID = 'wmis-styles';
  var WORKBENCH_ID = 'wm-inline-workbench';
  var NAV_BTN_ID = 'wm-inline-edit-nav-btn';
  var TOAST_ID = 'wmis-toast';
  var DEBOUNCE_MS = 180;
  var AB_PAUSE_MS = 600;
  var CHOKE_SPAN_THRESHOLD = 24;
  var RATE_MIN = 0.5;
  var RATE_MAX = 6.0;
  var DEFAULT_RATE = 6.0;
  var SLOTS = ['A', 'B', 'C'];

  var LOCKED_SECTIONS = {
    AN: 1,
    INTRO: 1,
    CH01: 1,
    CH02: 1,
    CH03: 1,
    CH04: 1,
    CH05: 1
  };

  /* -------------------------------------------------------------------------- */
  /*  State                                                                     */
  /* -------------------------------------------------------------------------- */
  var state = {
    booted: false,
    wmRoot: null,
    wmObserver: null,
    bodyObserver: null,
    syncScheduled: false,
    keyBound: false,
    drafts: null,
    open: false,
    activePid: '',
    activePara: null,
    activeSlot: 'A',
    viewTab: 'edit', // 'edit' | 'diff' | 'orig'
    lockedMode: 'ENDNOTE_ADD', // 'ENDNOTE_ADD' | 'FRAME_APPEND'
    draftText: '',
    debounceTimer: null,
    toastTimer: null,
    audio: {
      active: false,
      token: 0,
      phase: '',
      timer: null
    }
  };

  /* -------------------------------------------------------------------------- */
  /*  Utilities                                                                 */
  /* -------------------------------------------------------------------------- */
  function clamp(n, lo, hi) {
    var v = Number(n);
    if (!isFinite(v)) v = lo;
    return Math.max(lo, Math.min(hi, v));
  }

  function normSpace(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/\s+/g, ' ')
      .trim();
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function countWords(text) {
    var t = normSpace(text);
    return t ? t.split(' ').length : 0;
  }

  function hashOf(id) {
    var s = String(id || '');
    var i = s.lastIndexOf('-');
    return i > -1 ? s.slice(i + 1) : s;
  }

  function storageGet(k) {
    try {
      return global.localStorage ? global.localStorage.getItem(k) : null;
    } catch (e) {
      return null;
    }
  }

  function storageSet(k, v) {
    try {
      if (global.localStorage) global.localStorage.setItem(k, v);
      return true;
    } catch (e) {
      return false;
    }
  }

  function cloneObj(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return obj;
    }
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function genCmdId() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    var stamp = String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    var rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'UCMD-' + stamp + '-' + rnd;
  }

  function paraTextFromObj(p) {
    if (!p) return '';
    if (Array.isArray(p.lines) && p.lines.length) {
      var parts = [];
      for (var i = 0; i < p.lines.length; i++) {
        var ln = p.lines[i];
        var t = typeof ln === 'string' ? ln : (ln && ln.text ? ln.text : '');
        t = normSpace(t);
        if (t) parts.push(t);
      }
      if (parts.length) return parts.join(' ');
    }
    return normSpace(p.text || '');
  }

  function sectionOf(para, pid) {
    if (para && (para.section || para.section_id)) {
      return String(para.section || para.section_id).toUpperCase();
    }
    var m = String(pid || '').match(/^([A-Z0-9]+)/i);
    return m ? m[1].toUpperCase() : '';
  }

  function findPara(pid) {
    if (!pid) return null;
    var bg = global.BOOK_GRAPH;
    if (!bg || !Array.isArray(bg.paragraphs)) return null;
    var target = String(pid);
    for (var i = 0; i < bg.paragraphs.length; i++) {
      var p = bg.paragraphs[i];
      if (p && (String(p.p_id || '') === target || String(p.id || '') === target)) {
        return p;
      }
    }
    return null;
  }

  function isVoiceLocked(paraOrPid) {
    var p = (paraOrPid && typeof paraOrPid === 'object') ? paraOrPid : findPara(paraOrPid);
    var pid = (paraOrPid && typeof paraOrPid === 'string') ? paraOrPid : (p ? (p.p_id || p.id || '') : '');
    if (p) {
      if (typeof p.voice_protected === 'boolean') return p.voice_protected;
      if (typeof p.voice_locked === 'boolean') return p.voice_locked;
    }
    var sec = sectionOf(p, pid);
    if (sec && LOCKED_SECTIONS[sec]) return true;
    return false;
  }

  function isWorkModeOpen() {
    if (global.WorkMode && typeof global.WorkMode.isOpen === 'function') {
      try { return !!global.WorkMode.isOpen(); } catch (e) { /* fall through */ }
    }
    if (!doc) return false;
    var wm = doc.getElementById('work-mode');
    if (!wm) return false;
    if (wm.hidden || wm.getAttribute('aria-hidden') === 'true') return false;
    if (wm.classList && (wm.classList.contains('is-open') || wm.classList.contains('open'))) return true;
    var cs = global.getComputedStyle ? global.getComputedStyle(wm) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return wm.offsetParent !== null;
  }

  function isTypingTarget(el) {
    if (!el || !el.tagName) return false;
    var tag = String(el.tagName).toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute) {
      var ce = el.getAttribute('contenteditable');
      if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
    }
    return false;
  }

  function getCurrentRate() {
    if (doc) {
      var slider = doc.getElementById('wm-rate-slider');
      if (slider && slider.value !== '') {
        var sv = Number(slider.value);
        if (isFinite(sv) && sv > 0) return clamp(sv, RATE_MIN, RATE_MAX);
      }
      var ro = doc.getElementById('wm-rate-readout');
      if (ro && ro.textContent) {
        var rv = parseFloat(String(ro.textContent).replace(/[^\d.]/g, ''));
        if (isFinite(rv) && rv > 0) return clamp(rv, RATE_MIN, RATE_MAX);
      }
    }
    try {
      var raw = storageGet('ap_wm_tts_v1');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && isFinite(Number(parsed.rate)) && Number(parsed.rate) > 0) {
          return clamp(Number(parsed.rate), RATE_MIN, RATE_MAX);
        }
      }
    } catch (e) { /* ignore */ }
    return DEFAULT_RATE;
  }

  function showToast(msg, kind) {
    if (!doc) return;
    var host = state.wmRoot || doc.getElementById('work-mode') || doc.body;
    if (!host) return;
    var el = doc.getElementById(TOAST_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wmis-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      host.appendChild(el);
    }
    el.className = 'wmis-toast is-open' + (kind ? ' is-' + kind : '');
    el.textContent = String(msg || '');
    if (state.toastTimer) global.clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      if (el) el.classList.remove('is-open');
    }, 3000);
  }

  /* -------------------------------------------------------------------------- */
  /*  Breath Span & Live Telemetry                                              */
  /* -------------------------------------------------------------------------- */
  function maxBreathSpan(text) {
    var clean = normSpace(text);
    if (!clean) return { words: 0, clause: '', choke: false };
    var parts = clean.split(/[.!?;:\u2014\u2026]+|,\s+(?:and|but|or|yet|so|which|while|because|though|although)\s+/i);
    var maxW = 0;
    var maxClause = '';
    for (var i = 0; i < parts.length; i++) {
      var seg = normSpace(parts[i]);
      if (!seg) continue;
      var w = countWords(seg);
      if (w > maxW) {
        maxW = w;
        maxClause = seg;
      }
    }
    return {
      words: maxW,
      clause: maxClause,
      choke: maxW >= CHOKE_SPAN_THRESHOLD
    };
  }

  function fallbackSlopScore(text) {
    var s = normSpace(text).toLowerCase();
    if (!s) return 0;
    var tells = [
      'delve', 'tapestry', 'testament', 'quietly', 'unmistakably', 'visceral',
      'insidious', 'unflinching', 'seamlessly', 'paradigm', 'multifaceted',
      'underscore', 'beneath the surface', 'quiet tragedy', 'feature, not a bug',
      'profoundly', 'relentless', 'elevate', 'transformative', 'unpack',
      'interplay', 'resonate', 'blueprint', 'myriad', 'plethora', 'pivotal',
      'moreover', 'furthermore', 'nevertheless', 'ultimately', 'in essence'
    ];
    var hits = 0;
    for (var i = 0; i < tells.length; i++) {
      if (s.indexOf(tells[i]) !== -1) hits += 1;
    }
    var emDashes = (String(text || '').match(/\u2014|--/g) || []).length;
    return clamp(Math.round(hits * 12 + emDashes * 8), 0, 100);
  }

  function fallbackVoiceMatch(text) {
    var words = countWords(text);
    if (!words) return 0;
    var sents = normSpace(text).split(/[.!?]+/).filter(function (x) { return x.trim().length > 0; });
    var mean = sents.length ? words / sents.length : words;
    var dist = Math.abs(mean - 14.5) * 2.5;
    var hasContraction = /\b(?:don't|can't|won't|isn't|aren't|doesn't|didn't|it's|that's|you're|we're|they're)\b/i.test(text) ? 6 : 0;
    return clamp(Math.round(78 - dist + hasContraction), 0, 100);
  }

  function safeSlopScore(text) {
    var lab = global.WorkModeLab;
    if (lab && typeof lab.getSlopScore === 'function') {
      try {
        var v = lab.getSlopScore(text);
        if (isFinite(Number(v))) return clamp(Math.round(Number(v)), 0, 100);
      } catch (e) { /* fallback below */ }
    }
    return fallbackSlopScore(text);
  }

  function safeVoiceScore(text) {
    var lab = global.WorkModeLab;
    if (lab && typeof lab.scoreVoiceMatch === 'function') {
      try {
        var vm = lab.scoreVoiceMatch(text);
        if (typeof vm === 'number' && isFinite(vm)) {
          return clamp(Math.round(vm <= 1 && vm > 0 ? vm * 100 : vm), 0, 100);
        }
        if (vm && typeof vm.score === 'number' && isFinite(vm.score)) {
          return clamp(Math.round(vm.score <= 1 && vm.score > 0 ? vm.score * 100 : vm.score), 0, 100);
        }
      } catch (e) { /* fallback below */ }
    }
    return fallbackVoiceMatch(text);
  }

  function computeLiveTelemetry(text, origText) {
    var rev = String(text === null || text === undefined ? '' : text);
    var orig = String(origText === null || origText === undefined ? '' : origText);
    var wordsBefore = countWords(orig);
    var wordsAfter = countWords(rev);
    var slopBefore = wordsBefore ? safeSlopScore(orig) : 0;
    var slopAfter = wordsAfter ? safeSlopScore(rev) : 0;
    var voiceBefore = wordsBefore ? safeVoiceScore(orig) : 0;
    var voiceAfter = wordsAfter ? safeVoiceScore(rev) : 0;
    var breath = maxBreathSpan(rev);

    return {
      slopBefore: slopBefore,
      slopAfter: slopAfter,
      slopDelta: slopAfter - slopBefore,
      voiceBefore: voiceBefore,
      voiceAfter: voiceAfter,
      voiceDelta: voiceAfter - voiceBefore,
      wordsBefore: wordsBefore,
      wordsAfter: wordsAfter,
      wordDelta: wordsAfter - wordsBefore,
      maxBreathWords: breath.words,
      chokeFlag: breath.choke,
      chokeThreshold: CHOKE_SPAN_THRESHOLD,
      chokeClause: breath.clause
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  Word-Level LCS Diff (delegates to WorkModeLab when available)             */
  /* -------------------------------------------------------------------------- */
  function buildWordDiff(beforeText, afterText) {
    var lab = global.WorkModeLab;
    if (lab && typeof lab.buildWordDiff === 'function') {
      try {
        var delegated = lab.buildWordDiff(beforeText, afterText);
        if (Array.isArray(delegated)) return delegated;
      } catch (e) { /* fallback below */ }
    }
    var a = normSpace(beforeText).split(' ').filter(Boolean);
    var b = normSpace(afterText).split(' ').filter(Boolean);
    if (!a.length && !b.length) return [];

    // Fast prefix/suffix fallback for very long paragraphs
    if (a.length * b.length > 26000) {
      var p = 0;
      while (p < a.length && p < b.length && a[p] === b[p]) p++;
      var sa = a.length - 1;
      var sb = b.length - 1;
      while (sa >= p && sb >= p && a[sa] === b[sb]) { sa--; sb--; }
      var outF = [];
      for (var fi = 0; fi < p; fi++) outF.push({ op: 'eq', text: a[fi] });
      for (var di = p; di <= sa; di++) outF.push({ op: 'del', text: a[di] });
      for (var ii = p; ii <= sb; ii++) outF.push({ op: 'ins', text: b[ii] });
      for (var ti = sa + 1; ti < a.length; ti++) outF.push({ op: 'eq', text: a[ti] });
      return outF;
    }

    var m = a.length;
    var n = b.length;
    var dp = new Array(m + 1);
    var i, j;
    for (i = 0; i <= m; i++) {
      dp[i] = new Array(n + 1);
      for (j = 0; j <= n; j++) dp[i][j] = 0;
    }
    for (i = m - 1; i >= 0; i--) {
      for (j = n - 1; j >= 0; j--) {
        if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
    var ops = [];
    i = 0;
    j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        ops.push({ op: 'eq', text: a[i] });
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ op: 'del', text: a[i] });
        i++;
      } else {
        ops.push({ op: 'ins', text: b[j] });
        j++;
      }
    }
    while (i < m) ops.push({ op: 'del', text: a[i++] });
    while (j < n) ops.push({ op: 'ins', text: b[j++] });
    return ops;
  }

  function renderDiffHtml(beforeText, afterText) {
    var ops = buildWordDiff(beforeText, afterText);
    if (!ops.length) return '<span class="wmis-diff-empty">No differences to display.</span>';
    var parts = [];
    for (var i = 0; i < ops.length; i++) {
      var item = ops[i];
      if (item.op === 'del') {
        parts.push('<del class="wmis-del">' + esc(item.text) + '</del>');
      } else if (item.op === 'ins') {
        parts.push('<ins class="wmis-ins">' + esc(item.text) + '</ins>');
      } else {
        parts.push('<span class="wmis-eq">' + esc(item.text) + '</span>');
      }
    }
    return parts.join(' ');
  }

  /* -------------------------------------------------------------------------- */
  /*  Draft Storage (ap_wm_drafts_v8)                                           */
  /* -------------------------------------------------------------------------- */
  function loadDrafts() {
    if (state.drafts && typeof state.drafts === 'object') return state.drafts;
    var map = {};
    var raw = storageGet(STORAGE_KEY);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          map = parsed;
        }
      } catch (e) {
        map = {};
      }
    }
    state.drafts = map;
    return map;
  }

  function persistDrafts() {
    var map = loadDrafts();
    return storageSet(STORAGE_KEY, JSON.stringify(map));
  }

  function ensureDraftRecord(pid, para) {
    var map = loadDrafts();
    var p = para || findPara(pid);
    var sec = sectionOf(p, pid);
    var locked = isVoiceLocked(p || pid);
    var orig = paraTextFromObj(p);
    if (!map[pid] || typeof map[pid] !== 'object') {
      map[pid] = {
        p_id: pid,
        section: sec,
        voice_locked: locked,
        mode: locked ? 'ENDNOTE_ADD' : 'INLINE_REWRITE',
        original: orig,
        activeSlot: 'A',
        snapshots: {},
        promotedAt: '',
        promotedAction: '',
        updatedAt: nowIso()
      };
    } else {
      if (!map[pid].original && orig) map[pid].original = orig;
      if (!map[pid].section && sec) map[pid].section = sec;
      map[pid].voice_locked = locked;
      if (!map[pid].snapshots || typeof map[pid].snapshots !== 'object') map[pid].snapshots = {};
      if (!map[pid].activeSlot || SLOTS.indexOf(map[pid].activeSlot) === -1) map[pid].activeSlot = 'A';
      if (locked && map[pid].mode === 'INLINE_REWRITE') map[pid].mode = 'ENDNOTE_ADD';
    }
    return map[pid];
  }

  function saveDraft(pid, slot, text, opts) {
    if (!pid) return null;
    opts = opts || {};
    var slotKey = SLOTS.indexOf(String(slot || '').toUpperCase()) !== -1 ? String(slot).toUpperCase() : 'A';
    var para = opts.para || findPara(pid);
    var rec = ensureDraftRecord(pid, para);
    if (typeof opts.original === 'string' && opts.original.trim()) {
      rec.original = normSpace(opts.original);
    }
    var locked = rec.voice_locked;
    var mode = opts.mode || (locked ? (state.lockedMode === 'FRAME_APPEND' ? 'FRAME_APPEND' : 'ENDNOTE_ADD') : 'INLINE_REWRITE');
    if (locked && mode === 'INLINE_REWRITE') mode = 'ENDNOTE_ADD';
    rec.mode = mode;
    rec.activeSlot = slotKey;
    var body = String(text === null || text === undefined ? '' : text);
    var tele = computeLiveTelemetry(body, locked ? '' : rec.original);
    rec.snapshots[slotKey] = {
      text: body,
      label: opts.label || ('Draft ' + slotKey),
      mode: mode,
      savedAt: nowIso(),
      telemetry: tele
    };
    rec.updatedAt = nowIso();
    persistDrafts();
    refreshDraftBadges();
    return cloneObj(rec);
  }

  function getDraft(pid) {
    if (!pid) return null;
    var map = loadDrafts();
    return map[pid] ? cloneObj(map[pid]) : null;
  }

  function getAllDrafts() {
    return cloneObj(loadDrafts());
  }

  function deleteDraft(pid) {
    if (!pid) return false;
    var map = loadDrafts();
    if (!map[pid]) return false;
    delete map[pid];
    persistDrafts();
    refreshDraftBadges();
    return true;
  }

  function importDrafts(obj, opts) {
    opts = opts || {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { ok: false, imported: 0, error: 'Invalid drafts object' };
    }
    var merge = opts.merge !== false;
    var next = merge ? loadDrafts() : {};
    var keys = Object.keys(obj);
    var count = 0;
    for (var i = 0; i < keys.length; i++) {
      var pid = keys[i];
      var incoming = obj[pid];
      if (!pid || !incoming || typeof incoming !== 'object') continue;
      var snaps = (incoming.snapshots && typeof incoming.snapshots === 'object') ? cloneObj(incoming.snapshots) : {};
      var p = findPara(pid);
      var locked = typeof incoming.voice_locked === 'boolean' ? incoming.voice_locked : isVoiceLocked(p || pid);
      var mode = incoming.mode || (locked ? 'ENDNOTE_ADD' : 'INLINE_REWRITE');
      if (locked && mode === 'INLINE_REWRITE') mode = 'ENDNOTE_ADD';
      next[pid] = {
        p_id: pid,
        section: incoming.section || sectionOf(p, pid),
        voice_locked: locked,
        mode: mode,
        original: typeof incoming.original === 'string' ? incoming.original : paraTextFromObj(p),
        activeSlot: SLOTS.indexOf(String(incoming.activeSlot || '').toUpperCase()) !== -1 ? String(incoming.activeSlot).toUpperCase() : 'A',
        snapshots: snaps,
        promotedAt: incoming.promotedAt || '',
        promotedAction: incoming.promotedAction || '',
        updatedAt: incoming.updatedAt || nowIso()
      };
      count += 1;
    }
    state.drafts = next;
    persistDrafts();
    refreshDraftBadges();
    return { ok: true, imported: count, total: Object.keys(next).length };
  }

  function hasSavedSnapshot(pid) {
    var map = loadDrafts();
    var rec = map[pid];
    if (!rec || !rec.snapshots) return false;
    for (var i = 0; i < SLOTS.length; i++) {
      var s = rec.snapshots[SLOTS[i]];
      if (s && typeof s.text === 'string' && s.text.trim().length > 0) return true;
    }
    return false;
  }

  /* -------------------------------------------------------------------------- */
  /*  A/B Audio Compare (output-only window.speechSynthesis)                    */
  /* -------------------------------------------------------------------------- */
  function getSynth() {
    try { return global.speechSynthesis || null; } catch (e) { return null; }
  }

  function updateAudioButton() {
    if (!doc) return;
    var btn = doc.getElementById('wmis-audio-ab-btn');
    if (!btn) return;
    if (state.audio.active) {
      btn.textContent = '\u23F9 Stop' + (state.audio.phase ? ' (' + state.audio.phase + ')' : '');
      btn.classList.add('is-playing');
    } else {
      btn.textContent = '\uD83D\uDD0A Hear A\u2192B';
      btn.classList.remove('is-playing');
    }
  }

  function stopAudioCompare() {
    state.audio.token += 1;
    state.audio.active = false;
    state.audio.phase = '';
    if (state.audio.timer) {
      global.clearTimeout(state.audio.timer);
      state.audio.timer = null;
    }
    var synth = getSynth();
    if (synth) {
      try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }
      try { synth.cancel(); } catch (e2) { /* ignore */ }
    }
    updateAudioButton();
  }

  function speakUtterance(text, rate, token, onDone) {
    var synth = getSynth();
    if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') {
      onDone('unsupported');
      return;
    }
    var utt = new global.SpeechSynthesisUtterance(String(text || ''));
    utt.rate = clamp(rate, RATE_MIN, RATE_MAX);
    var finished = false;
    var finish = function (reason) {
      if (finished) return;
      finished = true;
      if (token === state.audio.token) onDone(reason);
    };
    utt.onend = function () { finish('end'); };
    utt.onerror = function () { finish('error'); };
    try {
      synth.speak(utt);
    } catch (e) {
      finish('error');
    }
  }

  function playAudioCompare(origText, revText) {
    if (state.audio.active) {
      stopAudioCompare();
      return false;
    }
    var synth = getSynth();
    if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') {
      showToast('Speech synthesis is unavailable in this browser.', 'warn');
      return false;
    }
    var aText = normSpace(origText);
    var bText = normSpace(revText);
    if (!aText && !bText) {
      showToast('Nothing to compare.', 'warn');
      return false;
    }

    stopAudioCompare();
    var myToken = state.audio.token + 1;
    state.audio.token = myToken;
    state.audio.active = true;
    state.audio.phase = 'Original';
    var rate = getCurrentRate();
    updateAudioButton();

    speakUtterance('Original. ' + (aText || 'Empty.'), rate, myToken, function () {
      if (myToken !== state.audio.token) return;
      state.audio.phase = 'Pause';
      updateAudioButton();
      state.audio.timer = global.setTimeout(function () {
        state.audio.timer = null;
        if (myToken !== state.audio.token) return;
        state.audio.phase = 'Revised';
        updateAudioButton();
        speakUtterance('Revised. ' + (bText || 'Empty.'), rate, myToken, function () {
          if (myToken !== state.audio.token) return;
          state.audio.active = false;
          state.audio.phase = '';
          updateAudioButton();
        });
      }, AB_PAUSE_MS);
    });
    return true;
  }

  /* -------------------------------------------------------------------------- */
  /*  Seed Helpers (Voice Boost & De-LLM Surgical)                              */
  /* -------------------------------------------------------------------------- */
  function seedFromVoiceBoost() {
    if (!state.activePid) return;
    var rec = ensureDraftRecord(state.activePid, state.activePara);
    if (rec.voice_locked) {
      showToast('\uD83D\uDD12 Voice-locked: prose cannot be overwritten. Use Endnote / Frame-Append.', 'warn');
      return;
    }
    var lab = global.WorkModeLab;
    if (!lab || typeof lab.boostVoice !== 'function') {
      showToast('WorkModeLab.boostVoice is not available.', 'warn');
      return;
    }
    var res = lab.boostVoice(state.draftText || rec.original);
    if (!res || !res.text) {
      showToast('No Voice Boost suggestion returned.', 'warn');
      return;
    }
    state.draftText = res.text;
    state.viewTab = 'edit';
    saveDraft(state.activePid, state.activeSlot, state.draftText, { label: 'Voice Boost (' + state.activeSlot + ')' });
    renderWorkbench();
    showToast('\uD83E\uDDEC Seeded Draft ' + state.activeSlot + ' from Voice Boost.', 'ok');
  }

  function seedFromDeLlmSurgical() {
    if (!state.activePid) return;
    var rec = ensureDraftRecord(state.activePid, state.activePara);
    if (rec.voice_locked) {
      showToast('\uD83D\uDD12 Voice-locked: prose cannot be overwritten. Use Endnote / Frame-Append.', 'warn');
      return;
    }
    var lab = global.WorkModeLab;
    if (!lab || typeof lab.generateVarieties !== 'function') {
      showToast('WorkModeLab.generateVarieties is not available.', 'warn');
      return;
    }
    var vars = lab.generateVarieties(state.draftText || rec.original, 1);
    var surgical = null;
    if (Array.isArray(vars)) {
      for (var i = 0; i < vars.length; i++) {
        if (vars[i] && vars[i].id === 'surgical') { surgical = vars[i]; break; }
      }
      if (!surgical && vars.length) surgical = vars[vars.length - 1];
    }
    if (!surgical || !surgical.text) {
      showToast('No De-LLM Surgical suggestion returned.', 'warn');
      return;
    }
    state.draftText = surgical.text;
    state.viewTab = 'edit';
    saveDraft(state.activePid, state.activeSlot, state.draftText, { label: 'De-LLM Surgical (' + state.activeSlot + ')' });
    renderWorkbench();
    showToast('\u2702\uFE0F Seeded Draft ' + state.activeSlot + ' from De-LLM Surgical.', 'ok');
  }

  /* -------------------------------------------------------------------------- */
  /*  Promote to CommandDock Queue                                              */
  /* -------------------------------------------------------------------------- */
  function appendFallbackQueue(cmdText, meta) {
    var existing = [];
    try {
      var raw = storageGet(FALLBACK_QUEUE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed;
      }
    } catch (e) { /* ignore */ }
    existing.unshift({
      Command_ID: genCmdId(),
      Created_At: nowIso(),
      Target_Type: 'PARA',
      Section: meta.section || '',
      P_ID: meta.p_id || '',
      P_Hash: meta.p_hash || '',
      L_ID: '',
      L_Hash: '',
      Voice_Locked: meta.voice_locked ? 'YES' : 'NO',
      Action: meta.action,
      Status: 'QUEUED',
      Command_Text: cmdText,
      Target_Excerpt: meta.excerpt || ''
    });
    storageSet(FALLBACK_QUEUE_KEY, JSON.stringify(existing));
  }

  function promoteToQueue(pid, slot) {
    var targetPid = pid || state.activePid;
    if (!targetPid) {
      showToast('No active paragraph selected.', 'warn');
      return null;
    }
    var para = findPara(targetPid);
    var rec = ensureDraftRecord(targetPid, para);
    var slotKey = SLOTS.indexOf(String(slot || state.activeSlot || 'A').toUpperCase()) !== -1
      ? String(slot || state.activeSlot || 'A').toUpperCase()
      : 'A';

    var text = (targetPid === state.activePid && state.open && state.draftText)
      ? state.draftText
      : ((rec.snapshots[slotKey] && rec.snapshots[slotKey].text) || '');

    if (!normSpace(text)) {
      showToast('Write or seed text before promoting to queue.', 'warn');
      return null;
    }

    var locked = rec.voice_locked;
    var action = locked ? (state.lockedMode === 'FRAME_APPEND' ? 'FRAME_APPEND' : 'ENDNOTE_ADD') : 'INLINE_REWRITE';
    var cmdText = '[' + action + '] ' + targetPid + ' (Draft ' + slotKey + '): ' + normSpace(text);
    var excerpt = normSpace(rec.original || text).slice(0, 420);

    // Save snapshot first so drafts stay in sync
    saveDraft(targetPid, slotKey, text, { para: para, mode: action });

    var overrides = {
      target_type: 'PARA',
      section: rec.section,
      p_id: targetPid,
      p_hash: hashOf(targetPid),
      l_id: '',
      l_hash: '',
      voice_locked: locked,
      action: action,
      Action: action,
      intent: action,
      excerpt: excerpt,
      Target_Excerpt: excerpt
    };

    var queued = null;
    if (global.CommandDock && typeof global.CommandDock.queueCommand === 'function') {
      try {
        queued = global.CommandDock.queueCommand(cmdText, overrides);
      } catch (e) {
        appendFallbackQueue(cmdText, overrides);
      }
    } else {
      appendFallbackQueue(cmdText, overrides);
    }

    var map = loadDrafts();
    if (map[targetPid]) {
      map[targetPid].promotedAt = nowIso();
      map[targetPid].promotedAction = action;
      persistDrafts();
    }
    refreshDraftBadges();
    showToast('\u270F\uFE0F Queued [' + action + '] for ' + targetPid, 'ok');
    return { p_id: targetPid, action: action, slot: slotKey, voice_locked: locked, command_text: cmdText, queued: queued };
  }

  /* -------------------------------------------------------------------------- */
  /*  Styles                                                                    */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (!doc || doc.getElementById(STYLE_ID)) return;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.wmis-nav-btn {',
      '  display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:9px;',
      '  border:1px solid rgba(130,170,255,0.42);background:rgba(40,65,120,0.28);',
      '  color:#eef4ff;font:600 12px/1.1 system-ui,-apple-system,sans-serif;cursor:pointer;white-space:nowrap;',
      '  transition:background .15s,border-color .15s;',
      '}',
      '.wmis-nav-btn:hover { background:rgba(66,110,200,0.42);border-color:rgba(155,195,255,0.72); }',
      '.wmis-drafted-badge {',
      '  display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;',
      '  font:600 10.5px/1.2 system-ui,-apple-system,sans-serif;',
      '  background:rgba(16,185,129,0.18);color:#6ee7b7;border:1px solid rgba(16,185,129,0.42);',
      '  margin-left:6px;vertical-align:middle;',
      '}',
      '#' + WORKBENCH_ID + ' {',
      '  margin:10px 0 18px;padding:14px;border-radius:14px;',
      '  border:1px solid rgba(148,163,184,0.3);background:rgba(12,17,28,0.96);',
      '  color:#e2e8f0;box-shadow:0 16px 40px rgba(0,0,0,0.45);',
      '  font:400 13px/1.45 system-ui,-apple-system,sans-serif;',
      '  animation:wmisSlideDown .16s ease-out;',
      '}',
      '@keyframes wmisSlideDown { from { opacity:0;transform:translateY(-6px);} to { opacity:1;transform:translateY(0);} }',
      '.wmis-head { display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px; }',
      '.wmis-title { display:flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;color:#f8fafc; }',
      '.wmis-pill { padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:rgba(59,130,246,0.2);color:#93c5fd;border:1px solid rgba(59,130,246,0.35); }',
      '.wmis-pill.is-locked { background:rgba(245,158,11,0.18);color:#fcd34d;border-color:rgba(245,158,11,0.45); }',
      '.wmis-tabs { display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;align-items:center; }',
      '.wmis-tab { padding:5px 10px;border-radius:8px;border:1px solid rgba(148,163,184,0.28);background:rgba(30,41,59,0.7);color:#cbd5e1;font-size:12px;font-weight:600;cursor:pointer; }',
      '.wmis-tab.is-active { background:rgba(59,130,246,0.28);border-color:rgba(96,165,250,0.75);color:#fff; }',
      '.wmis-tab.has-data::after { content:" \\2022";color:#34d399; }',
      '.wmis-tele { display:grid;grid-template-columns:repeat(4,minmax(120px,1fr));gap:8px;margin-bottom:10px; }',
      '@media (max-width:720px) { .wmis-tele { grid-template-columns:repeat(2,1fr); } }',
      '.wmis-metric { padding:7px 10px;border-radius:10px;background:rgba(30,41,59,0.58);border:1px solid rgba(148,163,184,0.2); }',
      '.wmis-metric.is-warn { border-color:rgba(248,113,113,0.65);background:rgba(127,29,29,0.28); }',
      '.wmis-m-lbl { font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;color:#94a3b8; }',
      '.wmis-m-val { font-size:14px;font-weight:700;color:#f1f5f9;margin-top:2px; }',
      '.wmis-m-sub { font-size:11px;color:#94a3b8;margin-left:4px;font-weight:500; }',
      '.wmis-locked-prose { padding:10px 12px;margin-bottom:10px;border-radius:10px;background:rgba(245,158,11,0.08);border:1px solid rgba(245,158,11,0.3);color:#fde68a;font-size:12.5px;line-height:1.5;max-height:130px;overflow:auto; }',
      '.wmis-textarea { width:100%;box-sizing:border-box;min-height:128px;padding:10px 12px;border-radius:10px;border:1px solid rgba(148,163,184,0.35);background:rgba(2,6,23,0.75);color:#f8fafc;font:400 14px/1.55 Georgia,serif;resize:vertical; }',
      '.wmis-textarea:focus { outline:none;border-color:rgba(96,165,250,0.85);box-shadow:0 0 0 2px rgba(59,130,246,0.25); }',
      '.wmis-diff-box { padding:12px;border-radius:10px;background:rgba(2,6,23,0.72);border:1px solid rgba(148,163,184,0.28);font:400 14px/1.6 Georgia,serif;max-height:220px;overflow:auto; }',
      '.wmis-del { background:rgba(239,68,68,0.26);color:#fecaca;text-decoration:line-through;padding:0 2px;border-radius:3px; }',
      '.wmis-ins { background:rgba(16,185,129,0.26);color:#a7f3d0;text-decoration:none;padding:0 2px;border-radius:3px; }',
      '.wmis-actions { display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;align-items:center; }',
      '.wmis-btn { padding:6px 11px;border-radius:8px;border:1px solid rgba(148,163,184,0.3);background:rgba(30,41,59,0.88);color:#e2e8f0;font:600 12px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer; }',
      '.wmis-btn:hover { background:rgba(51,65,85,0.95); }',
      '.wmis-btn.is-primary { background:rgba(16,185,129,0.22);border-color:rgba(16,185,129,0.55);color:#a7f3d0; }',
      '.wmis-btn.is-audio { background:rgba(139,92,246,0.22);border-color:rgba(167,139,250,0.55);color:#ddd6fe; }',
      '.wmis-btn.is-playing { background:rgba(239,68,68,0.28);border-color:rgba(248,113,113,0.75);color:#fecaca; }',
      '.wmis-btn.is-close { background:transparent;border-color:rgba(148,163,184,0.28);color:#94a3b8; }',
      '.wmis-mode-sel { padding:4px 8px;border-radius:7px;border:1px solid rgba(245,158,11,0.45);background:rgba(15,23,42,0.9);color:#fde68a;font-size:11.5px;font-weight:600; }',
      '.wmis-toast { position:fixed;right:20px;bottom:24px;z-index:2147483640;padding:9px 14px;border-radius:10px;background:#0f172a;color:#f8fafc;border:1px solid rgba(148,163,184,0.35);font:600 12.5px/1.3 system-ui,-apple-system,sans-serif;opacity:0;transform:translateY(8px);pointer-events:none;transition:opacity .16s,transform .16s; }',
      '.wmis-toast.is-open { opacity:1;transform:translateY(0); }',
      '.wmis-toast.is-ok { border-color:rgba(16,185,129,0.65);color:#a7f3d0; }',
      '.wmis-toast.is-warn { border-color:rgba(245,158,11,0.65);color:#fde68a; }'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Hooks, Badges & Workbench Rendering                                   */
  /* -------------------------------------------------------------------------- */
  function readActivePidFromDom() {
    var wm = state.wmRoot || (doc && doc.getElementById('work-mode'));
    if (!wm) return '';
    var ap = wm.querySelector('.wm-para.is-active[data-pid]');
    if (ap) return ap.getAttribute('data-pid') || '';
    var al = wm.querySelector('.wm-line.is-active[data-pid]');
    if (al) return al.getAttribute('data-pid') || '';
    var chip = wm.querySelector('#wm-target-card .wm-chip-id');
    if (chip) return normSpace(chip.textContent);
    return '';
  }

  function refreshDraftBadges() {
    if (!doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    var paras = wm.querySelectorAll('.wm-para[data-pid]');
    for (var i = 0; i < paras.length; i++) {
      var el = paras[i];
      var pid = el.getAttribute('data-pid');
      var meta = el.querySelector('.wm-para-meta') || el;
      var existing = meta.querySelector('.wm-drafted-badge');
      var has = hasSavedSnapshot(pid);
      if (has && !existing) {
        var badge = doc.createElement('span');
        badge.className = 'wm-drafted-badge';
        badge.textContent = '\u270F\uFE0F Drafted';
        badge.title = 'Has saved inline draft snapshot in ap_wm_drafts_v8';
        var actions = meta.querySelector('.wm-para-actions');
        if (actions) meta.insertBefore(badge, actions);
        else meta.appendChild(badge);
      } else if (!has && existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
    }
  }

  function injectButtons() {
    if (!doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;

    // 1. Inject idempotent button into #wm-big-nav-bar
    var nav = wm.querySelector('#wm-big-nav-bar');
    if (nav && !doc.getElementById(NAV_BTN_ID)) {
      var navBtn = doc.createElement('button');
      navBtn.type = 'button';
      navBtn.id = NAV_BTN_ID;
      navBtn.className = 'wmis-nav-btn';
      navBtn.title = 'Open Live Inline Rewriter & A/B Audio Compare (E)';
      navBtn.textContent = '\u270F\uFE0F Edit Live (E)';
      navBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        toggleEditor();
      });
      nav.appendChild(navBtn);
    }

    // 2. Inject idempotent button into active paragraph action bar
    var activePara = wm.querySelector('.wm-para.is-active[data-pid]');
    if (activePara) {
      var actions = activePara.querySelector('.wm-para-actions');
      if (actions && !actions.querySelector('.wm-inline-edit-btn')) {
        var pBtn = doc.createElement('button');
        pBtn.type = 'button';
        pBtn.className = 'wm-mini-btn wm-inline-edit-btn';
        pBtn.title = 'Open inline live rewriter (E)';
        pBtn.textContent = '\u270F\uFE0F Edit Live (E)';
        pBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          var pid = activePara.getAttribute('data-pid') || '';
          openEditor(pid);
        });
        actions.appendChild(pBtn);
      }
    }
  }

  function formatDelta(n, invertGood) {
    if (!n) return '0';
    var sign = n > 0 ? '+' : '';
    return sign + String(n);
  }

  function updateTelemetryStrip() {
    if (!doc) return;
    var strip = doc.getElementById('wmis-tele-strip');
    if (!strip) return;
    var rec = ensureDraftRecord(state.activePid, state.activePara);
    var t = computeLiveTelemetry(state.draftText, rec.voice_locked ? '' : rec.original);
    var wordLine = rec.voice_locked
      ? (t.wordsAfter + 'w note')
      : (t.wordsBefore + ' \u2192 ' + t.wordsAfter + ' (' + formatDelta(t.wordDelta) + ')');
    var slopVal = rec.voice_locked
      ? (t.slopAfter + '')
      : (t.slopAfter + '<span class="wmis-m-sub">(' + formatDelta(t.slopDelta) + ')</span>');
    var voiceVal = rec.voice_locked
      ? (t.voiceAfter + '%')
      : (t.voiceAfter + '%<span class="wmis-m-sub">(' + formatDelta(t.voiceDelta) + ')</span>');
    var breathVal = t.maxBreathWords + 'w' + (t.chokeFlag ? ' \u26A0\uFE0F CHOKE' : '');

    strip.innerHTML =
      '<div class="wmis-metric">' +
        '<div class="wmis-m-lbl">Slop Score</div>' +
        '<div class="wmis-m-val">' + slopVal + '</div>' +
      '</div>' +
      '<div class="wmis-metric">' +
        '<div class="wmis-m-lbl">Voice-DNA Match</div>' +
        '<div class="wmis-m-val">' + voiceVal + '</div>' +
      '</div>' +
      '<div class="wmis-metric">' +
        '<div class="wmis-m-lbl">Word Delta</div>' +
        '<div class="wmis-m-val">' + esc(wordLine) + '</div>' +
      '</div>' +
      '<div class="wmis-metric' + (t.chokeFlag ? ' is-warn' : '') + '">' +
        '<div class="wmis-m-lbl">Max Breath Span</div>' +
        '<div class="wmis-m-val">' + esc(breathVal) + '</div>' +
      '</div>';
  }

  function scheduleTelemetry() {
    if (state.debounceTimer) global.clearTimeout(state.debounceTimer);
    state.debounceTimer = global.setTimeout(function () {
      state.debounceTimer = null;
      updateTelemetryStrip();
    }, DEBOUNCE_MS);
  }

  function mountWorkbenchElement(el) {
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm || !el) return;
    var activePara = wm.querySelector('.wm-para[data-pid="' + state.activePid + '"]');
    if (activePara && activePara.parentNode) {
      if (activePara.nextSibling) activePara.parentNode.insertBefore(el, activePara.nextSibling);
      else activePara.parentNode.appendChild(el);
      return;
    }
    var stage = wm.querySelector('#wm-reader-stage');
    if (stage) {
      stage.insertBefore(el, stage.firstChild);
    }
  }

  function renderWorkbench() {
    if (!doc || !state.open || !state.activePid) return;
    injectStyles();
    var rec = ensureDraftRecord(state.activePid, state.activePara);
    var existing = doc.getElementById(WORKBENCH_ID);
    var el = existing || doc.createElement('section');
    el.id = WORKBENCH_ID;
    el.setAttribute('aria-label', 'Inline Live Rewriter Workbench');

    var locked = rec.voice_locked;
    var modeBadge = locked
      ? '<span class="wmis-pill is-locked">\uD83D\uDD12 Voice-Lock: Endnote / Frame-Append Mode</span>'
      : '<span class="wmis-pill">\u270F\uFE0F Live Inline Rewrite</span>';

    var modeSelect = locked
      ? '<select class="wmis-mode-sel" id="wmis-locked-mode" aria-label="Voice-locked note action">' +
          '<option value="ENDNOTE_ADD"' + (state.lockedMode === 'ENDNOTE_ADD' ? ' selected' : '') + '>ENDNOTE_ADD</option>' +
          '<option value="FRAME_APPEND"' + (state.lockedMode === 'FRAME_APPEND' ? ' selected' : '') + '>FRAME_APPEND</option>' +
        '</select>'
      : '';

    var tabsHtml = '<div class="wmis-tabs">';
    tabsHtml += '<button type="button" class="wmis-tab' + (state.viewTab === 'orig' ? ' is-active' : '') + '" data-wmis-tab="orig">Original</button>';
    for (var i = 0; i < SLOTS.length; i++) {
      var sl = SLOTS[i];
      var hasData = !!(rec.snapshots[sl] && rec.snapshots[sl].text);
      var isAct = state.viewTab === 'edit' && state.activeSlot === sl;
      tabsHtml += '<button type="button" class="wmis-tab' + (isAct ? ' is-active' : '') + (hasData ? ' has-data' : '') + '" data-wmis-slot="' + sl + '">Draft ' + sl + '</button>';
    }
    tabsHtml += '<button type="button" class="wmis-tab' + (state.viewTab === 'diff' ? ' is-active' : '') + '" data-wmis-tab="diff">Compare Diff</button>';
    tabsHtml += modeSelect;
    tabsHtml += '</div>';

    var lockedBanner = locked
      ? '<div class="wmis-locked-prose"><strong>\uD83D\uDD12 Raw Voice-Locked Prose (Read-Only):</strong><br/>' + esc(rec.original) + '</div>'
      : '';

    var bodyHtml = '';
    if (state.viewTab === 'orig') {
      bodyHtml = '<div class="wmis-diff-box">' + esc(rec.original || '(Empty paragraph)') + '</div>';
    } else if (state.viewTab === 'diff') {
      bodyHtml = '<div class="wmis-diff-box">' + (locked
        ? '<em>Voice-locked passage cannot be diffed against raw prose; note text:</em><br/>' + esc(state.draftText)
        : renderDiffHtml(rec.original, state.draftText)) + '</div>';
    } else {
      var placeholder = locked
        ? 'Draft an endnote or framing note (raw Voice-Locked prose remains untouched)...'
        : 'Edit prose live here (180ms telemetry active)...';
      bodyHtml = '<textarea id="wmis-editor-ta" class="wmis-textarea" placeholder="' + esc(placeholder) + '">' + esc(state.draftText) + '</textarea>';
    }

    var rate = getCurrentRate();
    var promoteLabel = locked
      ? ('\u27A1 Promote [' + state.lockedMode + '] to Queue')
      : '\u27A1 Promote [INLINE_REWRITE] to Queue';

    el.innerHTML =
      '<div class="wmis-head">' +
        '<div class="wmis-title">' + esc(state.activePid) + ' ' + modeBadge + '</div>' +
        '<div style="display:flex;gap:6px;align-items:center;">' +
          '<button type="button" class="wmis-btn is-audio" id="wmis-audio-ab-btn" title="Play Original then Revised at ' + esc(rate.toFixed(2)) + 'x">\uD83D\uDD0A Hear A\u2192B</button>' +
          '<button type="button" class="wmis-btn is-close" id="wmis-close-btn" title="Close workbench">\u2715 Close</button>' +
        '</div>' +
      '</div>' +
      tabsHtml +
      '<div class="wmis-tele" id="wmis-tele-strip"></div>' +
      lockedBanner +
      bodyHtml +
      '<div class="wmis-actions">' +
        '<button type="button" class="wmis-btn is-primary" id="wmis-save-btn">\uD83D\uDCBE Save Snapshot</button>' +
        '<button type="button" class="wmis-btn" id="wmis-diff-btn">\uD83D\uDD0D Compare Diff</button>' +
        '<button type="button" class="wmis-btn" id="wmis-seed-voice-btn"' + (locked ? ' disabled' : '') + '>\uD83E\uDDEC Seed Voice Boost</button>' +
        '<button type="button" class="wmis-btn" id="wmis-seed-surgical-btn"' + (locked ? ' disabled' : '') + '>\u2702\uFE0F Seed De-LLM Surgical</button>' +
        '<button type="button" class="wmis-btn" id="wmis-reset-btn"' + (locked ? ' disabled' : '') + '>\u21BA Reset to Original</button>' +
        '<button type="button" class="wmis-btn is-primary" id="wmis-promote-btn">' + esc(promoteLabel) + '</button>' +
      '</div>';

    if (!existing || !existing.parentNode) {
      mountWorkbenchElement(el);
    }

    updateTelemetryStrip();
    updateAudioButton();
    bindWorkbenchEvents(el, rec);
  }

  function bindWorkbenchEvents(el, rec) {
    var ta = el.querySelector('#wmis-editor-ta');
    if (ta) {
      ta.addEventListener('input', function () {
        state.draftText = ta.value;
        scheduleTelemetry();
      });
      ta.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          promoteToQueue(state.activePid, state.activeSlot);
        }
      });
    }

    var lockedSel = el.querySelector('#wmis-locked-mode');
    if (lockedSel) {
      lockedSel.addEventListener('change', function () {
        state.lockedMode = lockedSel.value === 'FRAME_APPEND' ? 'FRAME_APPEND' : 'ENDNOTE_ADD';
        renderWorkbench();
      });
    }

    var slotBtns = el.querySelectorAll('[data-wmis-slot]');
    for (var i = 0; i < slotBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var slot = btn.getAttribute('data-wmis-slot');
          state.activeSlot = slot;
          state.viewTab = 'edit';
          var snap = rec.snapshots[slot];
          state.draftText = snap && typeof snap.text === 'string'
            ? snap.text
            : (rec.voice_locked ? '' : rec.original);
          renderWorkbench();
        });
      })(slotBtns[i]);
    }

    var tabBtns = el.querySelectorAll('[data-wmis-tab]');
    for (var j = 0; j < tabBtns.length; j++) {
      (function (btn) {
        btn.addEventListener('click', function () {
          state.viewTab = btn.getAttribute('data-wmis-tab') || 'edit';
          renderWorkbench();
        });
      })(tabBtns[j]);
    }

    var closeBtn = el.querySelector('#wmis-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeEditor);

    var saveBtn = el.querySelector('#wmis-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        saveDraft(state.activePid, state.activeSlot, state.draftText);
        if (global.WorkModeLab && typeof global.WorkModeLab.updateSavedPill === 'function') global.WorkModeLab.updateSavedPill();
        renderWorkbench();
        showToast('\uD83D\uDCBE Saved Draft ' + state.activeSlot + ' for ' + state.activePid, 'ok');
      });
    }

    var diffBtn = el.querySelector('#wmis-diff-btn');
    if (diffBtn) {
      diffBtn.addEventListener('click', function () {
        state.viewTab = state.viewTab === 'diff' ? 'edit' : 'diff';
        renderWorkbench();
      });
    }

    var voiceBtn = el.querySelector('#wmis-seed-voice-btn');
    if (voiceBtn) voiceBtn.addEventListener('click', seedFromVoiceBoost);

    var surgBtn = el.querySelector('#wmis-seed-surgical-btn');
    if (surgBtn) surgBtn.addEventListener('click', seedFromDeLlmSurgical);

    var resetBtn = el.querySelector('#wmis-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (rec.voice_locked) return;
        state.draftText = rec.original;
        if (rec.snapshots && rec.snapshots[state.activeSlot]) {
          delete rec.snapshots[state.activeSlot];
          if (!Object.keys(rec.snapshots).length) {
            deleteDraft(state.activePid);
          } else {
            persistDrafts();
            refreshDraftBadges();
          }
        }
        if (global.WorkModeLab && typeof global.WorkModeLab.updateSavedPill === 'function') global.WorkModeLab.updateSavedPill();
        state.viewTab = 'edit';
        renderWorkbench();
        showToast('\u21BA Reset Draft ' + state.activeSlot + ' to Original.', 'ok');
      });
    }

    var audioBtn = el.querySelector('#wmis-audio-ab-btn');
    if (audioBtn) {
      audioBtn.addEventListener('click', function () {
        playAudioCompare(rec.original, state.draftText);
      });
    }

    var promoteBtn = el.querySelector('#wmis-promote-btn');
    if (promoteBtn) {
      promoteBtn.addEventListener('click', function () {
        promoteToQueue(state.activePid, state.activeSlot);
      });
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Open / Close / Toggle                                                     */
  /* -------------------------------------------------------------------------- */
  function openEditor(pid) {
    var targetPid = pid || readActivePidFromDom() || state.activePid;
    if (!targetPid) {
      showToast('Select a paragraph in Work Mode first.', 'warn');
      return false;
    }
    stopAudioCompare();
    var para = findPara(targetPid);
    var rec = ensureDraftRecord(targetPid, para);
    state.activePid = targetPid;
    state.activePara = para;
    state.activeSlot = rec.activeSlot || 'A';
    state.viewTab = 'edit';
    state.lockedMode = rec.mode === 'FRAME_APPEND' ? 'FRAME_APPEND' : 'ENDNOTE_ADD';
    var snap = rec.snapshots[state.activeSlot];
    state.draftText = (snap && typeof snap.text === 'string')
      ? snap.text
      : (rec.voice_locked ? '' : rec.original);
    state.open = true;

    renderWorkbench();
    if (doc) {
      var ta = doc.getElementById('wmis-editor-ta');
      if (ta && typeof ta.focus === 'function') {
        try { ta.focus({ preventScroll: false }); } catch (e) { /* ignore */ }
      }
    }
    return true;
  }

  function closeEditor() {
    stopAudioCompare();
    if (state.debounceTimer) {
      global.clearTimeout(state.debounceTimer);
      state.debounceTimer = null;
    }
    state.open = false;
    if (doc) {
      var el = doc.getElementById(WORKBENCH_ID);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
  }

  function toggleEditor(pid) {
    var targetPid = pid || readActivePidFromDom();
    if (state.open && (!targetPid || targetPid === state.activePid)) {
      closeEditor();
      return false;
    }
    return openEditor(targetPid);
  }

  /* -------------------------------------------------------------------------- */
  /*  Hotkey & Observer Boot                                                    */
  /* -------------------------------------------------------------------------- */
  function onKeyDown(e) {
    if (!e || e.defaultPrevented) return;
    if (!isWorkModeOpen()) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e.target)) return;
    var key = String(e.key || '').toLowerCase();
    if (key === 'e') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleEditor();
    }
  }

  function scheduleSync() {
    if (state.syncScheduled) return;
    state.syncScheduled = true;
    global.setTimeout(function () {
      state.syncScheduled = false;
      injectButtons();
      refreshDraftBadges();
    }, 60);
  }

  function attachWmObserver(wm) {
    if (!wm || state.wmObserver || typeof global.MutationObserver !== 'function') return;
    state.wmObserver = new global.MutationObserver(function () {
      scheduleSync();
    });
    try {
      state.wmObserver.observe(wm, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-pid'] });
    } catch (e) { /* ignore */ }
  }

  function boot() {
    if (state.booted || !doc) return;
    state.booted = true;
    loadDrafts();
    injectStyles();
    if (!state.keyBound) {
      state.keyBound = true;
      global.addEventListener('keydown', onKeyDown, true);
    }
    var wm = doc.getElementById('work-mode');
    if (wm) {
      state.wmRoot = wm;
      attachWmObserver(wm);
      scheduleSync();
    } else if (typeof global.MutationObserver === 'function' && doc.body) {
      state.bodyObserver = new global.MutationObserver(function () {
        var found = doc.getElementById('work-mode');
        if (found) {
          try { state.bodyObserver.disconnect(); } catch (e) { /* ignore */ }
          state.bodyObserver = null;
          state.wmRoot = found;
          attachWmObserver(found);
          scheduleSync();
        }
      });
      state.bodyObserver.observe(doc.body, { childList: true, subtree: true });
    }
  }

  if (doc) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
    else boot();
  }

  /* -------------------------------------------------------------------------- */
  /*  Public API                                                                */
  /* -------------------------------------------------------------------------- */
  global.WorkModeInlineStudio = {
    openEditor: openEditor,
    closeEditor: closeEditor,
    toggleEditor: toggleEditor,
    saveDraft: saveDraft,
    getDraft: getDraft,
    getAllDrafts: getAllDrafts,
    importDrafts: importDrafts,
    deleteDraft: deleteDraft,
    computeLiveTelemetry: computeLiveTelemetry,
    buildWordDiff: buildWordDiff,
    maxBreathSpan: maxBreathSpan,
    isVoiceLocked: isVoiceLocked,
    promoteToQueue: promoteToQueue,
    playAudioCompare: playAudioCompare,
    stopAudioCompare: stopAudioCompare,
    getCurrentRate: getCurrentRate,
    storageKey: STORAGE_KEY,
    version: VERSION
  };
})(typeof window !== 'undefined' ? window : globalThis);
