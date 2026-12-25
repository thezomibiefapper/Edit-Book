/* ============================================================================
 * ANTI-PHILOSOPHY - Work Mode Lab (window.WorkModeLab)
 *
 * Non-destructive, 100% offline forensic AI Slop Radar + Variety Forge +
 * Uncensored Stream of Consciousness Drawer plugged cleanly into #work-mode.
 *
 * Guarantees:
 *   - ZERO mutation of window.BOOK_GRAPH or raw manuscript prose
 *   - ZERO external network calls, ZERO mic/speech-recognition APIs
 *   - Strictly Voice-Lock aware (AN-CH05 / voice_protected -> ENDNOTE_ADD,
 *     FRAME_APPEND, COMMENT; unlocked CH06-CHEAT -> REWRITE, COMMENT, etc.)
 *   - Clean HTML escaping via esc() on every dynamic string
 *   - Does not modify work_mode_engine.js; attaches via MutationObserver
 * ========================================================================== */
(function (global) {
  'use strict';

  var doc = global.document;

  /* -------------------------------------------------------------------------- */
  /*  Constants                                                                 */
  /* -------------------------------------------------------------------------- */
  var STYLE_ID = 'wml-styles';
  var RAIL_CARD_ID = 'wml-radar-card';
  var DRAWER_ID = 'wml-drawer';
  var TOAST_ID = 'wml-toast';
  var FALLBACK_QUEUE_KEY = 'ap_v28_user_cmds_queue_v1';
  var EM_DASH = '\u2014';
  var EN_DASH = '\u2013';
  var ELLIPSIS = '\u2026';

  var LOCKED_SECTIONS = {
    AN: 1,
    INTRO: 1,
    CH01: 1,
    CH02: 1,
    CH03: 1,
    CH04: 1,
    CH05: 1
  };

  var LOCKED_ACTIONS = ['ENDNOTE_ADD', 'FRAME_APPEND', 'COMMENT'];
  var UNLOCKED_ACTIONS = ['REWRITE', 'COMMENT'];

  var ACTION_LABELS = {
    REWRITE: 'Rewrite',
    COMMENT: 'Comment',
    ENDNOTE_ADD: 'Endnote add',
    FRAME_APPEND: 'Frame append'
  };

  /* -------------------------------------------------------------------------- */
  /*  State                                                                     */
  /* -------------------------------------------------------------------------- */
  var state = {
    observer: null,
    bodyObserver: null,
    wmRoot: null,
    syncScheduled: false,
    activePid: '',
    activeLid: '',
    activeText: '',
    activePara: null,
    activeCtx: null,
    activeCatFilter: '',
    previewExpanded: true,
    barsExpanded: true,
    drawerOpen: false,
    drawerMode: 'variety', // 'variety' | 'stream'
    varietySeed: 1,
    streamSeed: 1,
    streamLevel: 2, // 1: Blunt, 2: Unfiltered, 3: Fever-Pitch
    selectedAction: '',
    lastVarieties: [],
    lastStream: null,
    lastAnalysis: null,
    slopCache: {},
    toastTimer: null,
    booted: false
  };

  /* -------------------------------------------------------------------------- */
  /*  Small helpers                                                             */
  /* -------------------------------------------------------------------------- */
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeSpace(text) {
    return String(text === null || text === undefined ? '' : text)
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hashOf(id) {
    var s = String(id || '');
    var i = s.lastIndexOf('-');
    return i > -1 ? s.slice(i + 1) : s;
  }

  function fastHash(str) {
    var s = String(str || '');
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0;
    }
    return (h >>> 0).toString(36);
  }

  function countWords(text) {
    var t = normalizeSpace(text);
    return t ? t.split(' ').length : 0;
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function seededRng(seed) {
    var a = (Number(seed) | 0) + 0x6D2B79F5;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul ? Math.imul(a ^ (a >>> 15), 1 | a) : ((a ^ (a >>> 15)) * (1 | a));
      t = (t + (Math.imul ? Math.imul(t ^ (t >>> 7), 61 | t) : ((t ^ (t >>> 7)) * (61 | t)))) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(arr, rng) {
    if (!arr || !arr.length) return '';
    return arr[Math.floor(rng() * arr.length) % arr.length];
  }

  function shuffle(arr, rng) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function capFirst(s) {
    var t = String(s || '').trim();
    if (!t) return '';
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function lowerFirst(s) {
    var t = String(s || '').trim();
    if (!t) return '';
    if (/^[A-Z]{2,}/.test(t) || /^I\b/.test(t)) return t;
    // Only lowercase common sentence-opening function/pronoun words so proper nouns stay intact
    var firstWord = (t.match(/^([^\s,.;:!?'"\u2019\u201d]+)/) || ['', ''])[1];
    if (/^(The|A|An|This|That|These|Those|We|You|They|He|She|It|People|Most|Many|Our|Your|Their|Some|Every|No|All|In|On|At|For|When|If|Once|Because|But|And|So|Yet|Still|Now|Here|There|While|Though|Although|Even|Just|Only|Nothing|Nobody|Everyone|Someone|Anyone|Something|Everything)$/.test(firstWord)) {
      return t.charAt(0).toLowerCase() + t.slice(1);
    }
    return t;
  }

  function scrubEmDash(text) {
    var s = String(text || '');
    s = s.replace(/\s*\u2014\s*/g, '. ');
    s = s.replace(/(\D)\s+\u2013\s+(\D)/g, '$1, $2');
    s = s.replace(/\s*--\s*/g, '. ');
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    s = s.replace(/([,;:]){2,}/g, '$1');
    s = s.replace(/\.{2,}/g, function (m) { return m.length >= 3 ? '.' : '.'; });
    s = s.replace(/,\s*\./g, '.');
    s = s.replace(/\.\s*,/g, '.');
    s = s.replace(/:\s*\./g, ':');
    s = s.replace(/\s{2,}/g, ' ').trim();
    // Fix stray lowercase after sentence dot introduced by dash replacement
    s = s.replace(/([.!?]\s+)([a-z])/g, function (_, p, ch) { return p + ch.toUpperCase(); });
    return s;
  }

  function splitSentences(text) {
    var norm = normalizeSpace(text);
    if (!norm) return [];
    // Protect common abbreviations temporarily
    var abbrevs = ['Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'St.', 'vs.', 'e.g.', 'i.e.', 'etc.', 'Vol.', 'Ch.', 'p.', 'pp.', 'No.'];
    var safe = norm;
    var i;
    for (i = 0; i < abbrevs.length; i++) {
      var re = new RegExp('\\b' + escapeRegex(abbrevs[i]), 'g');
      safe = safe.replace(re, abbrevs[i].replace(/\./g, '\u0000'));
    }
    var raw = safe.match(/[^.!?\u2026]+[.!?\u2026]+["'\u201d\u2019)\]]*|[^.!?\u2026]+$/g) || [safe];
    var out = [];
    for (i = 0; i < raw.length; i++) {
      var piece = raw[i].replace(/\u0000/g, '.').trim();
      if (piece) out.push(piece);
    }
    return out;
  }

  function stripEndPunct(s) {
    return String(s || '').trim().replace(/[.!?;\u2026]+$/, '').trim();
  }

  function ensurePeriod(s) {
    var t = String(s || '').trim();
    if (!t) return '';
    if (/[.!?\u2026"'\u201d\u2019)\]]$/.test(t)) return t;
    return t + '.';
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
        var t = normalizeSpace(p.lines[i] && p.lines[i].text);
        if (t) parts.push(t);
      }
      return parts.join(' ');
    }
    return normalizeSpace(p.text || '');
  }

  function findPara(pid) {
    var g = global.BOOK_GRAPH;
    if (!g || !Array.isArray(g.paragraphs) || !pid) return null;
    for (var i = 0; i < g.paragraphs.length; i++) {
      if (g.paragraphs[i] && String(g.paragraphs[i].p_id) === String(pid)) {
        return g.paragraphs[i];
      }
    }
    return null;
  }

  function isVoiceLocked(p) {
    if (!p) return true;
    if (p.voice_protected === true) return true;
    var sec = String(p.section || '').toUpperCase();
    if (LOCKED_SECTIONS[sec]) return true;
    return false;
  }

  function allowedActionsFor(p) {
    return isVoiceLocked(p) ? LOCKED_ACTIONS.slice() : UNLOCKED_ACTIONS.slice();
  }

  function defaultActionFor(p) {
    return isVoiceLocked(p) ? 'ENDNOTE_ADD' : 'REWRITE';
  }

  /* -------------------------------------------------------------------------- */
  /*  FEATURE 1: Forensic AI Slop % Radar (8 calibrated detectors)              */
  /* -------------------------------------------------------------------------- */
  var CLICHE_TERMS = [
    'navigate the complexities',
    'it is important to note',
    'it is worth noting',
    'at its core',
    'in essence',
    'in conclusion',
    'testament to',
    'sheds light',
    'shed light',
    'ever-evolving',
    'moreover',
    'furthermore',
    'crucially',
    'ultimately',
    'delving',
    'delves',
    'delve',
    'tapestry',
    'testament',
    'underscores',
    'underscore',
    'pivotal',
    'paramount',
    'multifaceted',
    'resonates',
    'resonate',
    'realm',
    'landscape',
    'nuanced',
    'holistic',
    'fosters',
    'foster',
    'embark',
    'intricate'
  ];

  var HEDGE_TERMS = [
    'it could be said that',
    'it could be said',
    'rather than simply',
    'to some extent',
    'one could argue',
    'in many ways',
    'generally speaking',
    'it is worth',
    'in order to',
    'might suggest',
    'seems to',
    'seem to',
    'tends to',
    'tend to',
    'to be fair',
    'in a sense',
    'fundamentally',
    'essentially',
    'arguably',
    'somewhat'
  ];

  var SELFHELP_TERMS = [
    'give yourself permission',
    'be kind to yourself',
    'trust the process',
    'allow yourself',
    'remember to',
    'your journey',
    'on your path',
    'inner peace',
    'you deserve',
    'you should',
    'lean into',
    'step into',
    'honor your',
    'cultivate',
    'empower',
    'embrace',
    'unlock',
    'try to'
  ];

  var FILLER_TERMS = [
    'frameworks',
    'framework',
    'paradigms',
    'paradigm',
    'mechanisms',
    'mechanism',
    'phenomena',
    'phenomenon',
    'dimensions',
    'dimension',
    'dynamics',
    'dynamic',
    'concepts',
    'concept',
    'aspects',
    'aspect',
    'factors',
    'factor'
  ];

  var PASSIVE_PHRASES = [
    'there is a sense that',
    'it is important that',
    'it is clear that',
    'it is true that',
    'has been made',
    'were being',
    'was being',
    'are being',
    'is being',
    'was made',
    'were made',
    'there are',
    'there is'
  ];

  var NOMINAL_STOP = {
    city: 1, pity: 1, unit: 1, moment: 1, element: 1, event: 1, comment: 1,
    extent: 1, intent: 1, present: 1, cement: 1, lament: 1, torment: 1,
    station: 1, nation: 1, action: 1, motion: 1, notion: 1, option: 1,
    mention: 1, question: 1, section: 1, version: 1, lesson: 1, person: 1,
    reason: 1, season: 1, prison: 1, vision: 1, reality: 1, identity: 1,
    gravity: 1, sanity: 1, vanity: 1, dignity: 1, witness: 1,
    business: 1, fitness: 1, darkness: 1, illness: 1, madness: 1
  };

  function collectPhraseMatches(text, terms, catId) {
    var matches = [];
    var seen = [];
    var i, term, re, m;
    for (i = 0; i < terms.length; i++) {
      term = terms[i];
      re = new RegExp('(?:^|[^a-zA-Z0-9])(' + escapeRegex(term) + ')(?=$|[^a-zA-Z0-9])', 'gi');
      while ((m = re.exec(text)) !== null) {
        var full = m[0];
        var leadLen = full.length - m[1].length;
        var start = m.index + leadLen;
        var end = start + m[1].length;
        var overlap = false;
        for (var s = 0; s < seen.length; s++) {
          if (start < seen[s].end && end > seen[s].start) { overlap = true; break; }
        }
        if (!overlap) {
          seen.push({ start: start, end: end });
          matches.push({ start: start, end: end, text: text.slice(start, end), term: term, cat: catId });
        }
      }
    }
    return matches;
  }

  function collectRegexMatches(text, re, catId, labelFn) {
    var matches = [];
    var m;
    var r = new RegExp(re.source, re.flags.indexOf('g') >= 0 ? re.flags : re.flags + 'g');
    while ((m = r.exec(text)) !== null) {
      if (!m[0]) { r.lastIndex++; continue; }
      var start = m.index;
      var end = start + m[0].length;
      matches.push({
        start: start,
        end: end,
        text: text.slice(start, end),
        term: labelFn ? labelFn(m) : m[0].toLowerCase().trim(),
        cat: catId
      });
    }
    return matches;
  }

  function dedupeSpans(rawSpans, priorityMap) {
    var sorted = rawSpans.slice().sort(function (a, b) {
      var pa = priorityMap[a.cat] || 0;
      var pb = priorityMap[b.cat] || 0;
      if (pb !== pa) return pb - pa;
      var la = a.end - a.start;
      var lb = b.end - b.start;
      if (lb !== la) return lb - la;
      return a.start - b.start;
    });
    var kept = [];
    for (var i = 0; i < sorted.length; i++) {
      var cur = sorted[i];
      var hit = false;
      for (var k = 0; k < kept.length; k++) {
        if (cur.start < kept[k].end && cur.end > kept[k].start) { hit = true; break; }
      }
      if (!hit) kept.push(cur);
    }
    kept.sort(function (a, b) { return a.start - b.start; });
    return kept;
  }

  function uniqueTerms(matches) {
    var seen = {};
    var out = [];
    for (var i = 0; i < matches.length; i++) {
      var key = String(matches[i].text || matches[i].term || '').trim();
      var lk = key.toLowerCase();
      if (!key || seen[lk]) continue;
      seen[lk] = 1;
      out.push(key);
    }
    return out;
  }

  function verdictForScore(score) {
    if (score <= 15) return { label: 'RAW HUMAN', key: 'raw', colorVar: '--accent-mint' };
    if (score <= 32) return { label: 'CLEAN', key: 'clean', colorVar: '--accent-cyan' };
    if (score <= 54) return { label: 'SLOP ALERT', key: 'alert', colorVar: '--accent-gold' };
    return { label: 'HEAVY SLOP', key: 'heavy', colorVar: '--accent-rose' };
  }

  function analyzeSlop(text) {
    var norm = normalizeSpace(text);
    if (!norm) {
      return {
        text: '',
        score: 0,
        verdict: 'RAW HUMAN',
        verdictKey: 'raw',
        colorVar: '--accent-mint',
        words: 0,
        sentences: 0,
        cv: 0,
        detectors: [],
        flagged: [],
        spans: [],
        activeCategories: 0
      };
    }

    var words = countWords(norm);
    var sents = splitSentences(norm);
    var scale = Math.max(1, words / 65);
    var isShort = words < 10;

    // 1. LLM Cliché Transitions
    var clicheMatches = collectPhraseMatches(norm, CLICHE_TERMS, 'cliche');
    var clicheScore = Math.min(28, Math.round(clicheMatches.length * (words < 35 ? 11 : 8.5 / Math.sqrt(scale * 0.72))));

    // 2. Em-Dash / Semicolon Tic Density
    var emMatches = collectRegexMatches(norm, /\u2014/g, 'punct', function () { return EM_DASH; });
    var enMatches = collectRegexMatches(norm, /[A-Za-z]\s*\u2013\s*[A-Za-z]/g, 'punct', function () { return EN_DASH; });
    var semiMatches = collectRegexMatches(norm, /;/g, 'punct', function () { return ';'; });
    var punctMatches = emMatches.concat(enMatches);
    var excessSemi = Math.max(0, semiMatches.length - (words >= 45 ? 1 : 0));
    var punctRaw = emMatches.length * 6.5 + enMatches.length * 3.5 + excessSemi * 4.5;
    if (punctMatches.length > 0 || excessSemi > 0) {
      punctMatches = punctMatches.concat(semiMatches.slice(words >= 45 ? 1 : 0));
    }
    var punctScore = Math.min(16, Math.round(punctRaw / Math.sqrt(Math.max(0.85, scale * 0.65))));

    // 3. Hedging & Throat-Clearing
    var hedgeMatches = collectPhraseMatches(norm, HEDGE_TERMS, 'hedge');
    var hedgeScore = Math.min(16, Math.round(hedgeMatches.length * (words < 35 ? 6.5 : 5.2 / Math.sqrt(scale * 0.75))));

    // 4. Self-Help / Preachy Imperatives
    var selfhelpMatches = collectPhraseMatches(norm, SELFHELP_TERMS, 'selfhelp');
    var selfhelpScore = Math.min(18, Math.round(selfhelpMatches.length * (words < 35 ? 8.5 : 6.8 / Math.sqrt(scale * 0.75))));

    // 5. Nominalization / Passive Bloat
    var passiveMatches = collectPhraseMatches(norm, PASSIVE_PHRASES, 'nominal');
    var itIsThatMatches = collectRegexMatches(norm, /\bit\s+is\s+[a-z]+(?:\s+[a-z]+){0,3}\s+that\b/gi, 'nominal');
    var nomWordRe = /\b([a-zA-Z]{6,}(?:tion|tions|sion|sions|ment|ments|ness|nesses|ity|ities|ization|izations))\b/g;
    var nomWordMatches = [];
    var nm;
    while ((nm = nomWordRe.exec(norm)) !== null) {
      var lw = nm[1].toLowerCase();
      if (NOMINAL_STOP[lw]) continue;
      nomWordMatches.push({
        start: nm.index,
        end: nm.index + nm[0].length,
        text: nm[0],
        term: lw,
        cat: 'nominal'
      });
    }
    var nomDensity = words > 0 ? nomWordMatches.length / words : 0;
    var nomExcess = words >= 16 ? Math.max(0, (nomDensity - 0.07) * 100) : 0;
    var nominalScore = isShort
      ? 0
      : Math.min(14, Math.round(nomExcess * 1.15 + passiveMatches.length * 2.2 + itIsThatMatches.length * 3.8));
    var nominalMatches = passiveMatches.concat(itIsThatMatches);
    if (nomDensity > 0.07 && words >= 16) {
      nominalMatches = nominalMatches.concat(nomWordMatches);
    }

    // 6. Symmetry / Formulaic Binary Boilerplate
    var symPatterns = [
      /\bnot\s+just\b[^.!?;]{1,42}\bbut\b/gi,
      /\bnot\s+only\b[^.!?;]{1,48}\bbut\s+(?:also\b)?/gi,
      /\bboth\s+[a-z]+\s+and\s+[a-z]+\b/gi,
      /\bwhether\s+[a-z]+\s+(?:[a-z]+\s+)?or\s+[a-z]+\b/gi,
      /\bfrom\s+[a-z]{3,}\s+to\s+[a-z]{3,}\b/gi
    ];
    var symMatches = [];
    for (var sp = 0; sp < symPatterns.length; sp++) {
      var found = collectRegexMatches(norm, symPatterns[sp], 'symmetry');
      for (var fi = 0; fi < found.length; fi++) {
        // Ignore obvious time/place/direction spans like "from here to there"
        var ft = found[fi].text.toLowerCase();
        if (/^from\s+(here|there|then|now|home|work|bed|head)\s+to\s+/.test(ft)) continue;
        symMatches.push(found[fi]);
      }
    }
    // Rule-of-three triads (a, b, and c)
    var triadMatches = collectRegexMatches(norm, /\b[a-zA-Z]{3,}(?:\s+[a-zA-Z]{3,})?,\s+[a-zA-Z]{3,}(?:\s+[a-zA-Z]{3,})?,?\s+and\s+[a-zA-Z]{3,}\b/g, 'symmetry');
    var cleanTriads = [];
    for (var ti = 0; ti < triadMatches.length; ti++) {
      // Avoid counting two consecutive words as false triad in quoted lists
      if (triadMatches[ti].text.length <= 58) cleanTriads.push(triadMatches[ti]);
    }
    var strongSymCount = symMatches.length;
    var triadCount = cleanTriads.length;
    var symRaw = strongSymCount * 5.2 + Math.max(0, triadCount - (words >= 80 ? 1 : 0)) * 3.8;
    var symmetryScore = isShort ? 0 : Math.min(16, Math.round(symRaw / Math.sqrt(Math.max(0.85, scale * 0.7))));
    var allSymMatches = symMatches.concat(triadCount > (words >= 80 ? 1 : 0) ? cleanTriads : []);

    // 7. Filler Abstract Nouns
    var fillerMatches = collectPhraseMatches(norm, FILLER_TERMS, 'filler');
    var fillerScore = isShort ? 0 : Math.min(12, Math.round(fillerMatches.length * (words < 35 ? 4.8 : 4.2 / Math.sqrt(scale * 0.78))));

    // 8. Sentence Cadence Monotony (CV across >=3 sentences)
    var cv = 0;
    var cadenceScore = 0;
    var sentLens = [];
    if (sents.length >= 3) {
      var sum = 0;
      for (var si = 0; si < sents.length; si++) {
        var lw2 = countWords(sents[si]);
        sentLens.push(lw2);
        sum += lw2;
      }
      var mean = sum / sents.length;
      if (mean >= 10.5) {
        var sq = 0;
        for (var sj = 0; sj < sentLens.length; sj++) {
          var d = sentLens[sj] - mean;
          sq += d * d;
        }
        var sd = Math.sqrt(sq / sentLens.length);
        cv = mean > 0 ? sd / mean : 0;
        if (cv < 0.28) {
          cadenceScore = Math.min(10, Math.round(((0.28 - cv) / 0.28) * 12));
        }
      }
    }

    var detectors = [
      {
        id: 'cliche',
        label: 'LLM Cliché Transitions',
        shortLabel: 'Clichés',
        score: clicheScore,
        maxPoints: 28,
        count: clicheMatches.length,
        matches: uniqueTerms(clicheMatches),
        detail: clicheMatches.length ? clicheMatches.length + ' flagged' : 'Clean'
      },
      {
        id: 'punct',
        label: 'Em-Dash / Semicolon Tic',
        shortLabel: 'Dash / ;',
        score: punctScore,
        maxPoints: 16,
        count: emMatches.length + enMatches.length + excessSemi,
        matches: uniqueTerms(punctMatches),
        detail: (emMatches.length ? emMatches.length + ' em' : '') +
          (emMatches.length && semiMatches.length ? ' · ' : '') +
          (semiMatches.length ? semiMatches.length + ' ;' : '') || 'Clean'
      },
      {
        id: 'hedge',
        label: 'Hedging & Throat-Clearing',
        shortLabel: 'Hedging',
        score: hedgeScore,
        maxPoints: 16,
        count: hedgeMatches.length,
        matches: uniqueTerms(hedgeMatches),
        detail: hedgeMatches.length ? hedgeMatches.length + ' hedges' : 'Direct'
      },
      {
        id: 'selfhelp',
        label: 'Self-Help / Preachy',
        shortLabel: 'Preachy',
        score: selfhelpScore,
        maxPoints: 18,
        count: selfhelpMatches.length,
        matches: uniqueTerms(selfhelpMatches),
        detail: selfhelpMatches.length ? selfhelpMatches.length + ' cues' : 'Stark'
      },
      {
        id: 'nominal',
        label: 'Nominalization & Passive',
        shortLabel: 'Bloat',
        score: nominalScore,
        maxPoints: 14,
        count: nomWordMatches.length + passiveMatches.length + itIsThatMatches.length,
        matches: uniqueTerms(nominalMatches).slice(0, 8),
        detail: words ? Math.round(nomDensity * 100) + '% abstract' : 'Clean'
      },
      {
        id: 'symmetry',
        label: 'Binary / Triad Boilerplate',
        shortLabel: 'Symmetry',
        score: symmetryScore,
        maxPoints: 16,
        count: strongSymCount + (triadCount > (words >= 80 ? 1 : 0) ? triadCount : 0),
        matches: uniqueTerms(allSymMatches),
        detail: (strongSymCount + triadCount) ? (strongSymCount + ' bin · ' + triadCount + ' triad') : 'Organic'
      },
      {
        id: 'filler',
        label: 'Filler Abstract Nouns',
        shortLabel: 'Filler',
        score: fillerScore,
        maxPoints: 12,
        count: fillerMatches.length,
        matches: uniqueTerms(fillerMatches),
        detail: fillerMatches.length ? fillerMatches.length + ' vague' : 'Concrete'
      },
      {
        id: 'cadence',
        label: 'Sentence Cadence Monotony',
        shortLabel: 'Cadence',
        score: cadenceScore,
        maxPoints: 10,
        count: cadenceScore > 0 ? 1 : 0,
        matches: cadenceScore > 0 ? ['CV ' + cv.toFixed(2) + ' across ' + sents.length + ' sent'] : [],
        detail: sents.length >= 3 ? 'CV ' + cv.toFixed(2) : (sents.length + ' sent')
      }
    ];

    var rawTotal = 0;
    var activeCategories = 0;
    for (var di = 0; di < detectors.length; di++) {
      rawTotal += detectors[di].score;
      if (detectors[di].score >= 3) activeCategories++;
    }
    // Compounding penalty only when multiple independent AI-slop tells cluster together
    var clusterBoost = activeCategories >= 4 ? (activeCategories - 2) * 3.5 : (activeCategories === 3 ? 2 : 0);
    var score = Math.round(clamp(rawTotal + clusterBoost, 0, 100));
    var verdict = verdictForScore(score);

    var priorityMap = {
      cliche: 7,
      selfhelp: 6,
      symmetry: 5,
      hedge: 4,
      filler: 3,
      nominal: 2,
      punct: 1
    };
    var rawSpans = []
      .concat(clicheMatches)
      .concat(selfhelpMatches)
      .concat(allSymMatches)
      .concat(hedgeMatches)
      .concat(fillerMatches)
      .concat(nominalMatches)
      .concat(punctMatches);
    var spans = dedupeSpans(rawSpans, priorityMap);

    var flagged = [];
    var seenFlag = {};
    for (var f = 0; f < spans.length; f++) {
      var fs = spans[f];
      var fkey = fs.cat + ':' + fs.text.toLowerCase();
      if (seenFlag[fkey]) continue;
      seenFlag[fkey] = 1;
      flagged.push({ text: fs.text, cat: fs.cat, start: fs.start, end: fs.end });
    }

    return {
      text: norm,
      score: score,
      verdict: verdict.label,
      verdictKey: verdict.key,
      colorVar: verdict.colorVar,
      words: words,
      sentences: sents.length,
      cv: Math.round(cv * 100) / 100,
      detectors: detectors,
      flagged: flagged.slice(0, 18),
      spans: spans,
      activeCategories: activeCategories
    };
  }

  function getSlopScore(input) {
    if (typeof input === 'string') return analyzeSlop(input).score;
    if (input && typeof input === 'object') return analyzeSlop(paraTextFromObj(input)).score;
    return state.lastAnalysis ? state.lastAnalysis.score : 0;
  }

  function cachedSlopForPara(p) {
    if (!p) return null;
    var pid = String(p.p_id || '');
    var text = paraTextFromObj(p);
    var key = pid + ':' + text.length + ':' + fastHash(text);
    if (state.slopCache[key]) return state.slopCache[key];
    var res = analyzeSlop(text);
    state.slopCache[key] = res;
    return res;
  }

  function renderHighlightedPreview(analysis, catFilter) {
    if (!analysis || !analysis.text) return '<span class="wml-muted">No text selected.</span>';
    var text = analysis.text;
    var spans = analysis.spans || [];
    if (!spans.length) return esc(text);
    var html = '';
    var cursor = 0;
    for (var i = 0; i < spans.length; i++) {
      var sp = spans[i];
      if (sp.start < cursor) continue;
      if (sp.start > cursor) html += esc(text.slice(cursor, sp.start));
      var dim = catFilter && sp.cat !== catFilter;
      html += '<mark class="wml-hl wml-hl-' + esc(sp.cat) + (dim ? ' is-dim' : '') + '" data-cat="' + esc(sp.cat) + '" title="' + esc(sp.cat.toUpperCase()) + ': ' + esc(sp.text) + '">' +
        esc(text.slice(sp.start, sp.end)) +
        '</mark>';
      cursor = sp.end;
    }
    if (cursor < text.length) html += esc(text.slice(cursor));
    return html;
  }

  /* -------------------------------------------------------------------------- */
  /*  Text Surgery Helpers (pure, offline, zero invented facts)                 */
  /* -------------------------------------------------------------------------- */
  var SLOP_CLEAN_RULES = [
    // Lead-in / throat-clearing removal
    [/\b(?:it is important to note that|it is worth noting that|it is worth remembering that|it is clear that|it is true that|it could be said that|there is no doubt that|one could argue that|at its core,?\s*|in essence,?\s*|in conclusion,?\s*|ultimately,?\s*|moreover,?\s*|furthermore,?\s*|crucially,?\s*|additionally,?\s*|arguably,?\s*|fundamentally,?\s*|essentially,?\s*|generally speaking,?\s*|in many ways,?\s*|to be fair,?\s*|to some extent,?\s*|in a sense,?\s*)/gi, ''],
    // Formulaic phrases
    [/\bnavigate the complexities of\b/gi, 'deal with'],
    [/\bsheds light on\b/gi, 'exposes'],
    [/\bshed light on\b/gi, 'expose'],
    [/\bserves as a testament to\b/gi, 'proves'],
    [/\ba testament to\b/gi, 'proof of'],
    [/\bin order to\b/gi, 'to'],
    [/\bdue to the fact that\b/gi, 'because'],
    [/\bthe fact that\b/gi, 'that'],
    [/\ba large number of\b/gi, 'many'],
    [/\bhas the ability to\b/gi, 'can'],
    [/\bis able to\b/gi, 'can'],
    [/\bare able to\b/gi, 'can'],
    [/\brather than simply\b/gi, 'not'],
    [/\bmight suggest\b/gi, 'suggests'],
    [/\bseems to be\b/gi, 'is'],
    [/\bseem to be\b/gi, 'are'],
    [/\bseems to\b/gi, ''],
    [/\btends to\b/gi, ''],
    [/\btend to\b/gi, ''],
    [/\bsomewhat\s+/gi, ''],
    [/\bnot only\s+([^,;.!?]{2,42}?),?\s+but also\s+/gi, '$1 and '],
    [/\bnot just\s+([^,;.!?]{2,42}?),?\s+but\s+/gi, '$1, actually '],
    [/\bwhether\s+([a-z]+)\s+or\s+([a-z]+)\b/gi, '$1 or $2'],
    [/\bboth\s+([a-z]+)\s+and\s+([a-z]+)\b/gi, '$1 and $2'],
    // Buzzwords & self-help swaps (cover every single CLICHE_TERMS / SELFHELP_TERMS / HEDGE_TERMS entry)
    [/\bdelve(?:s|d|ing)?\s+into\b/gi, 'examine'],
    [/\bdelve(?:s|d|ing)?\b/gi, 'dig'],
    [/\bunderscore(?:s|d)?\b/gi, 'shows'],
    [/\bpivotal\b/gi, 'central'],
    [/\bparamount\b/gi, 'vital'],
    [/\bmultifaceted\b/gi, 'layered'],
    [/\bintricate\b/gi, 'tangled'],
    [/\bembark(?:s|ed|ing)?\s+(?:on|upon)\b/gi, 'start'],
    [/\bembark(?:s|ed|ing)?\b/gi, 'start'],
    [/\bresonate(?:s|d)?\b/gi, 'hits'],
    [/\bnuanced\b/gi, 'exact'],
    [/\bholistic\b/gi, 'full'],
    [/\bever-evolving\b/gi, 'shifting'],
    [/\btapestry of\b/gi, 'pile of'],
    [/\btapestry\b/gi, 'tangle'],
    [/\blandscape of\b/gi, 'field of'],
    [/\blandscape\b/gi, 'terrain'],
    [/\brealm of\b/gi, 'world of'],
    [/\brealm\b/gi, 'world'],
    [/\btestament\b/gi, 'proof'],
    [/\bnavigate the complexities\b/gi, 'deal with'],
    [/\bwith ease\b/gi, ''],
    [/\bmoreover\b/gi, ''],
    [/\bfurthermore\b/gi, ''],
    [/\bcrucially\b/gi, ''],
    [/\bultimately\b/gi, ''],
    [/\bin essence\b/gi, ''],
    [/\bin conclusion\b/gi, ''],
    [/\bat its core\b/gi, ''],
    [/\bit is worth noting\b/gi, ''],
    [/\bit is worth remembering\b/gi, ''],
    [/\bit is worth\b/gi, ''],
    [/\bremember to\s+/gi, ''],
    [/\ballow yourself to\s+/gi, ''],
    [/\bgive yourself permission to\s+/gi, ''],
    [/\bbe kind to yourself\b/gi, 'stop beating yourself up'],
    [/\btrust the process\b/gi, 'keep going'],
    [/\byou deserve\b/gi, 'you get'],
    [/\byou should\s+/gi, ''],
    [/\btry to\s+/gi, ''],
    [/\blean into\b/gi, 'face'],
    [/\bstep into\b/gi, 'enter'],
    [/\bhonor your\b/gi, 'keep your'],
    [/\bembrace\b/gi, 'accept'],
    [/\bunlock\b/gi, 'expose'],
    [/\bempower(?:s|ed)?\b/gi, 'let'],
    [/\bcultivate\b/gi, 'build'],
    [/\bfoster(?:s|ed)?\b/gi, 'grow'],
    [/\byour journey\b/gi, 'your life'],
    [/\bon your path\b/gi, 'in your life'],
    [/\binner peace\b/gi, 'quiet'],
    // Filler abstract nouns
    [/\bframeworks?\b/gi, 'rules'],
    [/\bparadigms?\b/gi, 'models'],
    [/\bmechanisms?\b/gi, 'wiring'],
    [/\bphenomen(?:on|a)\b/gi, 'pattern'],
    [/\bdimensions?\b/gi, 'sides'],
    [/\bdynamics?\b/gi, 'pulls'],
    [/\bconcepts?\b/gi, 'ideas'],
    [/\baspects?\b/gi, 'parts'],
    [/\bfactors?\b/gi, 'causes']
  ];

  function deSlopText(text) {
    var s = scrubEmDash(text);
    for (var i = 0; i < SLOP_CLEAN_RULES.length; i++) {
      s = s.replace(SLOP_CLEAN_RULES[i][0], SLOP_CLEAN_RULES[i][1]);
    }
    // Trim stray semicolons into crisp periods
    s = s.replace(/;\s+/g, '. ');
    // Clean dangling leading punctuation left by deleted transitions
    s = s.replace(/(^|[.!?]\s+)[,;:.\s]+/g, '$1');
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    s = s.replace(/,\s*,+/g, ',');
    s = s.replace(/\s{2,}/g, ' ').trim();
    s = s.replace(/(^|[.!?]\s+)([a-z])/g, function (_, p, ch) { return p + ch.toUpperCase(); });
    return ensurePeriod(s);
  }

  function compressClause(sentence, aggressive) {
    var s = deSlopText(sentence);
    s = s.replace(/\([^)]{1,80}\)/g, '');
    s = s.replace(/\b(?:actually|basically|literally|really|very|quite|simply|merely|just|often|usually|probably|perhaps|maybe|clearly|obviously|naturally|honestly|deeply|truly|totally|completely|entirely|almost|nearly)\s+/gi, '');
    if (aggressive) {
      // Drop soft trailing subordinate qualifiers when sentence stays substantial
      var stripped = s.replace(/,\s+(?:which|while|though|although|even if|rather than)\s+[^.!?]{8,90}([.!?])$/, '$1');
      if (countWords(stripped) >= 5) s = stripped;
      // Drop introductory prepositional filler before a comma
      var noLead = s.replace(/^(?:In (?:fact|reality|truth|practice|short|effect|many cases|most cases|the end)|On the other hand|Of course|At the same time|By contrast|For example|For instance|As a result|After all),\s+/i, '');
      if (countWords(noLead) >= 5) s = noLead;
    }
    s = s.replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
    s = s.replace(/^[,;:]+\s*/, '');
    return ensurePeriod(capFirst(s));
  }

  function scoreSentencePunch(sent, idx, total) {
    var s = stripEndPunct(sent);
    var w = countWords(s);
    var score = 0;
    if (w >= 4 && w <= 18) score += 4;
    else if (w > 18 && w <= 26) score += 2;
    else if (w > 30) score -= 1.5;
    if (/\b(?:never|no|not|nothing|none|zero|only|cannot|can't|won't|don't|doesn't|isn't|aren't|dead|lie|lies|myth|illusion|trap|cost|price|control|power|fear|pain|truth|real|fake|choice|want|wants|blind|cage|free|will)\b/i.test(s)) score += 3;
    if (/\?$/.test(sent.trim())) score += 2;
    if (idx === total - 1 && total > 1) score += 2.2; // conclusions often land last
    if (idx === 0) score += 0.4;
    return score;
  }

  function toSocraticSentence(raw, rng, idx) {
    var s = stripEndPunct(deSlopText(raw));
    if (!s || countWords(s) < 3) return '';
    if (/\?$/.test(raw.trim())) return capFirst(s) + '?';

    // Direct inversions for clean copula statements
    var mIs = s.match(/^([A-Z][^,.;:]{2,55}?)\s+(is|are|was|were|can|cannot|can't|does|do|will|won't|doesn't|don't)\s+(.+)$/i);
    if (mIs && countWords(mIs[1]) <= 9) {
      var subj = mIs[1].trim();
      var verb = mIs[2].toLowerCase();
      var rest = mIs[3].trim();
      if (!/^[A-Z]{2,}/.test(subj) && !/^I\b/.test(subj) && !/^(God|Sam|Nietzsche|Freud|Kant|Plato|Aristotle|Hume|Darwin|Buddha|Marx|Kafka|Spinoza|Socrates|Descartes|Prabhat)/.test(subj)) {
        subj = lowerFirst(subj);
      }
      var verbCap = capFirst(verb === 'cannot' ? 'can' : verb);
      var tail = verb === 'cannot' ? ('not ' + rest) : rest;
      var qualifier = pick(['', ' really', ' actually'], rng);
      if (qualifier && (verb === 'is' || verb === 'are' || verb === 'does' || verb === 'do')) {
        return verbCap + ' ' + subj + qualifier + ' ' + tail + '?';
      }
      return verbCap + ' ' + subj + ' ' + tail + '?';
    }

    // Clean leading subordinate/prepositional clauses gracefully so Socratic framing reads naturally
    if (/^(?:In|On|At|For|When|Once|Before|After|By|With|Through|Under)\s+/i.test(s)) {
      var subFrames = [
        function (c) { return 'Why does that hold: ' + lowerFirst(c) + '?'; },
        function (c) { return 'Is it really true that ' + lowerFirst(c) + '?'; },
        function (c) { return 'Check the premise: ' + lowerFirst(c) + '?'; },
        function (c) { return 'Who actually signs off on this: ' + lowerFirst(c) + '?'; }
      ];
      return subFrames[(idx + Math.floor(rng() * subFrames.length)) % subFrames.length](s);
    }

    // Fallback sharp diagnostic question frames using the author's exact clause
    var frames = [
      function (c) { return 'Why assume ' + lowerFirst(c) + '?'; },
      function (c) { return 'What breaks if ' + lowerFirst(c) + '?'; },
      function (c) { return 'Who actually benefits if ' + lowerFirst(c) + '?'; },
      function (c) { return 'How do you prove ' + lowerFirst(c) + '?'; },
      function (c) { return 'Is it true that ' + lowerFirst(c) + '?'; }
    ];
    return frames[(idx + Math.floor(rng() * frames.length)) % frames.length](s);
  }

  function extractKeywords(text, limit) {
    var stop = {
      the: 1, and: 1, that: 1, this: 1, with: 1, from: 1, your: 1, into: 1, about: 1,
      have: 1, has: 1, had: 1, been: 1, were: 1, was: 1, are: 1, not: 1, but: 1, for: 1,
      you: 1, our: 1, they: 1, them: 1, their: 1, just: 1, only: 1, more: 1, most: 1,
      very: 1, what: 1, when: 1, where: 1, which: 1, who: 1, whom: 1, why: 1, how: 1,
      will: 1, would: 1, could: 1, should: 1, can: 1, may: 1, might: 1, must: 1,
      does: 1, did: 1, doing: 1, done: 1, being: 1, make: 1, makes: 1, made: 1,
      some: 1, such: 1, than: 1, then: 1, there: 1, here: 1, even: 1, also: 1,
      because: 1, before: 1, after: 1, while: 1, over: 1, under: 1, like: 1,
      don: 1, doesn: 1, didn: 1, won: 1, isn: 1, aren: 1, wasn: 1, weren: 1,
      that: 1, itself: 1, yourself: 1, ourselves: 1, themselves: 1, thing: 1, things: 1,
      something: 1, anything: 1, everything: 1, nothing: 1, really: 1, actually: 1
    };
    var words = normalizeSpace(text).replace(/[^a-zA-Z0-9'\s-]/g, ' ').split(/\s+/);
    var freq = {};
    for (var i = 0; i < words.length; i++) {
      var w = words[i].toLowerCase().replace(/^['-]+|['-]+$/g, '');
      if (w.length < 4 || stop[w]) continue;
      freq[w] = (freq[w] || 0) + 1;
    }
    var keys = Object.keys(freq);
    keys.sort(function (a, b) {
      if (freq[b] !== freq[a]) return freq[b] - freq[a];
      return b.length - a.length;
    });
    return keys.slice(0, limit || 5);
  }

  /* -------------------------------------------------------------------------- */
  /*  FEATURE 2: Variety Forge (6 distinct offline variations)                  */
  /* -------------------------------------------------------------------------- */
  function generateVarieties(text, seed, opts) {
    var norm = scrubEmDash(normalizeSpace(text));
    var baseAnalysis = analyzeSlop(normalizeSpace(text));
    var baseWords = countWords(text);
    var sNum = Number(seed);
    if (!isFinite(sNum)) sNum = 1;
    var rng = seededRng(sNum * 1009 + fastHash(norm).charCodeAt(0) * 17);

    var sents = splitSentences(norm);
    if (!sents.length) return [];

    // 1. De-Slopped Razor
    var deslopped = deSlopText(norm);
    if (normalizeSpace(deslopped) === normalizeSpace(text) && sents.length > 1) {
      // Even on ultra-clean human prose, tighten clause seams cleanly
      deslopped = ensurePeriod(sents.map(function (s) {
        return compressClause(s, false);
      }).join(' '));
    }

    // 2. Compressed Knife-Cut (~30-45% cut on multi-sentence prose)
    var keptCut = [];
    if (sents.length >= 3) {
      var scoredCut = sents.map(function (s, idx) {
        return { text: compressClause(s, true), idx: idx, score: scoreSentencePunch(s, idx, sents.length) + (rng() * 0.85) };
      });
      var targetCount = Math.max(2, Math.round(sents.length * (0.58 + rng() * 0.08)));
      scoredCut.sort(function (a, b) { return b.score - a.score; });
      var chosen = scoredCut.slice(0, targetCount);
      chosen.sort(function (a, b) { return a.idx - b.idx; });
      keptCut = chosen.map(function (c) { return c.text; });
    } else {
      keptCut = sents.map(function (s) { return compressClause(s, true); });
      // Trim trailing soft clause on short prose so knife-cut actually cuts
      if (countWords(keptCut.join(' ')) >= 16) {
        keptCut = keptCut.map(function (c) {
          var wordsArr = c.split(' ');
          var commaIdx = c.indexOf(',');
          if (commaIdx > 18 && commaIdx < c.length - 14 && wordsArr.length > 14) {
            var left = stripEndPunct(c.slice(0, commaIdx));
            if (countWords(left) >= 6) return ensurePeriod(left);
          }
          return c;
        });
      }
    }
    var knifeCut = scrubEmDash(keptCut.join(' '));

    // 3. Aphoristic Split (standalone cold beats; keep relative "which" clauses intact)
    var beats = [];
    for (var i = 0; i < sents.length; i++) {
      var cs = deSlopText(sents[i]);
      var parts = cs.split(/\s*(?:;\s+|:\s+|,\s+(?:and|but|yet|so|because)\s+)\s*/i);
      for (var pi = 0; pi < parts.length; pi++) {
        var bp = stripEndPunct(parts[pi]).replace(/^(?:and|but|so|yet|because)\s+/i, '');
        if (countWords(bp) >= 2) beats.push(ensurePeriod(capFirst(bp)));
      }
    }
    if (sNum % 2 === 0 && beats.length >= 3) {
      // Shift final beat to the opener on even seeds for rhythmic variety
      beats = [beats[beats.length - 1]].concat(beats.slice(0, beats.length - 1));
    }
    if (beats.length > 1) {
      beats = shuffle(beats.slice(0, 1), rng).concat(beats.slice(1));
    }
    var aphoristic = scrubEmDash(beats.join('\n'));

    // 4. Inverted Punch (strongest claim first, setup second)
    var ranked = sents.map(function (s, idx) {
      return { text: deSlopText(s), idx: idx, score: scoreSentencePunch(s, idx, sents.length) + (rng() * 0.9) };
    });
    ranked.sort(function (a, b) { return b.score - a.score; });
    var lead = ranked[0];
    var restRanked = ranked.slice(1);
    if (sNum % 3 === 0 && restRanked.length > 1) {
      restRanked = shuffle(restRanked, rng);
    } else {
      restRanked.sort(function (a, b) { return a.idx - b.idx; });
    }
    var invertLeadOpeners = ['', 'Start there. ', 'Read that part first. ', 'Bottom line: '];
    var opener = sNum === 1 ? '' : invertLeadOpeners[(Math.abs(Math.floor(sNum)) - 1) % invertLeadOpeners.length];
    if (sNum > 1 && !opener) opener = invertLeadOpeners[1];
    var inverted = scrubEmDash(
      (opener ? opener + (opener.slice(-2) === ': ' ? lowerFirst(lead.text) : lead.text) : lead.text) +
      (restRanked.length ? ' ' + restRanked.map(function (r) { return r.text; }).join(' ') : '')
    );

    // 5. Cold Naturalist (strips moralizing/softening into stark descriptive accounting)
    var natOpeners = ['Look at the mechanics.', 'Strip the story away.', 'Observed cold:', 'Take it literally.'];
    var natPrefix = sNum > 1 ? pick(natOpeners, rng) + ' ' : '';
    var natParts = sents.map(function (s) {
      var t = compressClause(s, false);
      t = t.replace(/\b(?:ought to|need to|must)\b/gi, 'should');
      t = t.replace(/\bshould\s+/gi, '');
      t = t.replace(/\b(?:unfortunately|sadly|tragically|happily|luckily|hopefully|surprisingly|sacred|noble|precious),?\s*/gi, '');
      t = t.replace(/\bwe all\b/gi, 'people');
      t = t.replace(/\byou feel\b/gi, 'the body registers');
      t = t.replace(/\bfeel like\b/gi, 'register as');
      return ensurePeriod(capFirst(t));
    });
    var naturalist = scrubEmDash(natPrefix + natParts.join(' '));

    // 6. Socratic Interrogation (core claims recast as sharp diagnostic questions)
    var qPool = sents.slice();
    if (sNum % 2 === 0 && qPool.length > 2) qPool.reverse();
    var questions = [];
    for (var qi = 0; qi < qPool.length; qi++) {
      var q = toSocraticSentence(qPool[qi], rng, qi);
      if (q) questions.push(q);
    }
    if (questions.length > 4) {
      questions = questions.slice(0, 4);
    }
    var socratic = scrubEmDash(questions.join(' '));

    var specs = [
      { id: 'deslop', title: 'De-Slopped Razor', tag: 'FORENSIC CLEAN', desc: 'Strips AI transitions, hedges, em-dashes, and filler nouns.', text: deslopped },
      { id: 'knifecut', title: 'Compressed Knife-Cut', tag: '−30–45% TRIM', desc: 'Drops secondary padding and leaves only load-bearing claims.', text: knifeCut },
      { id: 'aphoristic', title: 'Aphoristic Split', tag: 'STANDALONE BEATS', desc: 'Breaks compound prose into cold, clipped beats.', text: aphoristic },
      { id: 'inverted', title: 'Inverted Punch', tag: 'CLAIM FIRST', desc: 'Flips sequence so the hardest conclusion strikes first.', text: inverted },
      { id: 'naturalist', title: 'Cold Naturalist', tag: 'STARK REGISTER', desc: 'Removes moralizing and softens into plain observation.', text: naturalist },
      { id: 'socratic', title: 'Socratic Interrogation', tag: 'DIAGNOSTIC Q', desc: 'Recasts core assertions as sharp prosecuting questions.', text: socratic }
    ];

    var out = [];
    for (var k = 0; k < specs.length; k++) {
      var sp = specs[k];
      var outText = String(sp.text || '').trim();
      var after = analyzeSlop(outText);
      var wCount = countWords(outText);
      var delta = wCount - baseWords;
      var deltaPct = baseWords > 0 ? Math.round((delta / baseWords) * 100) : 0;
      out.push({
        id: sp.id,
        title: sp.title,
        tag: sp.tag,
        desc: sp.desc,
        text: outText,
        words: wCount,
        baseWords: baseWords,
        wordDelta: delta,
        wordDeltaPct: deltaPct,
        slopBefore: baseAnalysis.score,
        slopAfter: after.score,
        slopDelta: after.score - baseAnalysis.score,
        verdictAfter: after.verdict
      });
    }
    return out;
  }

  /* -------------------------------------------------------------------------- */
  /*  FEATURE 3: Uncensored Stream of Consciousness ("Raw Stream")              */
  /* -------------------------------------------------------------------------- */
  function generateRawStream(text, level, seed, opts) {
    var norm = scrubEmDash(normalizeSpace(text));
    var baseAnalysis = analyzeSlop(normalizeSpace(text));
    var baseWords = countWords(text);
    var lvl = clamp(Math.round(Number(level) || 2), 1, 3);
    var sNum = Number(seed);
    if (!isFinite(sNum)) sNum = 1;
    var rng = seededRng(sNum * 2713 + lvl * 131 + fastHash(norm).charCodeAt(0) * 19);

    if (!norm) {
      return {
        text: '', level: lvl, seed: sNum, words: 0, baseWords: 0,
        wordDelta: 0, wordDeltaPct: 0, slopBefore: 0, slopAfter: 0, slopDelta: 0,
        emDashes: 0, cliches: 0, selfHelp: 0
      };
    }

    var sents = splitSentences(norm);
    var keywords = extractKeywords(norm, 5);
    var k0 = keywords[0] || '';
    var k1 = keywords[1] || k0;

    var openers = {
      1: ['Look.', 'Plain version:', 'Say it straight.', 'No gloss on this.'],
      2: ['Okay, drop the polite voice.', 'Wait. Say what you actually mean.', 'Stop dressing it up.', 'No lecture. Just the nerve:'],
      3: ['Stop. Breathe. Kill the script.', 'No buffer. No cushion. Say it raw.', 'Throw the clean draft in the fire.', 'Listen closely before your brain tidies this up.']
    };
    var pivots = {
      1: ['Look:', 'Truth:', 'Simple:', 'Still:'],
      2: ['Wait.', 'No, really.', 'Hold on.', 'Watch that.', 'Listen.'],
      3: ['Wait. Wait.', 'No.', 'Back up.', 'Read that twice.', 'Stop right there.', 'Feel the catch?']
    };
    var asides = {
      1: ['(no softening it)', '(plain fact)', '(skip the theory)'],
      2: ['(yeah, that part stings)', '(say it without the mask)', '(not the polite answer)', '(stop nodding and look)'],
      3: ['(nobody wants that sentence out loud)', '(and there goes the alibi)', '(watch how fast the mind flinches)', '(no safe exit here)', '(say the quiet half)']
    };
    var closers = {
      1: ['That is the whole thing.', 'Nothing else to add.', 'Sit with that.'],
      2: ['That is the bare wire.', 'Leave it crooked. It hits harder crooked.', 'No clean bow on the end.'],
      3: ['End of sermon. Zero neat finish.', 'Leave the bone exposed.', 'Say it cleaner? No. Cleaner hides the blood.', 'Done. Now stare at it.']
    };

    var chunks = [];
    chunks.push(pick(openers[lvl], rng));

    var ordered = sents.slice();
    if (lvl >= 2 && ordered.length >= 3 && sNum % 2 === 0) {
      // Pull the punchiest line up into the opening rush
      var bestIdx = 0;
      var bestScore = -99;
      for (var bi = 0; bi < ordered.length; bi++) {
        var sc = scoreSentencePunch(ordered[bi], bi, ordered.length);
        if (sc > bestScore) { bestScore = sc; bestIdx = bi; }
      }
      if (bestIdx > 0) {
        var best = ordered.splice(bestIdx, 1)[0];
        ordered.unshift(best);
      }
    }

    for (var i = 0; i < ordered.length; i++) {
      var raw = compressClause(ordered[i], lvl >= 2);
      // Break long academic lines into raw breathless bursts (keep relative "which" intact)
      var subParts = raw.split(/\s*(?:;\s+|:\s+|,\s+(?:and|but|so|yet|because)\s+)\s*/i);
      var cleanParts = [];
      for (var p = 0; p < subParts.length; p++) {
        var cp = stripEndPunct(subParts[p]).replace(/^(?:and|but|so|yet|because)\s+/i, '');
        if (countWords(cp) >= 2) cleanParts.push(cp);
      }
      if (!cleanParts.length) cleanParts.push(stripEndPunct(raw));

      for (var j = 0; j < cleanParts.length; j++) {
        var piece = cleanParts[j];
        if (lvl === 1) {
          chunks.push(ensurePeriod(capFirst(piece)));
          if (j === cleanParts.length - 1 && i === Math.floor(ordered.length / 2) && ordered.length >= 2) {
            chunks.push(pick(asides[1], rng));
          }
        } else if (lvl === 2) {
          if (j === 0 && i > 0 && rng() < 0.62) chunks.push(pick(pivots[2], rng));
          chunks.push(ensurePeriod(capFirst(piece)));
          if ((i === 0 && j === cleanParts.length - 1) || (rng() < 0.45 && i < ordered.length - 1)) {
            chunks.push(pick(asides[2], rng));
          }
        } else {
          // Fever-pitch: staccato fragmenting + hammered keyword echoes
          var ws = piece.split(' ');
          if (ws.length >= 11) {
            var cut = Math.max(4, Math.min(ws.length - 4, Math.floor(ws.length * (0.42 + rng() * 0.16))));
            var left = ws.slice(0, cut).join(' ');
            var right = ws.slice(cut).join(' ');
            chunks.push(ensurePeriod(capFirst(left)));
            if (rng() < 0.65) chunks.push(pick(pivots[3], rng));
            chunks.push(ensurePeriod(capFirst(right)));
          } else {
            chunks.push(ensurePeriod(capFirst(piece)));
          }
          if (k0 && i === 0 && j === cleanParts.length - 1) {
            chunks.push(capFirst(k0) + '. ' + capFirst(k0) + '.');
          } else if (rng() < 0.55) {
            chunks.push(pick(asides[3], rng));
          } else if (k1 && i === ordered.length - 1 && j === 0 && k1 !== k0) {
            chunks.push('All of it comes down to ' + k1 + '.');
          }
        }
      }
    }

    if (lvl >= 2 || rng() < 0.7) {
      chunks.push(pick(closers[lvl], rng));
    }

    // Strict scrub: zero em-dashes, zero LLM transitions, zero self-help
    var outText = deSlopText(chunks.join(' '));
    outText = outText.replace(/\u2014/g, '. ').replace(/\u2013/g, ', ');
    outText = outText.replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim();
    // Keep parentheticals tidy without dangling periods right before '('
    outText = outText.replace(/\)\./g, ')').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');

    var after = analyzeSlop(outText);
    var wCount = countWords(outText);
    var delta = wCount - baseWords;
    var deltaPct = baseWords > 0 ? Math.round((delta / baseWords) * 100) : 0;

    var clicheCount = 0;
    var selfHelpCount = 0;
    for (var di = 0; di < after.detectors.length; di++) {
      if (after.detectors[di].id === 'cliche') clicheCount = after.detectors[di].count;
      if (after.detectors[di].id === 'selfhelp') selfHelpCount = after.detectors[di].count;
    }

    return {
      text: outText,
      level: lvl,
      seed: sNum,
      words: wCount,
      baseWords: baseWords,
      wordDelta: delta,
      wordDeltaPct: deltaPct,
      slopBefore: baseAnalysis.score,
      slopAfter: after.score,
      slopDelta: after.score - baseAnalysis.score,
      verdictAfter: after.verdict,
      emDashes: (outText.match(/\u2014/g) || []).length,
      cliches: clicheCount,
      selfHelp: selfHelpCount
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  Clipboard & Command Queueing (Voice-Lock safe)                            */
  /* -------------------------------------------------------------------------- */
  function legacyCopy(text) {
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

  function copyText(text, cb) {
    function done(ok) { if (typeof cb === 'function') cb(!!ok); }
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        global.navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(legacyCopy(text)); });
        return;
      }
    } catch (e) { /* fall back */ }
    done(legacyCopy(text));
  }

  function showToast(msg, isError) {
    if (!doc || !doc.body) return;
    var el = doc.getElementById(TOAST_ID);
    if (!el) {
      el = doc.createElement('div');
      el.id = TOAST_ID;
      el.className = 'wml-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      doc.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.classList.toggle('is-error', !!isError);
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      el.classList.remove('is-visible');
      state.toastTimer = null;
    }, isError ? 3400 : 2500);
  }

  function fallbackQueueAdd(cmd) {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(FALLBACK_QUEUE_KEY) : null;
      var q = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(q)) q = [];
      var now = new Date().toISOString();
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
      if (global.localStorage) global.localStorage.setItem(FALLBACK_QUEUE_KEY, JSON.stringify(q));
      return true;
    } catch (e) {
      return false;
    }
  }

  function queueDraftCommand(label, draftText, requestedAction) {
    var p = state.activePara;
    var pid = state.activePid || (p ? p.p_id : '');
    if (!pid) {
      showToast('No active paragraph selected.', true);
      return false;
    }
    var locked = isVoiceLocked(p);
    var allowed = allowedActionsFor(p);
    var action = allowed.indexOf(requestedAction) >= 0 ? requestedAction : defaultActionFor(p);
    var section = p ? String(p.section || '') : '';
    var srcExcerpt = String(state.activeText || paraTextFromObj(p) || '').slice(0, 600);
    var commandText = '[' + label + ' · PREVIEW DRAFT]\n' + String(draftText || '').trim();

    var cmd = {
      id: genCmdId(),
      target_type: 'PARA',
      section: section,
      p_id: pid,
      p_hash: hashOf(pid),
      l_id: '',
      l_hash: '',
      voice_locked: locked,
      action: action,
      command_text: commandText,
      target_excerpt: srcExcerpt
    };

    var queuedVia = '';
    if (global.CloudSync && typeof global.CloudSync.addUserCommand === 'function') {
      try {
        global.CloudSync.addUserCommand(cmd);
        queuedVia = 'CloudSync';
      } catch (e) { /* fall through */ }
    }
    if (!queuedVia && global.CommandDock && typeof global.CommandDock.queueCommand === 'function') {
      try {
        global.CommandDock.queueCommand(commandText, {
          target_type: 'PARA',
          section: section,
          p_id: pid,
          p_hash: hashOf(pid),
          voice_locked: locked,
          excerpt: srcExcerpt
        });
        queuedVia = 'CommandDock';
      } catch (e2) { /* fall through */ }
    }
    if (!queuedVia) {
      fallbackQueueAdd(cmd);
      queuedVia = 'local';
    }

    showToast('Queued ' + action + ' on ' + pid + (locked ? ' (Voice-Lock safe)' : '') + ' via ' + queuedVia);
    return true;
  }

  /* -------------------------------------------------------------------------- */
  /*  Scoped CSS (inherits obsidian / parchment / midnight tokens)              */
  /* -------------------------------------------------------------------------- */
  function injectStyles() {
    if (!doc || doc.getElementById(STYLE_ID)) return;
    var css = [
      '/* Work Mode Lab — scoped inside #work-mode */',
      '#work-mode .wml-mini-slop {',
      '  display: inline-flex; align-items: center; gap: 3px;',
      '  padding: 1px 6px; border-radius: 999px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; font-weight: 700; font-variant-numeric: tabular-nums;',
      '  line-height: 1.45; letter-spacing: 0.02em;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: transparent; cursor: pointer;',
      '  opacity: 0.72; transition: opacity 140ms ease, transform 130ms ease, background 140ms ease;',
      '}',
      '#work-mode .wm-para:hover .wml-mini-slop,',
      '#work-mode .wm-para.is-active .wml-mini-slop,',
      '#work-mode .wm-group:hover .wml-mini-slop,',
      '#work-mode .wm-group.is-active-group .wml-mini-slop,',
      '#work-mode .wml-mini-slop:hover { opacity: 1; }',
      '#work-mode .wml-mini-slop:hover { transform: translateY(-1px); }',
      '#work-mode .wml-mini-slop[data-tier="raw"] {',
      '  color: var(--accent-mint, #52c79a);',
      '  border-color: color-mix(in srgb, var(--accent-mint, #52c79a) 28%, transparent);',
      '  background: color-mix(in srgb, var(--accent-mint, #52c79a) 8%, transparent);',
      '}',
      '#work-mode .wml-mini-slop[data-tier="clean"] {',
      '  color: var(--accent-cyan, #67c5e8);',
      '  border-color: color-mix(in srgb, var(--accent-cyan, #67c5e8) 32%, transparent);',
      '  background: color-mix(in srgb, var(--accent-cyan, #67c5e8) 9%, transparent);',
      '}',
      '#work-mode .wml-mini-slop[data-tier="alert"] {',
      '  color: var(--accent-gold, #d4af6a);',
      '  border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 44%, transparent);',
      '  background: color-mix(in srgb, var(--accent-gold, #d4af6a) 13%, transparent);',
      '}',
      '#work-mode .wml-mini-slop[data-tier="heavy"] {',
      '  color: var(--accent-rose, #e07a5f);',
      '  border-color: color-mix(in srgb, var(--accent-rose, #e07a5f) 52%, transparent);',
      '  background: color-mix(in srgb, var(--accent-rose, #e07a5f) 16%, transparent);',
      '}',
      '#work-mode .wml-para-btn {',
      '  appearance: none; display: inline-flex; align-items: center; gap: 4px;',
      '  padding: 3px 8px; border-radius: 6px;',
      '  border: 1px solid color-mix(in srgb, var(--accent-gold, #d4af6a) 38%, transparent);',
      '  background: var(--bg-card, rgba(20,20,25,0.82));',
      '  color: var(--accent-gold, #d4af6a);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 10.5px; font-weight: 700; line-height: 1.4; cursor: pointer;',
      '  white-space: nowrap; transition: background 140ms ease, color 140ms ease, transform 130ms ease;',
      '}',
      '#work-mode .wml-para-btn:hover { background: var(--accent-gold, #d4af6a); color: var(--ink-on-accent, #09090b); transform: translateY(-1px); }',
      '#work-mode .wml-para-btn.is-stream {',
      '  border-color: color-mix(in srgb, var(--accent-ember, #e07a5f) 48%, transparent);',
      '  color: var(--accent-ember, #e07a5f);',
      '}',
      '#work-mode .wml-para-btn.is-stream:hover { background: var(--accent-ember, #e07a5f); color: #fff; }',
      '',
      '/* Right-rail Lab Card */',
      '#work-mode .wml-radar-card {',
      '  display: flex; flex-direction: column; gap: 9px;',
      '  padding: 11px 12px 12px; border-radius: 13px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: var(--bg-card, rgba(23,23,29,0.82));',
      '  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ink-primary, #f5f1e8) 8%, transparent);',
      '}',
      '#work-mode .wml-card-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '}',
      '#work-mode .wml-card-title {',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 10.5px; font-weight: 700; letter-spacing: 0.09em; text-transform: uppercase;',
      '  color: var(--ink-secondary, #a8a29e);',
      '}',
      '#work-mode .wml-verdict {',
      '  padding: 2px 7px; border-radius: 999px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;',
      '  border: 1px solid currentColor; white-space: nowrap;',
      '}',
      '#work-mode .wml-verdict[data-tier="raw"] { color: var(--accent-mint, #52c79a); background: color-mix(in srgb, var(--accent-mint, #52c79a) 12%, transparent); }',
      '#work-mode .wml-verdict[data-tier="clean"] { color: var(--accent-cyan, #67c5e8); background: color-mix(in srgb, var(--accent-cyan, #67c5e8) 12%, transparent); }',
      '#work-mode .wml-verdict[data-tier="alert"] { color: var(--accent-gold, #d4af6a); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 14%, transparent); }',
      '#work-mode .wml-verdict[data-tier="heavy"] { color: var(--accent-rose, #e07a5f); background: color-mix(in srgb, var(--accent-rose, #e07a5f) 16%, transparent); }',
      '',
      '/* Gauge + action hero row */',
      '#work-mode .wml-hero {',
      '  display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 11px; align-items: center;',
      '}',
      '#work-mode .wml-gauge {',
      '  position: relative; width: 74px; height: 74px; flex-shrink: 0;',
      '}',
      '#work-mode .wml-gauge svg { width: 74px; height: 74px; transform: rotate(-90deg); display: block; }',
      '#work-mode .wml-gauge-bg { fill: none; stroke: color-mix(in srgb, var(--ink-primary, #f5f1e8) 12%, transparent); stroke-width: 6.5; }',
      '#work-mode .wml-gauge-fg { fill: none; stroke-width: 6.5; stroke-linecap: round; transition: stroke-dashoffset 280ms ease, stroke 200ms ease; }',
      '#work-mode .wml-gauge-center {',
      '  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;',
      '}',
      '#work-mode .wml-gauge-pct {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 16px; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums;',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '#work-mode .wml-gauge-lbl {',
      '  margin-top: 2px; font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 7.5px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase;',
      '  color: var(--ink-muted, #706b65);',
      '}',
      '#work-mode .wml-hero-meta { display: flex; flex-direction: column; gap: 6px; min-width: 0; }',
      '#work-mode .wml-hero-stats {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; font-variant-numeric: tabular-nums; color: var(--ink-muted, #a69f96);',
      '  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;',
      '}',
      '#work-mode .wml-cta-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }',
      '#work-mode .wml-cta {',
      '  appearance: none; height: 32px; padding: 0 8px; border-radius: 8px;',
      '  display: inline-flex; align-items: center; justify-content: center; gap: 5px;',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 11px; font-weight: 700; letter-spacing: 0.01em;',
      '  cursor: pointer; white-space: nowrap; transition: transform 130ms ease, filter 140ms ease, box-shadow 140ms ease;',
      '}',
      '#work-mode .wml-cta:hover { transform: translateY(-1px); filter: brightness(1.06); }',
      '#work-mode .wml-cta-variety {',
      '  border: 1px solid color-mix(in srgb, var(--accent-gold, #d4af6a) 55%, transparent);',
      '  background: linear-gradient(180deg, color-mix(in srgb, var(--accent-gold, #d4af6a) 26%, transparent), color-mix(in srgb, var(--accent-gold, #d4af6a) 12%, transparent));',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '#work-mode .wml-cta-stream {',
      '  border: 1px solid color-mix(in srgb, var(--accent-ember, #e07a5f) 62%, transparent);',
      '  background: linear-gradient(180deg, color-mix(in srgb, var(--accent-ember, #e07a5f) 34%, transparent), color-mix(in srgb, var(--accent-ember, #e07a5f) 16%, transparent));',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '',
      '/* Breakdown mini-bars */',
      '#work-mode .wml-sec-toggle {',
      '  appearance: none; background: transparent; border: 0; padding: 2px 0; cursor: pointer;',
      '  display: flex; align-items: center; justify-content: space-between; width: 100%;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;',
      '  color: var(--ink-muted, #a69f96);',
      '}',
      '#work-mode .wml-sec-toggle:hover { color: var(--ink-primary, #f5f1e8); }',
      '#work-mode .wml-bars { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 8px; }',
      '#work-mode .wml-bar-item {',
      '  display: flex; flex-direction: column; gap: 2px; cursor: pointer;',
      '  padding: 2px 3px; border-radius: 5px; border: 1px solid transparent; background: transparent; text-align: left;',
      '  transition: background 120ms ease, border-color 120ms ease;',
      '}',
      '#work-mode .wml-bar-item:hover { background: color-mix(in srgb, var(--ink-primary, #f5f1e8) 5%, transparent); }',
      '#work-mode .wml-bar-item.is-active { border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 55%, transparent); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 10%, transparent); }',
      '#work-mode .wml-bar-top {',
      '  display: flex; justify-content: space-between; align-items: baseline; gap: 4px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 8.5px; font-variant-numeric: tabular-nums; color: var(--ink-secondary, #a8a29e);',
      '}',
      '#work-mode .wml-bar-track {',
      '  height: 4px; border-radius: 999px; overflow: hidden;',
      '  background: color-mix(in srgb, var(--ink-primary, #f5f1e8) 10%, transparent);',
      '}',
      '#work-mode .wml-bar-fill { height: 100%; border-radius: 999px; transition: width 240ms ease; }',
      '',
      '/* Flagged phrase chips + highlighted preview */',
      '#work-mode .wml-flags { display: flex; flex-wrap: wrap; gap: 4px; }',
      '#work-mode .wml-flag-chip {',
      '  appearance: none; border-radius: 5px; padding: 1px 6px; cursor: pointer;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px; font-weight: 600; line-height: 1.45;',
      '  border: 1px solid color-mix(in srgb, var(--accent-rose, #e07a5f) 40%, transparent);',
      '  background: color-mix(in srgb, var(--accent-rose, #e07a5f) 11%, transparent);',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '#work-mode .wml-flag-chip[data-cat="cliche"], #work-mode .wml-hl-cliche { border-color: color-mix(in srgb, var(--accent-rose, #e07a5f) 60%, transparent); background: color-mix(in srgb, var(--accent-rose, #e07a5f) 24%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="selfhelp"], #work-mode .wml-hl-selfhelp { border-color: color-mix(in srgb, var(--accent-ember, #e07a5f) 65%, transparent); background: color-mix(in srgb, var(--accent-ember, #e07a5f) 26%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="punct"], #work-mode .wml-hl-punct { border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 60%, transparent); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 26%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="hedge"], #work-mode .wml-hl-hedge { border-color: color-mix(in srgb, var(--accent-cyan, #67c5e8) 55%, transparent); background: color-mix(in srgb, var(--accent-cyan, #67c5e8) 20%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="symmetry"], #work-mode .wml-hl-symmetry { border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 55%, transparent); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 20%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="nominal"], #work-mode .wml-hl-nominal { border-color: color-mix(in srgb, var(--ink-secondary, #a8a29e) 50%, transparent); background: color-mix(in srgb, var(--ink-secondary, #a8a29e) 18%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="filler"], #work-mode .wml-hl-filler { border-color: color-mix(in srgb, var(--accent-mint, #52c79a) 45%, transparent); background: color-mix(in srgb, var(--accent-mint, #52c79a) 16%, transparent); }',
      '#work-mode .wml-flag-chip.is-active { box-shadow: 0 0 0 1.5px var(--accent-gold, #d4af6a); }',
      '#work-mode .wml-preview {',
      '  max-height: 120px; overflow-y: auto; padding: 8px 9px; border-radius: 9px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.14));',
      '  background: var(--bg-input, rgba(12,12,15,0.72));',
      '  font-family: var(--font-serif, "Newsreader", Georgia, serif);',
      '  font-size: 12.5px; line-height: 1.52; color: var(--ink-prose, #e9e3d5);',
      '}',
      '#work-mode .wml-hl {',
      '  color: var(--ink-primary, #f5f1e8); border-radius: 3px; padding: 0 2px;',
      '  border-bottom: 1.5px solid transparent; transition: opacity 150ms ease;',
      '}',
      '#work-mode .wml-hl.is-dim { opacity: 0.25; }',
      '#work-mode .wml-clean-note {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; color: var(--accent-mint, #52c79a); padding: 2px 0;',
      '}',
      '#work-mode .wml-muted { color: var(--ink-muted, #706b65); font-size: 11px; }',
      '',
      '/* Inline Variant Forge / Raw Stream Drawer inside #work-mode */',
      '#work-mode .wml-drawer-wrap {',
      '  position: absolute; inset: 0; z-index: 60;',
      '  display: none; align-items: stretch; justify-content: center;',
      '  background: rgba(5, 6, 10, 0.64);',
      '  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);',
      '  padding: 20px;',
      '}',
      '#work-mode .wml-drawer-wrap.is-open { display: flex; animation: wmlIn 160ms ease both; }',
      '@keyframes wmlIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }',
      '#work-mode .wml-drawer {',
      '  width: min(1060px, 100%); max-height: 100%; display: flex; flex-direction: column;',
      '  border-radius: 16px; overflow: hidden;',
      '  border: 1px solid color-mix(in srgb, var(--accent-gold, #d4af6a) 34%, transparent);',
      '  background: var(--bg-panel-elevated, rgba(24,24,30,0.96));',
      '  box-shadow: 0 28px 80px rgba(0,0,0,0.62), inset 0 1px 0 color-mix(in srgb, var(--ink-primary, #f5f1e8) 12%, transparent);',
      '}',
      '#work-mode .wml-drawer-head {',
      '  flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 10px;',
      '  padding: 13px 16px; border-bottom: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: color-mix(in srgb, var(--bg-card, rgba(20,20,25,0.9)) 92%, transparent);',
      '}',
      '#work-mode .wml-mode-tabs {',
      '  display: inline-flex; padding: 3px; gap: 3px; border-radius: 10px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: var(--bg-input, rgba(12,12,15,0.88));',
      '}',
      '#work-mode .wml-mode-tab {',
      '  appearance: none; border: 0; background: transparent; cursor: pointer;',
      '  padding: 6px 12px; border-radius: 7px;',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 12px; font-weight: 700; color: var(--ink-secondary, #a8a29e);',
      '  white-space: nowrap; transition: background 140ms ease, color 140ms ease;',
      '}',
      '#work-mode .wml-mode-tab.is-active { background: color-mix(in srgb, var(--accent-gold, #d4af6a) 22%, transparent); color: var(--accent-gold, #d4af6a); }',
      '#work-mode .wml-mode-tab[data-mode="stream"].is-active { background: color-mix(in srgb, var(--accent-ember, #e07a5f) 24%, transparent); color: var(--accent-ember, #e07a5f); }',
      '#work-mode .wml-safety-pill {',
      '  display: inline-flex; align-items: center; gap: 5px;',
      '  padding: 3px 9px; border-radius: 999px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;',
      '  color: var(--accent-gold, #d4af6a);',
      '  border: 1px solid color-mix(in srgb, var(--accent-gold, #d4af6a) 46%, transparent);',
      '  background: color-mix(in srgb, var(--accent-gold, #d4af6a) 13%, transparent);',
      '}',
      '#work-mode .wml-target-pill {',
      '  padding: 3px 8px; border-radius: 6px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; font-weight: 600; color: var(--ink-secondary, #a8a29e);',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '}',
      '#work-mode .wml-drawer-close {',
      '  margin-left: auto; appearance: none; width: 32px; height: 32px; border-radius: 8px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.2));',
      '  background: transparent; color: var(--ink-secondary, #a8a29e);',
      '  font-size: 18px; line-height: 1; cursor: pointer;',
      '}',
      '#work-mode .wml-drawer-close:hover { color: var(--ink-primary, #f5f1e8); border-color: var(--accent-gold, #d4af6a); }',
      '#work-mode .wml-drawer-toolbar {',
      '  flex: 0 0 auto; display: flex; align-items: center; flex-wrap: wrap; gap: 8px;',
      '  padding: 10px 16px; border-bottom: 1px solid var(--border-subtle, rgba(212,175,106,0.12));',
      '}',
      '#work-mode .wml-tb-btn {',
      '  appearance: none; height: 30px; padding: 0 11px; border-radius: 8px; cursor: pointer;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.26));',
      '  background: var(--bg-card, rgba(20,20,25,0.82));',
      '  color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 11.5px; font-weight: 700; white-space: nowrap;',
      '  transition: border-color 140ms ease, transform 120ms ease;',
      '}',
      '#work-mode .wml-tb-btn:hover { border-color: var(--accent-gold, #d4af6a); transform: translateY(-1px); }',
      '#work-mode .wml-tb-select {',
      '  height: 30px; padding: 0 9px; border-radius: 8px; cursor: pointer;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.26));',
      '  background: var(--bg-input, rgba(12,12,15,0.88)); color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace); font-size: 10.5px; font-weight: 600;',
      '}',
      '#work-mode .wml-dial { display: inline-flex; gap: 3px; padding: 2px; border-radius: 8px; border: 1px solid var(--border-subtle, rgba(212,175,106,0.2)); background: var(--bg-input, rgba(12,12,15,0.8)); }',
      '#work-mode .wml-dial-btn {',
      '  appearance: none; border: 0; background: transparent; cursor: pointer;',
      '  padding: 4px 10px; border-radius: 6px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace); font-size: 10px; font-weight: 700;',
      '  color: var(--ink-secondary, #a8a29e); transition: background 130ms ease, color 130ms ease;',
      '}',
      '#work-mode .wml-dial-btn.is-active { background: color-mix(in srgb, var(--accent-ember, #e07a5f) 28%, transparent); color: var(--accent-ember, #e07a5f); }',
      '#work-mode .wml-tb-label {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-muted, #a69f96);',
      '}',
      '#work-mode .wml-drawer-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 14px 16px 20px; }',
      '#work-mode .wml-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }',
      '@media (max-width: 820px) { #work-mode .wml-grid { grid-template-columns: 1fr; } }',
      '#work-mode .wml-vcard {',
      '  display: flex; flex-direction: column; gap: 8px; padding: 13px 14px; border-radius: 12px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.18));',
      '  background: var(--bg-card, rgba(20,20,25,0.82));',
      '  transition: border-color 140ms ease, transform 140ms ease;',
      '}',
      '#work-mode .wml-vcard:hover { border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 45%, transparent); }',
      '#work-mode .wml-vcard-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }',
      '#work-mode .wml-vcard-title {',
      '  font-family: var(--font-display, "Fraunces", Georgia, serif);',
      '  font-size: 16px; font-weight: 600; color: var(--ink-primary, #f5f1e8);',
      '}',
      '#work-mode .wml-vcard-tag {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 8.5px; font-weight: 700; letter-spacing: 0.06em; color: var(--accent-gold, #d4af6a);',
      '}',
      '#work-mode .wml-vcard-metrics { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }',
      '#work-mode .wml-metric-pill {',
      '  padding: 2px 7px; border-radius: 999px;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; font-weight: 700; font-variant-numeric: tabular-nums;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.2)); color: var(--ink-secondary, #a8a29e);',
      '}',
      '#work-mode .wml-metric-pill.is-drop { color: var(--accent-mint, #52c79a); border-color: color-mix(in srgb, var(--accent-mint, #52c79a) 42%, transparent); background: color-mix(in srgb, var(--accent-mint, #52c79a) 10%, transparent); }',
      '#work-mode .wml-metric-pill.is-warn { color: var(--accent-rose, #e07a5f); border-color: color-mix(in srgb, var(--accent-rose, #e07a5f) 42%, transparent); }',
      '#work-mode .wml-vcard-prose {',
      '  margin: 0; white-space: pre-wrap; user-select: text;',
      '  font-family: var(--font-serif, "Newsreader", Georgia, serif);',
      '  font-size: 15px; line-height: 1.62; color: var(--ink-prose, #e9e3d5);',
      '  flex: 1 1 auto;',
      '}',
      '#work-mode .wml-vcard-desc { font-size: 11px; color: var(--ink-muted, #a69f96); margin: 0; }',
      '#work-mode .wml-vcard-actions { display: flex; gap: 7px; align-items: center; padding-top: 4px; }',
      '#work-mode .wml-act-btn {',
      '  appearance: none; height: 29px; padding: 0 11px; border-radius: 7px; cursor: pointer;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.26));',
      '  background: transparent; color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif); font-size: 11px; font-weight: 700;',
      '  transition: background 130ms ease, border-color 130ms ease;',
      '}',
      '#work-mode .wml-act-btn:hover { border-color: var(--accent-gold, #d4af6a); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 12%, transparent); }',
      '#work-mode .wml-act-btn.is-primary {',
      '  border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 55%, transparent);',
      '  background: color-mix(in srgb, var(--accent-gold, #d4af6a) 18%, transparent);',
      '  color: var(--accent-gold, #d4af6a);',
      '}',
      '#work-mode .wml-act-btn.is-fire {',
      '  border-color: color-mix(in srgb, var(--accent-ember, #e07a5f) 60%, transparent);',
      '  background: color-mix(in srgb, var(--accent-ember, #e07a5f) 22%, transparent);',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '',
      '/* Raw Stream Hero */',
      '#work-mode .wml-stream-card {',
      '  display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px;',
      '  border: 1px solid color-mix(in srgb, var(--accent-ember, #e07a5f) 45%, transparent);',
      '  border-left: 4px solid var(--accent-ember, #e07a5f);',
      '  background: var(--bg-card, rgba(20,20,25,0.88));',
      '}',
      '#work-mode .wml-stream-prose {',
      '  margin: 0; white-space: pre-wrap; user-select: text;',
      '  font-family: var(--font-serif, "Newsreader", Georgia, serif);',
      '  font-size: clamp(17px, 1.55vw, 22px); line-height: 1.66; color: var(--ink-primary, #f5f1e8);',
      '}',
      '#work-mode .wml-stream-badges { display: flex; flex-wrap: wrap; gap: 6px; }',
      '',
      '/* Parchment contrast lock */',
      'html[data-theme="parchment"] #work-mode .wml-drawer-wrap { background: rgba(40,32,22,0.45); }',
      'html[data-theme="parchment"] #work-mode .wml-drawer { background: #fbf7ef; box-shadow: 0 24px 64px rgba(28,25,23,0.22); }',
      'html[data-theme="parchment"] #work-mode .wml-cta-variety, html[data-theme="parchment"] #work-mode .wml-cta-stream { color: #1a1612; }',
      'html[data-theme="parchment"] #work-mode .wml-flag-chip, html[data-theme="parchment"] #work-mode .wml-hl { color: #1a1612; }',
      '',
      '/* Lab toast */',
      '.wml-toast {',
      '  position: fixed; left: 50%; bottom: 68px; z-index: 99998;',
      '  transform: translate(-50%, 8px); opacity: 0; pointer-events: none;',
      '  padding: 8px 14px; border-radius: 10px;',
      '  border: 1px solid color-mix(in srgb, var(--accent-gold, #d4af6a) 50%, transparent);',
      '  background: var(--bg-panel-elevated, rgba(18,21,29,0.95));',
      '  color: var(--ink-primary, #f5f1e8);',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 12px; font-weight: 600;',
      '  box-shadow: 0 12px 32px rgba(0,0,0,0.45);',
      '  transition: opacity 160ms ease, transform 160ms ease;',
      '}',
      '.wml-toast.is-visible { opacity: 1; transform: translate(-50%, 0); }',
      '.wml-toast.is-error { border-color: var(--accent-rose, #e07a5f); }'
    ].join('\n');
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    (doc.head || doc.documentElement).appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /*  Reading active target from live Work Mode DOM + window.BOOK_GRAPH         */
  /* -------------------------------------------------------------------------- */
  function readActiveFromDom() {
    var wm = state.wmRoot || (doc && doc.getElementById('work-mode'));
    if (!wm) return null;

    var pid = '';
    var lid = '';
    var activeParaEl = wm.querySelector('.wm-para.is-active');
    if (activeParaEl) {
      pid = activeParaEl.getAttribute('data-pid') || '';
    }
    if (!pid) {
      var activeLineEl = wm.querySelector('.wm-line.is-active');
      if (activeLineEl) {
        pid = activeLineEl.getAttribute('data-pid') || '';
        lid = activeLineEl.getAttribute('data-lid') || '';
      }
    }
    if (!pid) {
      var targetCard = wm.querySelector('#wm-target-card .wm-chip-id');
      if (targetCard) pid = String(targetCard.textContent || '').trim();
    }

    var p = findPara(pid);
    var text = paraTextFromObj(p);
    if (!text && activeParaEl) {
      var pt = activeParaEl.querySelector('.wm-para-text');
      if (pt) text = normalizeSpace(pt.textContent);
    }
    if (!text) {
      var g = wm.querySelector('.wm-group.is-active-group');
      if (g) {
        var lines = g.querySelectorAll('.wm-line-text');
        var buf = [];
        for (var i = 0; i < lines.length; i++) buf.push(normalizeSpace(lines[i].textContent));
        text = buf.join(' ');
      }
    }
    return { pid: pid, lid: lid, para: p, text: text };
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Injection: Reader Slop Badges + Active Para Action Buttons            */
  /* -------------------------------------------------------------------------- */
  function decorateReader() {
    var wm = state.wmRoot;
    if (!wm) return;
    var reader = wm.querySelector('#wm-reader');
    if (!reader) return;

    var paras = reader.querySelectorAll('.wm-para');
    for (var i = 0; i < paras.length; i++) {
      var el = paras[i];
      var pid = el.getAttribute('data-pid') || '';
      var meta = el.querySelector('.wm-para-meta');
      if (meta && !meta.querySelector('.wml-mini-slop')) {
        var pObj = findPara(pid);
        var txt = paraTextFromObj(pObj);
        if (!txt) {
          var pTextEl = el.querySelector('.wm-para-text');
          txt = pTextEl ? normalizeSpace(pTextEl.textContent) : '';
        }
        var analysis = pObj ? cachedSlopForPara(pObj) : analyzeSlop(txt);
        var v = verdictForScore(analysis.score);
        var badge = doc.createElement('button');
        badge.type = 'button';
        badge.className = 'wml-mini-slop';
        badge.setAttribute('data-tier', v.key);
        badge.setAttribute('data-wml-pid', pid);
        badge.title = 'AI Slop Radar: ' + analysis.score + '% (' + v.label + ') — click to inspect';
        badge.textContent = analysis.score + '%';
        var acts = meta.querySelector('.wm-para-actions');
        if (acts) meta.insertBefore(badge, acts);
        else meta.appendChild(badge);
      }

      var actionBar = el.querySelector('.wm-para-actions');
      if (actionBar && !actionBar.querySelector('.wml-para-btn')) {
        var vBtn = doc.createElement('button');
        vBtn.type = 'button';
        vBtn.className = 'wml-para-btn is-variety';
        vBtn.setAttribute('data-wml-open', 'variety');
        vBtn.setAttribute('data-wml-pid', pid);
        vBtn.title = 'Create 6 distinct offline varieties of this paragraph (preview only)';
        vBtn.textContent = '\u26A1 New Variety';

        var sBtn = doc.createElement('button');
        sBtn.type = 'button';
        sBtn.className = 'wml-para-btn is-stream';
        sBtn.setAttribute('data-wml-open', 'stream');
        sBtn.setAttribute('data-wml-pid', pid);
        sBtn.title = 'Uncensored stream of consciousness draft (preview only)';
        sBtn.textContent = '\uD83D\uDD25 Raw Stream';

        actionBar.appendChild(vBtn);
        actionBar.appendChild(sBtn);
      }
    }

    // Line-view group headers
    var groups = reader.querySelectorAll('.wm-group');
    for (var gi = 0; gi < groups.length; gi++) {
      var grp = groups[gi];
      var gpid = grp.getAttribute('data-pid') || '';
      var ghead = grp.querySelector('.wm-group-head');
      if (ghead && !ghead.querySelector('.wml-mini-slop')) {
        var gp = findPara(gpid);
        var ga = gp ? cachedSlopForPara(gp) : null;
        if (ga) {
          var gv = verdictForScore(ga.score);
          var gbadge = doc.createElement('button');
          gbadge.type = 'button';
          gbadge.className = 'wml-mini-slop';
          gbadge.setAttribute('data-tier', gv.key);
          gbadge.setAttribute('data-wml-pid', gpid);
          gbadge.title = 'AI Slop Radar: ' + ga.score + '% (' + gv.label + ')';
          gbadge.textContent = ga.score + '%';
          var gbtn = ghead.querySelector('.wm-mini-btn');
          if (gbtn) ghead.insertBefore(gbadge, gbtn);
          else ghead.appendChild(gbadge);
        }
      }
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Injection: Right Rail Slop Radar + Action Card                        */
  /* -------------------------------------------------------------------------- */
  function ensureRailCard() {
    var wm = state.wmRoot;
    if (!wm) return null;
    var existing = wm.querySelector('#' + RAIL_CARD_ID);
    if (existing) return existing;
    var composePanel = wm.querySelector('.wm-rail-panel[data-rail-panel="compose"]');
    if (!composePanel) return null;
    var card = doc.createElement('section');
    card.id = RAIL_CARD_ID;
    card.className = 'wml-radar-card';
    card.setAttribute('aria-label', 'AI Slop Radar and Variety Forge');
    var cmdCard = composePanel.querySelector('.wm-cmd-card');
    if (cmdCard) composePanel.insertBefore(card, cmdCard);
    else composePanel.appendChild(card);

    card.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var openBtn = t.closest('[data-wml-open]');
      if (openBtn) {
        e.stopPropagation();
        open(openBtn.getAttribute('data-wml-open'));
        return;
      }
      var barBtn = t.closest('[data-wml-cat]');
      if (barBtn) {
        var cat = barBtn.getAttribute('data-wml-cat') || '';
        state.activeCatFilter = state.activeCatFilter === cat ? '' : cat;
        renderRailCard();
        return;
      }
      var tog = t.closest('[data-wml-toggle]');
      if (tog) {
        var kind = tog.getAttribute('data-wml-toggle');
        if (kind === 'bars') state.barsExpanded = !state.barsExpanded;
        if (kind === 'preview') state.previewExpanded = !state.previewExpanded;
        renderRailCard();
      }
    });
    return card;
  }

  function renderRailCard() {
    var card = ensureRailCard();
    if (!card) return;
    var a = state.lastAnalysis || analyzeSlop(state.activeText);
    var v = verdictForScore(a.score);
    var r = 30;
    var circ = 2 * Math.PI * r;
    var dashOffset = circ * (1 - clamp(a.score, 0, 100) / 100);
    var strokeColor = 'var(' + v.colorVar + ', #d4af6a)';

    var barsHtml = '';
    if (state.barsExpanded) {
      barsHtml = '<div class="wml-bars">';
      for (var i = 0; i < a.detectors.length; i++) {
        var d = a.detectors[i];
        var pct = d.maxPoints > 0 ? Math.round((d.score / d.maxPoints) * 100) : 0;
        var bCol = pct >= 60 ? 'var(--accent-rose, #e07a5f)' : (pct >= 28 ? 'var(--accent-gold, #d4af6a)' : (pct > 0 ? 'var(--accent-cyan, #67c5e8)' : 'var(--accent-mint, #52c79a)'));
        var isAct = state.activeCatFilter === d.id;
        barsHtml += '<button type="button" class="wml-bar-item' + (isAct ? ' is-active' : '') + '" data-wml-cat="' + esc(d.id) + '" title="' + esc(d.label + ': ' + d.score + '/' + d.maxPoints + ' pts (' + d.detail + ')') + '">' +
          '<span class="wml-bar-top"><span>' + esc(d.shortLabel) + '</span><span>' + esc(d.score) + '</span></span>' +
          '<span class="wml-bar-track"><span class="wml-bar-fill" style="width:' + Math.max(pct, d.score > 0 ? 8 : 0) + '%;background:' + bCol + '"></span></span>' +
          '</button>';
      }
      barsHtml += '</div>';
    }

    var flagsHtml = '';
    if (a.flagged && a.flagged.length) {
      flagsHtml = '<div class="wml-flags">';
      var maxChips = Math.min(a.flagged.length, 10);
      for (var fi = 0; fi < maxChips; fi++) {
        var fl = a.flagged[fi];
        var fAct = state.activeCatFilter === fl.cat;
        flagsHtml += '<button type="button" class="wml-flag-chip' + (fAct ? ' is-active' : '') + '" data-cat="' + esc(fl.cat) + '" data-wml-cat="' + esc(fl.cat) + '" title="Filter preview by ' + esc(fl.cat) + '">' + esc(fl.text.length > 26 ? fl.text.slice(0, 24) + ELLIPSIS : fl.text) + '</button>';
      }
      flagsHtml += '</div>';
    } else {
      flagsHtml = '<div class="wml-clean-note">\u2713 Zero flagged AI-slop phrases in this target.</div>';
    }

    var previewHtml = state.previewExpanded
      ? '<div class="wml-preview">' + renderHighlightedPreview(a, state.activeCatFilter) + '</div>'
      : '';

    var pidLabel = state.activePid ? esc(state.activePid) : 'No target';
    var lockTag = isVoiceLocked(state.activePara) ? ' · LOCKED' : '';

    card.innerHTML =
      '<div class="wml-card-head">' +
        '<span class="wml-card-title">AI Slop Radar</span>' +
        '<span class="wml-verdict" data-tier="' + esc(v.key) + '">' + esc(v.label) + '</span>' +
      '</div>' +
      '<div class="wml-hero">' +
        '<div class="wml-gauge" aria-label="AI Slop Score ' + a.score + ' percent">' +
          '<svg viewBox="0 0 74 74" aria-hidden="true">' +
            '<circle class="wml-gauge-bg" cx="37" cy="37" r="' + r + '"></circle>' +
            '<circle class="wml-gauge-fg" cx="37" cy="37" r="' + r + '" stroke="' + strokeColor + '" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '"></circle>' +
          '</svg>' +
          '<div class="wml-gauge-center">' +
            '<span class="wml-gauge-pct" style="color:' + strokeColor + '">' + a.score + '%</span>' +
            '<span class="wml-gauge-lbl">SLOP</span>' +
          '</div>' +
        '</div>' +
        '<div class="wml-hero-meta">' +
          '<div class="wml-hero-stats">' + pidLabel + ' · ' + a.words + 'w · ' + a.sentences + ' sent' + lockTag + '</div>' +
          '<div class="wml-cta-row">' +
            '<button type="button" class="wml-cta wml-cta-variety" data-wml-open="variety" title="Open 6 distinct offline variations (preview only)">\u26A1 New Variety</button>' +
            '<button type="button" class="wml-cta wml-cta-stream" data-wml-open="stream" title="Open uncensored stream of consciousness draft (preview only)">\uD83D\uDD25 Raw Stream</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<button type="button" class="wml-sec-toggle" data-wml-toggle="bars">' +
        '<span>8 Forensic Detectors' + (state.activeCatFilter ? ' · filter: ' + esc(state.activeCatFilter) : '') + '</span>' +
        '<span>' + (state.barsExpanded ? '\u25BE' : '\u25B8') + '</span>' +
      '</button>' +
      barsHtml +
      flagsHtml +
      '<button type="button" class="wml-sec-toggle" data-wml-toggle="preview">' +
        '<span>Inline Highlighted Preview</span>' +
        '<span>' + (state.previewExpanded ? '\u25BE' : '\u25B8') + '</span>' +
      '</button>' +
      previewHtml;
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Injection: Variant Forge / Raw Stream Drawer                          */
  /* -------------------------------------------------------------------------- */
  function ensureDrawer() {
    var wm = state.wmRoot;
    if (!wm) return null;
    var wrap = wm.querySelector('#' + DRAWER_ID);
    if (wrap) return wrap;
    wrap = doc.createElement('div');
    wrap.id = DRAWER_ID;
    wrap.className = 'wml-drawer-wrap';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', 'Work Mode Lab - Variety Forge and Raw Stream');
    wm.appendChild(wrap);

    wrap.addEventListener('mousedown', function (e) {
      if (e.target === wrap) close();
    });

    wrap.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('[data-wml-close]')) { close(); return; }
      var tab = t.closest('[data-wml-mode]');
      if (tab) {
        state.drawerMode = tab.getAttribute('data-wml-mode') === 'stream' ? 'stream' : 'variety';
        renderDrawer();
        return;
      }
      var dial = t.closest('[data-wml-level]');
      if (dial) {
        state.streamLevel = clamp(Number(dial.getAttribute('data-wml-level')) || 2, 1, 3);
        state.lastStream = generateRawStream(state.activeText, state.streamLevel, state.streamSeed);
        renderDrawer();
        return;
      }
      var regen = t.closest('[data-wml-regen]');
      if (regen) {
        if (state.drawerMode === 'stream') {
          state.streamSeed += 1;
          state.lastStream = generateRawStream(state.activeText, state.streamLevel, state.streamSeed);
        } else {
          state.varietySeed += 1;
          state.lastVarieties = generateVarieties(state.activeText, state.varietySeed);
        }
        renderDrawer();
        return;
      }
      var copyAll = t.closest('[data-wml-copy-all]');
      if (copyAll) {
        var lines = [];
        for (var i = 0; i < state.lastVarieties.length; i++) {
          var v = state.lastVarieties[i];
          lines.push('## ' + v.title + ' (Slop ' + v.slopBefore + '% -> ' + v.slopAfter + '%, ' + v.words + 'w)\n' + v.text);
        }
        copyText(lines.join('\n\n'), function (ok) {
          showToast(ok ? 'Copied all 6 varieties to clipboard' : 'Clipboard copy blocked', !ok);
        });
        return;
      }
      var copyVar = t.closest('[data-wml-copy-idx]');
      if (copyVar) {
        var idx = Number(copyVar.getAttribute('data-wml-copy-idx'));
        var item = state.lastVarieties[idx];
        if (!item) return;
        copyText(item.text, function (ok) {
          if (ok) {
            copyVar.textContent = '\u2713 Copied';
            global.setTimeout(function () { copyVar.textContent = 'Copy'; }, 1200);
          } else {
            showToast('Clipboard copy blocked', true);
          }
        });
        return;
      }
      var qVar = t.closest('[data-wml-queue-idx]');
      if (qVar) {
        var qi = Number(qVar.getAttribute('data-wml-queue-idx'));
        var qItem = state.lastVarieties[qi];
        if (!qItem) return;
        var sel = wrap.querySelector('#wml-action-select');
        var act = sel ? sel.value : state.selectedAction;
        queueDraftCommand('Variety: ' + qItem.title, qItem.text, act);
        return;
      }
      if (t.closest('[data-wml-copy-stream]')) {
        if (!state.lastStream) return;
        copyText(state.lastStream.text, function (ok) {
          showToast(ok ? 'Raw Stream copied to clipboard' : 'Clipboard copy blocked', !ok);
        });
        return;
      }
      if (t.closest('[data-wml-queue-stream]')) {
        if (!state.lastStream) return;
        var selS = wrap.querySelector('#wml-action-select');
        var actS = selS ? selS.value : state.selectedAction;
        var lvlNames = { 1: 'Blunt', 2: 'Unfiltered', 3: 'Fever-Pitch' };
        queueDraftCommand('Raw Stream · ' + (lvlNames[state.streamLevel] || 'Unfiltered'), state.lastStream.text, actS);
      }
    });

    wrap.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'wml-action-select') {
        state.selectedAction = e.target.value;
      }
    });

    return wrap;
  }

  function formatWordDelta(delta, pct) {
    if (delta === 0) return '0w';
    var sign = delta > 0 ? '+' : '\u2212';
    return sign + Math.abs(delta) + 'w (' + sign + Math.abs(pct) + '%)';
  }

  function renderDrawer() {
    var wrap = ensureDrawer();
    if (!wrap) return;
    if (!state.drawerOpen) {
      wrap.classList.remove('is-open');
      return;
    }

    var p = state.activePara;
    var locked = isVoiceLocked(p);
    var allowed = allowedActionsFor(p);
    if (allowed.indexOf(state.selectedAction) < 0) {
      state.selectedAction = defaultActionFor(p);
    }

    var actionOpts = '';
    for (var ai = 0; ai < allowed.length; ai++) {
      var act = allowed[ai];
      actionOpts += '<option value="' + esc(act) + '"' + (act === state.selectedAction ? ' selected' : '') + '>' + esc(ACTION_LABELS[act] || act) + ' (' + esc(act) + ')</option>';
    }

    var base = state.lastAnalysis || analyzeSlop(state.activeText);
    var pid = state.activePid || 'N/A';
    var sec = p ? String(p.section || '') : '';
    var targetLabel = pid + (sec ? ' · ' + sec : '') + (locked ? ' · VOICE-LOCKED' : ' · UNLOCKED');

    var toolbarHtml = '';
    var bodyHtml = '';

    if (state.drawerMode === 'variety') {
      if (!state.lastVarieties || !state.lastVarieties.length) {
        state.lastVarieties = generateVarieties(state.activeText, state.varietySeed);
      }
      toolbarHtml =
        '<button type="button" class="wml-tb-btn" data-wml-regen="1">\u21BB Regenerate (Seed #' + state.varietySeed + ')</button>' +
        '<button type="button" class="wml-tb-btn" data-wml-copy-all="1">Copy All 6</button>' +
        '<span class="wml-tb-label" style="margin-left:auto;">Queue as</span>' +
        '<select id="wml-action-select" class="wml-tb-select" aria-label="Command action for queuing">' + actionOpts + '</select>';

      bodyHtml = '<div class="wml-grid">';
      for (var i = 0; i < state.lastVarieties.length; i++) {
        var v = state.lastVarieties[i];
        var dropCls = v.slopAfter <= v.slopBefore ? 'is-drop' : 'is-warn';
        var slopDeltaTxt = v.slopDelta < 0 ? ('\u2212' + Math.abs(v.slopDelta) + ' pts') : (v.slopDelta > 0 ? ('+' + v.slopDelta + ' pts') : 'same');
        bodyHtml +=
          '<article class="wml-vcard">' +
            '<div class="wml-vcard-head">' +
              '<span class="wml-vcard-title">' + (i + 1) + '. ' + esc(v.title) + '</span>' +
              '<span class="wml-vcard-tag">' + esc(v.tag) + '</span>' +
            '</div>' +
            '<p class="wml-vcard-desc">' + esc(v.desc) + '</p>' +
            '<div class="wml-vcard-metrics">' +
              '<span class="wml-metric-pill ' + dropCls + '">Slop ' + v.slopBefore + '% \u2192 ' + v.slopAfter + '% (' + slopDeltaTxt + ')</span>' +
              '<span class="wml-metric-pill">' + v.words + 'w · ' + esc(formatWordDelta(v.wordDelta, v.wordDeltaPct)) + '</span>' +
            '</div>' +
            '<p class="wml-vcard-prose">' + esc(v.text) + '</p>' +
            '<div class="wml-vcard-actions">' +
              '<button type="button" class="wml-act-btn" data-wml-copy-idx="' + i + '">Copy</button>' +
              '<button type="button" class="wml-act-btn is-primary" data-wml-queue-idx="' + i + '">Queue as Command</button>' +
            '</div>' +
          '</article>';
      }
      bodyHtml += '</div>';
    } else {
      if (!state.lastStream) {
        state.lastStream = generateRawStream(state.activeText, state.streamLevel, state.streamSeed);
      }
      var st = state.lastStream;
      var stDropCls = st.slopAfter <= st.slopBefore ? 'is-drop' : 'is-warn';
      var stDeltaTxt = st.slopDelta < 0 ? ('\u2212' + Math.abs(st.slopDelta) + ' pts') : (st.slopDelta > 0 ? ('+' + st.slopDelta + ' pts') : 'same');
      toolbarHtml =
        '<div class="wml-dial" role="group" aria-label="Rawness Dial">' +
          '<button type="button" class="wml-dial-btn' + (state.streamLevel === 1 ? ' is-active' : '') + '" data-wml-level="1">1: Blunt</button>' +
          '<button type="button" class="wml-dial-btn' + (state.streamLevel === 2 ? ' is-active' : '') + '" data-wml-level="2">2: Unfiltered</button>' +
          '<button type="button" class="wml-dial-btn' + (state.streamLevel === 3 ? ' is-active' : '') + '" data-wml-level="3">3: Fever-Pitch</button>' +
        '</div>' +
        '<button type="button" class="wml-tb-btn" data-wml-regen="1">\u21BB Regenerate (Seed #' + state.streamSeed + ')</button>' +
        '<span class="wml-tb-label" style="margin-left:auto;">Queue as</span>' +
        '<select id="wml-action-select" class="wml-tb-select" aria-label="Command action for queuing">' + actionOpts + '</select>';

      bodyHtml =
        '<article class="wml-stream-card">' +
          '<div class="wml-stream-badges">' +
            '<span class="wml-metric-pill ' + stDropCls + '">Slop ' + st.slopBefore + '% \u2192 ' + st.slopAfter + '% (' + stDeltaTxt + ')</span>' +
            '<span class="wml-metric-pill">' + st.words + 'w · ' + esc(formatWordDelta(st.wordDelta, st.wordDeltaPct)) + '</span>' +
            '<span class="wml-metric-pill is-drop">' + st.emDashes + ' em-dashes · ' + st.cliches + ' LLM clichés · ' + st.selfHelp + ' self-help</span>' +
          '</div>' +
          '<p class="wml-stream-prose">' + esc(st.text) + '</p>' +
          '<div class="wml-vcard-actions">' +
            '<button type="button" class="wml-act-btn" data-wml-copy-stream="1">Copy Raw Stream</button>' +
            '<button type="button" class="wml-act-btn is-fire" data-wml-queue-stream="1">Queue as Command</button>' +
          '</div>' +
        '</article>';
    }

    wrap.innerHTML =
      '<div class="wml-drawer">' +
        '<header class="wml-drawer-head">' +
          '<div class="wml-mode-tabs" role="tablist">' +
            '<button type="button" class="wml-mode-tab' + (state.drawerMode === 'variety' ? ' is-active' : '') + '" data-wml-mode="variety">\u26A1 Variety Forge (6)</button>' +
            '<button type="button" class="wml-mode-tab' + (state.drawerMode === 'stream' ? ' is-active' : '') + '" data-wml-mode="stream">\uD83D\uDD25 Raw Stream</button>' +
          '</div>' +
          '<span class="wml-safety-pill">PREVIEW ONLY \u00B7 ACTUAL MANUSCRIPT UNTOUCHED</span>' +
          '<span class="wml-target-pill">' + esc(targetLabel) + ' · ' + base.words + 'w · Slop ' + base.score + '%</span>' +
          '<button type="button" class="wml-drawer-close" data-wml-close="1" title="Close drawer" aria-label="Close">\u00D7</button>' +
        '</header>' +
        '<div class="wml-drawer-toolbar">' + toolbarHtml + '</div>' +
        '<div class="wml-drawer-body">' + bodyHtml + '</div>' +
      '</div>';

    wrap.classList.add('is-open');
  }

  /* -------------------------------------------------------------------------- */
  /*  Sync loop & MutationObserver attachment                                   */
  /* -------------------------------------------------------------------------- */
  function syncNow() {
    state.syncScheduled = false;
    var wm = doc.getElementById('work-mode');
    if (!wm) return;
    if (state.wmRoot !== wm) {
      state.wmRoot = wm;
      attachWmObserver(wm);
    }
    if (!wm.classList.contains('is-open')) return;

    injectStyles();
    decorateReader();

    var live = readActiveFromDom();
    if (!live || !live.pid) return;

    var changed = live.pid !== state.activePid || live.text !== state.activeText;
    state.activePid = live.pid;
    state.activeLid = live.lid || '';
    state.activePara = live.para;
    state.activeText = live.text;

    if (changed || !state.lastAnalysis) {
      state.activeCatFilter = '';
      state.lastAnalysis = live.para ? cachedSlopForPara(live.para) : analyzeSlop(live.text);
      state.lastVarieties = [];
      state.lastStream = null;
      if (state.drawerOpen) {
        state.lastVarieties = generateVarieties(state.activeText, state.varietySeed);
        state.lastStream = generateRawStream(state.activeText, state.streamLevel, state.streamSeed);
        renderDrawer();
      }
    }
    renderRailCard();
  }

  function scheduleSync() {
    if (state.syncScheduled) return;
    state.syncScheduled = true;
    if (typeof global.requestAnimationFrame === 'function') {
      global.requestAnimationFrame(syncNow);
    } else {
      global.setTimeout(syncNow, 16);
    }
  }

  function attachWmObserver(wm) {
    if (state.observer) {
      try { state.observer.disconnect(); } catch (e) { /* ignore */ }
    }
    if (typeof global.MutationObserver === 'function') {
      state.observer = new global.MutationObserver(function (muts) {
        // Ignore mutations strictly inside our own card/drawer/badges to prevent loops
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          if (!t || !t.closest) { scheduleSync(); return; }
          if (t.closest('#' + RAIL_CARD_ID) || t.closest('#' + DRAWER_ID) || (t.classList && t.classList.contains('wml-mini-slop'))) {
            continue;
          }
          scheduleSync();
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

    // Intercept clicks on our injected reader buttons & slop pills before Work Mode's reader delegate
    if (!wm.__wmlClickBound) {
      wm.__wmlClickBound = true;
      wm.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var openBtn = t.closest('#wm-reader [data-wml-open]');
        if (openBtn) {
          e.stopPropagation();
          e.preventDefault();
          var pid = openBtn.getAttribute('data-wml-pid');
          var mode = openBtn.getAttribute('data-wml-open');
          if (pid && pid !== state.activePid) {
            var p = findPara(pid);
            state.activePid = pid;
            state.activePara = p;
            state.activeText = paraTextFromObj(p);
            state.lastAnalysis = p ? cachedSlopForPara(p) : analyzeSlop(state.activeText);
            state.lastVarieties = [];
            state.lastStream = null;
            renderRailCard();
          }
          open(mode);
          return;
        }
        var badge = t.closest('#wm-reader .wml-mini-slop');
        if (badge) {
          e.stopPropagation();
          var bpid = badge.getAttribute('data-wml-pid');
          if (bpid) {
            var bp = findPara(bpid);
            if (bp) {
              state.activePid = bpid;
              state.activePara = bp;
              state.activeText = paraTextFromObj(bp);
              state.lastAnalysis = cachedSlopForPara(bp);
              state.activeCatFilter = '';
              state.barsExpanded = true;
              state.previewExpanded = true;
              renderRailCard();
            }
          }
        }
      }, true);
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Public API                                                                */
  /* -------------------------------------------------------------------------- */
  function open(mode, opts) {
    opts = opts || {};
    var wm = doc.getElementById('work-mode');
    if (wm && !wm.classList.contains('is-open') && global.WorkMode && typeof global.WorkMode.open === 'function') {
      global.WorkMode.open();
    }
    state.wmRoot = wm || state.wmRoot;
    if (state.wmRoot) {
      injectStyles();
      attachWmObserver(state.wmRoot);
    }
    if (opts.text) {
      state.activeText = String(opts.text);
      state.activePid = opts.p_id || state.activePid;
      state.activePara = opts.para || (state.activePid ? findPara(state.activePid) : state.activePara);
      state.lastAnalysis = analyzeSlop(state.activeText);
    } else if (state.wmRoot) {
      var live = readActiveFromDom();
      if (live && live.pid) {
        state.activePid = live.pid;
        state.activePara = live.para;
        state.activeText = live.text;
        state.lastAnalysis = live.para ? cachedSlopForPara(live.para) : analyzeSlop(live.text);
      }
    }
    state.drawerMode = mode === 'stream' ? 'stream' : 'variety';
    state.drawerOpen = true;
    state.lastVarieties = generateVarieties(state.activeText, state.varietySeed);
    state.lastStream = generateRawStream(state.activeText, state.streamLevel, state.streamSeed);
    renderDrawer();
    renderRailCard();
  }

  function close() {
    state.drawerOpen = false;
    var wrap = doc && doc.getElementById(DRAWER_ID);
    if (wrap) wrap.classList.remove('is-open');
  }

  function boot() {
    if (state.booted || !doc) return;
    state.booted = true;
    injectStyles();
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

  global.WorkModeLab = {
    open: open,
    close: close,
    analyzeSlop: analyzeSlop,
    generateVarieties: generateVarieties,
    generateRawStream: generateRawStream,
    getSlopScore: getSlopScore,
    version: '1.0'
  };
})(typeof window !== 'undefined' ? window : globalThis);
