/**
 * ANTI-PHILOSOPHY: Oracle Health & Echo Engine (window.OracleAutopilot)
 * Self-contained, offline, read-only diagnostic & batch editorial suite (Shortcut: Alt+E).
 *
 * 4 Interactive Panels inside one frosted-glass modal:
 *   1. Executive Book Health Scorecard  (KPIs, 85k radial arc, 18-section bar chart, sentence histogram, MD brief)
 *   2. Smart N-Gram Echo Finder         (4-gram inverted index, maximal phrase merge, side-by-side highlight)
 *   3. Concept Lifecycle Timeline       (Gantt swimmer SVG for all 67 Mental Models across 18 sections)
 *   4. Editorial Batch Macro Previewer  (4 Voice-Lock-safe read-only audit macros, TSV/MD copy, explicit CloudSync queue)
 *
 * Hard constraints:
 *   - Read-only on raw prose / window.BOOK_GRAPH
 *   - Zero microphone / audio-capture APIs
 *   - Zero external network calls
 *   - Strict HTML escaping via esc()
 */
(function (root) {
  'use strict';

  if (root.__ORACLE_AUTOPILOT_INIT__) return;
  root.__ORACLE_AUTOPILOT_INIT__ = true;

  var DEFAULT_SECTIONS = [
    'AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06',
    'CH07', 'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14',
    'EPILOGUE', 'CHEAT'
  ];

  var VOICE_LOCK_SECS = {
    AN: true, INTRO: true, CH01: true, CH02: true,
    CH03: true, CH04: true, CH05: true
  };

  var TARGET_WORDS = 85000;
  var TARGET_LOW = 78000;
  var TARGET_HIGH = 88000;
  var CH09_FALLBACK_IDX = 10;
  var CH10_FALLBACK_IDX = 11;

  var STOPWORDS = (function () {
    var list = [
      'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on',
      'with', 'he', 'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we',
      'say', 'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their',
      'what', 'so', 'up', 'out', 'if', 'about', 'who', 'get', 'which', 'go', 'me', 'when',
      'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know', 'take', 'into', 'your',
      'some', 'could', 'them', 'see', 'other', 'than', 'then', 'now', 'look', 'only', 'come',
      'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how', 'our', 'work',
      'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these', 'give', 'day',
      'most', 'us', 'is', 'are', 'was', 'were', 'been', 'being', 'has', 'had', 'does', 'did',
      'am', 'very', 'more', 'much', 'many', 'such', 'same', 'still', 'too', 'own', 'here',
      'where', 'why', 'both', 'each', 'few', 'through', 'during', 'before', 'between', 'under',
      'again', 'while', 'those', 'until', 'against', 'may', 'might', 'shall', 'should', 'must',
      'cannot', 'cant', 'dont', 'doesnt', 'didnt', 'isnt', 'arent', 'wasnt', 'werent', 'wont',
      'im', 'youre', 'hes', 'shes', 'its', 'were', 'theyre', 'ive', 'youve', 'weve', 'theyve',
      'thats', 'whats', 'whos', 'theres', 'heres', 'let', 'lets', 'yet', 'nor', 'off', 'down',
      'every', 'without', 'within', 'around', 'already', 'something', 'anything', 'nothing',
      'everything', 'someone', 'anyone', 'everyone', 'thing', 'things', 'kind', 'sort', 'lot'
    ];
    var map = Object.create(null);
    for (var i = 0; i < list.length; i++) map[list[i]] = true;
    return map;
  })();

  var DOMAIN_LABELS = {
    method: 'Method',
    epistemic: 'Epistemic',
    normative: 'Normative',
    mmp: 'MMP',
    compass: 'Compass',
    temporal: 'Temporal',
    backbone_indian_philosophy: 'Indian Phil.',
    backbone_cognitive_science: 'Cog. Science',
    backbone_psychoanalysis: 'Psychoanalysis'
  };

  var DOMAIN_COLORS = {
    method: '#67c5e8',
    epistemic: '#b197fc',
    normative: '#e07a5f',
    mmp: '#d4af6a',
    compass: '#52c79a',
    temporal: '#60a5fa',
    backbone_indian_philosophy: '#f5b942',
    backbone_cognitive_science: '#2dd4bf',
    backbone_psychoanalysis: '#f472b6'
  };

  var state = {
    isOpen: false,
    activePanel: 'health', // 'health' | 'echo' | 'lifecycle' | 'macros'
    echoFilter: 'cross',   // 'all' | 'cross' | 'high'
    echoSearch: '',
    echoLimit: 25,
    pinnedPairs: Object.create(null),
    lifecycleFilter: 'all', // 'all' | 'abandoned' | 'parachute' | 'pillars'
    lifecycleDomain: 'all',
    lifecycleSearch: '',
    macroId: 'unarmed',    // 'unarmed' | 'voicelock' | 'echoes' | 'glossary'
    macroCriticalOnly: false,
    macroCap: '25',        // '15' | '25' | '50' | 'all'
    macroQueuedIds: Object.create(null),
    cache: {
      health: null,
      echo: null,
      lifecycle: null,
      sourceStamp: ''
    },
    lastFocus: null
  };

  var dom = {
    overlay: null,
    modal: null,
    body: null,
    tooltip: null,
    navButtons: {},
    footerInfo: null
  };

  /* ------------------------------------------------------------------ */
  /*  Safety & Utility Helpers                                          */
  /* ------------------------------------------------------------------ */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(n) {
    var v = Number(n);
    if (!isFinite(v)) return '0';
    return Math.round(v).toLocaleString('en-US');
  }

  function fmtPct(num, den, digits) {
    if (!den) return '0.0%';
    return ((num / den) * 100).toFixed(digits == null ? 1 : digits) + '%';
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function extractHash(id) {
    var s = String(id || '');
    var idx = s.lastIndexOf('-');
    return idx >= 0 && idx < s.length - 1 ? s.slice(idx + 1) : '';
  }

  function isSectionVoiceLocked(sec) {
    return Boolean(sec && VOICE_LOCK_SECS[sec]);
  }

  function isParaVoiceLocked(p) {
    if (!p) return false;
    return Boolean(p.voice_protected || VOICE_LOCK_SECS[p.section]);
  }

  function isHeadingPara(p) {
    if (!p) return false;
    return Boolean(p.is_heading || p.role === 'heading');
  }

  function getBookGraph() {
    var bg = root.BOOK_GRAPH;
    if (bg && Array.isArray(bg.paragraphs)) return bg;
    return null;
  }

  function getMentalModels() {
    var mm = root.MENTAL_MODELS;
    if (mm && Array.isArray(mm.models)) return mm;
    if (root.__MENTAL_MODELS__ && Array.isArray(root.__MENTAL_MODELS__.models)) {
      return root.__MENTAL_MODELS__;
    }
    return null;
  }

  function getSectionOrder() {
    var mm = getMentalModels();
    if (mm && Array.isArray(mm.section_order) && mm.section_order.length) {
      return mm.section_order.slice();
    }
    var bg = getBookGraph();
    if (bg) {
      var seen = Object.create(null);
      var out = [];
      for (var i = 0; i < bg.paragraphs.length; i++) {
        var s = bg.paragraphs[i].section || 'OTHER';
        if (!seen[s]) { seen[s] = true; out.push(s); }
      }
      if (out.length) return out;
    }
    return DEFAULT_SECTIONS.slice();
  }

  function getParaText(p) {
    if (!p) return '';
    if (typeof p.text === 'string' && p.text.trim()) return p.text;
    if (Array.isArray(p.lines) && p.lines.length) {
      var parts = [];
      for (var i = 0; i < p.lines.length; i++) {
        var l = p.lines[i];
        if (l && typeof l.text === 'string' && l.text) parts.push(l.text);
      }
      return parts.join(' ');
    }
    return typeof p.summary === 'string' ? p.summary : '';
  }

  function getSourceStamp() {
    var bg = getBookGraph();
    var mm = getMentalModels();
    var pLen = bg ? bg.paragraphs.length : 0;
    var eLen = (bg && Array.isArray(bg.edges)) ? bg.edges.length : 0;
    var mLen = mm ? mm.models.length : 0;
    return pLen + ':' + eLen + ':' + mLen;
  }

  function ensureFreshCache() {
    var stamp = getSourceStamp();
    if (state.cache.sourceStamp !== stamp) {
      state.cache.sourceStamp = stamp;
      state.cache.health = null;
      state.cache.echo = null;
      state.cache.lifecycle = null;
    }
  }

  function toast(msg, tone) {
    if (root.StudioBus && typeof root.StudioBus.toast === 'function') {
      root.StudioBus.toast(msg, tone || 'info');
      return;
    }
    if (root.AtelierUX && typeof root.AtelierUX.toast === 'function') {
      root.AtelierUX.toast(msg, tone || 'info');
      return;
    }
    showLocalToast(msg, tone);
  }

  function showLocalToast(msg, tone) {
    var el = document.createElement('div');
    el.className = 'oa-toast oa-toast-' + (tone || 'info');
    el.textContent = String(msg || '');
    document.body.appendChild(el);
    setTimeout(function () { el.classList.add('oa-toast-in'); }, 16);
    setTimeout(function () {
      el.classList.remove('oa-toast-in');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, 2600);
  }

  function navGoPara(pid) {
    if (!pid) return;
    if (root.StudioBus && typeof root.StudioBus.goPara === 'function') {
      close();
      root.StudioBus.goPara(pid);
    } else {
      toast('Opened ' + pid + ' (StudioBus unavailable)', 'warn');
    }
  }

  function navGoModel(term) {
    if (!term) return;
    if (root.StudioBus && typeof root.StudioBus.goModel === 'function') {
      close();
      root.StudioBus.goModel(term);
    } else {
      toast('Selected model: ' + term + ' (StudioBus unavailable)', 'warn');
    }
  }

  function navGoManuscript(sec, pid) {
    if (!sec) return;
    if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
      close();
      root.StudioBus.goManuscript(sec, pid);
    } else if (pid) {
      navGoPara(pid);
    } else {
      toast('Jump to ' + sec + ' (StudioBus unavailable)', 'warn');
    }
  }

  function copyText(text, label) {
    var str = String(text == null ? '' : text);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(str).then(function () {
        toast('Copied ' + (label || 'text') + ' to clipboard', 'ok');
      }).catch(function () {
        fallbackCopy(str, label);
      });
      return;
    }
    fallbackCopy(str, label);
  }

  function fallbackCopy(str, label) {
    try {
      var ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('Copied ' + (label || 'text') + ' to clipboard', 'ok');
    } catch (err) {
      toast('Copy failed: ' + err.message, 'error');
    }
  }

  function downloadFile(filename, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      toast('Downloaded ' + filename, 'ok');
    } catch (err) {
      toast('Download failed: ' + err.message, 'error');
    }
  }

  function splitSentences(text) {
    var cleaned = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];
    var raw = cleaned.split(/(?<=[.!?]["”’)\]]?)\s+(?=[A-Z0-9“"‘'(\[])/);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var s = raw[i].trim();
      if (s && /[A-Za-z0-9]/.test(s)) out.push(s);
    }
    return out.length ? out : [cleaned];
  }

  function countWordsSimple(text) {
    var m = String(text || '').match(/[A-Za-z0-9’']+/g);
    return m ? m.length : 0;
  }

  function estimateSyllables(word) {
    var w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
    w = w.replace(/^y/, '');
    var m = w.match(/[aeiouy]{1,2}/g);
    return m ? m.length : 1;
  }

  function truncate(s, maxLen) {
    var str = String(s || '').replace(/\s+/g, ' ').trim();
    if (str.length <= maxLen) return str;
    return str.slice(0, Math.max(0, maxLen - 3)).trim() + '...';
  }

  function normToken(raw) {
    return String(raw || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]/g, '');
  }

  function tokenizeWithOffsets(text) {
    var str = String(text || '');
    var re = /[A-Za-z0-9]+(?:[’'][A-Za-z0-9]+)*/g;
    var tokens = [];
    var m;
    while ((m = re.exec(str)) !== null) {
      var norm = normToken(m[0]);
      if (!norm) continue;
      tokens.push({
        norm: norm,
        raw: m[0],
        start: m.index,
        end: m.index + m[0].length,
        stop: Boolean(STOPWORDS[norm])
      });
    }
    return tokens;
  }

  function buildExcerptWithHighlight(text, startIdx, endIdx, radius) {
    var str = String(text || '');
    var r = radius == null ? 95 : radius;
    var s = Math.max(0, startIdx - r);
    var e = Math.min(str.length, endIdx + r);
    // Align to word boundaries when possible
    if (s > 0) {
      var nextSpace = str.indexOf(' ', s);
      if (nextSpace > s && nextSpace < startIdx) s = nextSpace + 1;
    }
    if (e < str.length) {
      var prevSpace = str.lastIndexOf(' ', e);
      if (prevSpace > endIdx && prevSpace < e) e = prevSpace;
    }
    var before = (s > 0 ? '...' : '') + str.slice(s, startIdx);
    var match = str.slice(startIdx, endIdx);
    var after = str.slice(endIdx, e) + (e < str.length ? '...' : '');
    return esc(before) + '<mark class="oa-mark">' + esc(match) + '</mark>' + esc(after);
  }

  /* ------------------------------------------------------------------ */
  /*  Panel 1 Analytics: Executive Book Health Scorecard                */
  /* ------------------------------------------------------------------ */
  function computeHealthMetrics() {
    ensureFreshCache();
    if (state.cache.health) return state.cache.health;

    var bg = getBookGraph();
    var paras = bg ? bg.paragraphs : [];
    var edges = (bg && Array.isArray(bg.edges)) ? bg.edges : [];
    var lexicon = (bg && Array.isArray(bg.lexicon)) ? bg.lexicon : [];
    var secOrder = getSectionOrder();
    var secMap = Object.create(null);
    var i;

    for (i = 0; i < secOrder.length; i++) {
      secMap[secOrder[i]] = {
        section: secOrder[i],
        title: secOrder[i],
        words: 0,
        paras: 0,
        proseParas: 0,
        headings: 0,
        vpFlagged: 0,
        isSectionLocked: isSectionVoiceLocked(secOrder[i]),
        flagged: 0,
        rankSum: 0,
        zeroEdgeProse: 0
      };
    }

    var totalWords = 0;
    var mainWords = 0;
    var cheatWords = 0;
    var headingWords = 0;
    var proseParas = 0;
    var headingParas = 0;
    var vpFlagParas = 0;
    var vpFlagWords = 0;
    var secLockParas = 0;
    var secLockWords = 0;
    var zeroEdgeAll = 0;
    var zeroEdgeProse = 0;
    var deadWood = 0;
    var flaggedParas = 0;
    var highRankTotal = 0;
    var unarmedHighRank = 0;
    var compositeSum = 0;
    var rankSum = 0;

    // Sentence & readability counters
    var sentLens = [];
    var bins = [
      { label: '1-5', min: 1, max: 5, count: 0, zone: 'punch' },
      { label: '6-10', min: 6, max: 10, count: 0, zone: 'punch' },
      { label: '11-15', min: 11, max: 15, count: 0, zone: 'sweet' },
      { label: '16-20', min: 16, max: 20, count: 0, zone: 'sweet' },
      { label: '21-25', min: 21, max: 25, count: 0, zone: 'sweet' },
      { label: '26-30', min: 26, max: 30, count: 0, zone: 'dense' },
      { label: '31-40', min: 31, max: 40, count: 0, zone: 'long' },
      { label: '41-55', min: 41, max: 55, count: 0, zone: 'long' },
      { label: '56+', min: 56, max: 9999, count: 0, zone: 'long' }
    ];
    var totalSyllables = 0;
    var totalSentWords = 0;
    var longWords = 0;
    var qMarks = 0;
    var exMarks = 0;

    for (i = 0; i < paras.length; i++) {
      var p = paras[i];
      var sec = p.section || 'OTHER';
      if (!secMap[sec]) {
        secMap[sec] = {
          section: sec, title: p.section_title || sec, words: 0, paras: 0,
          proseParas: 0, headings: 0, vpFlagged: 0, isSectionLocked: isSectionVoiceLocked(sec),
          flagged: 0, rankSum: 0, zeroEdgeProse: 0
        };
        secOrder.push(sec);
      }
      var st = secMap[sec];
      if (p.section_title && st.title === st.section) st.title = p.section_title;

      var wc = Number(p.word_count);
      if (!isFinite(wc) || wc < 0) wc = countWordsSimple(getParaText(p));
      var isH = isHeadingPara(p);
      var inDeg = Number(p.in_degree) || 0;
      var outDeg = Number(p.out_degree) || 0;
      var rank = Number(p.load_bearing_rank) || 0;
      var flags = Array.isArray(p.structural_flags) ? p.structural_flags : [];
      var intro = Array.isArray(p.concepts_introduced) ? p.concepts_introduced : [];

      totalWords += wc;
      if (sec === 'CHEAT') cheatWords += wc; else mainWords += wc;
      if (isH) { headingWords += wc; headingParas++; st.headings++; }
      else { proseParas++; st.proseParas++; }

      st.words += wc;
      st.paras++;
      st.rankSum += rank;
      rankSum += rank;
      compositeSum += Number(p.composite_score) || 0;

      if (p.voice_protected) { vpFlagParas++; vpFlagWords += wc; st.vpFlagged++; }
      if (isSectionVoiceLocked(sec)) { secLockParas++; secLockWords += wc; }
      if (flags.length > 0) { flaggedParas++; st.flagged++; }

      if (inDeg === 0 && outDeg === 0) {
        zeroEdgeAll++;
        if (!isH) {
          zeroEdgeProse++;
          st.zeroEdgeProse++;
          if (rank <= 2 && intro.length === 0) deadWood++;
        }
      }

      if (!isH && rank >= 6) {
        highRankTotal++;
        if (flags.length > 0 || inDeg === 0) unarmedHighRank++;
      }

      if (!isH) {
        var txt = getParaText(p);
        if (txt) {
          qMarks += (txt.match(/\?/g) || []).length;
          exMarks += (txt.match(/!/g) || []).length;
          var sents = splitSentences(txt);
          for (var si = 0; si < sents.length; si++) {
            var wm = sents[si].match(/[A-Za-z0-9’']+/g);
            if (!wm || !wm.length) continue;
            var swc = wm.length;
            sentLens.push(swc);
            totalSentWords += swc;
            for (var bi = 0; bi < bins.length; bi++) {
              if (swc >= bins[bi].min && swc <= bins[bi].max) {
                bins[bi].count++;
                break;
              }
            }
            for (var wi = 0; wi < wm.length; wi++) {
              var rawW = wm[wi];
              totalSyllables += estimateSyllables(rawW);
              if (rawW.replace(/[^A-Za-z]/g, '').length >= 7) longWords++;
            }
          }
        }
      }
    }

    sentLens.sort(function (a, b) { return a - b; });
    var sentCount = sentLens.length || 1;
    var meanSL = totalSentWords / sentCount;
    var medianSL = sentLens.length ? sentLens[Math.floor(sentLens.length * 0.5)] : 0;
    var p90SL = sentLens.length ? sentLens[Math.floor(sentLens.length * 0.9)] : 0;
    var chokeCount = 0;
    for (i = 0; i < sentLens.length; i++) { if (sentLens[i] >= 31) chokeCount++; }

    var sylPerWord = totalSentWords ? (totalSyllables / totalSentWords) : 0;
    var fkGrade = clamp(0.39 * meanSL + 11.8 * sylPerWord - 15.59, 1, 20);
    var fleschEase = clamp(206.835 - 1.015 * meanSL - 84.6 * sylPerWord, 0, 100);
    var longWordPct = totalSentWords ? (longWords / totalSentWords) * 100 : 0;

    var sections = secOrder.map(function (s) { return secMap[s]; });
    var maxSecWords = 1;
    for (i = 0; i < sections.length; i++) {
      if (sections[i].words > maxSecWords) maxSecWords = sections[i].words;
    }

    var result = {
      totalParas: paras.length,
      proseParas: proseParas,
      headingParas: headingParas,
      totalWords: totalWords,
      mainWords: mainWords,
      cheatWords: cheatWords,
      headingWords: headingWords,
      targetWords: TARGET_WORDS,
      targetDelta: totalWords - TARGET_WORDS,
      mainTargetDelta: mainWords - TARGET_WORDS,
      edgeCount: edges.length,
      lexiconCount: lexicon.length,
      vpFlagParas: vpFlagParas,
      vpFlagWords: vpFlagWords,
      secLockParas: secLockParas,
      secLockWords: secLockWords,
      zeroEdgeAll: zeroEdgeAll,
      zeroEdgeProse: zeroEdgeProse,
      deadWood: deadWood,
      flaggedParas: flaggedParas,
      highRankTotal: highRankTotal,
      unarmedHighRank: unarmedHighRank,
      avgComposite: paras.length ? compositeSum / paras.length : 0,
      avgRank: paras.length ? rankSum / paras.length : 0,
      avgSecWords: sections.length ? totalWords / sections.length : 0,
      maxSecWords: maxSecWords,
      sections: sections,
      bins: bins,
      sentCount: sentLens.length,
      meanSL: meanSL,
      medianSL: medianSL,
      p90SL: p90SL,
      chokeCount: chokeCount,
      sylPerWord: sylPerWord,
      fkGrade: fkGrade,
      fleschEase: fleschEase,
      longWordPct: longWordPct,
      qMarks: qMarks,
      exMarks: exMarks,
      readMins: Math.round(totalWords / 250),
      audioMins: Math.round(totalWords / 155)
    };

    state.cache.health = result;
    return result;
  }

  function buildHealthBriefMarkdown() {
    var h = computeHealthMetrics();
    var lines = [];
    var now = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    lines.push('# ANTI-PHILOSOPHY v28: Oracle Health Diagnostic Brief');
    lines.push('');
    lines.push('- Generated: ' + now);
    lines.push('- Scope: ' + fmtNum(h.totalParas) + ' paragraphs (' + fmtNum(h.proseParas) + ' prose, ' + fmtNum(h.headingParas) + ' headings), ' + fmtNum(h.edgeCount) + ' graph edges, ' + fmtNum(h.lexiconCount) + ' lexicon entries');
    lines.push('');
    lines.push('## Core Scorecard');
    lines.push('| Metric | Value | Note |');
    lines.push('| :--- | :--- | :--- |');
    lines.push('| Total Words | ' + fmtNum(h.totalWords) + ' | ' + (h.targetDelta >= 0 ? '+' : '') + fmtNum(h.targetDelta) + ' vs 85,000 target (' + fmtPct(h.totalWords, TARGET_WORDS) + ') |');
    lines.push('| Main Text (excl. CHEAT) | ' + fmtNum(h.mainWords) + ' | CHEAT appendix: ' + fmtNum(h.cheatWords) + ' words |');
    lines.push('| Voice-Lock Scope (AN-CH05) | ' + fmtNum(h.secLockParas) + ' paras (' + fmtPct(h.secLockParas, h.totalParas) + ') | ' + fmtNum(h.secLockWords) + ' words locked from rewrite |');
    lines.push('| voice_protected Flag Count | ' + fmtNum(h.vpFlagParas) + ' paras (' + fmtPct(h.vpFlagParas, h.totalParas) + ') | ' + fmtNum(h.vpFlagWords) + ' words flagged in graph |');
    lines.push('| Zero-Edge Paragraphs (All) | ' + fmtNum(h.zeroEdgeAll) + ' (' + fmtPct(h.zeroEdgeAll, h.totalParas) + ') | Non-heading prose: ' + fmtNum(h.zeroEdgeProse) + ' (' + fmtPct(h.zeroEdgeProse, h.proseParas) + ') |');
    lines.push('| Dead-Wood Candidates | ' + fmtNum(h.deadWood) + ' (' + fmtPct(h.deadWood, h.proseParas) + ') | Non-heading, rank <= 2, 0 edges, 0 concepts |');
    lines.push('| Unarmed High-Rank (Rank >= 6) | ' + fmtNum(h.unarmedHighRank) + ' / ' + fmtNum(h.highRankTotal) + ' | Has structural flags or 0 in-degree |');
    lines.push('| Flagged Paragraphs | ' + fmtNum(h.flaggedParas) + ' | Avg composite: ' + h.avgComposite.toFixed(2) + ', avg rank: ' + h.avgRank.toFixed(2) + ' |');
    lines.push('');
    lines.push('## Prose Cadence & Readability');
    lines.push('- Sentences analyzed: ' + fmtNum(h.sentCount));
    lines.push('- Mean sentence length: ' + h.meanSL.toFixed(1) + ' words (median ' + h.medianSL + ', P90 ' + h.p90SL + ')');
    lines.push('- Long sentences (31+ words): ' + fmtNum(h.chokeCount) + ' (' + fmtPct(h.chokeCount, h.sentCount) + ')');
    lines.push('- Flesch-Kincaid Grade: ' + h.fkGrade.toFixed(1) + ' (Flesch Reading Ease: ' + h.fleschEase.toFixed(1) + ')');
    lines.push('- Syllables/word: ' + h.sylPerWord.toFixed(2) + ', 7+ char words: ' + h.longWordPct.toFixed(1) + '%');
    lines.push('- Est. reading time: ' + (h.readMins / 60).toFixed(1) + ' hrs @ 250 wpm | Audiobook est.: ' + (h.audioMins / 60).toFixed(1) + ' hrs @ 155 wpm');
    lines.push('');
    lines.push('## Section Word-Count Balance');
    lines.push('| Section | Status | Words | Share | Paras | VP Flags | Zero-Edge Prose | Flagged |');
    lines.push('| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |');
    for (var i = 0; i < h.sections.length; i++) {
      var s = h.sections[i];
      lines.push('| ' + s.section + ' | ' + (s.isSectionLocked ? 'Voice-Locked' : 'Editable') + ' | ' +
        fmtNum(s.words) + ' | ' + fmtPct(s.words, h.totalWords) + ' | ' + s.paras + ' | ' +
        s.vpFlagged + ' | ' + s.zeroEdgeProse + ' | ' + s.flagged + ' |');
    }
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ */
  /*  Panel 2 Analytics: Smart 4-Gram Inverted-Index Echo Finder        */
  /* ------------------------------------------------------------------ */
  function computeEchoIndex() {
    ensureFreshCache();
    if (state.cache.echo) return state.cache.echo;

    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var bg = getBookGraph();
    var paras = bg ? bg.paragraphs : [];
    var secOrder = getSectionOrder();
    var secIdxMap = Object.create(null);
    var i;
    for (i = 0; i < secOrder.length; i++) secIdxMap[secOrder[i]] = i;

    var docs = [];
    var dfMap = Object.create(null);
    var docByPid = Object.create(null);

    // Prepare tokenized docs (skip headings & ultra-short boilerplate < 6 words)
    for (i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (!p || isHeadingPara(p)) continue;
      var text = getParaText(p);
      if (!text || text.length < 28) continue;
      var tokens = tokenizeWithOffsets(text);
      if (tokens.length < 6) continue;
      // Ignore pure chapter marker lines like "CHAPTER 5 FREE WILL"
      var doc = {
        idx: i,
        p: p,
        p_id: p.p_id || ('P' + i),
        section: p.section || 'OTHER',
        secIdx: secIdxMap[p.section] != null ? secIdxMap[p.section] : 99,
        rank: Number(p.load_bearing_rank) || 0,
        locked: isParaVoiceLocked(p),
        text: text,
        tokens: tokens
      };
      docs.push(doc);
      docByPid[doc.p_id] = doc;

      var seenTerms = Object.create(null);
      for (var t = 0; t < tokens.length; t++) {
        var tk = tokens[t];
        if (!tk.stop && !seenTerms[tk.norm]) {
          seenTerms[tk.norm] = true;
          dfMap[tk.norm] = (dfMap[tk.norm] || 0) + 1;
        }
      }
    }

    var totalDocs = docs.length || 1;
    function idfOf(norm) {
      var df = dfMap[norm] || 1;
      return Math.log((totalDocs + 1) / (df + 0.5)) + 0.25;
    }

    // Build inverted index of 4-grams (with >= 2 content tokens)
    var N = 4;
    var index = Object.create(null);
    var d, j;
    for (d = 0; d < docs.length; d++) {
      var tks = docs[d].tokens;
      var len = tks.length;
      if (len < N) continue;
      for (j = 0; j <= len - N; j++) {
        var contentCount = 0;
        var a0 = tks[j], a1 = tks[j + 1], a2 = tks[j + 2], a3 = tks[j + 3];
        if (!a0.stop) contentCount++;
        if (!a1.stop) contentCount++;
        if (!a2.stop) contentCount++;
        if (!a3.stop) contentCount++;
        if (contentCount < 2) continue;

        var key = a0.norm + ' ' + a1.norm + ' ' + a2.norm + ' ' + a3.norm;
        var list = index[key];
        if (!list) {
          list = [];
          index[key] = list;
        }
        // Avoid recording identical gram twice in the same paragraph
        var prev = list.length ? list[list.length - 1] : null;
        if (prev && prev[0] === d) continue;
        if (list.length < 28) {
          list.push([d, j]);
        }
      }
    }

    // Collect candidate pairs from rare-enough posting lists
    var pairHits = Object.create(null);
    var keys = Object.keys(index);
    for (i = 0; i < keys.length; i++) {
      var k = keys[i];
      var postings = index[k];
      if (!postings || postings.length < 2 || postings.length > 22) continue;
      for (var p1 = 0; p1 < postings.length; p1++) {
        var docA = postings[p1][0];
        var posA = postings[p1][1];
        for (var p2 = p1 + 1; p2 < postings.length; p2++) {
          var docB = postings[p2][0];
          var posB = postings[p2][1];
          if (docA === docB) continue;
          // Ignore same-chapter adjacent duplicates that are just frontmatter title lines
          var da = docs[docA];
          var db = docs[docB];
          if (da.section === db.section && Math.abs(da.idx - db.idx) <= 1 && Math.min(da.tokens.length, db.tokens.length) < 12) {
            continue;
          }
          var pk = docA < docB ? (docA + ':' + docB) : (docB + ':' + docA);
          var entry = pairHits[pk];
          if (!entry) {
            entry = {
              a: docA < docB ? docA : docB,
              b: docA < docB ? docB : docA,
              posA: docA < docB ? posA : posB,
              posB: docA < docB ? posB : posA,
              hitCount: 0,
              samples: []
            };
            pairHits[pk] = entry;
          }
          entry.hitCount++;
          if (entry.samples.length < 6) {
            entry.samples.push(docA < docB ? [posA, posB] : [posB, posA]);
          }
        }
      }
    }

    // Extend overlapping 4-grams to maximal contiguous matching phrases
    var results = [];
    var pairKeys = Object.keys(pairHits);
    for (i = 0; i < pairKeys.length; i++) {
      var item = pairHits[pairKeys[i]];
      var da2 = docs[item.a];
      var db2 = docs[item.b];
      var best = null;

      for (var s = 0; s < item.samples.length; s++) {
        var sA = item.samples[s][0];
        var sB = item.samples[s][1];
        var eA = sA + N;
        var eB = sB + N;

        // Extend left
        while (sA > 0 && sB > 0 && da2.tokens[sA - 1].norm === db2.tokens[sB - 1].norm) {
          sA--; sB--;
        }
        // Extend right
        while (eA < da2.tokens.length && eB < db2.tokens.length && da2.tokens[eA].norm === db2.tokens[eB].norm) {
          eA++; eB++;
        }

        var phraseLen = eA - sA;
        if (phraseLen < 4) continue;
        // Trim leading/trailing pure stopwords ONLY when scoring content rarity
        var idfSum = 0;
        var contentTerms = 0;
        for (var u = sA; u < eA; u++) {
          var tok = da2.tokens[u];
          if (!tok.stop) {
            idfSum += idfOf(tok.norm);
            contentTerms++;
          } else {
            idfSum += 0.12;
          }
        }
        if (contentTerms < 2) continue;
        var charStartA = da2.tokens[sA].start;
        var charEndA = da2.tokens[eA - 1].end;
        var charStartB = db2.tokens[sB].start;
        var charEndB = db2.tokens[eB - 1].end;
        var phraseText = da2.text.slice(charStartA, charEndA).replace(/\s+/g, ' ').trim();
        var rawScore = phraseLen * idfSum;

        if (!best || rawScore > best.rawScore) {
          best = {
            sA: sA, eA: eA, sB: sB, eB: eB,
            charStartA: charStartA, charEndA: charEndA,
            charStartB: charStartB, charEndB: charEndB,
            phraseLen: phraseLen,
            contentTerms: contentTerms,
            idfSum: idfSum,
            phrase: phraseText,
            rawScore: rawScore
          };
        }
      }

      if (!best) continue;
      // Ignore super short generic repeats unless high IDF or multiple shared n-grams
      if (best.phraseLen === 4 && best.contentTerms <= 2 && best.idfSum < 8.5 && item.hitCount < 2) {
        continue;
      }

      var secDist = Math.abs(da2.secIdx - db2.secIdx);
      var paraDist = Math.abs(da2.idx - db2.idx);
      var crossChapter = da2.section !== db2.section;
      // Rank by rare phrase length x distance (with bonus for cross-chapter & CHEAT excluded from top boost slightly)
      var cheatPenalty = (da2.section === 'CHEAT' || db2.section === 'CHEAT') ? 0.62 : 1.0;
      var distMult = crossChapter ? (1 + 0.38 * Math.min(secDist, 14)) : (0.55 + 0.004 * Math.min(paraDist, 120));
      var rankScore = best.idfSum * Math.pow(best.phraseLen, 0.72) * distMult * (1 + Math.min(item.hitCount - 1, 5) * 0.14) * cheatPenalty;

      results.push({
        key: da2.p_id + '__' + db2.p_id,
        a: {
          p_id: da2.p_id, section: da2.section, rank: da2.rank, locked: da2.locked,
          text: da2.text, charStart: best.charStartA, charEnd: best.charEndA
        },
        b: {
          p_id: db2.p_id, section: db2.section, rank: db2.rank, locked: db2.locked,
          text: db2.text, charStart: best.charStartB, charEnd: best.charEndB
        },
        phrase: best.phrase,
        phraseLen: best.phraseLen,
        contentTerms: best.contentTerms,
        hitCount: item.hitCount,
        secDist: secDist,
        paraDist: paraDist,
        crossChapter: crossChapter,
        highRank: da2.rank >= 6 || db2.rank >= 6,
        isCheatPair: da2.section === 'CHEAT' || db2.section === 'CHEAT',
        score: rankScore
      });
    }

    results.sort(function (x, y) { return y.score - x.score; });

    // Cap stored pairs for brisk rendering while keeping full cross-chapter stats
    var crossCount = 0;
    var highCount = 0;
    for (i = 0; i < results.length; i++) {
      if (results[i].crossChapter) crossCount++;
      if (results[i].highRank) highCount++;
    }

    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var out = {
      docsScanned: docs.length,
      totalPairs: results.length,
      crossCount: crossCount,
      highCount: highCount,
      elapsedMs: Math.max(1, Math.round(t1 - t0)),
      pairs: results.slice(0, 320)
    };
    state.cache.echo = out;
    return out;
  }

  /* ------------------------------------------------------------------ */
  /*  Panel 3 Analytics: Concept Lifecycle & Orphan Timeline            */
  /* ------------------------------------------------------------------ */
  function computeLifecycleData() {
    ensureFreshCache();
    if (state.cache.lifecycle) return state.cache.lifecycle;

    var mm = getMentalModels();
    var secOrder = getSectionOrder();
    var secIdxMap = Object.create(null);
    var i;
    for (i = 0; i < secOrder.length; i++) secIdxMap[secOrder[i]] = i;
    var ch09Idx = secIdxMap.CH09 != null ? secIdxMap.CH09 : CH09_FALLBACK_IDX;
    var ch10Idx = secIdxMap.CH10 != null ? secIdxMap.CH10 : CH10_FALLBACK_IDX;
    var cheatIdx = secIdxMap.CHEAT != null ? secIdxMap.CHEAT : (secOrder.length - 1);

    var rawModels = mm && Array.isArray(mm.models) ? mm.models : [];
    var rows = [];
    var domainsSet = Object.create(null);

    for (i = 0; i < rawModels.length; i++) {
      var m = rawModels[i];
      if (!m || !m.term) continue;

      var fp = new Array(secOrder.length);
      var k;
      for (k = 0; k < secOrder.length; k++) {
        fp[k] = (Array.isArray(m.footprint) && Number(m.footprint[k]) > 0) ? Number(m.footprint[k]) : 0;
      }

      // Build map of first appearance p_id per section for direct jump
      var secPidMap = Object.create(null);
      if (Array.isArray(m.appearances)) {
        for (k = 0; k < m.appearances.length; k++) {
          var app = m.appearances[k];
          if (app && app.section && app.p_id && !secPidMap[app.section]) {
            secPidMap[app.section] = app.p_id;
          }
          var sIdx = secIdxMap[app && app.section];
          if (sIdx != null && fp[sIdx] === 0) fp[sIdx] = 1;
        }
      }

      var defSec = m.defining_section || '';
      var defIdx = secIdxMap[defSec] != null ? secIdxMap[defSec] : -1;
      var nonZero = [];
      var nonCheat = [];
      var totalHits = 0;
      for (k = 0; k < fp.length; k++) {
        if (fp[k] > 0) {
          nonZero.push(k);
          totalHits += fp[k];
          if (k !== cheatIdx) nonCheat.push(k);
        }
      }

      var firstIdx = nonZero.length ? nonZero[0] : defIdx;
      var lastIdx = nonZero.length ? nonZero[nonZero.length - 1] : defIdx;
      var lastMainIdx = nonCheat.length ? nonCheat[nonCheat.length - 1] : (defIdx >= 0 && defIdx !== cheatIdx ? defIdx : lastIdx);
      var firstMainIdx = nonCheat.length ? nonCheat[0] : (defIdx >= 0 && defIdx !== cheatIdx ? defIdx : firstIdx);
      var hasPriorTease = defIdx >= 0 && nonZero.some(function (idx) { return idx < defIdx; });
      var activeMainSecs = nonCheat.length;
      var refCount = Number(m.reference_count) || 0;

      var abandonedEarly = lastMainIdx >= 0 && lastMainIdx < ch10Idx;
      var parachuteLate = defIdx >= ch09Idx && defIdx !== cheatIdx && !hasPriorTease;
      var isPillar = activeMainSecs >= 4 || refCount >= 12;

      var domain = m.domain || 'method';
      domainsSet[domain] = true;

      rows.push({
        term: m.term,
        aliases: Array.isArray(m.aliases) ? m.aliases : [],
        domain: domain,
        category: m.category || 'original_framework',
        spine_tier: m.spine_tier || '',
        defining_p_id: m.defining_p_id || '',
        defining_section: defSec,
        defIdx: defIdx,
        firstIdx: firstIdx,
        firstMainIdx: firstMainIdx,
        lastIdx: lastIdx,
        lastMainIdx: lastMainIdx,
        hasPriorTease: hasPriorTease,
        hasCheat: fp[cheatIdx] > 0,
        activeMainSecs: activeMainSecs,
        reference_count: refCount,
        totalHits: totalHits,
        abandonedEarly: abandonedEarly,
        parachuteLate: parachuteLate,
        isPillar: isPillar,
        crisp_definition: m.crisp_definition || '',
        cheat_sheet_p_id: m.cheat_sheet_p_id || '',
        fp: fp,
        secPidMap: secPidMap
      });
    }

    // Sort by defining section index, then reference count descending
    rows.sort(function (a, b) {
      var da = a.defIdx >= 0 ? a.defIdx : 99;
      var db = b.defIdx >= 0 ? b.defIdx : 99;
      if (da !== db) return da - db;
      if (b.reference_count !== a.reference_count) return b.reference_count - a.reference_count;
      return a.term.localeCompare(b.term);
    });

    var counts = { all: rows.length, abandoned: 0, parachute: 0, pillars: 0 };
    for (i = 0; i < rows.length; i++) {
      if (rows[i].abandonedEarly) counts.abandoned++;
      if (rows[i].parachuteLate) counts.parachute++;
      if (rows[i].isPillar) counts.pillars++;
    }

    var domains = Object.keys(domainsSet).sort();
    var out = {
      secOrder: secOrder,
      ch09Idx: ch09Idx,
      ch10Idx: ch10Idx,
      cheatIdx: cheatIdx,
      models: rows,
      counts: counts,
      domains: domains
    };
    state.cache.lifecycle = out;
    return out;
  }

  /* ------------------------------------------------------------------ */
  /*  Panel 4 Analytics: Voice-Lock Safe Batch Macros                   */
  /* ------------------------------------------------------------------ */
  function buildMacroData(macroId) {
    var bg = getBookGraph();
    var paras = bg ? bg.paragraphs : [];
    var minRank = state.macroCriticalOnly ? 8 : 6;
    var rows = [];
    var i;

    if (macroId === 'unarmed') {
      var candidates = [];
      for (i = 0; i < paras.length; i++) {
        var p = paras[i];
        if (!p || isHeadingPara(p)) continue;
        var rank = Number(p.load_bearing_rank) || 0;
        var flags = Array.isArray(p.structural_flags) ? p.structural_flags : [];
        var inDeg = Number(p.in_degree) || 0;
        if (rank >= minRank && (flags.length > 0 || inDeg === 0)) {
          candidates.push(p);
        }
      }
      candidates.sort(function (a, b) {
        var rd = (Number(b.load_bearing_rank) || 0) - (Number(a.load_bearing_rank) || 0);
        if (rd !== 0) return rd;
        return (Number(b.composite_score) || 0) - (Number(a.composite_score) || 0);
      });
      for (i = 0; i < candidates.length; i++) {
        var cp = candidates[i];
        var cf = Array.isArray(cp.structural_flags) ? cp.structural_flags : [];
        var cIn = Number(cp.in_degree) || 0;
        var flagStr = cf.join('; ');
        var needsFact = cIn === 0 || /fact|cit|source|evidence|claim|date|stat|study/i.test(flagStr);
        var intent = needsFact ? 'FACT_CHECK' : 'COMMENT';
        var reason = (cIn === 0 ? 'in_degree=0' : '') + (cIn === 0 && cf.length ? ' | ' : '') + (cf.length ? flagStr : '');
        var excerpt = truncate(getParaText(cp), 120);
        rows.push({
          key: 'UNARMED:' + cp.p_id,
          p_id: cp.p_id,
          section: cp.section || '',
          rank: Number(cp.load_bearing_rank) || 0,
          voice_locked: isParaVoiceLocked(cp),
          intent: intent,
          reason: truncate(reason || 'Unarmed high-rank claim', 96),
          excerpt: excerpt,
          command_text: '[Oracle Audit] Rank ' + (cp.load_bearing_rank || 0) + ' unarmed claim (' + reason + '). Verify grounding or add edge/note.'
        });
      }
      return {
        id: 'unarmed',
        title: 'Flag Unarmed High-Rank Claims',
        subtitle: 'Rank >= ' + minRank + ' non-heading paragraphs with structural_flags or 0 in_degree. Assigns FACT_CHECK or COMMENT only (Voice-Lock safe).',
        isQueueable: true,
        supportsCritical: true,
        totalMatches: rows.length,
        rows: rows
      };
    }

    if (macroId === 'voicelock') {
      var vlCands = [];
      for (i = 0; i < paras.length; i++) {
        var vp = paras[i];
        if (!vp || isHeadingPara(vp)) continue;
        if (!isSectionVoiceLocked(vp.section)) continue;
        if ((Number(vp.load_bearing_rank) || 0) >= minRank) vlCands.push(vp);
      }
      vlCands.sort(function (a, b) {
        var rd = (Number(b.load_bearing_rank) || 0) - (Number(a.load_bearing_rank) || 0);
        if (rd !== 0) return rd;
        return (Number(b.composite_score) || 0) - (Number(a.composite_score) || 0);
      });
      for (i = 0; i < vlCands.length; i++) {
        var v = vlCands[i];
        var vf = Array.isArray(v.structural_flags) ? v.structural_flags : [];
        var vr = vf.length ? truncate(vf.join('; '), 90) : 'High-rank Voice-Locked spine passage (in=' + (v.in_degree || 0) + ', out=' + (v.out_degree || 0) + ')';
        rows.push({
          key: 'VL:' + v.p_id,
          p_id: v.p_id,
          section: v.section || '',
          rank: Number(v.load_bearing_rank) || 0,
          voice_locked: true,
          intent: 'ENDNOTE_ADD',
          reason: vr,
          excerpt: truncate(getParaText(v), 120),
          command_text: '[Oracle Voice-Lock Safe] Candidate for ENDNOTE_ADD precision apparatus only. Do not alter AN-CH05 raw voice prose.'
        });
      }
      return {
        id: 'voicelock',
        title: 'Log Voice-Locked Annotation Candidates',
        subtitle: 'AN-CH05 high-rank prose (Rank >= ' + minRank + '). Strictly ENDNOTE_ADD only, never REWRITE/REPLACE/CUT.',
        isQueueable: true,
        supportsCritical: true,
        totalMatches: rows.length,
        rows: rows
      };
    }

    if (macroId === 'echoes') {
      var echoData = computeEchoIndex();
      var crossPairs = [];
      for (i = 0; i < echoData.pairs.length; i++) {
        if (echoData.pairs[i].crossChapter) crossPairs.push(echoData.pairs[i]);
        if (crossPairs.length >= 15) break;
      }
      for (i = 0; i < crossPairs.length; i++) {
        var ep = crossPairs[i];
        rows.push({
          key: 'ECHO:' + ep.key,
          p_id: ep.b.p_id,
          p_id_alt: ep.a.p_id,
          section: ep.b.section,
          rank: Math.max(ep.a.rank, ep.b.rank),
          voice_locked: ep.b.locked,
          intent: 'COMMENT',
          reason: 'Echo w/ ' + ep.a.p_id + ' (' + ep.a.section + ' -> ' + ep.b.section + ', d=' + ep.secDist + ' ch, ' + ep.phraseLen + 'w)',
          excerpt: '"' + truncate(ep.phrase, 110) + '"',
          command_text: '[Oracle Echo Audit] Cross-chapter repeat with ' + ep.a.p_id + ' (' + ep.a.section + ' -> ' + ep.b.section + ', distance ' + ep.secDist + ' sections). Phrase: "' + truncate(ep.phrase, 140) + '". Review whether deliberate callback or redundant echo.'
        });
      }
      return {
        id: 'echoes',
        title: 'Audit Top Repetition Pairs',
        subtitle: 'Top 15 cross-chapter 4-gram echo pairs ranked by rare phrase length x section distance. Logged as COMMENT.',
        isQueueable: true,
        supportsCritical: false,
        totalMatches: rows.length,
        rows: rows
      };
    }

    // Macro 4: Full Concept Glossary Export
    var lc = computeLifecycleData();
    for (i = 0; i < lc.models.length; i++) {
      var m = lc.models[i];
      var statusTags = [];
      if (m.isPillar) statusTags.push('Pillar');
      if (m.abandonedEarly) statusTags.push('Abandoned <CH10');
      if (m.parachuteLate) statusTags.push('Parachute CH09+');
      if (!statusTags.length) statusTags.push('Active');
      rows.push({
        key: 'GLOSS:' + m.term,
        term: m.term,
        p_id: m.defining_p_id || '',
        section: m.defining_section || '',
        domain: DOMAIN_LABELS[m.domain] || m.domain,
        refs: m.reference_count,
        cheat_p_id: m.cheat_sheet_p_id || '',
        status: statusTags.join(', '),
        definition: m.crisp_definition || ''
      });
    }
    return {
      id: 'glossary',
      title: 'Export Full Concept Glossary (MD)',
      subtitle: 'All ' + rows.length + ' Mental Models with defining P-ID, section, domain, reference count, lifecycle status, and crisp definition.',
      isQueueable: false,
      supportsCritical: false,
      totalMatches: rows.length,
      rows: rows
    };
  }

  function applyMacroCap(macro) {
    if (!macro.isQueueable || state.macroCap === 'all') return macro.rows.slice();
    var n = parseInt(state.macroCap, 10) || 25;
    return macro.rows.slice(0, n);
  }

  function formatMacroMarkdown(macro, subset) {
    var lines = [];
    if (macro.id === 'glossary') {
      lines.push('# ANTI-PHILOSOPHY v28: Complete Concept Glossary (' + subset.length + ' Mental Models)');
      lines.push('');
      lines.push('| Term | Domain | Defining Section | Defining P-ID | Refs | Lifecycle | Definition |');
      lines.push('| :--- | :--- | :--- | :--- | ---: | :--- | :--- |');
      for (var g = 0; g < subset.length; g++) {
        var r = subset[g];
        lines.push('| ' + r.term.replace(/\|/g, '/') + ' | ' + r.domain + ' | ' + r.section + ' | ' +
          (r.p_id || '-') + ' | ' + r.refs + ' | ' + r.status + ' | ' +
          String(r.definition || '').replace(/\r?\n/g, ' ').replace(/\|/g, '/') + ' |');
      }
      return lines.join('\n');
    }

    lines.push('# Oracle Batch Macro: ' + macro.title + ' (' + subset.length + ' / ' + macro.totalMatches + ' items)');
    lines.push('');
    lines.push('| P-ID | Section | Rank | Lock | Intent | Reason | Command |');
    lines.push('| :--- | :--- | ---: | :--- | :--- | :--- | :--- |');
    for (var i = 0; i < subset.length; i++) {
      var row = subset[i];
      lines.push('| ' + row.p_id + ' | ' + row.section + ' | ' + row.rank + ' | ' +
        (row.voice_locked ? 'LOCKED' : 'EDIT') + ' | ' + row.intent + ' | ' +
        String(row.reason).replace(/\|/g, '/') + ' | ' +
        String(row.command_text).replace(/\|/g, '/') + ' |');
    }
    return lines.join('\n');
  }

  function formatMacroTSV(macro, subset) {
    var lines = [];
    if (macro.id === 'glossary') {
      lines.push(['Term', 'Domain', 'Defining_Section', 'Defining_P_ID', 'Reference_Count', 'Cheat_Sheet_P_ID', 'Lifecycle', 'Crisp_Definition'].join('\t'));
      for (var g = 0; g < subset.length; g++) {
        var r = subset[g];
        lines.push([
          r.term, r.domain, r.section, r.p_id, r.refs, r.cheat_p_id, r.status,
          String(r.definition || '').replace(/[\t\r\n]+/g, ' ')
        ].join('\t'));
      }
      return lines.join('\n');
    }
    lines.push(['Target_Type', 'Section', 'P_ID', 'P_Hash', 'Voice_Locked', 'Intent', 'Status', 'Command_Text', 'Target_Excerpt'].join('\t'));
    for (var i = 0; i < subset.length; i++) {
      var row = subset[i];
      lines.push([
        'PARA', row.section, row.p_id, extractHash(row.p_id),
        row.voice_locked ? 'TRUE' : 'FALSE', row.intent, 'PENDING',
        String(row.command_text).replace(/[\t\r\n]+/g, ' '),
        String(row.excerpt).replace(/[\t\r\n]+/g, ' ')
      ].join('\t'));
    }
    return lines.join('\n');
  }

  function queueMacroCommands(macro, subset) {
    var hasCloud = Boolean(root.CloudSync && typeof root.CloudSync.addCommand === 'function');
    if (!hasCloud) {
      toast('CloudSync.addCommand unavailable. Use Copy TSV / MD offline.', 'warn');
      return;
    }
    var queued = 0;
    var skipped = 0;
    for (var i = 0; i < subset.length; i++) {
      var row = subset[i];
      if (state.macroQueuedIds[row.key]) {
        skipped++;
        continue;
      }
      // Strict Voice-Lock guard: never queue mutating intents on voice-locked rows
      var safeIntent = row.intent;
      if (row.voice_locked && safeIntent !== 'ENDNOTE_ADD' && safeIntent !== 'FRAME_APPEND' &&
          safeIntent !== 'FACT_CHECK' && safeIntent !== 'COMMENT') {
        safeIntent = 'COMMENT';
      }
      try {
        root.CloudSync.addCommand({
          target_type: 'PARA',
          section: row.section,
          p_id: row.p_id,
          p_hash: extractHash(row.p_id),
          l_id: '',
          l_hash: '',
          voice_locked: Boolean(row.voice_locked),
          intent: safeIntent,
          status: 'PENDING',
          command_text: row.command_text,
          target_excerpt: row.excerpt || '',
          blast_radius: row.voice_locked ? 'Voice-Locked: annotation only' : 'Standard audit'
        });
        state.macroQueuedIds[row.key] = true;
        queued++;
      } catch (err) {
        toast('Queue error on ' + row.p_id + ': ' + err.message, 'error');
        break;
      }
    }
    if (queued > 0) {
      toast('Queued ' + queued + ' command' + (queued === 1 ? '' : 's') + ' into CloudSync' + (skipped ? ' (' + skipped + ' already queued)' : ''), 'ok');
    } else if (skipped > 0) {
      toast('All ' + skipped + ' visible items were already queued this session.', 'info');
    }
    renderActivePanel();
  }

  /* ------------------------------------------------------------------ */
  /*  Styles (Frosted-Glass Modal, 3-Theme Native CSS Variables)        */
  /* ------------------------------------------------------------------ */
  function ensureStyles() {
    if (document.getElementById('oracle-autopilot-styles')) return;
    var style = document.createElement('style');
    style.id = 'oracle-autopilot-styles';
    style.textContent = [
      '.oa-overlay {',
      '  position: fixed; inset: 0; z-index: 12050;',
      '  display: none; align-items: center; justify-content: center; padding: 20px;',
      '  background: var(--bg-backdrop, rgba(4, 4, 8, 0.78));',
      '  backdrop-filter: blur(18px) saturate(135%);',
      '  -webkit-backdrop-filter: blur(18px) saturate(135%);',
      '  opacity: 0; transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      '.oa-overlay.oa-open { display: flex; opacity: 1; }',
      '.oa-modal {',
      '  position: relative; width: min(1360px, 96vw); height: min(900px, 91vh);',
      '  display: flex; flex-direction: column; overflow: hidden;',
      '  border-radius: 20px;',
      '  border: 1px solid var(--border-strong, rgba(212, 175, 106, 0.34));',
      '  background:',
      '    radial-gradient(ellipse 68% 42% at 12% 0%, rgba(212, 175, 106, 0.11), transparent 62%),',
      '    radial-gradient(ellipse 52% 40% at 92% 4%, rgba(103, 197, 232, 0.08), transparent 60%),',
      '    var(--bg-panel-elevated, rgba(20, 20, 26, 0.94));',
      '  box-shadow: var(--shadow-modal, 0 32px 90px rgba(0,0,0,0.75)), inset 0 1px 0 rgba(255,255,255,0.08);',
      '  color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-sans, system-ui, sans-serif);',
      '}',
      '.oa-header {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 14px;',
      '  padding: 15px 20px; border-bottom: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  flex-wrap: wrap;',
      '}',
      '.oa-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }',
      '.oa-sigil {',
      '  width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;',
      '  display: grid; place-items: center;',
      '  background: linear-gradient(135deg, rgba(212,175,106,0.22), rgba(103,197,232,0.16));',
      '  border: 1px solid var(--border-strong, rgba(212,175,106,0.34));',
      '  color: var(--accent-gold, #d4af6a); font-family: var(--font-mono, monospace); font-weight: 700; font-size: 13px;',
      '}',
      '.oa-title-wrap { min-width: 0; }',
      '.oa-title {',
      '  margin: 0; font-family: var(--font-display, Georgia, serif);',
      '  font-size: 21px; font-weight: 600; letter-spacing: 0.01em; line-height: 1.15;',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '.oa-subtitle {',
      '  margin-top: 2px; font-family: var(--font-mono, monospace); font-size: 10.5px;',
      '  letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-muted, #8a837b);',
      '}',
      '.oa-tabs {',
      '  display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 12px;',
      '  background: var(--bg-tabs-track, rgba(9,9,12,0.65));',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  flex-wrap: wrap;',
      '}',
      '.oa-tab {',
      '  appearance: none; border: 1px solid transparent; background: transparent;',
      '  color: var(--ink-secondary, #a8a29e); font-family: var(--font-sans, sans-serif);',
      '  font-size: 12px; font-weight: 600; padding: 7px 12px; border-radius: 8px;',
      '  cursor: pointer; transition: all 140ms ease; display: inline-flex; align-items: center; gap: 6px;',
      '  white-space: nowrap;',
      '}',
      '.oa-tab:hover { color: var(--ink-primary, #f5f1e8); background: rgba(255,255,255,0.05); }',
      '.oa-tab.oa-active {',
      '  color: var(--ink-primary, #f5f1e8);',
      '  background: var(--bg-card-active, rgba(212,175,106,0.16));',
      '  border-color: var(--border-strong, rgba(212,175,106,0.34));',
      '  box-shadow: 0 2px 10px rgba(0,0,0,0.25);',
      '}',
      '.oa-tab-idx {',
      '  font-family: var(--font-mono, monospace); font-size: 10px;',
      '  color: var(--accent-gold, #d4af6a); opacity: 0.9;',
      '}',
      '.oa-head-right { display: flex; align-items: center; gap: 8px; }',
      '.oa-kbd {',
      '  font-family: var(--font-mono, monospace); font-size: 10.5px; padding: 3px 7px;',
      '  border-radius: 6px; border: 1px solid var(--border-subtle, rgba(212,175,106,0.18));',
      '  color: var(--ink-secondary, #a8a29e); background: rgba(255,255,255,0.03);',
      '}',
      '.oa-close {',
      '  appearance: none; width: 32px; height: 32px; border-radius: 9px; cursor: pointer;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.18));',
      '  background: rgba(255,255,255,0.03); color: var(--ink-secondary, #a8a29e);',
      '  font-size: 16px; line-height: 1; display: grid; place-items: center;',
      '  transition: all 140ms ease;',
      '}',
      '.oa-close:hover { color: var(--ink-primary); border-color: var(--accent-rose); background: rgba(224,122,95,0.14); }',
      '.oa-body {',
      '  flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 18px 20px 22px;',
      '  scrollbar-width: thin; scrollbar-color: var(--scrollbar-thumb, rgba(212,175,106,0.25)) transparent;',
      '}',
      '.oa-body::-webkit-scrollbar { width: 8px; height: 8px; }',
      '.oa-body::-webkit-scrollbar-thumb { background: var(--scrollbar-thumb, rgba(212,175,106,0.24)); border-radius: 99px; }',
      '.oa-footer {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 12px;',
      '  padding: 9px 20px; border-top: 1px solid var(--border-subtle, rgba(212,175,106,0.14));',
      '  font-family: var(--font-mono, monospace); font-size: 10.5px; color: var(--ink-muted, #706b65);',
      '  background: rgba(0,0,0,0.12); flex-wrap: wrap;',
      '}',
      /* Buttons, Pills, Inputs */
      '.oa-btn {',
      '  appearance: none; border: 1px solid var(--border-subtle, rgba(212,175,106,0.2));',
      '  background: var(--bg-card, rgba(255,255,255,0.04)); color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-sans, sans-serif); font-size: 11.5px; font-weight: 600;',
      '  padding: 6px 11px; border-radius: 8px; cursor: pointer; transition: all 130ms ease;',
      '  display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;',
      '}',
      '.oa-btn:hover { border-color: var(--border-strong); background: var(--bg-card-hover, rgba(255,255,255,0.09)); }',
      '.oa-btn:disabled { opacity: 0.48; cursor: not-allowed; }',
      '.oa-btn-gold {',
      '  border-color: var(--accent-gold, #d4af6a);',
      '  background: linear-gradient(135deg, rgba(212,175,106,0.22), rgba(212,175,106,0.10));',
      '  color: var(--accent-gold-bright, var(--accent-gold, #d4af6a));',
      '}',
      '.oa-btn-gold:hover { background: linear-gradient(135deg, rgba(212,175,106,0.34), rgba(212,175,106,0.18)); }',
      '.oa-btn-mint {',
      '  border-color: var(--accent-mint, #52c79a);',
      '  background: rgba(82,199,154,0.14); color: var(--accent-mint, #52c79a);',
      '}',
      '.oa-btn-mint:hover { background: rgba(82,199,154,0.24); }',
      '.oa-btn-sm { padding: 4px 8px; font-size: 11px; border-radius: 6px; }',
      '.oa-toolbar {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  margin-bottom: 14px; flex-wrap: wrap;',
      '}',
      '.oa-pill-group { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.oa-pill {',
      '  appearance: none; border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: rgba(255,255,255,0.025); color: var(--ink-secondary, #a8a29e);',
      '  font-family: var(--font-sans, sans-serif); font-size: 11.5px; font-weight: 500;',
      '  padding: 5px 10px; border-radius: 999px; cursor: pointer; transition: all 130ms ease;',
      '  display: inline-flex; align-items: center; gap: 6px;',
      '}',
      '.oa-pill:hover { color: var(--ink-primary); border-color: var(--border-strong); }',
      '.oa-pill.oa-active {',
      '  color: var(--accent-gold-bright, var(--accent-gold));',
      '  border-color: var(--accent-gold); background: rgba(212,175,106,0.14);',
      '}',
      '.oa-pill-cnt {',
      '  font-family: var(--font-mono, monospace); font-size: 10px; opacity: 0.85;',
      '}',
      '.oa-input, .oa-select {',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.2));',
      '  background: var(--bg-input, rgba(10,10,14,0.85)); color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-sans, sans-serif); font-size: 12px; padding: 6px 10px;',
      '  border-radius: 8px; outline: none;',
      '}',
      '.oa-input:focus, .oa-select:focus { border-color: var(--accent-gold); }',
      '.oa-input { min-width: 190px; }',
      /* Cards & Grids */
      '.oa-card {',
      '  background: var(--bg-card, rgba(20,20,25,0.78));',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  border-radius: 14px; padding: 14px 16px;',
      '}',
      '.oa-card-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  margin-bottom: 10px; flex-wrap: wrap;',
      '}',
      '.oa-card-title {',
      '  font-family: var(--font-mono, monospace); font-size: 11px; letter-spacing: 0.08em;',
      '  text-transform: uppercase; color: var(--accent-gold, #d4af6a); margin: 0;',
      '}',
      '.oa-card-meta { font-family: var(--font-mono, monospace); font-size: 10.5px; color: var(--ink-muted); }',
      '.oa-health-top {',
      '  display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 14px; margin-bottom: 14px;',
      '}',
      '@media (max-width: 960px) { .oa-health-top { grid-template-columns: 1fr; } }',
      '.oa-kpi-grid {',
      '  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;',
      '}',
      '@media (max-width: 640px) { .oa-kpi-grid { grid-template-columns: 1fr; } }',
      '.oa-kpi {',
      '  background: var(--bg-card, rgba(20,20,25,0.78));',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  border-radius: 13px; padding: 13px 15px; display: flex; flex-direction: column; gap: 5px;',
      '}',
      '.oa-kpi-label {',
      '  font-family: var(--font-mono, monospace); font-size: 10.5px; letter-spacing: 0.07em;',
      '  text-transform: uppercase; color: var(--ink-secondary);',
      '}',
      '.oa-kpi-val {',
      '  font-family: var(--font-display, Georgia, serif); font-size: 30px; font-weight: 600;',
      '  line-height: 1.05; color: var(--ink-primary);',
      '}',
      '.oa-kpi-sub { font-size: 12px; color: var(--ink-secondary); line-height: 1.38; }',
      '.oa-health-charts {',
      '  display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 14px;',
      '}',
      '@media (max-width: 1040px) { .oa-health-charts { grid-template-columns: 1fr; } }',
      '.oa-gauge-wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }',
      '.oa-stat-strip {',
      '  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-top: 12px;',
      '}',
      '.oa-stat-mini {',
      '  padding: 8px 9px; border-radius: 9px; background: rgba(255,255,255,0.03);',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.12));',
      '}',
      '.oa-stat-mini-k { font-family: var(--font-mono, monospace); font-size: 9.5px; text-transform: uppercase; color: var(--ink-muted); }',
      '.oa-stat-mini-v { font-family: var(--font-mono, monospace); font-size: 13px; font-weight: 600; color: var(--ink-primary); margin-top: 2px; }',
      /* Badges */
      '.oa-badge {',
      '  display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 6px;',
      '  font-family: var(--font-mono, monospace); font-size: 10px; font-weight: 600;',
      '  border: 1px solid transparent; white-space: nowrap;',
      '}',
      '.oa-b-gold { color: var(--accent-gold); background: rgba(212,175,106,0.14); border-color: rgba(212,175,106,0.3); }',
      '.oa-b-cyan { color: var(--accent-cyan); background: rgba(103,197,232,0.14); border-color: rgba(103,197,232,0.3); }',
      '.oa-b-mint { color: var(--accent-mint); background: rgba(82,199,154,0.14); border-color: rgba(82,199,154,0.3); }',
      '.oa-b-rose { color: var(--accent-rose); background: rgba(224,122,95,0.14); border-color: rgba(224,122,95,0.32); }',
      '.oa-b-violet { color: var(--accent-violet); background: rgba(177,151,252,0.14); border-color: rgba(177,151,252,0.32); }',
      '.oa-b-muted { color: var(--ink-secondary); background: rgba(255,255,255,0.04); border-color: var(--border-subtle); }',
      /* Echo Finder */
      '.oa-echo-list { display: flex; flex-direction: column; gap: 11px; }',
      '.oa-echo-card {',
      '  background: var(--bg-card, rgba(20,20,25,0.78));',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  border-radius: 13px; padding: 12px 14px; transition: border-color 140ms ease;',
      '}',
      '.oa-echo-card:hover { border-color: var(--border-strong); }',
      '.oa-echo-card.oa-pinned { border-color: var(--accent-mint); box-shadow: inset 3px 0 0 var(--accent-mint); }',
      '.oa-echo-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  margin-bottom: 9px; flex-wrap: wrap;',
      '}',
      '.oa-echo-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.oa-echo-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
      '.oa-echo-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }',
      '@media (max-width: 820px) { .oa-echo-grid { grid-template-columns: 1fr; } }',
      '.oa-excerpt {',
      '  padding: 10px 12px; border-radius: 10px;',
      '  background: rgba(0,0,0,0.18); border: 1px solid var(--border-subtle, rgba(212,175,106,0.12));',
      '  font-family: var(--font-serif, Georgia, serif); font-size: 13.5px; line-height: 1.56;',
      '  color: var(--ink-prose, var(--ink-primary));',
      '}',
      '.oa-excerpt-hdr {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '  margin-bottom: 5px; font-family: var(--font-mono, monospace); font-size: 10.5px; color: var(--ink-secondary);',
      '}',
      '.oa-mark {',
      '  background: rgba(212,175,106,0.28); color: var(--ink-primary);',
      '  padding: 0 3px; border-radius: 4px; border-bottom: 1.5px solid var(--accent-gold);',
      '}',
      /* Gantt Lifecycle */
      '.oa-legend {',
      '  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;',
      '  margin-bottom: 10px; font-family: var(--font-mono, monospace); font-size: 10.5px; color: var(--ink-secondary);',
      '}',
      '.oa-leg-item { display: inline-flex; align-items: center; gap: 5px; }',
      '.oa-gantt-wrap {',
      '  overflow-x: auto; overflow-y: visible; border-radius: 13px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: var(--bg-card, rgba(20,20,25,0.78));',
      '}',
      '.oa-gantt-svg { display: block; min-width: 980px; width: 100%; }',
      '.oa-gantt-row { cursor: pointer; }',
      '.oa-gantt-row:hover .oa-gantt-row-bg { fill: rgba(212,175,106,0.08); }',
      /* Batch Macro Previewer */
      '.oa-macro-cards {',
      '  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px;',
      '}',
      '@media (max-width: 980px) { .oa-macro-cards { grid-template-columns: repeat(2, minmax(0, 1fr)); } }',
      '@media (max-width: 560px) { .oa-macro-cards { grid-template-columns: 1fr; } }',
      '.oa-macro-card {',
      '  appearance: none; text-align: left; cursor: pointer;',
      '  background: var(--bg-card, rgba(20,20,25,0.78));',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  border-radius: 12px; padding: 12px 13px; color: var(--ink-primary); transition: all 140ms ease;',
      '  display: flex; flex-direction: column; gap: 5px;',
      '}',
      '.oa-macro-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }',
      '.oa-macro-card.oa-active {',
      '  border-color: var(--accent-gold);',
      '  background: linear-gradient(160deg, rgba(212,175,106,0.16), var(--bg-card, rgba(20,20,25,0.85)));',
      '}',
      '.oa-macro-card-t { font-size: 12.5px; font-weight: 600; line-height: 1.25; }',
      '.oa-macro-card-n { font-family: var(--font-mono, monospace); font-size: 11px; color: var(--accent-gold); }',
      '.oa-table-wrap {',
      '  overflow: auto; max-height: 440px; border-radius: 12px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: var(--bg-card, rgba(20,20,25,0.78));',
      '}',
      '.oa-table { width: 100%; border-collapse: collapse; font-size: 12px; }',
      '.oa-table th {',
      '  position: sticky; top: 0; z-index: 2; text-align: left; padding: 9px 10px;',
      '  background: var(--bg-panel-elevated, #18181f);',
      '  border-bottom: 1px solid var(--border-strong, rgba(212,175,106,0.28));',
      '  font-family: var(--font-mono, monospace); font-size: 10px; letter-spacing: 0.06em;',
      '  text-transform: uppercase; color: var(--ink-secondary); white-space: nowrap;',
      '}',
      '.oa-table td {',
      '  padding: 8px 10px; border-bottom: 1px solid var(--border-subtle, rgba(212,175,106,0.1));',
      '  vertical-align: top; color: var(--ink-prose, var(--ink-primary)); line-height: 1.4;',
      '}',
      '.oa-table tr:hover td { background: rgba(212,175,106,0.05); }',
      '.oa-link-pid {',
      '  appearance: none; background: transparent; border: 0; padding: 0; cursor: pointer;',
      '  font-family: var(--font-mono, monospace); font-size: 11px; color: var(--accent-cyan);',
      '  text-decoration: underline; text-decoration-color: rgba(103,197,232,0.35);',
      '}',
      '.oa-link-pid:hover { color: var(--accent-gold); }',
      '.oa-empty {',
      '  padding: 36px 20px; text-align: center; color: var(--ink-secondary); font-size: 13px;',
      '  border: 1px dashed var(--border-subtle); border-radius: 12px;',
      '}',
      /* Tooltip & Toast */
      '.oa-tooltip {',
      '  position: fixed; z-index: 12070; pointer-events: none;',
      '  max-width: 340px; padding: 10px 12px; border-radius: 10px;',
      '  background: rgba(12, 12, 17, 0.96); color: #f5f1e8;',
      '  border: 1px solid var(--border-strong, rgba(212,175,106,0.38));',
      '  box-shadow: 0 12px 32px rgba(0,0,0,0.58); font-size: 11.5px; line-height: 1.45;',
      '  opacity: 0; transform: translateY(4px); transition: opacity 100ms ease, transform 100ms ease;',
      '  display: none;',
      '}',
      '.oa-tooltip.oa-show { display: block; opacity: 1; transform: translateY(0); }',
      '.oa-toast {',
      '  position: fixed; right: 20px; bottom: 20px; z-index: 12090;',
      '  padding: 10px 14px; border-radius: 10px; font-size: 12px; font-weight: 500;',
      '  background: var(--bg-panel-elevated, #18181f); color: var(--ink-primary, #f5f1e8);',
      '  border: 1px solid var(--border-strong, rgba(212,175,106,0.35));',
      '  box-shadow: 0 14px 36px rgba(0,0,0,0.55); opacity: 0; transform: translateY(8px);',
      '  transition: all 200ms ease;',
      '}',
      '.oa-toast.oa-toast-in { opacity: 1; transform: translateY(0); }',
      '.oa-toast-ok { border-color: var(--accent-mint, #52c79a); }',
      '.oa-toast-warn { border-color: var(--accent-gold, #d4af6a); }',
      '.oa-toast-error { border-color: var(--accent-rose, #e07a5f); }',
      /* SVG Bar interaction */
      '.oa-svg-bar { cursor: pointer; transition: opacity 120ms ease; }',
      '.oa-svg-bar:hover { opacity: 0.85; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  /* ------------------------------------------------------------------ */
  /*  SVG Builders                                                      */
  /* ------------------------------------------------------------------ */
  function renderTargetGaugeSVG(h) {
    var cx = 110, cy = 104, r = 78;
    var startAngle = -215;
    var endAngle = 35;
    var span = endAngle - startAngle; // 250 deg
    var maxScale = 130000;
    var ratio = clamp(h.totalWords / maxScale, 0, 1);
    var targetRatio = clamp(TARGET_WORDS / maxScale, 0, 1);
    var lowRatio = clamp(TARGET_LOW / maxScale, 0, 1);
    var highRatio = clamp(TARGET_HIGH / maxScale, 0, 1);

    function pt(deg, rad) {
      var a = (deg * Math.PI) / 180;
      return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
    }
    function arcPath(r0, r1, rad) {
      var a0 = startAngle + span * r0;
      var a1 = startAngle + span * r1;
      var p0 = pt(a0, rad);
      var p1 = pt(a1, rad);
      var large = (a1 - a0) > 180 ? 1 : 0;
      return 'M ' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) +
             ' A ' + rad + ' ' + rad + ' 0 ' + large + ' 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2);
    }

    var tPtIn = pt(startAngle + span * targetRatio, r - 12);
    var tPtOut = pt(startAngle + span * targetRatio, r + 12);
    var isOver = h.totalWords > TARGET_HIGH;
    var isInBand = h.totalWords >= TARGET_LOW && h.totalWords <= TARGET_HIGH;
    var arcColor = isInBand ? 'var(--accent-mint, #52c79a)' : (isOver ? 'var(--accent-gold, #d4af6a)' : 'var(--accent-cyan, #67c5e8)');
    var pctTarget = ((h.totalWords / TARGET_WORDS) * 100).toFixed(1);
    var deltaStr = (h.targetDelta >= 0 ? '+' : '') + fmtNum(h.targetDelta);

    return (
      '<svg viewBox="0 0 220 162" width="220" height="162" role="img" aria-label="Word count vs 85,000 target gauge">' +
        '<path d="' + arcPath(0, 1, r) + '" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="14" stroke-linecap="round"/>' +
        '<path d="' + arcPath(lowRatio, highRatio, r) + '" fill="none" stroke="rgba(82,199,154,0.34)" stroke-width="14"/>' +
        '<path d="' + arcPath(0, ratio, r) + '" fill="none" stroke="' + arcColor + '" stroke-width="11" stroke-linecap="round"/>' +
        '<line x1="' + tPtIn[0].toFixed(1) + '" y1="' + tPtIn[1].toFixed(1) + '" x2="' + tPtOut[0].toFixed(1) + '" y2="' + tPtOut[1].toFixed(1) + '" stroke="var(--ink-primary, #f5f1e8)" stroke-width="2.2" stroke-linecap="round"/>' +
        '<text x="' + cx + '" y="96" text-anchor="middle" fill="var(--ink-primary, #f5f1e8)" style="font-family:var(--font-display,Georgia,serif);font-size:29px;font-weight:600">' + esc(fmtNum(h.totalWords)) + '</text>' +
        '<text x="' + cx + '" y="114" text-anchor="middle" fill="var(--ink-secondary, #a8a29e)" style="font-family:var(--font-mono,monospace);font-size:10px;letter-spacing:0.06em">WORDS / 85,000 TARGET</text>' +
        '<text x="' + cx + '" y="138" text-anchor="middle" fill="' + (isOver ? 'var(--accent-gold, #d4af6a)' : 'var(--accent-mint, #52c79a)') + '" style="font-family:var(--font-mono,monospace);font-size:11px;font-weight:600">' + esc(pctTarget + '% · ' + deltaStr + ' w') + '</text>' +
        '<text x="' + cx + '" y="153" text-anchor="middle" fill="var(--ink-muted, #706b65)" style="font-family:var(--font-mono,monospace);font-size:9.5px">Green band: 78k-88k</text>' +
      '</svg>'
    );
  }

  function renderSectionBalanceSVG(h) {
    var secs = h.sections;
    var rowH = 22;
    var padTop = 22;
    var padBot = 16;
    var labelW = 68;
    var rightW = 58;
    var chartW = 470;
    var totalW = labelW + chartW + rightW;
    var totalH = padTop + secs.length * rowH + padBot;
    var maxW = Math.max(1, h.maxSecWords);
    var avgX = labelW + (h.avgSecWords / maxW) * chartW;

    var parts = [
      '<svg viewBox="0 0 ' + totalW + ' ' + totalH + '" style="width:100%;height:auto;display:block" role="img" aria-label="Section word count balance chart">',
      '<line x1="' + avgX.toFixed(1) + '" y1="' + (padTop - 4) + '" x2="' + avgX.toFixed(1) + '" y2="' + (totalH - padBot) + '" stroke="rgba(255,255,255,0.22)" stroke-dasharray="3 3" stroke-width="1"/>',
      '<text x="' + avgX.toFixed(1) + '" y="13" text-anchor="middle" fill="var(--ink-muted, #706b65)" style="font-family:var(--font-mono,monospace);font-size:9px">avg ' + esc(fmtNum(h.avgSecWords)) + '</text>'
    ];

    for (var i = 0; i < secs.length; i++) {
      var s = secs[i];
      var y = padTop + i * rowH;
      var bw = Math.max(3, (s.words / maxW) * chartW);
      var fill = s.isSectionLocked
        ? 'var(--accent-gold, #d4af6a)'
        : (s.section === 'CHEAT' ? 'var(--accent-violet, #b197fc)' : 'var(--accent-cyan, #67c5e8)');
      var tip = s.section + ' · ' + s.title + '\n' +
        fmtNum(s.words) + ' words (' + fmtPct(s.words, h.totalWords) + ')\n' +
        s.paras + ' paras (' + s.proseParas + ' prose, ' + s.headings + ' hdg)\n' +
        'Lock: ' + (s.isSectionLocked ? 'AN-CH05 Voice-Locked' : 'Editable') + ' · vp flags: ' + s.vpFlagged + '\n' +
        'Zero-edge prose: ' + s.zeroEdgeProse + ' · Flagged: ' + s.flagged + '\nClick to open section';

      parts.push(
        '<g class="oa-svg-bar" data-oa-sec="' + esc(s.section) + '" data-oa-tip="' + esc(tip) + '">' +
          '<rect x="0" y="' + (y + 1) + '" width="' + totalW + '" height="' + (rowH - 2) + '" rx="4" fill="transparent"/>' +
          '<text x="' + (labelW - 8) + '" y="' + (y + 14) + '" text-anchor="end" fill="' + (s.isSectionLocked ? 'var(--accent-gold, #d4af6a)' : 'var(--ink-secondary, #a8a29e)') + '" style="font-family:var(--font-mono,monospace);font-size:10px;font-weight:600">' + esc(s.section) + '</text>' +
          '<rect x="' + labelW + '" y="' + (y + 4) + '" width="' + chartW + '" height="' + (rowH - 9) + '" rx="4" fill="rgba(255,255,255,0.045)"/>' +
          '<rect x="' + labelW + '" y="' + (y + 4) + '" width="' + bw.toFixed(1) + '" height="' + (rowH - 9) + '" rx="4" fill="' + fill + '" opacity="0.88"/>' +
          '<text x="' + (labelW + chartW + 8) + '" y="' + (y + 14) + '" fill="var(--ink-primary, #f5f1e8)" style="font-family:var(--font-mono,monospace);font-size:10px">' + esc(fmtNum(s.words)) + '</text>' +
        '</g>'
      );
    }
    parts.push('</svg>');
    return parts.join('');
  }

  function renderSentenceHistSVG(h) {
    var bins = h.bins;
    var maxC = 1;
    var i;
    for (i = 0; i < bins.length; i++) {
      if (bins[i].count > maxC) maxC = bins[i].count;
    }
    var W = 440, H = 228;
    var padL = 36, padR = 12, padT = 20, padB = 34;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var slotW = plotW / bins.length;
    var barW = slotW * 0.72;

    var parts = [
      '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block" role="img" aria-label="Sentence length distribution histogram">',
      '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH) + '" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>'
    ];

    // 3 horizontal guide lines
    for (var g = 1; g <= 3; g++) {
      var gy = padT + plotH - (plotH * g / 3);
      var gv = Math.round(maxC * g / 3);
      parts.push(
        '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="rgba(255,255,255,0.06)" stroke-dasharray="2 3"/>',
        '<text x="' + (padL - 5) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" fill="var(--ink-muted, #706b65)" style="font-family:var(--font-mono,monospace);font-size:9px">' + gv + '</text>'
      );
    }

    for (i = 0; i < bins.length; i++) {
      var b = bins[i];
      var bh = (b.count / maxC) * plotH;
      var x = padL + i * slotW + (slotW - barW) / 2;
      var y = padT + plotH - bh;
      var color = b.zone === 'punch' ? 'var(--accent-cyan, #67c5e8)'
        : b.zone === 'sweet' ? 'var(--accent-mint, #52c79a)'
        : b.zone === 'dense' ? 'var(--accent-gold, #d4af6a)'
        : 'var(--accent-rose, #e07a5f)';
      var tip = b.label + ' words/sentence\n' + fmtNum(b.count) + ' sentences (' + fmtPct(b.count, h.sentCount) + ')';
      parts.push(
        '<g class="oa-svg-bar" data-oa-tip="' + esc(tip) + '">' +
          '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1, bh).toFixed(1) + '" rx="4" fill="' + color + '" opacity="0.9"/>' +
          (b.count > 0 ? '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + Math.max(11, y - 4).toFixed(1) + '" text-anchor="middle" fill="var(--ink-secondary, #a8a29e)" style="font-family:var(--font-mono,monospace);font-size:9px">' + b.count + '</text>' : '') +
          '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (padT + plotH + 15) + '" text-anchor="middle" fill="var(--ink-secondary, #a8a29e)" style="font-family:var(--font-mono,monospace);font-size:9.5px">' + esc(b.label) + '</text>' +
        '</g>'
      );
    }
    parts.push('<text x="' + (padL + plotW / 2) + '" y="' + (H - 4) + '" text-anchor="middle" fill="var(--ink-muted, #706b65)" style="font-family:var(--font-mono,monospace);font-size:9px">Words per sentence</text>');
    parts.push('</svg>');
    return parts.join('');
  }

  function renderLifecycleGanttSVG(data, filtered) {
    var secs = data.secOrder;
    var nSec = secs.length;
    var leftW = 248;
    var rightW = 74;
    var colW = 42;
    var plotW = nSec * colW;
    var headerH = 38;
    var rowH = 25;
    var padB = 14;
    var totalW = leftW + plotW + rightW;
    var totalH = headerH + Math.max(1, filtered.length) * rowH + padB;

    var parts = [
      '<svg class="oa-gantt-svg" viewBox="0 0 ' + totalW + ' ' + totalH + '" role="img" aria-label="Mental Models lifecycle Gantt timeline">',
      // Voice-Lock band AN..CH05 (0..6)
      '<rect x="' + leftW + '" y="0" width="' + (7 * colW) + '" height="' + totalH + '" fill="rgba(212,175,106,0.045)"/>',
      // CHEAT band
      '<rect x="' + (leftW + data.cheatIdx * colW) + '" y="0" width="' + colW + '" height="' + totalH + '" fill="rgba(177,151,252,0.055)"/>',
      // Header bar
      '<rect x="0" y="0" width="' + totalW + '" height="' + headerH + '" fill="rgba(0,0,0,0.22)"/>',
      '<text x="12" y="23" fill="var(--accent-gold, #d4af6a)" style="font-family:var(--font-mono,monospace);font-size:10px;font-weight:700;letter-spacing:0.06em">MENTAL MODEL (' + filtered.length + ')</text>'
    ];

    var s;
    for (s = 0; s < nSec; s++) {
      var cx = leftW + s * colW + colW / 2;
      var secLbl = secs[s] === 'EPILOGUE' ? 'EPI' : (secs[s] === 'INTRO' ? 'INT' : secs[s]);
      parts.push(
        '<line x1="' + (leftW + s * colW) + '" y1="' + headerH + '" x2="' + (leftW + s * colW) + '" y2="' + (totalH - padB) + '" stroke="rgba(255,255,255,0.045)"/>',
        '<text x="' + cx + '" y="23" text-anchor="middle" fill="' + (s <= 6 ? 'var(--accent-gold, #d4af6a)' : (s === data.cheatIdx ? 'var(--accent-violet, #b197fc)' : 'var(--ink-secondary, #a8a29e)')) + '" style="font-family:var(--font-mono,monospace);font-size:9.5px;font-weight:600">' + esc(secLbl) + '</text>'
      );
    }
    // CH10 threshold guide line (Abandoned Early boundary)
    var ch10X = leftW + data.ch10Idx * colW;
    parts.push(
      '<line x1="' + ch10X + '" y1="' + headerH + '" x2="' + ch10X + '" y2="' + (totalH - padB) + '" stroke="rgba(224,122,95,0.45)" stroke-dasharray="3 3" stroke-width="1"/>',
      '<text x="' + (leftW + plotW + 10) + '" y="23" fill="var(--ink-secondary, #a8a29e)" style="font-family:var(--font-mono,monospace);font-size:9.5px;font-weight:600">REFS</text>',
      '<line x1="0" y1="' + headerH + '" x2="' + totalW + '" y2="' + headerH + '" stroke="var(--border-subtle, rgba(212,175,106,0.22))"/>'
    );

    for (var i = 0; i < filtered.length; i++) {
      var m = filtered[i];
      var y = headerH + i * rowH;
      var cy = y + rowH / 2;
      var dCol = DOMAIN_COLORS[m.domain] || '#67c5e8';
      var shortTerm = m.term.length > 30 ? m.term.slice(0, 29) + '...' : m.term;
      var flagDot = m.abandonedEarly ? 'var(--accent-rose, #e07a5f)' : (m.parachuteLate ? 'var(--accent-violet, #b197fc)' : dCol);
      var rowTip = m.term + ' [' + (DOMAIN_LABELS[m.domain] || m.domain) + ']\n' +
        'Defined: ' + (m.defining_section || '-') + ' (' + (m.defining_p_id || '-') + ')\n' +
        'Refs: ' + m.reference_count + ' · Active main sections: ' + m.activeMainSecs + '\n' +
        (m.abandonedEarly ? 'Status: Abandoned before CH10\n' : '') +
        (m.parachuteLate ? 'Status: Parachute Late (CH09+, zero prior tease)\n' : '') +
        (m.isPillar ? 'Status: Spine Pillar\n' : '') +
        truncate(m.crisp_definition, 160);

      parts.push('<g class="oa-gantt-row">');
      parts.push('<rect class="oa-gantt-row-bg" x="0" y="' + y + '" width="' + totalW + '" height="' + rowH + '" fill="' + (i % 2 === 1 ? 'rgba(255,255,255,0.015)' : 'transparent') + '"/>');
      // Term label click -> StudioBus.goModel
      parts.push(
        '<g data-oa-model="' + esc(m.term) + '" data-oa-tip="' + esc(rowTip) + '">' +
          '<circle cx="11" cy="' + cy + '" r="3.2" fill="' + flagDot + '"/>' +
          '<text x="20" y="' + (cy + 3.5) + '" fill="var(--ink-primary, #f5f1e8)" style="font-family:var(--font-sans,sans-serif);font-size:11px;font-weight:500">' + esc(shortTerm) + '</text>' +
        '</g>'
      );

      // Horizontal span bar across main text
      if (m.firstMainIdx >= 0 && m.lastMainIdx >= m.firstMainIdx && m.firstMainIdx < data.cheatIdx) {
        var x1 = leftW + m.firstMainIdx * colW + colW / 2;
        var x2 = leftW + Math.min(m.lastMainIdx, data.cheatIdx - 1) * colW + colW / 2;
        if (x2 > x1) {
          parts.push('<line x1="' + x1 + '" y1="' + cy + '" x2="' + x2 + '" y2="' + cy + '" stroke="' + dCol + '" stroke-width="3" stroke-opacity="0.34" stroke-linecap="round"/>');
        }
        // Dashed bridge to CHEAT appendix if present
        if (m.hasCheat) {
          var xc = leftW + data.cheatIdx * colW + colW / 2;
          parts.push('<line x1="' + x2 + '" y1="' + cy + '" x2="' + xc + '" y2="' + cy + '" stroke="var(--accent-violet, #b197fc)" stroke-width="1.2" stroke-opacity="0.35" stroke-dasharray="2 3"/>');
        }
      }

      // Section dots
      for (s = 0; s < nSec; s++) {
        var hits = m.fp[s];
        var isDef = (s === m.defIdx);
        if (!hits && !isDef) continue;
        var px = leftW + s * colW + colW / 2;
        var secName = secs[s];
        var jumpPid = isDef ? (m.defining_p_id || m.secPidMap[secName] || '') : (m.secPidMap[secName] || m.defining_p_id || '');
        var isTease = m.defIdx >= 0 && s < m.defIdx;
        var isLastMain = (s === m.lastMainIdx && s !== data.cheatIdx);
        var dotTip = m.term + ' @ ' + secName + (isDef ? ' (FORMAL DEFINITION)' : isTease ? ' (FIRST TEASE)' : '') +
          '\nHits in section: ' + hits +
          (jumpPid ? '\nClick to jump: ' + jumpPid : '\nClick to open model');

        if (isDef) {
          // Crisp gold diamond for Formal Definition
          var d = 6.2;
          var pts = px + ',' + (cy - d) + ' ' + (px + d) + ',' + cy + ' ' + px + ',' + (cy + d) + ' ' + (px - d) + ',' + cy;
          parts.push(
            '<polygon points="' + pts + '" fill="var(--accent-gold, #d4af6a)" stroke="var(--bg-canvas, #09090b)" stroke-width="1.3" ' +
            'data-oa-pid="' + esc(jumpPid) + '" data-oa-model="' + esc(m.term) + '" data-oa-tip="' + esc(dotTip) + '"/>'
          );
        } else {
          var rad = clamp(3.3 + Math.sqrt(hits) * 1.15, 3.6, 7.6);
          var dotFill = isTease ? 'var(--accent-cyan, #67c5e8)' : (secName === 'CHEAT' ? 'var(--accent-violet, #b197fc)' : dCol);
          parts.push(
            '<circle cx="' + px + '" cy="' + cy + '" r="' + rad.toFixed(1) + '" fill="' + dotFill + '" fill-opacity="' + (isTease ? '0.92' : '0.82') + '"' +
            (isLastMain && m.abandonedEarly ? ' stroke="var(--accent-rose, #e07a5f)" stroke-width="2"' : '') +
            ' data-oa-pid="' + esc(jumpPid) + '" data-oa-model="' + esc(m.term) + '" data-oa-tip="' + esc(dotTip) + '"/>'
          );
        }
      }

      // Reference count right column
      parts.push(
        '<text x="' + (leftW + plotW + 10) + '" y="' + (cy + 3.5) + '" fill="' + (m.isPillar ? 'var(--accent-gold, #d4af6a)' : 'var(--ink-secondary, #a8a29e)') + '" style="font-family:var(--font-mono,monospace);font-size:10px;font-weight:' + (m.isPillar ? '700' : '400') + '">' + m.reference_count + 'r</text>'
      );
      parts.push('</g>');
    }

    parts.push('</svg>');
    return parts.join('');
  }

  /* ------------------------------------------------------------------ */
  /*  Panel Renderers                                                   */
  /* ------------------------------------------------------------------ */
  function renderHealthPanel() {
    var h = computeHealthMetrics();
    return (
      '<div class="oa-toolbar">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<span class="oa-badge oa-b-gold">LIVE SNAPSHOT</span>' +
          '<span class="oa-badge oa-b-muted">' + fmtNum(h.totalParas) + ' paras · ' + fmtNum(h.edgeCount) + ' edges · ' + fmtNum(h.lexiconCount) + ' lexicon</span>' +
          '<span class="oa-badge oa-b-cyan">FK Grade ' + h.fkGrade.toFixed(1) + '</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="oa-btn oa-btn-gold" data-oa-action="copy-brief">Copy Diagnostic Brief (MD)</button>' +
          '<button type="button" class="oa-btn" data-oa-action="dl-brief">Download Brief (.md)</button>' +
        '</div>' +
      '</div>' +

      '<div class="oa-health-top">' +
        '<div class="oa-card oa-gauge-wrap">' +
          renderTargetGaugeSVG(h) +
          '<div style="font-size:11.5px;color:var(--ink-secondary);margin-top:4px">' +
            'Main text: <strong style="color:var(--ink-primary)">' + fmtNum(h.mainWords) + '</strong> · CHEAT: ' + fmtNum(h.cheatWords) +
          '</div>' +
        '</div>' +
        '<div class="oa-kpi-grid">' +
          '<div class="oa-kpi">' +
            '<div class="oa-kpi-label">Voice-Lock Integrity (AN-CH05)</div>' +
            '<div class="oa-kpi-val" style="color:var(--accent-gold)">' + fmtPct(h.secLockParas, h.totalParas) + '</div>' +
            '<div class="oa-kpi-sub">' + fmtNum(h.secLockParas) + ' / ' + fmtNum(h.totalParas) + ' paras (' + fmtNum(h.secLockWords) + ' w).<br/>Graph <code>voice_protected</code> flag: ' + fmtNum(h.vpFlagParas) + ' paras (' + fmtPct(h.vpFlagParas, h.totalParas) + ').</div>' +
          '</div>' +
          '<div class="oa-kpi">' +
            '<div class="oa-kpi-label">Orphan / Zero-Edge &amp; Dead Wood</div>' +
            '<div class="oa-kpi-val" style="color:var(--accent-rose)">' + fmtPct(h.zeroEdgeAll, h.totalParas) + '</div>' +
            '<div class="oa-kpi-sub">' + fmtNum(h.zeroEdgeAll) + ' zero-edge total (' + fmtNum(h.zeroEdgeProse) + ' prose, ' + fmtPct(h.zeroEdgeProse, h.proseParas) + ').<br/>Dead-wood candidates (rank &le; 2, 0 edges, 0 concepts): <strong>' + fmtNum(h.deadWood) + '</strong>.</div>' +
          '</div>' +
          '<div class="oa-kpi">' +
            '<div class="oa-kpi-label">High-Rank Exposure &amp; Flags</div>' +
            '<div class="oa-kpi-val" style="color:var(--accent-cyan)">' + fmtNum(h.unarmedHighRank) + '</div>' +
            '<div class="oa-kpi-sub">Unarmed Rank &ge; 6 paras (of ' + fmtNum(h.highRankTotal) + ').<br/>Total flagged: ' + fmtNum(h.flaggedParas) + ' · Avg composite: ' + h.avgComposite.toFixed(2) + '.</div>' +
          '</div>' +
          '<div class="oa-kpi">' +
            '<div class="oa-kpi-label">Reading &amp; Audio Runtime</div>' +
            '<div class="oa-kpi-val" style="color:var(--accent-mint)">' + (h.readMins / 60).toFixed(1) + 'h</div>' +
            '<div class="oa-kpi-sub">Print read @ 250 wpm (' + fmtNum(h.readMins) + ' min).<br/>Audiobook est. @ 155 wpm: <strong>' + (h.audioMins / 60).toFixed(1) + ' hrs</strong>.</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="oa-health-charts">' +
        '<div class="oa-card">' +
          '<div class="oa-card-head">' +
            '<h3 class="oa-card-title">Section Word-Count Balance (18 Sections)</h3>' +
            '<div style="display:flex;gap:10px;font-family:var(--font-mono,monospace);font-size:10px;color:var(--ink-secondary)">' +
              '<span><span style="color:var(--accent-gold)">&#9632;</span> Voice-Locked</span>' +
              '<span><span style="color:var(--accent-cyan)">&#9632;</span> Editable</span>' +
              '<span><span style="color:var(--accent-violet)">&#9632;</span> CHEAT</span>' +
            '</div>' +
          '</div>' +
          renderSectionBalanceSVG(h) +
        '</div>' +
        '<div class="oa-card">' +
          '<div class="oa-card-head">' +
            '<h3 class="oa-card-title">Sentence Length &amp; Readability Histogram</h3>' +
            '<span class="oa-card-meta">' + fmtNum(h.sentCount) + ' prose sentences</span>' +
          '</div>' +
          renderSentenceHistSVG(h) +
          '<div class="oa-stat-strip">' +
            '<div class="oa-stat-mini"><div class="oa-stat-mini-k">Mean / Med</div><div class="oa-stat-mini-v">' + h.meanSL.toFixed(1) + ' / ' + h.medianSL + '</div></div>' +
            '<div class="oa-stat-mini"><div class="oa-stat-mini-k">P90 / 31+</div><div class="oa-stat-mini-v">' + h.p90SL + ' / ' + fmtNum(h.chokeCount) + '</div></div>' +
            '<div class="oa-stat-mini"><div class="oa-stat-mini-k">Flesch Ease</div><div class="oa-stat-mini-v">' + h.fleschEase.toFixed(0) + '</div></div>' +
            '<div class="oa-stat-mini"><div class="oa-stat-mini-k">7+ Chars</div><div class="oa-stat-mini-v">' + h.longWordPct.toFixed(1) + '%</div></div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderEchoPanel() {
    var data = computeEchoIndex();
    var q = state.echoSearch.trim().toLowerCase();
    var filtered = [];
    for (var i = 0; i < data.pairs.length; i++) {
      var ep = data.pairs[i];
      if (state.echoFilter === 'cross' && !ep.crossChapter) continue;
      if (state.echoFilter === 'high' && !ep.highRank) continue;
      if (q) {
        var hay = (ep.phrase + ' ' + ep.a.p_id + ' ' + ep.b.p_id + ' ' + ep.a.section + ' ' + ep.b.section).toLowerCase();
        if (hay.indexOf(q) === -1) continue;
      }
      filtered.push(ep);
    }

    var visible = filtered.slice(0, state.echoLimit);
    var cardsHtml = [];
    for (i = 0; i < visible.length; i++) {
      var p = visible[i];
      var pinned = Boolean(state.pinnedPairs[p.key]);
      cardsHtml.push(
        '<div class="oa-echo-card' + (pinned ? ' oa-pinned' : '') + '">' +
          '<div class="oa-echo-head">' +
            '<div class="oa-echo-meta">' +
              '<span class="oa-badge oa-b-gold">SCORE ' + p.score.toFixed(0) + '</span>' +
              '<span class="oa-badge ' + (p.crossChapter ? 'oa-b-cyan' : 'oa-b-muted') + '">' + (p.crossChapter ? ('&Delta;' + p.secDist + ' ch') : ('same ch · &Delta;' + p.paraDist + 'p')) + '</span>' +
              '<span class="oa-badge oa-b-mint">' + p.phraseLen + 'w · ' + p.hitCount + ' gram' + (p.hitCount === 1 ? '' : 's') + '</span>' +
              (p.isCheatPair ? '<span class="oa-badge oa-b-violet">CHEAT</span>' : '') +
              '<span style="font-family:var(--font-mono,monospace);font-size:11px;color:var(--ink-secondary)">&ldquo;' + esc(truncate(p.phrase, 56)) + '&rdquo;</span>' +
            '</div>' +
            '<div class="oa-echo-actions">' +
              '<button type="button" class="oa-btn oa-btn-sm" data-oa-pid="' + esc(p.a.p_id) + '">Open A</button>' +
              '<button type="button" class="oa-btn oa-btn-sm" data-oa-pid="' + esc(p.b.p_id) + '">Open B</button>' +
              '<button type="button" class="oa-btn oa-btn-sm' + (pinned ? ' oa-btn-mint' : '') + '" data-oa-pin="' + esc(p.key) + '">' + (pinned ? 'Pinned' : 'Pin Pair') + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="oa-echo-grid">' +
            '<div class="oa-excerpt">' +
              '<div class="oa-excerpt-hdr">' +
                '<span><strong style="color:var(--accent-cyan)">A</strong> · ' + esc(p.a.p_id) + ' · ' + esc(p.a.section) + '</span>' +
                '<span>R' + p.a.rank + (p.a.locked ? ' · LOCKED' : '') + '</span>' +
              '</div>' +
              buildExcerptWithHighlight(p.a.text, p.a.charStart, p.a.charEnd, 92) +
            '</div>' +
            '<div class="oa-excerpt">' +
              '<div class="oa-excerpt-hdr">' +
                '<span><strong style="color:var(--accent-gold)">B</strong> · ' + esc(p.b.p_id) + ' · ' + esc(p.b.section) + '</span>' +
                '<span>R' + p.b.rank + (p.b.locked ? ' · LOCKED' : '') + '</span>' +
              '</div>' +
              buildExcerptWithHighlight(p.b.text, p.b.charStart, p.b.charEnd, 92) +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }

    return (
      '<div class="oa-toolbar">' +
        '<div class="oa-pill-group">' +
          '<button type="button" class="oa-pill' + (state.echoFilter === 'all' ? ' oa-active' : '') + '" data-oa-ef="all">All <span class="oa-pill-cnt">' + data.pairs.length + '</span></button>' +
          '<button type="button" class="oa-pill' + (state.echoFilter === 'cross' ? ' oa-active' : '') + '" data-oa-ef="cross">Cross-Chapter Only <span class="oa-pill-cnt">' + data.crossCount + '</span></button>' +
          '<button type="button" class="oa-pill' + (state.echoFilter === 'high' ? ' oa-active' : '') + '" data-oa-ef="high">High Rank Only <span class="oa-pill-cnt">' + data.highCount + '</span></button>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<input type="search" class="oa-input" data-oa-search="echo" placeholder="Filter phrase, P-ID, section..." value="' + esc(state.echoSearch) + '"/>' +
          '<span class="oa-badge oa-b-muted">' + fmtNum(data.docsScanned) + ' paras · ' + data.elapsedMs + ' ms</span>' +
        '</div>' +
      '</div>' +
      (visible.length
        ? '<div class="oa-echo-list">' + cardsHtml.join('') + '</div>' +
          (filtered.length > visible.length
            ? '<div style="text-align:center;margin-top:14px"><button type="button" class="oa-btn oa-btn-gold" data-oa-action="echo-more">Show More (' + (filtered.length - visible.length) + ' remaining)</button></div>'
            : '')
        : '<div class="oa-empty">No echo pairs match this filter.</div>')
    );
  }

  function renderLifecyclePanel() {
    var data = computeLifecycleData();
    var q = state.lifecycleSearch.trim().toLowerCase();
    var filtered = [];
    for (var i = 0; i < data.models.length; i++) {
      var m = data.models[i];
      if (state.lifecycleFilter === 'abandoned' && !m.abandonedEarly) continue;
      if (state.lifecycleFilter === 'parachute' && !m.parachuteLate) continue;
      if (state.lifecycleFilter === 'pillars' && !m.isPillar) continue;
      if (state.lifecycleDomain !== 'all' && m.domain !== state.lifecycleDomain) continue;
      if (q) {
        var hay = (m.term + ' ' + m.aliases.join(' ') + ' ' + m.defining_section + ' ' + m.domain).toLowerCase();
        if (hay.indexOf(q) === -1) continue;
      }
      filtered.push(m);
    }

    var domainOpts = ['<option value="all"' + (state.lifecycleDomain === 'all' ? ' selected' : '') + '>All Domains (' + data.domains.length + ')</option>'];
    for (i = 0; i < data.domains.length; i++) {
      var d = data.domains[i];
      domainOpts.push('<option value="' + esc(d) + '"' + (state.lifecycleDomain === d ? ' selected' : '') + '>' + esc(DOMAIN_LABELS[d] || d) + '</option>');
    }

    return (
      '<div class="oa-toolbar">' +
        '<div class="oa-pill-group">' +
          '<button type="button" class="oa-pill' + (state.lifecycleFilter === 'all' ? ' oa-active' : '') + '" data-oa-lf="all">All <span class="oa-pill-cnt">' + data.counts.all + '</span></button>' +
          '<button type="button" class="oa-pill' + (state.lifecycleFilter === 'abandoned' ? ' oa-active' : '') + '" data-oa-lf="abandoned">Abandoned Early <span class="oa-pill-cnt">' + data.counts.abandoned + '</span></button>' +
          '<button type="button" class="oa-pill' + (state.lifecycleFilter === 'parachute' ? ' oa-active' : '') + '" data-oa-lf="parachute">Parachute Late <span class="oa-pill-cnt">' + data.counts.parachute + '</span></button>' +
          '<button type="button" class="oa-pill' + (state.lifecycleFilter === 'pillars' ? ' oa-active' : '') + '" data-oa-lf="pillars">Spine Pillars <span class="oa-pill-cnt">' + data.counts.pillars + '</span></button>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
          '<select class="oa-select" data-oa-domain="1">' + domainOpts.join('') + '</select>' +
          '<input type="search" class="oa-input" data-oa-search="lifecycle" placeholder="Search model or section..." value="' + esc(state.lifecycleSearch) + '"/>' +
        '</div>' +
      '</div>' +

      '<div class="oa-legend">' +
        '<span class="oa-leg-item"><svg width="12" height="12"><polygon points="6,1 11,6 6,11 1,6" fill="var(--accent-gold, #d4af6a)"/></svg> Formal Definition</span>' +
        '<span class="oa-leg-item"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill="var(--accent-cyan, #67c5e8)"/></svg> Early Tease</span>' +
        '<span class="oa-leg-item"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill="var(--accent-mint, #52c79a)"/></svg> Active Ref (size = hits)</span>' +
        '<span class="oa-leg-item"><svg width="12" height="12"><circle cx="6" cy="6" r="4" fill="var(--accent-cyan, #67c5e8)" stroke="var(--accent-rose, #e07a5f)" stroke-width="2"/></svg> Abandoned &lt; CH10</span>' +
        '<span class="oa-leg-item"><svg width="10" height="10"><circle cx="5" cy="5" r="4" fill="var(--accent-violet, #b197fc)"/></svg> CHEAT Appendix</span>' +
        '<span style="margin-left:auto;color:var(--ink-muted)">Click label &rarr; Model Lab · Click dot/diamond &rarr; Paragraph</span>' +
      '</div>' +

      (filtered.length
        ? '<div class="oa-gantt-wrap">' + renderLifecycleGanttSVG(data, filtered) + '</div>'
        : '<div class="oa-empty">No Mental Models match the active filters.</div>')
    );
  }

  function renderMacrosPanel() {
    var mUnarmed = buildMacroData('unarmed');
    var mVl = buildMacroData('voicelock');
    var mEcho = buildMacroData('echoes');
    var mGloss = buildMacroData('glossary');
    var all = { unarmed: mUnarmed, voicelock: mVl, echoes: mEcho, glossary: mGloss };
    var active = all[state.macroId] || mUnarmed;
    var subset = applyMacroCap(active);
    var hasCloud = Boolean(root.CloudSync && typeof root.CloudSync.addCommand === 'function');

    var cards = [mUnarmed, mVl, mEcho, mGloss].map(function (m) {
      return (
        '<button type="button" class="oa-macro-card' + (active.id === m.id ? ' oa-active' : '') + '" data-oa-macro="' + m.id + '">' +
          '<div class="oa-macro-card-t">' + esc(m.title) + '</div>' +
          '<div class="oa-macro-card-n">' + fmtNum(m.totalMatches) + ' ' + (m.id === 'glossary' ? 'models' : 'candidates') + '</div>' +
        '</button>'
      );
    }).join('');

    var tableHtml = '';
    if (active.id === 'glossary') {
      tableHtml =
        '<table class="oa-table"><thead><tr>' +
          '<th>Term</th><th>Domain</th><th>Sec</th><th>Def. P-ID</th><th>Refs</th><th>Status</th><th>Definition</th>' +
        '</tr></thead><tbody>' +
        subset.map(function (r) {
          return '<tr>' +
            '<td><button type="button" class="oa-link-pid" data-oa-model="' + esc(r.term) + '">' + esc(r.term) + '</button></td>' +
            '<td>' + esc(r.domain) + '</td>' +
            '<td><span class="oa-badge oa-b-muted">' + esc(r.section || '-') + '</span></td>' +
            '<td>' + (r.p_id ? '<button type="button" class="oa-link-pid" data-oa-pid="' + esc(r.p_id) + '">' + esc(r.p_id) + '</button>' : '-') + '</td>' +
            '<td style="font-family:var(--font-mono,monospace)">' + r.refs + '</td>' +
            '<td><span class="oa-badge ' + (r.status.indexOf('Abandoned') >= 0 ? 'oa-b-rose' : (r.status.indexOf('Parachute') >= 0 ? 'oa-b-violet' : 'oa-b-mint')) + '">' + esc(r.status) + '</span></td>' +
            '<td>' + esc(truncate(r.definition, 120)) + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table>';
    } else {
      tableHtml =
        '<table class="oa-table"><thead><tr>' +
          '<th>P-ID</th><th>Sec</th><th>Rank</th><th>Lock</th><th>Intent</th><th>Reason</th><th>Excerpt</th>' +
        '</tr></thead><tbody>' +
        subset.map(function (r) {
          var already = Boolean(state.macroQueuedIds[r.key]);
          var intentCls = r.intent === 'ENDNOTE_ADD' ? 'oa-b-gold' : (r.intent === 'FACT_CHECK' ? 'oa-b-rose' : 'oa-b-cyan');
          return '<tr>' +
            '<td style="white-space:nowrap"><button type="button" class="oa-link-pid" data-oa-pid="' + esc(r.p_id) + '">' + esc(r.p_id) + '</button>' + (already ? ' <span class="oa-badge oa-b-mint">QUEUED</span>' : '') + '</td>' +
            '<td>' + esc(r.section) + '</td>' +
            '<td style="font-family:var(--font-mono,monospace)">R' + r.rank + '</td>' +
            '<td><span class="oa-badge ' + (r.voice_locked ? 'oa-b-gold' : 'oa-b-muted') + '">' + (r.voice_locked ? 'LOCKED' : 'EDIT') + '</span></td>' +
            '<td><span class="oa-badge ' + intentCls + '">' + esc(r.intent) + '</span></td>' +
            '<td>' + esc(r.reason) + '</td>' +
            '<td style="font-family:var(--font-serif,Georgia,serif)">' + esc(r.excerpt) + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table>';
    }

    var unqueuedCount = 0;
    if (active.isQueueable) {
      for (var i = 0; i < subset.length; i++) {
        if (!state.macroQueuedIds[subset[i].key]) unqueuedCount++;
      }
    }

    return (
      '<div class="oa-macro-cards">' + cards + '</div>' +
      '<div class="oa-card" style="margin-bottom:12px">' +
        '<div class="oa-card-head" style="margin-bottom:6px">' +
          '<h3 class="oa-card-title">' + esc(active.title) + '</h3>' +
          '<span class="oa-badge ' + (hasCloud ? 'oa-b-mint' : 'oa-b-gold') + '">' + (hasCloud ? 'CloudSync Ready' : 'Offline Export Only') + '</span>' +
        '</div>' +
        '<div style="font-size:12.5px;color:var(--ink-secondary);margin-bottom:12px">' + esc(active.subtitle) + '</div>' +
        '<div class="oa-toolbar" style="margin-bottom:0">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
            (active.supportsCritical
              ? '<button type="button" class="oa-pill' + (state.macroCriticalOnly ? ' oa-active' : '') + '" data-oa-action="toggle-crit">' + (state.macroCriticalOnly ? 'Rank >= 8 Only (On)' : 'Include Rank 6-7') + '</button>'
              : '') +
            (active.isQueueable
              ? '<select class="oa-select" data-oa-cap="1">' +
                  '<option value="15"' + (state.macroCap === '15' ? ' selected' : '') + '>Preview / Cap: 15</option>' +
                  '<option value="25"' + (state.macroCap === '25' ? ' selected' : '') + '>Preview / Cap: 25</option>' +
                  '<option value="50"' + (state.macroCap === '50' ? ' selected' : '') + '>Preview / Cap: 50</option>' +
                  '<option value="all"' + (state.macroCap === 'all' ? ' selected' : '') + '>All (' + active.totalMatches + ')</option>' +
                '</select>'
              : '<span class="oa-badge oa-b-cyan">' + subset.length + ' entries ready</span>') +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="oa-btn" data-oa-action="macro-copy-tsv">Copy TSV</button>' +
            '<button type="button" class="oa-btn" data-oa-action="macro-copy-md">Copy Markdown</button>' +
            (active.id === 'glossary'
              ? '<button type="button" class="oa-btn oa-btn-gold" data-oa-action="macro-dl-md">Download Glossary (.md)</button>'
              : '<button type="button" class="oa-btn oa-btn-gold" data-oa-action="macro-queue"' + (!hasCloud || unqueuedCount === 0 ? ' disabled' : '') + '>Queue ' + unqueuedCount + ' Command' + (unqueuedCount === 1 ? '' : 's') + '</button>') +
          '</div>' +
        '</div>' +
      '</div>' +
      (subset.length
        ? '<div class="oa-table-wrap">' + tableHtml + '</div>'
        : '<div class="oa-empty">No matching rows for this macro.</div>')
    );
  }

  /* ------------------------------------------------------------------ */
  /*  Modal Lifecycle, Tooltip & Event Delegation                       */
  /* ------------------------------------------------------------------ */
  function showTooltip(text, clientX, clientY) {
    if (!dom.tooltip || !text) return;
    dom.tooltip.innerHTML = esc(text).replace(/\n/g, '<br/>');
    dom.tooltip.classList.add('oa-show');
    var pad = 14;
    var w = dom.tooltip.offsetWidth || 260;
    var h = dom.tooltip.offsetHeight || 80;
    var left = clientX + pad;
    var top = clientY + pad;
    if (left + w > window.innerWidth - 10) left = Math.max(10, clientX - w - pad);
    if (top + h > window.innerHeight - 10) top = Math.max(10, clientY - h - pad);
    dom.tooltip.style.left = left + 'px';
    dom.tooltip.style.top = top + 'px';
  }

  function hideTooltip() {
    if (dom.tooltip) dom.tooltip.classList.remove('oa-show');
  }

  function updateTabButtons() {
    var ids = Object.keys(dom.navButtons);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      dom.navButtons[id].classList.toggle('oa-active', id === state.activePanel);
    }
  }

  function renderActivePanel() {
    if (!dom.body) return;
    hideTooltip();
    updateTabButtons();

    var bg = getBookGraph();
    if (!bg) {
      dom.body.innerHTML = '<div class="oa-empty">window.BOOK_GRAPH is not loaded yet. Wait for the manuscript dataset to finish initializing.</div>';
      return;
    }

    if (state.activePanel === 'health') dom.body.innerHTML = renderHealthPanel();
    else if (state.activePanel === 'echo') dom.body.innerHTML = renderEchoPanel();
    else if (state.activePanel === 'lifecycle') dom.body.innerHTML = renderLifecyclePanel();
    else if (state.activePanel === 'macros') dom.body.innerHTML = renderMacrosPanel();

    if (dom.footerInfo) {
      dom.footerInfo.textContent = 'Read-only on raw prose · Voice-Lock enforced (AN-CH05) · ' +
        (root.MENTAL_MODELS && Array.isArray(root.MENTAL_MODELS.models) ? root.MENTAL_MODELS.models.length : 0) + ' Mental Models · Offline';
    }
  }

  function handleBodyClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var btn = t.closest('[data-oa-action]');
    if (btn) {
      var act = btn.getAttribute('data-oa-action');
      if (act === 'copy-brief') { copyText(buildHealthBriefMarkdown(), 'Diagnostic Brief (MD)'); return; }
      if (act === 'dl-brief') { downloadFile('anti-philosophy-health-brief.md', buildHealthBriefMarkdown(), 'text/markdown;charset=utf-8'); return; }
      if (act === 'echo-more') { state.echoLimit += 30; renderActivePanel(); return; }
      if (act === 'toggle-crit') { state.macroCriticalOnly = !state.macroCriticalOnly; renderActivePanel(); return; }
      if (act === 'macro-copy-tsv' || act === 'macro-copy-md' || act === 'macro-dl-md' || act === 'macro-queue') {
        var m = buildMacroData(state.macroId);
        var sub = applyMacroCap(m);
        if (act === 'macro-copy-tsv') copyText(formatMacroTSV(m, sub), m.title + ' (TSV)');
        else if (act === 'macro-copy-md') copyText(formatMacroMarkdown(m, sub), m.title + ' (MD)');
        else if (act === 'macro-dl-md') downloadFile('anti-philosophy-concept-glossary.md', formatMacroMarkdown(m, sub), 'text/markdown;charset=utf-8');
        else if (act === 'macro-queue') queueMacroCommands(m, sub);
        return;
      }
    }

    var pinBtn = t.closest('[data-oa-pin]');
    if (pinBtn) {
      var pKey = pinBtn.getAttribute('data-oa-pin');
      var echoData = computeEchoIndex();
      var found = null;
      for (var i = 0; i < echoData.pairs.length; i++) {
        if (echoData.pairs[i].key === pKey) { found = echoData.pairs[i]; break; }
      }
      if (state.pinnedPairs[pKey]) {
        delete state.pinnedPairs[pKey];
        toast('Unpinned echo pair', 'info');
      } else {
        state.pinnedPairs[pKey] = true;
        if (found && root.SynapticHUD && typeof root.SynapticHUD.pinItem === 'function') {
          try {
            root.SynapticHUD.pinItem({
              type: 'echo_pair',
              id: found.key,
              label: found.a.p_id + ' <-> ' + found.b.p_id + ' ("' + truncate(found.phrase, 44) + '")',
              p_id: found.a.p_id,
              p_id_b: found.b.p_id,
              section: found.a.section
            });
            toast('Pinned pair to Synaptic HUD', 'ok');
          } catch (err) {
            toast('Pinned locally (' + err.message + ')', 'warn');
          }
        } else {
          toast('Pinned pair ' + pKey.replace('__', ' <-> '), 'ok');
        }
      }
      renderActivePanel();
      return;
    }

    var ef = t.closest('[data-oa-ef]');
    if (ef) { state.echoFilter = ef.getAttribute('data-oa-ef'); state.echoLimit = 25; renderActivePanel(); return; }

    var lf = t.closest('[data-oa-lf]');
    if (lf) { state.lifecycleFilter = lf.getAttribute('data-oa-lf'); renderActivePanel(); return; }

    var mc = t.closest('[data-oa-macro]');
    if (mc) { state.macroId = mc.getAttribute('data-oa-macro'); renderActivePanel(); return; }

    var secEl = t.closest('[data-oa-sec]');
    if (secEl) { navGoManuscript(secEl.getAttribute('data-oa-sec')); return; }

    var pidEl = t.closest('[data-oa-pid]');
    if (pidEl) {
      var pidVal = pidEl.getAttribute('data-oa-pid');
      if (pidVal) { navGoPara(pidVal); return; }
    }

    var modEl = t.closest('[data-oa-model]');
    if (modEl) { navGoModel(modEl.getAttribute('data-oa-model')); return; }
  }

  function handleBodyInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var sKind = t.getAttribute('data-oa-search');
    if (sKind === 'echo') {
      state.echoSearch = t.value;
      state.echoLimit = 25;
      var caret = t.selectionStart;
      renderActivePanel();
      var nextIn = dom.body.querySelector('[data-oa-search="echo"]');
      if (nextIn) { nextIn.focus(); try { nextIn.setSelectionRange(caret, caret); } catch (err) {} }
    } else if (sKind === 'lifecycle') {
      state.lifecycleSearch = t.value;
      var caretL = t.selectionStart;
      renderActivePanel();
      var nextL = dom.body.querySelector('[data-oa-search="lifecycle"]');
      if (nextL) { nextL.focus(); try { nextL.setSelectionRange(caretL, caretL); } catch (err) {} }
    }
  }

  function handleBodyChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.getAttribute('data-oa-domain')) {
      state.lifecycleDomain = t.value;
      renderActivePanel();
    } else if (t.getAttribute('data-oa-cap')) {
      state.macroCap = t.value;
      renderActivePanel();
    }
  }

  function handleBodyMove(e) {
    var t = e.target;
    if (!t || !t.closest) { hideTooltip(); return; }
    var tipEl = t.closest('[data-oa-tip]');
    if (!tipEl) { hideTooltip(); return; }
    showTooltip(tipEl.getAttribute('data-oa-tip'), e.clientX, e.clientY);
  }

  function ensureModal() {
    ensureStyles();
    if (dom.overlay) return;

    var overlay = document.createElement('div');
    overlay.className = 'oa-overlay';
    overlay.id = 'oracle-autopilot-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Oracle Health and Echo Engine');

    overlay.innerHTML =
      '<div class="oa-modal">' +
        '<div class="oa-header">' +
          '<div class="oa-brand">' +
            '<div class="oa-sigil">OE</div>' +
            '<div class="oa-title-wrap">' +
              '<h2 class="oa-title">Oracle Health &amp; Echo Engine</h2>' +
              '<div class="oa-subtitle">Read-Only Diagnostics · Voice-Lock Safe Batch Console</div>' +
            '</div>' +
          '</div>' +
          '<div class="oa-tabs" role="tablist">' +
            '<button type="button" class="oa-tab" role="tab" data-oa-tab="health"><span class="oa-tab-idx">1</span>Health Scorecard</button>' +
            '<button type="button" class="oa-tab" role="tab" data-oa-tab="echo"><span class="oa-tab-idx">2</span>Echo Finder</button>' +
            '<button type="button" class="oa-tab" role="tab" data-oa-tab="lifecycle"><span class="oa-tab-idx">3</span>Concept Timeline</button>' +
            '<button type="button" class="oa-tab" role="tab" data-oa-tab="macros"><span class="oa-tab-idx">4</span>Batch Macros</button>' +
          '</div>' +
          '<div class="oa-head-right">' +
            '<span class="oa-kbd">Alt+E</span>' +
            '<button type="button" class="oa-close" id="oa-close-btn" aria-label="Close modal">&times;</button>' +
          '</div>' +
        '</div>' +
        '<div class="oa-body" id="oa-body"></div>' +
        '<div class="oa-footer">' +
          '<span id="oa-footer-info">Oracle Autopilot ready</span>' +
          '<span>Esc to close · Zero external calls · Zero raw prose mutation</span>' +
        '</div>' +
      '</div>';

    var tooltip = document.createElement('div');
    tooltip.className = 'oa-tooltip';
    tooltip.id = 'oa-tooltip';

    document.body.appendChild(overlay);
    document.body.appendChild(tooltip);

    dom.overlay = overlay;
    dom.modal = overlay.querySelector('.oa-modal');
    dom.body = overlay.querySelector('#oa-body');
    dom.tooltip = tooltip;
    dom.footerInfo = overlay.querySelector('#oa-footer-info');

    var tabEls = overlay.querySelectorAll('[data-oa-tab]');
    for (var i = 0; i < tabEls.length; i++) {
      (function (el) {
        var id = el.getAttribute('data-oa-tab');
        dom.navButtons[id] = el;
        el.addEventListener('click', function () { switchPanel(id); });
      })(tabEls[i]);
    }

    overlay.querySelector('#oa-close-btn').addEventListener('click', close);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });

    dom.body.addEventListener('click', handleBodyClick);
    dom.body.addEventListener('input', handleBodyInput);
    dom.body.addEventListener('change', handleBodyChange);
    dom.body.addEventListener('mousemove', handleBodyMove);
    dom.body.addEventListener('mouseleave', hideTooltip);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  /* ------------------------------------------------------------------ */
  /*  Public API                                                        */
  /* ------------------------------------------------------------------ */
  function switchPanel(panelId) {
    var valid = { health: true, echo: true, lifecycle: true, macros: true };
    if (valid[panelId]) state.activePanel = panelId;
    if (!state.isOpen) { open(state.activePanel); return; }
    renderActivePanel();
  }

  function open(panelId) {
    var valid = { health: true, echo: true, lifecycle: true, macros: true };
    if (panelId && valid[panelId]) state.activePanel = panelId;
    ensureModal();
    if (!state.isOpen) state.lastFocus = document.activeElement;
    state.isOpen = true;
    dom.overlay.classList.add('oa-open');
    renderActivePanel();
    var closeBtn = dom.overlay.querySelector('#oa-close-btn');
    if (closeBtn && closeBtn.focus) {
      try { closeBtn.focus({ preventScroll: true }); } catch (err) {}
    }
  }

  function close() {
    if (!state.isOpen || !dom.overlay) return;
    state.isOpen = false;
    hideTooltip();
    dom.overlay.classList.remove('oa-open');
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      try { state.lastFocus.focus({ preventScroll: true }); } catch (err) {}
    }
  }

  function toggle(panelId) {
    if (state.isOpen) close();
    else open(panelId);
  }

  // Global shortcut: Alt+E (ignoring inputs) and Esc to close
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.isOpen) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && String(e.key || '').toLowerCase() === 'e') {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      toggle();
    }
  });

  root.OracleAutopilot = {
    open: open,
    close: close,
    toggle: toggle,
    switchPanel: switchPanel
  };
})(typeof window !== 'undefined' ? window : this);
