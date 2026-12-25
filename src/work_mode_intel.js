/* ============================================================================
 * ANTI-PHILOSOPHY — Work Mode Intel & Connections Card (window.WorkModeIntel)
 *
 * Self-contained right-rail intelligence panel for Work Mode (#work-mode)
 * surfacing ALL repo-wide diagnostics, manuscript graph connections,
 * outside scholarship references, critic cards, novelty audits, boardroom
 * rulings (R1-R6), and structural seam triage directly beside the active
 * paragraph.
 *
 * Guarantees:
 *   - Does NOT modify work_mode_engine.js; attaches inside
 *     .wm-rail-panel[data-rail-panel="compose"] via MutationObserver +
 *     passive StudioBus listeners.
 *   - ZERO mutation of window.BOOK_GRAPH or raw manuscript prose.
 *   - ZERO fetch / XMLHttpRequest / WebSocket / microphone API calls.
 *   - ALL dynamic strings escaped via esc(); external links strictly sanitized
 *     to http:// or https:// with target="_blank" rel="noopener noreferrer".
 *   - Theme-aware across Obsidian, Parchment, and Midnight.
 *
 * Public API:
 *   window.WorkModeIntel = { refresh, getIntelForPid, getStats, setTab }
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;

  var STYLE_ID = 'wmi-styles';
  var CARD_ID = 'wmi-card';
  var TOAST_ID = 'wmi-toast';
  var TAB_KEY = 'ap_wmi_tab_v1';
  var COLLAPSE_KEY = 'ap_wmi_collapsed_v1';

  var VALID_TABS = ['summary', 'links', 'critics', 'outside'];
  var SECTION_ORDER = [
    'AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06', 'CH07',
    'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14', 'EPI', 'APP', 'CHEAT'
  ];
  var SECTION_IDX = {};
  for (var si = 0; si < SECTION_ORDER.length; si++) {
    SECTION_IDX[SECTION_ORDER[si]] = si;
  }

  var LOCKED_SECTIONS = {
    AN: 1, INTRO: 1, CH01: 1, CH02: 1, CH03: 1, CH04: 1, CH05: 1
  };
  var LOCKED_ACTIONS = { ENDNOTE_ADD: 1, FRAME_APPEND: 1, FACT_CHECK: 1, COMMENT: 1 };
  var SHORT_ALLOW_TOKENS = {
    did: 1, fep: 1, mmp: 1, tmt: 1, act: 1, psm: 1, ego: 1, god: 1, zen: 1, dao: 1, tao: 1
  };
  var STOP_TOKENS = {
    'the': 1, 'and': 1, 'for': 1, 'with': 1, 'from': 1, 'into': 1, 'that': 1,
    'this': 1, 'round': 1, 'correction': 1, 'upgrade': 1, 'model': 1, 'theory': 1,
    'view': 1, 'check': 1, 'core': 1, 'thesis': 1, 'book': 1, 'chapter': 1,
    'part': 1, 'mode': 1, 'self': 1, 'mind': 1, 'life': 1, 'vs': 1, 'via': 1,
    'new': 1, 'old': 1, 'fixed': 1, 'patch': 1, 'guardrail': 1, 'level': 1
  };

  /* -------------------------------------------------------------------------- */
  /*  State                                                                     */
  /* -------------------------------------------------------------------------- */
  var state = {
    booted: false,
    wmRoot: null,
    observer: null,
    bodyObserver: null,
    busUnsub: [],
    syncScheduled: false,
    activePid: '',
    activeLid: '',
    activeTab: 'summary',
    collapsed: false,
    showNearbyOutside: false,
    showSectionCritics: true,
    showAllDown: false,
    showAllUp: false,
    expandedDossiers: {},
    toastTimer: null,
    lastCloudCount: -1,
    index: null
  };

  /* -------------------------------------------------------------------------- */
  /*  Pure helpers (XSS-safe, URL-safe, read-only)                              */
  /* -------------------------------------------------------------------------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    var s = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!s) return '';
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(s)) return '';
    return s;
  }

  function extractUrls(raw) {
    var s = String(raw === null || raw === undefined ? '' : raw);
    if (!s) return [];
    var parts = s.split(/[|\n]+/);
    var out = [];
    var seen = {};
    for (var i = 0; i < parts.length; i++) {
      var u = safeUrl(parts[i]);
      if (u && !seen[u]) {
        seen[u] = 1;
        out.push(u);
      }
    }
    return out;
  }

  function urlLabel(u) {
    try {
      var m = String(u).match(/^https?:\/\/([^/?#]+)/i);
      var host = m ? m[1].replace(/^www\./i, '') : u;
      if (host.indexOf('plato.stanford.edu') !== -1) return 'SEP';
      if (host.indexOf('iep.utm.edu') !== -1) return 'IEP';
      if (host.indexOf('pubmed.ncbi.nlm.nih.gov') !== -1) return 'PubMed';
      if (host.indexOf('pmc.ncbi.nlm.nih.gov') !== -1) return 'PMC';
      if (host.indexOf('archive.org') !== -1) return 'Archive.org';
      if (host.indexOf('doi.org') !== -1) return 'DOI';
      if (host.indexOf('arxiv.org') !== -1) return 'arXiv';
      if (host.indexOf('philpapers.org') !== -1) return 'PhilPapers';
      if (host.indexOf('scholar.google') !== -1) return 'Scholar';
      if (host.indexOf('britannica.com') !== -1) return 'Britannica';
      if (host.indexOf('wikipedia.org') !== -1) return 'Wikipedia';
      return host;
    } catch (e) {
      return 'Source';
    }
  }

  function norm(s) {
    return String(s === null || s === undefined ? '' : s)
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[^a-z0-9\u00c0-\u024f\u1e00-\u1eff\s-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function trimText(s, maxLen) {
    var t = String(s === null || s === undefined ? '' : s).replace(/\s+/g, ' ').trim();
    if (!maxLen || t.length <= maxLen) return t;
    return t.slice(0, maxLen - 1).replace(/\s+\S*$/, '') + '\u2026';
  }

  function hashOf(id) {
    var s = String(id || '');
    var i = s.lastIndexOf('-');
    return i > -1 ? s.slice(i + 1) : s;
  }

  function shortPid(pid) {
    var s = String(pid || '');
    var i = s.indexOf('-');
    return i > -1 ? s.slice(0, i) : s;
  }

  function fmtNum(n) {
    var v = Number(n) || 0;
    try {
      return v.toLocaleString('en-US');
    } catch (e) {
      return String(v);
    }
  }

  function safeParseJson(text, fallback) {
    if (!text) return fallback;
    try {
      var v = JSON.parse(text);
      return v === null || v === undefined ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function readJsonScript(id, fallback) {
    if (!doc || !doc.getElementById) return fallback;
    var el = doc.getElementById(id);
    if (!el || !el.textContent) return fallback;
    return safeParseJson(el.textContent, fallback);
  }

  function storageGet(k) {
    try { return global.localStorage ? global.localStorage.getItem(k) : null; } catch (e) { return null; }
  }

  function storageSet(k, v) {
    try { if (global.localStorage) global.localStorage.setItem(k, v); } catch (e) { /* private mode */ }
  }

  function parsePayload(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    return safeParseJson(raw, {});
  }

  function splitTermClauses(raw) {
    var s = String(raw || '').trim();
    if (!s) return [];
    // Strip leading "Round N Correction:" noise and split on separators
    var cleaned = s
      .replace(/^round\s*\d+\s*correction\s*:\s*/i, '')
      .replace(/\s*\([^)]*\)/g, function (m) {
        // Keep short acronyms inside parens as separate clause if present
        return ' / ' + m.slice(1, -1) + ' ';
      });
    var parts = cleaned.split(/\s*(?:\/|\||&|;|\+|\bvs\.?\b|,)\s*/i);
    var out = [];
    var seen = {};
    for (var i = 0; i < parts.length; i++) {
      var p = norm(parts[i]);
      if (!p || seen[p]) continue;
      if (p.length < 3 && !SHORT_ALLOW_TOKENS[p]) continue;
      if (STOP_TOKENS[p]) continue;
      seen[p] = 1;
      out.push(p);
    }
    return out;
  }

  function sectionMatches(spec, sec) {
    if (!spec || !sec) return false;
    var target = String(sec).toUpperCase().trim();
    var s = String(spec).toUpperCase().trim();
    if (!s) return false;
    if (s === 'ALL' || s === 'BOOK' || s === 'GLOBAL') return true;
    var parts = s.split(/[\s,;/|]+/);
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) continue;
      if (part === target) return true;
      // Handle range like CH01-CH10
      var rm = part.match(/^([A-Z]+\d*)-([A-Z]+\d*)$/);
      if (rm) {
        var a = SECTION_IDX[rm[1]];
        var b = SECTION_IDX[rm[2]];
        var t = SECTION_IDX[target];
        if (a !== undefined && b !== undefined && t !== undefined) {
          var lo = Math.min(a, b);
          var hi = Math.max(a, b);
          if (t >= lo && t <= hi) return true;
        }
      }
    }
    return false;
  }

  function boardroomRound(missionId) {
    var m = String(missionId || '').match(/R(\d+)/i);
    return m ? 'R' + m[1] : '';
  }

  function boardroomNum(title) {
    var m = String(title || '').match(/#\s*(\d+)/);
    return m ? '#' + m[1] : '';
  }

  function isVoiceLocked(para, intelRec) {
    if (para && typeof para.voice_protected === 'boolean') return para.voice_protected;
    if (intelRec && typeof intelRec.voice_locked === 'boolean') return intelRec.voice_locked;
    var sec = (para && para.section) || (intelRec && intelRec.section) || '';
    return !!LOCKED_SECTIONS[sec];
  }

  function inferSuggestedAction(rawActionText, locked) {
    var s = String(rawActionText || '').toUpperCase();
    var wanted = 'COMMENT';
    if (s.indexOf('ENDNOTE_ADD') !== -1 || s.indexOf('ENDNOTE') !== -1) wanted = 'ENDNOTE_ADD';
    else if (s.indexOf('FRAME_APPEND') !== -1 || s.indexOf('FRAME') !== -1) wanted = 'FRAME_APPEND';
    else if (s.indexOf('FACT_CHECK') !== -1 || s.indexOf('FACT_PATCH') !== -1 || s.indexOf('FACT CHECK') !== -1) wanted = 'FACT_CHECK';
    else if (s.indexOf('INSERT_AFTER') !== -1 || s.indexOf('INSERT') !== -1) wanted = 'INSERT_AFTER';
    else if (s.indexOf('REPLACE') !== -1) wanted = 'REPLACE';
    else if (s.indexOf('CUT') !== -1 || s.indexOf('DELETE') !== -1 || s.indexOf('TRIM') !== -1 || s.indexOf('PRUNE') !== -1) wanted = 'CUT';
    else if (s.indexOf('REWRITE') !== -1 || s.indexOf('TIGHTEN') !== -1 || s.indexOf('UPGRADE') !== -1) wanted = 'REWRITE';
    if (locked && !LOCKED_ACTIONS[wanted]) {
      return wanted === 'CUT' || wanted === 'REWRITE' || wanted === 'REPLACE' ? 'ENDNOTE_ADD' : 'COMMENT';
    }
    return wanted;
  }

  function pushUnique(map, key, val) {
    if (!key) return;
    if (!map[key]) map[key] = [];
    map[key].push(val);
  }

  /* -------------------------------------------------------------------------- */
  /*  Index construction (read-only snapshot of all repo sources)               */
  /* -------------------------------------------------------------------------- */
  function loadRawSources() {
    var bg = global.BOOK_GRAPH || readJsonScript('data-book-graph', null) || {};
    var paraIntel = (global.PARA_INTEL && typeof global.PARA_INTEL === 'object' && Object.keys(global.PARA_INTEL).length)
      ? global.PARA_INTEL
      : readJsonScript('data-para-intel', {});
    var seedIntel = Array.isArray(global.SEED_INTEL) && global.SEED_INTEL.length
      ? global.SEED_INTEL
      : readJsonScript('data-seed-intel', []);
    var atlas = (global.ATLAS_DATA && typeof global.ATLAS_DATA === 'object')
      ? global.ATLAS_DATA
      : readJsonScript('data-atlas', {});
    var mentalModels = (global.MENTAL_MODELS && typeof global.MENTAL_MODELS === 'object')
      ? global.MENTAL_MODELS
      : readJsonScript('data-mental-models', {});
    var cloudIntel = [];
    if (global.CloudSync && typeof global.CloudSync.getIntelList === 'function') {
      try {
        var cl = global.CloudSync.getIntelList();
        if (Array.isArray(cl)) cloudIntel = cl;
      } catch (e) { cloudIntel = []; }
    }
    return {
      bg: bg,
      paraIntel: paraIntel || {},
      seedIntel: Array.isArray(seedIntel) ? seedIntel : [],
      cloudIntel: cloudIntel,
      atlas: atlas || {},
      mentalModels: mentalModels || {}
    };
  }

  function buildIndex() {
    var src = loadRawSources();
    var paras = Array.isArray(src.bg.paragraphs) ? src.bg.paragraphs : [];
    var edges = Array.isArray(src.bg.edges) ? src.bg.edges : [];
    var lexicon = Array.isArray(src.bg.lexicon) ? src.bg.lexicon : [];
    var models = Array.isArray(src.mentalModels.models) ? src.mentalModels.models : [];
    var triage = Array.isArray(src.atlas.triage) ? src.atlas.triage : [];
    var thinkers = Array.isArray(src.atlas.thinkers) ? src.atlas.thinkers : [];
    var zones = (src.bg.zone_structural_notes && typeof src.bg.zone_structural_notes === 'object')
      ? src.bg.zone_structural_notes
      : ((src.atlas.zones && typeof src.atlas.zones === 'object') ? src.atlas.zones : {});

    var paraById = {};
    var parasBySection = {};
    var lineToPid = {};
    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (!p || !p.p_id) continue;
      paraById[p.p_id] = p;
      pushUnique(parasBySection, p.section || '', p.p_id);
      var lines = Array.isArray(p.lines) ? p.lines : [];
      for (var li = 0; li < lines.length; li++) {
        if (lines[li] && lines[li].line_id) lineToPid[lines[li].line_id] = p.p_id;
      }
    }

    // Graph edges
    var upDeps = {};
    var downDeps = {};
    var fOut = {};
    var fIn = {};
    var dependsOnCount = 0;
    var foreshadowCount = 0;
    for (var ei = 0; ei < edges.length; ei++) {
      var e = edges[ei];
      if (!e || !e.source || !e.target) continue;
      if (e.type === 'foreshadows') {
        foreshadowCount++;
        pushUnique(fOut, e.source, e);
        pushUnique(fIn, e.target, e);
      } else {
        dependsOnCount++;
        pushUnique(upDeps, e.source, e);
        pushUnique(downDeps, e.target, e);
      }
    }

    // Lexicon + Mental models lookup (canonical & alias)
    var lexByNorm = {};
    var canonicalByNorm = {};
    for (var lxi = 0; lxi < lexicon.length; lxi++) {
      var lx = lexicon[lxi];
      if (!lx || !lx.term) continue;
      var ln = norm(lx.term);
      if (ln) {
        lexByNorm[ln] = lx;
        canonicalByNorm[ln] = lx.term;
      }
      var aliases = Array.isArray(lx.aliases) ? lx.aliases : [];
      for (var ai = 0; ai < aliases.length; ai++) {
        var an = norm(aliases[ai]);
        if (an) {
          if (!lexByNorm[an]) lexByNorm[an] = lx;
          if (!canonicalByNorm[an]) canonicalByNorm[an] = lx.term;
        }
      }
    }

    var modelByNorm = {};
    var contrastMap = {};
    function addContrast(a, b) {
      var ak = norm(a);
      var bk = String(b || '').trim();
      if (!ak || !bk || norm(bk) === ak) return;
      if (!contrastMap[ak]) contrastMap[ak] = [];
      for (var ci = 0; ci < contrastMap[ak].length; ci++) {
        if (norm(contrastMap[ak][ci]) === norm(bk)) return;
      }
      contrastMap[ak].push(bk);
    }

    if (src.atlas.contrastLookup && typeof src.atlas.contrastLookup === 'object') {
      var cKeys = Object.keys(src.atlas.contrastLookup);
      for (var cki = 0; cki < cKeys.length; cki++) {
        var ck = cKeys[cki];
        var arr = src.atlas.contrastLookup[ck];
        if (Array.isArray(arr)) {
          for (var cai = 0; cai < arr.length; cai++) addContrast(ck, arr[cai]);
        }
      }
    }

    for (var mi = 0; mi < models.length; mi++) {
      var m = models[mi];
      if (!m || !m.term) continue;
      var mn = norm(m.term);
      if (mn) modelByNorm[mn] = m;
      var mAliases = Array.isArray(m.aliases) ? m.aliases : [];
      for (var mai = 0; mai < mAliases.length; mai++) {
        var man = norm(mAliases[mai]);
        if (man && !modelByNorm[man]) modelByNorm[man] = m;
      }
      var mContrasts = Array.isArray(m.contrasts) ? m.contrasts : [];
      for (var mci = 0; mci < mContrasts.length; mci++) {
        var mc = mContrasts[mci];
        addContrast(m.term, typeof mc === 'string' ? mc : (mc && (mc.term || mc.name)));
      }
    }

    // Triage indexing (by explicit pids, diag pid mentions, and section)
    var triageByPid = {};
    var triageBySection = {};
    var pidRe = /P\d{4}-[0-9a-f]{6}/gi;
    for (var ti = 0; ti < triage.length; ti++) {
      var tr = triage[ti];
      if (!tr) continue;
      var seenPids = {};
      var tPids = Array.isArray(tr.pids) ? tr.pids : [];
      for (var tpi = 0; tpi < tPids.length; tpi++) {
        var tp = tPids[tpi];
        if (tp && !seenPids[tp]) {
          seenPids[tp] = 1;
          pushUnique(triageByPid, tp, { item: tr, match: 'DIRECT' });
          if (paraById[tp] && paraById[tp].section) {
            pushUnique(triageBySection, paraById[tp].section, tr);
          }
        }
      }
      var diagMatches = String(tr.diag || '').match(pidRe) || [];
      for (var dmi = 0; dmi < diagMatches.length; dmi++) {
        var dp = diagMatches[dmi];
        if (!seenPids[dp]) {
          seenPids[dp] = 1;
          pushUnique(triageByPid, dp, { item: tr, match: 'MENTIONED' });
          if (paraById[dp] && paraById[dp].section) {
            pushUnique(triageBySection, paraById[dp].section, tr);
          }
        }
      }
      // Also match section from title (e.g. "Chapter 7", "Ch 6", "CH13")
      var secMatch = String(tr.title || '').match(/\b(?:ch(?:apter)?\.?\s*(\d{1,2}))\b/i);
      if (secMatch) {
        var scKey = 'CH' + String(secMatch[1]).padStart(2, '0');
        pushUnique(triageBySection, scKey, tr);
      }
    }

    // Thinkers indexed by PID and normalized name
    var thinkersByPid = {};
    var thinkerByNorm = {};
    for (var thi = 0; thi < thinkers.length; thi++) {
      var th = thinkers[thi];
      if (!th || !th.n) continue;
      thinkerByNorm[norm(th.n)] = th;
      var thPids = Array.isArray(th.pids) ? th.pids : [];
      for (var thpi = 0; thpi < thPids.length; thpi++) {
        pushUnique(thinkersByPid, thPids[thpi], th);
      }
    }

    // Merge seed intel + CloudSync intel (dedup by Intel_ID, CloudSync takes precedence for live status)
    var allDossiers = [];
    var dossierById = {};
    var seedCount = 0;
    var cloudOnlyCount = 0;
    var kindCounts = { NOVELTY_SCORE: 0, BOARDROOM_RULING: 0, CRITIC_CARD: 0, OTHER: 0 };

    function ingestDossier(raw, origin) {
      if (!raw || typeof raw !== 'object') return;
      var id = String(raw.Intel_ID || raw.intel_id || raw.id || '');
      if (!id) id = 'ANON-' + allDossiers.length;
      if (dossierById[id]) {
        if (origin === 'cloud') {
          var prev = dossierById[id];
          prev.raw = raw;
          prev.origin = 'seed+cloud';
          prev.payload = parsePayload(raw.Payload_JSON);
        }
        return;
      }
      var kind = String(raw.Intel_Kind || raw.intel_kind || raw.kind || 'OTHER').toUpperCase();
      var entry = {
        id: id,
        kind: kind,
        origin: origin,
        raw: raw,
        payload: parsePayload(raw.Payload_JSON),
        clauses: splitTermClauses(raw.Model_Term || raw.model_term || ''),
        urls: extractUrls(raw.Source_URI || raw.source_uri || ''),
        round: boardroomRound(raw.Mission_ID || raw.mission_id || ''),
        rulingNum: boardroomNum(raw.Title || raw.title || '')
      };
      dossierById[id] = entry;
      allDossiers.push(entry);
      if (origin === 'seed') seedCount++;
      else cloudOnlyCount++;
      if (kindCounts[kind] !== undefined) kindCounts[kind]++;
      else kindCounts.OTHER++;
    }

    for (var sdi = 0; sdi < src.seedIntel.length; sdi++) ingestDossier(src.seedIntel[sdi], 'seed');
    for (var cdi = 0; cdi < src.cloudIntel.length; cdi++) ingestDossier(src.cloudIntel[cdi], 'cloud');

    // Index dossiers by P_ID, L_ID, clause, and section
    var dossierByPid = {};
    var dossierByLid = {};
    var dossierByClause = {};
    var dossierBySection = {};
    for (var di = 0; di < allDossiers.length; di++) {
      var d = allDossiers[di];
      var r = d.raw;
      var rPid = String(r.P_ID || r.p_id || '').trim();
      var rLid = String(r.L_ID || r.l_id || '').trim();
      if (rPid) pushUnique(dossierByPid, rPid, d);
      if (rLid) pushUnique(dossierByLid, rLid, d);
      for (var dci = 0; dci < d.clauses.length; dci++) {
        pushUnique(dossierByClause, d.clauses[dci], d);
      }
      var rSec = String(r.Section || r.section || '').trim();
      if (rSec) {
        for (var sx = 0; sx < SECTION_ORDER.length; sx++) {
          if (sectionMatches(rSec, SECTION_ORDER[sx])) {
            pushUnique(dossierBySection, SECTION_ORDER[sx], d);
          }
        }
      }
    }

    // Index para_intel + external connections for direct & nearby lookup
    var piKeys = Object.keys(src.paraIntel);
    var totalExtLinks = 0;
    var parasWithExt = 0;
    var extBySection = {};
    var extByConcept = {};
    var extSeenSec = {};
    var extSeenCon = {};
    var verdictCounts = {};
    for (var pki = 0; pki < piKeys.length; pki++) {
      var pidKey = piKeys[pki];
      var piRec = src.paraIntel[pidKey];
      if (!piRec || typeof piRec !== 'object') continue;
      var v = String(piRec.verdict || 'UNKNOWN');
      verdictCounts[v] = (verdictCounts[v] || 0) + 1;
      var exts = Array.isArray(piRec.external_connections) ? piRec.external_connections : [];
      if (exts.length) {
        parasWithExt++;
        totalExtLinks += exts.length;
        var po = paraById[pidKey];
        var sec = (po && po.section) || piRec.section || '';
        var pConcepts = [];
        if (po) {
          if (Array.isArray(po.concepts_introduced)) pConcepts = pConcepts.concat(po.concepts_introduced);
          if (Array.isArray(po.concepts_referenced)) pConcepts = pConcepts.concat(po.concepts_referenced);
        }
        for (var exi = 0; exi < exts.length; exi++) {
          var ec = exts[exi];
          if (!ec || !ec.work) continue;
          var eUrl = safeUrl(ec.url);
          var dedupSig = norm(ec.work) + '|' + eUrl;
          if (sec) {
            var sSig = sec + '::' + dedupSig;
            if (!extSeenSec[sSig]) {
              extSeenSec[sSig] = 1;
              pushUnique(extBySection, sec, {
                work: ec.work,
                relation: ec.relation || 'REF',
                note: ec.note || '',
                url: eUrl,
                sourcePid: pidKey,
                sourceSection: sec
              });
            }
          }
          for (var pci = 0; pci < pConcepts.length; pci++) {
            var cNorm = norm(pConcepts[pci]);
            if (!cNorm) continue;
            var cSig = cNorm + '::' + dedupSig;
            if (!extSeenCon[cSig]) {
              extSeenCon[cSig] = 1;
              pushUnique(extByConcept, cNorm, {
                work: ec.work,
                relation: ec.relation || 'REF',
                note: ec.note || '',
                url: eUrl,
                sourcePid: pidKey,
                sourceSection: sec,
                concept: pConcepts[pci]
              });
            }
          }
        }
      }
    }

    // Count unique dossier external URIs too
    var dossierUrlCount = 0;
    for (var du = 0; du < allDossiers.length; du++) {
      dossierUrlCount += allDossiers[du].urls.length;
    }

    state.lastCloudCount = src.cloudIntel.length;
    state.index = {
      paraById: paraById,
      parasBySection: parasBySection,
      lineToPid: lineToPid,
      upDeps: upDeps,
      downDeps: downDeps,
      fOut: fOut,
      fIn: fIn,
      lexByNorm: lexByNorm,
      canonicalByNorm: canonicalByNorm,
      modelByNorm: modelByNorm,
      contrastMap: contrastMap,
      triageByPid: triageByPid,
      triageBySection: triageBySection,
      thinkersByPid: thinkersByPid,
      thinkerByNorm: thinkerByNorm,
      paraIntel: src.paraIntel,
      allDossiers: allDossiers,
      dossierByPid: dossierByPid,
      dossierByLid: dossierByLid,
      dossierByClause: dossierByClause,
      dossierBySection: dossierBySection,
      extBySection: extBySection,
      extByConcept: extByConcept,
      zones: zones,
      prereqLookup: (src.atlas && src.atlas.prereqLookup) || {},
      stats: {
        paragraphs: paras.length,
        paraIntelCount: piKeys.length,
        seedIntelCount: seedCount,
        cloudOnlyCount: cloudOnlyCount,
        cloudIntelCount: src.cloudIntel.length,
        totalDossiers: allDossiers.length,
        noveltyCount: kindCounts.NOVELTY_SCORE,
        boardroomCount: kindCounts.BOARDROOM_RULING,
        criticCardCount: kindCounts.CRITIC_CARD,
        directExtLinks: totalExtLinks,
        dossierUrlCount: dossierUrlCount,
        parasWithExt: parasWithExt,
        graphEdges: edges.length,
        dependsOnEdges: dependsOnCount,
        foreshadowEdges: foreshadowCount,
        lexiconCount: lexicon.length,
        mentalModelsCount: models.length,
        triageCount: triage.length,
        thinkersCount: thinkers.length,
        contrastKeys: Object.keys(contrastMap).length,
        prereqKeys: Object.keys((src.atlas && src.atlas.prereqLookup) || {}).length,
        zoneNotesCount: Object.keys(zones).length,
        verdictCounts: verdictCounts,
        totalIndexed: piKeys.length + allDossiers.length
      }
    };
    return state.index;
  }

  function ensureIndex() {
    if (!state.index) return buildIndex();
    // Lightweight check if CloudSync added new intel rows after initial load
    if (global.CloudSync && typeof global.CloudSync.getIntelList === 'function') {
      try {
        var cur = global.CloudSync.getIntelList();
        if (Array.isArray(cur) && cur.length !== state.lastCloudCount) {
          return buildIndex();
        }
      } catch (e) { /* ignore */ }
    }
    return state.index;
  }

  /* -------------------------------------------------------------------------- */
  /*  Per-paragraph intelligence resolver                                       */
  /* -------------------------------------------------------------------------- */
  function paraSnippet(p, maxLen) {
    if (!p) return '';
    if (p.summary) return trimText(p.summary, maxLen || 110);
    var lines = Array.isArray(p.lines) ? p.lines : [];
    var buf = [];
    for (var i = 0; i < lines.length && buf.join(' ').length < (maxLen || 120); i++) {
      if (lines[i] && lines[i].text) buf.push(String(lines[i].text).trim());
    }
    return trimText(buf.join(' '), maxLen || 110);
  }

  function getIntelForPid(pid) {
    var idx = ensureIndex();
    var targetPid = String(pid || '').trim();
    if (!targetPid) return null;

    var p = idx.paraById[targetPid] || null;
    var pi = idx.paraIntel[targetPid] || null;
    if (!p && !pi) return null;

    var sec = (p && p.section) || (pi && pi.section) || '';
    var zoneKey = (p && p.zone) || '';
    var zoneRaw = zoneKey && idx.zones[zoneKey] ? idx.zones[zoneKey] : null;
    var zoneNotes = Array.isArray(zoneRaw) ? zoneRaw : (zoneRaw ? [String(zoneRaw)] : []);
    var locked = isVoiceLocked(p, pi);

    // Concepts introduced & referenced
    var introduced = (p && Array.isArray(p.concepts_introduced)) ? p.concepts_introduced.slice() : [];
    var referenced = (p && Array.isArray(p.concepts_referenced)) ? p.concepts_referenced.slice() : [];
    var conceptNorms = {};
    var conceptLabels = [];
    function registerConcept(rawTerm) {
      var n = norm(rawTerm);
      if (!n) return;
      if (!conceptNorms[n]) {
        conceptNorms[n] = rawTerm;
        conceptLabels.push(rawTerm);
      }
      var canon = idx.canonicalByNorm[n];
      if (canon) {
        var cn = norm(canon);
        if (cn && !conceptNorms[cn]) {
          conceptNorms[cn] = canon;
          conceptLabels.push(canon);
        }
      }
      var lx = idx.lexByNorm[n];
      if (lx && Array.isArray(lx.aliases)) {
        for (var ai = 0; ai < lx.aliases.length; ai++) {
          var an = norm(lx.aliases[ai]);
          if (an && !conceptNorms[an]) conceptNorms[an] = lx.aliases[ai];
        }
      }
    }
    for (var ii = 0; ii < introduced.length; ii++) registerConcept(introduced[ii]);
    for (var ri = 0; ri < referenced.length; ri++) registerConcept(referenced[ri]);

    // Graph edges
    var upRaw = idx.upDeps[targetPid] || [];
    var downRaw = idx.downDeps[targetPid] || [];
    var fOutRaw = idx.fOut[targetPid] || [];
    var fInRaw = idx.fIn[targetPid] || [];

    var upstream = [];
    for (var ui = 0; ui < upRaw.length; ui++) {
      var ue = upRaw[ui];
      var up = idx.paraById[ue.target];
      upstream.push({
        p_id: ue.target,
        section: up ? up.section : '',
        concept: ue.concept || '',
        type: ue.type || 'depends_on',
        snippet: paraSnippet(up, 96),
        rank: up ? Number(up.load_bearing_rank || 0) : 0
      });
    }
    var downstream = [];
    for (var dni = 0; dni < downRaw.length; dni++) {
      var de = downRaw[dni];
      var dp = idx.paraById[de.source];
      downstream.push({
        p_id: de.source,
        section: dp ? dp.section : '',
        concept: de.concept || '',
        type: de.type || 'depends_on',
        snippet: paraSnippet(dp, 96),
        rank: dp ? Number(dp.load_bearing_rank || 0) : 0
      });
    }
    downstream.sort(function (a, b) { return b.rank - a.rank; });

    var foreshadows = [];
    for (var foi = 0; foi < fOutRaw.length; foi++) {
      var feo = fOutRaw[foi];
      var foP = idx.paraById[feo.target];
      foreshadows.push({
        direction: 'out',
        p_id: feo.target,
        section: foP ? foP.section : '',
        concept: feo.concept || '',
        snippet: paraSnippet(foP, 96)
      });
    }
    for (var fii = 0; fii < fInRaw.length; fii++) {
      var fei = fInRaw[fii];
      var fiP = idx.paraById[fei.source];
      foreshadows.push({
        direction: 'in',
        p_id: fei.source,
        section: fiP ? fiP.section : '',
        concept: fei.concept || '',
        snippet: paraSnippet(fiP, 96)
      });
    }

    // Dialectic contrasts
    var contrasts = [];
    var seenContrast = {};
    var allConceptNames = introduced.concat(referenced);
    for (var ci = 0; ci < allConceptNames.length; ci++) {
      var ct = allConceptNames[ci];
      var cKey = norm(ct);
      var canonKey = idx.canonicalByNorm[cKey] ? norm(idx.canonicalByNorm[cKey]) : '';
      var hits = (idx.contrastMap[cKey] || []).concat(canonKey && canonKey !== cKey ? (idx.contrastMap[canonKey] || []) : []);
      for (var hi = 0; hi < hits.length; hi++) {
        var pairSig = cKey + '::' + norm(hits[hi]);
        if (!seenContrast[pairSig]) {
          seenContrast[pairSig] = 1;
          contrasts.push({ from: ct, against: hits[hi] });
        }
      }
    }

    // Thinkers
    var thinkers = [];
    var seenThinker = {};
    var directTh = idx.thinkersByPid[targetPid] || [];
    for (var thi = 0; thi < directTh.length; thi++) {
      var tk = directTh[thi];
      if (!seenThinker[norm(tk.n)]) {
        seenThinker[norm(tk.n)] = 1;
        thinkers.push({ name: tk.n, discipline: tk.d || '', stance: tk.st || '', mentions: tk.m || 0, match: 'DIRECT' });
      }
    }
    for (var tci = 0; tci < allConceptNames.length; tci++) {
      var thHit = idx.thinkerByNorm[norm(allConceptNames[tci])];
      if (thHit && !seenThinker[norm(thHit.n)]) {
        seenThinker[norm(thHit.n)] = 1;
        thinkers.push({ name: thHit.n, discipline: thHit.d || '', stance: thHit.st || '', mentions: thHit.m || 0, match: 'CONCEPT' });
      }
    }

    // Triage / Structural Seams
    var triageHits = [];
    var seenTriage = {};
    var tDirect = idx.triageByPid[targetPid] || [];
    for (var tdi = 0; tdi < tDirect.length; tdi++) {
      var tid = tDirect[tdi].item.id;
      if (!seenTriage[tid]) {
        seenTriage[tid] = 1;
        triageHits.push({ item: tDirect[tdi].item, match: tDirect[tdi].match });
      }
    }
    var tSec = sec ? (idx.triageBySection[sec] || []) : [];
    for (var tsi = 0; tsi < tSec.length; tsi++) {
      var tsid = tSec[tsi].id;
      if (!seenTriage[tsid]) {
        seenTriage[tsid] = 1;
        triageHits.push({ item: tSec[tsi], match: 'SECTION' });
      }
    }

    // Critics / Dossiers / Boardroom Rulings / Novelty Scores
    var MATCH_RANK = { 'DIRECT P-ID': 4, 'DIRECT L-ID': 3, 'CONCEPT': 2, 'SECTION': 1 };
    var dossierMatches = {};
    function addDossierMatch(entry, reason, matchedTerm) {
      if (!entry) return;
      var cur = dossierMatches[entry.id];
      if (!cur || MATCH_RANK[reason] > MATCH_RANK[cur.match]) {
        dossierMatches[entry.id] = {
          id: entry.id,
          kind: entry.kind,
          origin: entry.origin,
          match: reason,
          matchedTerm: matchedTerm || '',
          round: entry.round,
          rulingNum: entry.rulingNum,
          title: String(entry.raw.Title || entry.raw.title || entry.id),
          summary: String(entry.raw.Summary_Text || entry.raw.summary || ''),
          verdict: String(entry.raw.Verdict || entry.raw.verdict || ''),
          score: Number(entry.raw.Severity_Or_Score || entry.raw.severity || 0),
          modelTerm: String(entry.raw.Model_Term || entry.raw.model_term || ''),
          section: String(entry.raw.Section || entry.raw.section || ''),
          p_id: String(entry.raw.P_ID || entry.raw.p_id || ''),
          l_id: String(entry.raw.L_ID || entry.raw.l_id || ''),
          status: String(entry.raw.Status || entry.raw.status || ''),
          urls: entry.urls,
          payload: entry.payload
        };
      } else if (reason === 'CONCEPT' && cur.match === 'CONCEPT' && matchedTerm && cur.matchedTerm.indexOf(matchedTerm) === -1) {
        cur.matchedTerm += ', ' + matchedTerm;
      }
    }

    // 1. Direct P_ID
    var dPidList = idx.dossierByPid[targetPid] || [];
    for (var dpi = 0; dpi < dPidList.length; dpi++) addDossierMatch(dPidList[dpi], 'DIRECT P-ID', '');

    // 2. Direct L_ID
    var lines = (p && Array.isArray(p.lines)) ? p.lines : [];
    for (var ldi = 0; ldi < lines.length; ldi++) {
      var lid = lines[ldi] && lines[ldi].line_id;
      var dLidList = lid ? (idx.dossierByLid[lid] || []) : [];
      for (var dll = 0; dll < dLidList.length; dll++) addDossierMatch(dLidList[dll], 'DIRECT L-ID', lid);
    }

    // 3. Concept / Model_Term match (exact clause match + phrase containment for longer concepts)
    var cNormKeys = Object.keys(conceptNorms);
    for (var cni = 0; cni < cNormKeys.length; cni++) {
      var cnKey = cNormKeys[cni];
      var clauseHits = idx.dossierByClause[cnKey] || [];
      for (var chi = 0; chi < clauseHits.length; chi++) {
        addDossierMatch(clauseHits[chi], 'CONCEPT', conceptNorms[cnKey]);
      }
      // Also check substring containment on longer concept names (avoid generic short word collisions)
      if (cnKey.length >= 6) {
        var clauseKeys = Object.keys(idx.dossierByClause);
        for (var cki = 0; cki < clauseKeys.length; cki++) {
          var clKey = clauseKeys[cki];
          if (clKey === cnKey || clKey.length < 6) continue;
          if (clKey.indexOf(cnKey) !== -1 || cnKey.indexOf(clKey) !== -1) {
            var subHits = idx.dossierByClause[clKey];
            for (var shi = 0; shi < subHits.length; shi++) {
              addDossierMatch(subHits[shi], 'CONCEPT', conceptNorms[cnKey]);
            }
          }
        }
      }
    }

    // Split direct+concept vs section-only dossiers
    var directDossiers = [];
    var sectionDossiers = [];
    var dKeys = Object.keys(dossierMatches);
    for (var dki = 0; dki < dKeys.length; dki++) directDossiers.push(dossierMatches[dKeys[dki]]);

    var secDList = sec ? (idx.dossierBySection[sec] || []) : [];
    for (var sdi2 = 0; sdi2 < secDList.length; sdi2++) {
      var sd = secDList[sdi2];
      if (dossierMatches[sd.id]) continue;
      sectionDossiers.push({
        id: sd.id,
        kind: sd.kind,
        origin: sd.origin,
        match: 'SECTION',
        matchedTerm: sec,
        round: sd.round,
        rulingNum: sd.rulingNum,
        title: String(sd.raw.Title || sd.raw.title || sd.id),
        summary: String(sd.raw.Summary_Text || sd.raw.summary || ''),
        verdict: String(sd.raw.Verdict || sd.raw.verdict || ''),
        score: Number(sd.raw.Severity_Or_Score || sd.raw.severity || 0),
        modelTerm: String(sd.raw.Model_Term || sd.raw.model_term || ''),
        section: String(sd.raw.Section || sd.raw.section || ''),
        p_id: String(sd.raw.P_ID || sd.raw.p_id || ''),
        l_id: String(sd.raw.L_ID || sd.raw.l_id || ''),
        status: String(sd.raw.Status || sd.raw.status || ''),
        urls: sd.urls,
        payload: sd.payload
      });
    }

    function sortDossiers(a, b) {
      var ra = MATCH_RANK[a.match] || 0;
      var rb = MATCH_RANK[b.match] || 0;
      if (rb !== ra) return rb - ra;
      if (b.score !== a.score) return b.score - a.score;
      return a.id.localeCompare(b.id);
    }
    directDossiers.sort(sortDossiers);
    sectionDossiers.sort(sortDossiers);

    // Outside connections: Direct + Dossier Source URIs + Concept/Section nearby refs
    var directExt = [];
    var seenExt = {};
    var rawExt = (pi && Array.isArray(pi.external_connections)) ? pi.external_connections : [];
    for (var rei = 0; rei < rawExt.length; rei++) {
      var reObj = rawExt[rei];
      if (!reObj || !reObj.work) continue;
      var safeU = safeUrl(reObj.url);
      var sig = norm(reObj.work) + '|' + safeU;
      seenExt[sig] = 1;
      directExt.push({
        work: reObj.work,
        relation: String(reObj.relation || 'DEEPENS').toUpperCase(),
        note: reObj.note || '',
        url: safeU,
        scope: 'DIRECT',
        sourcePid: targetPid
      });
    }

    // Dossier URIs attached to direct/concept dossiers
    var dossierExt = [];
    for (var ddi = 0; ddi < directDossiers.length; ddi++) {
      var dd = directDossiers[ddi];
      for (var dui = 0; dui < dd.urls.length; dui++) {
        var du = dd.urls[dui];
        var dSig = 'url|' + du;
        if (seenExt[dSig]) continue;
        seenExt[dSig] = 1;
        dossierExt.push({
          work: dd.title,
          relation: dd.kind === 'BOARDROOM_RULING' ? ('RULING' + (dd.round ? ' ' + dd.round : '')) : dd.kind === 'NOVELTY_SCORE' ? 'PRIOR ART' : 'CRITIC REF',
          note: trimText(dd.summary, 140),
          url: du,
          scope: 'DOSSIER',
          dossierId: dd.id
        });
      }
    }

    // Nearby concept-level & section-level external refs
    var nearbyExt = [];
    var seenNearby = {};
    for (var nc = 0; nc < cNormKeys.length; nc++) {
      var cExtList = idx.extByConcept[cNormKeys[nc]] || [];
      for (var cei = 0; cei < cExtList.length; cei++) {
        var cex = cExtList[cei];
        if (cex.sourcePid === targetPid) continue;
        var ceSig = norm(cex.work) + '|' + cex.url;
        if (seenExt[ceSig] || seenNearby[ceSig]) continue;
        seenNearby[ceSig] = 1;
        nearbyExt.push({
          work: cex.work,
          relation: String(cex.relation || 'DEEPENS').toUpperCase(),
          note: cex.note || '',
          url: cex.url,
          scope: 'CONCEPT',
          concept: cex.concept || conceptNorms[cNormKeys[nc]],
          sourcePid: cex.sourcePid,
          sourceSection: cex.sourceSection
        });
      }
    }
    var sExtList = sec ? (idx.extBySection[sec] || []) : [];
    for (var sei = 0; sei < sExtList.length; sei++) {
      var sex = sExtList[sei];
      if (sex.sourcePid === targetPid) continue;
      var seSig = norm(sex.work) + '|' + sex.url;
      if (seenExt[seSig] || seenNearby[seSig]) continue;
      seenNearby[seSig] = 1;
      nearbyExt.push({
        work: sex.work,
        relation: String(sex.relation || 'DEEPENS').toUpperCase(),
        note: sex.note || '',
        url: sex.url,
        scope: 'SECTION',
        sourcePid: sex.sourcePid,
        sourceSection: sex.sourceSection
      });
    }

    return {
      p_id: targetPid,
      section: sec,
      section_title: (p && p.section_title) || '',
      subheading: (p && p.subheading) || '',
      zone: zoneKey,
      zoneNotes: zoneNotes,
      voiceLocked: locked,
      role: (p && p.role) || '',
      wordCount: p ? Number(p.word_count || 0) : 0,
      rank: p ? Number(p.load_bearing_rank || 0) : 0,
      compositeScore: p ? Number(p.composite_score || 0) : 0,
      inDegree: p ? Number(p.in_degree != null ? p.in_degree : downstream.length) : downstream.length,
      outDegree: p ? Number(p.out_degree != null ? p.out_degree : upstream.length) : upstream.length,
      structuralFlags: (p && Array.isArray(p.structural_flags)) ? p.structural_flags : [],
      summary: (p && p.summary) || '',
      verdict: (pi && pi.verdict) || '',
      harshScore: pi ? Number(pi.harsh_score || 0) : 0,
      flawTags: (pi && Array.isArray(pi.flaw_tags)) ? pi.flaw_tags : [],
      bluntVerdict: (pi && pi.blunt_verdict) || '',
      surgicalAction: (pi && pi.surgical_action) || '',
      upstream: upstream,
      downstream: downstream,
      foreshadows: foreshadows,
      conceptsIntroduced: introduced,
      conceptsReferenced: referenced,
      contrasts: contrasts,
      thinkers: thinkers,
      triage: triageHits,
      directDossiers: directDossiers,
      sectionDossiers: sectionDossiers,
      directExt: directExt,
      dossierExt: dossierExt,
      nearbyExt: nearbyExt,
      counts: {
        links: upstream.length + downstream.length + foreshadows.length + contrasts.length + thinkers.length + allConceptNames.length,
        criticsDirect: directDossiers.length,
        criticsTotal: directDossiers.length + sectionDossiers.length,
        outsideDirect: directExt.length,
        outsideWithDossier: directExt.length + dossierExt.length,
        outsideNearby: nearbyExt.length
      }
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  Host App Integrations (graceful, read-only, zero side effects on graph)   */
  /* -------------------------------------------------------------------------- */
  function showToast(msg) {
    if (!doc || !doc.body) return;
    var el = doc.getElementById(TOAST_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wmi-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      doc.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.classList.add('is-visible');
    if (state.toastTimer) global.clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2400);
  }

  function sendToComposer(text, rawActionHint, pid) {
    var payloadText = String(text || '').trim();
    if (!payloadText) return false;
    var idx = ensureIndex();
    var p = idx.paraById[pid || state.activePid];
    var pi = idx.paraIntel[pid || state.activePid];
    var locked = isVoiceLocked(p, pi);
    var action = inferSuggestedAction(rawActionHint || payloadText, locked);

    // 1. Prefer window.WorkModeComposer.prefill if present
    if (global.WorkModeComposer && typeof global.WorkModeComposer.prefill === 'function') {
      try {
        global.WorkModeComposer.prefill({
          text: payloadText,
          action: action,
          p_id: pid || state.activePid,
          source: 'work_mode_intel'
        });
        showToast('Sent to Composer');
        return true;
      } catch (e) {
        try {
          global.WorkModeComposer.prefill(payloadText);
          showToast('Sent to Composer');
          return true;
        } catch (e2) { /* fall through to native Work Mode input */ }
      }
    }

    // 2. Native Work Mode composer fallback (#wm-command-input + #wm-action-select)
    if (!doc) return false;
    var composeTab = doc.getElementById('wm-rail-tab-compose');
    if (composeTab && !composeTab.classList.contains('is-active')) {
      composeTab.click();
    }
    var actionSel = doc.getElementById('wm-action-select');
    if (actionSel && actionSel.options) {
      var found = false;
      for (var i = 0; i < actionSel.options.length; i++) {
        if (actionSel.options[i].value === action && !actionSel.options[i].disabled) {
          actionSel.value = action;
          found = true;
          break;
        }
      }
      if (!found && locked) {
        for (var j = 0; j < actionSel.options.length; j++) {
          var v = actionSel.options[j].value;
          if ((v === 'ENDNOTE_ADD' || v === 'COMMENT') && !actionSel.options[j].disabled) {
            actionSel.value = v;
            action = v;
            break;
          }
        }
      }
      actionSel.dispatchEvent(new global.Event('change', { bubbles: true }));
    }
    var input = doc.getElementById('wm-command-input');
    if (input) {
      input.value = payloadText;
      input.dispatchEvent(new global.Event('input', { bubbles: true }));
      input.classList.remove('wmi-flash');
      // force reflow
      void input.offsetWidth;
      input.classList.add('wmi-flash');
      try { input.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ }
      try { input.focus({ preventScroll: true }); } catch (e) { try { input.focus(); } catch (e2) {} }
      showToast('Prefilled ' + action + ' in Edit Command');
      return true;
    }
    return false;
  }

  function jumpToParaInWorkMode(pid) {
    if (!pid || !doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    var idx = ensureIndex();
    var targetPara = idx.paraById[pid];
    if (!targetPara) {
      showToast('Paragraph not found: ' + pid);
      return;
    }

    function clickTargetEl() {
      var el = wm.querySelector('#wm-reader .wm-para[data-pid="' + pid + '"]') ||
               wm.querySelector('#wm-reader .wm-line[data-pid="' + pid + '"]');
      if (el) {
        el.click();
        try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        return true;
      }
      return false;
    }

    if (clickTargetEl()) {
      showToast('Jumped to ' + shortPid(pid));
      return;
    }

    // Switch section via Work Mode's native section selector
    var secSel = doc.getElementById('wm-section-select');
    if (secSel && targetPara.section) {
      secSel.value = targetPara.section;
      secSel.dispatchEvent(new global.Event('change', { bubbles: true }));
      global.setTimeout(function () {
        if (clickTargetEl()) showToast('Jumped to ' + shortPid(pid) + ' · ' + targetPara.section);
      }, 60);
    }
  }

  function openExternalView(kind, targetId) {
    if (global.WorkMode && typeof global.WorkMode.close === 'function' &&
        typeof global.WorkMode.isOpen === 'function' && global.WorkMode.isOpen()) {
      try { global.WorkMode.close(); } catch (e) {}
    }
    var bus = global.StudioBus;
    if (!bus) return;
    if (kind === 'graph' && typeof bus.goGraph === 'function') {
      bus.goGraph(targetId);
    } else if (kind === 'xray' && typeof bus.goPara === 'function') {
      bus.goPara(targetId);
    } else if (kind === 'tab7' && typeof bus.switchTab === 'function') {
      bus.switchTab('dialectic');
      if (targetId && typeof bus.emit === 'function') {
        global.setTimeout(function () {
          try { bus.emit('intel:select', { Intel_ID: targetId, intel_id: targetId }); } catch (e) {}
        }, 90);
      }
    } else if (kind === 'model' && typeof bus.goModel === 'function') {
      bus.goModel(targetId);
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Scoped Frosted-Glass CSS (Obsidian / Parchment / Midnight)                */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (!doc || doc.getElementById(STYLE_ID)) return;
    var css = [
      '#wmi-card {',
      '  margin-top: 8px;',
      '  padding: 9px 11px;',
      '  border-radius: 13px;',
      '  border: 1px solid var(--wm-card-border, rgba(212,175,106,0.2));',
      '  background: var(--wm-card-bg, rgba(23,23,29,0.84));',
      '  backdrop-filter: blur(18px) saturate(145%);',
      '  -webkit-backdrop-filter: blur(18px) saturate(145%);',
      '  box-shadow: inset 0 1px 0 var(--wm-specular, rgba(255,248,232,0.12)), 0 8px 24px rgba(0,0,0,0.2);',
      '  color: var(--wm-ink-primary, #f7f3eb);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 11.8px;',
      '  line-height: 1.4;',
      '  transition: padding 180ms ease, border-color 160ms ease;',
      '}',
      '#wmi-card.is-collapsed { padding: 8px 11px; }',
      '#wmi-card * { box-sizing: border-box; }',
      '#wmi-card button:focus-visible, #wmi-card a:focus-visible { outline: 2px solid var(--wm-accent-gold, #e5c176); outline-offset: 2px; border-radius: 6px; }',
      '.wmi-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }',
      '.wmi-head-toggle { appearance: none; border: 0; background: transparent; padding: 2px 3px; margin: -2px -3px; border-radius: 7px; display: inline-flex; align-items: center; gap: 5px; min-width: 0; cursor: pointer; text-align: left; color: inherit; font-family: inherit; transition: background 130ms ease, opacity 130ms ease; }',
      '.wmi-head-toggle:hover { background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 10%, transparent); }',
      '.wmi-caret { display: inline-block; width: 11px; text-align: center; font-size: 10px; line-height: 1; color: var(--wm-accent-gold, #e5c176); transition: transform 180ms ease; }',
      '#wmi-card.is-collapsed .wmi-caret { transform: rotate(-90deg); }',
      '.wmi-collapsible { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease; opacity: 1; }',
      '.wmi-collapsible-inner { min-height: 0; overflow: hidden; padding-top: 7px; }',
      '#wmi-card.is-collapsed .wmi-collapsible { grid-template-rows: 0fr; opacity: 0; pointer-events: none; }',
      '#wmi-card.is-collapsed .wmi-collapsible-inner { padding-top: 0; }',
      '.wmi-title-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; }',
      '.wmi-title { font-size: 10.5px; font-weight: 700; letter-spacing: 0.085em; text-transform: uppercase; color: var(--wm-accent-gold, #e5c176); white-space: nowrap; }',
      '.wmi-indexed { font-family: var(--font-mono, "JetBrains Mono", monospace); font-size: 9px; font-weight: 600; font-variant-numeric: tabular-nums; padding: 1.5px 6px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--wm-accent-gold, #e5c176) 35%, transparent); background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 11%, transparent); color: var(--wm-accent-gold, #e5c176); white-space: nowrap; }',
      '.wmi-pid-pill { font-family: var(--font-mono, "JetBrains Mono", monospace); font-size: 9px; font-variant-numeric: tabular-nums; color: var(--wm-ink-muted, #a69f96); white-space: nowrap; }',
      '.wmi-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; padding: 2.5px; border-radius: 9px; background: color-mix(in srgb, var(--wm-ink-primary, #fff) 5%, transparent); border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.12)) 70%, transparent); margin-bottom: 7px; }',
      '.wmi-tab { appearance: none; border: 0; background: transparent; color: var(--wm-ink-secondary, #c4bdb4); font-family: inherit; font-size: 9.8px; font-weight: 600; padding: 4.5px 2px; border-radius: 6.5px; cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums; transition: background 140ms ease, color 140ms ease; }',
      '.wmi-tab:hover { color: var(--wm-ink-primary, #f7f3eb); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 6%, transparent); }',
      '.wmi-tab.is-active { background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 18%, var(--wm-card-bg, #191922)); color: var(--wm-accent-gold, #e5c176); box-shadow: inset 0 1px 0 var(--wm-specular, rgba(255,255,255,0.14)), 0 1px 4px rgba(0,0,0,0.2); }',
      '.wmi-body { max-height: 390px; overflow-y: auto; padding-right: 3px; display: flex; flex-direction: column; gap: 6.5px; scrollbar-width: thin; }',
      '.wmi-body::-webkit-scrollbar { width: 5px; }',
      '.wmi-body::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--wm-ink-muted, #888) 38%, transparent); border-radius: 99px; }',
      '.wmi-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }',
      '.wmi-kpi { padding: 5px 5px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.12)) 75%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 3%, transparent); text-align: center; }',
      '.wmi-kpi-val { font-family: var(--font-mono, monospace); font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--wm-ink-primary, #f7f3eb); line-height: 1.2; }',
      '.wmi-kpi-lbl { font-size: 8.5px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--wm-ink-muted, #a69f96); margin-top: 2px; }',
      '.wmi-kpi.is-lock .wmi-kpi-val { color: var(--wm-accent-gold, #e5c176); font-size: 9px; letter-spacing: 0.04em; }',
      '.wmi-kpi.is-open .wmi-kpi-val { color: var(--wm-accent-emerald, #4ade9c); font-size: 9px; letter-spacing: 0.04em; }',
      '.wmi-box { padding: 7px 8px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.1)) 80%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 3%, transparent); display: flex; flex-direction: column; gap: 4.5px; }',
      '.wmi-box-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }',
      '.wmi-box-kicker { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--wm-ink-muted, #a69f96); }',
      '.wmi-text { margin: 0; font-size: 11.2px; color: var(--wm-ink-secondary, #d1cbc0); line-height: 1.44; }',
      '.wmi-text.is-strong { color: var(--wm-ink-primary, #f7f3eb); }',
      '.wmi-badge { display: inline-flex; align-items: center; gap: 3px; font-family: var(--font-mono, monospace); font-size: 9px; font-weight: 700; letter-spacing: 0.04em; padding: 2px 6px; border-radius: 999px; border: 1px solid transparent; white-space: nowrap; font-variant-numeric: tabular-nums; }',
      '.wmi-badge.is-keep { color: #34d399; background: rgba(16,185,129,0.13); border-color: rgba(16,185,129,0.34); }',
      '.wmi-badge.is-tighten { color: #fbbf24; background: rgba(245,158,11,0.14); border-color: rgba(245,158,11,0.36); }',
      '.wmi-badge.is-severe { color: #fb7185; background: rgba(244,63,94,0.15); border-color: rgba(244,63,94,0.38); }',
      '.wmi-badge.is-neutral { color: var(--wm-ink-secondary, #c4bdb4); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 7%, transparent); border-color: color-mix(in srgb, var(--wm-ink-primary, #fff) 14%, transparent); }',
      '.wmi-badge.is-gold { color: var(--wm-accent-gold, #e5c176); background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 13%, transparent); border-color: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 35%, transparent); }',
      '.wmi-badge.is-sky { color: #7dd3fc; background: rgba(56,189,248,0.13); border-color: rgba(56,189,248,0.34); }',
      '.wmi-badge.is-violet { color: #c4b5fd; background: rgba(167,139,250,0.14); border-color: rgba(167,139,250,0.34); }',
      '.wmi-pills { display: flex; flex-wrap: wrap; gap: 4px; }',
      '.wmi-flaw { font-family: var(--font-mono, monospace); font-size: 8.5px; font-weight: 600; padding: 2px 6px; border-radius: 5px; background: rgba(244,63,94,0.11); border: 1px solid rgba(244,63,94,0.28); color: #fda4af; }',
      '.wmi-flaw.is-gold { background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 14%, transparent); border-color: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 36%, transparent); color: var(--wm-accent-gold, #e5c176); }',
      '.wmi-action-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 2px; }',
      '.wmi-btn { appearance: none; border: 1px solid color-mix(in srgb, var(--wm-accent-gold, #e5c176) 40%, transparent); background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 14%, transparent); color: var(--wm-accent-gold, #e5c176); font-family: inherit; font-size: 10px; font-weight: 700; padding: 4px 8px; border-radius: 7px; cursor: pointer; transition: filter 130ms ease, transform 120ms ease, background 130ms ease; white-space: nowrap; }',
      '.wmi-btn:hover { filter: brightness(1.12); transform: translateY(-1px); }',
      '.wmi-btn.is-ghost { border-color: color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.18)) 95%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 5%, transparent); color: var(--wm-ink-secondary, #c4bdb4); font-weight: 600; }',
      '.wmi-btn.is-ghost:hover { color: var(--wm-ink-primary, #f7f3eb); }',
      '.wmi-btn.is-toggle.is-on { background: color-mix(in srgb, var(--wm-accent-emerald, #4ade9c) 16%, transparent); border-color: color-mix(in srgb, var(--wm-accent-emerald, #4ade9c) 45%, transparent); color: var(--wm-accent-emerald, #4ade9c); }',
      '.wmi-mini-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }',
      '.wmi-mini-stat { padding: 5px 2px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.1)) 75%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 3%, transparent); text-align: center; }',
      '.wmi-mini-stat b { display: block; font-family: var(--font-mono, monospace); font-size: 11px; font-variant-numeric: tabular-nums; color: var(--wm-ink-primary, #f7f3eb); }',
      '.wmi-mini-stat span { display: block; font-size: 8px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--wm-ink-muted, #a69f96); }',
      '.wmi-chip-list { display: flex; flex-direction: column; gap: 4px; }',
      '.wmi-link-chip { display: flex; flex-direction: column; gap: 2px; width: 100%; text-align: left; padding: 6px 8px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.12)) 80%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 3.5%, transparent); color: var(--wm-ink-primary, #f7f3eb); font-family: inherit; cursor: pointer; transition: border-color 130ms ease, background 130ms ease; }',
      '.wmi-link-chip:hover { border-color: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 55%, transparent); background: color-mix(in srgb, var(--wm-accent-gold, #e5c176) 8%, transparent); }',
      '.wmi-link-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-family: var(--font-mono, monospace); font-size: 9.5px; font-weight: 700; color: var(--wm-accent-gold, #e5c176); }',
      '.wmi-link-sec { color: var(--wm-ink-muted, #a69f96); font-weight: 600; }',
      '.wmi-link-con { color: #7dd3fc; font-family: var(--font-sans, sans-serif); font-size: 9.5px; font-weight: 600; }',
      '.wmi-link-snip { font-size: 10.2px; color: var(--wm-ink-secondary, #c4bdb4); line-height: 1.32; }',
      '.wmi-tag-chip { appearance: none; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.15)) 90%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 5%, transparent); color: var(--wm-ink-primary, #f7f3eb); font-family: inherit; font-size: 9.8px; font-weight: 600; padding: 3px 7px; border-radius: 999px; cursor: pointer; }',
      '.wmi-tag-chip:hover { border-color: var(--wm-accent-gold, #e5c176); color: var(--wm-accent-gold, #e5c176); }',
      '.wmi-tag-chip.is-intro { border-color: rgba(56,189,248,0.42); color: #7dd3fc; background: rgba(56,189,248,0.09); }',
      '.wmi-tag-chip.is-contrast { border-color: rgba(244,63,94,0.36); color: #fda4af; background: rgba(244,63,94,0.08); }',
      '.wmi-tag-chip.is-thinker { border-color: rgba(167,139,250,0.38); color: #c4b5fd; background: rgba(167,139,250,0.09); }',
      '.wmi-dossier { padding: 8px 9px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.14)) 85%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 3%, transparent); display: flex; flex-direction: column; gap: 5px; }',
      '.wmi-dossier.is-critic { border-left: 3px solid #fb7185; }',
      '.wmi-dossier.is-ruling { border-left: 3px solid var(--wm-accent-gold, #e5c176); }',
      '.wmi-dossier.is-novelty { border-left: 3px solid #7dd3fc; }',
      '.wmi-dossier-title { font-size: 11px; font-weight: 700; color: var(--wm-ink-primary, #f7f3eb); line-height: 1.32; }',
      '.wmi-dossier-meta { font-family: var(--font-mono, monospace); font-size: 8.8px; color: var(--wm-ink-muted, #a69f96); }',
      '.wmi-subnote { padding: 5px 7px; border-radius: 7px; background: color-mix(in srgb, var(--wm-ink-primary, #fff) 4%, transparent); font-size: 10.2px; color: var(--wm-ink-secondary, #c4bdb4); line-height: 1.38; }',
      '.wmi-subnote b { color: var(--wm-ink-primary, #f7f3eb); }',
      '.wmi-ext { padding: 8px 9px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.12)) 82%, transparent); background: color-mix(in srgb, var(--wm-ink-primary, #fff) 3%, transparent); display: flex; flex-direction: column; gap: 4px; }',
      '.wmi-ext-work { font-size: 10.8px; font-weight: 700; color: var(--wm-ink-primary, #f7f3eb); line-height: 1.32; }',
      '.wmi-ext-link { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-mono, monospace); font-size: 9.2px; font-weight: 600; color: #7dd3fc; text-decoration: none; }',
      '.wmi-ext-link:hover { text-decoration: underline; }',
      '.wmi-empty { padding: 10px; border-radius: 9px; border: 1px dashed color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.18)) 90%, transparent); font-size: 10.6px; color: var(--wm-ink-muted, #a69f96); text-align: center; }',
      '.wmi-divider { font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--wm-ink-muted, #a69f96); padding: 4px 2px 0; display: flex; justify-content: space-between; align-items: center; }',
      '.wmi-foot { margin-top: 6px; padding-top: 6px; border-top: 1px solid color-mix(in srgb, var(--wm-card-border, rgba(255,255,255,0.12)) 70%, transparent); font-family: var(--font-mono, monospace); font-size: 8.5px; color: var(--wm-ink-muted, #a69f96); display: flex; flex-wrap: wrap; gap: 4px 8px; justify-content: space-between; font-variant-numeric: tabular-nums; }',
      '.wmi-toast { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%) translateY(14px); padding: 7px 13px; border-radius: 999px; background: rgba(15,17,24,0.94); border: 1px solid rgba(229,193,118,0.42); color: #f7f3eb; font-family: var(--font-sans, system-ui, sans-serif); font-size: 11.5px; font-weight: 600; opacity: 0; pointer-events: none; transition: opacity 160ms ease, transform 160ms ease; z-index: 2147483000; box-shadow: 0 10px 30px rgba(0,0,0,0.4); }',
      '.wmi-toast.is-visible { opacity: 1; transform: translateX(-50%) translateY(0); }',
      '@keyframes wmiFlash { 0% { box-shadow: 0 0 0 3px rgba(229,193,118,0.55); } 100% { box-shadow: 0 0 0 0 rgba(229,193,118,0); } }',
      '.wmi-flash { animation: wmiFlash 900ms ease-out; }',
      /* Parchment AAA contrast overrides */
      'html[data-theme="parchment"] #wmi-card { background: rgba(252,248,240,0.97); border-color: rgba(120,86,32,0.24); box-shadow: inset 0 1px 0 rgba(255,255,255,0.88), 0 6px 20px rgba(28,25,23,0.1); }',
      'html[data-theme="parchment"] #wmi-card .wmi-title, html[data-theme="parchment"] #wmi-card .wmi-caret { color: #7a5210; }',
      'html[data-theme="parchment"] #wmi-card .wmi-tab { color: #574c3d; }',
      'html[data-theme="parchment"] #wmi-card .wmi-tab.is-active { color: #5d3d08; background: rgba(180,130,38,0.16); }',
      'html[data-theme="parchment"] #wmi-card .wmi-badge.is-keep { color: #094f3a; background: rgba(12,98,72,0.11); border-color: rgba(12,98,72,0.34); }',
      'html[data-theme="parchment"] #wmi-card .wmi-badge.is-tighten { color: #7c4308; background: rgba(180,83,9,0.12); border-color: rgba(180,83,9,0.36); }',
      'html[data-theme="parchment"] #wmi-card .wmi-badge.is-severe { color: #821712; background: rgba(152,30,24,0.11); border-color: rgba(152,30,24,0.36); }',
      'html[data-theme="parchment"] #wmi-card .wmi-badge.is-sky, html[data-theme="parchment"] #wmi-card .wmi-link-con, html[data-theme="parchment"] #wmi-card .wmi-ext-link, html[data-theme="parchment"] #wmi-card .wmi-tag-chip.is-intro { color: #075985; }',
      'html[data-theme="parchment"] #wmi-card .wmi-badge.is-violet, html[data-theme="parchment"] #wmi-card .wmi-tag-chip.is-thinker { color: #5b21b6; }',
      'html[data-theme="parchment"] #wmi-card .wmi-flaw, html[data-theme="parchment"] #wmi-card .wmi-tag-chip.is-contrast { color: #821712; background: rgba(152,30,24,0.09); border-color: rgba(152,30,24,0.32); }',
      'html[data-theme="parchment"] #wmi-card .wmi-dossier.is-critic { border-left-color: #981e18; }',
      'html[data-theme="parchment"] #wmi-card .wmi-dossier.is-novelty { border-left-color: #0369a1; }',
      /* Midnight refinements */
      'html[data-theme="midnight"] #wmi-card { background: rgba(12,21,40,0.94); border-color: rgba(56,189,248,0.26); box-shadow: inset 0 1px 0 rgba(186,230,253,0.12), 0 8px 26px rgba(2,6,23,0.42); }',
      'html[data-theme="midnight"] #wmi-card .wmi-indexed { border-color: rgba(56,189,248,0.4); background: rgba(56,189,248,0.13); color: #bae6fd; }',
      'html[data-theme="midnight"] #wmi-card .wmi-tab { color: #b6c6df; }',
      'html[data-theme="midnight"] #wmi-card .wmi-tab.is-active { color: #f6d893; background: rgba(229,193,118,0.16); }'
    ].join('\n');

    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    (doc.head || doc.documentElement).appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /*  Render helpers                                                            */
  /* -------------------------------------------------------------------------- */
  function verdictTone(verdict, harsh) {
    var v = String(verdict || '').toUpperCase();
    if (v.indexOf('KEEP') !== -1 || v === 'VERIFIED' || v === 'NOVEL' || v.indexOf('VALIDATED') !== -1 || v.indexOf('LOCKED') !== -1 || v.indexOf('RESOLVED') !== -1) return 'is-keep';
    if (v.indexOf('HOLE') !== -1 || v.indexOf('CRINGE') !== -1 || v.indexOf('COWARD') !== -1 || v.indexOf('CONTRADICT') !== -1 || v.indexOf('FATAL') !== -1 || v.indexOf('KILL') !== -1 || v.indexOf('FALSIF') !== -1 || v.indexOf('EXISTENTIAL') !== -1) return 'is-severe';
    if (v.indexOf('TIGHTEN') !== -1 || v.indexOf('PARTIAL') !== -1 || v.indexOf('REBRAND') !== -1 || v.indexOf('UPGRADE') !== -1 || v.indexOf('RISK') !== -1 || v.indexOf('PATCH') !== -1 || harsh >= 40) return 'is-tighten';
    return 'is-neutral';
  }

  function relationTone(rel) {
    var r = String(rel || '').toUpperCase();
    if (r.indexOf('CONTRADICT') !== -1 || r.indexOf('CHALLENGE') !== -1 || r.indexOf('CRITIC') !== -1) return 'is-severe';
    if (r.indexOf('CONFIRM') !== -1) return 'is-keep';
    if (r.indexOf('DEEPEN') !== -1) return 'is-sky';
    if (r.indexOf('RULING') !== -1 || r.indexOf('PRECEDE') !== -1) return 'is-gold';
    return 'is-violet';
  }

  function renderSummaryTab(info) {
    var out = [];
    var rankStr = info.rank ? ('Rk ' + info.rank + '/10') : 'Rk —';
    var compStr = info.compositeScore ? String(info.compositeScore) : '—';
    var degStr = '\u2191' + info.inDegree + ' \u00b7 \u2193' + info.outDegree;
    var lockCls = info.voiceLocked ? 'is-lock' : 'is-open';
    var lockTxt = info.voiceLocked ? 'LOCKED' : 'EDITABLE';

    out.push(
      '<div class="wmi-strip">' +
        '<div class="wmi-kpi"><div class="wmi-kpi-val">' + esc(rankStr) + '</div><div class="wmi-kpi-lbl">Load-Bear</div></div>' +
        '<div class="wmi-kpi"><div class="wmi-kpi-val">' + esc(compStr) + '</div><div class="wmi-kpi-lbl">Composite</div></div>' +
        '<div class="wmi-kpi"><div class="wmi-kpi-val">' + esc(degStr) + '</div><div class="wmi-kpi-lbl">Degree</div></div>' +
        '<div class="wmi-kpi ' + lockCls + '"><div class="wmi-kpi-val">' + esc(lockTxt) + '</div><div class="wmi-kpi-lbl">Voice</div></div>' +
      '</div>'
    );

    if (info.section_title || info.subheading || info.zoneNotes.length) {
      var zSnip = info.zoneNotes.length ? trimText(info.zoneNotes[0], 175) : '';
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">' + esc(info.section || 'SEC') + (info.zone ? ' · ' + esc(info.zone.replace('_', ' ')) : '') + '</span>' +
            (info.role ? '<span class="wmi-badge is-neutral">' + esc(info.role) + '</span>' : '') +
          '</div>' +
          (info.subheading ? '<div class="wmi-text is-strong">' + esc(info.subheading) + '</div>' : '') +
          (zSnip ? '<div class="wmi-text">' + esc(zSnip) + '</div>' : '') +
        '</div>'
      );
    }

    // Blunt Editorial Verdict
    if (info.verdict || info.bluntVerdict) {
      var flawHtml = '';
      if (info.flawTags.length) {
        var fBuf = [];
        for (var fi = 0; fi < info.flawTags.length; fi++) {
          var ft = info.flawTags[fi];
          fBuf.push('<span class="wmi-flaw' + (ft === 'VOICE_GOLD' ? ' is-gold' : '') + '">' + esc(ft) + '</span>');
        }
        flawHtml = '<div class="wmi-pills">' + fBuf.join('') + '</div>';
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">Editorial Verdict</span>' +
            '<div class="wmi-pills">' +
              (info.verdict ? '<span class="wmi-badge ' + verdictTone(info.verdict, info.harshScore) + '">' + esc(info.verdict) + '</span>' : '') +
              '<span class="wmi-badge is-neutral" title="Harshness score (0-100)">H:' + esc(info.harshScore) + '</span>' +
            '</div>' +
          '</div>' +
          (info.bluntVerdict ? '<p class="wmi-text is-strong">' + esc(info.bluntVerdict) + '</p>' : '') +
          flawHtml +
        '</div>'
      );
    }

    // Surgical Action Recommendation
    if (info.surgicalAction) {
      var actHint = inferSuggestedAction(info.surgicalAction, info.voiceLocked);
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">Surgical Action</span>' +
            '<span class="wmi-badge is-gold">' + esc(actHint) + '</span>' +
          '</div>' +
          '<p class="wmi-text">' + esc(info.surgicalAction) + '</p>' +
          '<div class="wmi-action-row">' +
            '<button type="button" class="wmi-btn" data-wmi-send="surgical">Send to Composer \u2192</button>' +
            '<button type="button" class="wmi-btn is-ghost" data-wmi-tab-jump="outside">Outside (' + info.counts.outsideDirect + (info.counts.outsideNearby ? '+' + info.counts.outsideNearby : '') + ')</button>' +
            '<button type="button" class="wmi-btn is-ghost" data-wmi-tab-jump="critics">Critics (' + info.counts.criticsDirect + ')</button>' +
          '</div>' +
        '</div>'
      );
    }

    // Structural Seams / Triage Proposals
    if (info.triage.length) {
      var tBuf = [];
      var tLimit = Math.min(info.triage.length, 3);
      for (var ti = 0; ti < tLimit; ti++) {
        var th = info.triage[ti];
        var item = th.item;
        tBuf.push(
          '<div class="wmi-subnote">' +
            '<div class="wmi-box-head" style="margin-bottom:3px">' +
              '<b>' + esc(item.id || 'SEAM') + ' · ' + esc(item.kind || 'Triage') + '</b>' +
              '<span class="wmi-badge ' + (th.match === 'DIRECT' ? 'is-severe' : 'is-tighten') + '">' + esc(th.match) + '</span>' +
            '</div>' +
            '<div><b>' + esc(item.title || '') + '</b></div>' +
            (item.diag ? '<div style="margin-top:2px">' + esc(trimText(item.diag, 220)) + '</div>' : '') +
          '</div>'
        );
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">Structural Seams / Proposals</span>' +
            '<span class="wmi-badge is-tighten">' + info.triage.length + '</span>' +
          '</div>' +
          tBuf.join('') +
        '</div>'
      );
    }

    return out.join('');
  }

  function renderLinksTab(info) {
    var out = [];
    var totalConcepts = info.conceptsIntroduced.length + info.conceptsReferenced.length;

    out.push(
      '<div class="wmi-mini-grid">' +
        '<div class="wmi-mini-stat"><b>' + info.upstream.length + '</b><span>Up</span></div>' +
        '<div class="wmi-mini-stat"><b>' + info.downstream.length + '</b><span>Down</span></div>' +
        '<div class="wmi-mini-stat"><b>' + info.foreshadows.length + '</b><span>Arcs</span></div>' +
        '<div class="wmi-mini-stat"><b>' + totalConcepts + '</b><span>Concepts</span></div>' +
        '<div class="wmi-mini-stat"><b>' + info.contrasts.length + '</b><span>Contrast</span></div>' +
      '</div>'
    );

    out.push(
      '<div class="wmi-action-row">' +
        '<button type="button" class="wmi-btn" data-wmi-open="graph">Open in Graph</button>' +
        '<button type="button" class="wmi-btn is-ghost" data-wmi-open="xray">Open Para X-Ray</button>' +
      '</div>'
    );

    // Concepts Introduced & Referenced
    if (totalConcepts) {
      var cChips = [];
      for (var ii = 0; ii < info.conceptsIntroduced.length; ii++) {
        var ci = info.conceptsIntroduced[ii];
        cChips.push('<button type="button" class="wmi-tag-chip is-intro" data-wmi-model="' + esc(ci) + '" title="Introduced here · Open Mental Model">\u2605 ' + esc(ci) + '</button>');
      }
      for (var ri = 0; ri < info.conceptsReferenced.length; ri++) {
        var cr = info.conceptsReferenced[ri];
        cChips.push('<button type="button" class="wmi-tag-chip" data-wmi-model="' + esc(cr) + '" title="Referenced · Open Mental Model">' + esc(cr) + '</button>');
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-kicker">Concepts (\u2605 Introduced · Referenced)</div>' +
          '<div class="wmi-pills">' + cChips.join('') + '</div>' +
        '</div>'
      );
    }

    // Dialectic Contrasts
    if (info.contrasts.length) {
      var kChips = [];
      for (var ki = 0; ki < Math.min(info.contrasts.length, 10); ki++) {
        var ct = info.contrasts[ki];
        kChips.push('<button type="button" class="wmi-tag-chip is-contrast" data-wmi-model="' + esc(ct.against) + '">' + esc(ct.from) + ' \u2194 ' + esc(ct.against) + '</button>');
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-kicker">Dialectic Contrasts</div>' +
          '<div class="wmi-pills">' + kChips.join('') + '</div>' +
        '</div>'
      );
    }

    // Thinkers
    if (info.thinkers.length) {
      var thChips = [];
      for (var thi = 0; thi < info.thinkers.length; thi++) {
        var tk = info.thinkers[thi];
        thChips.push('<span class="wmi-tag-chip is-thinker" title="' + esc((tk.discipline || '') + (tk.stance ? ' · ' + tk.stance : '')) + '">' + esc(tk.name) + (tk.mentions ? ' (' + tk.mentions + ')' : '') + '</span>');
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-kicker">Thinkers Mentioned</div>' +
          '<div class="wmi-pills">' + thChips.join('') + '</div>' +
        '</div>'
      );
    }

    // Upstream Prerequisites
    if (info.upstream.length) {
      var uLimit = state.showAllUp ? info.upstream.length : Math.min(info.upstream.length, 6);
      var uBuf = [];
      for (var ui = 0; ui < uLimit; ui++) {
        var up = info.upstream[ui];
        uBuf.push(
          '<button type="button" class="wmi-link-chip" data-wmi-jump="' + esc(up.p_id) + '" title="Jump inside Work Mode">' +
            '<span class="wmi-link-top">\u2191 ' + esc(shortPid(up.p_id)) + '<span class="wmi-link-sec">' + esc(up.section || '') + '</span>' + (up.concept ? '<span class="wmi-link-con">' + esc(up.concept) + '</span>' : '') + '</span>' +
            (up.snippet ? '<span class="wmi-link-snip">' + esc(up.snippet) + '</span>' : '') +
          '</button>'
        );
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">Upstream Prerequisites</span>' +
            '<span class="wmi-badge is-neutral">' + info.upstream.length + '</span>' +
          '</div>' +
          '<div class="wmi-chip-list">' + uBuf.join('') + '</div>' +
          (info.upstream.length > 6 ? '<button type="button" class="wmi-btn is-ghost" data-wmi-toggle="up">' + (state.showAllUp ? 'Show fewer' : 'Show all ' + info.upstream.length) + '</button>' : '') +
        '</div>'
      );
    }

    // Downstream Blast Radius
    if (info.downstream.length) {
      var dLimit = state.showAllDown ? info.downstream.length : Math.min(info.downstream.length, 6);
      var dBuf = [];
      for (var dni = 0; dni < dLimit; dni++) {
        var dn = info.downstream[dni];
        dBuf.push(
          '<button type="button" class="wmi-link-chip" data-wmi-jump="' + esc(dn.p_id) + '" title="Jump inside Work Mode">' +
            '<span class="wmi-link-top">\u2193 ' + esc(shortPid(dn.p_id)) + '<span class="wmi-link-sec">' + esc(dn.section || '') + '</span>' + (dn.concept ? '<span class="wmi-link-con">' + esc(dn.concept) + '</span>' : '') + '</span>' +
            (dn.snippet ? '<span class="wmi-link-snip">' + esc(dn.snippet) + '</span>' : '') +
          '</button>'
        );
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">Downstream Blast Radius</span>' +
            '<span class="wmi-badge ' + (info.downstream.length >= 15 ? 'is-severe' : 'is-gold') + '">' + info.downstream.length + ' break if altered</span>' +
          '</div>' +
          '<div class="wmi-chip-list">' + dBuf.join('') + '</div>' +
          (info.downstream.length > 6 ? '<button type="button" class="wmi-btn is-ghost" data-wmi-toggle="down">' + (state.showAllDown ? 'Show fewer' : 'Show all ' + info.downstream.length) + '</button>' : '') +
        '</div>'
      );
    }

    // Foreshadows / Payoffs
    if (info.foreshadows.length) {
      var fBuf = [];
      for (var foi = 0; foi < info.foreshadows.length; foi++) {
        var fs = info.foreshadows[foi];
        fBuf.push(
          '<button type="button" class="wmi-link-chip" data-wmi-jump="' + esc(fs.p_id) + '">' +
            '<span class="wmi-link-top">' + (fs.direction === 'out' ? '\u21d2 Sets up' : '\u21d0 Payoff from') + ' ' + esc(shortPid(fs.p_id)) + '<span class="wmi-link-sec">' + esc(fs.section || '') + '</span>' + (fs.concept ? '<span class="wmi-link-con">' + esc(fs.concept) + '</span>' : '') + '</span>' +
            (fs.snippet ? '<span class="wmi-link-snip">' + esc(fs.snippet) + '</span>' : '') +
          '</button>'
        );
      }
      out.push(
        '<div class="wmi-box">' +
          '<div class="wmi-box-head">' +
            '<span class="wmi-box-kicker">Foreshadows / Payoffs</span>' +
            '<span class="wmi-badge is-violet">' + info.foreshadows.length + '</span>' +
          '</div>' +
          '<div class="wmi-chip-list">' + fBuf.join('') + '</div>' +
        '</div>'
      );
    }

    if (!info.upstream.length && !info.downstream.length && !info.foreshadows.length && !totalConcepts) {
      out.push('<div class="wmi-empty">No direct graph edges recorded for this paragraph.</div>');
    }

    return out.join('');
  }

  function renderDossierCard(d) {
    var kindCls = d.kind === 'CRITIC_CARD' ? 'is-critic' : (d.kind === 'BOARDROOM_RULING' ? 'is-ruling' : 'is-novelty');
    var kindLbl = d.kind === 'CRITIC_CARD' ? 'CRITIC' : (d.kind === 'BOARDROOM_RULING' ? ('RULING' + (d.round ? ' ' + d.round : '')) : 'NOVELTY');
    var pl = d.payload || {};
    var expanded = !!state.expandedDossiers[d.id];
    var scoreBadge = '';
    if (d.kind === 'NOVELTY_SCORE' && pl.overlap && pl.overlap.total_pct != null) {
      scoreBadge = '<span class="wmi-badge is-sky">' + esc(pl.overlap.total_pct) + '% mashup</span>';
    } else if (d.score) {
      scoreBadge = '<span class="wmi-badge ' + verdictTone(d.verdict, d.score) + '">' + esc(d.score) + '</span>';
    }

    var extra = '';
    if (expanded) {
      var details = [];
      if (pl.closest_prior_art) details.push('<div class="wmi-subnote"><b>Prior art:</b> ' + esc(pl.closest_prior_art) + '</div>');
      if (pl.exact_delta) details.push('<div class="wmi-subnote"><b>Delta:</b> ' + esc(pl.exact_delta) + '</div>');
      if (pl.critic_steelman) details.push('<div class="wmi-subnote"><b>Critic steelman:</b> ' + esc(pl.critic_steelman) + '</div>');
      if (pl.manuscript_steelman) details.push('<div class="wmi-subnote"><b>Manuscript steelman:</b> ' + esc(pl.manuscript_steelman) + '</div>');
      if (pl.falsifier) details.push('<div class="wmi-subnote"><b>Falsifier:</b> ' + esc(pl.falsifier) + '</div>');
      if (pl.resolution_path) details.push('<div class="wmi-subnote"><b>Resolution:</b> ' + esc(pl.resolution_path) + '</div>');
      if (pl.upgrade_path) details.push('<div class="wmi-subnote"><b>Upgrade path:</b> ' + esc(pl.upgrade_path) + '</div>');
      if (d.urls.length) {
        var uLinks = [];
        for (var u = 0; u < d.urls.length; u++) {
          uLinks.push('<a class="wmi-ext-link" href="' + esc(d.urls[u]) + '" target="_blank" rel="noopener noreferrer">\u2197 ' + esc(urlLabel(d.urls[u])) + '</a>');
        }
        details.push('<div class="wmi-pills">' + uLinks.join(' ') + '</div>');
      }
      extra = details.join('');
    }

    var matchCls = d.match.indexOf('DIRECT') === 0 ? 'is-gold' : (d.match === 'CONCEPT' ? 'is-sky' : 'is-neutral');
    return (
      '<div class="wmi-dossier ' + kindCls + '">' +
        '<div class="wmi-box-head">' +
          '<div class="wmi-pills">' +
            '<span class="wmi-badge ' + (d.kind === 'CRITIC_CARD' ? 'is-severe' : (d.kind === 'BOARDROOM_RULING' ? 'is-gold' : 'is-sky')) + '">' + esc(kindLbl) + '</span>' +
            (d.verdict ? '<span class="wmi-badge ' + verdictTone(d.verdict, d.score) + '">' + esc(d.verdict) + '</span>' : '') +
            scoreBadge +
          '</div>' +
          '<span class="wmi-badge ' + matchCls + '">' + esc(d.match) + '</span>' +
        '</div>' +
        '<div class="wmi-dossier-title">' + esc(d.title) + '</div>' +
        '<div class="wmi-dossier-meta">' + esc(d.id) + (d.section ? ' · ' + esc(d.section) : '') + (d.matchedTerm && d.match === 'CONCEPT' ? ' · via ' + esc(d.matchedTerm) : '') + '</div>' +
        (d.summary ? '<p class="wmi-text">' + esc(expanded ? d.summary : trimText(d.summary, 185)) + '</p>' : '') +
        extra +
        '<div class="wmi-action-row">' +
          '<button type="button" class="wmi-btn" data-wmi-send-dossier="' + esc(d.id) + '">Send to Composer \u2192</button>' +
          '<button type="button" class="wmi-btn is-ghost" data-wmi-open="tab7" data-wmi-intel-id="' + esc(d.id) + '">Open in Tab 7</button>' +
          '<button type="button" class="wmi-btn is-ghost" data-wmi-expand="' + esc(d.id) + '">' + (expanded ? 'Less' : 'Details') + '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function renderCriticsTab(info) {
    var out = [];
    if (info.directDossiers.length) {
      out.push('<div class="wmi-divider"><span>Direct &amp; Concept Matches</span><span>' + info.directDossiers.length + '</span></div>');
      for (var i = 0; i < info.directDossiers.length; i++) out.push(renderDossierCard(info.directDossiers[i]));
    } else {
      out.push('<div class="wmi-empty">No direct P-ID, L-ID, or concept-matched dossiers for this paragraph.</div>');
    }

    if (info.sectionDossiers.length) {
      out.push(
        '<div class="wmi-action-row" style="justify-content:space-between;margin-top:2px">' +
          '<span class="wmi-divider" style="padding:0">Section Rulings &amp; Audits (' + esc(info.section) + ')</span>' +
          '<button type="button" class="wmi-btn is-ghost is-toggle' + (state.showSectionCritics ? ' is-on' : '') + '" data-wmi-toggle="secCritics">' + (state.showSectionCritics ? 'Hide' : 'Show') + ' (' + info.sectionDossiers.length + ')</button>' +
        '</div>'
      );
      if (state.showSectionCritics) {
        var lim = Math.min(info.sectionDossiers.length, 10);
        for (var si = 0; si < lim; si++) out.push(renderDossierCard(info.sectionDossiers[si]));
        if (info.sectionDossiers.length > lim) {
          out.push('<div class="wmi-empty">Showing top ' + lim + ' of ' + info.sectionDossiers.length + ' section dossiers — open Tab 7 for the full boardroom log.</div>');
        }
      }
    }
    return out.join('');
  }

  function renderExtCard(ec) {
    var scopeCls = ec.scope === 'DIRECT' ? 'is-gold' : (ec.scope === 'DOSSIER' ? 'is-violet' : (ec.scope === 'CONCEPT' ? 'is-sky' : 'is-neutral'));
    var scopeTxt = ec.scope === 'DIRECT' ? 'DIRECT' : (ec.scope === 'DOSSIER' ? 'DOSSIER' : (ec.scope === 'CONCEPT' ? ('CONCEPT: ' + ec.concept) : ('SECTION ' + (ec.sourceSection || ''))));
    return (
      '<div class="wmi-ext">' +
        '<div class="wmi-box-head">' +
          '<span class="wmi-badge ' + relationTone(ec.relation) + '">' + esc(ec.relation) + '</span>' +
          '<span class="wmi-badge ' + scopeCls + '">' + esc(scopeTxt) + '</span>' +
        '</div>' +
        '<div class="wmi-ext-work">' + esc(ec.work) + '</div>' +
        (ec.note ? '<div class="wmi-text">' + esc(ec.note) + '</div>' : '') +
        '<div class="wmi-action-row" style="justify-content:space-between">' +
          (ec.url
            ? '<a class="wmi-ext-link" href="' + esc(ec.url) + '" target="_blank" rel="noopener noreferrer">\u2197 ' + esc(urlLabel(ec.url)) + '</a>'
            : '<span class="wmi-dossier-meta">No URL stored</span>') +
          (ec.sourcePid && ec.scope !== 'DIRECT' && ec.scope !== 'DOSSIER'
            ? '<button type="button" class="wmi-btn is-ghost" data-wmi-jump="' + esc(ec.sourcePid) + '">' + esc(shortPid(ec.sourcePid)) + '</button>'
            : '') +
        '</div>' +
      '</div>'
    );
  }

  function renderOutsideTab(info) {
    var out = [];
    if (info.directExt.length) {
      out.push('<div class="wmi-divider"><span>Direct External Connections</span><span>' + info.directExt.length + '</span></div>');
      for (var i = 0; i < info.directExt.length; i++) out.push(renderExtCard(info.directExt[i]));
    } else {
      out.push('<div class="wmi-empty">0 direct external links on this paragraph. Toggle nearby scholarship below to inspect linked refs in ' + esc(info.section || 'this section') + '.</div>');
    }

    if (info.dossierExt.length) {
      out.push('<div class="wmi-divider"><span>Dossier &amp; Boardroom Citations</span><span>' + info.dossierExt.length + '</span></div>');
      for (var di = 0; di < Math.min(info.dossierExt.length, 10); di++) out.push(renderExtCard(info.dossierExt[di]));
    }

    var shouldShowNearby = state.showNearbyOutside || (!info.directExt.length && !info.dossierExt.length && info.nearbyExt.length > 0);
    if (info.nearbyExt.length) {
      out.push(
        '<div class="wmi-action-row" style="justify-content:space-between;margin-top:2px">' +
          '<button type="button" class="wmi-btn is-ghost is-toggle' + (shouldShowNearby ? ' is-on' : '') + '" data-wmi-toggle="nearby">' +
            'Section / Nearby Outside Refs (' + info.nearbyExt.length + ')' +
          '</button>' +
        '</div>'
      );
      if (shouldShowNearby) {
        var lim = Math.min(info.nearbyExt.length, 12);
        for (var ni = 0; ni < lim; ni++) out.push(renderExtCard(info.nearbyExt[ni]));
        if (info.nearbyExt.length > lim) {
          out.push('<div class="wmi-empty">Showing ' + lim + ' of ' + info.nearbyExt.length + ' nearby outside references.</div>');
        }
      }
    }
    return out.join('');
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Mounting & Rendering                                                  */
  /* -------------------------------------------------------------------------- */
  function readActiveFromWm(wm) {
    if (!wm) return { pid: '', lid: '' };
    var pid = '';
    var lid = '';
    var activeParaEl = wm.querySelector('.wm-para.is-active');
    if (activeParaEl) pid = activeParaEl.getAttribute('data-pid') || '';
    if (!pid) {
      var activeLineEl = wm.querySelector('.wm-line.is-active');
      if (activeLineEl) {
        pid = activeLineEl.getAttribute('data-pid') || '';
        lid = activeLineEl.getAttribute('data-lid') || '';
      }
    }
    if (!pid) {
      var chip = wm.querySelector('#wm-target-card .wm-chip-id');
      if (chip) {
        var raw = String(chip.textContent || '').trim();
        var idx = ensureIndex();
        if (idx.paraById[raw]) pid = raw;
        else if (idx.lineToPid[raw]) { pid = idx.lineToPid[raw]; lid = raw; }
      }
    }
    return { pid: pid, lid: lid };
  }

  function ensureCard(wm) {
    if (!wm || !doc) return null;
    var composePanel = wm.querySelector('.wm-rail-panel[data-rail-panel="compose"]');
    if (!composePanel) return null;
    var card = doc.getElementById(CARD_ID);
    if (!card) {
      card = doc.createElement('section');
      card.id = CARD_ID;
      card.setAttribute('aria-label', 'Intel and Connections');
      composePanel.appendChild(card);
    } else if (card.parentNode !== composePanel) {
      composePanel.appendChild(card);
    }
    if (!card.__wmiBound) {
      card.__wmiBound = true;
      card.addEventListener('click', onCardClick);
    }
    return card;
  }

  function renderCard() {
    if (!doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    injectStyles();
    var card = ensureCard(wm);
    if (!card) return;

    var idx = ensureIndex();
    var st = idx.stats;
    var pid = state.activePid;
    if (!pid) {
      var active = readActiveFromWm(wm);
      pid = active.pid;
      state.activePid = active.pid;
      state.activeLid = active.lid;
    }
    var info = pid ? getIntelForPid(pid) : null;

    card.classList.toggle('is-collapsed', !!state.collapsed);

    var headerHtml =
      '<div class="wmi-head">' +
        '<button type="button" class="wmi-head-toggle" data-wmi-toggle="collapse" aria-expanded="' + (!state.collapsed) + '" aria-controls="wmi-collapsible" title="' + (state.collapsed ? 'Expand Intel &amp; Connections' : 'Collapse Intel &amp; Connections') + '">' +
          '<span class="wmi-caret" aria-hidden="true">\u25be</span>' +
          '<span class="wmi-title-wrap">' +
            '<span class="wmi-title">Intel &amp; Connections</span>' +
            '<span class="wmi-indexed" title="Total paragraph verdicts + seed &amp; cloud dossiers indexed">' + fmtNum(st.totalIndexed) + '+ Indexed</span>' +
          '</span>' +
        '</button>' +
        '<span class="wmi-pid-pill">' + esc(pid ? shortPid(pid) : '—') + '</span>' +
      '</div>';

    var linksN = info ? info.counts.links : 0;
    var criticsN = info ? info.counts.criticsDirect : 0;
    var outsideN = info ? info.counts.outsideWithDossier : 0;
    var tabsHtml =
      '<div class="wmi-tabs" role="tablist" aria-label="Intel panels">' +
        '<button type="button" class="wmi-tab' + (state.activeTab === 'summary' ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.activeTab === 'summary') + '" data-wmi-tab="summary">Summary</button>' +
        '<button type="button" class="wmi-tab' + (state.activeTab === 'links' ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.activeTab === 'links') + '" data-wmi-tab="links">Links (' + linksN + ')</button>' +
        '<button type="button" class="wmi-tab' + (state.activeTab === 'critics' ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.activeTab === 'critics') + '" data-wmi-tab="critics">Critics (' + criticsN + ')</button>' +
        '<button type="button" class="wmi-tab' + (state.activeTab === 'outside' ? ' is-active' : '') + '" role="tab" aria-selected="' + (state.activeTab === 'outside') + '" data-wmi-tab="outside">Outside (' + outsideN + ')</button>' +
      '</div>';

    var bodyHtml = '';
    if (!info) {
      bodyHtml = '<div class="wmi-empty">Select a paragraph in Work Mode to inspect repo verdicts, connections, dossiers, and outside references.</div>';
    } else if (state.activeTab === 'links') {
      bodyHtml = renderLinksTab(info);
    } else if (state.activeTab === 'critics') {
      bodyHtml = renderCriticsTab(info);
    } else if (state.activeTab === 'outside') {
      bodyHtml = renderOutsideTab(info);
    } else {
      bodyHtml = renderSummaryTab(info);
    }

    var footHtml =
      '<div class="wmi-foot">' +
        '<span>' + fmtNum(st.directExtLinks) + ' ext links</span>' +
        '<span>' + fmtNum(st.totalDossiers) + ' dossiers</span>' +
        '<span>' + fmtNum(st.graphEdges) + ' graph edges</span>' +
        '<span>' + fmtNum(st.paraIntelCount) + ' verdicts</span>' +
      '</div>';

    card.innerHTML =
      headerHtml +
      '<div id="wmi-collapsible" class="wmi-collapsible">' +
        '<div class="wmi-collapsible-inner">' +
          tabsHtml + '<div class="wmi-body">' + bodyHtml + '</div>' + footHtml +
        '</div>' +
      '</div>';
  }

  function findDossierInInfo(info, id) {
    if (!info || !id) return null;
    for (var i = 0; i < info.directDossiers.length; i++) {
      if (info.directDossiers[i].id === id) return info.directDossiers[i];
    }
    for (var j = 0; j < info.sectionDossiers.length; j++) {
      if (info.sectionDossiers[j].id === id) return info.sectionDossiers[j];
    }
    return null;
  }

  function onCardClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var tabBtn = t.closest('[data-wmi-tab]');
    if (tabBtn) {
      setTab(tabBtn.getAttribute('data-wmi-tab'));
      return;
    }
    var tabJump = t.closest('[data-wmi-tab-jump]');
    if (tabJump) {
      setTab(tabJump.getAttribute('data-wmi-tab-jump'));
      return;
    }
    var sendSurg = t.closest('[data-wmi-send="surgical"]');
    if (sendSurg) {
      var info = getIntelForPid(state.activePid);
      if (info && info.surgicalAction) {
        sendToComposer(info.surgicalAction, info.surgicalAction, info.p_id);
      }
      return;
    }
    var sendDos = t.closest('[data-wmi-send-dossier]');
    if (sendDos) {
      var did = sendDos.getAttribute('data-wmi-send-dossier');
      var dInfo = getIntelForPid(state.activePid);
      var d = findDossierInInfo(dInfo, did);
      if (d) {
        var pl = d.payload || {};
        var prompt = 'Address dossier ' + d.id + ' (' + d.title + '): ' + (pl.upgrade_path || pl.resolution_path || trimText(d.summary, 280));
        sendToComposer(prompt, pl.action || pl.upgrade_path || d.verdict, state.activePid);
      }
      return;
    }
    var expandBtn = t.closest('[data-wmi-expand]');
    if (expandBtn) {
      var exId = expandBtn.getAttribute('data-wmi-expand');
      state.expandedDossiers[exId] = !state.expandedDossiers[exId];
      renderCard();
      return;
    }
    var toggleBtn = t.closest('[data-wmi-toggle]');
    if (toggleBtn) {
      var tg = toggleBtn.getAttribute('data-wmi-toggle');
      if (tg === 'collapse') {
        state.collapsed = !state.collapsed;
        storageSet(COLLAPSE_KEY, state.collapsed ? '1' : '0');
      } else if (tg === 'nearby') state.showNearbyOutside = !state.showNearbyOutside;
      else if (tg === 'secCritics') state.showSectionCritics = !state.showSectionCritics;
      else if (tg === 'up') state.showAllUp = !state.showAllUp;
      else if (tg === 'down') state.showAllDown = !state.showAllDown;
      renderCard();
      return;
    }
    var jumpBtn = t.closest('[data-wmi-jump]');
    if (jumpBtn) {
      jumpToParaInWorkMode(jumpBtn.getAttribute('data-wmi-jump'));
      return;
    }
    var modelBtn = t.closest('[data-wmi-model]');
    if (modelBtn) {
      openExternalView('model', modelBtn.getAttribute('data-wmi-model'));
      return;
    }
    var openBtn = t.closest('[data-wmi-open]');
    if (openBtn) {
      var kind = openBtn.getAttribute('data-wmi-open');
      var target = openBtn.getAttribute('data-wmi-intel-id') || state.activePid;
      openExternalView(kind, target);
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Sync loop: MutationObserver + passive StudioBus listeners                 */
  /* -------------------------------------------------------------------------- */
  function sync(force) {
    state.syncScheduled = false;
    if (!doc) return;
    var wm = doc.getElementById('work-mode');
    if (!wm) return;
    if (wm !== state.wmRoot) {
      state.wmRoot = wm;
      attachWmObserver(wm);
    }
    var active = readActiveFromWm(wm);
    var changed = active.pid !== state.activePid || active.lid !== state.activeLid;
    if (changed) {
      state.activePid = active.pid;
      state.activeLid = active.lid;
      state.showAllUp = false;
      state.showAllDown = false;
      state.showNearbyOutside = false;
    }
    var cardMissing = !doc.getElementById(CARD_ID);
    if (force || changed || cardMissing) {
      renderCard();
    }
  }

  function scheduleSync(force) {
    if (force) {
      sync(true);
      return;
    }
    if (state.syncScheduled) return;
    state.syncScheduled = true;
    var raf = global.requestAnimationFrame || function (fn) { return global.setTimeout(fn, 16); };
    raf(function () { sync(false); });
  }

  function attachWmObserver(wm) {
    if (state.observer) {
      try { state.observer.disconnect(); } catch (e) {}
      state.observer = null;
    }
    if (typeof global.MutationObserver !== 'function' || !wm) return;
    state.observer = new global.MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var t = muts[i].target;
        if (t && t.closest && t.closest('#' + CARD_ID)) continue;
        scheduleSync(false);
        return;
      }
    });
    state.observer.observe(wm, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });
  }

  function attachBusListeners() {
    var bus = global.StudioBus;
    if (!bus || typeof bus.on !== 'function' || state.busUnsub.length) return;
    var events = [
      ['para:select', function (p) {
        if (p && p.p_id && state.wmRoot) {
          if (p.p_id !== state.activePid) {
            state.activePid = p.p_id;
            scheduleSync(true);
          }
        }
      }],
      ['workmode:open', function () {
        global.setTimeout(function () { sync(true); }, 20);
      }],
      ['intel:updated', function () {
        buildIndex();
        scheduleSync(true);
      }]
    ];
    for (var i = 0; i < events.length; i++) {
      var unsub = bus.on(events[i][0], events[i][1]);
      if (typeof unsub === 'function') state.busUnsub.push(unsub);
    }
  }

  function setTab(tab) {
    var next = String(tab || '').toLowerCase();
    if (VALID_TABS.indexOf(next) === -1) return state.activeTab;
    state.activeTab = next;
    storageSet(TAB_KEY, next);
    renderCard();
    return state.activeTab;
  }

  function refresh() {
    buildIndex();
    sync(true);
    return getStats();
  }

  function getStats() {
    var idx = ensureIndex();
    return Object.assign({}, idx.stats);
  }

  function boot() {
    if (state.booted || !doc) return;
    state.booted = true;
    var savedTab = storageGet(TAB_KEY);
    if (savedTab && VALID_TABS.indexOf(savedTab) !== -1) state.activeTab = savedTab;
    state.collapsed = storageGet(COLLAPSE_KEY) === '1';
    attachBusListeners();

    var wm = doc.getElementById('work-mode');
    if (wm) {
      state.wmRoot = wm;
      attachWmObserver(wm);
      scheduleSync(true);
    } else if (typeof global.MutationObserver === 'function' && doc.body) {
      state.bodyObserver = new global.MutationObserver(function () {
        var found = doc.getElementById('work-mode');
        if (found) {
          state.wmRoot = found;
          attachWmObserver(found);
          scheduleSync(true);
          if (state.bodyObserver) {
            try { state.bodyObserver.disconnect(); } catch (e) {}
            state.bodyObserver = null;
          }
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
  global.WorkModeIntel = {
    refresh: refresh,
    getIntelForPid: getIntelForPid,
    getStats: getStats,
    setTab: setTab
  };
})(typeof window !== 'undefined' ? window : this);
