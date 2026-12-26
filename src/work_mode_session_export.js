/* ============================================================================
 * ANTI-PHILOSOPHY v8.0 - Session Velocity Cockpit & v29 Patch Exporter
 * Exposes: window.WorkModeSessionExport
 *
 * Pure vanilla JS IIFE. Zero external dependencies. Zero audio input APIs.
 *
 * Capabilities:
 *   1. Live Session Velocity & 18-Section Chapter Progress Cockpit
 *      (openModal() / Shift+E hotkey + Export button in Work Mode topbar)
 *   2. 1-Click v29 Patch Bundle Exporter (3 formats + Copy):
 *      - buildPatchManifest()  -> v29_patch_manifest.json
 *      - buildMarkdownReview() -> v29_editorial_review.md
 *      - buildSheetsTSV()      -> v29_sheets_batch.tsv (+ Copy to Clipboard)
 *   3. Full Editorial State Backup & Restore (.json)
 *      Snapshots and restores all Work Mode localStorage keys cleanly.
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document || null;

  /* -------------------------------------------------------------------------- */
  /*  Constants & Discovered localStorage Keys                                  */
  /* -------------------------------------------------------------------------- */
  var VERSION = '8.0';
  var STYLE_ID = 'wm-session-export-style';
  var BTN_ID = 'wm-export-cockpit-btn';
  var BACKDROP_ID = 'wm-export-backdrop';
  var MODAL_ID = 'wm-export-modal';
  var TOAST_ID = 'wm-export-toast';
  var FILE_INPUT_ID = 'wm-export-restore-input';

  var DEFAULT_TOTAL_WORDS = 111199;
  var DEFAULT_TOTAL_PARAS = 1288;
  var TARGET_WORDS = 85000;

  var KEY_VIEW = 'ap_wm_view_v1';
  var KEY_TTS = 'ap_wm_tts_v1';
  var KEY_POS = 'ap_wm_pos_v1';
  var KEY_RAIL_TAB = 'ap_wm_rail_tab_v1';
  var KEY_LAST_CMD = 'ap_wm_last_cmd_v1';
  var KEY_FALLBACK_QUEUE = 'ap_v28_user_cmds_queue_v1';
  var KEY_MARGINALIA = 'ap_wm_marginalia_v1';
  var KEY_SPOTLIGHT = 'ap_wm_spotlight_v1';
  var KEY_TRIAGE = 'ap_wm_triage_session_v1';
  var KEY_DRAFTS = 'ap_wm_drafts_v8';
  var KEY_CMD_DOCK = 'anti_philosophy_command_queue_v1';
  var KEY_CMD_DOCK_COLLAPSED = 'anti_philosophy_command_dock_collapsed_v1';
  var EXTRA_CMD_KEYS = ['ap_command_dock_v1', 'ap_v28_command_dock_v1', 'command_dock_cmds'];

  var KNOWN_STORAGE_KEYS = [
    KEY_TRIAGE,
    KEY_DRAFTS,
    KEY_MARGINALIA,
    KEY_CMD_DOCK,
    KEY_FALLBACK_QUEUE,
    KEY_VIEW,
    KEY_TTS,
    KEY_POS,
    KEY_RAIL_TAB,
    KEY_LAST_CMD,
    KEY_SPOTLIGHT,
    KEY_CMD_DOCK_COLLAPSED
  ].concat(EXTRA_CMD_KEYS);

  var CANONICAL_SECTIONS = [
    'AN', 'INTRO',
    'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06', 'CH07',
    'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14',
    'EPILOGUE', 'CHEAT'
  ];

  var SHEETS_COLUMNS = [
    'Command_ID', 'Created_At', 'Target_Type', 'Section', 'P_ID', 'P_Hash',
    'L_ID', 'L_Hash', 'Voice_Locked', 'Action', 'Status', 'Command_Text', 'Target_Excerpt'
  ];

  var ACTION_RANK = {
    CUT_BACKMATTER: 100,
    CUT: 100,
    DELETE: 100,
    BACKMATTER: 95,
    REPLACE: 80,
    REWRITE: 75,
    INSERT_AFTER: 60,
    ENDNOTE_ADD: 50,
    FRAME_APPEND: 45,
    FACT_CHECK: 40,
    COMMENT: 30,
    MARGINALIA: 10
  };

  var state = {
    mounted: false,
    modalOpen: false,
    lastFocus: null,
    toastTimer: null,
    observers: []
  };

  /* -------------------------------------------------------------------------- */
  /*  Utilities                                                                 */
  /* -------------------------------------------------------------------------- */
  function $(id) {
    return doc && typeof doc.getElementById === 'function' ? doc.getElementById(id) : null;
  }

  function lsGet(key) {
    try {
      return global.localStorage && typeof global.localStorage.getItem === 'function'
        ? global.localStorage.getItem(key)
        : null;
    } catch (e) {
      return null;
    }
  }

  function lsSet(key, val) {
    try {
      if (global.localStorage && typeof global.localStorage.setItem === 'function') {
        global.localStorage.setItem(key, val);
        return true;
      }
    } catch (e) { /* quota / private mode */ }
    return false;
  }

  function lsParseJSON(key, fallback) {
    var raw = lsGet(key);
    if (!raw) return fallback;
    try {
      var parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normSpace(s) {
    return String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function wordCount(text) {
    var t = normSpace(text);
    return t ? t.split(/\s+/).length : 0;
  }

  function fmtNum(n) {
    var v = Math.round(Number(n) || 0);
    try {
      return v.toLocaleString('en-US');
    } catch (e) {
      return String(v);
    }
  }

  function hashOf(pid) {
    var s = String(pid || '');
    var i = s.lastIndexOf('-');
    return i > -1 ? s.slice(i + 1) : '';
  }

  function sectionFromPid(pid) {
    var m = String(pid || '').match(/^([A-Z]+\d*)/i);
    return m ? m[1].toUpperCase() : '';
  }

  function sanitizeTSVCell(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/\r?\n/g, ' ')
      .replace(/\t/g, ' ')
      .trim();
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
    var tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return !!el.isContentEditable;
  }

  function getParagraphs() {
    var bg = global.BOOK_GRAPH;
    return (bg && Array.isArray(bg.paragraphs)) ? bg.paragraphs : [];
  }

  function paraText(p) {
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

  function paraWordCount(p) {
    if (!p) return 0;
    if (typeof p.word_count === 'number' && p.word_count > 0) return p.word_count;
    return wordCount(paraText(p));
  }

  function buildParaIndex() {
    var paras = getParagraphs();
    var byId = {};
    var orderById = {};
    var secOrder = [];
    var secMeta = {};
    var totalWords = 0;

    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (!p) continue;
      var pid = String(p.p_id || p.id || '');
      if (!pid) continue;
      byId[pid] = p;
      orderById[pid] = i;
      var sec = String(p.section || sectionFromPid(pid) || 'OTHER').toUpperCase();
      if (!secMeta[sec]) {
        secMeta[sec] = {
          section: sec,
          title: p.section_title || sec,
          totalParas: 0,
          totalWords: 0,
          lockedParas: 0
        };
        secOrder.push(sec);
      }
      var wc = paraWordCount(p);
      secMeta[sec].totalParas += 1;
      secMeta[sec].totalWords += wc;
      if (p.voice_protected === true || p.voice_locked === true) {
        secMeta[sec].lockedParas += 1;
      }
      totalWords += wc;
    }

    return {
      paras: paras,
      byId: byId,
      orderById: orderById,
      secOrder: secOrder,
      secMeta: secMeta,
      totalParas: paras.length || DEFAULT_TOTAL_PARAS,
      totalWords: totalWords || DEFAULT_TOTAL_WORDS
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  Cross-Module State Readers                                                */
  /* -------------------------------------------------------------------------- */
  function readTriageSession() {
    var parsed = lsParseJSON(KEY_TRIAGE, null);
    var out = {
      startedAt: '',
      reviewed: {},
      cutQueued: {},
      voiceBoosts: 0,
      variations: 0
    };
    if (parsed && typeof parsed === 'object') {
      out.startedAt = parsed.startedAt || '';
      out.reviewed = (parsed.reviewed && typeof parsed.reviewed === 'object') ? parsed.reviewed : {};
      out.cutQueued = (parsed.cutQueued && typeof parsed.cutQueued === 'object') ? parsed.cutQueued : {};
      out.voiceBoosts = Number(parsed.voiceBoosts) || 0;
      out.variations = Number(parsed.variations) || 0;
    }
    return out;
  }

  function readDrafts() {
    var map = {};

    function ingest(src) {
      if (!src || typeof src !== 'object') return;
      if (Array.isArray(src)) {
        for (var i = 0; i < src.length; i++) {
          var item = src[i];
          if (!item || typeof item !== 'object') continue;
          var pid = String(item.p_id || item.id || '');
          if (pid) map[pid] = normalizeDraftEntry(pid, item);
        }
        return;
      }
      var keys = Object.keys(src);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        var val = src[key];
        if (!val) continue;
        map[key] = normalizeDraftEntry(key, val);
      }
    }

    function normalizeDraftEntry(pid, raw) {
      if (typeof raw === 'string') {
        return {
          p_id: pid,
          revised_text: raw,
          original_text: '',
          action: 'REWRITE',
          section: '',
          timestamp: ''
        };
      }
      var revised = raw.revised_text !== undefined ? raw.revised_text
        : (raw.revisedText !== undefined ? raw.revisedText
          : (raw.text !== undefined ? raw.text
            : (raw.draft !== undefined ? raw.draft
              : (raw.content !== undefined ? raw.content : ''))));
      var original = raw.original_text !== undefined ? raw.original_text
        : (raw.originalText !== undefined ? raw.originalText : '');
      var action = String(raw.action || raw.Action || 'REWRITE').toUpperCase();
      return {
        p_id: String(raw.p_id || pid),
        revised_text: String(revised || ''),
        original_text: String(original || ''),
        action: action,
        section: String(raw.section || '').toUpperCase(),
        timestamp: String(raw.updatedAt || raw.updated_at || raw.timestamp || raw.createdAt || '')
      };
    }

    // Prefer localStorage baseline, overlay live WorkModeInlineStudio API when present
    var stored = lsParseJSON(KEY_DRAFTS, null);
    if (stored) ingest(stored);

    var studio = global.WorkModeInlineStudio;
    if (studio && typeof studio.getAllDrafts === 'function') {
      try { ingest(studio.getAllDrafts()); } catch (e) { /* ignore */ }
    }

    return map;
  }

  function readMarginalia() {
    var out = {};
    var store = lsParseJSON(KEY_MARGINALIA, {});
    if (global.WorkModeFlowTools && typeof global.WorkModeFlowTools.getMarginalia === 'function') {
      try {
        var live = global.WorkModeFlowTools.getMarginalia();
        if (live && typeof live === 'object') store = Object.assign({}, store, live);
      } catch (e) { /* ignore */ }
    }
    if (store && typeof store === 'object') {
      var keys = Object.keys(store);
      for (var i = 0; i < keys.length; i++) {
        var pid = keys[i];
        var entry = store[pid];
        var text = typeof entry === 'string' ? entry : (entry && typeof entry.text === 'string' ? entry.text : '');
        if (!normSpace(text)) continue;
        out[pid] = {
          text: String(text).trim(),
          section: (entry && entry.section) ? String(entry.section).toUpperCase() : '',
          updatedAt: (entry && (entry.updatedAt || entry.updated_at)) ? String(entry.updatedAt || entry.updated_at) : ''
        };
      }
    }
    return out;
  }

  function readQueuedCommands() {
    var out = [];
    var seen = {};

    function pushList(list) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c || typeof c !== 'object') continue;
        var id = String(c.id || c.Command_ID || '');
        var dedupKey = id || ('h:' + (c.p_id || c.P_ID || '') + ':' + (c.action || c.Action || '') + ':' + String(c.command_text || c.Command_Text || '').slice(0, 48));
        if (seen[dedupKey]) continue;
        seen[dedupKey] = true;
        out.push(c);
      }
    }

    if (global.CommandDock && typeof global.CommandDock.getCommands === 'function') {
      try { pushList(global.CommandDock.getCommands()); } catch (e) { /* ignore */ }
    }
    if (global.CloudSync && typeof global.CloudSync.getUserCommands === 'function') {
      try { pushList(global.CloudSync.getUserCommands()); } catch (e) { /* ignore */ }
    }

    var queueKeys = [KEY_CMD_DOCK, KEY_FALLBACK_QUEUE].concat(EXTRA_CMD_KEYS);
    for (var k = 0; k < queueKeys.length; k++) {
      var parsed = lsParseJSON(queueKeys[k], null);
      if (Array.isArray(parsed)) pushList(parsed);
    }

    return out;
  }

  function normalizeCmdAction(cmd) {
    var raw = String(cmd.action || cmd.Action || '').toUpperCase().trim();
    if (raw) {
      if (raw.indexOf('CUT_BACKMATTER') > -1) return 'CUT_BACKMATTER';
      if (raw.indexOf('BACKMATTER') > -1) return 'CUT_BACKMATTER';
      if (raw === 'DELETE' || raw === 'CUT' || raw === 'REMOVE') return 'CUT';
      if (raw.indexOf('ENDNOTE') > -1) return 'ENDNOTE_ADD';
      if (raw.indexOf('FRAME') > -1) return 'FRAME_APPEND';
      if (raw.indexOf('FACT') > -1) return 'FACT_CHECK';
      if (raw.indexOf('INSERT') > -1) return 'INSERT_AFTER';
      if (raw.indexOf('REPLACE') > -1) return 'REPLACE';
      if (raw.indexOf('REWRITE') > -1) return 'REWRITE';
      if (raw.indexOf('COMMENT') > -1) return 'COMMENT';
      return raw.replace(/[\s/]+/g, '_');
    }
    var intent = String(cmd.intent || '').toUpperCase();
    if (intent.indexOf('CUT') > -1 || intent.indexOf('TRIM') > -1) return 'CUT';
    if (intent.indexOf('REWRITE') > -1) return 'REWRITE';
    if (intent.indexOf('FACT') > -1) return 'FACT_CHECK';
    if (intent.indexOf('ENDNOTE') > -1) return 'ENDNOTE_ADD';
    if (intent.indexOf('BRIDGE') > -1 || intent.indexOf('SEAM') > -1) return 'INSERT_AFTER';
    var text = String(cmd.command_text || cmd.Command_Text || '').trim().toUpperCase();
    if (/^(CUT|BACKMATTER|MOVE TO BACKMATTER|DELETE|REMOVE)\b/.test(text)) return 'CUT_BACKMATTER';
    return 'COMMENT';
  }

  function isCutActionName(action) {
    return /\b(CUT|CUT_BACKMATTER|BACKMATTER|DELETE)\b/.test(String(action || '').toUpperCase());
  }

  function isCmdActive(cmd) {
    var status = String(cmd.status || cmd.Status || 'QUEUED').toUpperCase();
    return status !== 'DONE' && status !== 'APPLIED' && status !== 'CANCELLED' && status !== 'DISMISSED';
  }

  function pickStrongerAction(a, b) {
    var ra = ACTION_RANK[a] || 20;
    var rb = ACTION_RANK[b] || 20;
    return rb > ra ? b : a;
  }

  /* -------------------------------------------------------------------------- */
  /*  Capability 1: Stats & 18-Section Progress Computation                     */
  /* -------------------------------------------------------------------------- */
  function computeStats() {
    var idx = buildParaIndex();
    var triage = readTriageSession();
    var drafts = readDrafts();
    var marginalia = readMarginalia();
    var commands = readQueuedCommands();

    var reviewedKeys = Object.keys(triage.reviewed);
    var approvedCount = 0;
    var cutTriagedCount = 0;
    for (var ri = 0; ri < reviewedKeys.length; ri++) {
      var st = String((triage.reviewed[reviewedKeys[ri]] && triage.reviewed[reviewedKeys[ri]].status) || '').toUpperCase();
      if (st === 'CUT_BACKMATTER' || st === 'CUT') cutTriagedCount += 1;
      else approvedCount += 1;
    }

    var secStats = {};
    var secOrder = [];
    for (var c = 0; c < CANONICAL_SECTIONS.length; c++) {
      var code = CANONICAL_SECTIONS[c];
      if (idx.secMeta[code] || !idx.paras.length) {
        var meta = idx.secMeta[code] || { section: code, title: code, totalParas: 0, totalWords: 0, lockedParas: 0 };
        secStats[code] = {
          section: code,
          title: meta.title,
          totalParas: meta.totalParas,
          totalWords: meta.totalWords,
          lockedParas: meta.lockedParas,
          triagedCount: 0,
          draftsCount: 0,
          commandsCount: 0,
          marginaliaCount: 0,
          touchedPids: {},
          touchedCount: 0,
          completionPct: 0,
          wordsDelta: 0
        };
        secOrder.push(code);
      }
    }
    for (var s = 0; s < idx.secOrder.length; s++) {
      var extraSec = idx.secOrder[s];
      if (!secStats[extraSec]) {
        var em = idx.secMeta[extraSec];
        secStats[extraSec] = {
          section: extraSec,
          title: em.title,
          totalParas: em.totalParas,
          totalWords: em.totalWords,
          lockedParas: em.lockedParas,
          triagedCount: 0,
          draftsCount: 0,
          commandsCount: 0,
          marginaliaCount: 0,
          touchedPids: {},
          touchedCount: 0,
          completionPct: 0,
          wordsDelta: 0
        };
        secOrder.push(extraSec);
      }
    }

    function secOf(pid, fallback) {
      var p = pid ? idx.byId[pid] : null;
      if (p && p.section) return String(p.section).toUpperCase();
      if (fallback) return String(fallback).toUpperCase();
      return sectionFromPid(pid);
    }

    function touch(sec, pid) {
      if (!sec || !secStats[sec] || !pid) return;
      secStats[sec].touchedPids[pid] = true;
    }

    // Track per-paragraph net word delta without double-counting a cut+drafted paragraph
    var paraWordDelta = {};
    var draftIds = Object.keys(drafts);
    var draftsCount = 0;
    var draftWordsDelta = 0;

    for (var di = 0; di < draftIds.length; di++) {
      var dpid = draftIds[di];
      var d = drafts[dpid];
      if (!d || (!d.revised_text.trim() && !isCutActionName(d.action))) continue;
      draftsCount += 1;
      var dp = idx.byId[dpid];
      var origText = d.original_text || paraText(dp);
      var origW = origText ? wordCount(origText) : (dp ? paraWordCount(dp) : 0);
      var revW = isCutActionName(d.action) ? 0 : wordCount(d.revised_text);
      var delta = revW - origW;
      paraWordDelta[dpid] = delta;
      draftWordsDelta += delta;
      var dsec = secOf(dpid, d.section);
      if (secStats[dsec]) {
        secStats[dsec].draftsCount += 1;
        secStats[dsec].wordsDelta += delta;
        touch(dsec, dpid);
      }
    }

    // Triage reviewed counts per section
    for (var ti = 0; ti < reviewedKeys.length; ti++) {
      var tpid = reviewedKeys[ti];
      var tsec = secOf(tpid, '');
      if (secStats[tsec]) {
        secStats[tsec].triagedCount += 1;
        touch(tsec, tpid);
      }
      var revStatus = String((triage.reviewed[tpid] && triage.reviewed[tpid].status) || '').toUpperCase();
      if ((revStatus === 'CUT_BACKMATTER' || revStatus === 'CUT') && paraWordDelta[tpid] === undefined) {
        var tp = idx.byId[tpid];
        if (tp) {
          var tw = paraWordCount(tp);
          paraWordDelta[tpid] = -tw;
          if (secStats[tsec]) secStats[tsec].wordsDelta += -tw;
        }
      }
    }

    // Marginalia counts per section
    var margIds = Object.keys(marginalia);
    for (var mi = 0; mi < margIds.length; mi++) {
      var mpid = margIds[mi];
      var msec = secOf(mpid, marginalia[mpid].section);
      if (secStats[msec]) {
        secStats[msec].marginaliaCount += 1;
        touch(msec, mpid);
      }
    }

    // Commands counts & cut-word savings
    var activeCmdCount = 0;
    var cutCmdCount = 0;
    var cutCommandWords = 0;
    var cutSeen = {};

    for (var ci = 0; ci < commands.length; ci++) {
      var cmd = commands[ci];
      var active = isCmdActive(cmd);
      if (active) activeCmdCount += 1;
      var cpid = String(cmd.p_id || cmd.P_ID || '');
      var csec = secOf(cpid, cmd.section || cmd.Section || '');
      var action = normalizeCmdAction(cmd);
      if (secStats[csec]) {
        secStats[csec].commandsCount += 1;
        if (cpid) touch(csec, cpid);
      }
      if (active && isCutActionName(action)) {
        cutCmdCount += 1;
        var key = cpid || ('CMD_' + ci);
        if (!cutSeen[key]) {
          cutSeen[key] = true;
          var cp = cpid ? idx.byId[cpid] : null;
          var cw = cp ? paraWordCount(cp) : wordCount(cmd.excerpt || cmd.target_excerpt || cmd.Target_Excerpt || '');
          cutCommandWords += cw;
          if (cpid && paraWordDelta[cpid] === undefined && cw > 0) {
            paraWordDelta[cpid] = -cw;
            if (secStats[csec]) secStats[csec].wordsDelta += -cw;
          }
        }
      }
    }

    // Net word delta across all unique modified/cut paragraphs
    var netWordDelta = 0;
    var deltaKeys = Object.keys(paraWordDelta);
    for (var wi = 0; wi < deltaKeys.length; wi++) {
      netWordDelta += paraWordDelta[deltaKeys[wi]];
    }

    var wordsShaved = netWordDelta < 0 ? Math.abs(netWordDelta) : 0;
    var projectedWords = Math.max(0, idx.totalWords + netWordDelta);
    var neededToCut = Math.max(0, idx.totalWords - TARGET_WORDS);
    var targetProgressPct = neededToCut > 0
      ? Math.max(0, Math.min(100, Math.round((wordsShaved / neededToCut) * 1000) / 10))
      : 100;

    var sectionsOut = [];
    for (var si = 0; si < secOrder.length; si++) {
      var stObj = secStats[secOrder[si]];
      stObj.touchedCount = Object.keys(stObj.touchedPids).length;
      stObj.completionPct = stObj.totalParas > 0
        ? Math.min(100, Math.round((stObj.touchedCount / stObj.totalParas) * 1000) / 10)
        : 0;
      delete stObj.touchedPids;
      sectionsOut.push(stObj);
    }

    var triagedCount = reviewedKeys.length;
    var triagedPct = idx.totalParas > 0
      ? Math.min(100, Math.round((triagedCount / idx.totalParas) * 1000) / 10)
      : 0;

    return {
      generatedAt: new Date().toISOString(),
      totalParas: idx.totalParas,
      totalWords: idx.totalWords,
      targetWords: TARGET_WORDS,
      neededToCut: neededToCut,
      triagedCount: triagedCount,
      approvedCount: approvedCount,
      cutTriagedCount: cutTriagedCount,
      triagedPct: triagedPct,
      voiceBoosts: triage.voiceBoosts,
      variations: triage.variations,
      draftsCount: draftsCount,
      rewrittenCount: draftsCount,
      draftWordsDelta: draftWordsDelta,
      marginaliaCount: margIds.length,
      commandsCount: commands.length,
      queuedCommandsCount: activeCmdCount,
      cutCommandsCount: cutCmdCount,
      cutCommandWords: cutCommandWords,
      netWordDelta: netWordDelta,
      wordsShaved: wordsShaved,
      projectedWords: projectedWords,
      targetProgressPct: targetProgressPct,
      targetHit: projectedWords <= TARGET_WORDS,
      sections: sectionsOut
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  Capability 2: v29 Patch Bundle Exporters (JSON / Markdown / TSV)          */
  /* -------------------------------------------------------------------------- */
  function buildPatchManifest() {
    var idx = buildParaIndex();
    var triage = readTriageSession();
    var drafts = readDrafts();
    var marginalia = readMarginalia();
    var commands = readQueuedCommands();

    var entriesByPid = {};
    var nowIso = new Date().toISOString();

    function ensureEntry(pid, fallbackSection, fallbackOriginal, fallbackLocked) {
      if (!pid) return null;
      if (!entriesByPid[pid]) {
        var p = idx.byId[pid] || null;
        var orig = fallbackOriginal || paraText(p);
        entriesByPid[pid] = {
          p_id: pid,
          p_hash: hashOf(pid),
          section: (p && p.section ? String(p.section) : (fallbackSection || sectionFromPid(pid))).toUpperCase(),
          voice_protected: !!(p ? (p.voice_protected === true || p.voice_locked === true) : fallbackLocked),
          action: '',
          original_text: orig,
          revised_text: '',
          marginalia: '',
          word_delta: 0,
          timestamp: '',
          _notes: [],
          _order: idx.orderById[pid] !== undefined ? idx.orderById[pid] : 999999
        };
      } else if (!entriesByPid[pid].original_text && fallbackOriginal) {
        entriesByPid[pid].original_text = fallbackOriginal;
      }
      return entriesByPid[pid];
    }

    // 1. Inline drafts
    var draftIds = Object.keys(drafts);
    for (var di = 0; di < draftIds.length; di++) {
      var dpid = draftIds[di];
      var d = drafts[dpid];
      if (!d || (!d.revised_text.trim() && !isCutActionName(d.action))) continue;
      var de = ensureEntry(dpid, d.section, d.original_text, false);
      if (!de) continue;
      de.action = de.action ? pickStrongerAction(de.action, d.action || 'REWRITE') : (d.action || 'REWRITE');
      de.revised_text = d.revised_text;
      if (d.timestamp && (!de.timestamp || d.timestamp > de.timestamp)) de.timestamp = d.timestamp;
    }

    // 2. Triage CUT_BACKMATTER decisions
    var revIds = Object.keys(triage.reviewed);
    for (var ti = 0; ti < revIds.length; ti++) {
      var tpid = revIds[ti];
      var rev = triage.reviewed[tpid];
      var rst = String((rev && rev.status) || '').toUpperCase();
      if (rst !== 'CUT_BACKMATTER' && rst !== 'CUT') continue;
      var te = ensureEntry(tpid, '', '', false);
      if (!te) continue;
      te.action = pickStrongerAction(te.action || 'CUT_BACKMATTER', 'CUT_BACKMATTER');
      if (rev && rev.at && (!te.timestamp || rev.at > te.timestamp)) te.timestamp = String(rev.at);
    }

    // 3. Queued commands (CommandDock + CloudSync + WorkMode fallback)
    for (var ci = 0; ci < commands.length; ci++) {
      var cmd = commands[ci];
      if (!isCmdActive(cmd)) continue;
      var cpid = String(cmd.p_id || cmd.P_ID || '');
      if (!cpid) continue;
      var ce = ensureEntry(
        cpid,
        String(cmd.section || cmd.Section || ''),
        String(cmd.target_excerpt || cmd.Target_Excerpt || cmd.excerpt || ''),
        cmd.voice_locked === true || String(cmd.Voice_Locked || '').toUpperCase() === 'YES'
      );
      if (!ce) continue;
      var act = normalizeCmdAction(cmd);
      ce.action = ce.action ? pickStrongerAction(ce.action, act) : act;
      var cText = normSpace(cmd.command_text || cmd.Command_Text || '');
      if (cText) ce._notes.push('[' + act + '] ' + cText);
      var cts = String(cmd.created_at || cmd.Created_At || cmd.updated_at || '');
      if (cts && (!ce.timestamp || cts > ce.timestamp)) ce.timestamp = cts;
    }

    // 4. Marginalia notes
    var margIds = Object.keys(marginalia);
    for (var mi = 0; mi < margIds.length; mi++) {
      var mpid = margIds[mi];
      var m = marginalia[mpid];
      var me = ensureEntry(mpid, m.section, '', false);
      if (!me) continue;
      me.marginalia = m.text;
      if (!me.action) me.action = 'MARGINALIA';
      if (m.updatedAt && (!me.timestamp || m.updatedAt > me.timestamp)) me.timestamp = m.updatedAt;
    }

    var manifest = [];
    var pids = Object.keys(entriesByPid);
    for (var i = 0; i < pids.length; i++) {
      var e = entriesByPid[pids[i]];
      var origW = wordCount(e.original_text);
      var revW = 0;
      var wordDelta = 0;

      if (isCutActionName(e.action) && !normSpace(e.revised_text)) {
        wordDelta = -origW;
      } else if (normSpace(e.revised_text)) {
        revW = wordCount(e.revised_text);
        wordDelta = revW - origW;
      } else {
        wordDelta = 0;
      }

      var combinedMarginalia = e.marginalia;
      if (e._notes.length) {
        var cmdBlock = e._notes.join('\n');
        combinedMarginalia = combinedMarginalia ? (combinedMarginalia + '\n\n' + cmdBlock) : cmdBlock;
      }

      manifest.push({
        p_id: e.p_id,
        p_hash: e.p_hash,
        section: e.section,
        voice_protected: e.voice_protected,
        action: e.action || 'COMMENT',
        original_text: e.original_text,
        revised_text: e.revised_text,
        marginalia: combinedMarginalia,
        word_delta: wordDelta,
        timestamp: e.timestamp || nowIso,
        _order: e._order
      });
    }

    manifest.sort(function (a, b) {
      if (a._order !== b._order) return a._order - b._order;
      return String(a.p_id).localeCompare(String(b.p_id));
    });

    for (var j = 0; j < manifest.length; j++) {
      delete manifest[j]._order;
    }

    return manifest;
  }

  function buildMarkdownReview() {
    var stats = computeStats();
    var manifest = buildPatchManifest();
    var secTitleMap = {};
    for (var s = 0; s < stats.sections.length; s++) {
      secTitleMap[stats.sections[s].section] = stats.sections[s].title || stats.sections[s].section;
    }

    var lines = [
      '# ANTI-PHILOSOPHY — v29 Editorial Patch Review',
      '',
      '_Generated: ' + stats.generatedAt + ' (WorkModeSessionExport v' + VERSION + ')_',
      '',
      '## Session Summary',
      '',
      '| Metric | Value |',
      '| :--- | :--- |',
      '| Paras Triaged | ' + fmtNum(stats.triagedCount) + ' / ' + fmtNum(stats.totalParas) + ' (' + stats.triagedPct + '%) |',
      '| Inline Rewrites Saved | ' + fmtNum(stats.draftsCount) + ' |',
      '| Active Commands Queued | ' + fmtNum(stats.queuedCommandsCount) + ' (' + fmtNum(stats.cutCommandsCount) + ' cut) |',
      '| Marginalia Notes | ' + fmtNum(stats.marginaliaCount) + ' |',
      '| Words Shaved Toward 85k Target | ' + fmtNum(stats.wordsShaved) + 'w (' + fmtNum(stats.totalWords) + ' → ' + fmtNum(stats.projectedWords) + 'w · ' + stats.targetProgressPct + '%) |',
      '| Patch Entries in Manifest | ' + fmtNum(manifest.length) + ' |',
      '',
      '## 18-Section Chapter Completion',
      '',
      '| Section | Title | Progress | Triaged | Rewrites | Commands | Word Δ |',
      '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |'
    ];

    for (var si = 0; si < stats.sections.length; si++) {
      var sec = stats.sections[si];
      lines.push(
        '| `' + sec.section + '` | ' + sec.title + ' | ' +
        sec.touchedCount + '/' + sec.totalParas + ' (' + sec.completionPct + '%) | ' +
        sec.triagedCount + ' | ' + sec.draftsCount + ' | ' + sec.commandsCount + ' | ' +
        (sec.wordsDelta > 0 ? '+' : '') + sec.wordsDelta + 'w |'
      );
    }

    lines.push('');
    lines.push('---');
    lines.push('');

    if (!manifest.length) {
      lines.push('_No modified, rewritten, endnoted, or cut paragraphs recorded yet._');
      return lines.join('\n');
    }

    var grouped = {};
    var groupOrder = [];
    for (var i = 0; i < manifest.length; i++) {
      var item = manifest[i];
      var sc = item.section || 'OTHER';
      if (!grouped[sc]) {
        grouped[sc] = [];
        groupOrder.push(sc);
      }
      grouped[sc].push(item);
    }

    for (var g = 0; g < groupOrder.length; g++) {
      var code = groupOrder[g];
      var title = secTitleMap[code] || code;
      lines.push('## ' + code + ' — ' + title);
      lines.push('');
      var items = grouped[code];
      for (var k = 0; k < items.length; k++) {
        var e = items[k];
        var lockBadge = e.voice_protected ? ' · 🔒 VOICE-LOCKED' : '';
        var deltaStr = (e.word_delta > 0 ? '+' : '') + e.word_delta + 'w';
        lines.push('### `' + e.p_id + '` · **' + e.action + '** · `' + deltaStr + '`' + lockBadge);
        if (e.timestamp) lines.push('_Updated: ' + e.timestamp + '_');
        lines.push('');
        if (e.original_text) {
          lines.push('**Before:**');
          lines.push('');
          lines.push('> ' + e.original_text.replace(/\r?\n/g, '\n> '));
          lines.push('');
        }
        if (e.revised_text) {
          lines.push('**After:**');
          lines.push('');
          lines.push('> ' + e.revised_text.replace(/\r?\n/g, '\n> '));
          lines.push('');
        }
        if (e.marginalia) {
          lines.push('**Marginalia / Instructions:**');
          lines.push('');
          lines.push(e.marginalia);
          lines.push('');
        }
      }
    }

    return lines.join('\n');
  }

  function buildSheetsTSV() {
    var rows = [SHEETS_COLUMNS.join('\t')];
    var commands = readQueuedCommands();
    var drafts = readDrafts();
    var idx = buildParaIndex();
    var emittedDraftPids = {};

    for (var i = 0; i < commands.length; i++) {
      var c = commands[i];
      var pid = String(c.p_id || c.P_ID || '');
      var lid = String(c.l_id || c.L_ID || '');
      var p = pid ? idx.byId[pid] : null;
      var action = normalizeCmdAction(c);
      var cmdId = String(c.Command_ID || c.id || ('UCMD-EXP-' + (i + 1)));
      var created = String(c.Created_At || c.created_at || new Date().toISOString());
      var targetType = String(c.Target_Type || c.target_type || (lid ? 'LINE' : 'PARA'));
      var section = String(c.Section || c.section || (p && p.section) || sectionFromPid(pid));
      var pHash = String(c.P_Hash || c.p_hash || hashOf(pid));
      var lHash = String(c.L_Hash || c.l_hash || hashOf(lid));
      var voiceLocked = (c.voice_locked === true || String(c.Voice_Locked || '').toUpperCase() === 'YES' || (p && p.voice_protected)) ? 'YES' : 'NO';
      var status = String(c.Status || c.status || 'QUEUED').toUpperCase();
      var cmdText = String(c.Command_Text || c.command_text || '');
      var excerpt = String(c.Target_Excerpt || c.target_excerpt || c.excerpt || (p ? paraText(p).slice(0, 400) : ''));

      if (pid && drafts[pid] && isCutActionName(action) === false && action === 'REWRITE') {
        emittedDraftPids[pid] = true;
      }

      rows.push([
        cmdId, created, targetType, section, pid, pHash, lid, lHash,
        voiceLocked, action, status, cmdText, excerpt
      ].map(sanitizeTSVCell).join('\t'));
    }

    // Include inline drafts not already represented by a REWRITE command row
    var draftIds = Object.keys(drafts);
    for (var di = 0; di < draftIds.length; di++) {
      var dpid = draftIds[di];
      if (emittedDraftPids[dpid]) continue;
      var d = drafts[dpid];
      if (!d || (!d.revised_text.trim() && !isCutActionName(d.action))) continue;
      var dp = idx.byId[dpid] || null;
      var dSection = String(d.section || (dp && dp.section) || sectionFromPid(dpid));
      var dLocked = (dp && dp.voice_protected) ? 'YES' : 'NO';
      var dOrig = d.original_text || paraText(dp);
      var dAction = d.action || 'REWRITE';
      rows.push([
        'DRAFT-' + dpid,
        d.timestamp || new Date().toISOString(),
        'PARA',
        dSection,
        dpid,
        hashOf(dpid),
        '',
        '',
        dLocked,
        dAction,
        'QUEUED',
        d.revised_text,
        dOrig.slice(0, 400)
      ].map(sanitizeTSVCell).join('\t'));
    }

    return rows.join('\n');
  }

  /* -------------------------------------------------------------------------- */
  /*  Capability 3: Full Editorial State Backup & Restore (.json)               */
  /* -------------------------------------------------------------------------- */
  function buildBackupPayload() {
    var snapshot = {};
    var keyCount = 0;
    var seen = {};

    function capture(k) {
      if (seen[k]) return;
      seen[k] = true;
      var val = lsGet(k);
      if (val !== null && val !== undefined) {
        snapshot[k] = val;
        keyCount += 1;
      }
    }

    for (var i = 0; i < KNOWN_STORAGE_KEYS.length; i++) {
      capture(KNOWN_STORAGE_KEYS[i]);
    }

    // Capture any additional ap_wm_* / ap_v28_* / anti_philosophy_* keys in localStorage
    try {
      if (global.localStorage && typeof global.localStorage.length === 'number') {
        for (var j = 0; j < global.localStorage.length; j++) {
          var lk = global.localStorage.key(j);
          if (lk && /^(ap_wm_|ap_v28_|anti_philosophy_)/.test(lk)) {
            capture(lk);
          }
        }
      }
    } catch (e) { /* ignore */ }

    return {
      format: 'anti_philosophy_editorial_backup',
      version: VERSION,
      exportedAt: new Date().toISOString(),
      keyCount: keyCount,
      stats: computeStats(),
      storage: snapshot
    };
  }

  function restoreBackup(input) {
    var payload = input;
    if (typeof input === 'string') {
      payload = JSON.parse(input);
    }
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid backup JSON payload.');
    }
    var map = (payload.storage && typeof payload.storage === 'object') ? payload.storage : payload;
    var keys = Object.keys(map);
    var restored = 0;

    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!/^(ap_wm_|ap_v28_|anti_philosophy_|ap_command_dock_|command_dock_)/.test(k)) continue;
      var v = map[k];
      if (v === null || v === undefined) continue;
      var strVal = typeof v === 'string' ? v : JSON.stringify(v);
      if (lsSet(k, strVal)) restored += 1;
    }

    if (global.WorkModeFlowTools && typeof global.WorkModeFlowTools.refreshWordBudget === 'function') {
      try { global.WorkModeFlowTools.refreshWordBudget(); } catch (e) { /* ignore */ }
    }
    if (global.WorkModeFlowTools && typeof global.WorkModeFlowTools.syncMarginalia === 'function') {
      try { global.WorkModeFlowTools.syncMarginalia(); } catch (e) { /* ignore */ }
    }
    if (state.modalOpen) renderModalBody();

    return { restoredKeys: restored, exportedAt: payload.exportedAt || '' };
  }

  /* -------------------------------------------------------------------------- */
  /*  Download / Clipboard Helpers                                              */
  /* -------------------------------------------------------------------------- */
  function triggerDownload(filename, content, mimeType) {
    if (!doc || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return false;
    }
    try {
      var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      doc.body.appendChild(a);
      a.click();
      global.setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
      }, 400);
      return true;
    } catch (e) {
      return false;
    }
  }

  function showToast(msg, isError) {
    if (!doc || !doc.body) return;
    var el = $(TOAST_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wm-exp-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      doc.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.classList.toggle('is-err', !!isError);
    el.classList.add('is-visible');
    if (state.toastTimer) global.clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      if (el) el.classList.remove('is-visible');
    }, 2800);
  }

  function downloadPatchManifest() {
    var manifest = buildPatchManifest();
    var json = JSON.stringify(manifest, null, 2);
    triggerDownload('v29_patch_manifest.json', json, 'application/json;charset=utf-8');
    showToast('Downloaded v29_patch_manifest.json (' + manifest.length + ' entries)');
    return manifest;
  }

  function downloadMarkdownReview() {
    var md = buildMarkdownReview();
    triggerDownload('v29_editorial_review.md', md, 'text/markdown;charset=utf-8');
    showToast('Downloaded v29_editorial_review.md');
    return md;
  }

  function downloadSheetsTSV() {
    var tsv = buildSheetsTSV();
    triggerDownload('v29_sheets_batch.tsv', tsv, 'text/tab-separated-values;charset=utf-8');
    var rowCount = Math.max(0, tsv.split('\n').length - 1);
    showToast('Downloaded v29_sheets_batch.tsv (' + rowCount + ' rows)');
    return tsv;
  }

  function copySheetsTSV() {
    var tsv = buildSheetsTSV();
    var rowCount = Math.max(0, tsv.split('\n').length - 1);
    if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
      global.navigator.clipboard.writeText(tsv).then(function () {
        showToast('Copied ' + rowCount + ' TSV row' + (rowCount === 1 ? '' : 's') + ' for Google Sheets');
      }).catch(function () {
        showToast('Clipboard blocked — use Download TSV instead', true);
      });
    } else {
      showToast('Clipboard API unavailable — use Download TSV', true);
    }
    return tsv;
  }

  function downloadBackupJSON() {
    var backup = buildBackupPayload();
    var json = JSON.stringify(backup, null, 2);
    var stamp = new Date().toISOString().slice(0, 10);
    triggerDownload('ap_editorial_backup_' + stamp + '.json', json, 'application/json;charset=utf-8');
    showToast('Exported full backup (' + backup.keyCount + ' storage keys)');
    return backup;
  }

  /* -------------------------------------------------------------------------- */
  /*  Styles & Cockpit Modal UI                                                 */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (!doc || !doc.head || $(STYLE_ID)) return;
    var st = doc.createElement('style');
    st.id = STYLE_ID;
    st.textContent = [
      '.wm-exp-topbar-btn {',
      '  display: inline-flex; align-items: center; gap: 5px;',
      '  padding: 4px 10px; border-radius: 999px;',
      '  border: 1px solid rgba(212, 175, 106, 0.42);',
      '  background: linear-gradient(135deg, rgba(212, 175, 106, 0.16), rgba(15, 18, 28, 0.8));',
      '  color: #f6e3b4; font: 600 11.5px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  letter-spacing: 0.02em; cursor: pointer; white-space: nowrap;',
      '  transition: background 0.16s ease, border-color 0.16s ease, transform 0.12s ease;',
      '}',
      '.wm-exp-topbar-btn:hover { background: rgba(212, 175, 106, 0.28); border-color: rgba(212, 175, 106, 0.85); }',

      '.wm-exp-backdrop {',
      '  position: fixed; inset: 0; z-index: 99900;',
      '  background: rgba(5, 7, 12, 0.72); backdrop-filter: blur(8px);',
      '  display: flex; align-items: center; justify-content: center; padding: 20px;',
      '}',
      '.wm-exp-backdrop[hidden] { display: none; }',

      '.wm-exp-modal {',
      '  width: min(1040px, 100%); max-height: 90vh;',
      '  display: flex; flex-direction: column;',
      '  border-radius: 16px; border: 1px solid rgba(212, 175, 106, 0.34);',
      '  background: linear-gradient(180deg, rgba(16, 19, 29, 0.98), rgba(10, 12, 19, 0.98));',
      '  color: #f3efe6; box-shadow: 0 28px 80px rgba(0, 0, 0, 0.65);',
      '  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;',
      '  overflow: hidden;',
      '}',

      '.wm-exp-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 12px;',
      '  padding: 16px 20px; border-bottom: 1px solid rgba(255, 255, 255, 0.08);',
      '}',
      '.wm-exp-title { margin: 0; font-size: 16px; font-weight: 700; letter-spacing: 0.01em; color: #f6e3b4; }',
      '.wm-exp-sub { font-size: 11.5px; color: rgba(235, 232, 224, 0.64); margin-top: 2px; }',
      '.wm-exp-close {',
      '  border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.06);',
      '  color: #f3efe6; border-radius: 8px; padding: 6px 10px; font-size: 13px; cursor: pointer;',
      '}',
      '.wm-exp-close:hover { background: rgba(255, 255, 255, 0.14); }',

      '.wm-exp-body { padding: 18px 20px 22px; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; }',

      '.wm-exp-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }',
      '@media (max-width: 780px) { .wm-exp-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
      '.wm-exp-kpi {',
      '  padding: 12px 14px; border-radius: 12px;',
      '  border: 1px solid rgba(212, 175, 106, 0.22); background: rgba(255, 255, 255, 0.03);',
      '}',
      '.wm-exp-kpi-label { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.06em; color: rgba(235, 232, 224, 0.62); }',
      '.wm-exp-kpi-val { font-size: 20px; font-weight: 700; margin-top: 5px; font-variant-numeric: tabular-nums; color: #f8f5ee; }',
      '.wm-exp-kpi-sub { font-size: 11px; color: #34d399; margin-top: 3px; font-variant-numeric: tabular-nums; }',

      '.wm-exp-section-title { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.07em; color: #d4af6a; margin: 0 0 8px; }',

      '.wm-exp-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; }',
      '@media (max-width: 860px) { .wm-exp-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }',
      '@media (max-width: 480px) { .wm-exp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
      '.wm-exp-cell {',
      '  padding: 9px 10px; border-radius: 10px;',
      '  border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.025);',
      '  display: flex; flex-direction: column; gap: 4px;',
      '}',
      '.wm-exp-cell.is-done { border-color: rgba(52, 211, 153, 0.45); background: rgba(16, 185, 129, 0.1); }',
      '.wm-exp-cell-top { display: flex; justify-content: space-between; align-items: center; gap: 4px; }',
      '.wm-exp-cell-code { font: 700 11.5px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #f6e3b4; }',
      '.wm-exp-cell-pct { font: 600 10.5px/1 ui-monospace, SFMono-Regular, Menlo, monospace; color: #9ee8c7; }',
      '.wm-exp-bar { height: 4px; border-radius: 99px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }',
      '.wm-exp-bar-fill { height: 100%; border-radius: 99px; background: linear-gradient(90deg, #d4af6a, #34d399); }',
      '.wm-exp-cell-meta { font-size: 10px; color: rgba(235, 232, 224, 0.56); font-variant-numeric: tabular-nums; }',

      '.wm-exp-actions { display: flex; flex-wrap: wrap; gap: 8px; }',
      '.wm-exp-btn {',
      '  display: inline-flex; align-items: center; gap: 6px;',
      '  padding: 9px 13px; border-radius: 10px;',
      '  border: 1px solid rgba(212, 175, 106, 0.45); background: rgba(212, 175, 106, 0.14);',
      '  color: #f6e3b4; font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  cursor: pointer; white-space: nowrap;',
      '}',
      '.wm-exp-btn:hover { background: rgba(212, 175, 106, 0.26); border-color: rgba(212, 175, 106, 0.85); }',
      '.wm-exp-btn.is-primary { background: linear-gradient(135deg, #d4af6a, #b88b3a); color: #120f08; border-color: #f0d07a; font-weight: 700; }',
      '.wm-exp-btn.is-secondary { border-color: rgba(255, 255, 255, 0.18); background: rgba(255, 255, 255, 0.06); color: #e8e4da; }',
      '.wm-exp-btn.is-secondary:hover { background: rgba(255, 255, 255, 0.14); }',

      '.wm-exp-toast {',
      '  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%) translateY(10px);',
      '  z-index: 99999; padding: 9px 16px; border-radius: 999px;',
      '  background: rgba(14, 17, 26, 0.96); border: 1px solid rgba(212, 175, 106, 0.55);',
      '  color: #f6f2e9; font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  opacity: 0; pointer-events: none; transition: opacity 0.18s ease, transform 0.18s ease;',
      '}',
      '.wm-exp-toast.is-err { border-color: rgba(248, 113, 113, 0.85); color: #fecaca; }',
      '.wm-exp-toast.is-visible { opacity: 1; transform: translateX(-50%) translateY(0); }'
    ].join('\n');
    doc.head.appendChild(st);
  }

  function ensureModal() {
    if (!doc || !doc.body) return null;
    injectStyles();
    var backdrop = $(BACKDROP_ID);
    if (backdrop) return backdrop;

    backdrop = doc.createElement('div');
    backdrop.id = BACKDROP_ID;
    backdrop.className = 'wm-exp-backdrop';
    backdrop.hidden = true;
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'wm-exp-modal-title');

    backdrop.innerHTML =
      '<div id="' + MODAL_ID + '" class="wm-exp-modal">' +
        '<div class="wm-exp-head">' +
          '<div>' +
            '<h2 id="wm-exp-modal-title" class="wm-exp-title">📦 Session Velocity Cockpit & v29 Patch Exporter</h2>' +
            '<div class="wm-exp-sub">ANTI-PHILOSOPHY · Shift+E to toggle · All exports work 100% offline</div>' +
          '</div>' +
          '<button type="button" class="wm-exp-close" id="wm-exp-close-btn" aria-label="Close Export Cockpit">✕ Close</button>' +
        '</div>' +
        '<div class="wm-exp-body" id="wm-exp-body"></div>' +
        '<input type="file" id="' + FILE_INPUT_ID + '" accept=".json,application/json" hidden />' +
      '</div>';

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });

    doc.body.appendChild(backdrop);

    var closeBtn = $('wm-exp-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);

    var fileInput = $(FILE_INPUT_ID);
    if (fileInput) {
      fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          try {
            var res = restoreBackup(String(reader.result || ''));
            showToast('Restored ' + res.restoredKeys + ' storage key' + (res.restoredKeys === 1 ? '' : 's') + ' from backup');
          } catch (err) {
            showToast('Backup restore failed: ' + (err && err.message || err), true);
          }
          fileInput.value = '';
        };
        reader.readAsText(file);
      });
    }

    return backdrop;
  }

  function renderModalBody() {
    var body = $('wm-exp-body');
    if (!body) return null;
    var stats = computeStats();
    var manifest = buildPatchManifest();

    var gridHtml = '';
    for (var i = 0; i < stats.sections.length; i++) {
      var s = stats.sections[i];
      var doneCls = s.completionPct >= 100 ? ' is-done' : '';
      gridHtml +=
        '<div class="wm-exp-cell' + doneCls + '" title="' + esc(s.title) + ' — ' + s.triagedCount + ' triaged, ' + s.draftsCount + ' rewrites, ' + s.commandsCount + ' cmds, ' + s.marginaliaCount + ' notes">' +
          '<div class="wm-exp-cell-top">' +
            '<span class="wm-exp-cell-code">' + esc(s.section) + '</span>' +
            '<span class="wm-exp-cell-pct">' + s.completionPct + '%</span>' +
          '</div>' +
          '<div class="wm-exp-bar"><div class="wm-exp-bar-fill" style="width:' + s.completionPct + '%"></div></div>' +
          '<div class="wm-exp-cell-meta">' + s.touchedCount + '/' + s.totalParas + ' · ' + (s.wordsDelta < 0 ? s.wordsDelta + 'w' : (s.wordsDelta > 0 ? '+' + s.wordsDelta + 'w' : fmtNum(s.totalWords) + 'w')) + '</div>' +
        '</div>';
    }

    body.innerHTML =
      '<div class="wm-exp-kpis">' +
        '<div class="wm-exp-kpi">' +
          '<div class="wm-exp-kpi-label">Paras Triaged</div>' +
          '<div class="wm-exp-kpi-val">' + fmtNum(stats.triagedCount) + ' / ' + fmtNum(stats.totalParas) + '</div>' +
          '<div class="wm-exp-kpi-sub">' + stats.triagedPct + '% reviewed · ' + fmtNum(stats.marginaliaCount) + ' notes</div>' +
        '</div>' +
        '<div class="wm-exp-kpi">' +
          '<div class="wm-exp-kpi-label">Inline Rewrites Saved</div>' +
          '<div class="wm-exp-kpi-val">' + fmtNum(stats.draftsCount) + '</div>' +
          '<div class="wm-exp-kpi-sub">' + (stats.draftWordsDelta > 0 ? '+' : '') + fmtNum(stats.draftWordsDelta) + 'w net draft delta</div>' +
        '</div>' +
        '<div class="wm-exp-kpi">' +
          '<div class="wm-exp-kpi-label">Commands Queued</div>' +
          '<div class="wm-exp-kpi-val">' + fmtNum(stats.queuedCommandsCount) + '</div>' +
          '<div class="wm-exp-kpi-sub">' + fmtNum(stats.cutCommandsCount) + ' cut · ' + fmtNum(manifest.length) + ' patch entries</div>' +
        '</div>' +
        '<div class="wm-exp-kpi">' +
          '<div class="wm-exp-kpi-label">Words Shaved → 85k Target</div>' +
          '<div class="wm-exp-kpi-val">-' + fmtNum(stats.wordsShaved) + 'w</div>' +
          '<div class="wm-exp-kpi-sub">' + fmtNum(stats.totalWords) + ' → ' + fmtNum(stats.projectedWords) + 'w (' + stats.targetProgressPct + '%)</div>' +
        '</div>' +
      '</div>' +

      '<div>' +
        '<div class="wm-exp-section-title">18-Section Chapter Completion Grid</div>' +
        '<div class="wm-exp-grid">' + gridHtml + '</div>' +
      '</div>' +

      '<div>' +
        '<div class="wm-exp-section-title">1-Click v29 Patch Bundle Exporter</div>' +
        '<div class="wm-exp-actions">' +
          '<button type="button" class="wm-exp-btn is-primary" id="wm-exp-dl-json">⬇ Download v29_patch_manifest.json</button>' +
          '<button type="button" class="wm-exp-btn" id="wm-exp-dl-md">⬇ Download v29_editorial_review.md</button>' +
          '<button type="button" class="wm-exp-btn" id="wm-exp-copy-tsv">📋 Copy Sheets TSV</button>' +
          '<button type="button" class="wm-exp-btn is-secondary" id="wm-exp-dl-tsv">⬇ Download v29_sheets_batch.tsv</button>' +
        '</div>' +
      '</div>' +

      '<div>' +
        '<div class="wm-exp-section-title">Full Editorial State Backup & Restore (.json)</div>' +
        '<div class="wm-exp-actions">' +
          '<button type="button" class="wm-exp-btn is-secondary" id="wm-exp-backup-btn">💾 Export Full Backup JSON</button>' +
          '<button type="button" class="wm-exp-btn is-secondary" id="wm-exp-restore-btn">📂 Import Backup JSON</button>' +
        '</div>' +
      '</div>';

    var dlJson = $('wm-exp-dl-json');
    if (dlJson) dlJson.addEventListener('click', downloadPatchManifest);
    var dlMd = $('wm-exp-dl-md');
    if (dlMd) dlMd.addEventListener('click', downloadMarkdownReview);
    var copyTsv = $('wm-exp-copy-tsv');
    if (copyTsv) copyTsv.addEventListener('click', copySheetsTSV);
    var dlTsv = $('wm-exp-dl-tsv');
    if (dlTsv) dlTsv.addEventListener('click', downloadSheetsTSV);
    var bakBtn = $('wm-exp-backup-btn');
    if (bakBtn) bakBtn.addEventListener('click', downloadBackupJSON);
    var resBtn = $('wm-exp-restore-btn');
    if (resBtn) {
      resBtn.addEventListener('click', function () {
        var inp = $(FILE_INPUT_ID);
        if (inp) inp.click();
      });
    }

    return stats;
  }

  function openModal() {
    var backdrop = ensureModal();
    if (!backdrop) return null;
    state.lastFocus = doc.activeElement || null;
    state.modalOpen = true;
    backdrop.hidden = false;
    var stats = renderModalBody();
    var closeBtn = $('wm-exp-close-btn');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      try { closeBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    return stats;
  }

  function closeModal() {
    var backdrop = $(BACKDROP_ID);
    if (backdrop) backdrop.hidden = true;
    state.modalOpen = false;
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      try { state.lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    state.lastFocus = null;
  }

  function toggleModal() {
    if (state.modalOpen) {
      closeModal();
      return false;
    }
    openModal();
    return true;
  }

  /* -------------------------------------------------------------------------- */
  /*  Topbar Mounting & Hotkey (Shift+E)                                        */
  /* -------------------------------------------------------------------------- */
  function mountTopbarButton() {
    if (!doc) return false;
    var wm = $('work-mode');
    if (!wm) return false;
    injectStyles();

    var toolbarRight = wm.querySelector('.wm-toolbar-right') || wm.querySelector('.wm-header-right') || wm.querySelector('#wm-big-nav-bar');
    if (!toolbarRight || $(BTN_ID)) return !!$(BTN_ID);

    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.id = BTN_ID;
    btn.className = 'wm-exp-topbar-btn';
    btn.textContent = '📦 Export';
    btn.title = 'Session Velocity Cockpit & v29 Patch Exporter (Shift+E)';
    btn.addEventListener('click', openModal);

    var flowGroup = $('wm-flow-group');
    if (flowGroup && flowGroup.parentNode === toolbarRight) {
      toolbarRight.insertBefore(btn, flowGroup.nextSibling);
    } else {
      toolbarRight.insertBefore(btn, toolbarRight.firstChild);
    }
    state.mounted = true;
    return true;
  }

  function onKeyDown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    var key = String(e.key || '').toLowerCase();

    if (state.modalOpen && key === 'escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeModal();
      return;
    }

    if (!isWorkModeOpen()) return;
    var target = (e.target && e.target.nodeType === 1) ? e.target : (doc ? doc.activeElement : null);
    if (isEditable(target)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.shiftKey && key === 'e') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleModal();
    }
  }

  function init() {
    if (!doc) return;
    global.addEventListener('keydown', onKeyDown, true);
    mountTopbarButton();
    if (global.MutationObserver && doc.body) {
      var obs = new global.MutationObserver(function () {
        if ($('work-mode') && !$(BTN_ID)) {
          mountTopbarButton();
        }
      });
      obs.observe(doc.body, { childList: true });
      state.observers.push(obs);
    }
  }

  if (doc) {
    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Public API                                                                */
  /* -------------------------------------------------------------------------- */
  global.WorkModeSessionExport = {
    version: VERSION,
    KNOWN_STORAGE_KEYS: KNOWN_STORAGE_KEYS.slice(),
    mount: mountTopbarButton,
    openModal: openModal,
    closeModal: closeModal,
    toggleModal: toggleModal,
    isOpen: function () { return state.modalOpen; },
    computeStats: computeStats,
    buildPatchManifest: buildPatchManifest,
    buildMarkdownReview: buildMarkdownReview,
    buildSheetsTSV: buildSheetsTSV,
    buildBackupPayload: buildBackupPayload,
    restoreBackup: restoreBackup,
    downloadPatchManifest: downloadPatchManifest,
    downloadMarkdownReview: downloadMarkdownReview,
    downloadSheetsTSV: downloadSheetsTSV,
    copySheetsTSV: copySheetsTSV,
    downloadBackupJSON: downloadBackupJSON
  };
})(typeof window !== 'undefined' ? window : globalThis);
