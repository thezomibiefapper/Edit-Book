/* ==========================================================================
   ANTI-PHILOSOPHY - Quantum Manuscript Engine ("Quantum Lab", Alt+Q)
   5 read-only editorial intelligence instruments inside one frosted modal:
     1. What-If Book Surgeon (Live 85k Cut Simulator)
     2. Conceptual DNA Fingerprint & Section Radar
     3. Rhetorical Voltage ECG (Full-Book Heartbeat)
     4. Boardroom Cross-Examination (Steelman & Hostile Critic)
     5. Curated Reader Tracks (4 Alternate Book Editions)
   Strictly read-only on window.BOOK_GRAPH and window.MENTAL_MODELS.
   Zero external network calls. Zero audio capture APIs.
   ========================================================================== */
(function (root) {
  'use strict';

  var MODAL_ID = 'qe-modal-backdrop';
  var STYLE_ID = 'qe-styles';
  var BTN_ID = 'qe-topbar-btn';
  var PILL_ID = 'qe-floating-pill';
  var WPM = 235;
  var DEFAULT_SECTIONS = [
    'AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06', 'CH07',
    'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14', 'EPILOGUE', 'CHEAT'
  ];

  var SECTION_COLORS = [
    '#d4af6a', '#e0be7c', '#c9a25e', '#b99352', '#a88449', '#e07a5f',
    '#d66d56', '#67c5e8', '#4fb3d9', '#3fa0c7', '#52c79a', '#3fb487',
    '#b197fc', '#9b7ef5', '#876be6', '#e8c987', '#7dd3fc', '#6ee7b7'
  ];

  var STOPWORDS = new Set([
    'the','and','that','this','with','from','your','have','will','what','when',
    'where','which','their','there','these','those','about','would','could',
    'should','into','over','under','more','most','some','such','than','then',
    'them','they','were','been','being','also','just','only','very','even',
    'like','make','made','does','done','doing','did','not','are','for','was',
    'but','you','all','can','had','has','her','him','his','how','its','let',
    'may','our','out','own','put','say','she','too','use','way','who','why',
    'yet','one','two','three','first','second','other','much','many','same',
    'here','back','down','well','now','still','because','while','before',
    'after','between','through','during','without','again','always','never',
    'every','each','both','other','people','person','life','world','thing',
    'things','know','think','feel','want','need','look','time','good','real',
    'true','actually','really','something','nothing','everything','anything',
    'someone','anyone','himself','herself','itself','yourself','myself',
    'themselves','going','come','came','take','took','give','gave','keep',
    'kept','call','called','mean','means','meant','said','says','talk',
    'talking','read','book','chapter','idea','point','part','kind','sort',
    'case','fact','mind','self','body','work','hard','long','right','left',
    'own','might','must','else','once','ever','whether','though','although',
    'rather','instead','however','within','across','toward','towards','around',
    'simply','literally','already','enough','almost','maybe','perhaps'
  ]);

  var PIVOT_WORDS = [
    'but', 'yet', 'instead', 'never', 'however', 'actually', 'rather',
    'neither', 'nor', 'except', 'unless', 'wrong', 'false', 'myth',
    'refuse', 'reject', 'breaks', 'fails', 'collapse', 'dead', 'illusion',
    'contradiction', 'paradox', 'still', 'unlike', 'whereas', 'truth'
  ];
  var PIVOT_SET = new Set(PIVOT_WORDS);

  var ABSOLUTE_CLAIM_RE = /\b(always|never|every(?:one|body|thing)?|no\s+one|nobody|nothing|impossible|inevitab(?:le|ly)|proves?|undeniabl[ey]|certainly|obviously|clearly|purely|strictly\s+impossible|all\s+humans|biology\s+says|science\s+shows|evolution\s+designed|100%)\b/gi;
  var CAUSAL_LEAP_RE = /\b(therefore|thus|hence|consequently|means\s+that|proves\s+that|which\s+makes|so\s+you\s+must|so\s+we\s+must|implies\s+that|it\s+follows|that\s+is\s+why)\b/gi;

  var state = {
    isOpen: false,
    panel: 'surgeon', // surgeon | dna | ecg | crossexam | tracks
    lastTarget: null, // { type: 'PARA'|'MODEL', p_id, model_term, section }
    surgeon: {
      minRank: 8,
      includeBackmatter: false,
      trimDeadWood: true,
      mergeChokeParas: false,
      targetWords: 85000,
      sectionModes: {}, // sec -> 'rules' | 'keep' | 'backmatter'
      pinnedPids: new Set(),
      showOrphansOnlyPillars: false
    },
    dna: {
      secA: 'CH01',
      secB: 'CH14'
    },
    ecg: {
      range: 'ALL', // ALL | LOCKED | MID | LATE
      hoverPid: null,
      showVoiceMarkers: true
    },
    crossexam: {
      query: '',
      selectedType: 'PARA',
      selectedId: null,
      lockedIntent: 'FACT_CHECK'
    },
    tracks: {
      activeId: 'speedrun',
      filterSec: 'ALL',
      search: ''
    },
    cache: null,
    observer: null,
    resizeHandler: null,
    busUnsub: []
  };

  /* ------------------------------------------------------------------------
     Utility helpers
     ------------------------------------------------------------------------ */
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(n) {
    var x = Number(n) || 0;
    return Math.round(x).toLocaleString('en-US');
  }

  function fmtReadTime(words, wpm) {
    var mins = Math.max(1, Math.round((Number(words) || 0) / (wpm || WPM)));
    if (mins < 60) return mins + 'm';
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    return h + 'h ' + (m < 10 ? '0' : '') + m + 'm';
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function truncate(str, n) {
    var s = String(str || '').replace(/\s+/g, ' ').trim();
    if (s.length <= n) return s;
    return s.slice(0, Math.max(0, n - 3)).trim() + '...';
  }

  function getParagraphText(p) {
    if (!p) return '';
    if (Array.isArray(p.lines) && p.lines.length) {
      return p.lines.map(function (l) { return l && l.text ? l.text : ''; }).join(' ').replace(/\s+/g, ' ').trim();
    }
    return String(p.summary || '').trim();
  }

  function tokenizeWords(text) {
    return String(text || '').toLowerCase().match(/[a-z][a-z'\u2019-]{2,}/g) || [];
  }

  function splitSentences(text) {
    var raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (!raw) return [];
    return raw.split(/(?<=[.!?])\s+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function toast(msg, tone) {
    if (root.StudioBus && typeof root.StudioBus.toast === 'function') {
      root.StudioBus.toast(msg, tone || 'info');
      return;
    }
    var el = document.createElement('div');
    el.textContent = msg;
    el.style.cssText = [
      'position:fixed', 'bottom:22px', 'right:22px', 'z-index:1300',
      'padding:10px 14px', 'border-radius:10px',
      'background:var(--bg-panel-elevated, rgba(24,24,30,0.95))',
      'color:var(--ink-primary, #f5f1e8)',
      'border:1px solid var(--border-subtle, rgba(212,175,106,0.28))',
      'font:500 12px/1.3 var(--font-sans, sans-serif)',
      'box-shadow:0 12px 32px rgba(0,0,0,0.5)'
    ].join(';');
    document.body.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
  }

  function copyText(text, label) {
    var str = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(str).then(function () {
        toast((label || 'Copied') + ' to clipboard.', 'success');
      }).catch(function () {
        fallbackCopy(str, label);
      });
    } else {
      fallbackCopy(str, label);
    }
  }

  function fallbackCopy(str, label) {
    var ta = document.createElement('textarea');
    ta.value = str;
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast((label || 'Copied') + ' to clipboard.', 'success');
    } catch (e) {
      toast('Clipboard unavailable.', 'warning');
    }
    if (ta.parentNode) ta.parentNode.removeChild(ta);
  }

  function isTypingTarget(el) {
    if (!el) return false;
    var tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function getBookGraph() {
    return root.BOOK_GRAPH || { paragraphs: [], edges: [], lexicon: [] };
  }

  function getMentalModels() {
    return root.MENTAL_MODELS || { section_order: DEFAULT_SECTIONS, models: [] };
  }

  function goPara(pid, closeAfter) {
    if (!pid) return;
    var idx = ensureIndex();
    var p = idx.paraById.get(pid);
    state.lastTarget = { type: 'PARA', p_id: pid, section: p ? p.section : null, model_term: null };
    if (closeAfter !== false) close();
    if (root.StudioBus && typeof root.StudioBus.goPara === 'function') {
      root.StudioBus.goPara(pid);
      toast('Jumped to ' + pid + (p ? ' (' + p.section + ')' : ''), 'info');
    } else {
      toast('Selected ' + pid + ' (StudioBus.goPara unavailable)', 'warning');
    }
  }

  function goModel(term, closeAfter) {
    if (!term) return;
    var idx = ensureIndex();
    var m = idx.modelByTerm.get(term);
    state.lastTarget = { type: 'MODEL', model_term: term, p_id: m ? m.defining_p_id : null, section: m ? m.defining_section : null };
    if (closeAfter !== false) close();
    if (root.StudioBus && typeof root.StudioBus.goModel === 'function') {
      root.StudioBus.goModel(term);
      toast('Opened model: ' + term, 'info');
    } else if (m && m.defining_p_id && root.StudioBus && typeof root.StudioBus.goPara === 'function') {
      root.StudioBus.goPara(m.defining_p_id);
    } else {
      toast('Model: ' + term, 'info');
    }
  }

  function goManuscript(sec, pid) {
    close();
    if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
      root.StudioBus.goManuscript(sec, pid);
      toast('Opened Manuscript at ' + (pid || sec), 'info');
    } else if (pid && root.StudioBus && typeof root.StudioBus.goPara === 'function') {
      root.StudioBus.goPara(pid);
    }
  }

  function goWorkMode(sec, pid) {
    close();
    if (root.WorkMode && typeof root.WorkMode.open === 'function') {
      try {
        root.WorkMode.open({ section: sec, p_id: pid });
        toast('Opened Work Mode at ' + (pid || sec), 'info');
        return;
      } catch (e) { /* fall through */ }
    }
    if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
      root.StudioBus.goManuscript(sec, pid);
      toast('Opened Manuscript at ' + (pid || sec), 'info');
    } else {
      goPara(pid, true);
    }
  }

  function getActiveBookTarget() {
    if (root.CommandDock && typeof root.CommandDock.getTarget === 'function') {
      try {
        var ct = root.CommandDock.getTarget();
        if (ct && (ct.model_term || ct.p_id)) {
          return {
            type: ct.model_term && ct.target_type === 'MODEL' ? 'MODEL' : 'PARA',
            p_id: ct.p_id || null,
            model_term: ct.model_term || null,
            section: ct.section || null
          };
        }
      } catch (e) { /* ignore */ }
    }
    if (state.lastTarget && (state.lastTarget.p_id || state.lastTarget.model_term)) {
      return Object.assign({}, state.lastTarget);
    }
    return null;
  }

  /* ------------------------------------------------------------------------
     Read-only Indexing & Precomputation Cache (Zero Mutation!)
     ------------------------------------------------------------------------ */
  function ensureIndex() {
    var bg = getBookGraph();
    var mm = getMentalModels();
    var paras = Array.isArray(bg.paragraphs) ? bg.paragraphs : [];
    if (state.cache && state.cache.paraCount === paras.length && state.cache.sourceRef === paras) {
      return state.cache;
    }

    var secOrder = Array.isArray(mm.section_order) && mm.section_order.length
      ? mm.section_order.slice()
      : DEFAULT_SECTIONS.slice();
    var secIdxMap = new Map();
    secOrder.forEach(function (s, i) { secIdxMap.set(s, i); });

    var paraById = new Map();
    var paraPosById = new Map();
    var sectionParas = new Map();
    var sectionColorMap = new Map();
    var sectionMeta = new Map();

    secOrder.forEach(function (s, i) {
      sectionParas.set(s, []);
      sectionColorMap.set(s, SECTION_COLORS[i % SECTION_COLORS.length]);
      sectionMeta.set(s, {
        section: s,
        title: s,
        words: 0,
        paras: 0,
        proseParas: 0,
        voiceProtected: 0,
        keyLines: 0,
        rankSum: 0
      });
    });

    var totalWords = 0;
    var totalVoiceLocked = 0;
    var textByPid = new Map();
    var tokenFreqByPid = new Map();
    var dfMap = new Map();

    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      paraById.set(p.p_id, p);
      paraPosById.set(p.p_id, i);
      if (!sectionParas.has(p.section)) {
        secOrder.push(p.section);
        secIdxMap.set(p.section, secOrder.length - 1);
        sectionParas.set(p.section, []);
        sectionColorMap.set(p.section, SECTION_COLORS[(secOrder.length - 1) % SECTION_COLORS.length]);
        sectionMeta.set(p.section, {
          section: p.section, title: p.section_title || p.section,
          words: 0, paras: 0, proseParas: 0, voiceProtected: 0, keyLines: 0, rankSum: 0
        });
      }
      sectionParas.get(p.section).push(p);
      var meta = sectionMeta.get(p.section);
      if (meta.title === p.section && p.section_title) meta.title = p.section_title;
      var wc = Number(p.word_count) || 0;
      meta.words += wc;
      meta.paras += 1;
      if (!p.is_heading) meta.proseParas += 1;
      if (p.voice_protected) {
        meta.voiceProtected += 1;
        totalVoiceLocked += 1;
      }
      meta.keyLines += Array.isArray(p.key_lines) ? p.key_lines.length : 0;
      meta.rankSum += Number(p.load_bearing_rank) || 0;
      totalWords += wc;

      var txt = getParagraphText(p);
      textByPid.set(p.p_id, txt);

      if (!p.is_heading && wc >= 18) {
        var toks = tokenizeWords(txt);
        var seen = new Set();
        var clean = [];
        for (var t = 0; t < toks.length; t++) {
          var w = toks[t];
          if (w.length < 4 || STOPWORDS.has(w)) continue;
          clean.push(w);
          if (!seen.has(w)) {
            seen.add(w);
            dfMap.set(w, (dfMap.get(w) || 0) + 1);
          }
        }
        tokenFreqByPid.set(p.p_id, seen);
      }
    }

    var lexicon = Array.isArray(bg.lexicon) ? bg.lexicon : [];
    var lexByTerm = new Map();
    var lexByLower = new Map();
    lexicon.forEach(function (entry) {
      if (!entry || !entry.term) return;
      lexByTerm.set(entry.term, entry);
      lexByLower.set(entry.term.toLowerCase(), entry);
      if (Array.isArray(entry.aliases)) {
        entry.aliases.forEach(function (a) {
          if (a && !lexByLower.has(a.toLowerCase())) lexByLower.set(a.toLowerCase(), entry);
        });
      }
    });

    var models = Array.isArray(mm.models) ? mm.models : [];
    var modelByTerm = new Map();
    var modelByLower = new Map();
    models.forEach(function (m) {
      if (!m || !m.term) return;
      modelByTerm.set(m.term, m);
      modelByLower.set(m.term.toLowerCase(), m);
    });

    var edges = Array.isArray(bg.edges) ? bg.edges : [];
    var inEdges = new Map();
    var outEdges = new Map();
    edges.forEach(function (e) {
      if (!e || !e.source || !e.target) return;
      if (!outEdges.has(e.source)) outEdges.set(e.source, []);
      outEdges.get(e.source).push(e);
      if (!inEdges.has(e.target)) inEdges.set(e.target, []);
      inEdges.get(e.target).push(e);
    });

    var rareMaxDf = Math.max(8, Math.floor(paras.length * 0.085));
    var rareSetByPid = new Map();
    tokenFreqByPid.forEach(function (seen, pid) {
      var rare = [];
      seen.forEach(function (w) {
        var df = dfMap.get(w) || 0;
        if (df >= 2 && df <= rareMaxDf) rare.push(w);
      });
      if (rare.length) rareSetByPid.set(pid, new Set(rare));
    });

    var ecg = computeECGData(paras, textByPid, secIdxMap, sectionColorMap);

    state.cache = {
      sourceRef: paras,
      paraCount: paras.length,
      paras: paras,
      edges: edges,
      lexicon: lexicon,
      models: models,
      secOrder: secOrder,
      secIdxMap: secIdxMap,
      sectionParas: sectionParas,
      sectionColorMap: sectionColorMap,
      sectionMeta: sectionMeta,
      paraById: paraById,
      paraPosById: paraPosById,
      textByPid: textByPid,
      rareSetByPid: rareSetByPid,
      dfMap: dfMap,
      lexByTerm: lexByTerm,
      lexByLower: lexByLower,
      modelByTerm: modelByTerm,
      modelByLower: modelByLower,
      inEdges: inEdges,
      outEdges: outEdges,
      totalWords: totalWords,
      totalVoiceLocked: totalVoiceLocked,
      ecg: ecg,
      echoCache: new Map(),
      tracks: null
    };
    return state.cache;
  }

  /* ------------------------------------------------------------------------
     Compute: Rhetorical Voltage ECG (all 1,288 paragraphs)
     ------------------------------------------------------------------------ */
  function computeECGData(paras, textByPid, secIdxMap, sectionColorMap) {
    var points = [];
    var rawScores = [];

    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      var text = textByPid.get(p.p_id) || '';
      var wc = Math.max(1, Number(p.word_count) || tokenizeWords(text).length || 1);

      if (p.is_heading) {
        points.push({
          idx: i,
          p_id: p.p_id,
          section: p.section,
          secIdx: secIdxMap.get(p.section) || 0,
          color: sectionColorMap.get(p.section) || '#d4af6a',
          word_count: wc,
          is_heading: true,
          voice_protected: !!p.voice_protected,
          voltage: 8,
          raw: 0,
          qCount: 0,
          pivots: [],
          variance: 0,
          lexDensity: 0,
          keyRatio: 0,
          excerpt: truncate(text || p.summary || p.section_title, 140)
        });
        continue;
      }

      var sentences = splitSentences(text);
      var lens = sentences.map(function (s) {
        return Math.max(1, (s.match(/\S+/g) || []).length);
      });
      var meanLen = lens.length ? lens.reduce(function (a, b) { return a + b; }, 0) / lens.length : wc;
      var varSum = 0;
      var shortPunch = 0;
      for (var k = 0; k < lens.length; k++) {
        var d = lens[k] - meanLen;
        varSum += d * d;
        if (lens[k] <= 8) shortPunch++;
      }
      var stdLen = lens.length > 1 ? Math.sqrt(varSum / lens.length) : (wc <= 14 ? 8 : 0);
      var shortRatio = lens.length ? shortPunch / lens.length : (wc <= 10 ? 1 : 0);

      var qCount = (text.match(/\?/g) || []).length;
      var exclCount = (text.match(/!/g) || []).length;

      var toks = tokenizeWords(text);
      var uniqueToks = new Set();
      var foundPivots = [];
      var pivotCount = 0;
      for (var j = 0; j < toks.length; j++) {
        var w = toks[j];
        uniqueToks.add(w);
        if (PIVOT_SET.has(w)) {
          pivotCount++;
          if (foundPivots.length < 5 && foundPivots.indexOf(w) === -1) foundPivots.push(w);
        }
      }

      var lexDensity = toks.length ? uniqueToks.size / toks.length : 0.4;
      var keyCount = Array.isArray(p.key_lines) ? p.key_lines.length : 0;
      var lineCount = Math.max(1, Number(p.line_count) || (Array.isArray(p.lines) ? p.lines.length : 1));
      var keyRatio = Math.min(1, keyCount / lineCount);

      var punchComponent = clamp((stdLen / 16) * 0.6 + shortRatio * 0.4, 0, 1.35);
      var qComponent = clamp((qCount / Math.max(1, wc / 45)) * 0.65 + (exclCount > 0 ? 0.15 : 0), 0, 1.25);
      var pivotComponent = clamp(pivotCount / Math.max(1.2, wc / 28), 0, 1.35);
      var lexComponent = clamp((lexDensity - 0.35) / 0.45, 0, 1.15);
      var keyComponent = clamp(keyRatio * 1.45 + (p.load_bearing_rank || 0) * 0.03, 0, 1.25);

      var raw = punchComponent * 0.24 + qComponent * 0.17 + pivotComponent * 0.25 + lexComponent * 0.15 + keyComponent * 0.19;
      rawScores.push(raw);

      points.push({
        idx: i,
        p_id: p.p_id,
        section: p.section,
        secIdx: secIdxMap.get(p.section) || 0,
        color: sectionColorMap.get(p.section) || '#d4af6a',
        word_count: wc,
        is_heading: false,
        voice_protected: !!p.voice_protected,
        voltage: 0,
        raw: raw,
        qCount: qCount,
        pivots: foundPivots,
        variance: Math.round(stdLen * 10) / 10,
        lexDensity: Math.round(lexDensity * 100),
        keyRatio: Math.round(keyRatio * 100),
        excerpt: truncate(text || p.summary, 150)
      });
    }

    var sorted = rawScores.slice().sort(function (a, b) { return a - b; });
    var lo = sorted[Math.floor(sorted.length * 0.02)] || 0;
    var hi = sorted[Math.floor(sorted.length * 0.99)] || 1;
    var span = Math.max(0.15, hi - lo);

    var proseVolts = [];
    for (var m = 0; m < points.length; m++) {
      var pt = points[m];
      if (pt.is_heading) continue;
      pt.voltage = Math.round(clamp(((pt.raw - lo) / span) * 88 + 8, 4, 100));
      proseVolts.push(pt.voltage);
    }

    var pvSorted = proseVolts.slice().sort(function (a, b) { return a - b; });
    var medianV = pvSorted[Math.floor(pvSorted.length * 0.5)] || 42;
    var flatThreshold = Math.min(34, medianV - 6);

    var spikes = points
      .filter(function (pt) { return !pt.is_heading; })
      .sort(function (a, b) { return b.voltage - a.voltage; })
      .slice(0, 12);

    var flatlines = [];
    var run = [];
    function flushRun() {
      if (run.length >= 4) {
        var wTotal = 0;
        var vTotal = 0;
        for (var r = 0; r < run.length; r++) {
          wTotal += run[r].word_count;
          vTotal += run[r].voltage;
        }
        flatlines.push({
          startPid: run[0].p_id,
          endPid: run[run.length - 1].p_id,
          section: run[0].section,
          endSection: run[run.length - 1].section,
          count: run.length,
          words: wTotal,
          avgVoltage: Math.round(vTotal / run.length),
          voiceProtected: run.some(function (x) { return x.voice_protected; })
        });
      }
      run = [];
    }

    for (var q = 0; q < points.length; q++) {
      var cur = points[q];
      if (cur.is_heading) {
        flushRun();
        continue;
      }
      if (cur.voltage <= flatThreshold && cur.variance <= 10.5) {
        if (run.length && run[run.length - 1].section !== cur.section) flushRun();
        run.push(cur);
      } else {
        flushRun();
      }
    }
    flushRun();
    flatlines.sort(function (a, b) { return b.words - a.words; });

    var sectionBreaks = [];
    var lastSec = null;
    for (var s = 0; s < points.length; s++) {
      if (points[s].section !== lastSec) {
        sectionBreaks.push({ section: points[s].section, idx: s, color: points[s].color });
        lastSec = points[s].section;
      }
    }

    return {
      points: points,
      spikes: spikes,
      flatlines: flatlines.slice(0, 10),
      medianV: medianV,
      flatThreshold: flatThreshold,
      sectionBreaks: sectionBreaks
    };
  }

  /* ------------------------------------------------------------------------
     Compute: Panel 1 - What-If Book Surgeon
     ------------------------------------------------------------------------ */
  function computeSurgeon() {
    var idx = ensureIndex();
    var cfg = state.surgeon;
    var keptParas = [];
    var backmatterParas = [];
    var cutParas = [];
    var keptIds = new Set();
    var voiceKept = 0;
    var keptWords = 0;
    var backmatterWords = 0;
    var cutWords = 0;
    var mergedCount = 0;
    var mergedSavings = 0;

    var secStats = new Map();
    idx.secOrder.forEach(function (sec) {
      var m = idx.sectionMeta.get(sec);
      secStats.set(sec, {
        section: sec,
        title: m ? m.title : sec,
        baseWords: m ? m.words : 0,
        keptWords: 0,
        backmatterWords: 0,
        cutWords: 0,
        keptCount: 0,
        backmatterCount: 0,
        cutCount: 0,
        voiceLocked: m ? m.voiceProtected : 0
      });
    });

    for (var i = 0; i < idx.paras.length; i++) {
      var p = idx.paras[i];
      var wc = Number(p.word_count) || 0;
      var st = secStats.get(p.section);
      var mode = cfg.sectionModes[p.section] || 'rules';
      var pinned = cfg.pinnedPids.has(p.p_id);

      var bucket = 'keep';
      if (p.voice_protected || pinned) {
        bucket = 'keep';
      } else if (p.section === 'CHEAT') {
        bucket = cfg.includeBackmatter ? 'keep' : 'backmatter';
      } else if (mode === 'keep') {
        bucket = 'keep';
      } else if (mode === 'backmatter') {
        bucket = 'backmatter';
      } else {
        if (p.is_heading) {
          bucket = 'keep';
        } else {
          var isDeadWood = (Number(p.in_degree) || 0) === 0 && (Number(p.out_degree) || 0) === 0 && (Number(p.load_bearing_rank) || 0) <= 4;
          if (cfg.trimDeadWood && isDeadWood) {
            bucket = 'cut';
          } else if ((Number(p.load_bearing_rank) || 0) < cfg.minRank) {
            bucket = 'backmatter';
          } else {
            bucket = 'keep';
          }
        }
      }

      if (bucket === 'keep') {
        var effectiveWords = wc;
        if (cfg.mergeChokeParas && !p.voice_protected && !p.is_heading && (Number(p.composite_score) || 0) <= 4 && wc >= 100 && !pinned) {
          var save = Math.round(wc * 0.38);
          effectiveWords = wc - save;
          mergedCount++;
          mergedSavings += save;
        }
        keptParas.push(p);
        keptIds.add(p.p_id);
        keptWords += effectiveWords;
        st.keptWords += effectiveWords;
        st.keptCount += 1;
        if (p.voice_protected) voiceKept += 1;
      } else if (bucket === 'backmatter') {
        backmatterParas.push(p);
        backmatterWords += wc;
        st.backmatterWords += wc;
        st.backmatterCount += 1;
      } else {
        cutParas.push(p);
        cutWords += wc;
        st.cutWords += wc;
        st.cutCount += 1;
      }
    }

    var totalConcepts = idx.lexicon.length;
    var retainedConcepts = 0;
    var orphanedConcepts = [];

    for (var j = 0; j < idx.lexicon.length; j++) {
      var entry = idx.lexicon[j];
      var defKept = entry.defining_p_id && keptIds.has(entry.defining_p_id);
      var anyIntroKept = Array.isArray(entry.introduced_in_pids) && entry.introduced_in_pids.some(function (id) { return keptIds.has(id); });
      var anyRefKept = Array.isArray(entry.referenced_in_pids) && entry.referenced_in_pids.some(function (id) { return keptIds.has(id); });

      if (defKept || anyIntroKept || anyRefKept) {
        retainedConcepts++;
      }
      if (!defKept && entry.defining_p_id) {
        orphanedConcepts.push({
          term: entry.term,
          spine_tier: entry.spine_tier || 'supporting',
          category: entry.category || '',
          defining_p_id: entry.defining_p_id,
          defining_section: entry.defining_section || '',
          refCount: Number(entry.reference_count) || 0,
          completelyGone: !(anyIntroKept || anyRefKept)
        });
      }
    }

    orphanedConcepts.sort(function (a, b) {
      if (a.spine_tier === 'pillar' && b.spine_tier !== 'pillar') return -1;
      if (b.spine_tier === 'pillar' && a.spine_tier !== 'pillar') return 1;
      if (a.completelyGone !== b.completelyGone) return a.completelyGone ? -1 : 1;
      return b.refCount - a.refCount;
    });

    var coveragePct = totalConcepts ? Math.round((retainedConcepts / totalConcepts) * 1000) / 10 : 100;
    var wordsSaved = Math.max(0, idx.totalWords - keptWords);
    var deltaTarget = keptWords - cfg.targetWords;

    return {
      totalWords: idx.totalWords,
      keptWords: keptWords,
      backmatterWords: backmatterWords,
      cutWords: cutWords,
      wordsSaved: wordsSaved,
      deltaTarget: deltaTarget,
      mergedCount: mergedCount,
      mergedSavings: mergedSavings,
      keptCount: keptParas.length,
      backmatterCount: backmatterParas.length,
      cutCount: cutParas.length,
      voiceKept: voiceKept,
      totalVoiceLocked: idx.totalVoiceLocked,
      totalConcepts: totalConcepts,
      retainedConcepts: retainedConcepts,
      coveragePct: coveragePct,
      orphanedConcepts: orphanedConcepts,
      secStats: idx.secOrder.map(function (s) { return secStats.get(s); })
    };
  }

  /* ------------------------------------------------------------------------
     Compute: Panel 2 - Conceptual DNA Fingerprint & Semantic Echoes
     ------------------------------------------------------------------------ */
  function computeSectionVector(sec) {
    var idx = ensureIndex();
    var paras = idx.sectionParas.get(sec) || [];
    var prose = paras.filter(function (p) { return !p.is_heading; });
    var words = 0;
    var qMarks = 0;
    var pivots = 0;
    var rankSum = 0;
    var keyLines = 0;
    var conceptHits = new Map();

    var domMethod = 0;
    var domOriginal = 0;
    var domIndian = 0;
    var domCog = 0;
    var domPsych = 0;

    prose.forEach(function (p) {
      var wc = Number(p.word_count) || 0;
      words += wc;
      rankSum += Number(p.load_bearing_rank) || 0;
      keyLines += Array.isArray(p.key_lines) ? p.key_lines.length : 0;

      var txt = idx.textByPid.get(p.p_id) || '';
      qMarks += (txt.match(/\?/g) || []).length;
      var toks = tokenizeWords(txt);
      for (var i = 0; i < toks.length; i++) {
        if (PIVOT_SET.has(toks[i])) pivots++;
      }

      var allTerms = [].concat(p.concepts_introduced || [], p.concepts_referenced || []);
      allTerms.forEach(function (t) {
        if (!t) return;
        conceptHits.set(t, (conceptHits.get(t) || 0) + 1);
        var lex = idx.lexByTerm.get(t) || idx.lexByLower.get(t.toLowerCase());
        var mod = idx.modelByTerm.get(t) || idx.modelByLower.get(t.toLowerCase());
        var cat = lex ? lex.category : '';
        var dom = mod ? mod.domain : '';
        if (cat === 'original_framework' || dom === 'mmp' || dom === 'compass' || dom === 'temporal') domOriginal++;
        if (cat === 'indian_philosophy' || dom === 'backbone_indian_philosophy') domIndian++;
        if (cat === 'cognitive_science' || dom === 'backbone_cognitive_science') domCog++;
        if (cat === 'psychoanalysis' || dom === 'backbone_psychoanalysis') domPsych++;
        if (cat === 'logic_rhetoric' || cat === 'philosophical_concept' || dom === 'method' || dom === 'epistemic') domMethod++;
      });
    });

    var kWords = Math.max(0.5, words / 1000);
    var avgRank = prose.length ? rankSum / prose.length : 0;
    var keyDensity = prose.length ? keyLines / prose.length : 0;

    return {
      section: sec,
      words: words,
      proseCount: prose.length,
      conceptHits: conceptHits,
      raw: {
        method: domMethod / kWords,
        original: domOriginal / kWords,
        indian: domIndian / kWords,
        cogsci: domCog / kWords,
        psych: domPsych / kWords,
        pivot: pivots / kWords,
        question: qMarks / kWords,
        loadBearing: avgRank * 10 + keyDensity * 8
      }
    };
  }

  function computeDNA(secA, secB) {
    var idx = ensureIndex();
    var vecA = computeSectionVector(secA);
    var vecB = computeSectionVector(secB);

    var axes = [
      { key: 'method', label: 'Method / Logic', cap: 16 },
      { key: 'original', label: 'Original Theory', cap: 12 },
      { key: 'indian', label: 'Indian Phil.', cap: 6 },
      { key: 'cogsci', label: 'CogSci / Bio', cap: 8 },
      { key: 'psych', label: 'Psychoanalysis', cap: 6 },
      { key: 'pivot', label: 'Contrast Pivot', cap: 24 },
      { key: 'question', label: 'Question Rate', cap: 10 },
      { key: 'loadBearing', label: 'Load-Bearing', cap: 100 }
    ];

    var normA = {};
    var normB = {};
    axes.forEach(function (ax) {
      var dynMax = Math.max(ax.cap, vecA.raw[ax.key], vecB.raw[ax.key]);
      normA[ax.key] = Math.round(clamp((vecA.raw[ax.key] / dynMax) * 100, 4, 100));
      normB[ax.key] = Math.round(clamp((vecB.raw[ax.key] / dynMax) * 100, 4, 100));
    });

    var shared = [];
    var onlyA = [];
    var onlyB = [];
    var allConcepts = new Set();
    vecA.conceptHits.forEach(function (_, k) { allConcepts.add(k); });
    vecB.conceptHits.forEach(function (_, k) { allConcepts.add(k); });

    allConcepts.forEach(function (term) {
      var cA = vecA.conceptHits.get(term) || 0;
      var cB = vecB.conceptHits.get(term) || 0;
      var lex = idx.lexByTerm.get(term) || idx.lexByLower.get(term.toLowerCase());
      var defPid = lex ? lex.defining_p_id : null;
      var isModel = idx.modelByTerm.has(term) || idx.modelByLower.has(term.toLowerCase());
      if (cA > 0 && cB > 0) shared.push({ term: term, a: cA, b: cB, total: cA + cB, defPid: defPid, isModel: isModel });
      else if (cA > 0) onlyA.push({ term: term, count: cA, defPid: defPid, isModel: isModel });
      else if (cB > 0) onlyB.push({ term: term, count: cB, defPid: defPid, isModel: isModel });
    });

    shared.sort(function (x, y) { return y.total - x.total; });
    onlyA.sort(function (x, y) { return y.count - x.count; });
    onlyB.sort(function (x, y) { return y.count - x.count; });

    var echoKey = secA < secB ? secA + '|' + secB : secB + '|' + secA;
    var echoes = idx.echoCache.get(echoKey);
    if (!echoes) {
      echoes = computeSemanticEchoes(secA, secB, idx);
      idx.echoCache.set(echoKey, echoes);
    }

    return {
      secA: secA,
      secB: secB,
      axes: axes,
      vecA: vecA,
      vecB: vecB,
      normA: normA,
      normB: normB,
      shared: shared.slice(0, 8),
      onlyA: onlyA.slice(0, 8),
      onlyB: onlyB.slice(0, 8),
      echoes: echoes
    };
  }

  function computeSemanticEchoes(secA, secB, idx) {
    var parasA = (idx.sectionParas.get(secA) || []).filter(function (p) { return !p.is_heading && idx.rareSetByPid.has(p.p_id); });
    var parasB = (idx.sectionParas.get(secB) || []).filter(function (p) { return !p.is_heading && idx.rareSetByPid.has(p.p_id); });
    var dist = Math.abs((idx.secIdxMap.get(secA) || 0) - (idx.secIdxMap.get(secB) || 0));
    var results = [];

    if (secA === secB) return [];

    for (var i = 0; i < parasA.length; i++) {
      var pa = parasA[i];
      var setA = idx.rareSetByPid.get(pa.p_id);
      if (setA.size < 2) continue;
      for (var j = 0; j < parasB.length; j++) {
        var pb = parasB[j];
        var setB = idx.rareSetByPid.get(pb.p_id);
        if (setB.size < 2) continue;
        var common = [];
        setA.forEach(function (w) { if (setB.has(w)) common.push(w); });
        if (common.length < 2) continue;
        var union = setA.size + setB.size - common.length;
        var jacc = union > 0 ? common.length / union : 0;
        if (jacc >= 0.042) {
          results.push({
            pidA: pa.p_id,
            secA: pa.section,
            excerptA: truncate(pa.summary || idx.textByPid.get(pa.p_id), 95),
            pidB: pb.p_id,
            secB: pb.section,
            excerptB: truncate(pb.summary || idx.textByPid.get(pb.p_id), 95),
            jaccard: Math.round(jacc * 1000) / 10,
            sharedWords: common.slice(0, 6),
            secDistance: dist
          });
        }
      }
    }

    results.sort(function (a, b) {
      if (Math.abs(b.jaccard - a.jaccard) > 0.1) return b.jaccard - a.jaccard;
      return b.sharedWords.length - a.sharedWords.length;
    });
    return results.slice(0, 8);
  }

  /* ------------------------------------------------------------------------
     Compute: Panel 4 - Boardroom Cross-Examination
     ------------------------------------------------------------------------ */
  function getSafeIntelList() {
    if (root.CloudSync && typeof root.CloudSync.getIntelList === 'function') {
      try {
        var list = root.CloudSync.getIntelList();
        return Array.isArray(list) ? list : [];
      } catch (e) { return []; }
    }
    return [];
  }

  function computeCrossExam(type, id) {
    var idx = ensureIndex();
    var p = null;
    var model = null;

    if (type === 'MODEL') {
      model = idx.modelByTerm.get(id) || idx.modelByLower.get(String(id || '').toLowerCase()) || idx.models[0];
      if (model && model.defining_p_id) p = idx.paraById.get(model.defining_p_id) || null;
    } else {
      p = idx.paraById.get(id) || idx.paras.find(function (x) { return !x.is_heading && (x.load_bearing_rank || 0) >= 8; }) || idx.paras[0];
      if (p) {
        var cand = [].concat(p.concepts_introduced || [], p.concepts_referenced || []);
        for (var i = 0; i < cand.length; i++) {
          var m = idx.modelByTerm.get(cand[i]) || idx.modelByLower.get(String(cand[i]).toLowerCase());
          if (m) { model = m; break; }
        }
      }
    }

    if (!p && !model) return null;

    var pid = p ? p.p_id : (model ? model.defining_p_id : null);
    var sec = p ? p.section : (model ? model.defining_section : '');
    var text = p ? (idx.textByPid.get(p.p_id) || '') : (model ? (model.defining_line_text || model.crisp_definition || '') : '');
    var voiceLocked = !!(p && p.voice_protected) || ['AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05'].indexOf(sec) >= 0;
    var flags = (p && Array.isArray(p.structural_flags)) ? p.structural_flags : [];
    var keyLines = (p && Array.isArray(p.key_lines)) ? p.key_lines : [];

    var intelList = getSafeIntelList();
    var matchingIntel = intelList.filter(function (item) {
      if (!item) return false;
      var ipid = item.P_ID || item.p_id || '';
      var iterm = String(item.Model_Term || item.model_term || '').toLowerCase();
      var isec = item.Section || item.section || '';
      if (pid && ipid === pid) return true;
      if (model && model.term && iterm && iterm === model.term.toLowerCase()) return true;
      if (!pid && sec && isec === sec) return true;
      return false;
    }).slice(0, 6);

    // Vector (a): Unarmed Empirical Claim Check
    var absMatches = text.match(ABSOLUTE_CLAIM_RE) || [];
    var uniqueAbs = [];
    absMatches.forEach(function (w) {
      var lw = w.toLowerCase();
      if (uniqueAbs.indexOf(lw) === -1) uniqueAbs.push(lw);
    });
    var claimFlags = flags.filter(function (f) {
      return /unhedged|claim|citation|generaliz|empirical|pedagogical|terminology|accuracy/i.test(f);
    });
    var numberHits = (text.match(/\b\d+(?:\.\d+)?%|\b(19|20)\d{2}\b|\b\d+x\b/g) || []).slice(0, 6);
    var claimSentences = splitSentences(text).filter(function (s) {
      ABSOLUTE_CLAIM_RE.lastIndex = 0;
      return ABSOLUTE_CLAIM_RE.test(s);
    }).slice(0, 3);

    var claimRisk = clamp(uniqueAbs.length * 14 + claimFlags.length * 24 + (numberHits.length ? 8 : 0) + (matchingIntel.some(function (x) { return /FAIL|PARTIAL|OVERCLAIM|CONTESTED/i.test(x.Verdict || x.verdict || ''); }) ? 22 : 0), 10, 98);

    // Vector (b): Hidden Logical Premise / Missing If
    var dependsPids = (p && Array.isArray(p.depends_on)) ? p.depends_on : [];
    var dependsNodes = dependsPids.map(function (id2) { return idx.paraById.get(id2); }).filter(Boolean);
    var prereqs = (model && Array.isArray(model.prerequisites)) ? model.prerequisites : [];
    var causalMatches = text.match(CAUSAL_LEAP_RE) || [];
    var weakParents = dependsNodes.filter(function (dn) { return (dn.load_bearing_rank || 0) <= 5 || (dn.structural_flags || []).length > 0; });
    var missingIfSentences = splitSentences(text).filter(function (s) {
      CAUSAL_LEAP_RE.lastIndex = 0;
      return CAUSAL_LEAP_RE.test(s);
    }).slice(0, 2);

    var relatedLex = [];
    var allTerms = [].concat(p ? (p.concepts_introduced || []) : [], p ? (p.concepts_referenced || []) : []);
    if (model && allTerms.indexOf(model.term) === -1) allTerms.unshift(model.term);
    allTerms.forEach(function (t) {
      if (relatedLex.length >= 6) return;
      var lx = idx.lexByTerm.get(t) || idx.lexByLower.get(String(t).toLowerCase());
      if (lx) relatedLex.push(lx);
    });

    var missingIfQuestion = prereqs.length
      ? 'This node treats "' + prereqs[0] + '" as settled substrate. If that prerequisite fails under clinical or empirical audit, does this claim collapse or merely narrow?'
      : (dependsNodes.length
          ? 'This node inherits unstated warrants from ' + dependsNodes[0].p_id + ' (' + dependsNodes[0].section + '). State the explicit "if" condition under which you would retract it.'
          : 'No explicit depends_on parent is wired here. Is this a first-principle axiom, or a hidden empirical premise posing as self-evident?');

    // Vector (c): Strongest Counter-Objection & Stress-Test Question
    var contrasts = (model && Array.isArray(model.contrasts)) ? model.contrasts : [];
    var outLinks = pid ? (idx.outEdges.get(pid) || []) : [];
    var inLinks = pid ? (idx.inEdges.get(pid) || []) : [];
    var downstreamPids = (p && Array.isArray(p.sets_up)) ? p.sets_up : [];
    var blastCount = new Set([].concat(downstreamPids, inLinks.map(function (e) { return e.source; }))).size;

    var counterParas = [];
    var seenCounter = new Set();
    [].concat(outLinks.map(function (e) { return e.target; }), inLinks.map(function (e) { return e.source; })).forEach(function (cpid) {
      var cp = idx.paraById.get(cpid);
      if (cp && !seenCounter.has(cp.p_id) && (cp.role === 'objection' || cp.role === 'rebuttal' || (cp.structural_flags || []).some(function (f) { return /tension/i.test(f); }))) {
        seenCounter.add(cp.p_id);
        counterParas.push(cp);
      }
    });

    var tensionFlags = flags.filter(function (f) { return /tension|reversal|conflict|mismatch|repeat/i.test(f); });

    var stressQuestion = contrasts.length
      ? 'A hostile reviewer cites ' + contrasts[0] + ' directly against "' + (model ? model.term : pid) + '". Which exact predictive phenomenon separates your formulation from ' + contrasts[0] + ' without redefining terms?'
      : (tensionFlags.length
          ? 'Your own manuscript flags an internal tension here (' + truncate(tensionFlags[0], 90) + '). Resolve the boundary explicitly before downstream nodes (' + blastCount + ') inherit it.'
          : (keyLines.length
              ? 'Steelman the strongest critic reading "' + truncate(keyLines[0].text, 100) + '" cold. What falsifiable observation would force you to add a boundary footnote?'
              : 'If a domain specialist grants every definition here, what is the sharpest counterexample that breaks the operational rule at scale?'));

    return {
      targetType: model && type === 'MODEL' ? 'MODEL' : 'PARA',
      p_id: pid,
      section: sec,
      voiceLocked: voiceLocked,
      paragraph: p,
      model: model,
      excerpt: truncate(text, 260),
      keyLines: keyLines.slice(0, 3),
      flags: flags,
      intel: matchingIntel,
      claim: {
        risk: claimRisk,
        absolutes: uniqueAbs.slice(0, 8),
        numbers: numberHits,
        claimFlags: claimFlags,
        sentences: claimSentences
      },
      premise: {
        dependsNodes: dependsNodes.slice(0, 6),
        weakParents: weakParents.slice(0, 4),
        prereqs: prereqs.slice(0, 6),
        causalCount: causalMatches.length,
        sentences: missingIfSentences,
        lexicon: relatedLex,
        question: missingIfQuestion
      },
      counter: {
        contrasts: contrasts.slice(0, 6),
        counterParas: counterParas.slice(0, 5),
        tensionFlags: tensionFlags,
        blastCount: blastCount,
        downstreamPids: downstreamPids.slice(0, 6),
        stressQuestion: stressQuestion
      }
    };
  }

  /* ------------------------------------------------------------------------
     Compute: Panel 5 - Curated Reader Tracks (4 Alternate Book Editions)
     ------------------------------------------------------------------------ */
  function computeTracks() {
    var idx = ensureIndex();
    if (state.cache.tracks) return state.cache.tracks;

    var prose = idx.paras.filter(function (p) { return !p.is_heading && (Number(p.word_count) || 0) >= 15; });
    var totalModels = Math.max(1, idx.models.length);

    function finalizeTrack(id, title, subtitle, accent, list) {
      var seen = new Set();
      var ordered = [];
      var words = 0;
      var voiceCount = 0;
      var modelSet = new Set();

      list.forEach(function (p) {
        if (!p || seen.has(p.p_id)) return;
        seen.add(p.p_id);
        ordered.push(p);
        words += Number(p.word_count) || 0;
        if (p.voice_protected) voiceCount++;
        var terms = [].concat(p.concepts_introduced || [], p.concepts_referenced || []);
        terms.forEach(function (t) {
          if (idx.modelByTerm.has(t)) modelSet.add(t);
          else if (idx.modelByLower.has(String(t).toLowerCase())) {
            modelSet.add(idx.modelByLower.get(String(t).toLowerCase()).term);
          }
        });
      });

      ordered.sort(function (a, b) {
        return (idx.paraPosById.get(a.p_id) || 0) - (idx.paraPosById.get(b.p_id) || 0);
      });

      idx.models.forEach(function (m) {
        if (m.defining_p_id && seen.has(m.defining_p_id)) modelSet.add(m.term);
      });

      return {
        id: id,
        title: title,
        subtitle: subtitle,
        accent: accent,
        items: ordered,
        words: words,
        readTime: fmtReadTime(words, WPM),
        modelCount: modelSet.size,
        modelCoverage: Math.round((modelSet.size / totalModels) * 100),
        voiceCount: voiceCount
      };
    }

    // Track 1: 60-Min Razor Speedrun (~14,100 words, highest rank-to-word-count core pillars)
    var budget = 60 * WPM;
    var scored = prose.map(function (p) {
      var wc = Math.max(25, Number(p.word_count) || 25);
      var rank = Number(p.load_bearing_rank) || 0;
      var deg = (Number(p.in_degree) || 0) + (Number(p.out_degree) || 0);
      var pillarBonus = p.role === 'definition' || p.role === 'synthesis' ? 1.25 : 1.0;
      return { p: p, score: ((rank * 2.1 + deg * 0.45) * pillarBonus) / Math.pow(wc, 0.72) };
    }).sort(function (a, b) { return b.score - a.score; });

    var speedrun = [];
    var sWords = 0;
    for (var i = 0; i < scored.length; i++) {
      var cand = scored[i].p;
      var cw = Number(cand.word_count) || 0;
      if (sWords + cw > budget && speedrun.length >= 40) continue;
      speedrun.push(cand);
      sWords += cw;
      if (sWords >= budget) break;
    }

    // Track 2: Hardcore Theory Spine (every defining paragraph of core models + pillar lexicon)
    var spine = [];
    idx.models.forEach(function (m) {
      if (m.defining_p_id && idx.paraById.has(m.defining_p_id)) spine.push(idx.paraById.get(m.defining_p_id));
    });
    idx.lexicon.forEach(function (lx) {
      if (lx.spine_tier === 'pillar' && lx.defining_p_id && idx.paraById.has(lx.defining_p_id)) {
        spine.push(idx.paraById.get(lx.defining_p_id));
      }
    });

    // Track 3: MMP Tactical Combat Track
    var mmpRegex = /\b(mode\s*[snr]|mmp|mixed martial|dopameter|integrity threshold|controlled madness|switch protocol|unbundling|anti-arbitrage|mode hopping|spectator nihilism|circuit-breaker)\b/i;
    var mmpList = [];
    idx.models.forEach(function (m) {
      if (m.domain === 'mmp' || mmpRegex.test(m.term || '')) {
        if (m.defining_p_id && idx.paraById.has(m.defining_p_id)) mmpList.push(idx.paraById.get(m.defining_p_id));
        if (Array.isArray(m.appearances)) {
          m.appearances.forEach(function (ap) {
            var mp = idx.paraById.get(ap.p_id);
            if (mp && (mp.load_bearing_rank || 0) >= 7) mmpList.push(mp);
          });
        }
      }
    });
    prose.forEach(function (p) {
      var txt = (p.summary || '') + ' ' + (idx.textByPid.get(p.p_id) || '');
      if (mmpRegex.test(txt) && (p.load_bearing_rank || 0) >= 7) mmpList.push(p);
    });

    // Track 4: Santa Witnessing Edition (late-chapter synthesis, Epilogue & Cheat Sheet)
    var santaSecs = new Set(['CH12', 'CH13', 'CH14', 'EPILOGUE', 'CHEAT']);
    var santaRegex = /\b(santa|śānta|witness|raudra|epilogue|retronomy|abhinavagupta|vertical ethics|aporia|non-redemptive|death drive|thanatos|empty center|animalism)\b/i;
    var santaList = prose.filter(function (p) {
      if (!santaSecs.has(p.section)) {
        var t = (p.summary || '') + ' ' + (idx.textByPid.get(p.p_id) || '');
        return santaRegex.test(t) && (p.load_bearing_rank || 0) >= 8;
      }
      if (p.section === 'EPILOGUE') return (p.load_bearing_rank || 0) >= 5;
      if (p.section === 'CHEAT') return (p.load_bearing_rank || 0) >= 7;
      return (p.load_bearing_rank || 0) >= 7 || p.role === 'synthesis';
    });

    state.cache.tracks = [
      finalizeTrack('speedrun', '60-Min Razor Speedrun', 'Highest load-bearing rank per word count across all 18 sections.', 'var(--accent-gold, #d4af6a)', speedrun),
      finalizeTrack('spine', 'Hardcore Theory Spine', 'Every defining paragraph of core models and pillar lexicon entries.', 'var(--accent-cyan, #67c5e8)', spine),
      finalizeTrack('mmp', 'MMP Tactical Combat Track', 'Mode S/N/R, Dopameter, Integrity Threshold, Switch Protocol, anti-arbitrage.', 'var(--accent-rose, #e07a5f)', mmpList),
      finalizeTrack('santa', 'Santa Witnessing Edition', 'Late-chapter synthesis, Ethical Retronomy, Epilogue and Cheat Sheet arc.', 'var(--accent-violet, #b197fc)', santaList)
    ];
    return state.cache.tracks;
  }

  function buildTrackMarkdown(track) {
    var idx = ensureIndex();
    var lines = [
      '# ANTI-PHILOSOPHY: ' + track.title,
      '> ' + track.subtitle,
      '> ' + track.items.length + ' paragraphs | ' + fmtNum(track.words) + ' words | ' + track.readTime + ' at 235 wpm | ' + track.modelCoverage + '% model coverage',
      ''
    ];
    var curSec = null;
    track.items.forEach(function (p, i) {
      if (p.section !== curSec) {
        curSec = p.section;
        var m = idx.sectionMeta.get(curSec);
        lines.push('## ' + curSec + (m && m.title !== curSec ? ' - ' + m.title : ''));
        lines.push('');
      }
      var vp = p.voice_protected ? ' [LOCKED]' : '';
      var sum = String(p.summary || truncate(idx.textByPid.get(p.p_id), 140)).replace(/\s+/g, ' ').trim();
      lines.push((i + 1) + '. **' + p.p_id + '** (' + p.word_count + 'w, rank ' + (p.load_bearing_rank || 0) + vp + '): ' + sum);
    });
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------------
     SVG Visualizations
     ------------------------------------------------------------------------ */
  function renderSurgeonBarChartSVG(secStats) {
    var W = 920;
    var H = 228;
    var padL = 48;
    var padR = 16;
    var padT = 18;
    var padB = 46;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var maxW = Math.max(1000, Math.max.apply(null, secStats.map(function (s) { return s.baseWords; })));
    var slot = plotW / Math.max(1, secStats.length);
    var bw = Math.max(6, Math.min(20, slot * 0.34));

    var grid = [0, 0.25, 0.5, 0.75, 1].map(function (f) {
      var y = padT + plotH * (1 - f);
      var label = Math.round((maxW * f) / 1000) + 'k';
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 4"/>' +
        '<text x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="var(--ink-muted,#706b65)" font-size="10" font-family="var(--font-mono,monospace)">' + label + '</text>';
    }).join('');

    var bars = secStats.map(function (s, i) {
      var cx = padL + i * slot + slot / 2;
      var hBase = (s.baseWords / maxW) * plotH;
      var hKept = (s.keptWords / maxW) * plotH;
      var hBunk = (s.backmatterWords / maxW) * plotH;
      var yBase = padT + plotH - hBase;
      var yKept = padT + plotH - hKept;
      var yBunk = yKept - hBunk;
      var locked = s.voiceLocked > 0;
      var keptFill = locked ? 'var(--accent-gold,#d4af6a)' : 'var(--accent-mint,#52c79a)';
      var tip = esc(s.section + ': base ' + fmtNum(s.baseWords) + 'w | kept ' + fmtNum(s.keptWords) + 'w | backmatter ' + fmtNum(s.backmatterWords) + 'w | cut ' + fmtNum(s.cutWords) + 'w');
      return '<g class="qe-svg-bar" data-sec="' + esc(s.section) + '">' +
        '<title>' + tip + '</title>' +
        '<rect x="' + (cx - bw - 1).toFixed(1) + '" y="' + yBase.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, hBase).toFixed(1) + '" rx="2" fill="rgba(255,255,255,0.13)"/>' +
        '<rect x="' + (cx + 1).toFixed(1) + '" y="' + yKept.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, hKept).toFixed(1) + '" rx="2" fill="' + keptFill + '" opacity="0.92"/>' +
        (hBunk > 1 ? '<rect x="' + (cx + 1).toFixed(1) + '" y="' + yBunk.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, hBunk).toFixed(1) + '" rx="2" fill="var(--accent-cyan,#67c5e8)" opacity="0.58"/>' : '') +
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 22) + '" text-anchor="middle" fill="' + (locked ? 'var(--accent-gold,#d4af6a)' : 'var(--ink-secondary,#a8a29e)') + '" font-size="9.5" font-family="var(--font-mono,monospace)">' + esc(s.section === 'EPILOGUE' ? 'EPI' : (s.section === 'INTRO' ? 'INT' : (s.section === 'CHEAT' ? 'CHT' : s.section))) + '</text>' +
        (locked ? '<circle cx="' + cx.toFixed(1) + '" cy="' + (H - 11) + '" r="2.2" fill="var(--accent-gold,#d4af6a)"/>' : '') +
      '</g>';
    }).join('');

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="qe-svg-chart" role="img" aria-label="Before and after section word count comparison">' + grid + bars + '</svg>';
  }

  function renderRadarSVG(dna) {
    var size = 400;
    var cx = size / 2;
    var cy = size / 2;
    var R = 132;
    var axes = dna.axes;
    var n = axes.length;

    function pt(i, valPct) {
      var ang = (Math.PI * 2 * i) / n - Math.PI / 2;
      var r = (valPct / 100) * R;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    }

    var rings = [25, 50, 75, 100].map(function (pct) {
      var pts = axes.map(function (_, i) {
        var p = pt(i, pct);
        return p[0].toFixed(1) + ',' + p[1].toFixed(1);
      }).join(' ');
      return '<polygon points="' + pts + '" fill="none" stroke="rgba(255,255,255,' + (pct === 100 ? '0.16' : '0.07') + ')" stroke-width="1"/>';
    }).join('');

    var spokes = axes.map(function (ax, i) {
      var p = pt(i, 100);
      var lp = pt(i, 121);
      var anchor = Math.abs(lp[0] - cx) < 16 ? 'middle' : (lp[0] > cx ? 'start' : 'end');
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) + '" stroke="rgba(255,255,255,0.08)"/>' +
        '<text x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 4).toFixed(1) + '" text-anchor="' + anchor + '" fill="var(--ink-secondary,#a8a29e)" font-size="11" font-family="var(--font-sans,sans-serif)">' + esc(ax.label) + '</text>';
    }).join('');

    function polyStr(norm) {
      return axes.map(function (ax, i) {
        var p = pt(i, norm[ax.key]);
        return p[0].toFixed(1) + ',' + p[1].toFixed(1);
      }).join(' ');
    }

    var dotsA = axes.map(function (ax, i) {
      var p = pt(i, dna.normA[ax.key]);
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4" fill="var(--accent-cyan,#67c5e8)" stroke="#09090b" stroke-width="1.5"><title>' + esc(dna.secA + ' ' + ax.label + ': ' + dna.vecA.raw[ax.key].toFixed(1)) + '</title></circle>';
    }).join('');

    var dotsB = axes.map(function (ax, i) {
      var p = pt(i, dna.normB[ax.key]);
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4" fill="var(--accent-gold,#d4af6a)" stroke="#09090b" stroke-width="1.5"><title>' + esc(dna.secB + ' ' + ax.label + ': ' + dna.vecB.raw[ax.key].toFixed(1)) + '</title></circle>';
    }).join('');

    return '<svg viewBox="0 0 ' + size + ' ' + size + '" class="qe-radar-svg" role="img" aria-label="Conceptual DNA Radar Comparison">' +
      rings + spokes +
      '<polygon points="' + polyStr(dna.normA) + '" fill="rgba(103,197,232,0.18)" stroke="var(--accent-cyan,#67c5e8)" stroke-width="2.2"/>' +
      '<polygon points="' + polyStr(dna.normB) + '" fill="rgba(212,175,106,0.18)" stroke="var(--accent-gold,#d4af6a)" stroke-width="2.2"/>' +
      dotsA + dotsB +
    '</svg>';
  }

  /* ------------------------------------------------------------------------
     Panel Renderers
     ------------------------------------------------------------------------ */
  function renderSurgeonPanel() {
    var s = computeSurgeon();
    var cfg = state.surgeon;
    var deltaLabel = (s.deltaTarget > 0 ? '+' : '') + fmtNum(s.deltaTarget);
    var targetTone = Math.abs(s.deltaTarget) <= 3500 ? 'mint' : (s.deltaTarget < 0 ? 'cyan' : 'rose');
    var inWindow = s.keptWords >= 78000 && s.keptWords <= 88000;

    var orphans = cfg.showOrphansOnlyPillars
      ? s.orphanedConcepts.filter(function (o) { return o.spine_tier === 'pillar'; })
      : s.orphanedConcepts;

    var secRows = s.secStats.map(function (st) {
      var locked = st.voiceLocked > 0;
      var mode = cfg.sectionModes[st.section] || 'rules';
      var pct = st.baseWords ? Math.round((st.keptWords / st.baseWords) * 100) : 100;
      return '<div class="qe-sec-row">' +
        '<div class="qe-sec-name">' +
          '<span class="qe-badge-sec">' + esc(st.section) + '</span>' +
          (locked ? '<span class="qe-lock-tag" title="Voice-Locked prose is never cut">LOCKED</span>' : '') +
        '</div>' +
        '<div class="qe-sec-nums">' +
          '<span>' + fmtNum(st.keptWords) + '</span><span class="qe-muted"> / ' + fmtNum(st.baseWords) + 'w (' + pct + '%)</span>' +
        '</div>' +
        '<div class="qe-sec-btns">' +
          (locked
            ? '<span class="qe-muted" style="font-size:11px;">Protected</span>'
            : '<button type="button" class="qe-mini-btn ' + (mode === 'keep' ? 'is-on' : '') + '" data-sec-mode="' + esc(st.section) + '" data-mode="keep">Full</button>' +
              '<button type="button" class="qe-mini-btn ' + (mode === 'rules' ? 'is-on' : '') + '" data-sec-mode="' + esc(st.section) + '" data-mode="rules">Rules</button>' +
              '<button type="button" class="qe-mini-btn ' + (mode === 'backmatter' ? 'is-on-cyan' : '') + '" data-sec-mode="' + esc(st.section) + '" data-mode="backmatter">Bunker</button>') +
        '</div>' +
      '</div>';
    }).join('');

    var orphanHtml = orphans.length
      ? orphans.slice(0, 28).map(function (o) {
          var pinned = cfg.pinnedPids.has(o.defining_p_id);
          return '<div class="qe-orphan-item">' +
            '<div class="qe-orphan-main">' +
              '<span class="qe-pill-tier ' + (o.spine_tier === 'pillar' ? 'is-pillar' : '') + '">' + esc(o.spine_tier.toUpperCase()) + '</span>' +
              '<strong>' + esc(o.term) + '</strong>' +
              '<span class="qe-muted">' + esc(o.defining_section) + ' · ' + o.refCount + ' refs' + (o.completelyGone ? ' · ZERO REFS KEPT' : '') + '</span>' +
            '</div>' +
            '<div class="qe-orphan-actions">' +
              '<button type="button" class="qe-chip-link" data-jump-para="' + esc(o.defining_p_id) + '">' + esc(o.defining_p_id) + '</button>' +
              '<button type="button" class="qe-mini-btn ' + (pinned ? 'is-on' : '') + '" data-pin-pid="' + esc(o.defining_p_id) + '">' + (pinned ? 'Pinned' : 'Pin') + '</button>' +
            '</div>' +
          '</div>';
        }).join('')
      : '<div class="qe-empty">Zero orphaned defining nodes under the current cut configuration.</div>';

    return '<div class="qe-panel-grid">' +
      '<div class="qe-kpi-row">' +
        '<div class="qe-kpi-card qe-tone-' + targetTone + '">' +
          '<div class="qe-kpi-label">Projected Words vs ' + fmtNum(cfg.targetWords) + '</div>' +
          '<div class="qe-kpi-val">' + fmtNum(s.keptWords) + '</div>' +
          '<div class="qe-kpi-sub">' + deltaLabel + 'w ' + (inWindow ? '· INSIDE 78k-88k WINDOW' : '· outside target window') + '</div>' +
        '</div>' +
        '<div class="qe-kpi-card">' +
          '<div class="qe-kpi-label">Reading Time Saved</div>' +
          '<div class="qe-kpi-val">' + fmtReadTime(s.wordsSaved, WPM) + '</div>' +
          '<div class="qe-kpi-sub">' + fmtNum(s.wordsSaved) + 'w trimmed (' + fmtReadTime(s.keptWords, WPM) + ' left)</div>' +
        '</div>' +
        '<div class="qe-kpi-card">' +
          '<div class="qe-kpi-label">Kept / Backmatter / Cut</div>' +
          '<div class="qe-kpi-val">' + s.keptCount + ' <span class="qe-muted">/ ' + s.backmatterCount + ' / ' + s.cutCount + '</span></div>' +
          '<div class="qe-kpi-sub">Bunker: ' + fmtNum(s.backmatterWords) + 'w · Cut: ' + fmtNum(s.cutWords) + 'w</div>' +
        '</div>' +
        '<div class="qe-kpi-card qe-tone-gold">' +
          '<div class="qe-kpi-label">Voice-Locked Protected</div>' +
          '<div class="qe-kpi-val">' + s.voiceKept + '</div>' +
          '<div class="qe-kpi-sub">of ' + s.totalVoiceLocked + ' locked nodes · 0 cut</div>' +
        '</div>' +
        '<div class="qe-kpi-card qe-tone-' + (s.coveragePct >= 92 ? 'mint' : (s.coveragePct >= 80 ? 'cyan' : 'rose')) + '">' +
          '<div class="qe-kpi-label">Concept Coverage</div>' +
          '<div class="qe-kpi-val">' + s.coveragePct + '%</div>' +
          '<div class="qe-kpi-sub">' + s.retainedConcepts + ' / ' + s.totalConcepts + ' lexicon terms live</div>' +
        '</div>' +
      '</div>' +

      '<div class="qe-card">' +
        '<div class="qe-card-head">' +
          '<h3>Surgical Controls</h3>' +
          '<div class="qe-inline-actions">' +
            [78000, 85000, 88000, 95000].map(function (t) {
              return '<button type="button" class="qe-mini-btn ' + (cfg.targetWords === t ? 'is-on' : '') + '" data-target-words="' + t + '">' + (t / 1000) + 'k</button>';
            }).join('') +
            '<button type="button" class="qe-mini-btn" data-action="pin-pillars">Pin All Pillars</button>' +
            '<button type="button" class="qe-mini-btn" data-action="reset-surgeon">Reset</button>' +
          '</div>' +
        '</div>' +
        '<div class="qe-controls-bar">' +
          '<label class="qe-slider-ctrl">' +
            '<span>Min Load-Bearing Rank: <strong>' + cfg.minRank + '</strong></span>' +
            '<input type="range" min="1" max="10" step="1" value="' + cfg.minRank + '" id="qe-min-rank">' +
          '</label>' +
          '<label class="qe-toggle-ctrl"><input type="checkbox" id="qe-inc-bm" ' + (cfg.includeBackmatter ? 'checked' : '') + '> <span>Include Cheat Sheet in Main Text</span></label>' +
          '<label class="qe-toggle-ctrl"><input type="checkbox" id="qe-trim-dw" ' + (cfg.trimDeadWood ? 'checked' : '') + '> <span>Trim Dead-Wood Nodes</span></label>' +
          '<label class="qe-toggle-ctrl"><input type="checkbox" id="qe-merge-choke" ' + (cfg.mergeChokeParas ? 'checked' : '') + '> <span>Merge Low-Score Choke Paras (' + s.mergedCount + ' est. -' + fmtNum(s.mergedSavings) + 'w)</span></label>' +
        '</div>' +
      '</div>' +

      '<div class="qe-card">' +
        '<div class="qe-card-head">' +
          '<h3>Before / After Section Word Architecture</h3>' +
          '<div class="qe-legend">' +
            '<span><i style="background:rgba(255,255,255,0.22)"></i>Baseline</span>' +
            '<span><i style="background:var(--accent-gold,#d4af6a)"></i>Voice-Locked</span>' +
            '<span><i style="background:var(--accent-mint,#52c79a)"></i>Kept</span>' +
            '<span><i style="background:var(--accent-cyan,#67c5e8)"></i>Backmatter</span>' +
          '</div>' +
        '</div>' +
        renderSurgeonBarChartSVG(s.secStats) +
      '</div>' +

      '<div class="qe-two-col">' +
        '<div class="qe-card">' +
          '<div class="qe-card-head">' +
            '<h3>Orphaned Defining Concepts (' + orphans.length + ')</h3>' +
            '<label class="qe-toggle-ctrl"><input type="checkbox" id="qe-orphan-pillars" ' + (cfg.showOrphansOnlyPillars ? 'checked' : '') + '> <span>Pillars only</span></label>' +
          '</div>' +
          '<div class="qe-scroll-list">' + orphanHtml + '</div>' +
        '</div>' +
        '<div class="qe-card">' +
          '<div class="qe-card-head"><h3>Per-Section Override Deck</h3><span class="qe-muted">AN-CH05 locked</span></div>' +
          '<div class="qe-scroll-list">' + secRows + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderDNAPanel() {
    var idx = ensureIndex();
    var dna = computeDNA(state.dna.secA, state.dna.secB);

    function secOpts(selected) {
      return idx.secOrder.map(function (s) {
        var m = idx.sectionMeta.get(s);
        return '<option value="' + esc(s) + '" ' + (s === selected ? 'selected' : '') + '>' + esc(s + ' · ' + truncate(m ? m.title : s, 26)) + '</option>';
      }).join('');
    }

    function renderChips(list, isShared) {
      if (!list.length) return '<div class="qe-empty">No concepts in this bucket.</div>';
      return '<div class="qe-chip-wrap">' + list.map(function (c) {
        var countLabel = isShared ? (c.a + '/' + c.b) : String(c.count);
        var attr = c.isModel
          ? 'data-jump-model="' + esc(c.term) + '"'
          : (c.defPid ? 'data-jump-para="' + esc(c.defPid) + '"' : '');
        return '<button type="button" class="qe-dna-chip ' + (c.isModel ? 'is-model' : '') + '" ' + attr + '>' +
          '<span>' + esc(c.term) + '</span>' +
          '<span class="qe-chip-num">' + esc(countLabel) + '</span>' +
        '</button>';
      }).join('') + '</div>';
    }

    var echoHtml = dna.echoes.length
      ? dna.echoes.map(function (e) {
          return '<div class="qe-echo-card">' +
            '<div class="qe-echo-head">' +
              '<span class="qe-echo-score">' + e.jaccard + '% rare-word Jaccard</span>' +
              '<span class="qe-muted">distance: ' + e.secDistance + ' sections</span>' +
            '</div>' +
            '<div class="qe-echo-pair">' +
              '<div><button type="button" class="qe-chip-link" data-jump-para="' + esc(e.pidA) + '">' + esc(e.pidA) + ' · ' + esc(e.secA) + '</button><p>' + esc(e.excerptA) + '</p></div>' +
              '<div><button type="button" class="qe-chip-link" data-jump-para="' + esc(e.pidB) + '">' + esc(e.pidB) + ' · ' + esc(e.secB) + '</button><p>' + esc(e.excerptB) + '</p></div>' +
            '</div>' +
            '<div class="qe-echo-tokens">' + e.sharedWords.map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('') + '</div>' +
          '</div>';
        }).join('')
      : '<div class="qe-empty">No high-confidence rare-word echoes found between these two sections. Try a distant pair such as CH01 vs CH14 or AN vs EPILOGUE.</div>';

    var ledger = dna.axes.map(function (ax) {
      return '<tr>' +
        '<td>' + esc(ax.label) + '</td>' +
        '<td style="color:var(--accent-cyan,#67c5e8)">' + dna.vecA.raw[ax.key].toFixed(1) + '</td>' +
        '<td style="color:var(--accent-gold,#d4af6a)">' + dna.vecB.raw[ax.key].toFixed(1) + '</td>' +
      '</tr>';
    }).join('');

    return '<div class="qe-panel-grid">' +
      '<div class="qe-card qe-dna-toolbar">' +
        '<div class="qe-dna-pick">' +
          '<label><span class="qe-dot-cyan"></span> Section A</label>' +
          '<select id="qe-dna-secA">' + secOpts(state.dna.secA) + '</select>' +
        '</div>' +
        '<button type="button" class="qe-mini-btn" id="qe-dna-swap">Swap</button>' +
        '<div class="qe-dna-pick">' +
          '<label><span class="qe-dot-gold"></span> Section B</label>' +
          '<select id="qe-dna-secB">' + secOpts(state.dna.secB) + '</select>' +
        '</div>' +
        '<div class="qe-inline-actions">' +
          '<button type="button" class="qe-mini-btn" data-dna-pair="CH01,CH14">CH01 / CH14</button>' +
          '<button type="button" class="qe-mini-btn" data-dna-pair="AN,EPILOGUE">AN / EPI</button>' +
          '<button type="button" class="qe-mini-btn" data-dna-pair="CH08,CH13">CH08 / CH13</button>' +
        '</div>' +
      '</div>' +

      '<div class="qe-two-col qe-dna-main">' +
        '<div class="qe-card qe-radar-card">' +
          '<div class="qe-card-head">' +
            '<h3>Dual-Layer DNA Radar</h3>' +
            '<div class="qe-legend">' +
              '<span><i style="background:var(--accent-cyan,#67c5e8)"></i>' + esc(dna.secA) + ' (' + fmtNum(dna.vecA.words) + 'w)</span>' +
              '<span><i style="background:var(--accent-gold,#d4af6a)"></i>' + esc(dna.secB) + ' (' + fmtNum(dna.vecB.words) + 'w)</span>' +
            '</div>' +
          '</div>' +
          renderRadarSVG(dna) +
        '</div>' +
        '<div class="qe-card">' +
          '<div class="qe-card-head"><h3>Normalized Signal Density</h3><span class="qe-muted">per 1,000 words</span></div>' +
          '<table class="qe-table"><thead><tr><th>Vector Axis</th><th>' + esc(dna.secA) + '</th><th>' + esc(dna.secB) + '</th></tr></thead><tbody>' + ledger + '</tbody></table>' +
          '<h4 class="qe-subhead">Top 8 Shared DNA Concepts</h4>' +
          renderChips(dna.shared, true) +
        '</div>' +
      '</div>' +

      '<div class="qe-two-col">' +
        '<div class="qe-card"><div class="qe-card-head"><h3>Unique Signature: ' + esc(dna.secA) + '</h3></div>' + renderChips(dna.onlyA, false) + '</div>' +
        '<div class="qe-card"><div class="qe-card-head"><h3>Unique Signature: ' + esc(dna.secB) + '</h3></div>' + renderChips(dna.onlyB, false) + '</div>' +
      '</div>' +

      '<div class="qe-card">' +
        '<div class="qe-card-head"><h3>Surprise Semantic Echoes (Rare-Word Jaccard)</h3><span class="qe-muted">Click any P-ID to inspect</span></div>' +
        '<div class="qe-echo-grid">' + echoHtml + '</div>' +
      '</div>' +
    '</div>';
  }

  function getECGSlice() {
    var idx = ensureIndex();
    var all = idx.ecg.points;
    var r = state.ecg.range;
    if (r === 'LOCKED') return all.filter(function (pt) { return pt.voice_protected; });
    if (r === 'MID') return all.filter(function (pt) { return pt.secIdx >= 7 && pt.secIdx <= 12; });
    if (r === 'LATE') return all.filter(function (pt) { return pt.secIdx >= 13; });
    return all;
  }

  function renderECGPanel() {
    var idx = ensureIndex();
    var ecg = idx.ecg;
    var r = state.ecg.range;

    var spikesHtml = ecg.spikes.map(function (pt, i) {
      return '<div class="qe-spike-row" data-jump-para="' + esc(pt.p_id) + '">' +
        '<span class="qe-rank-num">' + (i + 1) + '</span>' +
        '<div class="qe-spike-body">' +
          '<div class="qe-spike-meta">' +
            '<span class="qe-badge-sec" style="border-color:' + pt.color + '">' + esc(pt.section) + '</span>' +
            '<strong>' + esc(pt.p_id) + '</strong>' +
            (pt.voice_protected ? '<span class="qe-lock-tag">LOCKED</span>' : '') +
            '<span class="qe-muted">' + pt.word_count + 'w · q:' + pt.qCount + ' · var:' + pt.variance + '</span>' +
          '</div>' +
          '<div class="qe-spike-excerpt">' + esc(pt.excerpt) + '</div>' +
        '</div>' +
        '<div class="qe-volt-pill">' + pt.voltage + '</div>' +
      '</div>';
    }).join('');

    var flatHtml = ecg.flatlines.length
      ? ecg.flatlines.map(function (fl) {
          return '<div class="qe-flat-row" data-jump-para="' + esc(fl.startPid) + '">' +
            '<div>' +
              '<div class="qe-spike-meta">' +
                '<span class="qe-badge-sec">' + esc(fl.section) + '</span>' +
                '<strong>' + esc(fl.startPid) + ' -> ' + esc(fl.endPid) + '</strong>' +
                (fl.voiceProtected ? '<span class="qe-lock-tag">LOCKED</span>' : '') +
              '</div>' +
              '<div class="qe-muted" style="font-size:12px;">' + fl.count + ' consecutive low-variance paras · ' + fmtNum(fl.words) + ' words</div>' +
            '</div>' +
            '<div class="qe-volt-pill is-flat">' + fl.avgVoltage + ' avg</div>' +
          '</div>';
        }).join('')
      : '<div class="qe-empty">No flatlines detected under threshold (' + ecg.flatThreshold + ').</div>';

    return '<div class="qe-panel-grid">' +
      '<div class="qe-card">' +
        '<div class="qe-card-head">' +
          '<div><h3>Rhetorical Voltage ECG (' + idx.paraCount + ' paragraphs)</h3><div class="qe-muted" style="font-size:12px;">Weighted blend: sentence punch variance, ?, contrast pivots, lexical density, key-line ratio. Click any point to jump.</div></div>' +
          '<div class="qe-inline-actions">' +
            [['ALL', 'Full Book'], ['LOCKED', 'Voice-Locked'], ['MID', 'CH06-CH11'], ['LATE', 'CH12-CHEAT']].map(function (pair) {
              return '<button type="button" class="qe-mini-btn ' + (r === pair[0] ? 'is-on' : '') + '" data-ecg-range="' + pair[0] + '">' + pair[1] + '</button>';
            }).join('') +
            '<label class="qe-toggle-ctrl"><input type="checkbox" id="qe-ecg-lock-markers" ' + (state.ecg.showVoiceMarkers ? 'checked' : '') + '> <span>Lock marks</span></label>' +
          '</div>' +
        '</div>' +
        '<div class="qe-ecg-wrap">' +
          '<canvas id="qe-ecg-canvas" height="250"></canvas>' +
          '<div id="qe-ecg-tooltip" class="qe-ecg-tooltip" hidden></div>' +
        '</div>' +
        '<div class="qe-ecg-footer">' +
          '<span>Median Voltage: <strong>' + ecg.medianV + '</strong></span>' +
          '<span>Flatline Threshold: <strong>&lt;= ' + ecg.flatThreshold + '</strong></span>' +
          '<span>Detected Spikes: <strong>' + ecg.spikes.length + '</strong></span>' +
          '<span>Flatline Runs: <strong>' + ecg.flatlines.length + '</strong></span>' +
        '</div>' +
      '</div>' +

      '<div class="qe-two-col">' +
        '<div class="qe-card">' +
          '<div class="qe-card-head"><h3>Top 12 Voltage Spikes</h3><span class="qe-muted">Click to open Para X-Ray</span></div>' +
          '<div class="qe-scroll-list">' + spikesHtml + '</div>' +
        '</div>' +
        '<div class="qe-card">' +
          '<div class="qe-card-head"><h3>Longest Boredom Flatlines</h3><span class="qe-muted">4+ low-variance prose paras</span></div>' +
          '<div class="qe-scroll-list">' + flatHtml + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function drawECGCanvas() {
    var canvas = document.getElementById('qe-ecg-canvas');
    if (!canvas) return;
    var wrap = canvas.parentElement;
    var cssW = Math.max(320, wrap ? wrap.clientWidth : 900);
    var cssH = 250;
    var dpr = Math.min(2, root.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';

    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var pts = getECGSlice();
    if (!pts.length) return;

    var padL = 38;
    var padR = 14;
    var padT = 18;
    var padB = 34;
    var plotW = cssW - padL - padR;
    var plotH = cssH - padT - padB;

    // Subtle diagnostic background
    ctx.fillStyle = 'rgba(9, 9, 12, 0.72)';
    ctx.fillRect(0, 0, cssW, cssH);

    // Horizontal grid lines
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    [0, 25, 50, 75, 100].forEach(function (v) {
      var y = padT + plotH * (1 - v / 100);
      ctx.strokeStyle = v === 50 ? 'rgba(212,175,106,0.2)' : 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(cssW - padR, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(168,162,158,0.72)';
      ctx.fillText(String(v), padL - 7, y + 3);
    });

    // Section dividers & subtle background tint
    var lastSec = null;
    ctx.textAlign = 'left';
    for (var i = 0; i < pts.length; i++) {
      var pt = pts[i];
      if (pt.section !== lastSec) {
        var sx = padL + (i / Math.max(1, pts.length - 1)) * plotW;
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.moveTo(sx, padT);
        ctx.lineTo(sx, padT + plotH);
        ctx.stroke();
        if (plotW / Math.max(1, state.cache.secOrder.length) > 26 || state.ecg.range !== 'ALL') {
          ctx.fillStyle = pt.color;
          ctx.fillText(pt.section === 'EPILOGUE' ? 'EPI' : (pt.section === 'INTRO' ? 'INT' : (pt.section === 'CHEAT' ? 'CHT' : pt.section)), sx + 3, cssH - 12);
        }
        lastSec = pt.section;
      }
    }

    // Flatline zone band
    var flatY = padT + plotH * (1 - state.cache.ecg.flatThreshold / 100);
    ctx.fillStyle = 'rgba(224,122,95,0.06)';
    ctx.fillRect(padL, flatY, plotW, padT + plotH - flatY);

    // Draw color-coded waveform segments
    ctx.lineWidth = 1.35;
    for (var j = 1; j < pts.length; j++) {
      var p0 = pts[j - 1];
      var p1 = pts[j];
      var x0 = padL + ((j - 1) / Math.max(1, pts.length - 1)) * plotW;
      var x1 = padL + (j / Math.max(1, pts.length - 1)) * plotW;
      var y0 = padT + plotH * (1 - p0.voltage / 100);
      var y1 = padT + plotH * (1 - p1.voltage / 100);
      ctx.strokeStyle = p1.color;
      ctx.globalAlpha = p1.is_heading ? 0.25 : 0.88;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Voice-lock diamond strip along top
    if (state.ecg.showVoiceMarkers) {
      ctx.fillStyle = 'rgba(212,175,106,0.34)';
      var inLock = false;
      var lockStart = 0;
      for (var k = 0; k < pts.length; k++) {
        var lk = pts[k].voice_protected;
        var lx = padL + (k / Math.max(1, pts.length - 1)) * plotW;
        if (lk && !inLock) { inLock = true; lockStart = lx; }
        else if (!lk && inLock) {
          ctx.fillRect(lockStart, 6, Math.max(2, lx - lockStart), 4);
          inLock = false;
        }
      }
      if (inLock) ctx.fillRect(lockStart, 6, Math.max(2, cssW - padR - lockStart), 4);
    }

    // Hover crosshair
    if (state.ecg.hoverPid) {
      var hIdx = pts.findIndex(function (x) { return x.p_id === state.ecg.hoverPid; });
      if (hIdx >= 0) {
        var hp = pts[hIdx];
        var hx = padL + (hIdx / Math.max(1, pts.length - 1)) * plotW;
        var hy = padT + plotH * (1 - hp.voltage / 100);
        ctx.strokeStyle = 'rgba(255,248,232,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, padT);
        ctx.lineTo(hx, padT + plotH);
        ctx.stroke();
        ctx.fillStyle = '#fff8e8';
        ctx.beginPath();
        ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = hp.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    canvas._qeGeom = { padL: padL, padR: padR, plotW: plotW, pts: pts };
  }

  function renderCrossExamPanel() {
    var idx = ensureIndex();
    var ce = state.crossexam;

    if (!ce.selectedId) {
      var active = getActiveBookTarget();
      if (active && active.type === 'MODEL' && active.model_term) {
        ce.selectedType = 'MODEL';
        ce.selectedId = active.model_term;
      } else if (active && active.p_id && idx.paraById.has(active.p_id)) {
        ce.selectedType = 'PARA';
        ce.selectedId = active.p_id;
      } else {
        var topP = idx.paras.find(function (p) { return !p.is_heading && (p.load_bearing_rank || 0) >= 9; }) || idx.paras[0];
        ce.selectedType = 'PARA';
        ce.selectedId = topP ? topP.p_id : null;
      }
    }

    var res = computeCrossExam(ce.selectedType, ce.selectedId);
    var q = ce.query.trim().toLowerCase();

    var modelMatches = idx.models.filter(function (m) {
      return !q || (m.term || '').toLowerCase().indexOf(q) >= 0 || (m.crisp_definition || '').toLowerCase().indexOf(q) >= 0;
    }).slice(0, 12);

    var paraMatches = idx.paras.filter(function (p) {
      if (p.is_heading) return false;
      if (!q) return (p.load_bearing_rank || 0) >= 8;
      return p.p_id.toLowerCase().indexOf(q) >= 0 ||
        p.section.toLowerCase().indexOf(q) >= 0 ||
        String(p.summary || '').toLowerCase().indexOf(q) >= 0;
    }).slice(0, 18);

    var pickerList = '' +
      (modelMatches.length ? '<div class="qe-pick-group">Mental Models</div>' + modelMatches.map(function (m) {
        var on = ce.selectedType === 'MODEL' && ce.selectedId === m.term;
        return '<button type="button" class="qe-pick-item ' + (on ? 'is-on' : '') + '" data-ce-pick="MODEL" data-ce-id="' + esc(m.term) + '">' +
          '<strong>' + esc(m.term) + '</strong><span class="qe-muted">' + esc(m.defining_section || '') + ' · ' + esc(m.domain || '') + '</span>' +
        '</button>';
      }).join('') : '') +
      (paraMatches.length ? '<div class="qe-pick-group">Paragraphs</div>' + paraMatches.map(function (p) {
        var on = ce.selectedType === 'PARA' && ce.selectedId === p.p_id;
        return '<button type="button" class="qe-pick-item ' + (on ? 'is-on' : '') + '" data-ce-pick="PARA" data-ce-id="' + esc(p.p_id) + '">' +
          '<strong>' + esc(p.p_id) + ' <span class="qe-badge-sec">' + esc(p.section) + '</span></strong>' +
          '<span class="qe-muted">' + esc(truncate(p.summary || idx.textByPid.get(p.p_id), 64)) + '</span>' +
        '</button>';
      }).join('') : '');

    var intelHtml = res && res.intel.length
      ? res.intel.map(function (it) {
          var v = it.Verdict || it.verdict || it.Intel_Kind || 'INTEL';
          var title = it.Title || it.title || it.Summary_Text || '';
          return '<div class="qe-intel-line"><span class="qe-pill-tier">' + esc(v) + '</span> ' + esc(truncate(title, 120)) + '</div>';
        }).join('')
      : '<div class="qe-muted" style="font-size:12px;">No CloudSync dossier attached to this target yet.</div>';

    var cardHtml = !res ? '<div class="qe-empty">Select a paragraph or mental model to cross-examine.</div>' :
      '<div class="qe-card qe-ce-head">' +
        '<div>' +
          '<div class="qe-spike-meta">' +
            '<span class="qe-badge-sec">' + esc(res.section || 'BOOK') + '</span>' +
            '<strong>' + esc(res.model && res.targetType === 'MODEL' ? res.model.term : res.p_id) + '</strong>' +
            (res.voiceLocked ? '<span class="qe-lock-tag">VOICE-LOCKED</span>' : '<span class="qe-pill-tier">UNLOCKED</span>') +
            '<span class="qe-muted">blast radius: ' + res.counter.blastCount + '</span>' +
          '</div>' +
          '<p class="qe-ce-excerpt">' + esc(res.excerpt) + '</p>' +
        '</div>' +
        '<div class="qe-ce-actions">' +
          (res.voiceLocked
            ? '<select id="qe-ce-intent">' +
                '<option value="FACT_CHECK" ' + (ce.lockedIntent === 'FACT_CHECK' ? 'selected' : '') + '>FACT_CHECK</option>' +
                '<option value="ENDNOTE_ADD" ' + (ce.lockedIntent === 'ENDNOTE_ADD' ? 'selected' : '') + '>ENDNOTE_ADD</option>' +
              '</select>'
            : '<span class="qe-muted" style="font-size:11px;">Intent: COMMENT</span>') +
          '<button type="button" class="qe-primary-btn" id="qe-ce-queue">Queue Review Note</button>' +
          (res.p_id ? '<button type="button" class="qe-mini-btn" data-jump-para="' + esc(res.p_id) + '">Open Para</button>' : '') +
        '</div>' +
      '</div>' +

      '<div class="qe-three-col">' +
        '<div class="qe-card qe-vector-card qe-v-rose">' +
          '<div class="qe-card-head"><h3>(a) Unarmed Empirical Claim Check</h3><span class="qe-volt-pill">' + res.claim.risk + '%</span></div>' +
          '<div class="qe-v-row"><span class="qe-v-label">Absolute markers:</span> ' + (res.claim.absolutes.length ? res.claim.absolutes.map(function (w) { return '<span class="qe-token-bad">' + esc(w) + '</span>'; }).join(' ') : '<span class="qe-muted">None flagged</span>') + '</div>' +
          (res.claim.numbers.length ? '<div class="qe-v-row"><span class="qe-v-label">Stats/years:</span> ' + res.claim.numbers.map(function (n) { return '<span class="qe-token">' + esc(n) + '</span>'; }).join(' ') + '</div>' : '') +
          (res.claim.claimFlags.length ? '<div class="qe-v-block"><div class="qe-v-label">Structural audit flags</div>' + res.claim.claimFlags.map(function (f) { return '<div class="qe-flag-line">' + esc(f) + '</div>'; }).join('') + '</div>' : '') +
          (res.claim.sentences.length ? '<div class="qe-v-block"><div class="qe-v-label">Unhedged line excerpts</div>' + res.claim.sentences.map(function (s) { return '<blockquote class="qe-quote">' + esc(truncate(s, 150)) + '</blockquote>'; }).join('') + '</div>' : '') +
          '<div class="qe-v-block"><div class="qe-v-label">CloudSync Intel (' + res.intel.length + ')</div>' + intelHtml + '</div>' +
        '</div>' +

        '<div class="qe-card qe-vector-card qe-v-cyan">' +
          '<div class="qe-card-head"><h3>(b) Hidden Logical Premise / Missing If</h3><span class="qe-volt-pill is-cyan">' + res.premise.dependsNodes.length + ' deps</span></div>' +
          '<p class="qe-v-question">' + esc(res.premise.question) + '</p>' +
          '<div class="qe-v-row"><span class="qe-v-label">Causal leap markers:</span> <strong>' + res.premise.causalCount + '</strong></div>' +
          (res.premise.prereqs.length ? '<div class="qe-v-block"><div class="qe-v-label">Model Prerequisites</div><div class="qe-chip-wrap">' + res.premise.prereqs.map(function (pr) { return '<span class="qe-token">' + esc(pr) + '</span>'; }).join('') + '</div></div>' : '') +
          (res.premise.dependsNodes.length ? '<div class="qe-v-block"><div class="qe-v-label">Upstream depends_on nodes</div><div class="qe-chip-wrap">' + res.premise.dependsNodes.map(function (dn) { return '<button type="button" class="qe-chip-link" data-jump-para="' + esc(dn.p_id) + '">' + esc(dn.p_id) + ' (' + esc(dn.section) + ' r' + (dn.load_bearing_rank || 0) + ')</button>'; }).join('') + '</div></div>' : '') +
          (res.premise.weakParents.length ? '<div class="qe-flag-line">' + res.premise.weakParents.length + ' upstream parent(s) carry rank &lt;= 5 or structural flags.</div>' : '') +
          (res.premise.sentences.length ? '<div class="qe-v-block"><div class="qe-v-label">Inferential pivots</div>' + res.premise.sentences.map(function (s) { return '<blockquote class="qe-quote">' + esc(truncate(s, 140)) + '</blockquote>'; }).join('') + '</div>' : '') +
        '</div>' +

        '<div class="qe-card qe-vector-card qe-v-gold">' +
          '<div class="qe-card-head"><h3>(c) Strongest Counter-Objection</h3><span class="qe-volt-pill is-gold">Stress-Test</span></div>' +
          '<p class="qe-v-question">' + esc(res.counter.stressQuestion) + '</p>' +
          (res.counter.contrasts.length ? '<div class="qe-v-block"><div class="qe-v-label">Rival Contrasts</div><div class="qe-chip-wrap">' + res.counter.contrasts.map(function (c) { return '<span class="qe-token-gold">' + esc(c) + '</span>'; }).join('') + '</div></div>' : '') +
          (res.counter.tensionFlags.length ? '<div class="qe-v-block"><div class="qe-v-label">Tension Flags</div>' + res.counter.tensionFlags.map(function (f) { return '<div class="qe-flag-line">' + esc(f) + '</div>'; }).join('') + '</div>' : '') +
          (res.counter.counterParas.length ? '<div class="qe-v-block"><div class="qe-v-label">Adjacent Objections / Rebuttals</div><div class="qe-chip-wrap">' + res.counter.counterParas.map(function (cp) { return '<button type="button" class="qe-chip-link" data-jump-para="' + esc(cp.p_id) + '">' + esc(cp.p_id) + ' · ' + esc(cp.role) + '</button>'; }).join('') + '</div></div>' : '') +
          (res.counter.downstreamPids.length ? '<div class="qe-v-block"><div class="qe-v-label">Downstream Blast Targets</div><div class="qe-chip-wrap">' + res.counter.downstreamPids.map(function (dp) { return '<button type="button" class="qe-chip-link" data-jump-para="' + esc(dp) + '">' + esc(dp) + '</button>'; }).join('') + '</div></div>' : '') +
        '</div>' +
      '</div>';

    return '<div class="qe-ce-layout">' +
      '<aside class="qe-card qe-ce-sidebar">' +
        '<input type="search" id="qe-ce-search" class="qe-input" placeholder="Search P-ID, section, or model..." value="' + esc(ce.query) + '">' +
        '<div class="qe-scroll-list qe-ce-list">' + pickerList + '</div>' +
      '</aside>' +
      '<div class="qe-ce-main">' + cardHtml + '</div>' +
    '</div>';
  }

  function renderTracksPanel() {
    var tracks = computeTracks();
    var active = tracks.find(function (t) { return t.id === state.tracks.activeId; }) || tracks[0];
    var fSec = state.tracks.filterSec;
    var q = state.tracks.search.trim().toLowerCase();

    var secsInTrack = [];
    var seenSec = new Set();
    active.items.forEach(function (p) {
      if (!seenSec.has(p.section)) { seenSec.add(p.section); secsInTrack.push(p.section); }
    });

    var filtered = active.items.filter(function (p) {
      if (fSec !== 'ALL' && p.section !== fSec) return false;
      if (q && p.p_id.toLowerCase().indexOf(q) === -1 && String(p.summary || '').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    var cards = tracks.map(function (t) {
      var on = t.id === active.id;
      return '<button type="button" class="qe-track-card ' + (on ? 'is-on' : '') + '" data-track-id="' + esc(t.id) + '" style="--trk-accent:' + t.accent + '">' +
        '<div class="qe-track-title">' + esc(t.title) + '</div>' +
        '<div class="qe-track-sub">' + esc(t.subtitle) + '</div>' +
        '<div class="qe-track-stats">' +
          '<span><strong>' + fmtNum(t.words) + '</strong>w</span>' +
          '<span><strong>' + t.readTime + '</strong></span>' +
          '<span><strong>' + t.modelCoverage + '%</strong> models</span>' +
          '<span><strong>' + t.items.length + '</strong> paras</span>' +
        '</div>' +
      '</button>';
    }).join('');

    var rows = filtered.map(function (p, i) {
      return '<div class="qe-track-step">' +
        '<span class="qe-rank-num">' + (i + 1) + '</span>' +
        '<div class="qe-track-step-body">' +
          '<div class="qe-spike-meta">' +
            '<span class="qe-badge-sec">' + esc(p.section) + '</span>' +
            '<strong>' + esc(p.p_id) + '</strong>' +
            '<span class="qe-pill-tier">' + esc(p.role || 'prose') + '</span>' +
            (p.voice_protected ? '<span class="qe-lock-tag">LOCKED</span>' : '') +
            '<span class="qe-muted">' + p.word_count + 'w · r' + (p.load_bearing_rank || 0) + '</span>' +
          '</div>' +
          '<div class="qe-spike-excerpt">' + esc(truncate(p.summary || ensureIndex().textByPid.get(p.p_id), 150)) + '</div>' +
        '</div>' +
        '<div class="qe-orphan-actions">' +
          '<button type="button" class="qe-mini-btn" data-jump-ms="' + esc(p.section) + ',' + esc(p.p_id) + '">Manuscript</button>' +
          '<button type="button" class="qe-mini-btn" data-jump-wm="' + esc(p.section) + ',' + esc(p.p_id) + '">Work</button>' +
          '<button type="button" class="qe-chip-link" data-jump-para="' + esc(p.p_id) + '">X-Ray</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="qe-panel-grid">' +
      '<div class="qe-track-grid">' + cards + '</div>' +
      '<div class="qe-card">' +
        '<div class="qe-card-head">' +
          '<div><h3>' + esc(active.title) + ' (' + filtered.length + ' / ' + active.items.length + ' steps)</h3><div class="qe-muted" style="font-size:12px;">' + fmtNum(active.words) + ' words · ' + active.readTime + ' at 235 wpm · ' + active.modelCount + ' models covered (' + active.modelCoverage + '%) · ' + active.voiceCount + ' voice-locked</div></div>' +
          '<div class="qe-inline-actions">' +
            '<select id="qe-track-sec" class="qe-select-sm">' +
              '<option value="ALL">All sections</option>' +
              secsInTrack.map(function (s) { return '<option value="' + esc(s) + '" ' + (fSec === s ? 'selected' : '') + '>' + esc(s) + '</option>'; }).join('') +
            '</select>' +
            '<input type="search" id="qe-track-search" class="qe-input qe-input-sm" placeholder="Filter steps..." value="' + esc(state.tracks.search) + '">' +
            '<button type="button" class="qe-primary-btn" id="qe-track-copy">Copy Track Markdown</button>' +
          '</div>' +
        '</div>' +
        '<div class="qe-scroll-list qe-track-list">' + (rows || '<div class="qe-empty">No steps match this filter.</div>') + '</div>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------------
     Modal Rendering & Event Wiring
     ------------------------------------------------------------------------ */
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + MODAL_ID + '{position:fixed;inset:0;z-index:12050;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(4,4,7,0.78);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);}',
      '#' + MODAL_ID + '.is-open{display:flex;}',
      '.qe-shell{width:min(1340px,96vw);height:min(90vh,900px);display:flex;flex-direction:column;border-radius:18px;overflow:hidden;background:var(--bg-panel-elevated,rgba(24,24,30,0.92));border:1px solid var(--border-subtle,rgba(212,175,106,0.22));box-shadow:0 32px 96px rgba(0,0,0,0.72),inset 0 1px 0 rgba(255,248,232,0.08);color:var(--ink-primary,#f5f1e8);font-family:var(--font-sans,sans-serif);}',
      '.qe-header{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:14px 20px;border-bottom:1px solid var(--border-subtle,rgba(212,175,106,0.16));background:linear-gradient(180deg,rgba(212,175,106,0.06),transparent);}',
      '.qe-brand{display:flex;align-items:baseline;gap:10px;min-width:0;}',
      '.qe-brand h2{margin:0;font:600 22px/1.1 var(--font-display,Georgia,serif);letter-spacing:0.01em;color:var(--ink-primary,#f5f1e8);}',
      '.qe-brand .qe-kicker{font:600 10px/1 var(--font-mono,monospace);letter-spacing:0.12em;text-transform:uppercase;color:var(--accent-gold,#d4af6a);padding:4px 7px;border-radius:99px;border:1px solid rgba(212,175,106,0.34);background:rgba(212,175,106,0.1);}',
      '.qe-brand .qe-meta{font:400 11px/1 var(--font-mono,monospace);color:var(--ink-muted,#706b65);white-space:nowrap;}',
      '.qe-close-btn{border:1px solid var(--border-subtle,rgba(212,175,106,0.22));background:rgba(255,255,255,0.04);color:var(--ink-primary,#f5f1e8);border-radius:10px;padding:7px 11px;font:500 12px/1 var(--font-mono,monospace);cursor:pointer;}',
      '.qe-close-btn:hover{border-color:var(--accent-gold,#d4af6a);color:var(--accent-gold,#d4af6a);}',
      '.qe-tabs{display:flex;gap:6px;padding:10px 20px;border-bottom:1px solid var(--border-subtle,rgba(212,175,106,0.14));overflow-x:auto;background:rgba(0,0,0,0.22);}',
      '.qe-tab-btn{border:1px solid transparent;background:transparent;color:var(--ink-secondary,#a8a29e);padding:8px 13px;border-radius:10px;font:500 12.5px/1.2 var(--font-sans,sans-serif);cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:7px;transition:all 0.14s ease;}',
      '.qe-tab-btn:hover{color:var(--ink-primary,#f5f1e8);background:rgba(255,255,255,0.04);}',
      '.qe-tab-btn.is-active{color:var(--accent-gold,#d4af6a);border-color:rgba(212,175,106,0.34);background:rgba(212,175,106,0.11);}',
      '.qe-tab-key{font:600 10px/1 var(--font-mono,monospace);opacity:0.65;}',
      '.qe-body{flex:1;overflow:auto;padding:16px 20px 24px;}',
      '.qe-panel-grid{display:flex;flex-direction:column;gap:14px;}',
      '.qe-card{background:var(--bg-card,rgba(20,20,25,0.82));border:1px solid var(--border-subtle,rgba(212,175,106,0.16));border-radius:14px;padding:14px 16px;box-shadow:0 4px 18px rgba(0,0,0,0.22);}',
      '.qe-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px;}',
      '.qe-card-head h3{margin:0;font:600 14.5px/1.2 var(--font-sans,sans-serif);color:var(--ink-primary,#f5f1e8);}',
      '.qe-subhead{margin:14px 0 8px;font:600 11.5px/1.2 var(--font-mono,monospace);text-transform:uppercase;letter-spacing:0.08em;color:var(--accent-gold,#d4af6a);}',
      '.qe-muted{color:var(--ink-muted,#706b65);}',
      '.qe-empty{padding:16px;text-align:center;color:var(--ink-muted,#706b65);font-size:12.5px;}',
      '.qe-kpi-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;}',
      '.qe-kpi-card{background:var(--bg-card,rgba(20,20,25,0.86));border:1px solid var(--border-subtle,rgba(212,175,106,0.16));border-radius:12px;padding:12px 13px;}',
      '.qe-kpi-label{font:500 10.5px/1.2 var(--font-mono,monospace);text-transform:uppercase;letter-spacing:0.05em;color:var(--ink-secondary,#a8a29e);margin-bottom:6px;}',
      '.qe-kpi-val{font:600 22px/1.1 var(--font-mono,monospace);color:var(--ink-primary,#f5f1e8);}',
      '.qe-kpi-sub{font:400 11px/1.3 var(--font-sans,sans-serif);color:var(--ink-muted,#706b65);margin-top:4px;}',
      '.qe-tone-mint .qe-kpi-val{color:var(--accent-mint,#52c79a);}',
      '.qe-tone-cyan .qe-kpi-val{color:var(--accent-cyan,#67c5e8);}',
      '.qe-tone-rose .qe-kpi-val{color:var(--accent-rose,#e07a5f);}',
      '.qe-tone-gold .qe-kpi-val{color:var(--accent-gold,#d4af6a);}',
      '.qe-controls-bar{display:flex;align-items:center;gap:18px;flex-wrap:wrap;font-size:12.5px;color:var(--ink-prose,#e9e3d5);}',
      '.qe-slider-ctrl{display:flex;align-items:center;gap:10px;min-width:250px;}',
      '.qe-slider-ctrl input[type=range]{accent-color:var(--accent-gold,#d4af6a);width:130px;}',
      '.qe-toggle-ctrl{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--ink-secondary,#a8a29e);cursor:pointer;}',
      '.qe-toggle-ctrl input{accent-color:var(--accent-gold,#d4af6a);}',
      '.qe-inline-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.qe-mini-btn{border:1px solid var(--border-subtle,rgba(212,175,106,0.2));background:rgba(255,255,255,0.03);color:var(--ink-secondary,#a8a29e);padding:4px 9px;border-radius:7px;font:500 11px/1.2 var(--font-mono,monospace);cursor:pointer;}',
      '.qe-mini-btn:hover{color:var(--ink-primary,#f5f1e8);border-color:rgba(212,175,106,0.45);}',
      '.qe-mini-btn.is-on{color:#09090b;background:var(--accent-gold,#d4af6a);border-color:var(--accent-gold,#d4af6a);font-weight:600;}',
      '.qe-mini-btn.is-on-cyan{color:#09090b;background:var(--accent-cyan,#67c5e8);border-color:var(--accent-cyan,#67c5e8);font-weight:600;}',
      '.qe-primary-btn{border:1px solid var(--accent-gold,#d4af6a);background:linear-gradient(135deg,var(--accent-gold,#d4af6a),#b8914e);color:#09090b;padding:7px 13px;border-radius:9px;font:600 12px/1.1 var(--font-sans,sans-serif);cursor:pointer;white-space:nowrap;}',
      '.qe-primary-btn:hover{filter:brightness(1.08);}',
      '.qe-chip-link{border:1px solid rgba(103,197,232,0.3);background:rgba(103,197,232,0.1);color:var(--accent-cyan,#67c5e8);padding:3px 7px;border-radius:6px;font:500 11px/1.2 var(--font-mono,monospace);cursor:pointer;}',
      '.qe-chip-link:hover{background:rgba(103,197,232,0.2);}',
      '.qe-legend{display:flex;gap:12px;flex-wrap:wrap;font:500 11px/1 var(--font-mono,monospace);color:var(--ink-secondary,#a8a29e);}',
      '.qe-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:middle;}',
      '.qe-svg-chart{width:100%;height:auto;display:block;}',
      '.qe-two-col{display:grid;grid-template-columns:1fr 1fr;gap:14px;}',
      '.qe-three-col{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}',
      '.qe-scroll-list{max-height:300px;overflow:auto;display:flex;flex-direction:column;gap:6px;padding-right:4px;}',
      '.qe-sec-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.05);font-size:12px;}',
      '.qe-sec-name{display:flex;align-items:center;gap:6px;min-width:118px;}',
      '.qe-sec-nums{font:500 11px/1 var(--font-mono,monospace);color:var(--ink-prose,#e9e3d5);}',
      '.qe-sec-btns{display:flex;gap:4px;}',
      '.qe-badge-sec{display:inline-block;padding:2px 6px;border-radius:5px;font:600 10px/1.2 var(--font-mono,monospace);background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.14);color:var(--ink-primary,#f5f1e8);}',
      '.qe-lock-tag{display:inline-block;padding:2px 5px;border-radius:4px;font:700 9px/1.2 var(--font-mono,monospace);background:rgba(212,175,106,0.16);border:1px solid rgba(212,175,106,0.4);color:var(--accent-gold,#d4af6a);}',
      '.qe-pill-tier{display:inline-block;padding:2px 5px;border-radius:4px;font:600 9.5px/1.2 var(--font-mono,monospace);background:rgba(177,151,252,0.14);color:var(--accent-violet,#b197fc);border:1px solid rgba(177,151,252,0.3);}',
      '.qe-pill-tier.is-pillar{background:rgba(224,122,95,0.16);color:var(--accent-rose,#e07a5f);border-color:rgba(224,122,95,0.38);}',
      '.qe-orphan-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 9px;border-radius:8px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.05);}',
      '.qe-orphan-main{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:12px;}',
      '.qe-orphan-actions{display:flex;align-items:center;gap:5px;flex-shrink:0;}',
      '.qe-dna-toolbar{display:flex;align-items:end;gap:14px;flex-wrap:wrap;}',
      '.qe-dna-pick{display:flex;flex-direction:column;gap:4px;min-width:210px;}',
      '.qe-dna-pick label{font:600 10.5px/1 var(--font-mono,monospace);text-transform:uppercase;color:var(--ink-secondary,#a8a29e);display:flex;align-items:center;gap:6px;}',
      '.qe-dna-pick select,.qe-select-sm,#qe-ce-intent{background:rgba(10,10,14,0.88);color:var(--ink-primary,#f5f1e8);border:1px solid var(--border-subtle,rgba(212,175,106,0.22));border-radius:8px;padding:6px 9px;font:500 12px/1.2 var(--font-sans,sans-serif);}',
      '.qe-dot-cyan{width:8px;height:8px;border-radius:50%;background:var(--accent-cyan,#67c5e8);display:inline-block;}',
      '.qe-dot-gold{width:8px;height:8px;border-radius:50%;background:var(--accent-gold,#d4af6a);display:inline-block;}',
      '.qe-radar-card{display:flex;flex-direction:column;}',
      '.qe-radar-svg{width:100%;max-width:410px;margin:0 auto;display:block;}',
      '.qe-table{width:100%;border-collapse:collapse;font:500 12px/1.4 var(--font-mono,monospace);}',
      '.qe-table th,.qe-table td{padding:5px 8px;border-bottom:1px solid rgba(255,255,255,0.06);text-align:left;}',
      '.qe-table th{color:var(--ink-muted,#706b65);font-size:10.5px;text-transform:uppercase;}',
      '.qe-chip-wrap{display:flex;flex-wrap:wrap;gap:6px;}',
      '.qe-dna-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.04);color:var(--ink-prose,#e9e3d5);padding:4px 9px;border-radius:99px;font:500 11.5px/1.2 var(--font-sans,sans-serif);cursor:pointer;}',
      '.qe-dna-chip.is-model{border-color:rgba(212,175,106,0.34);color:var(--accent-gold,#d4af6a);}',
      '.qe-chip-num{font:600 10px/1 var(--font-mono,monospace);color:var(--ink-muted,#706b65);}',
      '.qe-echo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}',
      '.qe-echo-card{padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.025);border:1px solid rgba(177,151,252,0.22);display:flex;flex-direction:column;gap:8px;}',
      '.qe-echo-head{display:flex;justify-content:space-between;align-items:center;font-size:11px;}',
      '.qe-echo-score{color:var(--accent-violet,#b197fc);font:600 11px/1 var(--font-mono,monospace);}',
      '.qe-echo-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.qe-echo-pair p{margin:5px 0 0;font:400 12px/1.4 var(--font-serif,Georgia,serif);color:var(--ink-prose,#e9e3d5);}',
      '.qe-echo-tokens{display:flex;flex-wrap:wrap;gap:5px;}',
      '.qe-echo-tokens span{padding:2px 6px;border-radius:4px;background:rgba(177,151,252,0.12);color:var(--accent-violet,#b197fc);font:500 10.5px/1.2 var(--font-mono,monospace);}',
      '.qe-ecg-wrap{position:relative;border-radius:10px;overflow:hidden;border:1px solid rgba(255,255,255,0.09);cursor:crosshair;}',
      '#qe-ecg-canvas{display:block;width:100%;height:250px;}',
      '.qe-ecg-tooltip{position:absolute;pointer-events:none;z-index:10;max-width:290px;padding:9px 11px;border-radius:9px;background:rgba(12,12,16,0.95);border:1px solid var(--border-subtle,rgba(212,175,106,0.34));box-shadow:0 10px 28px rgba(0,0,0,0.6);font:400 11.5px/1.4 var(--font-sans,sans-serif);color:var(--ink-primary,#f5f1e8);}',
      '.qe-ecg-footer{display:flex;gap:18px;flex-wrap:wrap;margin-top:9px;font:500 11.5px/1 var(--font-mono,monospace);color:var(--ink-secondary,#a8a29e);}',
      '.qe-spike-row,.qe-flat-row,.qe-track-step{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:9px;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);cursor:pointer;}',
      '.qe-spike-row:hover,.qe-flat-row:hover,.qe-track-step:hover{border-color:rgba(212,175,106,0.36);background:rgba(212,175,106,0.05);}',
      '.qe-rank-num{min-width:22px;height:22px;border-radius:6px;background:rgba(255,255,255,0.06);display:flex;align-items:center;justify-content:center;font:600 10.5px/1 var(--font-mono,monospace);color:var(--ink-secondary,#a8a29e);}',
      '.qe-spike-body,.qe-track-step-body{flex:1;min-width:0;}',
      '.qe-spike-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;}',
      '.qe-spike-excerpt{margin-top:4px;font:400 12px/1.38 var(--font-serif,Georgia,serif);color:var(--ink-prose,#e9e3d5);}',
      '.qe-volt-pill{padding:4px 8px;border-radius:7px;font:700 12px/1 var(--font-mono,monospace);background:rgba(224,122,95,0.16);color:var(--accent-rose,#e07a5f);border:1px solid rgba(224,122,95,0.38);white-space:nowrap;}',
      '.qe-volt-pill.is-flat{background:rgba(103,197,232,0.12);color:var(--accent-cyan,#67c5e8);border-color:rgba(103,197,232,0.3);}',
      '.qe-volt-pill.is-cyan{background:rgba(103,197,232,0.14);color:var(--accent-cyan,#67c5e8);border-color:rgba(103,197,232,0.34);}',
      '.qe-volt-pill.is-gold{background:rgba(212,175,106,0.15);color:var(--accent-gold,#d4af6a);border-color:rgba(212,175,106,0.36);}',
      '.qe-ce-layout{display:grid;grid-template-columns:280px 1fr;gap:14px;min-height:560px;}',
      '.qe-ce-sidebar{display:flex;flex-direction:column;gap:10px;padding:12px;}',
      '.qe-ce-list{max-height:60vh;}',
      '.qe-ce-main{display:flex;flex-direction:column;gap:12px;min-width:0;}',
      '.qe-input{width:100%;box-sizing:border-box;background:rgba(10,10,14,0.88);color:var(--ink-primary,#f5f1e8);border:1px solid var(--border-subtle,rgba(212,175,106,0.22));border-radius:9px;padding:8px 10px;font:400 12.5px/1.2 var(--font-sans,sans-serif);}',
      '.qe-input-sm{width:160px;padding:5px 8px;font-size:12px;}',
      '.qe-pick-group{font:600 10px/1 var(--font-mono,monospace);text-transform:uppercase;letter-spacing:0.09em;color:var(--accent-gold,#d4af6a);margin:6px 2px 2px;}',
      '.qe-pick-item{width:100%;text-align:left;background:rgba(255,255,255,0.025);border:1px solid rgba(255,255,255,0.06);border-radius:8px;padding:7px 9px;color:var(--ink-primary,#f5f1e8);cursor:pointer;display:flex;flex-direction:column;gap:3px;font-size:12px;}',
      '.qe-pick-item:hover,.qe-pick-item.is-on{border-color:rgba(212,175,106,0.44);background:rgba(212,175,106,0.1);}',
      '.qe-ce-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;}',
      '.qe-ce-excerpt{margin:8px 0 0;font:400 13px/1.5 var(--font-serif,Georgia,serif);color:var(--ink-prose,#e9e3d5);max-width:74ch;}',
      '.qe-ce-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.qe-vector-card{display:flex;flex-direction:column;gap:10px;}',
      '.qe-v-rose{border-top:2px solid var(--accent-rose,#e07a5f);}',
      '.qe-v-cyan{border-top:2px solid var(--accent-cyan,#67c5e8);}',
      '.qe-v-gold{border-top:2px solid var(--accent-gold,#d4af6a);}',
      '.qe-v-row{font-size:12px;line-height:1.5;}',
      '.qe-v-block{display:flex;flex-direction:column;gap:5px;}',
      '.qe-v-label{font:600 10px/1.2 var(--font-mono,monospace);text-transform:uppercase;letter-spacing:0.06em;color:var(--ink-muted,#706b65);}',
      '.qe-v-question{margin:0;font:500 13px/1.5 var(--font-serif,Georgia,serif);color:var(--ink-primary,#f5f1e8);}',
      '.qe-token,.qe-token-bad,.qe-token-gold{display:inline-block;padding:2px 6px;border-radius:5px;font:500 11px/1.2 var(--font-mono,monospace);background:rgba(103,197,232,0.12);color:var(--accent-cyan,#67c5e8);border:1px solid rgba(103,197,232,0.28);}',
      '.qe-token-bad{background:rgba(224,122,95,0.15);color:var(--accent-rose,#e07a5f);border-color:rgba(224,122,95,0.34);}',
      '.qe-token-gold{background:rgba(212,175,106,0.15);color:var(--accent-gold,#d4af6a);border-color:rgba(212,175,106,0.34);}',
      '.qe-flag-line{padding:6px 8px;border-radius:7px;background:rgba(224,122,95,0.08);border-left:2px solid var(--accent-rose,#e07a5f);font-size:11.5px;color:var(--ink-prose,#e9e3d5);}',
      '.qe-intel-line{font-size:11.5px;color:var(--ink-prose,#e9e3d5);line-height:1.4;}',
      '.qe-quote{margin:0;padding:6px 9px;border-left:2px solid rgba(255,255,255,0.2);background:rgba(0,0,0,0.24);font:italic 12px/1.45 var(--font-serif,Georgia,serif);color:var(--ink-prose,#e9e3d5);border-radius:0 6px 6px 0;}',
      '.qe-track-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;}',
      '.qe-track-card{text-align:left;background:var(--bg-card,rgba(20,20,25,0.85));border:1px solid var(--border-subtle,rgba(212,175,106,0.16));border-top:3px solid var(--trk-accent,var(--accent-gold,#d4af6a));border-radius:12px;padding:12px 13px;cursor:pointer;display:flex;flex-direction:column;gap:7px;color:var(--ink-primary,#f5f1e8);}',
      '.qe-track-card.is-on{background:rgba(212,175,106,0.09);box-shadow:0 0 0 1px var(--trk-accent,var(--accent-gold,#d4af6a));}',
      '.qe-track-title{font:600 13.5px/1.2 var(--font-sans,sans-serif);}',
      '.qe-track-sub{font:400 11.5px/1.35 var(--font-sans,sans-serif);color:var(--ink-secondary,#a8a29e);flex:1;}',
      '.qe-track-stats{display:flex;flex-wrap:wrap;gap:8px;font:500 10.5px/1 var(--font-mono,monospace);color:var(--ink-muted,#706b65);}',
      '.qe-track-stats strong{color:var(--ink-primary,#f5f1e8);}',
      '.qe-track-list{max-height:420px;}',
      '.qe-track-step{cursor:default;}',
      '#' + PILL_ID + '{position:fixed;bottom:18px;right:18px;z-index:960;border:1px solid rgba(212,175,106,0.42);background:var(--bg-panel-elevated,rgba(24,24,30,0.9));backdrop-filter:blur(12px);color:var(--accent-gold,#d4af6a);border-radius:99px;padding:8px 14px;font:600 12px/1 var(--font-mono,monospace);cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,0.5);}',
      '@media(max-width:1080px){.qe-kpi-row{grid-template-columns:repeat(2,minmax(0,1fr));}.qe-three-col,.qe-track-grid{grid-template-columns:1fr;}.qe-two-col,.qe-echo-grid,.qe-ce-layout{grid-template-columns:1fr;}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function ensureModal() {
    injectStyles();
    var el = document.getElementById(MODAL_ID);
    if (el) return el;

    el = document.createElement('div');
    el.id = MODAL_ID;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Quantum Lab');
    el.innerHTML =
      '<div class="qe-shell">' +
        '<header class="qe-header">' +
          '<div class="qe-brand">' +
            '<h2>Quantum Lab</h2>' +
            '<span class="qe-kicker">Alt+Q</span>' +
            '<span class="qe-meta" id="qe-meta-line"></span>' +
          '</div>' +
          '<button type="button" class="qe-close-btn" id="qe-close-btn">ESC</button>' +
        '</header>' +
        '<nav class="qe-tabs" role="tablist">' +
          '<button type="button" class="qe-tab-btn" data-panel="surgeon"><span class="qe-tab-key">1</span>What-If Book Surgeon</button>' +
          '<button type="button" class="qe-tab-btn" data-panel="dna"><span class="qe-tab-key">2</span>Conceptual DNA Radar</button>' +
          '<button type="button" class="qe-tab-btn" data-panel="ecg"><span class="qe-tab-key">3</span>Rhetorical Voltage ECG</button>' +
          '<button type="button" class="qe-tab-btn" data-panel="crossexam"><span class="qe-tab-key">4</span>Boardroom Cross-Exam</button>' +
          '<button type="button" class="qe-tab-btn" data-panel="tracks"><span class="qe-tab-key">5</span>Curated Reader Tracks</button>' +
        '</nav>' +
        '<main class="qe-body" id="qe-body"></main>' +
      '</div>';

    document.body.appendChild(el);

    el.addEventListener('click', function (ev) {
      if (ev.target === el) { close(); return; }
      handleModalClick(ev);
    });
    el.addEventListener('change', handleModalChange);
    el.addEventListener('input', handleModalInput);

    return el;
  }

  function render() {
    var modal = ensureModal();
    var idx = ensureIndex();
    var meta = modal.querySelector('#qe-meta-line');
    if (meta) meta.textContent = fmtNum(idx.paraCount) + ' paras · ' + fmtNum(idx.totalWords) + 'w · ' + idx.models.length + ' models · read-only';

    modal.querySelectorAll('.qe-tab-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-panel') === state.panel);
    });

    var body = modal.querySelector('#qe-body');
    if (!body) return;

    if (state.panel === 'surgeon') body.innerHTML = renderSurgeonPanel();
    else if (state.panel === 'dna') body.innerHTML = renderDNAPanel();
    else if (state.panel === 'ecg') {
      body.innerHTML = renderECGPanel();
      requestAnimationFrame(function () {
        drawECGCanvas();
        bindECGPointer();
      });
    } else if (state.panel === 'crossexam') body.innerHTML = renderCrossExamPanel();
    else if (state.panel === 'tracks') body.innerHTML = renderTracksPanel();
  }

  function bindECGPointer() {
    var canvas = document.getElementById('qe-ecg-canvas');
    var tip = document.getElementById('qe-ecg-tooltip');
    if (!canvas || !tip) return;

    function pickPoint(ev) {
      var g = canvas._qeGeom;
      if (!g || !g.pts.length) return null;
      var rect = canvas.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var ratio = clamp((x - g.padL) / Math.max(1, g.plotW), 0, 1);
      var i = Math.round(ratio * (g.pts.length - 1));
      return { pt: g.pts[i], x: x, y: ev.clientY - rect.top, width: rect.width };
    }

    canvas.onmousemove = function (ev) {
      var hit = pickPoint(ev);
      if (!hit) return;
      var pt = hit.pt;
      state.ecg.hoverPid = pt.p_id;
      drawECGCanvas();
      tip.hidden = false;
      tip.innerHTML =
        '<div><strong style="color:' + pt.color + '">' + esc(pt.p_id) + '</strong> · ' + esc(pt.section) + (pt.voice_protected ? ' · <span style="color:var(--accent-gold,#d4af6a)">LOCKED</span>' : '') + '</div>' +
        '<div style="color:var(--ink-secondary,#a8a29e);margin:2px 0 4px;">' + pt.word_count + 'w · Voltage <strong>' + pt.voltage + '</strong>' + (pt.pivots.length ? ' · pivots: ' + esc(pt.pivots.join(', ')) : '') + '</div>' +
        '<div style="color:var(--ink-prose,#e9e3d5);">' + esc(pt.excerpt) + '</div>';
      var left = hit.x + 14;
      if (left + 295 > hit.width) left = Math.max(8, hit.x - 295);
      tip.style.left = left + 'px';
      tip.style.top = clamp(hit.y - 36, 8, 150) + 'px';
    };

    canvas.onmouseleave = function () {
      state.ecg.hoverPid = null;
      tip.hidden = true;
      drawECGCanvas();
    };

    canvas.onclick = function (ev) {
      var hit = pickPoint(ev);
      if (!hit || !hit.pt) return;
      goPara(hit.pt.p_id, true);
    };
  }

  function queueReviewNote(res) {
    if (!res) return;
    var intent = res.voiceLocked ? (state.crossexam.lockedIntent || 'FACT_CHECK') : 'COMMENT';
    var label = res.model && res.targetType === 'MODEL' ? res.model.term : res.p_id;
    var parts = ['[Quantum Lab Cross-Exam | ' + intent + '] ' + label];
    if (res.claim.absolutes.length) parts.push('Unhedged markers: ' + res.claim.absolutes.join(', '));
    if (res.claim.claimFlags.length) parts.push('Flags: ' + res.claim.claimFlags.slice(0, 2).join(' | '));
    parts.push('Missing If: ' + res.premise.question);
    parts.push('Stress-Test: ' + res.counter.stressQuestion);
    var noteText = parts.join('\n');

    var targetCtx = {
      target_type: res.targetType === 'MODEL' ? 'MODEL' : 'PARA',
      section: res.section || null,
      p_id: res.p_id || null,
      model_term: res.model ? res.model.term : null,
      voice_locked: !!res.voiceLocked,
      excerpt: truncate(res.excerpt, 140),
      blast_radius: res.counter.blastCount,
      intent: intent
    };

    try {
      if (root.CommandDock && typeof root.CommandDock.queueCommand === 'function') {
        if (typeof root.CommandDock.setTarget === 'function') root.CommandDock.setTarget(targetCtx);
        root.CommandDock.queueCommand(noteText, targetCtx);
        toast('Queued ' + intent + ' note for ' + label + '.', 'success');
        return;
      }
      if (root.CommandDock && typeof root.CommandDock.addCommand === 'function') {
        root.CommandDock.addCommand(Object.assign({ command_text: noteText }, targetCtx));
        toast('Queued ' + intent + ' note for ' + label + '.', 'success');
        return;
      }
      if (root.CloudSync && typeof root.CloudSync.addUserCommand === 'function') {
        root.CloudSync.addUserCommand(Object.assign({
          id: 'QE-' + Date.now(),
          created_at: new Date().toISOString(),
          command_text: noteText,
          status: 'PENDING'
        }, targetCtx));
        toast('Queued ' + intent + ' note via CloudSync.', 'success');
        return;
      }
    } catch (e) { /* fall through to clipboard */ }

    copyText(noteText, intent + ' review note');
  }

  function handleModalClick(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;

    if (t.closest('#qe-close-btn')) { close(); return; }

    var tabBtn = t.closest('[data-panel]');
    if (tabBtn) { switchPanel(tabBtn.getAttribute('data-panel')); return; }

    var jumpPara = t.closest('[data-jump-para]');
    if (jumpPara) { goPara(jumpPara.getAttribute('data-jump-para'), true); return; }

    var jumpModel = t.closest('[data-jump-model]');
    if (jumpModel) { goModel(jumpModel.getAttribute('data-jump-model'), true); return; }

    var jumpMs = t.closest('[data-jump-ms]');
    if (jumpMs) {
      var msp = jumpMs.getAttribute('data-jump-ms').split(',');
      goManuscript(msp[0], msp[1]);
      return;
    }

    var jumpWm = t.closest('[data-jump-wm]');
    if (jumpWm) {
      var wmp = jumpWm.getAttribute('data-jump-wm').split(',');
      goWorkMode(wmp[0], wmp[1]);
      return;
    }

    var secMode = t.closest('[data-sec-mode]');
    if (secMode) {
      state.surgeon.sectionModes[secMode.getAttribute('data-sec-mode')] = secMode.getAttribute('data-mode');
      render();
      return;
    }

    var tw = t.closest('[data-target-words]');
    if (tw) {
      state.surgeon.targetWords = Number(tw.getAttribute('data-target-words')) || 85000;
      render();
      return;
    }

    var pin = t.closest('[data-pin-pid]');
    if (pin) {
      var pid = pin.getAttribute('data-pin-pid');
      if (state.surgeon.pinnedPids.has(pid)) state.surgeon.pinnedPids.delete(pid);
      else state.surgeon.pinnedPids.add(pid);
      render();
      return;
    }

    var act = t.closest('[data-action]');
    if (act) {
      var a = act.getAttribute('data-action');
      if (a === 'pin-pillars') {
        ensureIndex().lexicon.forEach(function (lx) {
          if (lx.spine_tier === 'pillar' && lx.defining_p_id) state.surgeon.pinnedPids.add(lx.defining_p_id);
        });
        toast('Pinned all pillar defining paragraphs.', 'success');
        render();
      } else if (a === 'reset-surgeon') {
        state.surgeon.minRank = 8;
        state.surgeon.includeBackmatter = false;
        state.surgeon.trimDeadWood = true;
        state.surgeon.mergeChokeParas = false;
        state.surgeon.targetWords = 85000;
        state.surgeon.sectionModes = {};
        state.surgeon.pinnedPids = new Set();
        render();
      }
      return;
    }

    if (t.closest('#qe-dna-swap')) {
      var tmp = state.dna.secA;
      state.dna.secA = state.dna.secB;
      state.dna.secB = tmp;
      render();
      return;
    }

    var dnaPair = t.closest('[data-dna-pair]');
    if (dnaPair) {
      var dp = dnaPair.getAttribute('data-dna-pair').split(',');
      state.dna.secA = dp[0];
      state.dna.secB = dp[1];
      render();
      return;
    }

    var ecgR = t.closest('[data-ecg-range]');
    if (ecgR) {
      state.ecg.range = ecgR.getAttribute('data-ecg-range');
      state.ecg.hoverPid = null;
      render();
      return;
    }

    var cePick = t.closest('[data-ce-pick]');
    if (cePick) {
      state.crossexam.selectedType = cePick.getAttribute('data-ce-pick');
      state.crossexam.selectedId = cePick.getAttribute('data-ce-id');
      render();
      return;
    }

    if (t.closest('#qe-ce-queue')) {
      var res = computeCrossExam(state.crossexam.selectedType, state.crossexam.selectedId);
      queueReviewNote(res);
      return;
    }

    var trk = t.closest('[data-track-id]');
    if (trk) {
      state.tracks.activeId = trk.getAttribute('data-track-id');
      state.tracks.filterSec = 'ALL';
      render();
      return;
    }

    if (t.closest('#qe-track-copy')) {
      var activeTrk = computeTracks().find(function (x) { return x.id === state.tracks.activeId; });
      if (activeTrk) copyText(buildTrackMarkdown(activeTrk), activeTrk.title + ' Markdown');
      return;
    }
  }

  function handleModalChange(ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'qe-min-rank') { state.surgeon.minRank = Number(t.value) || 5; render(); }
    else if (t.id === 'qe-inc-bm') { state.surgeon.includeBackmatter = !!t.checked; render(); }
    else if (t.id === 'qe-trim-dw') { state.surgeon.trimDeadWood = !!t.checked; render(); }
    else if (t.id === 'qe-merge-choke') { state.surgeon.mergeChokeParas = !!t.checked; render(); }
    else if (t.id === 'qe-orphan-pillars') { state.surgeon.showOrphansOnlyPillars = !!t.checked; render(); }
    else if (t.id === 'qe-dna-secA') { state.dna.secA = t.value; render(); }
    else if (t.id === 'qe-dna-secB') { state.dna.secB = t.value; render(); }
    else if (t.id === 'qe-ecg-lock-markers') { state.ecg.showVoiceMarkers = !!t.checked; drawECGCanvas(); }
    else if (t.id === 'qe-ce-intent') { state.crossexam.lockedIntent = t.value; }
    else if (t.id === 'qe-track-sec') { state.tracks.filterSec = t.value; render(); }
  }

  function handleModalInput(ev) {
    var t = ev.target;
    if (!t) return;
    if (t.id === 'qe-min-rank') {
      state.surgeon.minRank = Number(t.value) || 5;
      var lbl = t.parentElement && t.parentElement.querySelector('strong');
      if (lbl) lbl.textContent = String(state.surgeon.minRank);
    } else if (t.id === 'qe-ce-search') {
      state.crossexam.query = t.value;
      var pos = t.selectionStart;
      render();
      var nf = document.getElementById('qe-ce-search');
      if (nf) { nf.focus(); try { nf.setSelectionRange(pos, pos); } catch (e) {} }
    } else if (t.id === 'qe-track-search') {
      state.tracks.search = t.value;
      var pos2 = t.selectionStart;
      render();
      var nf2 = document.getElementById('qe-track-search');
      if (nf2) { nf2.focus(); try { nf2.setSelectionRange(pos2, pos2); } catch (e) {} }
    }
  }

  /* ------------------------------------------------------------------------
     Launch Controls & Public API
     ------------------------------------------------------------------------ */
  function open(panel) {
    if (panel) state.panel = panel;
    var modal = ensureModal();
    state.isOpen = true;
    modal.classList.add('is-open');
    render();
  }

  function close() {
    var modal = document.getElementById(MODAL_ID);
    state.isOpen = false;
    if (modal) modal.classList.remove('is-open');
  }

  function toggle(panel) {
    if (state.isOpen && (!panel || panel === state.panel)) close();
    else open(panel || state.panel);
  }

  function switchPanel(panel) {
    var valid = ['surgeon', 'dna', 'ecg', 'crossexam', 'tracks'];
    if (valid.indexOf(panel) === -1) return;
    state.panel = panel;
    if (state.isOpen) render();
    else open(panel);
  }

  function runOnTarget(target) {
    if (target) {
      if (typeof target === 'string') {
        var idx = ensureIndex();
        if (idx.modelByTerm.has(target)) {
          state.crossexam.selectedType = 'MODEL';
          state.crossexam.selectedId = target;
        } else {
          state.crossexam.selectedType = 'PARA';
          state.crossexam.selectedId = target;
        }
      } else if (typeof target === 'object') {
        if (target.model_term && (!target.p_id || target.target_type === 'MODEL')) {
          state.crossexam.selectedType = 'MODEL';
          state.crossexam.selectedId = target.model_term;
        } else if (target.p_id) {
          state.crossexam.selectedType = 'PARA';
          state.crossexam.selectedId = target.p_id;
        }
      }
    } else {
      state.crossexam.selectedId = null;
    }
    open('crossexam');
  }

  function injectLauncher() {
    var util = document.querySelector('.atelier-util-cluster');
    var existingPill = document.getElementById(PILL_ID);
    if (util) {
      if (existingPill && existingPill.parentNode) existingPill.parentNode.removeChild(existingPill);
      if (util.querySelector('#open-quantum-btn')) return;
      if (!util.querySelector('#' + BTN_ID)) {
        var btn = document.createElement('button');
        btn.id = BTN_ID;
        btn.type = 'button';
        btn.className = 'atelier-util-btn';
        btn.title = 'Quantum Lab: Book Surgeon, DNA Radar, Rhetorical ECG, Cross-Exam & Reader Tracks (Alt+Q)';
        btn.innerHTML = '<span>Q</span><span>Quantum Lab</span>';
        btn.addEventListener('click', function () { toggle(); });
        util.insertBefore(btn, util.firstChild);
      }
    } else if (!existingPill && document.body) {
      var pill = document.createElement('button');
      pill.id = PILL_ID;
      pill.type = 'button';
      pill.title = 'Open Quantum Lab (Alt+Q)';
      pill.textContent = 'Quantum Lab · Alt+Q';
      pill.addEventListener('click', function () { toggle(); });
      document.body.appendChild(pill);
    }
  }

  function bindGlobalListeners() {
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && state.isOpen) {
        ev.preventDefault();
        close();
        return;
      }
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && (ev.key === 'q' || ev.key === 'Q')) {
        if (isTypingTarget(ev.target)) return;
        ev.preventDefault();
        toggle();
        return;
      }
      if (state.isOpen && !ev.altKey && !ev.ctrlKey && !ev.metaKey && !isTypingTarget(ev.target)) {
        var map = { '1': 'surgeon', '2': 'dna', '3': 'ecg', '4': 'crossexam', '5': 'tracks' };
        if (map[ev.key]) {
          ev.preventDefault();
          switchPanel(map[ev.key]);
        }
      }
    });

    state.resizeHandler = function () {
      if (state.isOpen && state.panel === 'ecg') drawECGCanvas();
    };
    root.addEventListener('resize', state.resizeHandler);

    if (root.StudioBus && typeof root.StudioBus.on === 'function') {
      state.busUnsub.push(root.StudioBus.on('para:select', function (payload) {
        if (payload && payload.p_id) {
          state.lastTarget = { type: 'PARA', p_id: payload.p_id, model_term: null, section: payload.section || null };
        }
      }));
      state.busUnsub.push(root.StudioBus.on('model:select', function (payload) {
        if (payload && payload.term) {
          state.lastTarget = { type: 'MODEL', model_term: payload.term, p_id: payload.p_id || null, section: null };
        }
      }));
    }
  }

  function init() {
    injectStyles();
    injectLauncher();
    bindGlobalListeners();
    if (document.body && typeof MutationObserver !== 'undefined') {
      state.observer = new MutationObserver(function () { injectLauncher(); });
      state.observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else setTimeout(init, 160);

  root.QuantumEngine = {
    open: open,
    close: close,
    toggle: toggle,
    switchPanel: switchPanel,
    runOnTarget: runOnTarget,
    version: '1.0'
  };
})(typeof window !== 'undefined' ? window : globalThis);
