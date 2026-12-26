(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WorkModeLib = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==========================================================================
   * Work Mode Library - pure, zero-dependency helpers for Work Mode.
   *
   * ES5 syntax only (var, function) so it can be inlined into the single-file
   * build and loaded as a plain browser global (WorkModeLib) or via require().
   * Nothing here touches the DOM, storage, audio, network or the input array.
   * ========================================================================== */

  var DEFAULT_CHUNK_MAX = 180;
  var DEFAULT_WPM = 172;
  var DEFAULT_RATE = 6;
  var RATE_MIN = 0.5;
  var RATE_MAX = 6;
  var DEFAULT_SEARCH_LIMIT = 8;
  var MAX_TEXT_LINE_HITS = 2;
  var EXCERPT_LEN = 90;
  var LINE_SUB_LEN = 44;
  var LONG_SENTENCE_WORDS = 32;

  var WORD_CHAR_RE = /[A-Za-z0-9_]/;
  var ALNUM_RE = /[A-Za-z0-9]/;

  /* Separators and punctuation are written as escapes so the source file stays
   * pure ASCII and never carries a literal em dash character. */
  var DOT = ' \u00B7 ';                 // middle dot separator in labels
  var ELLIPSIS = '\u2026';
  var EM_DASH = '\u2014';
  var EN_DASH = '\u2013';
  var DEFAULT_BRIEF_TITLE = 'ANTI-PHILOSOPHY ' + EM_DASH + ' User Command Brief';

  /* ==========================================================================
   * 1. Whitespace + chunking
   * ========================================================================== */

  function normalizeSpace(text) {
    if (text === undefined || text === null) return '';
    return String(text).replace(/\s+/g, ' ').trim();
  }

  // Sentence end: . ! ? or ellipsis, optionally followed by closing quotes or
  // brackets, then whitespace or end of string. Dots inside numbers (2.0) and
  // initials without a following break (B.R.) are therefore not boundaries.
  var SENTENCE_END_RE = /[.!?\u2026]+["'\u201D\u2019)\]\}\u00BB]*(?=\s|$)/g;

  function sentenceSpans(norm) {
    var spans = [];
    var re = new RegExp(SENTENCE_END_RE.source, 'g');
    var start = 0;
    var m;
    while ((m = re.exec(norm)) !== null) {
      var end = m.index + m[0].length;
      if (end > start) spans.push({ start: start, end: end });
      if (end > start) start = end;
      while (start < norm.length && /\s/.test(norm.charAt(start))) start++;
      if (re.lastIndex < start) re.lastIndex = start;
    }
    if (start < norm.length) spans.push({ start: start, end: norm.length });
    return spans;
  }

  function resolveChunkMax(maxLen) {
    var n = Number(maxLen);
    if (maxLen === undefined || maxLen === null || maxLen === '' || !isFinite(n) || n <= 0) return DEFAULT_CHUNK_MAX;
    n = Math.floor(n);
    return n < 1 ? 1 : n;
  }

  /**
   * Split text into ordered, contiguous chunks of whitespace-normalized text.
   * Sentences are packed greedily up to maxLen; a sentence longer than maxLen
   * is split at word boundaries (a single word longer than maxLen may exceed).
   * Each chunk: { text, start, end } with norm.slice(start, end) === text.
   */
  function splitChunks(text, maxLen) {
    var norm = normalizeSpace(text);
    if (!norm) return [];
    var limit = resolveChunkMax(maxLen);
    var spans = sentenceSpans(norm);
    var chunks = [];
    var curStart = -1;
    var curEnd = -1;
    var i, j, w;

    function flush() {
      if (curStart >= 0) {
        chunks.push({ text: norm.slice(curStart, curEnd), start: curStart, end: curEnd });
        curStart = -1;
        curEnd = -1;
      }
    }

    function pushLongSentence(s) {
      var sub = norm.slice(s.start, s.end);
      var words = splitWords(sub);
      var wStart = -1;
      var wEnd = -1;
      for (j = 0; j < words.length; j++) {
        w = words[j];
        var absStart = s.start + w.start;
        var absEnd = s.start + w.end;
        if (wStart < 0) {
          wStart = absStart;
          wEnd = absEnd;
        } else if (absEnd - wStart <= limit) {
          wEnd = absEnd;
        } else {
          chunks.push({ text: norm.slice(wStart, wEnd), start: wStart, end: wEnd });
          wStart = absStart;
          wEnd = absEnd;
        }
      }
      if (wStart >= 0) chunks.push({ text: norm.slice(wStart, wEnd), start: wStart, end: wEnd });
    }

    for (i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (s.end - s.start <= limit) {
        if (curStart < 0) {
          curStart = s.start;
          curEnd = s.end;
        } else if (s.end - curStart <= limit) {
          curEnd = s.end;
        } else {
          flush();
          curStart = s.start;
          curEnd = s.end;
        }
      } else {
        flush();
        pushLongSentence(s);
      }
    }
    flush();
    return chunks;
  }

  /* ==========================================================================
   * 2. Words + char-index mapping
   * ========================================================================== */

  /** Non-whitespace tokens with offsets into the exact string passed in. */
  function splitWords(text) {
    var s = text === undefined || text === null ? '' : String(text);
    var out = [];
    var re = /\S+/g;
    var m;
    while ((m = re.exec(s)) !== null) {
      out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    }
    return out;
  }

  /**
   * Index of the word being spoken at charIndex: the last word whose start is
   * <= charIndex, clamped to 0..words.length-1. Returns -1 for an empty list.
   */
  function wordAtCharIndex(words, charIndex) {
    if (!words || !words.length) return -1;
    var idx = Number(charIndex);
    if (idx !== idx) idx = 0; // NaN
    var lo = 0;
    var hi = words.length - 1;
    var ans = 0;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (Number(words[mid].start) <= idx) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  /* ==========================================================================
   * 3. Speech estimates + duration formatting
   * ========================================================================== */

  function numberOr(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value === 'string' && value.replace(/\s+/g, '') === '') return fallback;
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }

  /**
   * Estimated speaking time in seconds, rounded to 0.1s.
   * words: word count number (or an array, whose length is used).
   * rate:  playback rate, default 1, numeric values clamped to 0.5..3.
   * wpm:   base words per minute, default 172 when missing/invalid/<=0.
   */
  function estimateSeconds(words, rate, wpm) {
    var count;
    if (typeof words === 'number') count = words;
    else if (words && typeof words.length === 'number') count = words.length;
    else count = Number(words);
    if (!isFinite(count) || count < 0) count = 0;
    var r = numberOr(rate, DEFAULT_RATE);
    if (r < RATE_MIN) r = RATE_MIN;
    if (r > RATE_MAX) r = RATE_MAX;
    var w = numberOr(wpm, DEFAULT_WPM);
    if (w <= 0) w = DEFAULT_WPM;
    return Math.round((count * 600) / (w * r)) / 10;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  /**
   * "0s" / "42s" (< 60s), "1m" / "12m" / "1m 05s" (< 1h),
   * "1h 04m" / "2h 05m" (>= 1h, seconds dropped). Invalid/negative -> "0s".
   */
  function formatDuration(seconds) {
    var s = numberOr(seconds, 0);
    if (s <= 0) s = 0;
    else s = Math.round(s);
    if (s < 60) return s + 's';
    if (s < 3600) {
      var m = Math.floor(s / 60);
      var rem = s % 60;
      return rem ? m + 'm ' + pad2(rem) + 's' : m + 'm';
    }
    var h = Math.floor(s / 3600);
    var mm = Math.floor((s % 3600) / 60);
    return h + 'h ' + pad2(mm) + 'm';
  }

  /* ==========================================================================
   * 4. Jump-query parsing
   * ========================================================================== */

  function padNum(str, width) {
    var s = String(str);
    while (s.length < width) s = '0' + s;
    return s;
  }

  var SECTION_WORDS = {
    ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5, SIX: 6, SEVEN: 7,
    EIGHT: 8, NINE: 9, TEN: 10, ELEVEN: 11, TWELVE: 12, THIRTEEN: 13, FOURTEEN: 14
  };

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function sectionCode(n) {
    return 'CH' + pad2(n);
  }

  /**
   * Classify a jump query. Returns { type, value, raw } where raw is the
   * whitespace-normalized input and type is pid | lid | section | hash | text.
   * P ids zero-pad to 4 digits, L ids zero-pad to 5 digits; hash parts are
   * lowercased. A leading "#" is ignored for classification.
   */
  function parseJumpQuery(query) {
    var raw = normalizeSpace(query);
    if (!raw) return { type: 'text', value: '', raw: '' };
    var up = raw.replace(/^#+/, '').trim().toUpperCase();
    if (!up) return { type: 'text', value: raw, raw: raw };

    var m;
    m = /^P(\d{1,6})(?:-([0-9A-F]{1,12}))?$/.exec(up);
    if (m) {
      var pval = 'P' + padNum(m[1], 4);
      if (m[2]) pval += '-' + m[2].toLowerCase();
      return { type: 'pid', value: pval, raw: raw };
    }
    m = /^L(\d{1,6})(?:-([0-9A-F]{1,12}))?$/.exec(up);
    if (m) {
      var lval = 'L' + padNum(m[1], 5);
      if (m[2]) lval += '-' + m[2].toLowerCase();
      return { type: 'lid', value: lval, raw: raw };
    }
    if (up === 'AN' || up === 'INTRO' || up === 'EPILOGUE' || up === 'CHEAT') {
      return { type: 'section', value: up, raw: raw };
    }
    m = /^CH(?:APTER)?\s*0*([1-9]|1[0-4])$/.exec(up);
    if (m) return { type: 'section', value: sectionCode(parseInt(m[1], 10)), raw: raw };
    m = /^CHAPTER\s+(ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN)$/.exec(up);
    if (m) return { type: 'section', value: sectionCode(SECTION_WORDS[m[1]]), raw: raw };
    if (/^[0-9A-F]{4,8}$/.test(up)) return { type: 'hash', value: up.toLowerCase(), raw: raw };
    return { type: 'text', value: raw, raw: raw };
  }

  /* ==========================================================================
   * 5. Search
   * ========================================================================== */

  /** Hash part of an id: substring after the last "-", lowercased. */
  function hashOf(id) {
    var s = id === undefined || id === null ? '' : String(id).trim();
    var k = s.lastIndexOf('-');
    s = k < 0 ? s : s.slice(k + 1);
    return s.toLowerCase();
  }

  function searchFold(s) {
    return String(s).toLowerCase().replace(/[\u2018\u2019]/g, "'");
  }

  function isWordChar(ch) {
    if (!ch) return false;
    return WORD_CHAR_RE.test(ch);
  }

  function countOccurrences(hay, needle) {
    if (!needle) return 0;
    var count = 0;
    var pos = 0;
    var idx;
    while ((idx = hay.indexOf(needle, pos)) !== -1) {
      count++;
      pos = idx + needle.length;
    }
    return count;
  }

  function hasBoundedOccurrence(hay, needle) {
    if (!needle) return false;
    var pos = 0;
    var idx;
    while ((idx = hay.indexOf(needle, pos)) !== -1) {
      var before = idx === 0 ? '' : hay.charAt(idx - 1);
      var afterIdx = idx + needle.length;
      var after = afterIdx >= hay.length ? '' : hay.charAt(afterIdx);
      if (!isWordChar(before) && !isWordChar(after)) return true;
      pos = idx + 1;
    }
    return false;
  }

  function paraText(p) {
    if (!p) return '';
    var lines = p.lines || [];
    var parts = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i] && lines[i].text !== undefined && lines[i].text !== null) parts.push(String(lines[i].text));
    }
    if (!parts.length && p.text !== undefined && p.text !== null) parts.push(String(p.text));
    return normalizeSpace(parts.join(' '));
  }

  function wordTokens(text) {
    var ws = splitWords(text);
    var out = [];
    for (var i = 0; i < ws.length; i++) {
      if (ALNUM_RE.test(ws[i].text)) out.push(ws[i]);
    }
    return out;
  }

  /** Normalized text clipped to at most maxLen characters; adds an ellipsis. */
  function makeExcerpt(text, maxLen) {
    var t = normalizeSpace(text);
    var m = Number(maxLen);
    if (!isFinite(m) || m < 2) m = EXCERPT_LEN;
    m = Math.floor(m);
    if (t.length <= m) return t;
    var cut = t.slice(0, m - 1);
    var sp = cut.lastIndexOf(' ');
    if (sp > Math.floor(m / 2)) cut = cut.slice(0, sp);
    cut = cut.replace(/[\s,;:]+$/, '');
    return cut + ELLIPSIS;
  }

  function paraResult(p, score) {
    var pId = normalizeSpace(p.p_id === undefined || p.p_id === null ? '' : p.p_id);
    var section = normalizeSpace(p.section === undefined || p.section === null ? '' : p.section);
    var body = paraText(p);
    var wc = Number(p.word_count);
    if (!isFinite(wc) || wc < 0) wc = wordTokens(body).length;
    wc = Math.floor(wc);
    var meta = p.is_heading ? 'Heading' : wc + ' words';
    return {
      kind: 'para',
      pId: pId,
      lId: '',
      section: section,
      hash: hashOf(pId),
      label: pId,
      sub: section ? section + DOT + meta : meta,
      excerpt: makeExcerpt(body, EXCERPT_LEN),
      score: score
    };
  }

  function lineResult(p, line, score) {
    var pId = normalizeSpace(p && p.p_id !== undefined && p.p_id !== null ? p.p_id : '');
    var section = normalizeSpace(p && p.section !== undefined && p.section !== null ? p.section : '');
    var lId = normalizeSpace(line && line.line_id !== undefined && line.line_id !== null ? line.line_id : '');
    var text = normalizeSpace(line && line.text !== undefined && line.text !== null ? line.text : '');
    var snippet = makeExcerpt(text, LINE_SUB_LEN);
    return {
      kind: 'line',
      pId: pId,
      lId: lId,
      section: section,
      hash: hashOf(lId),
      label: lId,
      sub: section ? section + DOT + snippet : snippet,
      excerpt: makeExcerpt(text, EXCERPT_LEN),
      score: score
    };
  }

  function resolveSearchLimit(limit) {
    var n = Number(limit);
    if (limit === undefined || limit === null || limit === '' || !isFinite(n) || n < 1) return DEFAULT_SEARCH_LIMIT;
    n = Math.floor(n);
    return n < 1 ? DEFAULT_SEARCH_LIMIT : n;
  }

  function numericPart(id) {
    var s = normalizeSpace(id === undefined || id === null ? '' : id).toUpperCase();
    if (s.charAt(0) === 'P' || s.charAt(0) === 'L') s = s.slice(1);
    var k = s.indexOf('-');
    return k < 0 ? s : s.slice(0, k);
  }

  function findByIdPrefix(list, letter, typedUp, paddedUp, lim) {
    var wants = [typedUp];
    if (paddedUp && paddedUp !== typedUp) wants.push(paddedUp);
    var w, i, j, p, pp, ln, lines;
    for (w = 0; w < wants.length; w++) {
      var want = wants[w];
      if (!want || want.charAt(0) !== letter) continue;
      var exact = [];
      var prefix = [];
      if (letter === 'P') {
        for (i = 0; i < list.length; i++) {
          p = list[i];
          if (!p) continue;
          var pid = normalizeSpace(p.p_id === undefined || p.p_id === null ? '' : p.p_id);
          var pidUp = pid.toUpperCase();
          if (!pidUp) continue;
          if (pidUp === want) exact.push({ p: p });
          else if (pidUp.indexOf(want) === 0) prefix.push({ p: p });
        }
        if (exact.length) {
          var outE = [];
          for (i = 0; i < exact.length && i < lim; i++) outE.push(paraResult(exact[i].p, 1000));
          return outE;
        }
        if (prefix.length) {
          var outP = [];
          var take = Math.min(prefix.length, lim);
          for (i = 0; i < take; i++) outP.push(paraResult(prefix[i].p, 800 - i * 0.01));
          return outP;
        }
      } else {
        for (i = 0; i < list.length; i++) {
          pp = list[i];
          if (!pp) continue;
          lines = pp.lines || [];
          for (j = 0; j < lines.length; j++) {
            ln = lines[j];
            if (!ln) continue;
            var lid = normalizeSpace(ln.line_id === undefined || ln.line_id === null ? '' : ln.line_id);
            var lidUp = lid.toUpperCase();
            if (!lidUp) continue;
            if (lidUp === want) exact.push({ p: pp, line: ln });
            else if (lidUp.indexOf(want) === 0) prefix.push({ p: pp, line: ln });
          }
        }
        if (exact.length) {
          var outEL = [];
          for (i = 0; i < exact.length && i < lim; i++) outEL.push(lineResult(exact[i].p, exact[i].line, 990));
          return outEL;
        }
        if (prefix.length) {
          var outPL = [];
          var takeL = Math.min(prefix.length, lim);
          for (i = 0; i < takeL; i++) outPL.push(lineResult(prefix[i].p, prefix[i].line, 790 - i * 0.01));
          return outPL;
        }
      }
    }
    return [];
  }

  function findHashMatches(list, hashValue, lim) {
    if (!hashValue) return [];
    var pHits = [];
    var lHits = [];
    var i, j, p, pp, lines, ln;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (!p) continue;
      if (hashOf(p.p_id) === hashValue) pHits.push(p);
      lines = p.lines || [];
      for (j = 0; j < lines.length; j++) {
        ln = lines[j];
        if (ln && hashOf(ln.line_id) === hashValue) lHits.push({ p: p, line: ln });
      }
    }
    if (!pHits.length && !lHits.length) return [];
    var out = [];
    for (i = 0; i < pHits.length && out.length < lim; i++) out.push(paraResult(pHits[i], 950));
    for (i = 0; i < lHits.length && out.length < lim; i++) out.push(lineResult(lHits[i].p, lHits[i].line, 940));
    return out;
  }

  function findNumericPrefix(list, num, lim) {
    if (!num) return [];
    var paras = [];
    var lines = [];
    var i, j, p, pp, ls, ln;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (!p) continue;
      if (numericPart(p.p_id).indexOf(num) === 0) paras.push(p);
      ls = p.lines || [];
      for (j = 0; j < ls.length; j++) {
        ln = ls[j];
        if (ln && numericPart(ln.line_id).indexOf(num) === 0) lines.push({ p: p, line: ln });
      }
    }
    if (!paras.length && !lines.length) return [];
    var out = [];
    for (i = 0; i < paras.length && out.length < lim; i++) out.push(paraResult(paras[i], 700 - out.length * 0.01));
    for (i = 0; i < lines.length && out.length < lim; i++) out.push(lineResult(lines[i].p, lines[i].line, 690 - i * 0.01));
    return out;
  }

  function sectionResults(list, code, lim) {
    var out = [];
    for (var i = 0; i < list.length && out.length < lim; i++) {
      var p = list[i];
      if (!p) continue;
      var sec = normalizeSpace(p.section === undefined || p.section === null ? '' : p.section).toUpperCase();
      if (sec !== code) continue;
      out.push(paraResult(p, 60 - Math.min(out.length, 95) * 0.1));
    }
    return out;
  }

  function textSearch(list, q, lim) {
    if (!q || q.length < 2) return [];
    var cands = [];
    var i, j, n = list.length, p;
    for (i = 0; i < n; i++) {
      p = list[i];
      if (!p) continue;
      var bodyLow = searchFold(paraText(p));
      var titleLow = searchFold(normalizeSpace(p.section_title === undefined || p.section_title === null ? '' : p.section_title));
      var subLow = searchFold(normalizeSpace(p.subheading === undefined || p.subheading === null ? '' : p.subheading));
      var count = countOccurrences(bodyLow, q) + countOccurrences(titleLow, q) + countOccurrences(subLow, q);
      if (!count) continue;
      var headingStarts = (titleLow !== '' && titleLow.indexOf(q) === 0) || (subLow !== '' && subLow.indexOf(q) === 0);
      var bounded = hasBoundedOccurrence(bodyLow, q) || hasBoundedOccurrence(titleLow, q) || hasBoundedOccurrence(subLow, q);
      // Tuple order: heading starts-with, occurrence count, word boundary, index.
      var score = 100 + (headingStarts ? 100000 : 0) + Math.min(count, 4000) * 10 + (bounded ? 5 : 0);
      cands.push({ index: i, p: p, score: score });
    }
    if (!cands.length) return [];
    cands.sort(function (a, b) {
      return (b.score - a.score) || (a.index - b.index);
    });
    var top = cands.slice(0, lim);
    var out = [];
    var topKey = {};
    for (i = 0; i < top.length; i++) {
      out.push(paraResult(top[i].p, top[i].score));
      topKey['$' + normalizeSpace(top[i].p.p_id === undefined || top[i].p.p_id === null ? '' : top[i].p.p_id)] = true;
    }
    // Only when some matching paragraph fell outside the paragraph hits can a
    // matching line belong to a paragraph that is not already in the results.
    if (cands.length <= lim) return out;
    var lc = [];
    var seq = 0;
    for (i = 0; i < n; i++) {
      p = list[i];
      if (!p) continue;
      var pKey = '$' + normalizeSpace(p.p_id === undefined || p.p_id === null ? '' : p.p_id);
      var lines = p.lines || [];
      if (topKey[pKey]) {
        seq += lines.length;
        continue;
      }
      for (j = 0; j < lines.length; j++, seq++) {
        var ln = lines[j];
        if (!ln) continue;
        var lLow = searchFold(normalizeSpace(ln.text === undefined || ln.text === null ? '' : ln.text));
        if (!lLow || lLow.indexOf(q) === -1) continue;
        var c = countOccurrences(lLow, q);
        var b = hasBoundedOccurrence(lLow, q);
        lc.push({ seq: seq, p: p, line: ln, score: 40 + Math.min(c, 6) * 10 + (b ? 5 : 0) });
      }
    }
    if (lc.length) {
      lc.sort(function (a, b) {
        return (b.score - a.score) || (a.seq - b.seq);
      });
      var extra = Math.min(MAX_TEXT_LINE_HITS, lc.length);
      for (i = 0; i < extra; i++) out.push(lineResult(lc[i].p, lc[i].line, lc[i].score));
    }
    return out;
  }

  /**
   * Search paragraphs/lines. Pure: never mutates paragraphs or the query.
   *
   * Result: { kind: 'para'|'line', pId, lId, section, hash, label, sub, excerpt, score }
   *
   * Ordering (highest score first):
   *   exact P_ID (1000) > exact L_ID (990) > paragraph hash (950) > line hash
   *   (940) > P_ID prefix (800..) > L_ID prefix (790..) > numeric-part prefix
   *   (paragraphs 700.., lines 690..) > section hints (60..50.5, document
   *   order) > text paragraph hits (>= 110; heading starts-with bonus 100000,
   *   then count, then word-boundary) > text line hits (40..105).
   *
   * Query forms:
   *   - P_ID / L_ID full or prefix ("P0841", "P08", "L04548", "P0841-0f",
   *     "P841" zero-pads to P0841 only when the typed prefix has no match).
   *   - Hashes, with or without "#". Paragraph hits are listed before line hits.
   *     A pure-numeric 4-5 digit query with no exact hash falls back to a
   *     numeric-part prefix ("0841" -> P0841, "0454" -> lines L04540..L04549).
   *   - Section codes and chapter words ("CH09", "ch9", "chapter 9",
   *     "chapter nine", "AN", "INTRO", "EPILOGUE", "CHEAT") -> first `limit`
   *     paragraphs of that section in document order.
   *   - Anything else (length >= 2) is a case-insensitive text search over the
   *     joined paragraph text plus section_title/subheading; curly apostrophes
   *     are folded to straight ones. `limit` caps paragraph hits; up to 2 line
   *     hits (from paragraphs not already in those hits) are appended below
   *     them, so a text query returns at most limit + 2 results. ID, hash and
   *     section queries return at most `limit` results.
   */
  function searchTargets(query, paragraphs, limit) {
    var qTrim = normalizeSpace(query);
    var lim = resolveSearchLimit(limit);
    if (!qTrim) return [];
    var list = Array.isArray(paragraphs) ? paragraphs : [];
    if (!list.length) return [];
    var hint = parseJumpQuery(qTrim);
    var strippedUp = qTrim.replace(/^#+/, '').toUpperCase();
    var results;
    if (hint.type === 'pid') {
      results = findByIdPrefix(list, 'P', strippedUp, hint.value.toUpperCase(), lim);
      if (results.length) return results;
    } else if (hint.type === 'lid') {
      results = findByIdPrefix(list, 'L', strippedUp, hint.value.toUpperCase(), lim);
      if (results.length) return results;
    } else if (hint.type === 'section') {
      return sectionResults(list, hint.value, lim);
    } else if (hint.type === 'hash') {
      results = findHashMatches(list, hint.value, lim);
      if (results.length) return results;
      if (/^\d{4,5}$/.test(hint.value)) {
        results = findNumericPrefix(list, hint.value, lim);
        if (results.length) return results;
      }
    }
    var textQ = hint.type === 'text' ? hint.value : hint.raw.replace(/^#+/, '');
    return textSearch(list, searchFold(textQ), lim);
  }

  /* ==========================================================================
   * 6. Prose statistics + lint
   * ========================================================================== */

  function countSyllables(word) {
    var w = String(word === undefined || word === null ? '' : word).toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
    w = w.replace(/^y/, '');
    var groups = w.match(/[aeiouy]{1,2}/g);
    var n = groups ? groups.length : 0;
    return n < 1 ? 1 : n;
  }

  /**
   * Simple readability stats:
   *   words: whitespace tokens containing at least one ASCII letter/digit
   *   sentences: count of /[.!?\u2026]+/ groups, minimum 1 when words > 0
   *   avgSentenceWords: words / sentences, 1 decimal
   *   fleschReadingEase: 206.835 - 1.015*(words/sentences) - 84.6*(syllables/words),
   *     clamped to 0..100 and rounded to 2 decimals (0 for empty text)
   *   longestSentenceWords: most words in any punctuation-delimited segment
   */
  function proseStats(text) {
    var raw = text === undefined || text === null ? '' : String(text);
    var tokens = wordTokens(raw);
    var words = tokens.length;
    if (!words) {
      return { words: 0, sentences: 0, avgSentenceWords: 0, fleschReadingEase: 0, longestSentenceWords: 0 };
    }
    var punct = raw.match(/[.!?\u2026]+/g);
    var sentences = punct ? punct.length : 0;
    if (sentences < 1) sentences = 1;
    var syllables = 0;
    var i;
    for (i = 0; i < tokens.length; i++) syllables += countSyllables(tokens[i].text);
    if (syllables < 1) syllables = 1;
    var avg = words / sentences;
    var flesch = 206.835 - 1.015 * avg - 84.6 * (syllables / words);
    if (!isFinite(flesch)) flesch = 0;
    if (flesch < 0) flesch = 0;
    if (flesch > 100) flesch = 100;
    var segments = raw.split(/[.!?\u2026]+/);
    var longest = 0;
    for (i = 0; i < segments.length; i++) {
      var c = wordTokens(segments[i]).length;
      if (c > longest) longest = c;
    }
    if (longest < 1) longest = words;
    return {
      words: words,
      sentences: sentences,
      avgSentenceWords: Math.round(avg * 10) / 10,
      fleschReadingEase: Math.round(flesch * 100) / 100,
      longestSentenceWords: longest
    };
  }

  var AI_CLICHES = Object.freeze([
    'additionally',
    'at the end of the day',
    'consequently',
    'crucial',
    'crucially',
    'delve',
    'embark',
    'foster',
    'furthermore',
    'game-changer',
    'holistic',
    'hold space',
    'importantly',
    'in conclusion',
    'intricate',
    'it is important to note',
    'it is worth noting',
    'journey',
    'landscape of',
    'leverage',
    'moreover',
    'multifaceted',
    'myriad',
    'naturally',
    'navigate the',
    'notably',
    'nuanced',
    'paradigm shift',
    'pivotal',
    'profound',
    'realm of',
    'resonate',
    'resonates',
    'robust',
    'seamless',
    'sit with',
    'synergy',
    'tapestry',
    'testament to',
    'ultimately',
    'unpack',
    'underscore',
    'utilize',
    'vibrant'
  ]);

  var AI_BRIEF_RULES = Object.freeze([
    'Voice-locked targets (AN, INTRO, CH01-CH05 and protected islands): only ENDNOTE_ADD, FRAME_APPEND, FACT_CHECK, COMMENT are allowed; never rewrite raw prose.',
    'No em-dashes (U+2014), no AI cliches, no self-help imperatives, no markdown bold in manuscript prose.',
    'Apply each command only to the target P_ID / L_ID / hash given; keep argument and voice intact.',
    'Quote the Command_ID in your change log.'
  ]);

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function countWholeTerm(lowerText, term) {
    if (!term) return 0;
    var re = new RegExp('(?:^|[^a-z0-9_])' + escapeRegExp(term) + '(?![a-z0-9_])', 'g');
    var m = lowerText.match(re);
    return m ? m.length : 0;
  }

  /**
   * Lint prose: counts U+2014 (emDashes) and U+2013 (enDashes) separately,
   * whole-word/phrase AI_CLICHES matches (sorted by count desc, then term),
   * and sentences longer than 32 words (longSentences count plus the matching
   * sentence strings in longSentenceTexts).
   */
  function lintProse(text) {
    var raw = text === undefined || text === null ? '' : String(text);
    var norm = normalizeSpace(raw);
    var em = 0;
    var en = 0;
    var i;
    for (i = 0; i < raw.length; i++) {
      var code = raw.charCodeAt(i);
      if (code === 0x2014) em++;
      else if (code === 0x2013) en++;
    }
    var lower = norm.toLowerCase();
    var cliches = [];
    for (i = 0; i < AI_CLICHES.length; i++) {
      var term = AI_CLICHES[i];
      var n = countWholeTerm(lower, term);
      if (n > 0) cliches.push({ term: term, count: n });
    }
    cliches.sort(function (a, b) {
      return (b.count - a.count) || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0);
    });
    var longTexts = [];
    if (norm) {
      var spans = sentenceSpans(norm);
      for (i = 0; i < spans.length; i++) {
        var s = norm.slice(spans[i].start, spans[i].end);
        if (wordTokens(s).length > LONG_SENTENCE_WORDS) longTexts.push(s);
      }
    }
    return {
      emDashes: em,
      enDashes: en,
      cliches: cliches,
      longSentences: longTexts.length,
      longSentenceTexts: longTexts
    };
  }

  /* ==========================================================================
   * 7. AI command brief + queue grouping
   * ========================================================================== */

  /* Accept snake_case, camelCase and Sheet-style column names, in that order. */
  var KEYS = {
    id: ['id', 'command_id', 'commandId', 'commandID', 'Command_ID'],
    action: ['action', 'Action'],
    targetType: ['target_type', 'targetType', 'Target_Type', 'kind'],
    section: ['section', 'Section'],
    pId: ['p_id', 'pId', 'P_ID', 'pid'],
    pHash: ['p_hash', 'pHash', 'P_Hash'],
    lId: ['l_id', 'lId', 'L_ID', 'lid'],
    lHash: ['l_hash', 'lHash', 'L_Hash'],
    locked: ['voice_locked', 'voiceLocked', 'Voice_Locked', 'locked'],
    status: ['status', 'Status'],
    text: ['command_text', 'commandText', 'Command_Text', 'instruction', 'text'],
    excerpt: ['target_excerpt', 'targetExcerpt', 'Target_Excerpt', 'excerpt']
  };

  function pickField(obj, keys) {
    if (!obj || typeof obj !== 'object') return undefined;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (hasOwn(obj, k)) {
        var v = obj[k];
        if (v === undefined || v === null) continue;
        if (typeof v === 'string' && v === '') continue;
        return v;
      }
    }
    return undefined;
  }

  function pickText(obj, keys) {
    var v = pickField(obj, keys);
    return v === undefined ? '' : normalizeSpace(v);
  }

  function parseVoiceLocked(value) {
    if (value === true) return true;
    if (value === false || value === undefined || value === null) return false;
    if (typeof value === 'number') return value !== 0;
    var s = normalizeSpace(value).toLowerCase();
    return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'locked' ||
      s === 'voice-locked' || s === 'voice_locked' || s === 'voice locked';
  }

  function sanitizeTicks(s) {
    return String(s).replace(/\x60{3,}/g, function (run) {
      return run.split('').join(' ');
    });
  }

  function cleanHash(v) {
    return normalizeSpace(v).replace(/^#+/, '').trim().toLowerCase();
  }

  function describeTargetId(id, hash, missing) {
    var s = id || missing;
    if (hash) s += DOT + '#' + hash;
    return s;
  }

  function briefTarget(cmd) {
    var pId = sanitizeTicks(pickText(cmd, KEYS.pId));
    var lId = sanitizeTicks(pickText(cmd, KEYS.lId));
    var pHash = cleanHash(pickText(cmd, KEYS.pHash));
    if (!pHash && pId) pHash = hashOf(pId);
    var lHash = cleanHash(pickText(cmd, KEYS.lHash));
    if (!lHash && lId) lHash = hashOf(lId);
    var tt = pickText(cmd, KEYS.targetType).toUpperCase();
    var isLine = tt === 'LINE' || (tt !== 'PARA' && !!lId);
    if (isLine) {
      var s = 'LINE' + DOT + describeTargetId(lId, lHash, '(missing L_ID)');
      if (pId || pHash) s += ' (para ' + describeTargetId(pId, pHash, '(missing P_ID)') + ')';
      return s;
    }
    var p = 'PARA' + DOT + describeTargetId(pId, pHash, '(missing P_ID)');
    if (lId || lHash) p += DOT + 'line ' + describeTargetId(lId, lHash, '(missing L_ID)');
    return p;
  }

  function excerptLines(value) {
    if (value === undefined || value === null) return ['_(none)_'];
    var parts = String(value).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var line = sanitizeTicks(normalizeSpace(parts[i]));
      if (line) out.push(line);
    }
    return out.length ? out : ['_(none)_'];
  }

  /**
   * Build the Markdown AI command brief for a queue array in array order.
   * opts: { generatedAt: ISO string (default now), title: string (default
   * "ANTI-PHILOSOPHY <em dash> User Command Brief") }. The default title is the
   * only em dash in the output; the source file stores it as \u2014.
   * Command fields may be snake_case, camelCase or Sheet columns. Missing
   * fields degrade to UNSPECIFIED / (no id) / (unknown) / QUEUED / no /
   * (missing P_ID) / _(none)_.
   */
  function buildAiBrief(queue, opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var list = Array.isArray(queue) ? queue : [];
    var title = sanitizeTicks(normalizeSpace(o.title === undefined || o.title === null ? '' : o.title)) || DEFAULT_BRIEF_TITLE;
    var generatedAt = o.generatedAt === undefined || o.generatedAt === null ? '' : normalizeSpace(o.generatedAt);
    if (!generatedAt) generatedAt = new Date().toISOString();
    var out = [];
    var i;
    out.push('# ' + title);
    out.push('');
    out.push('Generated: ' + generatedAt);
    out.push('Commands: ' + list.length);
    out.push('');
    out.push('## Rules');
    out.push('');
    for (i = 0; i < AI_BRIEF_RULES.length; i++) out.push((i + 1) + '. ' + AI_BRIEF_RULES[i]);
    out.push('');
    out.push('---');
    if (!list.length) {
      out.push('');
      out.push('_No commands in queue._');
      return out.join('\n') + '\n';
    }
    for (i = 0; i < list.length; i++) {
      var cmd = list[i] && typeof list[i] === 'object' ? list[i] : {};
      var action = sanitizeTicks(pickText(cmd, KEYS.action)) || 'UNSPECIFIED';
      var id = sanitizeTicks(pickText(cmd, KEYS.id)) || '(no id)';
      var sectionText = sanitizeTicks(pickText(cmd, KEYS.section)) || '(unknown)';
      var status = sanitizeTicks(pickText(cmd, KEYS.status)) || 'QUEUED';
      var locked = parseVoiceLocked(pickField(cmd, KEYS.locked));
      var instruction = sanitizeTicks(pickText(cmd, KEYS.text));
      var quoted = excerptLines(pickField(cmd, KEYS.excerpt));
      if (i > 0) {
        out.push('');
        out.push('---');
      }
      out.push('');
      out.push('## ' + (i + 1) + '. ' + action + DOT + id);
      out.push('');
      out.push('- **Target:** ' + briefTarget(cmd));
      out.push('- **Section:** ' + sectionText);
      out.push('- **Voice-locked:** ' + (locked ? 'yes' : 'no'));
      out.push('- **Status:** ' + status);
      out.push('');
      out.push('**Instruction:** ' + (instruction || '_(none)_'));
      out.push('');
      out.push('**Target excerpt:**');
      out.push('');
      for (var q = 0; q < quoted.length; q++) out.push('> ' + quoted[q]);
    }
    return out.join('\n') + '\n';
  }

  /**
   * Group queue commands by section: [{ section, count, locked, actions }]
   * where locked is the number of voice-locked commands in that section and
   * actions is { ACTION: count } ordered by count desc then name. Missing
   * section -> "UNKNOWN", missing action -> "UNSPECIFIED". Sections sort by
   * count desc, then section name asc. Accepts the same keys as buildAiBrief.
   */
  function groupBySection(queue) {
    if (!Array.isArray(queue)) return [];
    var groups = {};
    var keys = [];
    var i, j, m;
    for (i = 0; i < queue.length; i++) {
      var cmd = queue[i] && typeof queue[i] === 'object' ? queue[i] : {};
      var section = pickText(cmd, KEYS.section).toUpperCase() || 'UNKNOWN';
      var action = pickText(cmd, KEYS.action).toUpperCase() || 'UNSPECIFIED';
      var mapKey = '$' + section;
      var g = groups[mapKey];
      if (!g) {
        g = { section: section, count: 0, locked: 0, actions: {} };
        groups[mapKey] = g;
        keys.push(mapKey);
      }
      g.count += 1;
      if (parseVoiceLocked(pickField(cmd, KEYS.locked))) g.locked += 1;
      if (hasOwn(g.actions, action)) g.actions[action] += 1;
      else g.actions[action] = 1;
    }
    var out = [];
    for (i = 0; i < keys.length; i++) {
      var grp = groups[keys[i]];
      var names = [];
      for (m in grp.actions) {
        if (hasOwn(grp.actions, m)) names.push(m);
      }
      names.sort(function (a, b) {
        return (grp.actions[b] - grp.actions[a]) || (a < b ? -1 : a > b ? 1 : 0);
      });
      var ordered = {};
      for (j = 0; j < names.length; j++) ordered[names[j]] = grp.actions[names[j]];
      grp.actions = ordered;
      out.push(grp);
    }
    out.sort(function (a, b) {
      return (b.count - a.count) || (a.section < b.section ? -1 : a.section > b.section ? 1 : 0);
    });
    return out;
  }

  return {
    normalizeSpace: normalizeSpace,
    splitChunks: splitChunks,
    splitWords: splitWords,
    wordAtCharIndex: wordAtCharIndex,
    estimateSeconds: estimateSeconds,
    formatDuration: formatDuration,
    parseJumpQuery: parseJumpQuery,
    searchTargets: searchTargets,
    proseStats: proseStats,
    lintProse: lintProse,
    AI_CLICHES: AI_CLICHES,
    AI_BRIEF_RULES: AI_BRIEF_RULES,
    buildAiBrief: buildAiBrief,
    groupBySection: groupBySection,
    hashOf: hashOf
  };
});
