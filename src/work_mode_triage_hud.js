/* ============================================================================
 * ANTI-PHILOSOPHY v7.0 - Work Mode Per-Paragraph Triage HUD & Editorial Cockpit
 * Exposes: window.WorkModeTriageHUD
 *
 * Non-destructive, 100% offline vanilla JS IIFE attached to #work-mode via
 * MutationObserver. Zero mutation of window.BOOK_GRAPH or raw manuscript prose.
 *
 * Reads embedded triage data from:
 *   <script id="data-work-mode-triage" type="application/json">
 *   or window.WORK_MODE_TRIAGE
 * with graceful live fallback computed from window.BOOK_GRAPH (+ WorkModeLab
 * when available).
 *
 * DOM Hooks injected inside #work-mode:
 *   - #wm-triage-card       (top of #wm-rail-body / .wm-rail-scroll / compose panel)
 *   - #wm-triage-queue-bar  (inside .wm-reader-pane above #wm-reader-stage)
 *   - #wm-triage-toast      (floating status/warning toast)
 *
 * Rapid-Fire Keyboard Shortcuts (active only when #work-mode is open/visible
 * and focus is not in input/textarea/select/contenteditable):
 *   A = Approve & Next | V = Boost Voice | F = Variation | B = Cut / Backmatter
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;
  if (!doc) return;

  /* -------------------------------------------------------------------------- */
  /*  Constants                                                                 */
  /* -------------------------------------------------------------------------- */
  var STYLE_ID = 'wm-triage-hud-styles';
  var CARD_ID = 'wm-triage-card';
  var QUEUE_BAR_ID = 'wm-triage-queue-bar';
  var TOAST_ID = 'wm-triage-toast';
  var DATA_SCRIPT_ID = 'data-work-mode-triage';

  var SESSION_STORAGE_KEY = 'ap_wm_triage_session_v1';
  var FALLBACK_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var DEFAULT_TOTAL_PARAS = 1110;

  var VERDICT_META = {
    KEEP: { label: 'KEEP', icon: '\uD83D\uDFE2', cls: 'keep' },
    POLISH: { label: 'POLISH', icon: '\uD83D\uDFE1', cls: 'polish' },
    SURGERY: { label: 'SURGERY', icon: '\uD83D\uDD34', cls: 'surgery' },
    CUT_BACKMATTER: { label: 'CUT/BACKMATTER', icon: '\u2702\uFE0F', cls: 'cut' },
    VOICE_LOCKED: { label: 'VOICE-LOCKED', icon: '\uD83D\uDD12', cls: 'locked' }
  };

  var FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'surgery', label: '\uD83D\uDD34 Surgery' },
    { id: 'cut', label: '\u2702\uFE0F Cut Candidates' },
    { id: 'unarmed', label: '\uD83C\uDFAF Unarmed Claims' },
    { id: 'choke', label: '\uD83E\uDEC1 Choke Lines' },
    { id: 'unreviewed', label: '\u23F3 Unreviewed Only' }
  ];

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
    triageMap: {},
    triageList: [],
    triageSource: 'none',
    totalCount: DEFAULT_TOTAL_PARAS,
    activePid: '',
    activePara: null,
    activeText: '',
    activeFilter: 'all',
    queuePids: [],
    session: {
      startedAt: new Date().toISOString(),
      reviewed: {},
      approvedCount: 0,
      cutQueued: {},
      voiceBoosts: 0,
      variations: 0
    },
    toastTimer: null,
    keyBound: false
  };

  /* -------------------------------------------------------------------------- */
  /*  Utilities                                                                 */
  /* -------------------------------------------------------------------------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(n, lo, hi) {
    var v = Number(n);
    if (!isFinite(v)) v = lo;
    return Math.max(lo, Math.min(hi, v));
  }

  function normSpace(s) {
    return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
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
    } catch (e) {
      /* ignore quota / private mode */
    }
  }

  function hashOf(id) {
    var s = String(id || '');
    var i = s.lastIndexOf('-');
    return i > -1 ? s.slice(i + 1) : s;
  }

  function sectionOf(para, pid) {
    if (para && (para.section_id || para.section)) return String(para.section_id || para.section).toUpperCase();
    var m = String(pid || '').match(/^([A-Z0-9]+)/i);
    return m ? m[1].toUpperCase() : '';
  }

  function paraTextFromObj(p) {
    if (!p) return '';
    if (typeof p.text === 'string' && p.text.trim()) return normSpace(p.text);
    if (Array.isArray(p.lines) && p.lines.length) {
      var parts = [];
      for (var i = 0; i < p.lines.length; i++) {
        var ln = p.lines[i];
        var t = typeof ln === 'string' ? ln : (ln && ln.text ? ln.text : '');
        if (t) parts.push(normSpace(t));
      }
      return normSpace(parts.join(' '));
    }
    return '';
  }

  function getBookParagraphs() {
    var bg = global.BOOK_GRAPH;
    if (bg && Array.isArray(bg.paragraphs)) return bg.paragraphs;
    return [];
  }

  function findPara(pid) {
    if (!pid) return null;
    var list = getBookParagraphs();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && (list[i].p_id === pid || list[i].id === pid)) return list[i];
    }
    return null;
  }

  function isWorkModeOpen() {
    if (global.WorkMode && typeof global.WorkMode.isOpen === 'function') {
      return !!global.WorkMode.isOpen();
    }
    var wm = doc.getElementById('work-mode');
    if (!wm) return false;
    if (wm.hidden || wm.getAttribute('aria-hidden') === 'true') return false;
    var cs = global.getComputedStyle ? global.getComputedStyle(wm) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return wm.classList.contains('is-open') || wm.classList.contains('open') || wm.offsetParent !== null || (cs && cs.position === 'fixed' && cs.display !== 'none');
  }

  function isTypingTarget(el) {
    if (!el || !el.tagName) return false;
    var tag = String(el.tagName).toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    if (el.getAttribute && el.getAttribute('contenteditable') === 'true') return true;
    return false;
  }

  function fmtNum(n) {
    var x = Number(n) || 0;
    try {
      return x.toLocaleString('en-US');
    } catch (e) {
      return String(x);
    }
  }

  function genCmdId() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    var stamp = String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    var rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'UCMD-' + stamp + '-' + rnd;
  }

  /* -------------------------------------------------------------------------- */
  /*  Session persistence                                                       */
  /* -------------------------------------------------------------------------- */
  function loadSession() {
    var raw = storageGet(SESSION_STORAGE_KEY);
    if (!raw) return;
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.session.startedAt = parsed.startedAt || state.session.startedAt;
        state.session.reviewed = (parsed.reviewed && typeof parsed.reviewed === 'object') ? parsed.reviewed : {};
        state.session.approvedCount = Number(parsed.approvedCount) || Object.keys(state.session.reviewed).length;
        state.session.cutQueued = (parsed.cutQueued && typeof parsed.cutQueued === 'object') ? parsed.cutQueued : {};
        state.session.voiceBoosts = Number(parsed.voiceBoosts) || 0;
        state.session.variations = Number(parsed.variations) || 0;
      }
    } catch (e) {
      /* ignore corrupt storage */
    }
  }

  function saveSession() {
    storageSet(SESSION_STORAGE_KEY, JSON.stringify(state.session));
  }

  /* -------------------------------------------------------------------------- */
  /*  Triage Data Loading & Live Fallback                                       */
  /* -------------------------------------------------------------------------- */
  function normalizeVerdict(raw, voiceLocked) {
    var s = String(raw || '').toUpperCase().replace(/[\s\-]+/g, '_');
    if (s.indexOf('LOCK') > -1) return 'VOICE_LOCKED';
    if (s.indexOf('CUT') > -1 || s.indexOf('BACKMATTER') > -1) return 'CUT_BACKMATTER';
    if (s.indexOf('SURG') > -1 || s.indexOf('REWRITE') > -1) return 'SURGERY';
    if (s.indexOf('POLISH') > -1 || s.indexOf('TIGHTEN') > -1) return 'POLISH';
    if (s.indexOf('KEEP') > -1 || s.indexOf('OK') > -1) return 'KEEP';
    return voiceLocked ? 'VOICE_LOCKED' : 'POLISH';
  }

  function isVoiceProtected(para, pid, rec) {
    if (rec && (rec.voice_protected === true || rec.voiceLocked === true)) return true;
    if (para && (para.voice_protected === true || para.voice_locked === true)) return true;
    var sec = sectionOf(para, pid);
    if (sec && LOCKED_SECTIONS[sec]) return true;
    return false;
  }

  function isPillarPara(para, rec) {
    if (rec && (rec.isPillar === true || rec.is_pillar === true || Number(rec.pillar_cascade || rec.pillarCascade || 0) >= 3)) return true;
    if (para && (para.isPillar === true || para.is_pillar === true || para.pillar === true)) return true;
    return false;
  }

  function maxBreathWords(text) {
    var s = normSpace(text);
    if (!s) return 0;
    var parts = s.split(/[.!?;:\u2026]+/);
    var maxW = 0;
    for (var i = 0; i < parts.length; i++) {
      var seg = normSpace(parts[i]);
      if (!seg) continue;
      var w = seg.split(/\s+/).length;
      if (w > maxW) maxW = w;
    }
    return maxW;
  }

  function normalizeEntry(pid, raw, para) {
    var r = raw || {};
    var text = paraTextFromObj(para) || normSpace(r.text || '');
    var locked = isVoiceProtected(para, pid, r);
    var pillar = isPillarPara(para, r);
    var slop = clamp(r.slop !== undefined ? r.slop : (r.slop_score !== undefined ? r.slop_score : 0), 0, 100);
    var voiceDna = clamp(r.voice_dna_pct !== undefined ? r.voice_dna_pct : (r.voice_dna !== undefined ? r.voice_dna : (r.voiceDna !== undefined ? r.voiceDna : 50)), 0, 100);
    var pillarCascade = Math.max(0, Math.round(Number(r.pillar_cascade !== undefined ? r.pillar_cascade : (r.pillarCascade !== undefined ? r.pillarCascade : (pillar ? 3 : 0))) || 0));
    var infoGain = clamp(r.info_gain !== undefined ? r.info_gain : (r.infoGain !== undefined ? r.infoGain : 50), 0, 100);
    var armorRisk = clamp(r.armor_risk !== undefined ? r.armor_risk : (r.armorRisk !== undefined ? r.armorRisk : 0), 0, 100);
    var maxBreath = Math.max(0, Math.round(Number(r.max_breath !== undefined ? r.max_breath : (r.maxBreath !== undefined ? r.maxBreath : maxBreathWords(text))) || 0));
    var priority = clamp(
      r.priority !== undefined ? r.priority : (r.priority_score !== undefined ? r.priority_score : Math.round(slop * 0.45 + armorRisk * 0.25 + (100 - voiceDna) * 0.2 + (maxBreath > 32 ? 12 : 0))),
      0,
      100
    );
    var verdict = normalizeVerdict(r.verdict, locked);
    if (locked && verdict !== 'VOICE_LOCKED' && verdict !== 'CUT_BACKMATTER') {
      verdict = 'VOICE_LOCKED';
    }
    var rx = normSpace(r.rx || r.prescription || '');
    if (!rx) {
      if (locked) rx = 'Voice-locked: leave prose untouched; attach endnote or framing note only.';
      else if (verdict === 'SURGERY') rx = 'Strip AI tells, sharpen the claim, and break long clauses under 28 words.';
      else if (verdict === 'CUT_BACKMATTER') rx = 'Redundant or low info-gain: consider moving to Backmatter (if not a pillar).';
      else if (verdict === 'POLISH') rx = 'Tighten pacing, cut filler words, and boost direct author cadence.';
      else rx = 'Clean passage: verify any factual claims and approve.';
    }

    return {
      p_id: pid,
      section: sectionOf(para, pid) || String(r.section || ''),
      verdict: verdict,
      priority: Math.round(priority),
      slop: Math.round(slop),
      voice_dna_pct: Math.round(voiceDna),
      pillar_cascade: pillarCascade,
      info_gain: Math.round(infoGain),
      armor_risk: Math.round(armorRisk),
      max_breath: maxBreath,
      rx: rx,
      voice_protected: locked,
      isPillar: pillar
    };
  }

  function computeFallbackEntry(pid, para, text) {
    var txt = text || paraTextFromObj(para);
    var slop = 0;
    var voiceDna = 58;
    var lab = global.WorkModeLab;
    if (lab && txt) {
      try {
        if (typeof lab.getSlopScore === 'function') slop = clamp(lab.getSlopScore(txt), 0, 100);
        else if (typeof lab.analyzeSlop === 'function') {
          var a = lab.analyzeSlop(txt);
          if (a && typeof a.score === 'number') slop = clamp(a.score, 0, 100);
        }
      } catch (e) { /* ignore */ }
      try {
        if (typeof lab.scoreVoiceMatch === 'function') {
          var vm = lab.scoreVoiceMatch(txt);
          if (typeof vm === 'number') voiceDna = clamp(vm <= 1 ? vm * 100 : vm, 0, 100);
          else if (vm && typeof vm.score === 'number') voiceDna = clamp(vm.score <= 1 ? vm.score * 100 : vm.score, 0, 100);
        }
      } catch (e) { /* ignore */ }
    }

    var breath = maxBreathWords(txt);
    var words = txt ? txt.split(/\s+/).length : 0;
    var uniqueRatio = 0.6;
    if (words > 0) {
      var seen = {};
      var uniq = 0;
      var toks = txt.toLowerCase().match(/[a-z]{3,}/g) || [];
      for (var i = 0; i < toks.length; i++) {
        if (!seen[toks[i]]) { seen[toks[i]] = 1; uniq++; }
      }
      uniqueRatio = toks.length ? uniq / toks.length : 0.6;
    }
    var infoGain = clamp(Math.round(uniqueRatio * 85 + Math.min(20, words / 8)), 10, 100);
    var claimRe = /\b(always|never|every|all|proves|studies show|research shows|scientists|history proves|obviously|undeniably)\b/i;
    var hasSource = /\b(http|according to|et al|\d{4})\b/i.test(txt);
    var armorRisk = claimRe.test(txt) ? (hasSource ? 38 : 74) : (words > 45 && !hasSource ? 30 : 12);
    var locked = isVoiceProtected(para, pid, null);
    var pillar = isPillarPara(para, null);
    var priority = clamp(Math.round(slop * 0.48 + armorRisk * 0.24 + (100 - voiceDna) * 0.18 + (breath > 32 ? 12 : 0)), 0, 100);

    var verdict = 'KEEP';
    if (locked) verdict = 'VOICE_LOCKED';
    else if (slop >= 48 || priority >= 65) verdict = 'SURGERY';
    else if (!pillar && infoGain < 35 && words < 65) verdict = 'CUT_BACKMATTER';
    else if (slop >= 22 || breath > 34 || armorRisk >= 60) verdict = 'POLISH';

    return normalizeEntry(pid, {
      verdict: verdict,
      priority: priority,
      slop: slop,
      voice_dna_pct: voiceDna,
      pillar_cascade: pillar ? 4 : 0,
      info_gain: infoGain,
      armor_risk: armorRisk,
      max_breath: breath,
      text: txt
    }, para);
  }

  function loadTriageData() {
    var rawData = null;

    if (global.WORK_MODE_TRIAGE && typeof global.WORK_MODE_TRIAGE === 'object') {
      rawData = global.WORK_MODE_TRIAGE;
      state.triageSource = 'window.WORK_MODE_TRIAGE';
    } else {
      var scriptEl = doc.getElementById(DATA_SCRIPT_ID);
      if (scriptEl && scriptEl.textContent && scriptEl.textContent.trim()) {
        try {
          rawData = JSON.parse(scriptEl.textContent);
          global.WORK_MODE_TRIAGE = rawData;
          state.triageSource = '#' + DATA_SCRIPT_ID;
        } catch (e) {
          state.triageSource = 'parse-error-fallback';
        }
      }
    }

    var map = {};
    var list = [];
    var paras = getBookParagraphs();
    var paraById = {};
    var i;
    for (i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (p && (p.p_id || p.id)) paraById[p.p_id || p.id] = p;
    }

    if (rawData) {
      var records = rawData.paragraphs || rawData.items || rawData.by_id || rawData;
      if (Array.isArray(records)) {
        for (i = 0; i < records.length; i++) {
          var rec = records[i];
          if (!rec) continue;
          var rpid = rec.p_id || rec.id || '';
          if (!rpid) continue;
          var norm = normalizeEntry(rpid, rec, paraById[rpid] || null);
          map[rpid] = norm;
          list.push(norm);
        }
      } else if (records && typeof records === 'object') {
        var keys = Object.keys(records);
        for (i = 0; i < keys.length; i++) {
          var k = keys[i];
          var val = records[k];
          if (!val || typeof val !== 'object') continue;
          if (k === 'meta' || k === 'summary' || k === 'stats') continue;
          var entry = normalizeEntry(val.p_id || k, val, paraById[val.p_id || k] || null);
          map[entry.p_id] = entry;
          list.push(entry);
        }
      }
      if (rawData.total && Number(rawData.total) > 0) {
        state.totalCount = Number(rawData.total);
      } else if (rawData.meta && Number(rawData.meta.total_paragraphs) > 0) {
        state.totalCount = Number(rawData.meta.total_paragraphs);
      }
    }

    // Graceful live fallback when embedded JSON is absent
    if (!list.length && paras.length) {
      state.triageSource = 'live-fallback';
      for (i = 0; i < paras.length; i++) {
        var po = paras[i];
        var pid = po && (po.p_id || po.id);
        if (!pid) continue;
        var fb = computeFallbackEntry(pid, po, '');
        map[pid] = fb;
        list.push(fb);
      }
    }

    list.sort(function (a, b) {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return String(a.p_id).localeCompare(String(b.p_id));
    });

    state.triageMap = map;
    state.triageList = list;
    if (list.length > 0 && state.totalCount === DEFAULT_TOTAL_PARAS && (!rawData || !rawData.total)) {
      state.totalCount = list.length;
    } else if (!list.length && paras.length > 0) {
      state.totalCount = paras.length;
    }
    rebuildQueue();
  }

  function getTriageForPara(pid, para, text) {
    if (pid && state.triageMap[pid]) return state.triageMap[pid];
    var fb = computeFallbackEntry(pid || 'UNKNOWN', para || findPara(pid), text || '');
    if (pid) {
      state.triageMap[pid] = fb;
      state.triageList.push(fb);
    }
    return fb;
  }

  /* -------------------------------------------------------------------------- */
  /*  Smart Queue Filtering (Worst-Priority-First)                              */
  /* -------------------------------------------------------------------------- */
  function matchesFilter(entry, filterId) {
    if (!entry) return false;
    switch (filterId) {
      case 'surgery':
        return entry.verdict === 'SURGERY' || (!entry.voice_protected && entry.priority >= 65);
      case 'cut':
        return entry.verdict === 'CUT_BACKMATTER' || (!entry.voice_protected && !entry.isPillar && entry.info_gain < 38);
      case 'unarmed':
        return entry.armor_risk >= 55;
      case 'choke':
        return entry.max_breath >= 35;
      case 'unreviewed':
        return !state.session.reviewed[entry.p_id];
      case 'all':
      default:
        return true;
    }
  }

  function rebuildQueue() {
    var out = [];
    for (var i = 0; i < state.triageList.length; i++) {
      var item = state.triageList[i];
      if (matchesFilter(item, state.activeFilter)) out.push(item.p_id);
    }
    state.queuePids = out;
  }

  /* -------------------------------------------------------------------------- */
  /*  Toast                                                                     */
  /* -------------------------------------------------------------------------- */
  function showToast(msg, kind) {
    var wm = state.wmRoot || doc.getElementById('work-mode') || doc.body;
    if (!wm) return;
    var el = doc.getElementById(TOAST_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wmt-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      wm.appendChild(el);
    }
    el.className = 'wmt-toast is-open' + (kind ? ' is-' + kind : '');
    el.textContent = String(msg || '');
    if (state.toastTimer) global.clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      if (el) el.classList.remove('is-open');
    }, 3200);
  }

  /* -------------------------------------------------------------------------- */
  /*  Active Paragraph Reading & Navigation                                     */
  /* -------------------------------------------------------------------------- */
  function readActiveFromDom() {
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return { pid: '', para: null, text: '' };
    var pid = '';
    var activeParaEl = wm.querySelector('.wm-para.is-active');
    if (activeParaEl) pid = activeParaEl.getAttribute('data-pid') || '';
    if (!pid) {
      var activeLineEl = wm.querySelector('.wm-line.is-active');
      if (activeLineEl) pid = activeLineEl.getAttribute('data-pid') || '';
    }
    if (!pid) {
      var chipId = wm.querySelector('#wm-target-card .wm-chip-id');
      if (chipId) pid = normSpace(chipId.textContent);
    }
    var para = findPara(pid);
    var text = paraTextFromObj(para);
    if (!text && activeParaEl) {
      var pt = activeParaEl.querySelector('.wm-para-text');
      if (pt) text = normSpace(pt.textContent);
    }
    return { pid: pid, para: para, text: text };
  }

  function jumpToPid(pid) {
    if (!pid) return false;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return false;

    var el = wm.querySelector('.wm-para[data-pid="' + pid + '"]') || wm.querySelector('.wm-group[data-pid="' + pid + '"]');
    if (el) {
      el.click();
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch (e) {
        try { el.scrollIntoView(true); } catch (e2) { /* ignore */ }
      }
      state.activePid = pid;
      scheduleSync();
      return true;
    }

    // Cross-section jump via section selector if present
    var para = findPara(pid);
    var sec = sectionOf(para, pid);
    var sel = wm.querySelector('#wm-section-select');
    if (sel && sec) {
      for (var i = 0; i < sel.options.length; i++) {
        if (String(sel.options[i].value).toUpperCase() === sec) {
          sel.value = sel.options[i].value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          global.setTimeout(function () {
            var retryEl = wm.querySelector('.wm-para[data-pid="' + pid + '"]') || wm.querySelector('.wm-group[data-pid="' + pid + '"]');
            if (retryEl) {
              retryEl.click();
              try { retryEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ }
            }
            scheduleSync();
          }, 90);
          return true;
        }
      }
    }
    return false;
  }

  function stepQueue(delta) {
    rebuildQueue();
    if (!state.queuePids.length) {
      showToast('No paragraphs match this filter.', 'warn');
      return false;
    }
    var idx = state.queuePids.indexOf(state.activePid);
    var nextIdx;
    if (idx === -1) nextIdx = delta >= 0 ? 0 : state.queuePids.length - 1;
    else nextIdx = (idx + delta + state.queuePids.length) % state.queuePids.length;
    return jumpToPid(state.queuePids[nextIdx]);
  }

  function stepNextParagraph() {
    if (state.activeFilter !== 'all' && state.queuePids.length > 0) {
      return stepQueue(1);
    }
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return false;
    var nextBtn = wm.querySelector('#wm-next-btn');
    if (nextBtn && !nextBtn.disabled) {
      nextBtn.click();
      scheduleSync();
      return true;
    }
    return stepQueue(1);
  }

  /* -------------------------------------------------------------------------- */
  /*  Rapid-Fire Actions                                                        */
  /* -------------------------------------------------------------------------- */
  function approveAndNext() {
    var live = readActiveFromDom();
    var pid = live.pid || state.activePid;
    if (!pid) {
      showToast('No active paragraph selected.', 'warn');
      return false;
    }
    if (!state.session.reviewed[pid]) {
      state.session.reviewed[pid] = {
        status: 'APPROVED',
        at: new Date().toISOString()
      };
      state.session.approvedCount = Object.keys(state.session.reviewed).length;
      saveSession();
    }
    rebuildQueue();
    renderCard();
    renderQueueBar();
    showToast('\u2705 Approved ' + pid + ' (' + state.session.approvedCount + ' reviewed)', 'ok');
    stepNextParagraph();
    return true;
  }

  function boostVoice() {
    var live = readActiveFromDom();
    var pid = live.pid || state.activePid;
    var text = live.text || state.activeText;
    var para = live.para || state.activePara;
    if (global.WorkModeLab && typeof global.WorkModeLab.open === 'function') {
      state.session.voiceBoosts += 1;
      saveSession();
      global.WorkModeLab.open('voice', { p_id: pid, text: text, para: para });
      showToast('\uD83E\uDDEC Opened Voice Boost for ' + (pid || 'active paragraph'), 'ok');
      return true;
    }
    showToast('WorkModeLab not loaded — cannot open Voice Boost.', 'warn');
    return false;
  }

  function createVariation() {
    var live = readActiveFromDom();
    var pid = live.pid || state.activePid;
    var text = live.text || state.activeText;
    var para = live.para || state.activePara;
    if (global.WorkModeLab && typeof global.WorkModeLab.quickVariation === 'function') {
      state.session.variations += 1;
      saveSession();
      global.WorkModeLab.quickVariation({ p_id: pid, text: text, para: para });
      return true;
    }
    if (global.WorkModeLab && typeof global.WorkModeLab.open === 'function') {
      state.session.variations += 1;
      saveSession();
      global.WorkModeLab.open('variety', { p_id: pid, text: text, para: para });
      return true;
    }
    showToast('WorkModeLab not loaded — cannot create variation.', 'warn');
    return false;
  }

  function queueCutBackmatter() {
    var live = readActiveFromDom();
    var pid = live.pid || state.activePid;
    if (!pid) {
      showToast('No active paragraph selected.', 'warn');
      return false;
    }
    var entry = getTriageForPara(pid, live.para, live.text);
    if (entry.voice_protected) {
      showToast('\uD83D\uDD12 Blocked: ' + pid + ' is VOICE-LOCKED. Use ENDNOTE_ADD or COMMENT instead.', 'warn');
      return false;
    }
    if (entry.isPillar) {
      showToast('\u26A0\uFE0F Blocked: ' + pid + ' is a PILLAR paragraph (cascade ' + entry.pillar_cascade + '). Move blocked to protect argument spine.', 'warn');
      return false;
    }

    var cmdText = 'Move ' + pid + ' to Backmatter / Cut candidate (Priority ' + entry.priority + ', Info-Gain ' + entry.info_gain + '). ' + entry.rx;
    var excerpt = String(live.text || '').slice(0, 400);
    var payload = {
      Action: 'CUT_BACKMATTER',
      action: 'CUT_BACKMATTER',
      Target_Type: 'PARA',
      Section: entry.section,
      P_ID: pid,
      P_Hash: hashOf(pid),
      Voice_Locked: 'NO',
      Status: 'QUEUED',
      Target_Excerpt: excerpt
    };

    if (global.CommandDock && typeof global.CommandDock.queueCommand === 'function') {
      try {
        global.CommandDock.queueCommand(cmdText, payload);
      } catch (e) {
        appendFallbackQueue(cmdText, payload);
      }
    } else {
      appendFallbackQueue(cmdText, payload);
    }

    state.session.cutQueued[pid] = { at: new Date().toISOString() };
    state.session.reviewed[pid] = { status: 'CUT_BACKMATTER', at: new Date().toISOString() };
    state.session.approvedCount = Object.keys(state.session.reviewed).length;
    saveSession();
    rebuildQueue();
    renderCard();
    renderQueueBar();
    showToast('\uD83D\uDCE6 Queued CUT_BACKMATTER for ' + pid, 'ok');
    return true;
  }

  function appendFallbackQueue(cmdText, meta) {
    var existing = [];
    try {
      var raw = storageGet(FALLBACK_QUEUE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed;
      }
    } catch (e) { /* ignore */ }
    existing.push({
      Command_ID: genCmdId(),
      Created_At: new Date().toISOString(),
      Target_Type: meta.Target_Type || 'PARA',
      Section: meta.Section || '',
      P_ID: meta.P_ID || '',
      P_Hash: meta.P_Hash || '',
      L_ID: '',
      L_Hash: '',
      Voice_Locked: 'NO',
      Action: 'CUT_BACKMATTER',
      Status: 'QUEUED',
      Command_Text: cmdText,
      Target_Excerpt: meta.Target_Excerpt || ''
    });
    storageSet(FALLBACK_QUEUE_KEY, JSON.stringify(existing));
  }

  function exportSessionJson() {
    var payload = {
      exportedAt: new Date().toISOString(),
      source: state.triageSource,
      totalParagraphs: state.totalCount,
      reviewedCount: Object.keys(state.session.reviewed).length,
      progressPct: state.totalCount > 0 ? Math.round((Object.keys(state.session.reviewed).length / state.totalCount) * 1000) / 10 : 0,
      session: state.session
    };
    var json = JSON.stringify(payload, null, 2);
    try {
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = 'work-mode-triage-session-' + new Date().toISOString().slice(0, 10) + '.json';
      doc.body.appendChild(a);
      a.click();
      global.setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
      }, 200);
      showToast('\uD83D\uDCE4 Exported triage session JSON (' + payload.reviewedCount + ' reviewed).', 'ok');
    } catch (e) {
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        global.navigator.clipboard.writeText(json).catch(function () {});
        showToast('\uD83D\uDCE4 Session JSON copied to clipboard.', 'ok');
      } else {
        showToast('Export ready (check console).', 'warn');
      }
    }
    return payload;
  }

  /* -------------------------------------------------------------------------- */
  /*  Styles                                                                    */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (doc.getElementById(STYLE_ID)) return;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + CARD_ID + '{border:1px solid rgba(212,175,106,.28);border-radius:12px;padding:12px;margin:0 0 12px 0;background:rgba(18,20,26,.92);color:#e9ecf2;font-family:inherit;box-shadow:0 4px 18px rgba(0,0,0,.22);}',
      '.wmt-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;}',
      '.wmt-verdict{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border:1px solid transparent;}',
      '.wmt-verdict.is-keep{background:rgba(82,199,154,.16);color:#6de0b3;border-color:rgba(82,199,154,.4);}',
      '.wmt-verdict.is-polish{background:rgba(244,199,79,.16);color:#f8d46b;border-color:rgba(244,199,79,.4);}',
      '.wmt-verdict.is-surgery{background:rgba(235,94,85,.18);color:#ff8982;border-color:rgba(235,94,85,.45);}',
      '.wmt-verdict.is-cut{background:rgba(196,134,255,.16);color:#d7a8ff;border-color:rgba(196,134,255,.42);}',
      '.wmt-verdict.is-locked{background:rgba(212,175,106,.16);color:#e6c684;border-color:rgba(212,175,106,.45);}',
      '.wmt-priority{font-size:12px;font-weight:700;color:#cfd6e4;font-variant-numeric:tabular-nums;}',
      '.wmt-priority strong{font-size:15px;color:#fff;}',
      '.wmt-chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:9px;}',
      '.wmt-chip{background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);border-radius:8px;padding:5px 7px;min-width:0;}',
      '.wmt-chip-lbl{display:block;font-size:9.5px;color:#9aa3b2;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.wmt-chip-val{display:block;font-size:12.5px;font-weight:700;color:#f3f5f8;margin-top:1px;font-variant-numeric:tabular-nums;}',
      '.wmt-chip.is-hot{border-color:rgba(235,94,85,.45);background:rgba(235,94,85,.1);}',
      '.wmt-chip.is-good{border-color:rgba(82,199,154,.38);background:rgba(82,199,154,.08);}',
      '.wmt-rx{font-size:12px;line-height:1.42;color:#dce2ee;background:rgba(212,175,106,.07);border-left:2.5px solid #d4af6a;padding:6px 9px;border-radius:0 7px 7px 0;margin-bottom:9px;}',
      '.wmt-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;}',
      '.wmt-btn{appearance:none;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#eef1f6;border-radius:8px;padding:7px 8px;font-size:11.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;transition:background .12s,border-color .12s;}',
      '.wmt-btn:hover{background:rgba(255,255,255,.12);border-color:rgba(212,175,106,.5);}',
      '.wmt-btn kbd{font-size:9.5px;padding:1px 4px;border-radius:4px;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.18);color:#c8d0de;font-family:monospace;}',
      '.wmt-btn.is-approve{background:rgba(82,199,154,.16);border-color:rgba(82,199,154,.45);color:#90f0c8;}',
      '.wmt-btn.is-cut.is-blocked{opacity:.65;border-style:dashed;}',
      '#' + QUEUE_BAR_ID + '{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:7px 12px;background:rgba(15,17,22,.94);border-bottom:1px solid rgba(255,255,255,.09);color:#dde3ee;font-size:11.5px;}',
      '.wmt-filters{display:flex;flex-wrap:wrap;align-items:center;gap:5px;}',
      '.wmt-filter-btn{appearance:none;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#c8d0de;border-radius:999px;padding:3px 9px;font-size:11px;font-weight:600;cursor:pointer;}',
      '.wmt-filter-btn.is-active{background:rgba(212,175,106,.22);border-color:#d4af6a;color:#ffe6b3;}',
      '.wmt-q-right{display:flex;flex-wrap:wrap;align-items:center;gap:8px;}',
      '.wmt-q-step{appearance:none;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#eef1f6;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;}',
      '.wmt-q-pos{font-size:11px;color:#aeb7c7;font-variant-numeric:tabular-nums;}',
      '.wmt-meter{display:flex;align-items:center;gap:6px;font-size:11px;font-variant-numeric:tabular-nums;}',
      '.wmt-meter-track{width:84px;height:6px;border-radius:999px;background:rgba(255,255,255,.1);overflow:hidden;}',
      '.wmt-meter-fill{height:100%;background:linear-gradient(90deg,#52c79a,#d4af6a);border-radius:999px;transition:width .2s;}',
      '.wmt-export-btn{appearance:none;border:1px solid rgba(212,175,106,.45);background:rgba(212,175,106,.12);color:#f0d69b;border-radius:6px;padding:3px 9px;font-size:11px;font-weight:600;cursor:pointer;}',
      '#' + TOAST_ID + '{position:fixed;bottom:22px;left:50%;transform:translateX(-50%) translateY(14px);opacity:0;pointer-events:none;z-index:2147483640;padding:8px 14px;border-radius:9px;background:#1a1e28;color:#f3f5f8;border:1px solid rgba(255,255,255,.16);font-size:12.5px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.4);transition:opacity .18s,transform .18s;}',
      '#' + TOAST_ID + '.is-open{opacity:1;transform:translateX(-50%) translateY(0);}',
      '#' + TOAST_ID + '.is-ok{border-color:rgba(82,199,154,.55);}',
      '#' + TOAST_ID + '.is-warn{border-color:rgba(235,94,85,.65);background:#2a181a;color:#ffd8d6;}'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Rendering                                                             */
  /* -------------------------------------------------------------------------- */
  function ensureCard() {
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return null;
    var existing = doc.getElementById(CARD_ID);
    if (existing) return existing;

    var host = wm.querySelector('#wm-rail-body') ||
      wm.querySelector('.wm-rail-scroll') ||
      wm.querySelector('.wm-rail-panel[data-rail-panel="compose"]') ||
      wm.querySelector('.wm-rail');
    if (!host) return null;

    var card = doc.createElement('section');
    card.id = CARD_ID;
    card.setAttribute('aria-label', 'Per-Paragraph Live Triage Card');
    if (host.firstChild) host.insertBefore(card, host.firstChild);
    else host.appendChild(card);

    card.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-wmt-action]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-wmt-action');
      if (act === 'approve') approveAndNext();
      else if (act === 'voice') boostVoice();
      else if (act === 'variation') createVariation();
      else if (act === 'cut') queueCutBackmatter();
    });
    return card;
  }

  function renderCard() {
    var card = ensureCard();
    if (!card) return;
    var live = readActiveFromDom();
    state.activePid = live.pid || state.activePid;
    state.activePara = live.para;
    state.activeText = live.text;

    var entry = getTriageForPara(state.activePid, live.para, live.text);
    var vm = VERDICT_META[entry.verdict] || VERDICT_META.POLISH;
    var isReviewed = !!state.session.reviewed[entry.p_id];
    var cutBlocked = entry.voice_protected || entry.isPillar;

    var chips = [
      { lbl: 'Slop', val: entry.slop, hot: entry.slop >= 45, good: entry.slop <= 18 },
      { lbl: 'Voice-DNA %', val: entry.voice_dna_pct + '%', hot: entry.voice_dna_pct < 40, good: entry.voice_dna_pct >= 70 },
      { lbl: 'Pillar Cascade', val: entry.pillar_cascade, hot: false, good: entry.pillar_cascade > 0 },
      { lbl: 'Info-Gain', val: entry.info_gain, hot: entry.info_gain < 35, good: entry.info_gain >= 65 },
      { lbl: 'Armor Risk', val: entry.armor_risk, hot: entry.armor_risk >= 55, good: entry.armor_risk <= 20 },
      { lbl: 'Max Breath', val: entry.max_breath + 'w', hot: entry.max_breath >= 35, good: entry.max_breath > 0 && entry.max_breath <= 24 }
    ];

    var chipsHtml = '';
    for (var i = 0; i < chips.length; i++) {
      var c = chips[i];
      chipsHtml += '<div class="wmt-chip' + (c.hot ? ' is-hot' : (c.good ? ' is-good' : '')) + '">' +
        '<span class="wmt-chip-lbl">' + esc(c.lbl) + '</span>' +
        '<span class="wmt-chip-val">' + esc(c.val) + '</span>' +
        '</div>';
    }

    card.innerHTML =
      '<div class="wmt-head">' +
        '<span class="wmt-verdict is-' + esc(vm.cls) + '">' + esc(vm.icon + ' ' + vm.label) + (isReviewed ? ' \u2713' : '') + '</span>' +
        '<span class="wmt-priority">Priority <strong>' + esc(entry.priority) + '</strong>/100</span>' +
      '</div>' +
      '<div class="wmt-chips">' + chipsHtml + '</div>' +
      '<div class="wmt-rx" title="1-line editorial prescription">' + esc(entry.rx) + '</div>' +
      '<div class="wmt-actions">' +
        '<button type="button" class="wmt-btn is-approve" data-wmt-action="approve" title="Approve & Jump Next (A)">\u2705 Approve &amp; Next <kbd>A</kbd></button>' +
        '<button type="button" class="wmt-btn" data-wmt-action="voice" title="Increase My Voice (V)">\uD83E\uDDEC Boost Voice <kbd>V</kbd></button>' +
        '<button type="button" class="wmt-btn" data-wmt-action="variation" title="Create Variation (F)">\u2728 Variation <kbd>F</kbd></button>' +
        '<button type="button" class="wmt-btn is-cut' + (cutBlocked ? ' is-blocked' : '') + '" data-wmt-action="cut" title="Queue CUT_BACKMATTER (B)' + (cutBlocked ? ' — protected' : '') + '">\uD83D\uDCE6 Cut / Backmatter <kbd>B</kbd></button>' +
      '</div>';
  }

  function ensureQueueBar() {
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return null;
    var existing = doc.getElementById(QUEUE_BAR_ID);
    if (existing) return existing;

    var bar = doc.createElement('div');
    bar.id = QUEUE_BAR_ID;
    bar.setAttribute('aria-label', 'Smart Triage Queue Bar');

    var pane = wm.querySelector('.wm-reader-pane');
    var stage = wm.querySelector('#wm-reader-stage');
    if (pane && stage) pane.insertBefore(bar, stage);
    else if (pane) pane.insertBefore(bar, pane.firstChild);
    else wm.insertBefore(bar, wm.firstChild);

    bar.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-wmt-filter], [data-wmt-nav], [data-wmt-export]') : null;
      if (!t) return;
      if (t.hasAttribute('data-wmt-filter')) {
        state.activeFilter = t.getAttribute('data-wmt-filter') || 'all';
        rebuildQueue();
        renderQueueBar();
        if (state.queuePids.length) jumpToPid(state.queuePids[0]);
      } else if (t.hasAttribute('data-wmt-nav')) {
        stepQueue(t.getAttribute('data-wmt-nav') === 'prev' ? -1 : 1);
      } else if (t.hasAttribute('data-wmt-export')) {
        exportSessionJson();
      }
    });
    return bar;
  }

  function renderQueueBar() {
    var bar = ensureQueueBar();
    if (!bar) return;

    var fHtml = '';
    for (var i = 0; i < FILTERS.length; i++) {
      var f = FILTERS[i];
      var active = state.activeFilter === f.id;
      fHtml += '<button type="button" class="wmt-filter-btn' + (active ? ' is-active' : '') + '" data-wmt-filter="' + esc(f.id) + '">' + esc(f.label) + '</button>';
    }

    var reviewedCount = Object.keys(state.session.reviewed).length;
    var total = Math.max(1, state.totalCount || state.triageList.length || DEFAULT_TOTAL_PARAS);
    var pct = clamp(Math.round((reviewedCount / total) * 1000) / 10, 0, 100);
    var qIdx = state.queuePids.indexOf(state.activePid);
    var qLabel = state.queuePids.length ? ((qIdx >= 0 ? qIdx + 1 : 0) + ' / ' + state.queuePids.length) : '0 / 0';

    bar.innerHTML =
      '<div class="wmt-filters">' + fHtml + '</div>' +
      '<div class="wmt-q-right">' +
        '<button type="button" class="wmt-q-step" data-wmt-nav="prev" title="Previous in queue">\u2039</button>' +
        '<span class="wmt-q-pos" title="Position in worst-priority-first queue">' + esc(qLabel) + '</span>' +
        '<button type="button" class="wmt-q-step" data-wmt-nav="next" title="Next in queue">\u203A</button>' +
        '<div class="wmt-meter" title="Session triage progress">' +
          '<span>Reviewed: <strong>' + esc(fmtNum(reviewedCount)) + '</strong> / ' + esc(fmtNum(total)) + ' (' + esc(pct) + '%)</span>' +
          '<span class="wmt-meter-track"><span class="wmt-meter-fill" style="width:' + esc(pct) + '%"></span></span>' +
        '</div>' +
        '<button type="button" class="wmt-export-btn" data-wmt-export="1">\uD83D\uDCE4 Export Session JSON</button>' +
      '</div>';
  }

  /* -------------------------------------------------------------------------- */
  /*  Keyboard Shortcuts                                                        */
  /* -------------------------------------------------------------------------- */
  function onKeyDown(e) {
    if (!e || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!isWorkModeOpen()) return;
    if (isTypingTarget(e.target) || isTypingTarget(doc.activeElement)) return;

    var key = String(e.key || '').toLowerCase();
    if (key === 'a') {
      e.preventDefault();
      e.stopImmediatePropagation();
      approveAndNext();
    } else if (key === 'v') {
      e.preventDefault();
      e.stopImmediatePropagation();
      boostVoice();
    } else if (key === 'f' && e.shiftKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.open === 'function') {
        var lv = readActiveFromDom();
        global.WorkModeLab.open('variety', { p_id: lv.pid || state.activePid, text: lv.text || state.activeText, para: lv.para || state.activePara });
      }
    } else if (key === 'f') {
      e.preventDefault();
      e.stopImmediatePropagation();
      createVariation();
    } else if (key === 'd') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (global.WorkModeLab && typeof global.WorkModeLab.restoreDefault === 'function') {
        global.WorkModeLab.restoreDefault();
      }
    } else if (key === 'b') {
      e.preventDefault();
      e.stopImmediatePropagation();
      queueCutBackmatter();
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Lifecycle & Observers                                                     */
  /* -------------------------------------------------------------------------- */
  function scheduleSync() {
    if (state.syncScheduled) return;
    state.syncScheduled = true;
    var raf = global.requestAnimationFrame || function (cb) { return global.setTimeout(cb, 16); };
    raf(function () {
      state.syncScheduled = false;
      sync();
    });
  }

  function sync() {
    var wm = doc.getElementById('work-mode');
    if (!wm) return;
    state.wmRoot = wm;
    injectStyles();
    if (!state.triageList.length) loadTriageData();
    renderQueueBar();
    renderCard();
  }

  function attachWmObserver(wm) {
    if (!wm || state.wmObserver === wm) return;
    if (typeof global.MutationObserver !== 'function') return;
    try {
      var obs = new global.MutationObserver(function (mutations) {
        var relevant = false;
        for (var i = 0; i < mutations.length; i++) {
          var t = mutations[i] && mutations[i].target;
          if (!t) continue;
          if (t.closest && (t.closest('#' + CARD_ID) || t.closest('#' + QUEUE_BAR_ID) || t.closest('#' + TOAST_ID))) {
            continue;
          }
          relevant = true;
          break;
        }
        if (relevant) scheduleSync();
      });
      obs.observe(wm, {
        attributes: true,
        attributeFilter: ['class', 'hidden', 'aria-hidden'],
        childList: true,
        subtree: true
      });
      state.wmObserver = wm;
    } catch (e) { /* ignore */ }
  }

  function boot() {
    if (state.booted) return;
    state.booted = true;
    loadSession();
    loadTriageData();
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

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot);
  else boot();

  global.WorkModeTriageHUD = {
    version: '7.0',
    refresh: sync,
    reloadData: function () {
      state.triageMap = {};
      state.triageList = [];
      loadTriageData();
      sync();
    },
    getActiveTriage: function () {
      var live = readActiveFromDom();
      return getTriageForPara(live.pid || state.activePid, live.para, live.text);
    },
    getSession: function () {
      return state.session;
    },
    setFilter: function (filterId) {
      state.activeFilter = filterId || 'all';
      rebuildQueue();
      renderQueueBar();
      return state.queuePids.slice();
    },
    getQueue: function () {
      return state.queuePids.slice();
    },
    approveAndNext: approveAndNext,
    boostVoice: boostVoice,
    createVariation: createVariation,
    queueCutBackmatter: queueCutBackmatter,
    exportSessionJson: exportSessionJson
  };
})(typeof window !== 'undefined' ? window : globalThis);
