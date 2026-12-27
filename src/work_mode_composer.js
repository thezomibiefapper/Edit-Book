/* ============================================================================
 * ANTI-PHILOSOPHY v28 — Work Mode Floating Composer (window.WorkModeComposer)
 *
 * Antigravity-style floating frosted-glass prompt overlay anchored at the
 * bottom-center of the Work Mode reader pane (#wm-reader-stage).
 *
 * Responsibilities:
 *   - Replace the cramped inline .wm-cmd-card inside .wm-rail (hidden via CSS,
 *     DOM preserved intact so work_mode_engine.js never hits null refs).
 *   - Default ALWAYS to "User Commands" (sends action: 'COMMENT' tagged with
 *     [USER_COMMAND] so live Apps Script accepts it even on Voice-Locked targets).
 *   - Provide Endnote, Frame, Fact-Check tabs everywhere; add Rewrite, Insert,
 *     and Cut ONLY on unlocked CH06–CHEAT targets.
 *   - Enter sends immediately to Google Sheet via CloudSync.addUserCommand +
 *     pushUserCommands; Shift+Enter inserts a newline.
 *   - Per-target unsent draft persistence in localStorage, inline send status,
 *     non-intrusive confirmation toast, and per-paragraph History popover
 *     (Retry Push, Copy TSV, Delete).
 *   - Full Obsidian, Parchment, and Midnight theme integration.
 *
 * Strictly zero mutation of window.BOOK_GRAPH and zero external network calls
 * beyond CloudSync's configured Sheet endpoint.
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;
  if (!doc) return;

  var STYLE_ID = 'wmc-styles';
  var ROOT_ID = 'wmc-root';
  var PILL_ID = 'wmc-pill';
  var OVERLAY_ID = 'work-mode';
  var STAGE_ID = 'wm-reader-stage';

  var FALLBACK_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var DRAFTS_KEY = 'ap_wm_composer_drafts_v1';
  var OPEN_STATE_KEY = 'ap_wm_composer_open_v1';
  var MAX_DRAFTS = 200;
  var EXCERPT_MAX = 600;

  var FALLBACK_COLUMNS = [
    'Command_ID', 'Created_At', 'Target_Type', 'Section', 'P_ID', 'P_Hash',
    'L_ID', 'L_Hash', 'Voice_Locked', 'Action', 'Status', 'Command_Text', 'Target_Excerpt'
  ];

  var UNLOCKED_SECTIONS = {
    CH06: true, CH07: true, CH08: true, CH09: true, CH10: true,
    CH11: true, CH12: true, CH13: true, CH14: true, EPILOGUE: true, CHEAT: true
  };

  var USER_CMD_PREFIX = '[USER_COMMAND]';

  var TABS = [
    {
      id: 'USER_COMMAND',
      label: 'User Commands',
      action: 'COMMENT',
      unlockedOnly: false,
      placeholder: 'Write a command or note for this para…',
      title: 'Direct author commentary sent to User Commands tab (accepted on locked targets)',
      aliases: ['user command', 'user commands', 'user_command', 'user_commands', 'comment', 'note', 'ramble']
    },
    {
      id: 'ENDNOTE_ADD',
      label: 'Endnote',
      action: 'ENDNOTE_ADD',
      unlockedOnly: false,
      placeholder: 'Draft or specify an endnote anchored here… (Enter to send to Sheet, Shift+Enter for newline)',
      title: 'Add an endnote without altering the prose (ENDNOTE_ADD)',
      aliases: ['endnote', 'endnote_add', 'endnote add', 'footnote']
    },
    {
      id: 'FRAME_APPEND',
      label: 'Frame',
      action: 'FRAME_APPEND',
      unlockedOnly: false,
      placeholder: 'Append a framing note for this passage… (Enter to send to Sheet, Shift+Enter for newline)',
      title: 'Append a framing note without altering the prose (FRAME_APPEND)',
      aliases: ['frame', 'frame_append', 'frame append', 'framing']
    },
    {
      id: 'FACT_CHECK',
      label: 'Fact-Check',
      action: 'FACT_CHECK',
      unlockedOnly: false,
      placeholder: 'Claim or citation to verify… (Enter to send to Sheet, Shift+Enter for newline)',
      title: 'Flag a factual claim for verification (FACT_CHECK)',
      aliases: ['fact-check', 'fact check', 'fact_check', 'factcheck', 'verify']
    },
    {
      id: 'REWRITE',
      label: 'Rewrite',
      action: 'REWRITE',
      unlockedOnly: true,
      placeholder: 'Rewrite instruction for this unlocked passage… (Enter to send to Sheet, Shift+Enter for newline)',
      title: 'Propose a rewrite (unlocked CH06–CHEAT only)',
      aliases: ['rewrite', 'edit', 'tighten', 'deslop', 'de-slop']
    },
    {
      id: 'INSERT_AFTER',
      label: 'Insert',
      action: 'INSERT_AFTER',
      unlockedOnly: true,
      placeholder: 'What to insert after this target… (Enter to send to Sheet, Shift+Enter for newline)',
      title: 'Insert text after this target (unlocked CH06–CHEAT only)',
      aliases: ['insert', 'insert_after', 'insert after', 'bridge']
    },
    {
      id: 'CUT',
      label: 'Cut',
      action: 'CUT',
      unlockedOnly: true,
      placeholder: 'Why to cut this unlocked target… (Enter to send to Sheet, Shift+Enter for newline)',
      title: 'Propose cutting this target (unlocked CH06–CHEAT only)',
      aliases: ['cut', 'delete', 'remove', 'trim']
    }
  ];

  var ICON_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg>';
  var ICON_SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M6.5 10.5 12 5l5.5 5.5"/></svg>';
  var ICON_CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';
  var ICON_MINUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>';
  var ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
  var ICON_RETRY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.8h-4.8"/></svg>';
  var ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/></svg>';
  var ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var ICON_LINK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10.8 5.13"/><path d="M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07l1.32-1.32"/></svg>';

  var state = {
    mounted: false,
    open: false,
    historyOpen: false,
    activeTabId: 'USER_COMMAND',
    sending: false,
    sendWatchdog: null,
    lastSendId: '',
    lastSendState: '', // '', 'sending', 'sent', 'offline', 'local'
    lastSendError: '',
    sendStateTimer: null,
    toastTimer: null,
    drafts: {},
    draftKey: '',
    targetSig: '',
    ctx: null,
    wmRoot: null,
    stageEl: null,
    rootEl: null,
    pillEl: null,
    bodyObserver: null,
    wmObserver: null,
    syncUnsub: null,
    rafPending: false,
    graphRef: null,
    paraById: {},
    lineIndex: {}
  };

  /* -------------------------------------------------------------------------- */
  /*  Small utilities                                                           */
  /* -------------------------------------------------------------------------- */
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

  function normalizeSpace(text) {
    return String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
  }

  function storageGet(key) {
    try { return global.localStorage ? global.localStorage.getItem(key) : null; } catch (e) { return null; }
  }

  function storageSet(key, val) {
    try { if (global.localStorage) global.localStorage.setItem(key, val); } catch (e) { /* quota / private mode */ }
  }

  function genCmdId() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    var stamp = String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
    var rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return 'UCMD-' + stamp + '-' + rnd;
  }

  function isEditable(node) {
    if (!node || node.nodeType !== 1) return false;
    var tag = (node.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (node.isContentEditable) return true;
    return false;
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      var now = new Date();
      var sameDay = d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();
      var hh = String(d.getHours()).padStart(2, '0');
      var mm = String(d.getMinutes()).padStart(2, '0');
      if (sameDay) return hh + ':' + mm;
      return String(d.getMonth() + 1) + '/' + String(d.getDate()) + ' ' + hh + ':' + mm;
    } catch (e) {
      return '';
    }
  }

  function tsvCell(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[\t\r\n]+/g, ' ');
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

  function copyPlain(text, cb) {
    function finish(ok) { if (typeof cb === 'function') cb(!!ok); }
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        global.navigator.clipboard.writeText(text).then(
          function () { finish(true); },
          function () { finish(legacyCopyBool(text)); }
        );
        return;
      }
    } catch (e) { /* fall through */ }
    finish(legacyCopyBool(text));
  }

  /* -------------------------------------------------------------------------- */
  /*  Read-only index of window.BOOK_GRAPH (never mutates manuscript prose)     */
  /* -------------------------------------------------------------------------- */
  function ensureGraphIndex() {
    var g = global.BOOK_GRAPH;
    if (!g || !Array.isArray(g.paragraphs)) return false;
    if (state.graphRef === g) return true;
    var pMap = {};
    var lMap = {};
    for (var i = 0; i < g.paragraphs.length; i++) {
      var p = g.paragraphs[i];
      var pid = String(p && p.p_id || '');
      if (!pid) continue;
      pMap[pid] = p;
      var lines = Array.isArray(p.lines) ? p.lines : [];
      for (var j = 0; j < lines.length; j++) {
        var ln = lines[j];
        var lid = String(ln && ln.line_id || '');
        if (!lid) continue;
        lMap[lid] = { para: p, line: ln };
      }
    }
    state.graphRef = g;
    state.paraById = pMap;
    state.lineIndex = lMap;
    return true;
  }

  function readParaText(p) {
    if (!p || !Array.isArray(p.lines)) return '';
    var parts = [];
    for (var i = 0; i < p.lines.length; i++) {
      var t = normalizeSpace(p.lines[i] && p.lines[i].text);
      if (t) parts.push(t);
    }
    return parts.join(' ');
  }

  /* -------------------------------------------------------------------------- */
  /*  Active target detection from Work Mode DOM + BOOK_GRAPH                   */
  /* -------------------------------------------------------------------------- */
  function detectTargetContext() {
    var wm = state.wmRoot || doc.getElementById(OVERLAY_ID);
    if (!wm) return null;
    ensureGraphIndex();

    var pid = '';
    var lid = '';
    var isLine = false;

    // 1. Check active line first when in line view
    var activeLineEl = wm.querySelector('.wm-line.is-active');
    if (activeLineEl) {
      lid = String(activeLineEl.getAttribute('data-lid') || '').trim();
      pid = String(activeLineEl.getAttribute('data-pid') || '').trim();
      isLine = !!lid;
    }

    // 2. Check active paragraph in para view
    if (!pid) {
      var activeParaEl = wm.querySelector('.wm-para.is-active');
      if (activeParaEl) {
        pid = String(activeParaEl.getAttribute('data-pid') || '').trim();
      }
    }

    // 3. Fallback to hidden #wm-target-card chips maintained by work_mode_engine.js
    if (!pid) {
      var targetCard = wm.querySelector('#wm-target-card');
      if (targetCard) {
        var idChips = targetCard.querySelectorAll('.wm-chip-id');
        if (idChips.length >= 1) pid = String(idChips[0].textContent || '').trim();
        if (idChips.length >= 2) {
          lid = String(idChips[1].textContent || '').trim();
          isLine = !!lid;
        }
      }
    }

    var rec = (isLine && lid && state.lineIndex[lid]) ? state.lineIndex[lid] : null;
    var p = (rec && rec.para) || (pid && state.paraById[pid]) || null;
    if (p && !pid) pid = String(p.p_id || '');
    if (!pid && !lid) return null;

    var section = '';
    if (p && p.section) {
      section = String(p.section);
    } else {
      var secSel = doc.getElementById('wm-section-select');
      if (secSel && secSel.value) section = String(secSel.value);
    }

    var locked = !!(p && p.voice_protected);
    if (!p) {
      var lockChip = wm.querySelector('#wm-target-card .wm-chip-lock');
      if (lockChip) locked = true;
    }

    var excerpt = '';
    if (isLine && rec && rec.line) {
      excerpt = normalizeSpace(rec.line.text || '');
    } else if (p) {
      excerpt = readParaText(p);
    }
    if (!excerpt) {
      var textEl = isLine
        ? (activeLineEl && activeLineEl.querySelector('.wm-line-text'))
        : wm.querySelector('.wm-para.is-active .wm-para-text');
      if (textEl) excerpt = normalizeSpace(textEl.textContent || '');
    }

    var pHash = hashOf(pid);
    var lHash = isLine && lid ? hashOf(lid) : '';
    var allowUnlocked = !locked && !!UNLOCKED_SECTIONS[section.toUpperCase()];

    return {
      target_type: isLine ? 'LINE' : 'PARA',
      section: section || '',
      p_id: pid,
      p_hash: pHash,
      l_id: isLine ? lid : '',
      l_hash: lHash,
      voice_locked: locked,
      allow_unlocked: allowUnlocked,
      excerpt: excerpt.slice(0, EXCERPT_MAX)
    };
  }

  function draftKeyFor(ctx) {
    if (!ctx) return '';
    return ctx.target_type + ':' + (ctx.l_id || ctx.p_id);
  }

  /* -------------------------------------------------------------------------- */
  /*  Drafts persistence (per-target unsent text)                               */
  /* -------------------------------------------------------------------------- */
  function loadDrafts() {
    try {
      var raw = storageGet(DRAFTS_KEY);
      if (!raw) { state.drafts = {}; return; }
      var parsed = JSON.parse(raw);
      state.drafts = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
    } catch (e) {
      state.drafts = {};
    }
  }

  function saveDrafts() {
    try {
      var keys = Object.keys(state.drafts);
      if (keys.length > MAX_DRAFTS) {
        keys.sort(function (a, b) {
          var ta = (state.drafts[a] && state.drafts[a].ts) || 0;
          var tb = (state.drafts[b] && state.drafts[b].ts) || 0;
          return tb - ta;
        });
        var trimmed = {};
        for (var i = 0; i < MAX_DRAFTS; i++) trimmed[keys[i]] = state.drafts[keys[i]];
        state.drafts = trimmed;
      }
      storageSet(DRAFTS_KEY, JSON.stringify(state.drafts));
    } catch (e) { /* ignore */ }
  }

  function getDraftText(key) {
    if (!key) return '';
    var entry = state.drafts[key];
    if (!entry) return '';
    return typeof entry === 'string' ? entry : String(entry.text || '');
  }

  function setDraftText(key, text) {
    if (!key) return;
    var val = String(text || '');
    if (!val.trim()) {
      if (state.drafts[key] !== undefined) {
        delete state.drafts[key];
        saveDrafts();
      }
      return;
    }
    state.drafts[key] = { text: val, ts: Date.now() };
    saveDrafts();
  }

  /* -------------------------------------------------------------------------- */
  /*  CloudSync helpers (strictly via existing CloudSync API)                   */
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
    if (typeof cs.isConfigured === 'function') {
      try { return !!cs.isConfigured(); } catch (e) { /* fall through */ }
    }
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

  function queueColumns() {
    var cs = cloudSync();
    if (cs && Array.isArray(cs.USER_COMMAND_COLUMNS) && cs.USER_COMMAND_COLUMNS.length) {
      return cs.USER_COMMAND_COLUMNS;
    }
    return FALLBACK_COLUMNS;
  }

  function fallbackQueueRead() {
    try {
      var raw = storageGet(FALLBACK_QUEUE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function fallbackQueueWrite(arr) {
    storageSet(FALLBACK_QUEUE_KEY, JSON.stringify(arr));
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

  function getCommandById(id) {
    var q = readQueue();
    var target = String(id || '');
    for (var i = 0; i < q.length; i++) {
      if (String(q[i].id || q[i].Command_ID || '') === target) return q[i];
    }
    return null;
  }

  function getPendingCommands() {
    var q = readQueue();
    var out = [];
    for (var i = 0; i < q.length; i++) {
      if (String(q[i].sync_state || 'local_only') !== 'synced') out.push(q[i]);
    }
    return out;
  }

  function getParaHistory(pId) {
    if (!pId) return [];
    var q = readQueue();
    var out = [];
    var target = String(pId);
    for (var i = 0; i < q.length; i++) {
      var row = q[i];
      if (String(row.p_id || row.P_ID || '') === target) out.push(row);
    }
    out.sort(function (a, b) {
      var ta = Date.parse(a.created_at || a.Created_At || '') || 0;
      var tb = Date.parse(b.created_at || b.Created_At || '') || 0;
      return tb - ta;
    });
    return out;
  }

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

  function rowsToTsv(rows) {
    var cols = queueColumns();
    var out = [cols.join('\t')];
    for (var i = 0; i < rows.length; i++) {
      var cells = [];
      for (var c = 0; c < cols.length; c++) cells.push(tsvCell(columnValue(rows[i], cols[c])));
      out.push(cells.join('\t'));
    }
    return out.join('\r\n');
  }

  function syncRailQueueBadges() {
    var len = String(readQueue().length);
    var qCount = doc.getElementById('wm-queue-count');
    var rCount = doc.getElementById('wm-rail-qcount');
    if (qCount) qCount.textContent = len;
    if (rCount) rCount.textContent = len;
  }

  function openSheetSetup() {
    var cs = cloudSync();
    if (cs && typeof cs.openModal === 'function') {
      try {
        cs.openModal();
        global.setTimeout(function () {
          var modal = doc.getElementById('ap-v28-cloud-sync-modal');
          if (!modal) return;
          var first = modal.querySelector('.ap-cs-close, button, input, select, textarea');
          if (first && typeof first.focus === 'function') {
            try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          }
        }, 30);
        return;
      } catch (e) { /* ignore */ }
    }
    showToast('CloudSync is not available in this build.', 'error');
  }

  /* -------------------------------------------------------------------------- */
  /*  Action tabs helpers                                                       */
  /* -------------------------------------------------------------------------- */
  function findTabById(id) {
    for (var i = 0; i < TABS.length; i++) {
      if (TABS[i].id === id) return TABS[i];
    }
    return TABS[0];
  }

  function resolveTab(input) {
    if (!input) return null;
    var norm = String(input).trim().toLowerCase();
    if (!norm) return null;
    for (var i = 0; i < TABS.length; i++) {
      var t = TABS[i];
      if (t.id.toLowerCase() === norm || t.label.toLowerCase() === norm || t.action.toLowerCase() === norm) {
        return t;
      }
      for (var j = 0; j < t.aliases.length; j++) {
        if (t.aliases[j] === norm) return t;
      }
    }
    return null;
  }

  function isTabAllowed(tab, ctx) {
    if (!tab) return false;
    if (!tab.unlockedOnly) return true;
    return !!(ctx && ctx.allow_unlocked);
  }

  function ensureValidTab(ctx) {
    var current = findTabById(state.activeTabId);
    if (!isTabAllowed(current, ctx)) {
      state.activeTabId = 'USER_COMMAND';
      current = TABS[0];
    }
    return current;
  }

  /* -------------------------------------------------------------------------- */
  /*  Scoped CSS (Obsidian + Parchment + Midnight AAA contrast)                 */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (doc.getElementById(STYLE_ID)) return;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      /* Gracefully retire cramped inline .wm-cmd-card inside .wm-rail while keeping
         DOM intact for work_mode_engine.js and preserving focus redirect on 'C'. */
      '#work-mode .wm-rail .wm-cmd-card {',
      '  position: absolute !important;',
      '  width: 0 !important;',
      '  height: 0 !important;',
      '  margin: 0 !important;',
      '  padding: 0 !important;',
      '  border: 0 !important;',
      '  overflow: hidden !important;',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '  clip-path: inset(50%) !important;',
      '}',

      /* Give the reader scroll extra floor so the last paragraph scrolls cleanly
         above the floating Antigravity prompt overlay. */
      '#work-mode .wm-reader-scroll {',
      '  padding-bottom: 240px !important;',
      '}',

      /* --- Local theme tokens (obsidian default) --- */
      '#wmc-root, #wmc-pill {',
      '  --wmc-bg: rgba(16, 17, 23, 0.86);',
      '  --wmc-bg-solid: #12141b;',
      '  --wmc-surface: rgba(255, 255, 255, 0.045);',
      '  --wmc-surface-hover: rgba(255, 255, 255, 0.085);',
      '  --wmc-border: rgba(212, 175, 106, 0.22);',
      '  --wmc-border-focus: rgba(229, 193, 118, 0.56);',
      '  --wmc-specular: rgba(255, 248, 232, 0.14);',
      '  --wmc-halo: rgba(229, 193, 118, 0.15);',
      '  --wmc-shadow: 0 20px 54px rgba(0, 0, 0, 0.56), 0 4px 14px rgba(0, 0, 0, 0.34);',
      '  --wmc-ink: #f6f2ea;',
      '  --wmc-ink-sec: #c9c2b8;',
      '  --wmc-ink-muted: #9a9389;',
      '  --wmc-gold: #e5c176;',
      '  --wmc-gold-dim: rgba(229, 193, 118, 0.16);',
      '  --wmc-btn-grad: linear-gradient(180deg, #f6cc70 0%, #dda43d 100%);',
      '  --wmc-btn-ink: #171105;',
      '  --wmc-amber: #f5b942;',
      '  --wmc-amber-bg: rgba(245, 185, 66, 0.14);',
      '  --wmc-amber-border: rgba(245, 185, 66, 0.38);',
      '  --wmc-ok: #4ade9c;',
      '  --wmc-ok-bg: rgba(74, 222, 156, 0.13);',
      '  --wmc-err: #f2937e;',
      '  --wmc-err-bg: rgba(242, 147, 126, 0.14);',
      '  --wmc-divider: rgba(255, 255, 255, 0.08);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, -apple-system, sans-serif);',
      '  color: var(--wmc-ink);',
      '  box-sizing: border-box;',
      '}',

      /* Parchment theme tokens */
      'html[data-theme="parchment"] #wmc-root,',
      'html[data-theme="parchment"] #wmc-pill {',
      '  --wmc-bg: rgba(251, 246, 236, 0.92);',
      '  --wmc-bg-solid: #faf4e8;',
      '  --wmc-surface: rgba(110, 71, 22, 0.06);',
      '  --wmc-surface-hover: rgba(110, 71, 22, 0.11);',
      '  --wmc-border: rgba(125, 81, 25, 0.28);',
      '  --wmc-border-focus: rgba(110, 71, 22, 0.62);',
      '  --wmc-specular: rgba(255, 255, 255, 0.85);',
      '  --wmc-halo: rgba(125, 81, 25, 0.14);',
      '  --wmc-shadow: 0 18px 46px rgba(42, 30, 14, 0.18), 0 4px 12px rgba(42, 30, 14, 0.09);',
      '  --wmc-ink: #1a1612;',
      '  --wmc-ink-sec: #3f362d;',
      '  --wmc-ink-muted: #65594a;',
      '  --wmc-gold: #6e4716;',
      '  --wmc-gold-dim: rgba(110, 71, 22, 0.12);',
      '  --wmc-btn-grad: linear-gradient(180deg, #855821 0%, #684214 100%);',
      '  --wmc-btn-ink: #fffbf3;',
      '  --wmc-amber: #8a4f06;',
      '  --wmc-amber-bg: rgba(160, 96, 12, 0.12);',
      '  --wmc-amber-border: rgba(138, 79, 6, 0.34);',
      '  --wmc-ok: #0c6248;',
      '  --wmc-ok-bg: rgba(12, 98, 72, 0.11);',
      '  --wmc-err: #981e18;',
      '  --wmc-err-bg: rgba(152, 30, 24, 0.10);',
      '  --wmc-divider: rgba(125, 81, 25, 0.16);',
      '}',

      /* Midnight theme tokens */
      'html[data-theme="midnight"] #wmc-root,',
      'html[data-theme="midnight"] #wmc-pill {',
      '  --wmc-bg: rgba(11, 19, 36, 0.89);',
      '  --wmc-bg-solid: #0d172c;',
      '  --wmc-surface: rgba(148, 197, 255, 0.07);',
      '  --wmc-surface-hover: rgba(56, 189, 248, 0.13);',
      '  --wmc-border: rgba(56, 189, 248, 0.25);',
      '  --wmc-border-focus: rgba(251, 191, 36, 0.6);',
      '  --wmc-specular: rgba(226, 232, 240, 0.16);',
      '  --wmc-halo: rgba(251, 191, 36, 0.14);',
      '  --wmc-shadow: 0 22px 56px rgba(2, 6, 18, 0.66), 0 4px 16px rgba(2, 6, 18, 0.42);',
      '  --wmc-ink: #edf2f8;',
      '  --wmc-ink-sec: #c0cde0;',
      '  --wmc-ink-muted: #93a7c2;',
      '  --wmc-gold: #fbbf24;',
      '  --wmc-gold-dim: rgba(251, 191, 36, 0.16);',
      '  --wmc-btn-grad: linear-gradient(180deg, #fcd34d 0%, #f59e0b 100%);',
      '  --wmc-btn-ink: #140d02;',
      '  --wmc-amber: #fcd34d;',
      '  --wmc-amber-bg: rgba(251, 191, 36, 0.14);',
      '  --wmc-amber-border: rgba(251, 191, 36, 0.38);',
      '  --wmc-ok: #4ade9c;',
      '  --wmc-ok-bg: rgba(74, 222, 156, 0.13);',
      '  --wmc-err: #fb92a3;',
      '  --wmc-err-bg: rgba(251, 146, 163, 0.14);',
      '  --wmc-divider: rgba(56, 189, 248, 0.16);',
      '}',

      /* --- Floating container anchored inside #wm-reader-stage --- */
      '#wmc-root {',
      '  position: absolute;',
      '  left: 50%;',
      '  bottom: 18px;',
      '  z-index: 45;',
      '  width: min(720px, calc(100% - 56px));',
      '  transform: translate3d(-50%, 16px, 0) scale(0.985);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: opacity 190ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      '#wmc-root.is-stage-with-spine {',
      '  left: calc(50% + 12px);',
      '  width: min(720px, calc(100% - 64px));',
      '}',
      '#wmc-root.is-fallback-fixed {',
      '  position: fixed;',
      '  left: 50%;',
      '  bottom: 18px;',
      '  width: min(720px, calc(100vw - 36px));',
      '  z-index: 99994;',
      '}',
      '#wmc-root.is-open {',
      '  opacity: 1;',
      '  transform: translate3d(-50%, 0, 0) scale(1);',
      '  pointer-events: auto;',
      '}',

      /* --- Floating Antigravity Card --- */
      '.wmc-card {',
      '  position: relative;',
      '  display: flex;',
      '  flex-direction: column;',
      '  padding: 8px 12px;',
      '  border-radius: 16px;',
      '  border: 1px solid var(--wmc-border);',
      '  background: var(--wmc-bg);',
      '  backdrop-filter: blur(24px) saturate(155%);',
      '  -webkit-backdrop-filter: blur(24px) saturate(155%);',
      '  box-shadow: inset 0 1px 0 var(--wmc-specular), var(--wmc-shadow);',
      '  transition: border-color 180ms ease, box-shadow 200ms ease;',
      '}',
      '.wmc-card:focus-within {',
      '  border-color: var(--wmc-border-focus);',
      '  box-shadow: inset 0 1px 0 var(--wmc-specular), 0 0 0 3px var(--wmc-halo), var(--wmc-shadow);',
      '}',

      /* --- Top compact strip: target chip + LOCKED + action tabs + minimize --- */
      '.wmc-top {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 0 0 6px;',
      '  border-bottom: 1px solid var(--wmc-divider);',
      '  flex-wrap: nowrap;',
      '  min-width: 0;',
      '}',
      '.wmc-target {',
      '  flex: 0 0 auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  min-width: 0;',
      '}',
      '.wmc-target-chip {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  height: 22px;',
      '  padding: 0 8px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wmc-divider);',
      '  background: var(--wmc-surface);',
      '  color: var(--wmc-ink-sec);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-weight: 600;',
      '  font-variant-numeric: tabular-nums;',
      '  letter-spacing: 0.015em;',
      '  white-space: nowrap;',
      '}',
      '.wmc-lock-badge {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 3px;',
      '  height: 22px;',
      '  padding: 0 7px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wmc-amber-border);',
      '  background: var(--wmc-amber-bg);',
      '  color: var(--wmc-amber);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px;',
      '  font-weight: 700;',
      '  letter-spacing: 0.06em;',
      '  text-transform: uppercase;',
      '  white-space: nowrap;',
      '}',
      '.wmc-lock-badge svg {',
      '  width: 10px;',
      '  height: 10px;',
      '}',

      /* Action tabs */
      '.wmc-tabs {',
      '  flex: 1 1 auto;',
      '  min-width: 0;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 3px;',
      '  overflow-x: auto;',
      '  scrollbar-width: none;',
      '  padding: 1px 0;',
      '}',
      '.wmc-tabs::-webkit-scrollbar { display: none; }',
      '.wmc-tab {',
      '  appearance: none;',
      '  flex: 0 0 auto;',
      '  height: 24px;',
      '  padding: 0 9px;',
      '  border-radius: 999px;',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--wmc-ink-muted);',
      '  font-family: inherit;',
      '  font-size: 11px;',
      '  font-weight: 600;',
      '  letter-spacing: 0.005em;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;',
      '}',
      '.wmc-tab:hover {',
      '  color: var(--wmc-ink);',
      '  background: var(--wmc-surface-hover);',
      '}',
      '.wmc-tab.is-unlocked {',
      '  color: var(--wmc-ink-sec);',
      '}',
      '.wmc-tab.is-active,',
      '.wmc-tab.is-unlocked.is-active,',
      '.wmc-tab.is-active:hover {',
      '  background: var(--wmc-btn-grad);',
      '  color: #161108 !important;',
      '  border-color: rgba(255, 255, 255, 0.24);',
      '  box-shadow: 0 2px 9px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.36);',
      '}',
      'html[data-theme="parchment"] #wmc-root .wmc-tab.is-active,',
      'html[data-theme="parchment"] #wmc-root .wmc-tab.is-unlocked.is-active,',
      'html[data-theme="parchment"] #wmc-root .wmc-tab.is-active:hover {',
      '  background: var(--wmc-btn-grad);',
      '  color: #fffbf3 !important;',
      '  border-color: rgba(60, 38, 12, 0.28);',
      '  box-shadow: 0 2px 9px rgba(90, 60, 20, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.24);',
      '}',
      'html[data-theme="midnight"] #wmc-root .wmc-tab.is-active,',
      'html[data-theme="midnight"] #wmc-root .wmc-tab.is-unlocked.is-active,',
      'html[data-theme="midnight"] #wmc-root .wmc-tab.is-active:hover {',
      '  background: var(--wmc-btn-grad);',
      '  color: #161108 !important;',
      '  border-color: rgba(255, 255, 255, 0.28);',
      '}',

      /* Minimize button */
      '.wmc-min-btn {',
      '  appearance: none;',
      '  flex: 0 0 auto;',
      '  width: 24px;',
      '  height: 24px;',
      '  display: grid;',
      '  place-items: center;',
      '  border-radius: 8px;',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--wmc-ink-muted);',
      '  cursor: pointer;',
      '  transition: background 140ms ease, color 140ms ease;',
      '}',
      '.wmc-min-btn:hover {',
      '  background: var(--wmc-surface-hover);',
      '  color: var(--wmc-ink);',
      '}',
      '.wmc-min-btn svg { width: 14px; height: 14px; }',

      /* --- Auto-expanding prompt textarea --- */
      '.wmc-body {',
      '  padding: 4px 0 2px;',
      '}',
      '#work-mode .wmc-textarea, .wmc-textarea {',
      '  width: 100%;',
      '  min-height: 38px;',
      '  max-height: 200px;',
      '  margin: 0;',
      '  padding: 5px 2px 4px;',
      '  border: 0;',
      '  background: transparent;',
      '  color: var(--wmc-ink);',
      '  font-family: inherit;',
      '  font-size: 13.5px;',
      '  line-height: 1.48;',
      '  letter-spacing: -0.004em;',
      '  resize: none;',
      '  overflow-y: auto;',
      '  display: block;',
      '  box-sizing: border-box;',
      '}',
      '.wmc-textarea::placeholder {',
      '  color: var(--wmc-ink-muted);',
      '  opacity: 0.88;',
      '}',
      '#work-mode .wmc-textarea:focus,',
      '#work-mode .wmc-textarea:focus-visible,',
      '.wmc-textarea:focus,',
      '.wmc-textarea:focus-visible {',
      '  outline: none !important;',
      '  box-shadow: none !important;',
      '}',

      /* --- Bottom compact bar --- */
      '.wmc-foot {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 4px 0 0;',
      '  min-width: 0;',
      '}',
      '.wmc-foot-left {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 7px;',
      '  min-width: 0;',
      '  flex-wrap: nowrap;',
      '  overflow: hidden;',
      '}',
      '.wmc-status-btn {',
      '  appearance: none;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  height: 24px;',
      '  padding: 0 8px 0 6px;',
      '  border-radius: 999px;',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: var(--wmc-ink-muted);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-weight: 500;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;',
      '}',
      '.wmc-status-btn:hover {',
      '  background: var(--wmc-surface-hover);',
      '  color: var(--wmc-ink);',
      '}',
      '.wmc-status-btn.is-sent {',
      '  color: var(--wmc-ok);',
      '  background: var(--wmc-ok-bg);',
      '}',
      '.wmc-status-btn.is-offline {',
      '  color: var(--wmc-err);',
      '  background: var(--wmc-err-bg);',
      '}',
      '.wmc-status-btn.is-sending {',
      '  color: var(--wmc-gold);',
      '  background: var(--wmc-gold-dim);',
      '}',
      '.wmc-dot {',
      '  width: 7px;',
      '  height: 7px;',
      '  border-radius: 50%;',
      '  flex-shrink: 0;',
      '  background: var(--wmc-ink-muted);',
      '}',
      '.wmc-dot.is-connected { background: var(--wmc-ok); box-shadow: 0 0 8px color-mix(in srgb, var(--wmc-ok) 65%, transparent); }',
      '.wmc-dot.is-sending { background: var(--wmc-gold); animation: wmcPulse 1s ease-in-out infinite; }',
      '.wmc-dot.is-offline { background: var(--wmc-err); }',
      '.wmc-dot.is-local { background: var(--wmc-amber); }',
      '@keyframes wmcPulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }',

      '.wmc-sync-btn {',
      '  appearance: none;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  height: 22px;',
      '  padding: 0 8px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wmc-amber-border);',
      '  background: var(--wmc-amber-bg);',
      '  color: var(--wmc-amber);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px;',
      '  font-weight: 700;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: filter 140ms ease, transform 140ms ease;',
      '}',
      '.wmc-sync-btn:hover { filter: brightness(1.08); transform: translateY(-0.5px); }',
      '.wmc-sync-btn:disabled { opacity: 0.55; cursor: default; transform: none; }',
      '.wmc-sync-btn svg { width: 10px; height: 10px; }',

      '.wmc-foot-right {',
      '  flex: 0 0 auto;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '}',
      '.wmc-hist-btn {',
      '  appearance: none;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  height: 26px;',
      '  padding: 0 9px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wmc-divider);',
      '  background: var(--wmc-surface);',
      '  color: var(--wmc-ink-sec);',
      '  font-family: inherit;',
      '  font-size: 11px;',
      '  font-weight: 600;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, border-color 140ms ease, color 140ms ease;',
      '}',
      '.wmc-hist-btn:hover, .wmc-hist-btn.is-active {',
      '  background: var(--wmc-surface-hover);',
      '  border-color: var(--wmc-border);',
      '  color: var(--wmc-ink);',
      '}',
      '.wmc-hist-btn svg { width: 12px; height: 12px; opacity: 0.85; }',

      /* Circular / rounded Antigravity Send (↑) button */
      '.wmc-send-btn {',
      '  appearance: none;',
      '  width: 32px;',
      '  height: 32px;',
      '  display: grid;',
      '  place-items: center;',
      '  border-radius: 999px;',
      '  border: 1px solid rgba(255, 255, 255, 0.24);',
      '  background: var(--wmc-btn-grad);',
      '  color: var(--wmc-btn-ink);',
      '  cursor: pointer;',
      '  box-shadow: 0 3px 12px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.42);',
      '  transition: transform 140ms ease, filter 140ms ease, opacity 140ms ease, box-shadow 140ms ease;',
      '}',
      '.wmc-send-btn:hover:not(:disabled) {',
      '  filter: brightness(1.07);',
      '  transform: translateY(-1px) scale(1.03);',
      '  box-shadow: 0 5px 16px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.48);',
      '}',
      '.wmc-send-btn:active:not(:disabled) { transform: scale(0.95); }',
      '.wmc-send-btn:disabled {',
      '  opacity: 0.34;',
      '  cursor: default;',
      '  box-shadow: none;',
      '  filter: grayscale(0.2);',
      '}',
      '.wmc-send-btn.is-sending {',
      '  animation: wmcPulse 0.9s ease-in-out infinite;',
      '}',
      '.wmc-send-btn svg { width: 16px; height: 16px; }',

      /* --- Inline confirmation toast above the card --- */
      '.wmc-toast {',
      '  position: absolute;',
      '  left: 50%;',
      '  bottom: calc(100% + 10px);',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 6px 12px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wmc-border);',
      '  background: var(--wmc-bg);',
      '  backdrop-filter: blur(20px) saturate(150%);',
      '  -webkit-backdrop-filter: blur(20px) saturate(150%);',
      '  box-shadow: inset 0 1px 0 var(--wmc-specular), 0 10px 28px rgba(0, 0, 0, 0.32);',
      '  color: var(--wmc-ink);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10.5px;',
      '  font-weight: 600;',
      '  font-variant-numeric: tabular-nums;',
      '  white-space: nowrap;',
      '  pointer-events: none;',
      '  opacity: 0;',
      '  transform: translate3d(-50%, 6px, 0);',
      '  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      '.wmc-toast.is-visible {',
      '  opacity: 1;',
      '  transform: translate3d(-50%, 0, 0);',
      '}',
      '.wmc-toast.is-ok { color: var(--wmc-ok); border-color: color-mix(in srgb, var(--wmc-ok) 44%, transparent); }',
      '.wmc-toast.is-error { color: var(--wmc-err); border-color: color-mix(in srgb, var(--wmc-err) 44%, transparent); }',
      '.wmc-toast svg { width: 12px; height: 12px; flex-shrink: 0; }',

      /* --- History popover --- */
      '.wmc-history {',
      '  position: absolute;',
      '  left: 0;',
      '  right: 0;',
      '  bottom: calc(100% + 10px);',
      '  max-height: 290px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  border-radius: 16px;',
      '  border: 1px solid var(--wmc-border);',
      '  background: var(--wmc-bg);',
      '  backdrop-filter: blur(26px) saturate(160%);',
      '  -webkit-backdrop-filter: blur(26px) saturate(160%);',
      '  box-shadow: inset 0 1px 0 var(--wmc-specular), var(--wmc-shadow);',
      '  overflow: hidden;',
      '  z-index: 46;',
      '  animation: wmcPopIn 150ms cubic-bezier(0.22, 1, 0.36, 1) both;',
      '}',
      '@keyframes wmcPopIn {',
      '  from { opacity: 0; transform: translateY(6px); }',
      '  to { opacity: 1; transform: translateY(0); }',
      '}',
      '.wmc-hist-head {',
      '  flex: 0 0 auto;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 9px 12px;',
      '  border-bottom: 1px solid var(--wmc-divider);',
      '}',
      '.wmc-hist-title {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 10px;',
      '  font-weight: 700;',
      '  letter-spacing: 0.06em;',
      '  text-transform: uppercase;',
      '  color: var(--wmc-ink-sec);',
      '}',
      '.wmc-hist-head-acts {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '}',
      '.wmc-hist-list {',
      '  flex: 1 1 auto;',
      '  overflow-y: auto;',
      '  padding: 8px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '  overscroll-behavior: contain;',
      '}',
      '.wmc-hist-empty {',
      '  padding: 18px 12px;',
      '  text-align: center;',
      '  font-size: 12px;',
      '  color: var(--wmc-ink-muted);',
      '}',
      '.wmc-hist-item {',
      '  padding: 9px 10px;',
      '  border-radius: 11px;',
      '  border: 1px solid var(--wmc-divider);',
      '  background: var(--wmc-surface);',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 5px;',
      '}',
      '.wmc-hist-row {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-wrap: wrap;',
      '}',
      '.wmc-badge {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  height: 18px;',
      '  padding: 0 6px;',
      '  border-radius: 999px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px;',
      '  font-weight: 700;',
      '  letter-spacing: 0.04em;',
      '  text-transform: uppercase;',
      '  border: 1px solid var(--wmc-divider);',
      '  background: var(--wmc-surface-hover);',
      '  color: var(--wmc-ink-sec);',
      '}',
      '.wmc-badge.is-gold { color: var(--wmc-gold); background: var(--wmc-gold-dim); border-color: var(--wmc-border); }',
      '.wmc-badge.is-synced { color: var(--wmc-ok); background: var(--wmc-ok-bg); border-color: color-mix(in srgb, var(--wmc-ok) 35%, transparent); }',
      '.wmc-badge.is-error { color: var(--wmc-err); background: var(--wmc-err-bg); border-color: color-mix(in srgb, var(--wmc-err) 35%, transparent); }',
      '.wmc-badge.is-pending { color: var(--wmc-amber); background: var(--wmc-amber-bg); border-color: var(--wmc-amber-border); }',
      '.wmc-hist-time {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px;',
      '  color: var(--wmc-ink-muted);',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.wmc-hist-acts {',
      '  margin-left: auto;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 3px;',
      '}',
      '.wmc-mini-btn {',
      '  appearance: none;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 4px;',
      '  height: 22px;',
      '  padding: 0 7px;',
      '  border-radius: 6px;',
      '  border: 1px solid var(--wmc-divider);',
      '  background: transparent;',
      '  color: var(--wmc-ink-sec);',
      '  font-family: inherit;',
      '  font-size: 10px;',
      '  font-weight: 600;',
      '  cursor: pointer;',
      '  transition: background 130ms ease, color 130ms ease, border-color 130ms ease;',
      '}',
      '.wmc-mini-btn:hover { background: var(--wmc-surface-hover); color: var(--wmc-ink); border-color: var(--wmc-border); }',
      '.wmc-mini-btn.is-danger:hover { color: var(--wmc-err); background: var(--wmc-err-bg); border-color: color-mix(in srgb, var(--wmc-err) 38%, transparent); }',
      '.wmc-mini-btn svg { width: 11px; height: 11px; }',
      '.wmc-hist-text {',
      '  margin: 0;',
      '  font-size: 12.5px;',
      '  line-height: 1.44;',
      '  color: var(--wmc-ink);',
      '  white-space: pre-wrap;',
      '  word-break: break-word;',
      '}',

      /* --- Minimized toggle pill --- */
      '#wmc-pill {',
      '  appearance: none;',
      '  position: absolute;',
      '  left: 50%;',
      '  bottom: 14px;',
      '  z-index: 44;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  height: 32px;',
      '  padding: 0 12px 0 10px;',
      '  border-radius: 999px;',
      '  border: 1px solid var(--wmc-border);',
      '  background: var(--wmc-bg);',
      '  backdrop-filter: blur(22px) saturate(155%);',
      '  -webkit-backdrop-filter: blur(22px) saturate(155%);',
      '  color: var(--wmc-ink);',
      '  font-family: inherit;',
      '  font-size: 12px;',
      '  font-weight: 600;',
      '  cursor: pointer;',
      '  box-shadow: inset 0 1px 0 var(--wmc-specular), 0 10px 28px rgba(0, 0, 0, 0.36);',
      '  transform: translate3d(-50%, 10px, 0) scale(0.96);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: opacity 160ms ease, transform 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms ease, box-shadow 140ms ease;',
      '}',
      '#wmc-pill.is-stage-with-spine { left: calc(50% + 12px); }',
      '#wmc-pill.is-fallback-fixed { position: fixed; z-index: 99993; }',
      '#wmc-pill.is-visible {',
      '  opacity: 1;',
      '  transform: translate3d(-50%, 0, 0) scale(1);',
      '  pointer-events: auto;',
      '}',
      '#wmc-pill:hover {',
      '  border-color: var(--wmc-border-focus);',
      '  box-shadow: inset 0 1px 0 var(--wmc-specular), 0 0 0 3px var(--wmc-halo), 0 12px 32px rgba(0, 0, 0, 0.4);',
      '}',
      '#wmc-pill svg { width: 13px; height: 13px; color: var(--wmc-gold); }',
      '#wmc-pill kbd {',
      '  padding: 1px 5px;',
      '  border-radius: 5px;',
      '  border: 1px solid var(--wmc-divider);',
      '  background: var(--wmc-surface);',
      '  color: var(--wmc-ink-muted);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px;',
      '  font-weight: 600;',
      '}',
      '.wmc-pill-count {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  min-width: 18px;',
      '  height: 18px;',
      '  padding: 0 5px;',
      '  border-radius: 999px;',
      '  background: var(--wmc-gold-dim);',
      '  color: var(--wmc-gold);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px;',
      '  font-weight: 700;',
      '  font-variant-numeric: tabular-nums;',
      '}',

      /* Respect reduced motion */
      '@media (prefers-reduced-motion: reduce) {',
      '  #wmc-root, #wmc-pill, .wmc-toast, .wmc-history, .wmc-card, .wmc-send-btn, .wmc-dot {',
      '    transition: none !important;',
      '    animation: none !important;',
      '  }',
      '}',

      /* Compact viewport adjustments */
      '@media (max-width: 680px) {',
      '  #wmc-root, #wmc-root.is-stage-with-spine { width: calc(100% - 20px); left: 50%; bottom: 10px; }',
      '  .wmc-top { flex-wrap: wrap; gap: 6px; padding: 8px 10px 6px; }',
      '  .wmc-tabs { order: 3; width: 100%; }',
      '  .wmc-min-btn { margin-left: auto; }',
      '}'
    ].join('\n');
    doc.head.appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM creation & rendering                                                  */
  /* -------------------------------------------------------------------------- */
  function buildMarkup() {
    return '' +
      '<div class="wmc-toast" id="wmc-toast" role="status" aria-live="polite"></div>' +
      '<div class="wmc-history" id="wmc-history" hidden role="region" aria-label="Commentary history for active paragraph">' +
        '<div class="wmc-hist-head">' +
          '<span class="wmc-hist-title" id="wmc-hist-title">History</span>' +
          '<span class="wmc-hist-head-acts">' +
            '<button type="button" class="wmc-mini-btn" id="wmc-hist-copyall" title="Copy all commentaries for this paragraph as TSV">' + ICON_COPY + '<span>Copy TSV</span></button>' +
            '<button type="button" class="wmc-mini-btn" id="wmc-hist-close" aria-label="Close history">' + ICON_CLOSE + '</button>' +
          '</span>' +
        '</div>' +
        '<div class="wmc-hist-list" id="wmc-hist-list"></div>' +
      '</div>' +
      '<div class="wmc-card" role="region" aria-label="User Command floating composer">' +
        '<div class="wmc-top">' +
          '<div class="wmc-target" id="wmc-target"></div>' +
          '<div class="wmc-tabs" id="wmc-tabs" role="tablist" aria-label="Command action"></div>' +
          '<button type="button" class="wmc-min-btn" id="wmc-min-btn" title="Minimize composer (Esc)" aria-label="Minimize composer">' + ICON_MINUS + '</button>' +
        '</div>' +
        '<div class="wmc-body">' +
          '<textarea id="wmc-input" class="wmc-textarea" rows="1" spellcheck="true" aria-label="Commentary or edit command" placeholder="' + esc(TABS[0].placeholder) + '"></textarea>' +
        '</div>' +
        '<div class="wmc-foot">' +
          '<div class="wmc-foot-left">' +
            '<button type="button" class="wmc-status-btn" id="wmc-status-btn" title="Sheet sync status">' +
              '<span class="wmc-dot" id="wmc-status-dot"></span>' +
              '<span id="wmc-status-label">Local Queue</span>' +
            '</button>' +
            '<button type="button" class="wmc-sync-btn" id="wmc-sync-btn" hidden></button>' +
          '</div>' +
          '<div class="wmc-foot-right">' +
            '<button type="button" class="wmc-hist-btn" id="wmc-hist-btn" title="Recent commentaries for this paragraph" aria-expanded="false">' +
              ICON_CLOCK +
              '<span id="wmc-hist-btn-label">History (0)</span>' +
            '</button>' +
            '<button type="button" class="wmc-send-btn" id="wmc-send-btn" title="Send to Sheet (Enter)" aria-label="Send to Sheet" disabled>' + ICON_SEND + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function showToast(msg, kind) {
    var el = doc.getElementById('wmc-toast');
    if (!el) return;
    var icon = kind === 'ok' ? ICON_CHECK : (kind === 'error' ? ICON_CLOSE : '');
    el.innerHTML = (icon ? icon : '') + '<span>' + esc(msg) + '</span>';
    el.className = 'wmc-toast is-visible' + (kind === 'ok' ? ' is-ok' : (kind === 'error' ? ' is-error' : ''));
    if (state.toastTimer) global.clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      el.classList.remove('is-visible');
      state.toastTimer = null;
    }, kind === 'error' ? 3400 : 2500);
  }

  function autoResizeTextarea() {
    var ta = doc.getElementById('wmc-input');
    if (!ta) return;
    ta.style.height = 'auto';
    var next = Math.max(38, Math.min(200, ta.scrollHeight));
    ta.style.height = next + 'px';
  }

  function updateSendButtonState() {
    var btn = doc.getElementById('wmc-send-btn');
    var ta = doc.getElementById('wmc-input');
    if (!btn) return;
    var hasText = !!(ta && String(ta.value || '').trim());
    btn.disabled = !hasText || state.sending;
    btn.classList.toggle('is-sending', state.sending);
  }

  function renderTarget() {
    var host = doc.getElementById('wmc-target');
    if (!host) return;
    var ctx = state.ctx;
    if (!ctx) {
      host.innerHTML = '<span class="wmc-target-chip">No target</span>';
      return;
    }
    var primaryId = ctx.target_type === 'LINE' ? ctx.l_id : ctx.p_id;
    var label = ctx.section ? (primaryId + ' · ' + ctx.section) : primaryId;
    var html = '<span class="wmc-target-chip" title="' + esc(ctx.target_type + ' target ' + primaryId + (ctx.p_id && ctx.target_type === 'LINE' ? ' (para ' + ctx.p_id + ')' : '')) + '">' + esc(label) + '</span>';
    if (ctx.voice_locked) {
      html += '<span class="wmc-lock-badge" title="Voice-locked target: prose untouched; commentary goes safely to User Commands">' + ICON_LOCK + '<span>LOCKED</span></span>';
    }
    host.innerHTML = html;
  }

  function renderTabs() {
    var host = doc.getElementById('wmc-tabs');
    if (!host) return;
    var active = ensureValidTab(state.ctx);
    var html = '';
    for (var i = 0; i < TABS.length; i++) {
      var t = TABS[i];
      if (!isTabAllowed(t, state.ctx)) continue;
      var on = t.id === active.id;
      html += '<button type="button" class="wmc-tab' + (on ? ' is-active' : '') + (t.unlockedOnly ? ' is-unlocked' : '') + '"' +
        ' role="tab" aria-selected="' + (on ? 'true' : 'false') + '"' +
        ' data-wmc-tab="' + esc(t.id) + '" title="' + esc(t.title) + '">' + esc(t.label) + '</button>';
    }
    host.innerHTML = html;

    var ta = doc.getElementById('wmc-input');
    if (ta) ta.placeholder = active.placeholder;
  }

  function renderStatus() {
    var btn = doc.getElementById('wmc-status-btn');
    var dot = doc.getElementById('wmc-status-dot');
    var lbl = doc.getElementById('wmc-status-label');
    var syncBtn = doc.getElementById('wmc-sync-btn');
    if (!btn || !dot || !lbl) return;

    var configured = isCloudConfigured();
    var pending = getPendingCommands().length;

    btn.classList.remove('is-sent', 'is-offline', 'is-sending');
    dot.className = 'wmc-dot';

    if (state.lastSendState === 'sending') {
      btn.classList.add('is-sending');
      dot.classList.add('is-sending');
      lbl.textContent = 'Sending…';
      btn.title = 'Sending command to Google Sheet';
    } else if (state.lastSendState === 'sent') {
      btn.classList.add('is-sent');
      dot.classList.add('is-connected');
      lbl.textContent = 'Sent to Sheet ✓';
      btn.title = 'Last command saved to Google Sheet';
    } else if (state.lastSendState === 'offline') {
      btn.classList.add('is-offline');
      dot.classList.add('is-offline');
      var errShort = state.lastSendError ? String(state.lastSendError).replace(/\s+/g, ' ').slice(0, 42) : 'Offline';
      lbl.textContent = 'Retry · ' + errShort;
      btn.title = state.lastSendError ? ('Last push failed: ' + state.lastSendError + ' — click to retry') : 'Click to retry syncing pending commands';
    } else if (configured) {
      dot.classList.add('is-connected');
      lbl.textContent = 'Sheet Connected';
      btn.title = 'Connected to Sheet — click to open Cloud Sync settings';
    } else {
      dot.classList.add('is-local');
      lbl.textContent = 'Local Queue (Link Sheet)';
      btn.title = 'Not linked to Google Sheet — click to configure Cloud Sync';
    }

    if (syncBtn) {
      if (pending > 0) {
        syncBtn.hidden = false;
        syncBtn.disabled = state.sending;
        if (configured) {
          syncBtn.innerHTML = ICON_RETRY + '<span>Sync Now (' + esc(pending) + ')</span>';
          syncBtn.title = 'Push ' + pending + ' pending command' + (pending === 1 ? '' : 's') + ' to Sheet';
        } else {
          syncBtn.innerHTML = ICON_LINK + '<span>Link Sheet (' + esc(pending) + ')</span>';
          syncBtn.title = pending + ' local command' + (pending === 1 ? '' : 's') + ' waiting — click to link Sheet';
        }
      } else {
        syncBtn.hidden = true;
      }
    }
  }

  function renderHistory() {
    var btn = doc.getElementById('wmc-hist-btn');
    var btnLbl = doc.getElementById('wmc-hist-btn-label');
    var panel = doc.getElementById('wmc-history');
    var titleEl = doc.getElementById('wmc-hist-title');
    var listEl = doc.getElementById('wmc-hist-list');
    var copyAllBtn = doc.getElementById('wmc-hist-copyall');

    var pId = state.ctx ? state.ctx.p_id : '';
    var items = getParaHistory(pId);

    if (btnLbl) btnLbl.textContent = 'History (' + items.length + ')';
    if (btn) {
      btn.classList.toggle('is-active', state.historyOpen);
      btn.setAttribute('aria-expanded', state.historyOpen ? 'true' : 'false');
    }
    if (!panel) return;
    panel.hidden = !state.historyOpen;
    if (!state.historyOpen) return;

    if (titleEl) {
      titleEl.textContent = pId ? ('History · ' + pId + ' (' + items.length + ')') : 'History';
    }
    if (copyAllBtn) copyAllBtn.disabled = !items.length;

    if (!listEl) return;
    if (!items.length) {
      listEl.innerHTML = '<div class="wmc-hist-empty">No commentaries queued for this paragraph yet.</div>';
      return;
    }

    var html = '';
    for (var i = 0; i < items.length; i++) {
      var c = items[i];
      var id = String(c.id || c.Command_ID || '');
      var rawText = String(c.command_text || c.Command_Text || '');
      var isUserCmd = rawText.indexOf(USER_CMD_PREFIX) === 0;
      var displayAction = isUserCmd ? 'USER CMD' : String(c.action || c.Action || 'COMMENT');
      var displayText = isUserCmd ? rawText.slice(USER_CMD_PREFIX.length).trim() : rawText;
      var sync = String(c.sync_state || 'local_only');
      var syncCls = sync === 'synced' ? 'is-synced' : (sync === 'pending_sync' ? 'is-pending' : (sync === 'error' ? 'is-error' : ''));
      var syncLabel = sync === 'synced' ? 'Sheet' : (sync === 'pending_sync' ? 'Syncing' : (sync === 'error' ? 'Failed' : 'Local'));
      var ts = formatTime(c.created_at || c.Created_At || '');
      var lId = String(c.l_id || c.L_ID || '');

      html += '<article class="wmc-hist-item" data-wmc-id="' + esc(id) + '">' +
        '<div class="wmc-hist-row">' +
          '<span class="wmc-badge' + (isUserCmd ? ' is-gold' : '') + '">' + esc(displayAction) + '</span>' +
          (lId ? '<span class="wmc-badge">' + esc(lId) + '</span>' : '') +
          '<span class="wmc-badge ' + syncCls + '" title="' + esc(c.sync_error || sync) + '">' + esc(syncLabel) + '</span>' +
          (ts ? '<span class="wmc-hist-time">' + esc(ts) + '</span>' : '') +
          '<span class="wmc-hist-acts">' +
            (sync !== 'synced'
              ? '<button type="button" class="wmc-mini-btn" data-wmc-retry="' + esc(id) + '" title="Retry push to Sheet">' + ICON_RETRY + '<span>Retry</span></button>'
              : '') +
            '<button type="button" class="wmc-mini-btn" data-wmc-copy="' + esc(id) + '" title="Copy row as TSV">' + ICON_COPY + '<span>TSV</span></button>' +
            '<button type="button" class="wmc-mini-btn is-danger" data-wmc-del="' + esc(id) + '" title="Delete command">' + ICON_TRASH + '</button>' +
          '</span>' +
        '</div>' +
        '<p class="wmc-hist-text">' + esc(displayText) + '</p>' +
      '</article>';
    }
    listEl.innerHTML = html;
  }

  function renderPill() {
    var pill = state.pillEl;
    if (!pill) return;
    var wmOpen = !!(state.wmRoot && state.wmRoot.classList.contains('is-open'));
    var show = wmOpen && !state.open;
    pill.classList.toggle('is-visible', show);
    var pending = getPendingCommands().length;
    var countEl = pill.querySelector('.wmc-pill-count');
    if (countEl) {
      countEl.textContent = String(pending);
      countEl.hidden = pending === 0;
    }
  }

  function syncAll() {
    if (!state.mounted) return;
    syncVisibilityAndTarget();
    renderStatus();
    renderHistory();
    renderPill();
    updateSendButtonState();
    syncRailQueueBadges();
  }

  /* -------------------------------------------------------------------------- */
  /*  Target sync + per-target draft restore                                    */
  /* -------------------------------------------------------------------------- */
  function syncVisibilityAndTarget() {
    if (!state.mounted) return;
    var wm = state.wmRoot;
    var wmOpen = !!(wm && wm.classList.contains('is-open'));

    state.rootEl.classList.toggle('is-open', wmOpen && state.open);
    renderPill();

    if (!wmOpen) return;

    var nextCtx = detectTargetContext();
    var prevKey = state.draftKey;
    var nextKey = draftKeyFor(nextCtx);
    var prevLock = state.ctx ? state.ctx.voice_locked : null;
    var prevAllow = state.ctx ? state.ctx.allow_unlocked : null;
    var prevSec = state.ctx ? state.ctx.section : null;
    var nextSig = nextCtx
      ? [nextCtx.target_type, nextCtx.p_id, nextCtx.l_id, nextCtx.section, nextCtx.voice_locked ? '1' : '0'].join('|')
      : '';

    state.ctx = nextCtx;
    if (nextSig !== state.targetSig) {
      state.targetSig = nextSig;
      renderTarget();
    }

    var ta = doc.getElementById('wmc-input');
    if (nextKey !== prevKey) {
      if (prevKey && ta) setDraftText(prevKey, ta.value);
      state.draftKey = nextKey;
      if (ta) {
        ta.value = getDraftText(nextKey);
        autoResizeTextarea();
      }
      renderHistory();
      updateSendButtonState();
    }

    if (prevLock !== (nextCtx ? nextCtx.voice_locked : null) ||
        prevAllow !== (nextCtx ? nextCtx.allow_unlocked : null) ||
        prevSec !== (nextCtx ? nextCtx.section : null)) {
      renderTabs();
    }

    bindCloudSyncListener();
    ensureOldInputRedirect();
  }

  function scheduleSync() {
    if (state.rafPending) return;
    state.rafPending = true;
    var raf = global.requestAnimationFrame || function (fn) { return global.setTimeout(fn, 16); };
    raf(function () {
      state.rafPending = false;
      syncVisibilityAndTarget();
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Send / Retry / Delete / Copy TSV                                          */
  /* -------------------------------------------------------------------------- */
  function clearSendStatusLater(delayMs) {
    if (state.sendStateTimer) global.clearTimeout(state.sendStateTimer);
    state.sendStateTimer = global.setTimeout(function () {
      state.sendStateTimer = null;
      if (state.lastSendState === 'sent') {
        state.lastSendState = '';
        state.lastSendError = '';
        renderStatus();
      }
    }, delayMs || 4200);
  }

  function clearSendWatchdog() {
    if (state.sendWatchdog) {
      clearTimeout(state.sendWatchdog);
      state.sendWatchdog = null;
    }
  }

  function armSendWatchdog() {
    clearSendWatchdog();
    state.sendWatchdog = setTimeout(function () {
      state.sendWatchdog = null;
      if (!state.sending) return;
      state.sending = false;
      state.lastSendState = 'offline';
      state.lastSendError = 'Timed out waiting for Google Sheet response (22s). Saved locally — you can retry.';
      showToast('Sheet timed out (saved locally) — Send unlocked', 'error');
      renderStatus();
      renderHistory();
      renderPill();
      updateSendButtonState();
    }, 22000);
  }

  function finalizeSendResult(cmdId, ok, errMsg, shortTarget, tabLabel) {
    clearSendWatchdog();
    state.sending = false;
    if (ok) {
      state.lastSendState = 'sent';
      state.lastSendError = '';
      showToast('Sent to ' + tabLabel + ' · ' + shortTarget, 'ok');
      clearSendStatusLater(4500);
    } else {
      state.lastSendState = 'offline';
      state.lastSendError = errMsg || 'Network or sheet error';
      var tErr = String(state.lastSendError).replace(/\s+/g, ' ').slice(0, 64);
      showToast('Saved locally · ' + tErr, 'error');
    }
    renderStatus();
    renderHistory();
    renderPill();
    updateSendButtonState();
    syncRailQueueBadges();
  }

  function submitCommand() {
    var ta = doc.getElementById('wmc-input');
    var rawText = ta ? String(ta.value || '').trim() : '';
    if (!rawText) {
      if (ta) focusTextarea();
      return;
    }

    var ctx = state.ctx || detectTargetContext();
    if (!ctx || !ctx.p_id) {
      showToast('Select a paragraph or line first.', 'error');
      return;
    }
    state.ctx = ctx;

    var tab = ensureValidTab(ctx);
    var isUserCmd = tab.id === 'USER_COMMAND';
    var commandText = isUserCmd
      ? (rawText.indexOf(USER_CMD_PREFIX) === 0 ? rawText : USER_CMD_PREFIX + ' ' + rawText)
      : rawText;

    var cmdId = genCmdId();
    var shortTarget = ctx.target_type === 'LINE' ? ctx.l_id.split('-')[0] : ctx.p_id.split('-')[0];
    if (!shortTarget) shortTarget = ctx.l_id || ctx.p_id;

    var payload = {
      id: cmdId,
      target_type: ctx.target_type,
      section: ctx.section,
      p_id: ctx.p_id,
      p_hash: ctx.p_hash,
      l_id: ctx.l_id,
      l_hash: ctx.l_hash,
      voice_locked: !!ctx.voice_locked,
      action: tab.action,
      command_text: commandText,
      target_excerpt: ctx.excerpt
    };

    if (isUserCmd) {
      payload.note = USER_CMD_PREFIX;
      payload.category = 'USER_COMMAND';
      payload.intent = 'USER_COMMAND';
      payload.source = 'work_mode_popup';
    }

    var configured = isCloudConfigured();
    var cs = cloudSync();
    var saved = null;

    state.lastSendId = cmdId;
    state.lastSendError = '';

    // 1. Persist immediately; pass skipAutoSync so composer performs ONE clean authoritative push below.
    if (cs && typeof cs.addUserCommand === 'function') {
      try {
        saved = cs.addUserCommand(payload, { skipAutoSync: true });
      } catch (e) {
        saved = null;
      }
    }
    if (!saved) {
      var now = new Date().toISOString();
      var q = fallbackQueueRead();
      saved = {
        id: cmdId, Command_ID: cmdId,
        created_at: now, Created_At: now,
        target_type: payload.target_type, Target_Type: payload.target_type,
        section: payload.section, Section: payload.section,
        p_id: payload.p_id, P_ID: payload.p_id,
        p_hash: payload.p_hash, P_Hash: payload.p_hash,
        l_id: payload.l_id, L_ID: payload.l_id,
        l_hash: payload.l_hash, L_Hash: payload.l_hash,
        voice_locked: payload.voice_locked, Voice_Locked: payload.voice_locked,
        action: payload.action, Action: payload.action,
        status: 'QUEUED', Status: 'QUEUED',
        command_text: payload.command_text, Command_Text: payload.command_text,
        target_excerpt: payload.target_excerpt, Target_Excerpt: payload.target_excerpt,
        sync_state: 'local_only', sync_error: ''
      };
      q.unshift(saved);
      fallbackQueueWrite(q);
    }

    var finalId = String((saved && (saved.id || saved.Command_ID)) || cmdId);
    state.lastSendId = finalId;

    // 2. Clear textarea & draft immediately so the author can keep reading/rambling.
    if (ta) {
      ta.value = '';
      autoResizeTextarea();
    }
    if (state.draftKey) setDraftText(state.draftKey, '');
    syncRailQueueBadges();
    renderHistory();
    renderPill();

    // 3. Push explicitly to Google Sheet if configured.
    if (configured && cs && typeof cs.pushUserCommands === 'function') {
      state.sending = true;
      state.lastSendState = 'sending';
      armSendWatchdog();
      renderStatus();
      updateSendButtonState();

      Promise.resolve(cs.pushUserCommands([finalId])).then(function (res) {
        if (res && res.ok) {
          if (state.lastSendId === finalId) {
            finalizeSendResult(finalId, true, '', shortTarget, tab.label);
          }
          return;
        }
        // addUserCommand() may already have started an autoSync push (userPushing=true).
        // Keep "Sending…" active and let CloudSync.onChange resolve the exact outcome!
        if (res && res.skipped && /in progress/i.test(String(res.reason || ''))) {
          if (state.sending && state.lastSendId === finalId) {
            var live = getCommandById(finalId);
            if (live && live.sync_state === 'synced') {
              finalizeSendResult(finalId, true, '', shortTarget, tab.label);
            } else if (live && live.sync_state === 'error') {
              finalizeSendResult(finalId, false, live.sync_error, shortTarget, tab.label);
            }
          }
          return;
        }
        if (state.lastSendId === finalId) {
          finalizeSendResult(finalId, false, (res && (res.error || res.reason)) || 'Push failed', shortTarget, tab.label);
        }
      }).catch(function (err) {
        if (state.lastSendId === finalId) {
          finalizeSendResult(finalId, false, (err && err.message) || String(err), shortTarget, tab.label);
        }
      });
    } else {
      state.sending = false;
      state.lastSendState = 'local';
      showToast('Saved locally · ' + shortTarget + (configured ? '' : ' (Link Sheet)'), 'ok');
      renderStatus();
      updateSendButtonState();
    }
  }

  function pushPending(ids) {
    var cs = cloudSync();
    if (!isCloudConfigured()) {
      openSheetSetup();
      return;
    }
    if (!cs || typeof cs.pushUserCommands !== 'function') {
      showToast('CloudSync push API unavailable.', 'error');
      return;
    }
    state.sending = true;
    state.lastSendState = 'sending';
    armSendWatchdog();
    renderStatus();
    updateSendButtonState();

    Promise.resolve(cs.pushUserCommands(ids)).then(function (res) {
      clearSendWatchdog();
      state.sending = false;
      if (res && res.ok) {
        state.lastSendState = 'sent';
        state.lastSendError = '';
        showToast('Synced ' + (res.count || 0) + ' command' + ((res.count || 0) === 1 ? '' : 's') + ' to Sheet', 'ok');
        clearSendStatusLater(4200);
      } else if (res && res.skipped && /in progress/i.test(String(res.reason || ''))) {
        showToast('Sync already in progress…', '');
      } else {
        state.lastSendState = 'offline';
        state.lastSendError = (res && (res.error || res.reason)) || 'Sync failed';
        showToast('Sync failed: ' + state.lastSendError, 'error');
      }
      renderStatus();
      renderHistory();
      renderPill();
      updateSendButtonState();
      syncRailQueueBadges();
    }).catch(function (err) {
      clearSendWatchdog();
      state.sending = false;
      state.lastSendState = 'offline';
      state.lastSendError = (err && err.message) || String(err);
      showToast('Sync failed: ' + state.lastSendError, 'error');
      renderStatus();
      renderHistory();
      updateSendButtonState();
    });
  }

  function deleteCommandById(id) {
    var targetId = String(id || '');
    if (!targetId) return;
    var cs = cloudSync();
    if (cs && typeof cs.deleteUserCommand === 'function') {
      try { cs.deleteUserCommand(targetId); } catch (e) { /* fall through */ }
    } else {
      fallbackQueueWrite(fallbackQueueRead().filter(function (c) {
        return String(c.id || c.Command_ID || '') !== targetId;
      }));
    }
    showToast('Command deleted', '');
    renderHistory();
    renderStatus();
    renderPill();
    syncRailQueueBadges();
  }

  function copyRowsTsv(rows, label) {
    if (!rows || !rows.length) {
      showToast('Nothing to copy.', 'error');
      return;
    }
    copyPlain(rowsToTsv(rows), function (ok) {
      if (ok) showToast(label || 'TSV copied', 'ok');
      else showToast('Clipboard blocked by browser.', 'error');
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Public controls                                                           */
  /* -------------------------------------------------------------------------- */
  function focusTextarea() {
    var ta = doc.getElementById('wmc-input');
    if (!ta) return;
    try { ta.focus({ preventScroll: true }); } catch (e) {
      try { ta.focus(); } catch (e2) { /* ignore */ }
    }
    try {
      var len = ta.value.length;
      ta.setSelectionRange(len, len);
    } catch (e3) { /* ignore */ }
  }

  function open() {
    ensureMounted();
    state.open = true;
    storageSet(OPEN_STATE_KEY, '1');
    syncVisibilityAndTarget();
    renderStatus();
    renderHistory();
    focusTextarea();
  }

  function close() {
    if (!state.mounted) return;
    state.historyOpen = false;
    state.open = false;
    storageSet(OPEN_STATE_KEY, '0');
    var ta = doc.getElementById('wmc-input');
    if (ta && doc.activeElement === ta) {
      try { ta.blur(); } catch (e) { /* ignore */ }
    }
    var panel = doc.getElementById('wmc-history');
    if (panel) panel.hidden = true;
    syncVisibilityAndTarget();
  }

  function focus() {
    if (!state.open) {
      open();
      return;
    }
    ensureMounted();
    syncVisibilityAndTarget();
    focusTextarea();
  }

  function setAction(actionLabelOrId) {
    ensureMounted();
    syncVisibilityAndTarget();
    var tab = resolveTab(actionLabelOrId);
    if (!tab) return false;
    if (!isTabAllowed(tab, state.ctx)) return false;
    state.activeTabId = tab.id;
    renderTabs();
    return true;
  }

  function getActiveAction() {
    var tab = ensureValidTab(state.ctx || detectTargetContext());
    return tab.action;
  }

  function prefill(text, actionLabel) {
    if (text && typeof text === 'object') {
      actionLabel = actionLabel || text.action || text.actionLabel;
      text = text.text || '';
    }
    open();
    if (actionLabel) setAction(actionLabel);
    var ta = doc.getElementById('wmc-input');
    if (ta) {
      ta.value = String(text === null || text === undefined ? '' : text);
      if (state.draftKey) setDraftText(state.draftKey, ta.value);
      autoResizeTextarea();
      updateSendButtonState();
      focusTextarea();
    }
  }

  function getQueueCount() {
    return readQueue().length;
  }

  /* -------------------------------------------------------------------------- */
  /*  Event wiring                                                              */
  /* -------------------------------------------------------------------------- */
  function bindEvents() {
    var rootEl = state.rootEl;
    var pillEl = state.pillEl;
    var ta = doc.getElementById('wmc-input');

    // Action tabs
    doc.getElementById('wmc-tabs').addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-wmc-tab]') : null;
      if (!btn) return;
      var id = btn.getAttribute('data-wmc-tab');
      var tab = findTabById(id);
      if (!isTabAllowed(tab, state.ctx)) return;
      state.activeTabId = tab.id;
      renderTabs();
      focusTextarea();
    });

    // Textarea input + Enter to send / Shift+Enter for newline
    ta.addEventListener('input', function () {
      autoResizeTextarea();
      updateSendButtonState();
      if (state.draftKey) setDraftText(state.draftKey, ta.value);
    });

    ta.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        submitCommand();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (state.historyOpen) {
          state.historyOpen = false;
          renderHistory();
        } else {
          close();
        }
      }
    });

    // Send button
    doc.getElementById('wmc-send-btn').addEventListener('click', function () {
      submitCommand();
    });

    // Minimize button
    doc.getElementById('wmc-min-btn').addEventListener('click', function () {
      close();
    });

    // Sync status button (retry when offline, otherwise open CloudSync modal)
    doc.getElementById('wmc-status-btn').addEventListener('click', function () {
      if (state.lastSendState === 'offline' && isCloudConfigured()) {
        pushPending();
      } else {
        openSheetSetup();
      }
    });

    // Sync Now (N) / Link Sheet (N) button
    doc.getElementById('wmc-sync-btn').addEventListener('click', function () {
      pushPending();
    });

    // History toggle & actions
    doc.getElementById('wmc-hist-btn').addEventListener('click', function () {
      state.historyOpen = !state.historyOpen;
      renderHistory();
    });
    doc.getElementById('wmc-hist-close').addEventListener('click', function () {
      state.historyOpen = false;
      renderHistory();
    });
    doc.getElementById('wmc-hist-copyall').addEventListener('click', function () {
      var pId = state.ctx ? state.ctx.p_id : '';
      var rows = getParaHistory(pId);
      copyRowsTsv(rows, 'Copied ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' as TSV');
    });
    doc.getElementById('wmc-hist-list').addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.closest) return;
      var retryBtn = target.closest('[data-wmc-retry]');
      if (retryBtn) {
        pushPending([retryBtn.getAttribute('data-wmc-retry')]);
        return;
      }
      var copyBtn = target.closest('[data-wmc-copy]');
      if (copyBtn) {
        var cid = copyBtn.getAttribute('data-wmc-copy');
        var row = getCommandById(cid);
        if (row) copyRowsTsv([row], 'Row copied as TSV');
        return;
      }
      var delBtn = target.closest('[data-wmc-del]');
      if (delBtn) {
        deleteCommandById(delBtn.getAttribute('data-wmc-del'));
      }
    });

    // Minimized pill
    pillEl.addEventListener('click', function () {
      open();
    });

    // Redirect focus if work_mode_engine.js calls input.focus() on hidden #wm-command-input (e.g. 'C' key)
    ensureOldInputRedirect();

    // Keep sync status fresh when returning to the tab (e.g. after CloudSync modal setup)
    global.addEventListener('focus', function () {
      if (state.wmRoot && state.wmRoot.classList.contains('is-open')) {
        renderStatus();
        renderPill();
      }
    });

    // Close history popover on outside click inside Work Mode
    rootEl.addEventListener('click', function (e) {
      e.stopPropagation();
    });
    if (state.wmRoot) {
      state.wmRoot.addEventListener('click', function (e) {
        if (!state.historyOpen) return;
        if (state.rootEl && state.rootEl.contains(e.target)) return;
        state.historyOpen = false;
        renderHistory();
      });
    }
  }

  function ensureOldInputRedirect() {
    var oldInput = doc.getElementById('wm-command-input');
    if (oldInput && !oldInput.__wmcRedirected) {
      oldInput.__wmcRedirected = true;
      oldInput.setAttribute('tabindex', '-1');
      oldInput.addEventListener('focus', function () {
        if (state.wmRoot && state.wmRoot.classList.contains('is-open')) {
          open();
        }
      });
    }
    var oldCard = state.wmRoot && state.wmRoot.querySelector('.wm-cmd-card');
    if (oldCard && oldCard.getAttribute('aria-hidden') !== 'true') {
      oldCard.setAttribute('aria-hidden', 'true');
    }
  }

  function bindGlobalKeys() {
    if (bindGlobalKeys.__bound) return;
    bindGlobalKeys.__bound = true;
    global.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      var wm = state.wmRoot || doc.getElementById(OVERLAY_ID);
      if (!wm || !wm.classList.contains('is-open')) return;
      if (doc.getElementById('ap-v28-cloud-sync-modal')) return;

      var key = e.key || '';
      var low = key.toLowerCase();
      var target = (e.target && e.target.nodeType === 1) ? e.target : doc.activeElement;

      if (key === 'Escape') {
        if (state.historyOpen) {
          e.preventDefault();
          e.stopImmediatePropagation();
          state.historyOpen = false;
          renderHistory();
          return;
        }
        if (state.open && state.rootEl && (state.rootEl.contains(target) || doc.activeElement === doc.getElementById('wmc-input'))) {
          e.preventDefault();
          e.stopImmediatePropagation();
          close();
          return;
        }
        if (state.open) {
          e.preventDefault();
          e.stopImmediatePropagation();
          close();
          return;
        }
      }

      if (low === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditable(target) && !isEditable(doc.activeElement)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setTimeout(function () { open(); }, 0);
      }
    }, true);
  }

  function bindCloudSyncListener() {
    if (state.syncUnsub) return;
    var cs = cloudSync();
    if (!cs || typeof cs.onChange !== 'function') return;
    state.syncUnsub = cs.onChange(function (eventType, detail) {
      if (eventType === 'user_command_push') {
        if (state.sending && state.lastSendId) {
          var liveOk = getCommandById(state.lastSendId);
          if (liveOk && liveOk.sync_state === 'synced') {
            var ctxOk = state.ctx;
            var shortOk = (liveOk.l_id || liveOk.p_id || (ctxOk && (ctxOk.l_id || ctxOk.p_id)) || '').split('-')[0];
            finalizeSendResult(state.lastSendId, true, '', shortOk, findTabById(state.activeTabId).label);
            return;
          }
          // Previous auto-push finished while this command is still pending — unlock instead of sticking forever.
          clearSendWatchdog();
          state.sending = false;
          state.lastSendState = 'offline';
          state.lastSendError = 'Saved locally — tap Sync to push to Sheet.';
          updateSendButtonState();
        }
        syncAll();
      } else if (eventType === 'user_command_push_error') {
        if (state.sending && state.lastSendId) {
          var liveErr = getCommandById(state.lastSendId);
          if (liveErr && liveErr.sync_state === 'error') {
            var shortErr = (liveErr.l_id || liveErr.p_id || '').split('-')[0];
            finalizeSendResult(state.lastSendId, false, (detail && detail.error) || liveErr.sync_error, shortErr, findTabById(state.activeTabId).label);
            return;
          }
        }
        syncAll();
      } else if (eventType === 'user_command_add' || eventType === 'user_command_delete' || eventType === 'user_command_pull' || eventType === 'config' || eventType === 'test') {
        renderStatus();
        renderHistory();
        renderPill();
        syncRailQueueBadges();
      }
    });
  }

  function observeWorkMode(wm) {
    if (state.wmObserver) {
      try { state.wmObserver.disconnect(); } catch (e) { /* ignore */ }
      state.wmObserver = null;
    }
    if (typeof global.MutationObserver !== 'function') return;
    state.wmObserver = new global.MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (state.rootEl && state.rootEl.contains(t)) continue;
        if (state.pillEl && state.pillEl.contains(t)) continue;
        scheduleSync();
        return;
      }
    });
    state.wmObserver.observe(wm, {
      attributes: true,
      attributeFilter: ['class', 'data-pid', 'data-lid'],
      subtree: true,
      childList: true
    });
  }

  function ensureMounted() {
    injectStyles();

    var wm = doc.getElementById(OVERLAY_ID);
    if (!wm) return false;
    state.wmRoot = wm;

    var stage = doc.getElementById(STAGE_ID) || wm.querySelector('.' + STAGE_ID);
    state.stageEl = stage || null;

    if (state.mounted && state.rootEl && doc.body.contains(state.rootEl)) {
      return true;
    }

    loadDrafts();
    var savedOpen = storageGet(OPEN_STATE_KEY);
    if (savedOpen === '0') state.open = false;
    else if (savedOpen === '1') state.open = true;

    var existingRoot = doc.getElementById(ROOT_ID);
    if (existingRoot && existingRoot.parentNode) existingRoot.parentNode.removeChild(existingRoot);
    var existingPill = doc.getElementById(PILL_ID);
    if (existingPill && existingPill.parentNode) existingPill.parentNode.removeChild(existingPill);

    var rootEl = doc.createElement('div');
    rootEl.id = ROOT_ID;
    rootEl.innerHTML = buildMarkup();

    var pillEl = doc.createElement('button');
    pillEl.type = 'button';
    pillEl.id = PILL_ID;
    pillEl.title = 'Open User Command composer (C)';
    pillEl.setAttribute('aria-label', 'Open User Command composer');
    pillEl.innerHTML = ICON_PLUS + '<span>User Command</span><span class="wmc-pill-count" hidden>0</span><kbd>C</kbd>';

    var host = stage || wm;
    var hasSpine = !!(stage && stage.querySelector('.wm-spine'));
    if (stage) {
      rootEl.classList.toggle('is-stage-with-spine', hasSpine);
      pillEl.classList.toggle('is-stage-with-spine', hasSpine);
    } else {
      rootEl.classList.add('is-fallback-fixed');
      pillEl.classList.add('is-fallback-fixed');
    }

    host.appendChild(rootEl);
    host.appendChild(pillEl);

    state.rootEl = rootEl;
    state.pillEl = pillEl;
    state.mounted = true;

    // Default ALWAYS to User Commands on initial mount.
    state.activeTabId = 'USER_COMMAND';

    bindEvents();
    bindGlobalKeys();
    bindCloudSyncListener();
    observeWorkMode(wm);

    state.ctx = detectTargetContext();
    state.draftKey = draftKeyFor(state.ctx);
    renderTarget();
    renderTabs();
    var ta = doc.getElementById('wmc-input');
    if (ta && state.draftKey) {
      ta.value = getDraftText(state.draftKey);
      autoResizeTextarea();
    }
    syncAll();
    return true;
  }

  function init() {
    injectStyles();
    bindGlobalKeys();
    if (ensureMounted()) return;

    if (typeof global.MutationObserver === 'function' && doc.body) {
      state.bodyObserver = new global.MutationObserver(function () {
        if (doc.getElementById(OVERLAY_ID)) {
          ensureMounted();
          if (state.mounted && state.bodyObserver) {
            state.bodyObserver.disconnect();
            state.bodyObserver = null;
          }
        }
      });
      state.bodyObserver.observe(doc.body, { childList: true, subtree: true });
    }
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();

  global.WorkModeComposer = {
    open: open,
    close: close,
    focus: focus,
    prefill: prefill,
    getActiveAction: getActiveAction,
    setAction: setAction,
    getQueueCount: getQueueCount
  };
})(window);
