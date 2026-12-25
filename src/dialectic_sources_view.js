/**
 * ANTI-PHILOSOPHY v28 — Tab 7: Dialectic & Sources
 * Module: ./dialectic_sources_view.js
 * Exposes: window.IntelIndex, window.DialecticSourcesView
 *
 * Design System: Obsidian Editorial Atelier
 * Hard Guarantees:
 *   - Vanilla JS IIFE, zero external SDKs
 *   - Zero native modal dialogs
 *   - Zero browser microphone / dictation APIs
 *   - Strict XSS & prompt-injection defense: all dynamic/external strings
 *     are escaped via esc() or assigned via textContent; all URLs validated
 *     for http(s) scheme only.
 */
(function (global) {
  'use strict';

  var STORAGE_INTEL_KEY = 'ap_v28_intel_dossiers_v2';
  var STORAGE_MISSIONS_KEY = 'ap_v28_research_missions_v2';
  var STYLE_ID = 'ap-v28-dialectic-sources-styles';
  var MAX_QUEUED_BATCH = 10;
  var SEARCH_DEBOUNCE_MS = 350;
  var SEARCH_THROTTLE_MS = 1200;

  var VOICE_LOCKED_INTENTS = [
    'FACT_PATCH',
    'ENDNOTE_ADD',
    'FRAME_APPEND',
    'PIVOT_NOTE'
  ];

  var MISSION_TYPES = [
    'PRIOR_ART_REBRAND',
    'STEELMAN_CRITIC',
    'FACT_CHECK',
    'PRIMARY_SOURCE',
    'LINE_STRESS_TEST',
    'MODEL_AUDIT'
  ];

  var FACT_CHECK_STATES = [
    'VERIFIED_PRIMARY_QUOTE',
    'VERIFIED_PARAPHRASE',
    'MISTRANSLATED_OR_OUT_OF_CONTEXT',
    'UNVERIFIED_OR_APOCRYPHAL_ATTRIBUTION',
    'EMPIRICAL_CLAIM_REQUIRING_RECENT_PAPER',
    'RETRIEVAL_BLOCKED'
  ];

  var PROVIDERS = [
    { id: 'openalex', label: 'OpenAlex' },
    { id: 'crossref', label: 'Crossref' },
    { id: 'europepmc', label: 'Europe PMC' },
    { id: 'ia', label: 'Internet Archive' }
  ];

  var FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'target', label: 'This Target' },
    { id: 'critics', label: 'Critics' },
    { id: 'novelty', label: 'Novelty / Rebrand' },
    { id: 'factcheck', label: 'Fact-Checks' },
    { id: 'sources', label: 'Sources' },
    { id: 'quarantined', label: 'Quarantined' }
  ];

  var NOVELTY_TIER_META = {
    0: { label: 'Tier 0 · Direct Rebrand', cls: 'rose' },
    1: { label: 'Tier 1 · High Overlap', cls: 'rose' },
    2: { label: 'Tier 2 · Partial Synthesis', cls: 'gold' },
    3: { label: 'Tier 3 · Substantive Delta', cls: 'cyan' },
    4: { label: 'Tier 4 · Genuinely Novel', cls: 'mint' }
  };

  /* -------------------------------------------------------------------------- */
  /*  Security & Utility Helpers                                                */
  /* -------------------------------------------------------------------------- */

  var memoryFallback = {};

  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    var trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      var u = new URL(trimmed, 'https://example.invalid');
      if (trimmed.indexOf('http://') === 0 || trimmed.indexOf('https://') === 0) {
        if (u.protocol === 'http:' || u.protocol === 'https:') {
          return u.href;
        }
      }
    } catch (_) {
      return '';
    }
    return '';
  }

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function storageGet(key, fallback) {
    try {
      if (global.localStorage) {
        var raw = global.localStorage.getItem(key);
        if (raw !== null && raw !== undefined) {
          return JSON.parse(raw);
        }
      }
    } catch (_) {}
    return memoryFallback[key] !== undefined ? memoryFallback[key] : fallback;
  }

  function storageSet(key, value) {
    memoryFallback[key] = value;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (_) {}
  }

  function splitIdAndHash(rawId, explicitHash) {
    var str = rawId ? String(rawId).trim() : '';
    var hash = explicitHash ? String(explicitHash).trim() : '';
    var base = str;
    if (str.indexOf('-') !== -1) {
      var parts = str.split('-');
      var tail = parts[parts.length - 1];
      if (/^[a-fA-F0-9]{4,16}$/.test(tail)) {
        base = parts.slice(0, -1).join('-');
        if (!hash) hash = tail;
      }
    }
    return { base: base, hash: hash, full: hash ? (base + '-' + hash) : str };
  }

  function extractSuffixHash(idStr) {
    if (!idStr || typeof idStr !== 'string') return '';
    var parts = idStr.trim().split('-');
    return parts.length > 1 ? parts[parts.length - 1] : '';
  }

  function normTerm(t) {
    return t ? String(t).trim().toLowerCase() : '';
  }

  function toBool(v) {
    if (v === true) return true;
    if (typeof v === 'string') {
      var s = v.trim().toLowerCase();
      return s === 'true' || s === '1' || s === 'yes';
    }
    return false;
  }

  function getField(obj, keys, fallback) {
    if (!obj || typeof obj !== 'object') return fallback;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
        return obj[k];
      }
    }
    return fallback;
  }

  function reconstructOpenAlexAbstract(invertedIndex) {
    if (!invertedIndex || typeof invertedIndex !== 'object') return '';
    var words = [];
    var keys = Object.keys(invertedIndex);
    var maxPos = -1;
    for (var i = 0; i < keys.length; i++) {
      var word = keys[i];
      var positions = invertedIndex[word];
      if (!Array.isArray(positions)) continue;
      for (var j = 0; j < positions.length; j++) {
        var pos = Number(positions[j]);
        if (isFinite(pos) && pos >= 0 && pos < 2000) {
          words[pos] = String(word);
          if (pos > maxPos) maxPos = pos;
        }
      }
    }
    if (maxPos < 0) return '';
    var out = [];
    for (var k = 0; k <= maxPos; k++) {
      if (words[k]) out.push(words[k]);
    }
    var joined = out.join(' ').trim();
    return joined.length > 600 ? (joined.slice(0, 597) + '...') : joined;
  }

  function buildDeepSearchLinks(query) {
    var q = encodeURIComponent((query || '').trim());
    return [
      { name: 'OpenAlex', url: 'https://openalex.org/works?page=1&filter=default.search:' + q },
      { name: 'Crossref', url: 'https://search.crossref.org/?q=' + q },
      { name: 'Europe PMC', url: 'https://europepmc.org/search?query=' + q },
      { name: 'Internet Archive', url: 'https://archive.org/search?query=' + q },
      { name: 'SEP', url: 'https://plato.stanford.edu/search/searcher.py?query=' + q },
      { name: 'PhilPapers', url: 'https://philpapers.org/s/' + q }
    ];
  }

  function classifyIntelKind(dossier) {
    var raw = String(getField(dossier, ['Intel_Kind', 'intel_kind', 'kind', 'type'], 'SOURCE')).toUpperCase().trim();
    if (raw.indexOf('NOVELTY') !== -1 || raw.indexOf('REBRAND') !== -1 || raw.indexOf('PRIOR_ART') !== -1 || raw === 'MODEL_AUDIT') {
      return 'novelty';
    }
    if (raw.indexOf('CRITIC') !== -1 || raw.indexOf('STEELMAN') !== -1 || raw.indexOf('STRESS') !== -1 || raw.indexOf('OBJECTION') !== -1) {
      return 'critic';
    }
    if (raw.indexOf('FACT') !== -1 || raw.indexOf('CITATION') !== -1 || raw.indexOf('QUOTE') !== -1) {
      return 'factcheck';
    }
    return 'source';
  }

  function normalizeDossier(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var pRaw = getField(raw, ['P_ID', 'p_id', 'paraId', 'paragraphId', 'pid'], '');
    var pHashRaw = getField(raw, ['P_Hash', 'p_hash', 'paraHash'], '');
    var pInfo = splitIdAndHash(pRaw, pHashRaw);

    var lRaw = getField(raw, ['L_ID', 'l_id', 'lineId', 'lid'], '');
    var lHashRaw = getField(raw, ['L_Hash', 'l_hash', 'lineHash'], '');
    var lInfo = splitIdAndHash(lRaw, lHashRaw);

    var id = String(getField(raw, ['Intel_ID', 'intel_id', 'id', 'Dossier_ID'], uid('intl')));
    var kindRaw = String(getField(raw, ['Intel_Kind', 'intel_kind', 'kind', 'type'], 'SOURCE')).toUpperCase().trim();
    var modelTerm = String(getField(raw, ['Model_Term', 'model_term', 'modelTerm', 'term'], '')).trim();
    var status = String(getField(raw, ['Status', 'status'], 'ACTIVE')).toUpperCase().trim();
    var severity = clampNum(getField(raw, ['Severity', 'severity', 'severity_score'], 0), 0, 100, 0);
    var quarantined = toBool(getField(raw, ['Quarantined', 'quarantined'], false)) || status === 'QUARANTINED';

    var noveltyObj = raw.novelty || raw.Novelty || {};
    var tierRaw = getField(raw, ['Novelty_Tier', 'novelty_tier', 'tier'], noveltyObj.tier);
    var noveltyTier = (tierRaw !== undefined && tierRaw !== null && tierRaw !== '' && isFinite(Number(tierRaw)))
      ? clampNum(tierRaw, 0, 4, 2)
      : null;

    var axisOntology = clampNum(getField(raw, ['Axis_Ontology', 'ontology_score', 'ontology'], noveltyObj.ontology), 0, 25, 0);
    var axisMechanism = clampNum(getField(raw, ['Axis_Mechanism', 'mechanism_score', 'mechanism'], noveltyObj.mechanism), 0, 25, 0);
    var axisTarget = clampNum(getField(raw, ['Axis_Target', 'target_score', 'target'], noveltyObj.target), 0, 25, 0);
    var axisOutput = clampNum(getField(raw, ['Axis_Output', 'output_score', 'output'], noveltyObj.output), 0, 25, 0);
    var hasAxes = (
      getField(raw, ['Axis_Ontology', 'ontology_score', 'ontology'], noveltyObj.ontology) !== undefined ||
      getField(raw, ['Axis_Mechanism', 'mechanism_score', 'mechanism'], noveltyObj.mechanism) !== undefined ||
      getField(raw, ['Axis_Target', 'target_score', 'target'], noveltyObj.target) !== undefined ||
      getField(raw, ['Axis_Output', 'output_score', 'output'], noveltyObj.output) !== undefined
    );
    var overlapPct = getField(raw, ['Overlap_Pct', 'overlap_pct', 'overlap'], noveltyObj.overlap_pct);
    var computedOverlap = hasAxes ? (axisOntology + axisMechanism + axisTarget + axisOutput) : clampNum(overlapPct, 0, 100, 0);

    var out = {};
    var copyKeys = Object.keys(raw);
    for (var i = 0; i < copyKeys.length; i++) {
      out[copyKeys[i]] = raw[copyKeys[i]];
    }

    out.Intel_ID = id;
    out.Intel_Kind = kindRaw;
    out._category = classifyIntelKind(out);
    out.P_ID = pInfo.base;
    out.P_Hash = pInfo.hash;
    out._P_Full = pInfo.full;
    out.L_ID = lInfo.base;
    out.L_Hash = lInfo.hash;
    out._L_Full = lInfo.full;
    out.Model_Term = modelTerm;
    out.Status = status;
    out.Quarantined = quarantined;
    out.Severity = severity;
    out.Title = String(getField(raw, ['Title', 'title', 'headline', 'summary'], 'Untitled Dossier'));
    out.Summary = String(getField(raw, ['Summary', 'summary', 'body', 'notes', 'abstract', 'description'], ''));
    out.Manuscript_Steelman = String(getField(raw, ['Manuscript_Steelman', 'manuscript_steelman', 'steelman_manuscript'], ''));
    out.Critic_Steelman = String(getField(raw, ['Critic_Steelman', 'critic_steelman', 'steelman_critic'], ''));
    out.Objections = getField(raw, ['Objections', 'objections', 'objection_breakdown', 'breakdown'], '');
    out.Novelty_Tier = noveltyTier;
    out.Axis_Ontology = axisOntology;
    out.Axis_Mechanism = axisMechanism;
    out.Axis_Target = axisTarget;
    out.Axis_Output = axisOutput;
    out.Overlap_Pct = computedOverlap;
    out.Closest_Prior_Art = String(getField(raw, ['Closest_Prior_Art', 'closest_prior_art', 'prior_art'], noveltyObj.closest_prior_art || ''));
    out.Exact_Delta = String(getField(raw, ['Exact_Delta', 'exact_delta', 'delta'], noveltyObj.exact_delta || ''));
    out.Fact_State = String(getField(raw, ['Fact_State', 'fact_state', 'verification_state', 'verdict'], '')).toUpperCase().trim();
    out.Source_URL = String(getField(raw, ['Source_URL', 'source_url', 'url', 'link', 'oa_url'], '')).trim();
    out.Source_Verified_At = String(getField(raw, ['Source_Verified_At', 'source_verified_at', 'verified_at'], '')).trim();
    out.Author = String(getField(raw, ['Author', 'author', 'authors'], '')).trim();
    out.Year = String(getField(raw, ['Year', 'year', 'publication_year'], '')).trim();
    out.DOI = String(getField(raw, ['DOI', 'doi'], '')).trim();
    out.IA_ID = String(getField(raw, ['IA_ID', 'ia_id', 'identifier', 'archive_id'], '')).trim();
    out.Voice_Locked = toBool(getField(raw, ['Voice_Locked', 'voice_locked'], false));
    out.Is_Retracted = toBool(getField(raw, ['Is_Retracted', 'is_retracted', 'retracted'], false));
    out.Rebrand_Risk = toBool(getField(raw, ['Rebrand_Risk', 'rebrand_risk'], false)) ||
      (out._category === 'novelty' && (
        (noveltyTier !== null && noveltyTier <= 1) ||
        computedOverlap >= 60
      ));
    out.Created_At = String(getField(raw, ['Created_At', 'created_at'], new Date().toISOString()));
    out._isStale = toBool(raw._isStale) || status === 'STALE';
    out._staleReason = raw._staleReason || '';

    return out;
  }

  function normalizeTarget(raw) {
    if (!raw || typeof raw !== 'object') {
      return {
        target_type: 'PARA',
        p_id: '',
        p_hash: '',
        l_id: '',
        l_hash: '',
        model_term: '',
        section: '',
        voice_locked: false,
        excerpt: ''
      };
    }
    var pInfo = splitIdAndHash(raw.p_id || raw.P_ID || raw.paraId || raw.paragraphId || raw.pid || '', raw.p_hash || raw.P_Hash || '');
    var lInfo = splitIdAndHash(raw.l_id || raw.L_ID || raw.lineId || raw.lid || '', raw.l_hash || raw.L_Hash || '');
    var modelTerm = String(raw.model_term || raw.Model_Term || raw.modelTerm || raw.term || '').trim();
    var tType = String(raw.target_type || raw.type || raw.kind || '').toUpperCase().trim();
    if (tType === 'PARAGRAPH' || tType === 'P') tType = 'PARA';
    else if (tType === 'SENTENCE' || tType === 'L') tType = 'LINE';
    else if (tType === 'MENTAL_MODEL' || tType === 'NODE' || tType === 'GRAPH') tType = 'MODEL';
    if (!tType) {
      tType = lInfo.base ? 'LINE' : (modelTerm && !pInfo.base ? 'MODEL' : 'PARA');
    }
    return {
      target_type: tType,
      p_id: pInfo.base,
      p_hash: pInfo.hash,
      l_id: lInfo.base,
      l_hash: lInfo.hash,
      model_term: modelTerm,
      section: String(raw.section || raw.chapter || raw.ch || '').trim(),
      voice_locked: toBool(raw.voice_locked !== undefined ? raw.voice_locked : raw.Voice_Locked),
      excerpt: String(raw.excerpt || raw.text || '').trim().slice(0, 600)
    };
  }

  function extractLiveHashes(bookGraph) {
    var paraHashes = Object.create(null);
    var lineHashes = Object.create(null);
    if (!bookGraph || typeof bookGraph !== 'object') {
      return { paraHashes: paraHashes, lineHashes: lineHashes };
    }

    function recordLine(line) {
      if (!line || typeof line !== 'object') return;
      var rawId = line.line_id || line.l_id || line.L_ID || line.id || '';
      var expHash = line.l_hash || line.L_Hash || line.hash || '';
      var info = splitIdAndHash(rawId, expHash);
      var suffix = extractSuffixHash(rawId) || info.hash;
      if (info.base && suffix) {
        lineHashes[info.base] = suffix;
      }
      if (rawId && suffix) {
        lineHashes[rawId] = suffix;
      }
    }

    function recordPara(para) {
      if (!para || typeof para !== 'object') return;
      var rawId = para.p_id || para.P_ID || para.para_id || para.id || '';
      var expHash = para.p_hash || para.P_Hash || para.hash || '';
      var info = splitIdAndHash(rawId, expHash);
      var suffix = extractSuffixHash(rawId) || info.hash;
      if (info.base && suffix) {
        paraHashes[info.base] = suffix;
      }
      if (rawId && suffix) {
        paraHashes[rawId] = suffix;
      }
      if (Array.isArray(para.lines)) {
        for (var j = 0; j < para.lines.length; j++) recordLine(para.lines[j]);
      }
      if (Array.isArray(para.sentences)) {
        for (var k = 0; k < para.sentences.length; k++) recordLine(para.sentences[k]);
      }
    }

    var secs = bookGraph.sections || bookGraph.chapters || [];
    if (Array.isArray(secs)) {
      for (var s = 0; s < secs.length; s++) {
        var sec = secs[s];
        if (!sec) continue;
        var sParas = sec.paragraphs || sec.paras || [];
        if (Array.isArray(sParas)) {
          for (var p = 0; p < sParas.length; p++) recordPara(sParas[p]);
        }
        var sLines = sec.lines || [];
        if (Array.isArray(sLines)) {
          for (var sl = 0; sl < sLines.length; sl++) recordLine(sLines[sl]);
        }
      }
    }
    if (Array.isArray(bookGraph.paragraphs)) {
      for (var bp = 0; bp < bookGraph.paragraphs.length; bp++) recordPara(bookGraph.paragraphs[bp]);
    }
    if (Array.isArray(bookGraph.lines)) {
      for (var bl = 0; bl < bookGraph.lines.length; bl++) recordLine(bookGraph.lines[bl]);
    }
    if (bookGraph.paraMap && typeof bookGraph.paraMap === 'object') {
      Object.keys(bookGraph.paraMap).forEach(function (k) {
        var val = bookGraph.paraMap[k];
        if (typeof val === 'object') recordPara(val);
      });
    }
    return { paraHashes: paraHashes, lineHashes: lineHashes };
  }

  /* -------------------------------------------------------------------------- */
  /*  Component 1: window.IntelIndex (O(1) Lookup Index)                        */
  /* -------------------------------------------------------------------------- */

  var idxState = {
    all: [],
    byPara: Object.create(null),
    byLine: Object.create(null),
    byModel: Object.create(null),
    paraCounts: Object.create(null),
    lineCounts: Object.create(null),
    modelCounts: Object.create(null),
    liveParaHashes: Object.create(null),
    liveLineHashes: Object.create(null),
    staleCount: 0,
    activeCount: 0
  };

  function emptyParaCount() {
    return { critics: 0, sources: 0, stale: 0, highSeverity: 0, rebrandRisk: 0, total: 0 };
  }

  function emptyLineCount() {
    return { critics: 0, sources: 0, stale: 0, highSeverity: 0, total: 0 };
  }

  function emptyModelCount() {
    return { noveltyTier: null, rebrandRisk: false, critics: 0, sources: 0, total: 0 };
  }

  var IntelIndex = {
    rebuild: function (intelList, bookGraph) {
      var list = Array.isArray(intelList) ? intelList : [];
      var hashes = extractLiveHashes(bookGraph);
      var byPara = Object.create(null);
      var byLine = Object.create(null);
      var byModel = Object.create(null);
      var paraCounts = Object.create(null);
      var lineCounts = Object.create(null);
      var modelCounts = Object.create(null);
      var normalizedAll = [];
      var staleCount = 0;
      var activeCount = 0;

      for (var i = 0; i < list.length; i++) {
        var item = normalizeDossier(list[i]);
        if (!item) continue;

        // Staleness check against live hashes
        var staleReasons = [];
        if (item.P_ID && item.P_Hash && hashes.paraHashes[item.P_ID]) {
          var livePHash = hashes.paraHashes[item.P_ID];
          if (livePHash.toLowerCase() !== item.P_Hash.toLowerCase()) {
            staleReasons.push('P_Hash drifted (' + item.P_Hash + ' -> ' + livePHash + ')');
          }
        }
        if (item.L_ID && item.L_Hash && hashes.lineHashes[item.L_ID]) {
          var liveLHash = hashes.lineHashes[item.L_ID];
          if (liveLHash.toLowerCase() !== item.L_Hash.toLowerCase()) {
            staleReasons.push('L_Hash drifted (' + item.L_Hash + ' -> ' + liveLHash + ')');
          }
        }

        if (staleReasons.length > 0) {
          item._isStale = true;
          item._staleReason = staleReasons.join('; ');
        } else if (item.Status === 'STALE') {
          item._isStale = true;
          if (!item._staleReason) item._staleReason = 'Marked stale';
        } else {
          item._isStale = false;
          item._staleReason = '';
        }

        var isDismissed = item.Status === 'DISMISSED';
        if (item._isStale) staleCount++;
        else if (!isDismissed) activeCount++;

        normalizedAll.push(item);

        // Index by P_ID
        if (item.P_ID) {
          if (!byPara[item.P_ID]) byPara[item.P_ID] = [];
          byPara[item.P_ID].push(item);
          if (!paraCounts[item.P_ID]) paraCounts[item.P_ID] = emptyParaCount();
          var pc = paraCounts[item.P_ID];
          if (item._isStale) {
            pc.stale++;
          } else if (!isDismissed) {
            pc.total++;
            if (item._category === 'critic') pc.critics++;
            if (item._category === 'source' || item._category === 'factcheck') pc.sources++;
            if (item.Severity >= 70) pc.highSeverity++;
            if (item.Rebrand_Risk) pc.rebrandRisk++;
          }
        }

        // Index by L_ID
        if (item.L_ID) {
          if (!byLine[item.L_ID]) byLine[item.L_ID] = [];
          byLine[item.L_ID].push(item);
          if (!lineCounts[item.L_ID]) lineCounts[item.L_ID] = emptyLineCount();
          var lc = lineCounts[item.L_ID];
          if (item._isStale) {
            lc.stale++;
          } else if (!isDismissed) {
            lc.total++;
            if (item._category === 'critic') lc.critics++;
            if (item._category === 'source' || item._category === 'factcheck') lc.sources++;
            if (item.Severity >= 70) lc.highSeverity++;
          }
        }

        // Index by Model_Term
        var mKey = normTerm(item.Model_Term);
        if (mKey) {
          if (!byModel[mKey]) byModel[mKey] = [];
          byModel[mKey].push(item);
          if (!modelCounts[mKey]) modelCounts[mKey] = emptyModelCount();
          var mc = modelCounts[mKey];
          if (!item._isStale && !isDismissed) {
            mc.total++;
            if (item._category === 'critic') mc.critics++;
            if (item._category === 'source' || item._category === 'factcheck') mc.sources++;
            if (item.Rebrand_Risk) mc.rebrandRisk = true;
            if (item._category === 'novelty' && item.Novelty_Tier !== null) {
              if (mc.noveltyTier === null || item.Novelty_Tier < mc.noveltyTier) {
                mc.noveltyTier = item.Novelty_Tier;
              }
            }
          }
        }
      }

      idxState.all = normalizedAll;
      idxState.byPara = byPara;
      idxState.byLine = byLine;
      idxState.byModel = byModel;
      idxState.paraCounts = paraCounts;
      idxState.lineCounts = lineCounts;
      idxState.modelCounts = modelCounts;
      idxState.liveParaHashes = hashes.paraHashes;
      idxState.liveLineHashes = hashes.lineHashes;
      idxState.staleCount = staleCount;
      idxState.activeCount = activeCount;
      return IntelIndex;
    },

    getParaCounts: function (pid) {
      if (!pid) return emptyParaCount();
      var base = splitIdAndHash(pid, '').base;
      var c = idxState.paraCounts[base] || idxState.paraCounts[pid];
      if (!c) return emptyParaCount();
      return {
        critics: c.critics,
        sources: c.sources,
        stale: c.stale,
        highSeverity: c.highSeverity,
        rebrandRisk: c.rebrandRisk,
        total: c.total
      };
    },

    getLineCounts: function (lid) {
      if (!lid) return emptyLineCount();
      var base = splitIdAndHash(lid, '').base;
      var c = idxState.lineCounts[base] || idxState.lineCounts[lid];
      if (!c) return emptyLineCount();
      return {
        critics: c.critics,
        sources: c.sources,
        stale: c.stale,
        highSeverity: c.highSeverity,
        total: c.total
      };
    },

    getModelCounts: function (term) {
      var k = normTerm(term);
      if (!k) return emptyModelCount();
      var c = idxState.modelCounts[k];
      if (!c) return emptyModelCount();
      return {
        noveltyTier: c.noveltyTier,
        rebrandRisk: c.rebrandRisk,
        critics: c.critics,
        sources: c.sources,
        total: c.total
      };
    },

    getLiveParaHash: function (pid) {
      var base = splitIdAndHash(pid, '').base;
      return idxState.liveParaHashes[base] || '';
    },

    getLiveLineHash: function (lid) {
      var base = splitIdAndHash(lid, '').base;
      return idxState.liveLineHashes[base] || '';
    },

    getAll: function () { return idxState.all.slice(); },
    getStaleCount: function () { return idxState.staleCount; },
    getActiveCount: function () { return idxState.activeCount; }
  };

  /* -------------------------------------------------------------------------- */
  /*  View State                                                                */
  /* -------------------------------------------------------------------------- */

  var state = {
    container: null,
    bookGraph: null,
    mentalModels: null,
    subview: 'dossiers', // 'dossiers' | 'search' | 'queue'
    filter: 'all',
    showStale: false,
    activeTarget: normalizeTarget(null),
    intelList: [],
    missions: [],
    searchProvider: 'openalex',
    searchQuery: '',
    searchResults: [],
    searchStatus: 'idle', // 'idle' | 'loading' | 'ok' | 'offline' | 'error'
    searchError: '',
    lastSearchTs: 0,
    searchDebounceTimer: null,
    importModalOpen: false,
    exportModalText: null,
    toastTimer: null,
    statusBanner: null, // { type, text }
    busUnsubs: []
  };

  function loadEmbeddedSeedIntel() {
    try {
      var el = document.getElementById('data-seed-intel');
      if (!el || !el.textContent) return [];
      var parsed = JSON.parse(el.textContent);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function loadPersistedData() {
    var seedIntel = loadEmbeddedSeedIntel();
    var localIntel = storageGet(STORAGE_INTEL_KEY, []);
    var localMissions = storageGet(STORAGE_MISSIONS_KEY, []);
    state.intelList = seedIntel.length > 0
      ? mergeByKey(seedIntel, Array.isArray(localIntel) ? localIntel : [], function (x) {
          return x.Intel_ID || x.intel_id || x.id || '';
        })
      : (Array.isArray(localIntel) ? localIntel : []);
    state.missions = Array.isArray(localMissions) ? localMissions : [];

    // Merge any intel provided by CloudSync v2 if present
    if (global.CloudSync && typeof global.CloudSync.getIntel === 'function') {
      try {
        var cloudIntel = global.CloudSync.getIntel();
        if (Array.isArray(cloudIntel) && cloudIntel.length > 0) {
          state.intelList = mergeByKey(state.intelList, cloudIntel, function (x) {
            return x.Intel_ID || x.intel_id || x.id || '';
          });
        }
      } catch (_) {}
    }
    if (global.CloudSync && typeof global.CloudSync.getMissions === 'function') {
      try {
        var cloudMissions = global.CloudSync.getMissions();
        if (Array.isArray(cloudMissions) && cloudMissions.length > 0) {
          state.missions = mergeByKey(state.missions, cloudMissions, function (x) {
            return x.Mission_ID || x.mission_id || x.Dedup_Key || x.id || '';
          });
        }
      } catch (_) {}
    }
  }

  function mergeByKey(baseArr, incomingArr, keyFn) {
    var map = Object.create(null);
    var out = [];
    for (var i = 0; i < baseArr.length; i++) {
      var k = keyFn(baseArr[i]);
      if (k) map[k] = i;
      out.push(baseArr[i]);
    }
    for (var j = 0; j < incomingArr.length; j++) {
      var inc = incomingArr[j];
      var ik = keyFn(inc);
      if (ik && map[ik] !== undefined) {
        out[map[ik]] = inc;
      } else {
        if (ik) map[ik] = out.length;
        out.push(inc);
      }
    }
    return out;
  }

  function saveIntel() {
    storageSet(STORAGE_INTEL_KEY, state.intelList);
  }

  function saveMissions() {
    storageSet(STORAGE_MISSIONS_KEY, state.missions);
  }

  function rebuildIndex() {
    IntelIndex.rebuild(state.intelList, state.bookGraph);
  }

  /* -------------------------------------------------------------------------- */
  /*  Styles (Obsidian Editorial Atelier)                                       */
  /* -------------------------------------------------------------------------- */

  function injectStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.ds-root{',
      '  --bg-void:#07080b;--bg-card:#12151e;--bg-elev:#181c28;--bg-chip:#1b2030;',
      '  --accent-gold:#f5b942;--accent-cyan:#38bdf8;--accent-mint:#34d399;--accent-rose:#fb7185;',
      '  --ink-primary:#eceae4;--ink-muted:#8b93a7;--border-subtle:rgba(255,255,255,0.08);',
      '  --border-strong:rgba(255,255,255,0.16);',
      '  font-family:Inter,ui-sans-serif,system-ui,-apple-system,sans-serif;',
      '  color:var(--ink-primary);background:var(--bg-void);',
      '  padding:18px 20px 88px;border-radius:14px;box-sizing:border-box;position:relative;',
      '}',
      '.ds-root *{box-sizing:border-box;}',
      '.ds-header{',
      '  display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;',
      '  padding:14px 16px;background:var(--bg-card);border:1px solid var(--border-subtle);',
      '  border-radius:12px;margin-bottom:14px;',
      '}',
      '.ds-title-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
      '.ds-title{margin:0;font-size:17px;font-weight:700;letter-spacing:0.01em;color:var(--ink-primary);}',
      '.ds-pill{',
      '  display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;',
      '  font-size:11px;font-weight:600;letter-spacing:0.03em;border:1px solid var(--border-subtle);',
      '  background:var(--bg-chip);color:var(--ink-primary);white-space:nowrap;',
      '}',
      '.ds-pill.gold{color:var(--accent-gold);border-color:rgba(245,185,66,0.35);background:rgba(245,185,66,0.08);}',
      '.ds-pill.cyan{color:var(--accent-cyan);border-color:rgba(56,189,248,0.35);background:rgba(56,189,248,0.08);}',
      '.ds-pill.mint{color:var(--accent-mint);border-color:rgba(52,211,153,0.35);background:rgba(52,211,153,0.08);}',
      '.ds-pill.rose{color:var(--accent-rose);border-color:rgba(251,113,133,0.35);background:rgba(251,113,133,0.08);}',
      '.ds-pill.muted{color:var(--ink-muted);}',
      '.ds-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.ds-btn{',
      '  display:inline-flex;align-items:center;justify-content:center;gap:6px;',
      '  padding:6px 11px;border-radius:8px;font-size:12px;font-weight:600;',
      '  background:var(--bg-elev);color:var(--ink-primary);border:1px solid var(--border-subtle);',
      '  cursor:pointer;transition:border-color 0.15s,background 0.15s,color 0.15s;',
      '}',
      '.ds-btn:hover{border-color:var(--border-strong);background:#1f2433;}',
      '.ds-btn.primary{background:rgba(245,185,66,0.14);color:var(--accent-gold);border-color:rgba(245,185,66,0.42);}',
      '.ds-btn.primary:hover{background:rgba(245,185,66,0.22);}',
      '.ds-btn.cyan{background:rgba(56,189,248,0.12);color:var(--accent-cyan);border-color:rgba(56,189,248,0.38);}',
      '.ds-btn.mint{background:rgba(52,211,153,0.12);color:var(--accent-mint);border-color:rgba(52,211,153,0.38);}',
      '.ds-btn.rose{background:rgba(251,113,133,0.12);color:var(--accent-rose);border-color:rgba(251,113,133,0.38);}',
      '.ds-btn.sm{padding:4px 8px;font-size:11px;border-radius:6px;}',
      '.ds-subnav{',
      '  display:flex;align-items:center;gap:6px;padding:4px;margin-bottom:14px;',
      '  background:var(--bg-card);border:1px solid var(--border-subtle);border-radius:10px;width:fit-content;max-width:100%;flex-wrap:wrap;',
      '}',
      '.ds-subtab{',
      '  padding:7px 14px;border-radius:7px;border:none;background:transparent;',
      '  color:var(--ink-muted);font-size:12px;font-weight:600;cursor:pointer;',
      '}',
      '.ds-subtab.active{background:rgba(245,185,66,0.15);color:var(--accent-gold);}',
      '.ds-filters{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:14px;}',
      '.ds-chip{',
      '  padding:5px 10px;border-radius:999px;font-size:11px;font-weight:600;',
      '  background:var(--bg-card);color:var(--ink-muted);border:1px solid var(--border-subtle);cursor:pointer;',
      '}',
      '.ds-chip.active{background:rgba(56,189,248,0.14);color:var(--accent-cyan);border-color:rgba(56,189,248,0.4);}',
      '.ds-chip.stale-toggle.active{background:rgba(245,185,66,0.14);color:var(--accent-gold);border-color:rgba(245,185,66,0.4);}',
      '.ds-banner{',
      '  padding:10px 13px;border-radius:9px;margin-bottom:12px;font-size:12px;',
      '  background:var(--bg-card);border:1px solid var(--border-subtle);color:var(--ink-primary);',
      '  display:flex;align-items:center;justify-content:space-between;gap:10px;',
      '}',
      '.ds-banner.gold{border-color:rgba(245,185,66,0.35);background:rgba(245,185,66,0.08);color:var(--accent-gold);}',
      '.ds-banner.rose{border-color:rgba(251,113,133,0.35);background:rgba(251,113,133,0.08);color:var(--accent-rose);}',
      '.ds-banner.mint{border-color:rgba(52,211,153,0.35);background:rgba(52,211,153,0.08);color:var(--accent-mint);}',
      '.ds-list{display:flex;flex-direction:column;gap:12px;}',
      '.ds-card{',
      '  background:var(--bg-card);border:1px solid var(--border-subtle);border-radius:12px;',
      '  padding:14px 16px;display:flex;flex-direction:column;gap:10px;',
      '}',
      '.ds-card.stale{border-color:rgba(245,185,66,0.38);opacity:0.92;}',
      '.ds-card.quarantined{border-color:rgba(251,113,133,0.38);}',
      '.ds-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '.ds-card-title{margin:0;font-size:14px;font-weight:700;color:var(--ink-primary);line-height:1.35;}',
      '.ds-meta-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;color:var(--ink-muted);}',
      '.ds-body-text{margin:0;font-size:12.5px;line-height:1.5;color:#d6d9e2;white-space:pre-wrap;word-break:break-word;}',
      '.ds-steelman-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;}',
      '.ds-box{background:var(--bg-elev);border:1px solid var(--border-subtle);border-radius:8px;padding:10px 12px;}',
      '.ds-box-label{font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--ink-muted);margin-bottom:5px;}',
      '.ds-bar-wrap{width:100%;height:7px;background:#202536;border-radius:999px;overflow:hidden;}',
      '.ds-bar-fill{height:100%;border-radius:999px;}',
      '.ds-bar-fill.rose{background:var(--accent-rose);}',
      '.ds-bar-fill.gold{background:var(--accent-gold);}',
      '.ds-bar-fill.cyan{background:var(--accent-cyan);}',
      '.ds-bar-fill.mint{background:var(--accent-mint);}',
      '.ds-axes-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;}',
      '.ds-axis-label{display:flex;justify-content:space-between;font-size:11px;color:var(--ink-muted);margin-bottom:4px;}',
      '.ds-card-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--border-subtle);}',
      '.ds-link{color:var(--accent-cyan);text-decoration:none;font-size:12px;font-weight:600;}',
      '.ds-link:hover{text-decoration:underline;}',
      '.ds-empty{',
      '  padding:32px 20px;text-align:center;background:var(--bg-card);',
      '  border:1px dashed var(--border-strong);border-radius:12px;color:var(--ink-muted);font-size:13px;',
      '}',
      '.ds-search-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;}',
      '.ds-input,.ds-select,.ds-textarea{',
      '  background:var(--bg-void);color:var(--ink-primary);border:1px solid var(--border-strong);',
      '  border-radius:8px;padding:8px 11px;font-size:12.5px;font-family:inherit;',
      '}',
      '.ds-input{flex:1;min-width:220px;}',
      '.ds-textarea{width:100%;min-height:140px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;}',
      '.ds-form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end;}',
      '.ds-field{display:flex;flex-direction:column;gap:4px;}',
      '.ds-field label{font-size:11px;color:var(--ink-muted);font-weight:600;}',
      '.ds-toast{',
      '  position:fixed;right:20px;bottom:84px;z-index:99999;max-width:360px;',
      '  padding:10px 14px;border-radius:10px;font-size:12px;font-weight:600;',
      '  background:#171c28;color:var(--ink-primary);border:1px solid var(--accent-gold);',
      '  box-shadow:0 12px 30px rgba(0,0,0,0.45);',
      '}',
      '.ds-modal-backdrop{',
      '  position:fixed;inset:0;z-index:99998;background:rgba(4,5,8,0.78);',
      '  display:flex;align-items:center;justify-content:center;padding:18px;',
      '}',
      '.ds-modal{',
      '  width:100%;max-width:680px;background:var(--bg-card);border:1px solid var(--border-strong);',
      '  border-radius:14px;padding:18px;display:flex;flex-direction:column;gap:12px;',
      '}',
      '.ds-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;}'
    ].join('\n');
    document.head.appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /*  Toast & StudioBus Helpers                                                 */
  /* -------------------------------------------------------------------------- */

  function showToast(msg) {
    if (typeof document === 'undefined' || !document.body) return;
    var existing = document.getElementById('ap-ds-toast');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var el = document.createElement('div');
    el.id = 'ap-ds-toast';
    el.className = 'ds-toast';
    el.textContent = String(msg);
    document.body.appendChild(el);
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }, 3200);
  }

  function emitBus(eventName, payload) {
    if (global.StudioBus && typeof global.StudioBus.emit === 'function') {
      try {
        global.StudioBus.emit(eventName, payload);
      } catch (_) {}
    }
  }

  function jumpToTargetFromDossier(d) {
    if (global.StudioBus) {
      if (d.L_ID && typeof global.StudioBus.goLine === 'function') {
        global.StudioBus.goLine(d.L_ID);
        return;
      }
      if (d.P_ID && typeof global.StudioBus.goPara === 'function') {
        global.StudioBus.goPara(d.P_ID);
        return;
      }
      if (d.Model_Term && typeof global.StudioBus.goModel === 'function') {
        global.StudioBus.goModel(d.Model_Term);
        return;
      }
    }
    if (d.L_ID) emitBus('nav:line', { l_id: d.L_ID, p_id: d.P_ID });
    else if (d.P_ID) emitBus('nav:para', { p_id: d.P_ID });
    else if (d.Model_Term) emitBus('nav:model', { model_term: d.Model_Term });
    showToast('Jumped to ' + (d.L_ID || d.P_ID || d.Model_Term || 'target'));
  }

  /* -------------------------------------------------------------------------- */
  /*  Editorial Command Bridge                                                  */
  /* -------------------------------------------------------------------------- */

  function turnCritiqueIntoCommand(d) {
    var voiceLocked = Boolean(d.Voice_Locked || (state.activeTarget && state.activeTarget.p_id === d.P_ID && state.activeTarget.voice_locked));
    var suggestedIntent = 'REWRITE_SURGICAL';
    if (d._category === 'factcheck') suggestedIntent = 'FACT_PATCH';
    else if (d._category === 'source') suggestedIntent = 'ENDNOTE_ADD';
    else if (d._category === 'novelty') suggestedIntent = 'PIVOT_NOTE';
    else if (d._category === 'critic') suggestedIntent = 'FRAME_APPEND';

    if (voiceLocked && VOICE_LOCKED_INTENTS.indexOf(suggestedIntent) === -1) {
      suggestedIntent = 'FRAME_APPEND';
    }

    var baseDraft = 'Address dossier ' + d.Intel_ID + ' (' + d.Title + ')';
    if (d._category === 'critic' && d.Critic_Steelman) {
      baseDraft += ' — Respond to steelman objection: ' + d.Critic_Steelman;
    } else if (d._category === 'novelty' && d.Exact_Delta) {
      baseDraft += ' — Clarify delta vs. ' + (d.Closest_Prior_Art || 'prior art') + ': ' + d.Exact_Delta;
    } else if (d._category === 'factcheck' && d.Fact_State) {
      baseDraft += ' — Resolve citation status [' + d.Fact_State + ']';
    } else if (d.Summary) {
      baseDraft += ' — ' + d.Summary.slice(0, 220);
    }

    var draftCommand = voiceLocked
      ? ('[VOICE-LOCKED: surgical fix only] ' + baseDraft)
      : baseDraft;

    var payload = {
      intelId: d.Intel_ID,
      target: {
        target_type: d.L_ID ? 'LINE' : (d.Model_Term && !d.P_ID ? 'MODEL' : 'PARA'),
        p_id: d.P_ID,
        p_hash: d.P_Hash,
        l_id: d.L_ID,
        l_hash: d.L_Hash,
        model_term: d.Model_Term,
        voice_locked: voiceLocked
      },
      suggestedIntent: suggestedIntent,
      draftCommand: draftCommand,
      voiceLocked: voiceLocked
    };

    emitBus('intel:toCommand', payload);
    showToast('Sent draft command to dock (' + suggestedIntent + ') — review before submitting.');
  }

  /* -------------------------------------------------------------------------- */
  /*  Mission Dispatch & Gemini Batch Prompt                                    */
  /* -------------------------------------------------------------------------- */

  function makeDedupKey(target, missionType, customNote) {
    var norm = normalizeTarget(target);
    var tId = norm.l_id || norm.p_id || normTerm(norm.model_term) || 'global';
    var noteKey = (customNote || '').trim().toLowerCase().slice(0, 60);
    return [missionType || 'FACT_CHECK', tId, norm.l_hash || norm.p_hash || 'nohash', noteKey].join('|');
  }

  function countQueuedMissions() {
    var n = 0;
    for (var i = 0; i < state.missions.length; i++) {
      if (String(state.missions[i].Status || '').toUpperCase() === 'QUEUED') n++;
    }
    return n;
  }

  function dispatchMission(target, missionType, customNote, priority) {
    var norm = normalizeTarget(target || state.activeTarget);
    var mType = String(missionType || 'FACT_CHECK').toUpperCase().trim();
    if (MISSION_TYPES.indexOf(mType) === -1) mType = 'FACT_CHECK';
    var dedupKey = makeDedupKey(norm, mType, customNote);

    for (var i = 0; i < state.missions.length; i++) {
      var existing = state.missions[i];
      if (existing.Dedup_Key === dedupKey && String(existing.Status).toUpperCase() === 'QUEUED') {
        showToast('Mission already queued (deduped): ' + mType);
        return existing;
      }
    }

    if (countQueuedMissions() >= MAX_QUEUED_BATCH) {
      showToast('Batch cap reached (' + MAX_QUEUED_BATCH + ' QUEUED missions). Sync or copy batch first.');
      return null;
    }

    var mission = {
      Mission_ID: uid('msn'),
      Created_At: new Date().toISOString(),
      Mission_Type: mType,
      Priority: priority || 'P1',
      Status: 'QUEUED',
      Dedup_Key: dedupKey,
      Target_Type: norm.target_type,
      P_ID: norm.p_id,
      P_Hash: norm.p_hash,
      L_ID: norm.l_id,
      L_Hash: norm.l_hash,
      Model_Term: norm.model_term,
      Voice_Locked: Boolean(norm.voice_locked),
      Target_Excerpt: norm.excerpt,
      Custom_Question: String(customNote || '').trim()
    };

    state.missions.unshift(mission);
    saveMissions();
    showToast('Queued ' + mType + ' for ' + (norm.l_id || norm.p_id || norm.model_term || 'target'));

    if (global.CloudSync && typeof global.CloudSync.enqueueMission === 'function') {
      try { global.CloudSync.enqueueMission(mission); } catch (_) {}
    }

    render();
    return mission;
  }

  function buildGeminiBatchPrompt() {
    var queued = state.missions.filter(function (m) {
      return String(m.Status || '').toUpperCase() === 'QUEUED';
    });
    var lines = [];
    lines.push('# ANTI-PHILOSOPHY v28 — Deep Audit Research Batch');
    lines.push('Missions queued: ' + queued.length + ' (max ' + MAX_QUEUED_BATCH + ')');
    lines.push('');
    lines.push('## Required 4-Test Novelty Rubric (0-25 each = Overlap %)');
    lines.push('- Ontology (0-25): Same fundamental entities/categories as prior art?');
    lines.push('- Mechanism (0-25): Same causal/inferential mechanism?');
    lines.push('- Target (0-25): Solves the same problem/domain?');
    lines.push('- Output (0-25): Yields the same practical or formal output?');
    lines.push('- Tiers: 0=Direct Rebrand, 1=High Overlap, 2=Partial Synthesis, 3=Substantive Delta, 4=Genuinely Novel.');
    lines.push('');
    lines.push('## 4 Critique Lenses');
    lines.push('1. Mutual Steelman (2 sentences Manuscript + 2 sentences Critic)');
    lines.push('2. Empirical / Primary-Source Verification');
    lines.push('3. Hidden Assumptions / Scope Failure Modes');
    lines.push('4. Prior-Art / Rebranding Overlap');
    lines.push('');
    lines.push('## JSON Return Schema (per dossier)');
    lines.push('```json');
    lines.push(JSON.stringify([{
      Intel_ID: 'intl_example',
      Intel_Kind: 'STEELMAN_CRITIC | PRIOR_ART_REBRAND | FACT_CHECK | PRIMARY_SOURCE',
      P_ID: 'P0896',
      P_Hash: '0a0409',
      L_ID: '',
      L_Hash: '',
      Model_Term: '',
      Voice_Locked: false,
      Title: 'Concise dossier title',
      Severity: 65,
      Manuscript_Steelman: '...',
      Critic_Steelman: '...',
      Objections: '...',
      Novelty_Tier: 3,
      Axis_Ontology: 10,
      Axis_Mechanism: 5,
      Axis_Target: 10,
      Axis_Output: 5,
      Closest_Prior_Art: '...',
      Exact_Delta: '...',
      Fact_State: 'VERIFIED_PRIMARY_QUOTE',
      Source_URL: 'https://...',
      Source_Verified_At: '2026-12-25T00:00:00Z',
      Author: '...',
      Year: '2024',
      DOI: '10.xxxx/...',
      Summary: '...'
    }], null, 2));
    lines.push('```');
    lines.push('');
    lines.push('## Missions');
    if (queued.length === 0) {
      lines.push('(No QUEUED missions.)');
    } else {
      for (var i = 0; i < queued.length; i++) {
        var m = queued[i];
        lines.push('### ' + (i + 1) + '. [' + m.Priority + '] ' + m.Mission_Type + ' (`' + m.Mission_ID + '`)');
        lines.push('- Target: `' + m.Target_Type + '` | P_ID: `' + (m.P_ID || '-') + '` | P_Hash: `' + (m.P_Hash || '-') + '` | L_ID: `' + (m.L_ID || '-') + '` | L_Hash: `' + (m.L_Hash || '-') + '` | Model: `' + (m.Model_Term || '-') + '` | Voice_Locked: `' + (m.Voice_Locked ? 'TRUE' : 'FALSE') + '`');
        if (m.Custom_Question) lines.push('- Custom Question: ' + m.Custom_Question);
        if (m.Target_Excerpt) lines.push('- Excerpt: > ' + m.Target_Excerpt.replace(/\n/g, ' '));
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  function copyBatchForGemini() {
    var md = buildGeminiBatchPrompt();
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(md).then(function () {
        showToast('Copied Research Batch Markdown for Gemini.');
      }).catch(function () {
        state.exportModalText = md;
        render();
      });
    } else {
      state.exportModalText = md;
      render();
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Live Search                                                               */
  /* -------------------------------------------------------------------------- */

  function seedQueryFromTarget(t) {
    var norm = normalizeTarget(t);
    if (norm.model_term) return norm.model_term;
    if (norm.excerpt) {
      var words = norm.excerpt.replace(/[^\w\s-]/g, ' ').split(/\s+/).filter(Boolean);
      return words.slice(0, 6).join(' ');
    }
    return '';
  }

  function applyQueryInversion(kind) {
    var base = (state.searchQuery || seedQueryFromTarget(state.activeTarget) || '').trim();
    if (!base) base = 'epistemology';
    if (kind === 'neutral') {
      state.searchQuery = base + ' formal framework mechanism taxonomy';
    } else if (kind === 'falsify') {
      state.searchQuery = base + ' critique falsification failure counterexample';
    } else if (kind === 'prior') {
      state.searchQuery = base + ' historical precursor origin prior art';
    }
    render();
  }

  function normalizeSearchResult(provider, item) {
    if (!item || typeof item !== 'object') return null;
    if (provider === 'openalex') {
      var abstract = item.abstract || reconstructOpenAlexAbstract(item.abstract_inverted_index) || '';
      var authors = '';
      if (Array.isArray(item.authorships)) {
        authors = item.authorships.slice(0, 3).map(function (a) {
          return a && a.author && a.author.display_name ? a.author.display_name : '';
        }).filter(Boolean).join(', ');
      }
      var oaUrl = (item.open_access && item.open_access.oa_url) || item.id || '';
      return {
        id: item.id || uid('oa'),
        provider: 'OpenAlex',
        title: item.display_name || item.title || 'Untitled Work',
        author: authors,
        year: item.publication_year ? String(item.publication_year) : '',
        doi: item.doi || '',
        ia_id: '',
        url: oaUrl,
        abstract: abstract,
        is_retracted: Boolean(item.is_retracted)
      };
    }
    if (provider === 'crossref') {
      var crAuthors = '';
      if (Array.isArray(item.author)) {
        crAuthors = item.author.slice(0, 3).map(function (a) {
          return ((a.given || '') + ' ' + (a.family || '')).trim();
        }).filter(Boolean).join(', ');
      }
      var crYear = '';
      if (item.issued && Array.isArray(item.issued['date-parts']) && item.issued['date-parts'][0]) {
        crYear = String(item.issued['date-parts'][0][0] || '');
      }
      return {
        id: item.DOI || uid('cr'),
        provider: 'Crossref',
        title: Array.isArray(item.title) ? (item.title[0] || 'Untitled') : (item.title || 'Untitled'),
        author: crAuthors,
        year: crYear,
        doi: item.DOI || '',
        ia_id: '',
        url: item.URL || (item.DOI ? 'https://doi.org/' + item.DOI : ''),
        abstract: String(item.abstract || '').replace(/<[^>]+>/g, '').slice(0, 500),
        is_retracted: Boolean(item.is_retracted || item['update-type'] === 'retraction')
      };
    }
    if (provider === 'europepmc') {
      return {
        id: item.id || item.pmid || uid('epmc'),
        provider: 'Europe PMC',
        title: item.title || 'Untitled',
        author: item.authorString || '',
        year: item.pubYear ? String(item.pubYear) : '',
        doi: item.doi || '',
        ia_id: '',
        url: item.doi ? ('https://doi.org/' + item.doi) : (item.pmid ? ('https://europepmc.org/article/MED/' + item.pmid) : ''),
        abstract: String(item.abstractText || '').slice(0, 500),
        is_retracted: Boolean(item.is_retracted || item.isRetracted === 'Y')
      };
    }
    // Internet Archive
    var iaId = item.identifier || item.id || '';
    return {
      id: iaId || uid('ia'),
      provider: 'Internet Archive',
      title: item.title || 'Untitled Archive Item',
      author: Array.isArray(item.creator) ? item.creator.join(', ') : (item.creator || ''),
      year: item.year ? String(item.year) : '',
      doi: '',
      ia_id: iaId,
      url: iaId ? ('https://archive.org/details/' + encodeURIComponent(iaId)) : '',
      abstract: Array.isArray(item.description) ? item.description.join(' ').slice(0, 500) : String(item.description || '').slice(0, 500),
      is_retracted: false
    };
  }

  function runLiveSearch(immediate) {
    if (state.searchDebounceTimer) {
      clearTimeout(state.searchDebounceTimer);
      state.searchDebounceTimer = null;
    }
    var execute = function () {
      var q = (state.searchQuery || '').trim();
      if (!q) {
        state.searchStatus = 'idle';
        state.searchResults = [];
        render();
        return;
      }
      var hasProxy = Boolean(global.CloudSync && typeof global.CloudSync.proxySearch === 'function');
      if (!hasProxy) {
        state.searchStatus = 'offline';
        state.searchResults = [];
        state.searchError = 'CloudSync.proxySearch is not configured. Use direct deep-search links below or queue a Gemini mission.';
        render();
        return;
      }
      var now = Date.now();
      var wait = SEARCH_THROTTLE_MS - (now - state.lastSearchTs);
      if (wait > 0 && !immediate) {
        state.searchDebounceTimer = setTimeout(execute, wait);
        return;
      }
      state.lastSearchTs = now;
      state.searchStatus = 'loading';
      state.searchError = '';
      render();

      Promise.resolve(global.CloudSync.proxySearch(state.searchProvider, q))
        .then(function (res) {
          var rawList = [];
          if (Array.isArray(res)) rawList = res;
          else if (res && Array.isArray(res.results)) rawList = res.results;
          else if (res && Array.isArray(res.items)) rawList = res.items;
          else if (res && res.message && Array.isArray(res.message.items)) rawList = res.message.items;
          else if (res && res.resultList && Array.isArray(res.resultList.result)) rawList = res.resultList.result;
          else if (res && res.response && Array.isArray(res.response.docs)) rawList = res.response.docs;

          state.searchResults = rawList.map(function (r) {
            return normalizeSearchResult(state.searchProvider, r);
          }).filter(Boolean);
          state.searchStatus = 'ok';
          render();
        })
        .catch(function (err) {
          state.searchStatus = 'error';
          state.searchError = String((err && err.message) || err || 'Search proxy failed');
          render();
        });
    };

    if (immediate) execute();
    else state.searchDebounceTimer = setTimeout(execute, SEARCH_DEBOUNCE_MS);
  }

  function saveSearchResultToDossiers(result) {
    var t = normalizeTarget(state.activeTarget);
    var dossier = normalizeDossier({
      Intel_ID: uid('intl_adhoc'),
      Intel_Kind: 'AD_HOC',
      Status: 'ACTIVE',
      P_ID: t.p_id,
      P_Hash: t.p_hash || IntelIndex.getLiveParaHash(t.p_id),
      L_ID: t.l_id,
      L_Hash: t.l_hash || IntelIndex.getLiveLineHash(t.l_id),
      Model_Term: t.model_term,
      Voice_Locked: t.voice_locked,
      Title: result.title,
      Author: result.author,
      Year: result.year,
      DOI: result.doi,
      IA_ID: result.ia_id,
      Source_URL: result.url,
      Source_Verified_At: '',
      Summary: result.abstract || ('Saved from ' + result.provider + ' live search.'),
      Is_Retracted: result.is_retracted
    });
    state.intelList.unshift(dossier);
    saveIntel();
    rebuildIndex();
    showToast('Saved "' + result.title.slice(0, 38) + '" to Dossiers.');
    render();
  }

  /* -------------------------------------------------------------------------- */
  /*  Cloud Pull & JSON Import                                                  */
  /* -------------------------------------------------------------------------- */

  function handlePullIntel() {
    if (!global.CloudSync || typeof global.CloudSync.pullIntel !== 'function') {
      state.statusBanner = {
        type: 'gold',
        text: 'CloudSync v2.0 pullIntel() is not connected yet. Use Import JSON for offline dossier paste or click Setup Cloud.'
      };
      render();
      return;
    }
    state.statusBanner = { type: 'mint', text: 'Pulling dossiers from CloudSync...' };
    render();
    Promise.resolve(global.CloudSync.pullIntel())
      .then(function (res) {
        var incoming = Array.isArray(res) ? res : (res && Array.isArray(res.intel) ? res.intel : []);
        if (incoming.length > 0) {
          state.intelList = mergeByKey(state.intelList, incoming, function (x) {
            return x.Intel_ID || x.intel_id || x.id || '';
          });
          saveIntel();
          rebuildIndex();
        }
        state.statusBanner = { type: 'mint', text: 'Pulled ' + incoming.length + ' dossier(s) from CloudSync.' };
        render();
      })
      .catch(function (err) {
        state.statusBanner = { type: 'rose', text: 'Pull failed: ' + String((err && err.message) || err) };
        render();
      });
  }

  function handleImportJsonText(rawText) {
    var trimmed = (rawText || '').trim();
    if (!trimmed) {
      showToast('Paste a JSON object or array first.');
      return;
    }
    var parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      showToast('Invalid JSON: ' + String(err.message || err));
      return;
    }
    var list = Array.isArray(parsed) ? parsed : (parsed.dossiers || parsed.intel || [parsed]);
    if (!Array.isArray(list) || list.length === 0) {
      showToast('No dossier records found in JSON.');
      return;
    }
    var normalized = list.map(normalizeDossier).filter(Boolean);
    state.intelList = mergeByKey(state.intelList, normalized, function (x) { return x.Intel_ID; });
    saveIntel();
    rebuildIndex();
    state.importModalOpen = false;
    state.statusBanner = { type: 'mint', text: 'Imported ' + normalized.length + ' dossier(s).' };
    showToast('Imported ' + normalized.length + ' dossier(s).');
    render();
  }

  /* -------------------------------------------------------------------------- */
  /*  Filtering                                                                 */
  /* -------------------------------------------------------------------------- */

  function matchesTarget(d, t) {
    if (!t) return true;
    if (t.l_id && d.L_ID && d.L_ID === t.l_id) return true;
    if (t.p_id && d.P_ID && d.P_ID === t.p_id) return true;
    if (t.model_term && d.Model_Term && normTerm(d.Model_Term) === normTerm(t.model_term)) return true;
    return false;
  }

  function getFilteredDossiers() {
    var all = IntelIndex.getAll();
    var t = state.activeTarget;
    return all.filter(function (d) {
      if (d._isStale && !state.showStale) return false;
      if (d.Status === 'DISMISSED') return false;
      if (state.filter === 'target') return matchesTarget(d, t);
      if (state.filter === 'critics') return d._category === 'critic';
      if (state.filter === 'novelty') return d._category === 'novelty';
      if (state.filter === 'factcheck') return d._category === 'factcheck';
      if (state.filter === 'sources') return d._category === 'source';
      if (state.filter === 'quarantined') return Boolean(d.Quarantined);
      return true;
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Rendering (XSS-Safe via esc())                                            */
  /* -------------------------------------------------------------------------- */

  function renderHeaderHtml() {
    var t = state.activeTarget;
    var targetLabel = t.target_type || 'PARA';
    var idBits = [];
    if (t.p_id) idBits.push(t.p_id + (t.p_hash ? '-' + t.p_hash : ''));
    if (t.l_id) idBits.push(t.l_id + (t.l_hash ? '-' + t.l_hash : ''));
    if (t.model_term) idBits.push(t.model_term);
    var idStr = idBits.length > 0 ? idBits.join(' · ') : 'Global Scope';

    return [
      '<div class="ds-header">',
      '  <div class="ds-title-row">',
      '    <h2 class="ds-title">7. Dialectic &amp; Sources</h2>',
      '    <span class="ds-pill cyan">' + esc(targetLabel) + ' · ' + esc(idStr) + '</span>',
      (t.voice_locked ? '    <span class="ds-pill rose">&#128274; VOICE-LOCKED</span>' : ''),
      '    <span class="ds-pill gold">GAS v2.0</span>',
      '  </div>',
      '  <div class="ds-actions">',
      '    <button type="button" class="ds-btn cyan" data-action="pull-intel">Pull Intel</button>',
      '    <button type="button" class="ds-btn" data-action="open-import">Import JSON</button>',
      '    <button type="button" class="ds-btn" data-action="setup-cloud">Setup Cloud</button>',
      '  </div>',
      '</div>'
    ].join('\n');
  }

  function renderSubnavHtml() {
    var activeCount = IntelIndex.getActiveCount();
    var queuedCount = countQueuedMissions();
    return [
      '<div class="ds-subnav" role="tablist">',
      '  <button type="button" role="tab" class="ds-subtab' + (state.subview === 'dossiers' ? ' active' : '') + '" data-subview="dossiers">Dossiers (' + activeCount + ')</button>',
      '  <button type="button" role="tab" class="ds-subtab' + (state.subview === 'search' ? ' active' : '') + '" data-subview="search">Live Search</button>',
      '  <button type="button" role="tab" class="ds-subtab' + (state.subview === 'queue' ? ' active' : '') + '" data-subview="queue">Research Queue (' + queuedCount + ')</button>',
      '</div>'
    ].join('\n');
  }

  function renderLinkVerificationBadge(d) {
    var url = safeUrl(d.Source_URL);
    if (!url) return '';
    if (d.Source_Verified_At) {
      return '<span class="ds-pill mint">&#10003; Verified ' + esc(d.Source_Verified_At.slice(0, 10)) + '</span>';
    }
    return '<span class="ds-pill gold">&#9888; UNVERIFIED LINK</span>';
  }

  function renderDossierBodyHtml(d) {
    var parts = [];

    if (d._category === 'critic') {
      var sev = clampNum(d.Severity, 0, 100, 0);
      var sevCls = sev >= 70 ? 'rose' : (sev >= 40 ? 'gold' : 'mint');
      parts.push(
        '<div class="ds-steelman-grid">',
        '  <div class="ds-box">',
        '    <div class="ds-box-label">Manuscript Steelman</div>',
        '    <p class="ds-body-text">' + esc(d.Manuscript_Steelman || 'Not supplied.') + '</p>',
        '  </div>',
        '  <div class="ds-box">',
        '    <div class="ds-box-label">Critic Steelman</div>',
        '    <p class="ds-body-text">' + esc(d.Critic_Steelman || 'Not supplied.') + '</p>',
        '  </div>',
        '</div>',
        '<div>',
        '  <div class="ds-axis-label"><span>Objection Severity</span><span class="ds-mono">' + sev + '/100</span></div>',
        '  <div class="ds-bar-wrap"><div class="ds-bar-fill ' + sevCls + '" style="width:' + sev + '%"></div></div>',
        '</div>'
      );
      if (d.Objections) {
        var objText = Array.isArray(d.Objections) ? d.Objections.join('\n• ') : String(d.Objections);
        parts.push(
          '<div class="ds-box"><div class="ds-box-label">Objection Breakdown</div>',
          '<p class="ds-body-text">' + esc(Array.isArray(d.Objections) ? ('• ' + objText) : objText) + '</p></div>'
        );
      }
    } else if (d._category === 'novelty') {
      var tier = d.Novelty_Tier !== null ? d.Novelty_Tier : 2;
      var tMeta = NOVELTY_TIER_META[tier] || NOVELTY_TIER_META[2];
      var axes = [
        { label: 'Ontology', val: d.Axis_Ontology },
        { label: 'Mechanism', val: d.Axis_Mechanism },
        { label: 'Target', val: d.Axis_Target },
        { label: 'Output', val: d.Axis_Output }
      ];
      parts.push('<div class="ds-meta-row"><span class="ds-pill ' + tMeta.cls + '">' + esc(tMeta.label) + '</span>');
      parts.push('<span class="ds-pill muted ds-mono">Overlap: ' + esc(d.Overlap_Pct) + '%</span></div>');
      parts.push('<div class="ds-axes-grid">');
      for (var i = 0; i < axes.length; i++) {
        var pct = Math.round((clampNum(axes[i].val, 0, 25, 0) / 25) * 100);
        var aCls = pct >= 70 ? 'rose' : (pct >= 45 ? 'gold' : 'mint');
        parts.push(
          '<div class="ds-box">',
          '  <div class="ds-axis-label"><span>' + esc(axes[i].label) + '</span><span class="ds-mono">' + esc(axes[i].val) + '/25</span></div>',
          '  <div class="ds-bar-wrap"><div class="ds-bar-fill ' + aCls + '" style="width:' + pct + '%"></div></div>',
          '</div>'
        );
      }
      parts.push('</div>');
      if (d.Closest_Prior_Art || d.Exact_Delta) {
        parts.push('<div class="ds-steelman-grid">');
        parts.push('<div class="ds-box"><div class="ds-box-label">Closest Prior Art</div><p class="ds-body-text">' + esc(d.Closest_Prior_Art || 'None cited.') + '</p></div>');
        parts.push('<div class="ds-box"><div class="ds-box-label">Exact Delta</div><p class="ds-body-text">' + esc(d.Exact_Delta || 'Not stated.') + '</p></div>');
        parts.push('</div>');
      }
    } else if (d._category === 'factcheck') {
      var fState = FACT_CHECK_STATES.indexOf(d.Fact_State) !== -1 ? d.Fact_State : (d.Fact_State || 'RETRIEVAL_BLOCKED');
      var fCls = fState.indexOf('VERIFIED_') === 0 ? 'mint' : (fState === 'RETRIEVAL_BLOCKED' || fState.indexOf('MISTRANSLATED') !== -1 || fState.indexOf('APOCRYPHAL') !== -1 ? 'rose' : 'gold');
      parts.push('<div class="ds-meta-row"><span class="ds-pill ' + fCls + '">' + esc(fState) + '</span>' + renderLinkVerificationBadge(d) + '</div>');
      if (d.Summary) parts.push('<p class="ds-body-text">' + esc(d.Summary) + '</p>');
    } else {
      // Source / Archive card
      if (d.Is_Retracted) {
        parts.push('<div class="ds-banner rose"><span>&#9888; RETRACTED PUBLICATION FLAG</span></div>');
      }
      var srcMeta = [];
      if (d.Author) srcMeta.push(esc(d.Author));
      if (d.Year) srcMeta.push(esc(d.Year));
      if (d.DOI) srcMeta.push('DOI: ' + esc(d.DOI));
      if (d.IA_ID) srcMeta.push('IA: ' + esc(d.IA_ID));
      if (srcMeta.length > 0) parts.push('<div class="ds-meta-row">' + srcMeta.join(' &middot; ') + '</div>');
      if (d.Summary) parts.push('<p class="ds-body-text">' + esc(d.Summary) + '</p>');
    }

    var safeHref = safeUrl(d.Source_URL);
    if (safeHref) {
      parts.push(
        '<div class="ds-meta-row">',
        '  <a class="ds-link" href="' + esc(safeHref) + '" target="_blank" rel="noopener noreferrer">Open Source / Archive Scan &nearr;</a>',
        '  ' + renderLinkVerificationBadge(d),
        '</div>'
      );
    }

    return parts.join('\n');
  }

  function renderDossiersSubview() {
    var staleTotal = IntelIndex.getStaleCount();
    var filtered = getFilteredDossiers();
    var out = [];

    out.push('<div class="ds-filters">');
    for (var i = 0; i < FILTERS.length; i++) {
      var f = FILTERS[i];
      out.push('<button type="button" class="ds-chip' + (state.filter === f.id ? ' active' : '') + '" data-filter="' + esc(f.id) + '">' + esc(f.label) + '</button>');
    }
    out.push('<button type="button" class="ds-chip stale-toggle' + (state.showStale ? ' active' : '') + '" data-action="toggle-stale">Show Stale (' + staleTotal + ')</button>');
    out.push('</div>');

    if (filtered.length === 0) {
      out.push('<div class="ds-empty">No dossiers match this filter. Click <strong>Pull Intel</strong>, <strong>Import JSON</strong>, or switch to <strong>Live Search</strong> / <strong>Research Queue</strong>.</div>');
      return out.join('\n');
    }

    out.push('<div class="ds-list">');
    for (var j = 0; j < filtered.length; j++) {
      var d = filtered[j];
      var kindCls = d._category === 'critic' ? 'rose' : (d._category === 'novelty' ? 'gold' : (d._category === 'factcheck' ? 'cyan' : 'mint'));
      var anchorBits = [];
      if (d.P_ID) anchorBits.push(d.P_ID + (d.P_Hash ? '-' + d.P_Hash : ''));
      if (d.L_ID) anchorBits.push(d.L_ID + (d.L_Hash ? '-' + d.L_Hash : ''));
      if (d.Model_Term) anchorBits.push(d.Model_Term);

      out.push('<article class="ds-card' + (d._isStale ? ' stale' : '') + (d.Quarantined ? ' quarantined' : '') + '">');
      if (d._isStale) {
        out.push(
          '<div class="ds-banner gold">',
          '  <span>STALE HASH: ' + esc(d._staleReason || 'Target text hash has changed') + '</span>',
          '  <button type="button" class="ds-btn sm primary" data-requeue-id="' + esc(d.Intel_ID) + '">Re-queue with Current Hash</button>',
          '</div>'
        );
      }
      out.push(
        '<div class="ds-card-head">',
        '  <div>',
        '    <h3 class="ds-card-title">' + esc(d.Title) + '</h3>',
        '    <div class="ds-meta-row">',
        '      <span class="ds-pill ' + kindCls + '">' + esc(d.Intel_Kind) + '</span>',
        (d.Quarantined ? '<span class="ds-pill rose">QUARANTINED</span>' : ''),
        (d.Voice_Locked ? '<span class="ds-pill rose">&#128274; VOICE-LOCKED</span>' : ''),
        (anchorBits.length ? '<span class="ds-mono">' + esc(anchorBits.join(' · ')) + '</span>' : ''),
        '    </div>',
        '  </div>',
        '  <span class="ds-pill muted">' + esc(d.Status) + '</span>',
        '</div>'
      );
      out.push(renderDossierBodyHtml(d));
      out.push(
        '<div class="ds-card-foot">',
        '  <div class="ds-actions">',
        '    <button type="button" class="ds-btn sm primary" data-to-cmd="' + esc(d.Intel_ID) + '">Turn Critique into Editorial Command</button>',
        '    <button type="button" class="ds-btn sm" data-jump-id="' + esc(d.Intel_ID) + '">Jump to Target</button>',
        '  </div>',
        '  <div class="ds-actions">',
        '    <button type="button" class="ds-btn sm mint" data-apply-id="' + esc(d.Intel_ID) + '">Mark Applied</button>',
        '    <button type="button" class="ds-btn sm" data-dismiss-id="' + esc(d.Intel_ID) + '">Dismiss</button>',
        '  </div>',
        '</div>'
      );
      out.push('</article>');
    }
    out.push('</div>');
    return out.join('\n');
  }

  function renderSearchSubview() {
    var out = [];
    out.push('<div class="ds-filters">');
    for (var i = 0; i < PROVIDERS.length; i++) {
      var p = PROVIDERS[i];
      out.push('<button type="button" class="ds-chip' + (state.searchProvider === p.id ? ' active' : '') + '" data-provider="' + esc(p.id) + '">' + esc(p.label) + '</button>');
    }
    out.push('</div>');

    out.push(
      '<div class="ds-search-bar">',
      '  <input type="text" class="ds-input" id="ap-ds-search-input" value="' + esc(state.searchQuery) + '" placeholder="Search papers, primary sources, or prior art..." />',
      '  <button type="button" class="ds-btn primary" data-action="run-search">Search</button>',
      '</div>',
      '<div class="ds-filters">',
      '  <span class="ds-pill muted">Query Inversion:</span>',
      '  <button type="button" class="ds-btn sm" data-invert="neutral">Neutral Technical Synonyms</button>',
      '  <button type="button" class="ds-btn sm" data-invert="falsify">Falsification / Criticism</button>',
      '  <button type="button" class="ds-btn sm" data-invert="prior">Prior-Art / Ancestor</button>',
      '</div>'
    );

    if (state.searchStatus === 'loading') {
      out.push('<div class="ds-empty">Searching ' + esc(state.searchProvider) + '...</div>');
    } else if (state.searchStatus === 'offline' || state.searchStatus === 'error') {
      var deepLinks = buildDeepSearchLinks(state.searchQuery || seedQueryFromTarget(state.activeTarget) || 'philosophy');
      out.push(
        '<div class="ds-banner gold">',
        '  <span>' + esc(state.searchError || 'Live proxy unavailable.') + '</span>',
        '  <button type="button" class="ds-btn sm primary" data-action="queue-from-search">Queue for Gemini Instead</button>',
        '</div>',
        '<div class="ds-card">',
        '  <div class="ds-box-label">Direct Deep-Search Links</div>',
        '  <div class="ds-actions">'
      );
      for (var d = 0; d < deepLinks.length; d++) {
        out.push('<a class="ds-btn sm cyan" href="' + esc(deepLinks[d].url) + '" target="_blank" rel="noopener noreferrer">' + esc(deepLinks[d].name) + ' &nearr;</a>');
      }
      out.push('  </div></div>');
    } else if (state.searchStatus === 'ok') {
      if (state.searchResults.length === 0) {
        out.push('<div class="ds-empty">No results returned. Try a Query Inversion button or broaden keywords.</div>');
      } else {
        out.push('<div class="ds-list">');
        for (var r = 0; r < state.searchResults.length; r++) {
          var item = state.searchResults[r];
          var href = safeUrl(item.url);
          out.push(
            '<article class="ds-card">',
            '  <div class="ds-card-head">',
            '    <div>',
            '      <h3 class="ds-card-title">' + esc(item.title) + '</h3>',
            '      <div class="ds-meta-row">' + esc([item.provider, item.author, item.year, item.doi ? ('DOI: ' + item.doi) : '', item.ia_id ? ('IA: ' + item.ia_id) : ''].filter(Boolean).join(' · ')) + '</div>',
            '    </div>',
            (item.is_retracted ? '<span class="ds-pill rose">&#9888; RETRACTED</span>' : ''),
            '  </div>',
            (item.abstract ? '<p class="ds-body-text">' + esc(item.abstract) + '</p>' : ''),
            '  <div class="ds-card-foot">',
            (href ? '<a class="ds-link" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">Open Paper / Scan &nearr;</a>' : '<span></span>'),
            '    <button type="button" class="ds-btn sm primary" data-save-result="' + r + '">Save to Dossiers</button>',
            '  </div>',
            '</article>'
          );
        }
        out.push('</div>');
      }
    } else {
      out.push('<div class="ds-empty">Pre-seeded from active target. Click <strong>Search</strong> or apply a Query Inversion helper.</div>');
    }
    return out.join('\n');
  }

  function renderQueueSubview() {
    var out = [];
    var t = state.activeTarget;
    out.push(
      '<div class="ds-card" style="margin-bottom:14px;">',
      '  <div class="ds-box-label">Quick Dispatch Mission (' + esc(t.l_id || t.p_id || t.model_term || 'Global') + ')</div>',
      '  <div class="ds-form-grid">',
      '    <div class="ds-field">',
      '      <label for="ap-ds-mission-type">Mission Type</label>',
      '      <select class="ds-select" id="ap-ds-mission-type">'
    );
    for (var i = 0; i < MISSION_TYPES.length; i++) {
      out.push('<option value="' + esc(MISSION_TYPES[i]) + '">' + esc(MISSION_TYPES[i]) + '</option>');
    }
    out.push(
      '      </select>',
      '    </div>',
      '    <div class="ds-field">',
      '      <label for="ap-ds-mission-prio">Priority</label>',
      '      <select class="ds-select" id="ap-ds-mission-prio">',
      '        <option value="P0">P0 · Critical</option>',
      '        <option value="P1" selected>P1 · High</option>',
      '        <option value="P2">P2 · Normal</option>',
      '        <option value="P3">P3 · Low</option>',
      '      </select>',
      '    </div>',
      '    <div class="ds-field" style="grid-column:span 2;">',
      '      <label for="ap-ds-mission-note">Custom Question (optional)</label>',
      '      <input type="text" class="ds-input" id="ap-ds-mission-note" placeholder="Specific angle, claim, or thinker to audit..." />',
      '    </div>',
      '    <div><button type="button" class="ds-btn primary" data-action="dispatch-mission">Dispatch Mission</button></div>',
      '  </div>',
      '</div>',
      '<div class="ds-actions" style="margin-bottom:12px;">',
      '  <button type="button" class="ds-btn primary" data-action="copy-batch">Copy Research Batch for Gemini</button>',
      '  <button type="button" class="ds-btn cyan" data-action="sync-queue">Sync Queue</button>',
      '  <button type="button" class="ds-btn" data-action="export-outbox">Export Outbox JSON</button>',
      '  <span class="ds-pill muted">' + countQueuedMissions() + ' / ' + MAX_QUEUED_BATCH + ' QUEUED</span>',
      '</div>'
    );

    if (state.missions.length === 0) {
      out.push('<div class="ds-empty">No research missions queued yet.</div>');
    } else {
      out.push('<div class="ds-list">');
      for (var m = 0; m < state.missions.length; m++) {
        var ms = state.missions[m];
        var st = String(ms.Status || 'QUEUED').toUpperCase();
        var sCls = st === 'READY' ? 'mint' : (st === 'FAILED' ? 'rose' : (st === 'STALE' ? 'gold' : (st === 'IN_PROGRESS' ? 'cyan' : 'muted')));
        out.push(
          '<article class="ds-card">',
          '  <div class="ds-card-head">',
          '    <div>',
          '      <h3 class="ds-card-title">' + esc(ms.Mission_Type) + ' &middot; ' + esc(ms.L_ID || ms.P_ID || ms.Model_Term || 'Global') + '</h3>',
          '      <div class="ds-meta-row">',
          '        <span class="ds-pill ' + sCls + '">' + esc(st) + '</span>',
          '        <span class="ds-pill gold">' + esc(ms.Priority || 'P1') + '</span>',
          '        <span class="ds-mono">' + esc(ms.Mission_ID) + '</span>',
          (ms.Voice_Locked ? '<span class="ds-pill rose">&#128274; VOICE-LOCKED</span>' : ''),
          '      </div>',
          '    </div>',
          '    <button type="button" class="ds-btn sm" data-remove-mission="' + esc(ms.Mission_ID) + '">Remove</button>',
          '  </div>',
          (ms.Custom_Question ? '<p class="ds-body-text">' + esc(ms.Custom_Question) + '</p>' : ''),
          (ms.Target_Excerpt ? '<div class="ds-box"><div class="ds-box-label">Excerpt</div><p class="ds-body-text">' + esc(ms.Target_Excerpt) + '</p></div>' : ''),
          '</article>'
        );
      }
      out.push('</div>');
    }
    return out.join('\n');
  }

  function renderModalsHtml() {
    if (state.importModalOpen) {
      return [
        '<div class="ds-modal-backdrop" id="ap-ds-import-backdrop">',
        '  <div class="ds-modal" role="dialog" aria-modal="true" aria-label="Import Dossiers JSON">',
        '    <h3 class="ds-title">Import Dossiers JSON (Offline / Manual)</h3>',
        '    <textarea class="ds-textarea" id="ap-ds-import-ta" placeholder=\'[{"Intel_ID":"intl_1","Intel_Kind":"STEELMAN_CRITIC","P_ID":"P0896","P_Hash":"0a0409","Title":"..."}]\'></textarea>',
        '    <div class="ds-actions" style="justify-content:flex-end;">',
        '      <button type="button" class="ds-btn" data-action="close-import">Cancel</button>',
        '      <button type="button" class="ds-btn primary" data-action="confirm-import">Import Dossiers</button>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');
    }
    if (state.exportModalText !== null) {
      return [
        '<div class="ds-modal-backdrop" id="ap-ds-export-backdrop">',
        '  <div class="ds-modal" role="dialog" aria-modal="true" aria-label="Export Payload">',
        '    <h3 class="ds-title">Copy / Export Payload</h3>',
        '    <textarea class="ds-textarea" readonly id="ap-ds-export-ta">' + esc(state.exportModalText) + '</textarea>',
        '    <div class="ds-actions" style="justify-content:flex-end;">',
        '      <button type="button" class="ds-btn primary" data-action="close-export">Close</button>',
        '    </div>',
        '  </div>',
        '</div>'
      ].join('\n');
    }
    return '';
  }

  function render() {
    if (!state.container) return;
    injectStyles();

    var html = [];
    html.push('<section class="ds-root">');
    html.push(renderHeaderHtml());
    if (state.statusBanner) {
      html.push(
        '<div class="ds-banner ' + esc(state.statusBanner.type || 'gold') + '">',
        '  <span>' + esc(state.statusBanner.text) + '</span>',
        '  <button type="button" class="ds-btn sm" data-action="close-banner">&times;</button>',
        '</div>'
      );
    }
    html.push(renderSubnavHtml());
    if (state.subview === 'dossiers') html.push(renderDossiersSubview());
    else if (state.subview === 'search') html.push(renderSearchSubview());
    else html.push(renderQueueSubview());
    html.push(renderModalsHtml());
    html.push('</section>');

    state.container.innerHTML = html.join('\n');
    bindEvents();
  }

  function bindEvents() {
    var root = state.container;
    if (!root || typeof root.querySelectorAll !== 'function') return;

    // Subtabs
    var subtabs = root.querySelectorAll('[data-subview]');
    for (var i = 0; i < subtabs.length; i++) {
      subtabs[i].addEventListener('click', function () {
        state.subview = this.getAttribute('data-subview');
        if (state.subview === 'search' && !state.searchQuery) {
          state.searchQuery = seedQueryFromTarget(state.activeTarget);
        }
        render();
      });
    }

    // Filters
    var filters = root.querySelectorAll('[data-filter]');
    for (var f = 0; f < filters.length; f++) {
      filters[f].addEventListener('click', function () {
        state.filter = this.getAttribute('data-filter');
        render();
      });
    }

    // Providers
    var provs = root.querySelectorAll('[data-provider]');
    for (var p = 0; p < provs.length; p++) {
      provs[p].addEventListener('click', function () {
        state.searchProvider = this.getAttribute('data-provider');
        render();
        if ((state.searchQuery || '').trim()) runLiveSearch(true);
      });
    }

    // Query inversion
    var invs = root.querySelectorAll('[data-invert]');
    for (var iv = 0; iv < invs.length; iv++) {
      invs[iv].addEventListener('click', function () {
        applyQueryInversion(this.getAttribute('data-invert'));
      });
    }

    // Search input
    var searchInput = root.querySelector('#ap-ds-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.searchQuery = searchInput.value;
      });
      searchInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') runLiveSearch(false);
      });
    }

    // Action buttons
    var actions = root.querySelectorAll('[data-action]');
    for (var a = 0; a < actions.length; a++) {
      actions[a].addEventListener('click', function () {
        var act = this.getAttribute('data-action');
        if (act === 'pull-intel') handlePullIntel();
        else if (act === 'open-import') { state.importModalOpen = true; render(); }
        else if (act === 'close-import') { state.importModalOpen = false; render(); }
        else if (act === 'confirm-import') {
          var ta = root.querySelector('#ap-ds-import-ta');
          handleImportJsonText(ta ? ta.value : '');
        }
        else if (act === 'close-export') { state.exportModalText = null; render(); }
        else if (act === 'close-banner') { state.statusBanner = null; render(); }
        else if (act === 'toggle-stale') { state.showStale = !state.showStale; render(); }
        else if (act === 'setup-cloud') {
          if (global.CloudSync && typeof global.CloudSync.openModal === 'function') {
            global.CloudSync.openModal();
          } else {
            showToast('CloudSync module not loaded.');
          }
        }
        else if (act === 'run-search') runLiveSearch(false);
        else if (act === 'queue-from-search') {
          dispatchMission(state.activeTarget, 'PRIMARY_SOURCE', state.searchQuery, 'P1');
          state.subview = 'queue';
          render();
        }
        else if (act === 'dispatch-mission') {
          var mTypeEl = root.querySelector('#ap-ds-mission-type');
          var mPrioEl = root.querySelector('#ap-ds-mission-prio');
          var mNoteEl = root.querySelector('#ap-ds-mission-note');
          dispatchMission(
            state.activeTarget,
            mTypeEl ? mTypeEl.value : 'FACT_CHECK',
            mNoteEl ? mNoteEl.value : '',
            mPrioEl ? mPrioEl.value : 'P1'
          );
        }
        else if (act === 'copy-batch') copyBatchForGemini();
        else if (act === 'sync-queue') {
          if (global.CloudSync && typeof global.CloudSync.syncMissions === 'function') {
            Promise.resolve(global.CloudSync.syncMissions(state.missions)).then(function () {
              showToast('Synced research queue to CloudSync.');
            }).catch(function (err) {
              showToast('Sync error: ' + String((err && err.message) || err));
            });
          } else {
            showToast('CloudSync v2.0 syncMissions() unavailable. Use Export Outbox JSON.');
          }
        }
        else if (act === 'export-outbox') {
          state.exportModalText = JSON.stringify(state.missions, null, 2);
          render();
        }
      });
    }

    // Dossier card actions
    function findDossierById(id) {
      var all = IntelIndex.getAll();
      for (var k = 0; k < all.length; k++) {
        if (all[k].Intel_ID === id) return all[k];
      }
      return null;
    }

    var toCmdBtns = root.querySelectorAll('[data-to-cmd]');
    for (var tc = 0; tc < toCmdBtns.length; tc++) {
      toCmdBtns[tc].addEventListener('click', function () {
        var d = findDossierById(this.getAttribute('data-to-cmd'));
        if (d) turnCritiqueIntoCommand(d);
      });
    }

    var jumpBtns = root.querySelectorAll('[data-jump-id]');
    for (var jb = 0; jb < jumpBtns.length; jb++) {
      jumpBtns[jb].addEventListener('click', function () {
        var d = findDossierById(this.getAttribute('data-jump-id'));
        if (d) jumpToTargetFromDossier(d);
      });
    }

    var requeueBtns = root.querySelectorAll('[data-requeue-id]');
    for (var rq = 0; rq < requeueBtns.length; rq++) {
      requeueBtns[rq].addEventListener('click', function () {
        var d = findDossierById(this.getAttribute('data-requeue-id'));
        if (!d) return;
        dispatchMission({
          target_type: d.L_ID ? 'LINE' : (d.Model_Term && !d.P_ID ? 'MODEL' : 'PARA'),
          p_id: d.P_ID,
          p_hash: IntelIndex.getLiveParaHash(d.P_ID) || d.P_Hash,
          l_id: d.L_ID,
          l_hash: IntelIndex.getLiveLineHash(d.L_ID) || d.L_Hash,
          model_term: d.Model_Term,
          voice_locked: d.Voice_Locked
        }, d._category === 'novelty' ? 'PRIOR_ART_REBRAND' : (d._category === 'critic' ? 'STEELMAN_CRITIC' : 'FACT_CHECK'), 'Re-audit after hash drift: ' + d.Title, 'P1');
      });
    }

    function updateRawDossierStatus(id, nextStatus) {
      for (var k = 0; k < state.intelList.length; k++) {
        var item = state.intelList[k];
        var itemId = item.Intel_ID || item.intel_id || item.id;
        if (itemId === id) {
          item.Status = nextStatus;
          break;
        }
      }
      saveIntel();
      rebuildIndex();
      render();
    }

    var applyBtns = root.querySelectorAll('[data-apply-id]');
    for (var ap = 0; ap < applyBtns.length; ap++) {
      applyBtns[ap].addEventListener('click', function () {
        updateRawDossierStatus(this.getAttribute('data-apply-id'), 'APPLIED');
        showToast('Marked dossier as APPLIED.');
      });
    }

    var dismissBtns = root.querySelectorAll('[data-dismiss-id]');
    for (var dm = 0; dm < dismissBtns.length; dm++) {
      dismissBtns[dm].addEventListener('click', function () {
        updateRawDossierStatus(this.getAttribute('data-dismiss-id'), 'DISMISSED');
        showToast('Dismissed dossier.');
      });
    }

    var saveResBtns = root.querySelectorAll('[data-save-result]');
    for (var sr = 0; sr < saveResBtns.length; sr++) {
      saveResBtns[sr].addEventListener('click', function () {
        var idx = Number(this.getAttribute('data-save-result'));
        if (state.searchResults[idx]) saveSearchResultToDossiers(state.searchResults[idx]);
      });
    }

    var remBtns = root.querySelectorAll('[data-remove-mission]');
    for (var rm = 0; rm < remBtns.length; rm++) {
      remBtns[rm].addEventListener('click', function () {
        var mid = this.getAttribute('data-remove-mission');
        state.missions = state.missions.filter(function (x) { return x.Mission_ID !== mid; });
        saveMissions();
        render();
      });
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Public API: window.DialecticSourcesView                                   */
  /* -------------------------------------------------------------------------- */

  var DialecticSourcesView = {
    mount: function (container, bookGraph, mentalModels) {
      if (typeof container === 'string') {
        state.container = document.querySelector(container) || document.getElementById(container.replace(/^#/, '')) || null;
      } else {
        state.container = container || null;
      }
      state.bookGraph = bookGraph || null;
      state.mentalModels = mentalModels || null;
      loadPersistedData();
      rebuildIndex();
      render();
      return DialecticSourcesView;
    },

    openForTarget: function (target, subview) {
      state.activeTarget = normalizeTarget(target);
      if (subview === 'dossiers' || subview === 'search' || subview === 'queue') {
        state.subview = subview;
      } else {
        state.subview = 'dossiers';
      }
      if (state.subview === 'dossiers') {
        state.filter = 'target';
      } else if (state.subview === 'search') {
        state.searchQuery = seedQueryFromTarget(state.activeTarget);
      }
      render();
      return DialecticSourcesView;
    },

    quickLookup: function (target) {
      state.activeTarget = normalizeTarget(target);
      state.subview = 'search';
      state.searchQuery = seedQueryFromTarget(state.activeTarget);
      render();
      runLiveSearch(true);
      return DialecticSourcesView;
    },

    queueMission: function (target, missionType, customNote) {
      return dispatchMission(target || state.activeTarget, missionType, customNote, 'P1');
    },

    refresh: function () {
      loadPersistedData();
      rebuildIndex();
      render();
      return DialecticSourcesView;
    }
  };

  global.IntelIndex = IntelIndex;
  global.DialecticSourcesView = DialecticSourcesView;
})(typeof window !== 'undefined' ? window : this);
