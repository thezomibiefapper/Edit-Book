/* ============================================================================
   ANTI-PHILOSOPHY — Work Mode Power Pack (work_mode_power.js)
   6 high-impact, non-destructive Work Mode productivity upgrades:
     1. Smart Paragraph Filter Strip (#wmp-filter-bar) with live counts + Next Match
     2. Resizable Right Rail Drag Handle (310–600px, localStorage persisted)
     3. Mini Inline TTS Control Pill in .wm-toolbar (Play/Pause, Stop, Rate cycle)
     4. Right-Rail Quick Glance Bar (#wmp-glance) sticky telemetry strip
     5. Paragraph Action Upgrades (Pin button + click-to-copy P_ID-Hash chips)
     6. Vim J / K Navigation + Section Time Remaining (~Xm left at 235 wpm)

   Strict guarantees:
     - Zero mutation of window.BOOK_GRAPH or raw manuscript prose
     - Zero editing of work_mode_engine.js
     - Zero mic / speech-input / network calls (output-only TTS)
     - All dynamic HTML escaped via esc()

   Public API:
     window.WorkModePower = { setFilter, nextMatch, resetRailWidth, refresh }
   ========================================================================== */
(function () {
  'use strict';

  if (window.WorkModePower && window.WorkModePower.__wmpLoaded) return;

  var STYLE_ID = 'wmp-styles';
  var FILTER_BAR_ID = 'wmp-filter-bar';
  var GLANCE_ID = 'wmp-glance';
  var TTS_PILL_ID = 'wmp-tts-pill';
  var RESIZER_ID = 'wmp-rail-resizer';
  var TOAST_ID = 'wmp-toast';

  var RAIL_WIDTH_KEY = 'ap_wm_rail_width_v1';
  var QUEUE_STORAGE_KEY = 'ap_v28_user_cmds_queue_v1';
  var RAIL_MIN = 310;
  var RAIL_MAX = 600;
  var READING_WPM = 235;
  var RATE_CYCLE = [1, 1.5, 2, 3, 4, 6];

  var FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'tighten', label: 'TIGHTEN' },
    { id: 'highrank', label: 'High Rank ≥8' },
    { id: 'slop', label: 'Slop ≥15%' },
    { id: 'critics', label: 'Has Critics' },
    { id: 'locked', label: 'Voice-Locked' },
    { id: 'queued', label: 'Queued' }
  ];

  var state = {
    filter: 'all',
    slopCache: {},       // key: pid:len -> number
    paraIntelCache: null,
    seedIntelCache: null,
    queueSetCache: null,
    queueCacheAt: 0,
    lastActivePid: '',
    lastMatchIndex: -1,
    wiredRoot: null,
    observers: [],
    refreshTimer: 0,
    toastTimer: 0,
    dragging: false
  };

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function $(id) {
    return document.getElementById(id);
  }

  function getRoot() {
    return $('work-mode');
  }

  function isWorkModeOpen() {
    var root = getRoot();
    if (!root) return false;
    if (root.hidden) return false;
    if (root.classList.contains('is-open')) return true;
    var cs = window.getComputedStyle ? window.getComputedStyle(root) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    return true;
  }

  function showToast(msg, tone) {
    var root = getRoot() || document.body;
    if (!root) return;
    var el = $(TOAST_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wmp-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      root.appendChild(el);
    } else if (el.parentNode !== root) {
      root.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.setAttribute('data-tone', tone || 'gold');
    el.classList.add('is-show');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.classList.remove('is-show');
    }, 1700);
  }

  function readJsonScript(id, fallback) {
    var el = $(id);
    if (!el) return fallback;
    try {
      var parsed = JSON.parse(el.textContent || '');
      return parsed == null ? fallback : parsed;
    } catch (_e) {
      return fallback;
    }
  }

  function getParaIntelMap() {
    if (state.paraIntelCache) return state.paraIntelCache;
    state.paraIntelCache = readJsonScript('data-para-intel', {});
    return state.paraIntelCache;
  }

  function getSeedIntelList() {
    if (state.seedIntelCache) return state.seedIntelCache;
    var list = readJsonScript('data-seed-intel', []);
    state.seedIntelCache = Array.isArray(list) ? list : [];
    return state.seedIntelCache;
  }

  function getAllIntelItems() {
    var seed = getSeedIntelList();
    var cloud = [];
    try {
      if (window.CloudSync && typeof window.CloudSync.getIntelList === 'function') {
        var res = window.CloudSync.getIntelList();
        if (Array.isArray(res)) cloud = res;
      }
    } catch (_e) {}
    return cloud.length ? seed.concat(cloud) : seed;
  }

  function buildCriticPidSet() {
    var items = getAllIntelItems();
    var map = Object.create(null);
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it || typeof it !== 'object') continue;
      var pids = [];
      if (it.p_id) pids.push(String(it.p_id));
      if (it.target_p_id) pids.push(String(it.target_p_id));
      if (it.pid) pids.push(String(it.pid));
      if (Array.isArray(it.p_ids)) {
        for (var j = 0; j < it.p_ids.length; j++) pids.push(String(it.p_ids[j]));
      }
      if (Array.isArray(it.targets)) {
        for (var k = 0; k < it.targets.length; k++) {
          var t = it.targets[k];
          if (typeof t === 'string') pids.push(t);
          else if (t && t.p_id) pids.push(String(t.p_id));
        }
      }
      for (var m = 0; m < pids.length; m++) {
        var pid = pids[m].trim();
        if (pid) map[pid] = true;
      }
    }
    return map;
  }

  function getQueuedPidSet(force) {
    var now = Date.now();
    if (!force && state.queueSetCache && (now - state.queueCacheAt) < 1200) {
      return state.queueSetCache;
    }
    var set = Object.create(null);
    var addList = function (arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var c = arr[i];
        if (!c || typeof c !== 'object') continue;
        var pid = c.p_id || c.P_ID || c.pid || c.target_pid || '';
        if (pid) set[String(pid).trim()] = true;
      }
    };
    try {
      if (window.CloudSync && typeof window.CloudSync.getUserCommands === 'function') {
        var live = window.CloudSync.getUserCommands();
        if (Array.isArray(live)) addList(live);
      }
    } catch (_e) {}
    try {
      var raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) addList(parsed);
        else if (parsed && Array.isArray(parsed.commands)) addList(parsed.commands);
      }
    } catch (_e2) {}
    state.queueSetCache = set;
    state.queueCacheAt = now;
    return set;
  }

  function getSlopForPara(paraEl) {
    if (!paraEl) return 0;
    var pid = paraEl.getAttribute('data-pid') || '';
    var textEl = paraEl.querySelector('.wm-para-text');
    var text = textEl ? (textEl.textContent || '') : (paraEl.textContent || '');
    var key = pid + ':' + text.length;
    if (Object.prototype.hasOwnProperty.call(state.slopCache, key)) {
      return state.slopCache[key];
    }
    var score = 0;
    try {
      if (window.WorkModeLab && typeof window.WorkModeLab.getSlopScore === 'function') {
        var res = window.WorkModeLab.getSlopScore(text);
        if (typeof res === 'number' && !isNaN(res)) {
          score = Math.round(res);
        } else if (res && typeof res.score === 'number') {
          score = Math.round(res.score);
        }
      } else {
        // Fallback: check cached badge inside paragraph if present
        var badge = paraEl.querySelector('[data-slop-score]');
        if (badge) {
          score = Math.round(parseFloat(badge.getAttribute('data-slop-score')) || 0);
        }
      }
    } catch (_e) {
      score = 0;
    }
    state.slopCache[key] = score;
    return score;
  }

  function getParaMeta(paraEl, criticPidSet, queuedPidSet) {
    var pid = String(paraEl.getAttribute('data-pid') || '').trim();
    var wmi = null;
    try {
      if (window.WorkModeIntel && typeof window.WorkModeIntel.getIntelForPid === 'function' && pid) {
        wmi = window.WorkModeIntel.getIntelForPid(pid);
      }
    } catch (_e) {}

    var piMap = getParaIntelMap();
    var pi = (pid && piMap && piMap[pid]) ? piMap[pid] : null;

    var verdict = (wmi && wmi.verdict) || (pi && pi.verdict) || '';
    var harshScore = Number((wmi && wmi.harshScore != null) ? wmi.harshScore : ((pi && pi.harsh_score != null) ? pi.harsh_score : 0));
    var rank = Number((wmi && wmi.rank != null) ? wmi.rank : 0);
    var links = (wmi && wmi.counts && wmi.counts.links != null) ? Number(wmi.counts.links) : 0;
    var criticsCount = (wmi && wmi.counts && wmi.counts.criticsTotal != null)
      ? Number(wmi.counts.criticsTotal)
      : (criticPidSet && criticPidSet[pid] ? 1 : 0);
    var hasCritics = criticsCount > 0 || !!(criticPidSet && criticPidSet[pid]);

    var voiceLocked = !!(
      (wmi && wmi.voiceLocked) ||
      paraEl.querySelector('.wm-chip-lock')
    );
    var queued = !!(pid && queuedPidSet && queuedPidSet[pid]);
    var tighten = String(verdict).toUpperCase() === 'TIGHTEN' || harshScore >= 35;
    var slop = getSlopForPara(paraEl);

    return {
      pid: pid,
      verdict: verdict,
      harshScore: harshScore,
      tighten: tighten,
      rank: rank,
      slop: slop,
      links: links,
      criticsCount: criticsCount,
      hasCritics: hasCritics,
      voiceLocked: voiceLocked,
      queued: queued
    };
  }

  function matchesFilter(meta, filterId) {
    switch (filterId) {
      case 'tighten': return meta.tighten;
      case 'highrank': return meta.rank >= 8;
      case 'slop': return meta.slop >= 15;
      case 'critics': return meta.hasCritics;
      case 'locked': return meta.voiceLocked;
      case 'queued': return meta.queued;
      case 'all':
      default:
        return true;
    }
  }

  function countWords(text) {
    var t = String(text || '').trim();
    if (!t) return 0;
    return t.split(/\s+/).length;
  }

  function computeRemainingText(paras) {
    if (!paras || !paras.length) return '';
    var startIdx = 0;
    for (var i = 0; i < paras.length; i++) {
      if (paras[i].classList.contains('is-active')) {
        startIdx = i;
        break;
      }
    }
    var words = 0;
    for (var j = startIdx; j < paras.length; j++) {
      var textEl = paras[j].querySelector('.wm-para-text');
      words += countWords(textEl ? textEl.textContent : paras[j].textContent);
    }
    if (words <= 0) return 'Done';
    var mins = words / READING_WPM;
    if (mins < 1) return '<1m left in section';
    return '~' + Math.round(mins) + 'm left in section';
  }

  /* -------------------------------------------------------------------------
     SCOPED CSS (obsidian / parchment / midnight compatible)
     ------------------------------------------------------------------------- */
  function injectStyles() {
    if ($(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      /* 1. Smart Paragraph Filter Strip */
      '#work-mode #wmp-filter-bar {',
      '  flex: 0 0 auto;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 6px 20px;',
      '  overflow-x: auto;',
      '  scrollbar-width: none;',
      '  border-bottom: 1px solid var(--border-subtle, rgba(212,175,106,0.14));',
      '  background: color-mix(in srgb, var(--wm-glass-bg, rgba(16,18,26,0.78)) 86%, transparent);',
      '  backdrop-filter: blur(14px) saturate(130%);',
      '  -webkit-backdrop-filter: blur(14px) saturate(130%);',
      '  z-index: 6;',
      '}',
      '#work-mode #wmp-filter-bar::-webkit-scrollbar { display: none; }',
      '#work-mode .wmp-filter-pill {',
      '  appearance: none;',
      '  flex: 0 0 auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  height: 24px;',
      '  padding: 0 9px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wm-card-border, rgba(212,175,106,0.18));',
      '  background: var(--bg-input, rgba(255,255,255,0.04));',
      '  color: var(--text-secondary, rgba(235,230,220,0.78));',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 11px;',
      '  font-weight: 600;',
      '  letter-spacing: 0.01em;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, border-color 140ms ease, color 140ms ease, transform 120ms ease;',
      '}',
      '#work-mode .wmp-filter-pill:hover {',
      '  color: var(--text-primary, #f6f2e8);',
      '  border-color: rgba(212,175,106,0.42);',
      '  background: rgba(212,175,106,0.10);',
      '}',
      '#work-mode .wmp-filter-pill.is-active {',
      '  color: #171105;',
      '  border-color: rgba(246,204,112,0.75);',
      '  background: linear-gradient(180deg, #f3c868 0%, #d8a13d 100%);',
      '  box-shadow: 0 2px 10px rgba(212,175,106,0.22);',
      '}',
      '#work-mode .wmp-filter-count {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-variant-numeric: tabular-nums;',
      '  opacity: 0.8;',
      '}',
      '#work-mode .wmp-filter-pill.is-active .wmp-filter-count { opacity: 0.92; font-weight: 700; }',
      '#work-mode .wmp-filter-pill.is-zero:not(.is-active) { opacity: 0.48; }',
      '#work-mode .wmp-next-match {',
      '  appearance: none;',
      '  flex: 0 0 auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  height: 24px;',
      '  padding: 0 9px;',
      '  margin-left: 2px;',
      '  border-radius: 999px;',
      '  border: 1px solid rgba(212,175,106,0.42);',
      '  background: rgba(212,175,106,0.13);',
      '  color: var(--accent-gold, #f0c36d);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 11px;',
      '  font-weight: 700;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: filter 140ms ease, transform 120ms ease;',
      '}',
      '#work-mode .wmp-next-match:hover:not(:disabled) { filter: brightness(1.12); transform: translateY(-1px); }',
      '#work-mode .wmp-next-match:disabled { opacity: 0.4; cursor: default; }',
      '#work-mode .wmp-time-left {',
      '  margin-left: auto;',
      '  flex: 0 0 auto;',
      '  padding: 2px 8px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wm-card-border, rgba(212,175,106,0.14));',
      '  background: transparent;',
      '  color: var(--text-muted, rgba(230,224,210,0.58));',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '}',
      /* Graceful dimming */
      '#work-mode .wm-para.wmp-dim {',
      '  opacity: 0.24;',
      '  filter: saturate(0.45);',
      '  transition: opacity 180ms ease, filter 180ms ease;',
      '}',
      '#work-mode .wm-para.wmp-dim:hover { opacity: 0.72; filter: none; }',
      '#work-mode .wm-para.wmp-match {',
      '  transition: opacity 180ms ease, box-shadow 180ms ease;',
      '}',
      '#work-mode .wm-para.wmp-match-flash {',
      '  box-shadow: 0 0 0 2px rgba(240,195,109,0.72), 0 8px 28px rgba(212,175,106,0.18) !important;',
      '}',

      '/* 2. Resizable Right Rail Drag Handle */',
      '#work-mode .wm-body { position: relative; }',
      '#work-mode:not(.is-rail-collapsed):not(.is-wm-fullscreen) .wm-body.wmp-has-rail-width {',
      '  grid-template-columns: minmax(0, 1fr) var(--wmp-rail-width, 380px) !important;',
      '}',
      '#work-mode.is-rail-collapsed .wm-body,',
      '#work-mode.is-rail-collapsed .wm-body.wmp-has-rail-width,',
      '#work-mode.is-wm-fullscreen .wm-body,',
      '#work-mode.is-wm-fullscreen .wm-body.wmp-has-rail-width {',
      '  grid-template-columns: minmax(0, 1fr) !important;',
      '}',
      '#work-mode.is-rail-collapsed #wmp-rail-resizer,',
      '#work-mode.is-wm-fullscreen #wmp-rail-resizer {',
      '  display: none !important;',
      '}',
      '#work-mode #wmp-rail-resizer {',
      '  position: absolute;',
      '  top: 0;',
      '  bottom: 0;',
      '  width: 7px;',
      '  transform: translateX(-3px);',
      '  cursor: col-resize;',
      '  z-index: 28;',
      '  background: transparent;',
      '  transition: background 140ms ease;',
      '  touch-action: none;',
      '}',
      '#work-mode #wmp-rail-resizer::after {',
      '  content: "";',
      '  position: absolute;',
      '  top: 0;',
      '  bottom: 0;',
      '  left: 3px;',
      '  width: 1px;',
      '  background: transparent;',
      '  transition: background 140ms ease, box-shadow 140ms ease;',
      '}',
      '#work-mode #wmp-rail-resizer:hover::after,',
      '#work-mode #wmp-rail-resizer.is-dragging::after {',
      '  width: 2px;',
      '  left: 2.5px;',
      '  background: var(--accent-gold, #e9bc65);',
      '  box-shadow: 0 0 10px rgba(233,188,101,0.5);',
      '}',
      'body.wmp-resizing-rail, body.wmp-resizing-rail * { cursor: col-resize !important; user-select: none !important; }',
      '@media (max-width: 900px) { #work-mode #wmp-rail-resizer { display: none !important; } }',

      /* 3. Mini Inline TTS Control Pill */
      '#work-mode #wmp-tts-pill {',
      '  flex: 0 0 auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 3px;',
      '  height: 30px;',
      '  padding: 0 5px 0 7px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wm-card-border, rgba(212,175,106,0.2));',
      '  background: var(--bg-input, rgba(16,18,26,0.65));',
      '  backdrop-filter: blur(12px);',
      '  -webkit-backdrop-filter: blur(12px);',
      '}',
      '#work-mode .wmp-tts-dot {',
      '  width: 6px;',
      '  height: 6px;',
      '  border-radius: 50%;',
      '  background: var(--text-muted, rgba(220,215,205,0.35));',
      '  margin-right: 2px;',
      '  transition: background 150ms ease, box-shadow 150ms ease;',
      '}',
      '#work-mode .wmp-tts-dot.is-speaking {',
      '  background: #f3c868;',
      '  box-shadow: 0 0 0 0 rgba(243,200,104,0.7);',
      '  animation: wmpPulse 1.25s ease-in-out infinite;',
      '}',
      '@keyframes wmpPulse {',
      '  0% { box-shadow: 0 0 0 0 rgba(243,200,104,0.65); }',
      '  70% { box-shadow: 0 0 0 6px rgba(243,200,104,0); }',
      '  100% { box-shadow: 0 0 0 0 rgba(243,200,104,0); }',
      '}',
      '#work-mode .wmp-tts-btn {',
      '  appearance: none;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  min-width: 22px;',
      '  height: 22px;',
      '  padding: 0 5px;',
      '  border: 0;',
      '  border-radius: 999px;',
      '  background: transparent;',
      '  color: var(--text-primary, #f4efe4);',
      '  font-family: var(--font-sans, system-ui, sans-serif);',
      '  font-size: 11px;',
      '  font-weight: 700;',
      '  cursor: pointer;',
      '  transition: background 120ms ease, color 120ms ease;',
      '}',
      '#work-mode .wmp-tts-btn:hover:not(:disabled) { background: rgba(212,175,106,0.16); color: var(--accent-gold, #f3c868); }',
      '#work-mode .wmp-tts-btn:disabled { opacity: 0.35; cursor: default; }',
      '#work-mode .wmp-tts-rate-btn {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-variant-numeric: tabular-nums;',
      '  color: var(--accent-gold, #f0c36d);',
      '  border-left: 1px solid var(--wm-card-border, rgba(212,175,106,0.18));',
      '  border-radius: 0 999px 999px 0;',
      '  padding: 0 7px 0 6px;',
      '}',

      /* 4. Right-Rail Quick Glance Bar */
      '#work-mode #wmp-glance {',
      '  position: sticky;',
      '  top: -12px;',
      '  z-index: 16;',
      '  display: grid;',
      '  grid-template-columns: repeat(4, minmax(0, 1fr));',
      '  gap: 4px;',
      '  margin: -4px 0 2px;',
      '  padding: 6px 4px;',
      '  border-radius: 10px;',
      '  border: 1px solid var(--wm-card-border, rgba(212,175,106,0.18));',
      '  background: color-mix(in srgb, var(--wm-glass-bg, rgba(16,18,26,0.92)) 94%, transparent);',
      '  backdrop-filter: blur(18px) saturate(140%);',
      '  -webkit-backdrop-filter: blur(18px) saturate(140%);',
      '  box-shadow: 0 6px 18px rgba(0,0,0,0.22);',
      '}',
      '#work-mode .wmp-glance-chip {',
      '  appearance: none;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 3px;',
      '  height: 24px;',
      '  padding: 0 4px;',
      '  border-radius: 7px;',
      '  border: 1px solid transparent;',
      '  background: var(--bg-input, rgba(255,255,255,0.04));',
      '  color: var(--text-secondary, rgba(235,230,220,0.82));',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-weight: 600;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  overflow: hidden;',
      '  text-overflow: ellipsis;',
      '  cursor: pointer;',
      '  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;',
      '}',
      '#work-mode .wmp-glance-chip:hover {',
      '  color: var(--text-primary, #fff);',
      '  border-color: rgba(212,175,106,0.42);',
      '  background: rgba(212,175,106,0.12);',
      '}',
      '#work-mode .wmp-glance-chip.is-warn { color: #f59e0b; border-color: rgba(245,158,11,0.28); background: rgba(245,158,11,0.08); }',
      '#work-mode .wmp-glance-chip.is-hot { color: #f87171; border-color: rgba(248,113,113,0.32); background: rgba(248,113,113,0.09); }',
      '#work-mode .wmp-glance-chip.is-gold { color: #f3c868; border-color: rgba(243,200,104,0.3); background: rgba(243,200,104,0.09); }',

      /* 5. Paragraph Action Upgrades */
      '#work-mode .wmp-pin-btn {',
      '  margin-left: 4px;',
      '}',
      '#work-mode .wm-chip-copyable { cursor: pointer; transition: filter 120ms ease, transform 120ms ease; }',
      '#work-mode .wm-chip-copyable:hover { filter: brightness(1.18); transform: translateY(-0.5px); }',
      '#work-mode .wm-chip-copied {',
      '  background: rgba(16,185,129,0.22) !important;',
      '  border-color: rgba(16,185,129,0.55) !important;',
      '  color: #6ee7b7 !important;',
      '}',

      /* Toast */
      '#work-mode .wmp-toast {',
      '  position: fixed;',
      '  bottom: 18px;',
      '  left: 50%;',
      '  transform: translateX(-50%) translateY(8px);',
      '  padding: 6px 13px;',
      '  border-radius: 999px;',
      '  border: 1px solid rgba(212,175,106,0.38);',
      '  background: rgba(18,20,28,0.94);',
      '  color: #f6f2e8;',
      '  font-family: var(--font-sans, system-ui, sans-serif);',
      '  font-size: 12px;',
      '  font-weight: 600;',
      '  box-shadow: 0 8px 24px rgba(0,0,0,0.36);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  z-index: 9999;',
      '  transition: opacity 150ms ease, transform 150ms ease;',
      '}',
      '#work-mode .wmp-toast.is-show { opacity: 1; transform: translateX(-50%) translateY(0); }',
      '#work-mode .wmp-toast[data-tone="mint"] { border-color: rgba(16,185,129,0.55); color: #6ee7b7; }',

      /* Parchment Theme overrides */
      'html[data-theme="parchment"] #work-mode #wmp-filter-bar {',
      '  background: rgba(250,245,235,0.9);',
      '  border-bottom-color: rgba(120,96,60,0.18);',
      '}',
      'html[data-theme="parchment"] #work-mode .wmp-filter-pill {',
      '  background: rgba(255,252,245,0.85);',
      '  border-color: rgba(120,96,60,0.22);',
      '  color: #3f3629;',
      '}',
      'html[data-theme="parchment"] #work-mode .wmp-filter-pill:hover {',
      '  background: rgba(180,126,38,0.12);',
      '  border-color: rgba(180,126,38,0.4);',
      '  color: #1d1811;',
      '}',
      'html[data-theme="parchment"] #work-mode .wmp-next-match {',
      '  color: #7c4a08;',
      '  background: rgba(180,126,38,0.14);',
      '  border-color: rgba(180,126,38,0.42);',
      '}',
      'html[data-theme="parchment"] #work-mode .wmp-time-left {',
      '  color: #6b5f4c;',
      '  border-color: rgba(120,96,60,0.2);',
      '}',
      'html[data-theme="parchment"] #work-mode #wmp-tts-pill,',
      'html[data-theme="parchment"] #work-mode #wmp-glance {',
      '  background: rgba(252,248,240,0.94);',
      '  border-color: rgba(120,96,60,0.22);',
      '  box-shadow: 0 4px 16px rgba(28,25,23,0.1);',
      '}',
      'html[data-theme="parchment"] #work-mode .wmp-tts-btn,',
      'html[data-theme="parchment"] #work-mode .wmp-glance-chip { color: #362e23; }',
      'html[data-theme="parchment"] #work-mode .wmp-tts-rate-btn { color: #7c4a08; }',
      'html[data-theme="parchment"] #work-mode .wmp-glance-chip.is-gold { color: #7c4a08; }',
      'html[data-theme="parchment"] #work-mode .wmp-glance-chip.is-warn { color: #92400e; }',
      'html[data-theme="parchment"] #work-mode .wmp-glance-chip.is-hot { color: #991b1b; }',
      'html[data-theme="parchment"] #work-mode .wm-chip-copied { color: #065f46 !important; background: rgba(16,185,129,0.16) !important; }',
      'html[data-theme="parchment"] #work-mode .wmp-toast { background: rgba(34,28,20,0.94); color: #fbf6ec; }',

      /* Midnight Theme overrides */
      'html[data-theme="midnight"] #work-mode #wmp-filter-bar,',
      'html[data-theme="midnight"] #work-mode #wmp-glance {',
      '  background: rgba(13,22,42,0.9);',
      '  border-color: rgba(56,189,248,0.2);',
      '}',
      'html[data-theme="midnight"] #work-mode #wmp-tts-pill {',
      '  background: rgba(13,22,42,0.82);',
      '  border-color: rgba(56,189,248,0.24);',
      '}',
      'html[data-theme="midnight"] #work-mode .wmp-filter-pill {',
      '  background: rgba(20,34,62,0.65);',
      '  border-color: rgba(56,189,248,0.18);',
      '  color: #cbd5e1;',
      '}',
      'html[data-theme="midnight"] #work-mode .wmp-glance-chip {',
      '  background: rgba(20,34,62,0.65);',
      '  color: #cbd5e1;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  /* -------------------------------------------------------------------------
     1. SMART PARAGRAPH FILTER STRIP (#wmp-filter-bar)
     ------------------------------------------------------------------------- */
  function ensureFilterBar(root) {
    var existing = $(FILTER_BAR_ID);
    if (existing) return existing;
    var toolbar = root.querySelector('.wm-toolbar');
    if (!toolbar || !toolbar.parentNode) return null;

    var bar = document.createElement('div');
    bar.id = FILTER_BAR_ID;
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Smart paragraph filters');

    bar.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;
      var pill = target.closest('.wmp-filter-pill');
      if (pill) {
        var fid = pill.getAttribute('data-wmp-filter') || 'all';
        setFilter(fid);
        return;
      }
      if (target.closest('.wmp-next-match')) {
        nextMatch();
      }
    });

    toolbar.parentNode.insertBefore(bar, toolbar.nextSibling);
    return bar;
  }

  function updateFilterStripAndDimming(root) {
    var bar = ensureFilterBar(root);
    var reader = $('wm-reader');
    if (!bar || !reader) return;

    var paras = reader.querySelectorAll('.wm-para');
    var criticPidSet = buildCriticPidSet();
    var queuedPidSet = getQueuedPidSet(false);

    var counts = {
      all: paras.length,
      tighten: 0,
      highrank: 0,
      slop: 0,
      critics: 0,
      locked: 0,
      queued: 0
    };

    var activeFilter = state.filter || 'all';
    var matchCount = 0;

    for (var i = 0; i < paras.length; i++) {
      var pEl = paras[i];
      var meta = getParaMeta(pEl, criticPidSet, queuedPidSet);
      if (meta.tighten) counts.tighten++;
      if (meta.rank >= 8) counts.highrank++;
      if (meta.slop >= 15) counts.slop++;
      if (meta.hasCritics) counts.critics++;
      if (meta.voiceLocked) counts.locked++;
      if (meta.queued) counts.queued++;

      var isMatch = matchesFilter(meta, activeFilter);
      if (isMatch) matchCount++;

      if (activeFilter === 'all') {
        pEl.classList.remove('wmp-dim');
        pEl.classList.remove('wmp-match');
      } else {
        pEl.classList.toggle('wmp-dim', !isMatch);
        pEl.classList.toggle('wmp-match', isMatch);
      }
    }

    var pillsHtml = '';
    for (var f = 0; f < FILTERS.length; f++) {
      var item = FILTERS[f];
      var c = counts[item.id] || 0;
      var active = item.id === activeFilter;
      var cls = 'wmp-filter-pill' + (active ? ' is-active' : '') + (c === 0 && item.id !== 'all' ? ' is-zero' : '');
      pillsHtml +=
        '<button type="button" class="' + cls + '" data-wmp-filter="' + esc(item.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span>' + esc(item.label) + '</span>' +
        '<span class="wmp-filter-count">' + esc(c) + '</span>' +
        '</button>';
    }

    if (activeFilter !== 'all') {
      pillsHtml +=
        '<button type="button" class="wmp-next-match"' + (matchCount === 0 ? ' disabled' : '') + ' title="Jump to next matching paragraph">' +
        'Next Match ↓</button>';
    }

    var timeLeft = computeRemainingText(paras);
    if (timeLeft) {
      pillsHtml += '<span class="wmp-time-left" id="wmp-time-left" title="Estimated reading time at ' + READING_WPM + ' wpm">' + esc(timeLeft) + '</span>';
    }

    bar.innerHTML = pillsHtml;
  }

  function setFilter(filterId) {
    var valid = false;
    for (var i = 0; i < FILTERS.length; i++) {
      if (FILTERS[i].id === filterId) { valid = true; break; }
    }
    state.filter = valid ? filterId : 'all';
    state.lastMatchIndex = -1;
    var root = getRoot();
    if (root) updateFilterStripAndDimming(root);
    return state.filter;
  }

  function nextMatch() {
    var reader = $('wm-reader');
    if (!reader) return false;
    var matches = reader.querySelectorAll(state.filter === 'all' ? '.wm-para' : '.wm-para.wmp-match');
    if (!matches.length) {
      showToast('No matching paragraphs in this section');
      return false;
    }

    // Start after current active match if present
    var idx = -1;
    for (var i = 0; i < matches.length; i++) {
      if (matches[i].classList.contains('is-active')) {
        idx = i;
        break;
      }
    }
    if (idx < 0 && state.lastMatchIndex >= 0 && state.lastMatchIndex < matches.length) {
      idx = state.lastMatchIndex;
    }
    var nextIdx = (idx + 1) % matches.length;
    state.lastMatchIndex = nextIdx;
    var target = matches[nextIdx];
    try {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (_e) {
      target.scrollIntoView();
    }
    target.classList.add('wmp-match-flash');
    setTimeout(function () { target.classList.remove('wmp-match-flash'); }, 900);
    // Activate paragraph non-destructively via existing click handler
    var textEl = target.querySelector('.wm-para-text');
    if (textEl) textEl.click();
    return true;
  }

  /* -------------------------------------------------------------------------
     2. RESIZABLE RIGHT RAIL DRAG HANDLE
     ------------------------------------------------------------------------- */
  function positionResizer(root) {
    var resizer = $(RESIZER_ID);
    var rail = root.querySelector('.wm-rail');
    var body = root.querySelector('.wm-body');
    if (!resizer || !rail || !body) return;
    var railRect = rail.getBoundingClientRect();
    var bodyRect = body.getBoundingClientRect();
    if (railRect.width > 0 && bodyRect.width > 0) {
      resizer.style.left = Math.round(railRect.left - bodyRect.left) + 'px';
    }
  }

  function applyRailWidth(root, widthPx) {
    var body = root.querySelector('.wm-body');
    if (!body) return;
    var w = Math.max(RAIL_MIN, Math.min(RAIL_MAX, Math.round(widthPx)));
    body.classList.add('wmp-has-rail-width');
    body.style.setProperty('--wmp-rail-width', w + 'px');
    positionResizer(root);
  }

  function resetRailWidth() {
    try { window.localStorage.removeItem(RAIL_WIDTH_KEY); } catch (_e) {}
    var root = getRoot();
    if (!root) return;
    var body = root.querySelector('.wm-body');
    if (body) {
      body.classList.remove('wmp-has-rail-width');
      body.style.removeProperty('--wmp-rail-width');
    }
    positionResizer(root);
    showToast('Rail width reset');
  }

  function ensureResizer(root) {
    var body = root.querySelector('.wm-body');
    var rail = root.querySelector('.wm-rail');
    if (!body || !rail) return null;

    var resizer = $(RESIZER_ID);
    if (!resizer) {
      resizer = document.createElement('div');
      resizer.id = RESIZER_ID;
      resizer.setAttribute('role', 'separator');
      resizer.setAttribute('aria-orientation', 'vertical');
      resizer.setAttribute('aria-label', 'Resize workbench rail (double-click to reset)');
      resizer.title = 'Drag to resize rail (double-click to reset)';
      body.appendChild(resizer);

      resizer.addEventListener('dblclick', function (e) {
        e.preventDefault();
        resetRailWidth();
      });

      resizer.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        state.dragging = true;
        resizer.classList.add('is-dragging');
        document.body.classList.add('wmp-resizing-rail');

        var startX = e.clientX;
        var startWidth = rail.getBoundingClientRect().width;

        function onMove(ev) {
          var dx = startX - ev.clientX;
          var next = Math.max(RAIL_MIN, Math.min(RAIL_MAX, Math.round(startWidth + dx)));
          applyRailWidth(root, next);
        }

        function onUp() {
          state.dragging = false;
          resizer.classList.remove('is-dragging');
          document.body.classList.remove('wmp-resizing-rail');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          try {
            var finalW = Math.round(rail.getBoundingClientRect().width);
            window.localStorage.setItem(RAIL_WIDTH_KEY, String(Math.max(RAIL_MIN, Math.min(RAIL_MAX, finalW))));
          } catch (_e) {}
          positionResizer(root);
        }

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    }

    // Restore persisted width if present
    try {
      var saved = parseInt(window.localStorage.getItem(RAIL_WIDTH_KEY) || '', 10);
      if (saved && saved >= RAIL_MIN && saved <= RAIL_MAX) {
        applyRailWidth(root, saved);
      } else {
        positionResizer(root);
      }
    } catch (_e) {
      positionResizer(root);
    }

    return resizer;
  }

  /* -------------------------------------------------------------------------
     3. MINI INLINE TTS CONTROL PILL (#wmp-tts-pill)
     ------------------------------------------------------------------------- */
  function readCurrentTtsRate() {
    var nativeRate = $('wm-tts-rate') || $('wm-rate-slider');
    if (nativeRate && nativeRate.value != null) {
      var v = parseFloat(nativeRate.value);
      if (!isNaN(v) && v > 0) return v;
    }
    var readout = $('wm-rate-readout');
    if (readout) {
      var m = (readout.textContent || '').match(/[\d.]+/);
      if (m) return parseFloat(m[0]) || 1;
    }
    return 1;
  }

  function applyTtsRate(nextRate) {
    // Prefer preset button click if an exact match exists so engine updates all UI
    var presets = $('wm-presets');
    if (presets) {
      var btns = presets.querySelectorAll('.wm-preset-btn');
      for (var i = 0; i < btns.length; i++) {
        var r = parseFloat(btns[i].getAttribute('data-rate'));
        if (Math.abs(r - nextRate) < 0.01) {
          btns[i].click();
          return;
        }
      }
    }
    var nativeRate = $('wm-tts-rate') || $('wm-rate-slider');
    if (nativeRate) {
      nativeRate.value = String(nextRate);
      nativeRate.dispatchEvent(new Event('input', { bubbles: true }));
      nativeRate.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function ensureTtsPill(root) {
    var pill = $(TTS_PILL_ID);
    if (!pill) {
      var toolbarRight = root.querySelector('.wm-toolbar-right');
      if (!toolbarRight) return null;

      pill = document.createElement('div');
      pill.id = TTS_PILL_ID;
      pill.setAttribute('role', 'group');
      pill.setAttribute('aria-label', 'Mini TTS controls');
      pill.innerHTML =
        '<span class="wmp-tts-dot" id="wmp-tts-dot" aria-hidden="true"></span>' +
        '<button type="button" class="wmp-tts-btn" id="wmp-tts-play" title="Play / Pause TTS" aria-label="Play or pause read aloud">▶</button>' +
        '<button type="button" class="wmp-tts-btn" id="wmp-tts-stop" title="Stop TTS" aria-label="Stop read aloud">■</button>' +
        '<button type="button" class="wmp-tts-btn wmp-tts-rate-btn" id="wmp-tts-rate-btn" title="Cycle speech rate (1× / 1.25× / 1.5× / 2×)">1×</button>';

      var jumpBtn = $('wm-jump-btn');
      if (jumpBtn && jumpBtn.parentNode === toolbarRight) {
        toolbarRight.insertBefore(pill, jumpBtn);
      } else {
        toolbarRight.insertBefore(pill, toolbarRight.firstChild);
      }

      pill.querySelector('#wmp-tts-play').addEventListener('click', function () {
        var btn = $('wm-tts-play-btn');
        if (btn) btn.click();
      });
      pill.querySelector('#wmp-tts-stop').addEventListener('click', function () {
        var btn = $('wm-tts-stop-btn');
        if (btn && !btn.disabled) btn.click();
      });
      pill.querySelector('#wmp-tts-rate-btn').addEventListener('click', function () {
        var cur = readCurrentTtsRate();
        var nextIdx = 0;
        for (var i = 0; i < RATE_CYCLE.length; i++) {
          if (RATE_CYCLE[i] > cur + 0.02) { nextIdx = i; break; }
        }
        applyTtsRate(RATE_CYCLE[nextIdx]);
        syncTtsPill();
      });
    }
    syncTtsPill();
    return pill;
  }

  function syncTtsPill() {
    var statusEl = $('wm-tts-status');
    var playEl = $('wmp-tts-play');
    var stopEl = $('wmp-tts-stop');
    var dotEl = $('wmp-tts-dot');
    var rateEl = $('wmp-tts-rate-btn');
    var nativeStop = $('wm-tts-stop-btn');

    var stateAttr = statusEl ? (statusEl.getAttribute('data-state') || 'idle') : 'idle';
    var speaking = stateAttr === 'playing';
    if (dotEl) dotEl.classList.toggle('is-speaking', speaking);
    if (playEl) playEl.textContent = speaking ? '❚❚' : '▶';
    if (stopEl && nativeStop) stopEl.disabled = !!nativeStop.disabled;
    if (rateEl) {
      var r = readCurrentTtsRate();
      rateEl.textContent = (Math.round(r * 100) / 100) + '×';
    }
  }

  /* -------------------------------------------------------------------------
     4. RIGHT-RAIL QUICK GLANCE BAR (#wmp-glance)
     ------------------------------------------------------------------------- */
  function ensureGlanceBar(root) {
    var glance = $(GLANCE_ID);
    if (glance) return glance;
    var rail = root.querySelector('.wm-rail');
    if (!rail) return null;

    glance = document.createElement('div');
    glance.id = GLANCE_ID;
    glance.setAttribute('aria-label', 'Active paragraph quick glance telemetry');
    glance.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.wmp-glance-chip') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-wmp-glance');
      if (action === 'slop') {
        var radar = $('wml-radar-card');
        if (radar && radar.scrollIntoView) radar.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else showToast('Slop Radar card not mounted yet');
      } else if (action === 'rank') {
        if (window.WorkModeIntel && typeof window.WorkModeIntel.setTab === 'function') {
          try { window.WorkModeIntel.setTab('summary'); } catch (_e) {}
        }
        var card = $('wmi-card');
        if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (action === 'links') {
        if (window.WorkModeIntel && typeof window.WorkModeIntel.setTab === 'function') {
          try { window.WorkModeIntel.setTab('links'); } catch (_e) {}
        }
        var cardL = $('wmi-card');
        if (cardL && cardL.scrollIntoView) cardL.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (action === 'critics') {
        if (window.WorkModeIntel && typeof window.WorkModeIntel.setTab === 'function') {
          try { window.WorkModeIntel.setTab('critics'); } catch (_e) {}
        }
        var cardC = $('wmi-card');
        if (cardC && cardC.scrollIntoView) cardC.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    rail.insertBefore(glance, rail.firstChild);
    return glance;
  }

  function updateGlanceBar(root) {
    var glance = ensureGlanceBar(root);
    if (!glance) return;

    var activePara = root.querySelector('.wm-para.is-active') || root.querySelector('.wm-para');
    if (!activePara) {
      glance.innerHTML =
        '<button type="button" class="wmp-glance-chip" data-wmp-glance="slop">Slop —</button>' +
        '<button type="button" class="wmp-glance-chip" data-wmp-glance="rank">Rk —</button>' +
        '<button type="button" class="wmp-glance-chip" data-wmp-glance="links">Links 0</button>' +
        '<button type="button" class="wmp-glance-chip" data-wmp-glance="critics">Critics 0</button>';
      return;
    }

    var meta = getParaMeta(activePara, buildCriticPidSet(), getQueuedPidSet(false));
    var slopCls = meta.slop >= 25 ? ' is-hot' : (meta.slop >= 15 ? ' is-warn' : '');
    var rankCls = meta.rank >= 8 ? ' is-gold' : '';
    var criticsCls = meta.criticsCount > 0 ? ' is-hot' : '';

    glance.innerHTML =
      '<button type="button" class="wmp-glance-chip' + slopCls + '" data-wmp-glance="slop" title="Scroll to Slop Radar">Slop ' + esc(meta.slop) + '%</button>' +
      '<button type="button" class="wmp-glance-chip' + rankCls + '" data-wmp-glance="rank" title="Scroll to Intel Summary">Rk ' + esc(meta.rank || 0) + '/10</button>' +
      '<button type="button" class="wmp-glance-chip" data-wmp-glance="links" title="Open Intel Links tab">Links ' + esc(meta.links) + '</button>' +
      '<button type="button" class="wmp-glance-chip' + criticsCls + '" data-wmp-glance="critics" title="Open Intel Critics tab">Critics ' + esc(meta.criticsCount) + '</button>';
  }

  /* -------------------------------------------------------------------------
     5. PARAGRAPH ACTION UPGRADES (Pin button + Copy P_ID-Hash chip)
     ------------------------------------------------------------------------- */
  function upgradeParagraphActions(root) {
    var reader = $('wm-reader');
    if (!reader) return;
    var actionBars = reader.querySelectorAll('.wm-para-actions');
    for (var i = 0; i < actionBars.length; i++) {
      var bar = actionBars[i];
      if (!bar.querySelector('.wmp-pin-btn')) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wm-mini-btn wmp-pin-btn';
        btn.title = 'Pin paragraph to Synaptic HUD';
        btn.textContent = 'Pin';
        bar.appendChild(btn);
      }
    }

    var chips = reader.querySelectorAll('.wm-chip');
    for (var j = 0; j < chips.length; j++) {
      var ch = chips[j];
      var txt = (ch.textContent || '').trim();
      if (ch.classList.contains('wm-chip-id') || /^#[0-9a-f]{4,}$/i.test(txt)) {
        ch.classList.add('wm-chip-copyable');
        if (!ch.getAttribute('data-wmp-orig-title')) {
          ch.setAttribute('data-wmp-orig-title', ch.getAttribute('title') || '');
        }
        ch.title = (ch.getAttribute('data-wmp-orig-title') ? ch.getAttribute('data-wmp-orig-title') + ' — ' : '') + 'Click to copy ID-Hash';
      }
    }
  }

  function copyToClipboard(text, onDone) {
    var value = String(text || '');
    if (!value) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(value).then(onDone, function () { fallbackCopy(value, onDone); });
    } else {
      fallbackCopy(value, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (onDone) onDone();
    } catch (_e) {}
  }

  function bindDelegatedClicks(root) {
    if (root.__wmpClicksBound) return;
    root.__wmpClicksBound = true;

    root.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;

      // Pin button
      var pinBtn = target.closest('.wmp-pin-btn');
      if (pinBtn) {
        e.stopPropagation();
        var para = pinBtn.closest('.wm-para');
        var pid = para ? String(para.getAttribute('data-pid') || '').trim() : '';
        if (!pid) return;
        if (window.SynapticHUD && typeof window.SynapticHUD.pinItem === 'function') {
          try {
            window.SynapticHUD.pinItem({ kind: 'para', id: pid });
          } catch (_e) {
            showToast('Pinned ' + pid, 'mint');
          }
        } else {
          showToast('Pinned ' + pid, 'mint');
        }
        return;
      }

      // Click-to-copy ID / Hash chip
      var chip = target.closest('.wm-chip-copyable');
      if (chip) {
        e.stopPropagation();
        var hostPara = chip.closest('.wm-para');
        var hostLine = chip.closest('.wm-line');
        var copyStr = '';
        var scope = hostLine || hostPara || chip.parentElement;
        if (scope) {
          var idChip = scope.querySelector('.wm-chip-id');
          var hashChip = null;
          var siblings = scope.querySelectorAll('.wm-chip');
          for (var i = 0; i < siblings.length; i++) {
            var sTxt = (siblings[i].textContent || '').trim();
            if (/^#[0-9a-f]{4,}$/i.test(sTxt)) { hashChip = siblings[i]; break; }
          }
          var idVal = idChip ? (idChip.textContent || '').trim() : '';
          var hashVal = hashChip ? (hashChip.textContent || '').trim().replace(/^#/, '') : '';
          if (idVal && hashVal) copyStr = idVal + '-' + hashVal;
          else if (idVal) copyStr = idVal;
          else copyStr = (chip.textContent || '').trim().replace(/^#/, '');
        } else {
          copyStr = (chip.textContent || '').trim().replace(/^#/, '');
        }
        if (!copyStr) return;

        var orig = chip.textContent;
        copyToClipboard(copyStr, function () {
          chip.textContent = 'Copied!';
          chip.classList.add('wm-chip-copied');
          showToast('Copied ' + copyStr, 'mint');
          setTimeout(function () {
            chip.textContent = orig;
            chip.classList.remove('wm-chip-copied');
          }, 1100);
        });
      }
    });
  }

  /* -------------------------------------------------------------------------
     6. VIM J / K NAVIGATION
     ------------------------------------------------------------------------- */
  function isEditableTarget(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    var ce = el.getAttribute && el.getAttribute('contenteditable');
    if (ce === '' || ce === 'true') return true;
    return false;
  }

  function bindKeyboard() {
    if (window.__wmpKeyBound) return;
    window.__wmpKeyBound = true;
    window.addEventListener('keydown', function (e) {
      if (!isWorkModeOpen()) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      var k = e.key;
      if (k === 'j' || k === 'J') {
        var nextBtn = $('wm-next-btn');
        if (nextBtn && !nextBtn.disabled) {
          e.preventDefault();
          nextBtn.click();
        }
      } else if (k === 'k' || k === 'K') {
        var prevBtn = $('wm-prev-btn');
        if (prevBtn && !prevBtn.disabled) {
          e.preventDefault();
          prevBtn.click();
        }
      }
    });
  }

  /* -------------------------------------------------------------------------
     REFRESH & OBSERVERS
     ------------------------------------------------------------------------- */
  function scheduleRefresh() {
    if (state.refreshTimer) return;
    state.refreshTimer = setTimeout(function () {
      state.refreshTimer = 0;
      refresh();
    }, 60);
  }

  function disconnectObservers() {
    for (var i = 0; i < state.observers.length; i++) {
      try { state.observers[i].disconnect(); } catch (_e) {}
    }
    state.observers = [];
  }

  function wireObservers(root) {
    if (state.wiredRoot === root) return;
    disconnectObservers();
    state.wiredRoot = root;

    var reader = $('wm-reader');
    if (reader && window.MutationObserver) {
      var obsReader = new MutationObserver(function () {
        scheduleRefresh();
      });
      obsReader.observe(reader, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      state.observers.push(obsReader);
    }

    var ttsStatus = $('wm-tts-status');
    if (ttsStatus && window.MutationObserver) {
      var obsTts = new MutationObserver(function () {
        syncTtsPill();
      });
      obsTts.observe(ttsStatus, { attributes: true, attributeFilter: ['data-state'], childList: true });
      state.observers.push(obsTts);
    }

    var rateRo = $('wm-rate-readout');
    if (rateRo && window.MutationObserver) {
      var obsRate = new MutationObserver(function () {
        syncTtsPill();
      });
      obsRate.observe(rateRo, { childList: true, characterData: true, subtree: true });
      state.observers.push(obsRate);
    }

    var qCount = $('wm-rail-qcount');
    if (qCount && window.MutationObserver) {
      var obsQ = new MutationObserver(function () {
        state.queueSetCache = null;
        scheduleRefresh();
      });
      obsQ.observe(qCount, { childList: true, characterData: true, subtree: true });
      state.observers.push(obsQ);
    }

    window.addEventListener('resize', function () {
      var r = getRoot();
      if (r && !state.dragging) positionResizer(r);
    });
  }

  function refresh() {
    injectStyles();
    var root = getRoot();
    if (!root) return false;
    wireObservers(root);
    bindDelegatedClicks(root);
    bindKeyboard();
    ensureFilterBar(root);
    ensureResizer(root);
    ensureTtsPill(root);
    ensureGlanceBar(root);
    upgradeParagraphActions(root);
    updateFilterStripAndDimming(root);
    updateGlanceBar(root);
    syncTtsPill();
    positionResizer(root);
    return true;
  }

  function boot() {
    injectStyles();
    bindKeyboard();
    if (refresh()) return;
    if (!window.MutationObserver || !document.body) return;
    var bootObs = new MutationObserver(function () {
      if (getRoot()) {
        bootObs.disconnect();
        refresh();
      }
    });
    bootObs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.WorkModePower = {
    __wmpLoaded: true,
    setFilter: setFilter,
    nextMatch: nextMatch,
    resetRailWidth: resetRailWidth,
    refresh: refresh
  };
})();
