/**
 * ANTI-PHILOSOPHY v28 — TTS Audio Studio & Voice Engine
 * Module: ./tts_studio_engine.js
 * Exposes: window.AtelierTTS
 *
 * Output-only Web Speech synthesis (window.speechSynthesis).
 * Zero external dependencies. Vanilla JS IIFE.
 * Matches Obsidian Editorial Atelier CSS variables.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ap_v28_tts_studio_prefs_v1';
  var STYLE_ID = 'atelier-tts-styles';
  var DOCK_ID = 'atelier-tts-dock';
  var RESTORE_ID = 'atelier-tts-restore';
  var SEL_PILL_ID = 'atelier-selection-tts-pill';
  var MAX_CHUNK_LEN = 175;
  var KEEPALIVE_MS = 10000;
  var MIN_SELECTION_LEN = 12;
  var SPEED_STEPS = [0.75, 1.0, 1.25, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0];
  var SLEEP_OPTIONS = [0, 5, 15, 30];

  var DEFAULT_PREFS = {
    voiceURI: '',
    rate: 1.05,
    pitch: 1.0,
    volume: 1.0,
    minimized: false
  };

  var VOICE_PRIORITY_TOKENS = [
    { re: /\bnatural\b/i, score: 120 },
    { re: /\bneural\b/i, score: 115 },
    { re: /\bgoogle\b/i, score: 95 },
    { re: /\bsamantha\b/i, score: 90 },
    { re: /\bdaniel\b/i, score: 88 },
    { re: /\baria\b/i, score: 86 },
    { re: /\bguy\b/i, score: 84 },
    { re: /\brishi\b/i, score: 92 },
    { re: /\bonline\b/i, score: 35 },
    { re: /\benhanced\b|\bpremium\b/i, score: 40 }
  ];

  var ABBREV_RE = /\b(?:Dr|Mr|Mrs|Ms|St|Prof|Jr|Sr|vs|etc|cf|No|Ch|Sec|Fig|Vol|Ed|pp|p|e\.g|i\.e)\.$/i;

  var IGNORE_TEXT_SELECTORS = [
    '.tts-inline-btn',
    '.mr-gutter',
    '.mr-actions',
    '.ds-actions',
    '.ds-card-foot',
    '.mm-dos-actions',
    '.pxr-btn',
    '.pxr-audit-wrap',
    'button',
    'script',
    'style',
    'select',
    'input',
    'textarea'
  ].join(',');

  var synth = (typeof global.speechSynthesis !== 'undefined') ? global.speechSynthesis : null;

  var state = {
    prefs: loadPrefs(),
    voices: [],
    rankedVoices: [],
    voiceFilter: '',
    queue: [],            // Array<{ text, title, subtitle, el, chunks }>
    itemIndex: 0,
    chunkIndex: 0,
    totalChunks: 0,
    globalChunkOffset: [], // starting flat chunk index per queue item
    isSpeaking: false,
    isPaused: false,
    isOpen: false,
    isMinimized: false,
    popoverOpen: false,
    sessionId: 0,
    activeEl: null,
    keepAliveTimer: null,
    sleepTimerId: null,
    sleepMinutes: 0,
    sleepEndsAt: 0,
    sleepTickId: null,
    selectionText: '',
    selectionTimer: null,
    observer: null,
    injectScheduled: false
  };

  var dom = {
    dock: null,
    restoreBtn: null,
    selPill: null,
    eqBars: null,
    titleEl: null,
    subEl: null,
    counterEl: null,
    captionEl: null,
    playBtn: null,
    prevBtn: null,
    nextBtn: null,
    stopBtn: null,
    scrubber: null,
    scrubberFill: null,
    speedBtn: null,
    voiceBtn: null,
    popover: null,
    voiceSearch: null,
    voiceSelect: null,
    pitchSlider: null,
    pitchVal: null,
    volumeSlider: null,
    volumeVal: null,
    sleepRow: null,
    sleepBadge: null,
    minBtn: null,
    closeBtn: null
  };

  /* -------------------------------------------------------------------------- */
  /*  Preferences & Utilities                                                   */
  /* -------------------------------------------------------------------------- */

  function clamp(num, min, max, fallback) {
    var n = Number(num);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function loadPrefs() {
    var out = {
      voiceURI: DEFAULT_PREFS.voiceURI,
      rate: DEFAULT_PREFS.rate,
      pitch: DEFAULT_PREFS.pitch,
      volume: DEFAULT_PREFS.volume,
      minimized: DEFAULT_PREFS.minimized
    };
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return out;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.voiceURI === 'string') out.voiceURI = parsed.voiceURI;
        out.rate = clamp(parsed.rate, 0.5, 5.0, DEFAULT_PREFS.rate);
        out.pitch = clamp(parsed.pitch, 0.7, 1.3, DEFAULT_PREFS.pitch);
        out.volume = clamp(parsed.volume, 0.0, 1.0, DEFAULT_PREFS.volume);
        out.minimized = !!parsed.minimized;
      }
    } catch (e) { /* ignore storage errors */ }
    return out;
  }

  function savePrefs() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.prefs));
      }
    } catch (e) { /* ignore storage errors */ }
  }

  function normalizeText(text) {
    return String(text == null ? '' : text)
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanForSpeech(raw) {
    var s = String(raw == null ? '' : raw);
    if (!s) return '';

    // Replace raw URLs before markdown/whitespace cleanup
    s = s.replace(/https?:\/\/\S+/gi, '');

    // Strip markdown headings, inline code ticks, bold/italic markers
    s = s.replace(/^\s*#{1,6}\s+/gm, '');
    s = s.replace(/`{1,3}/g, '');
    s = s.replace(/\*\*|__/g, '');
    s = s.replace(/#/g, '');

    // Expand Anti-Philosophy manuscript & dossier abbreviations cleanly
    s = s.replace(/\bINT-BRD[- ]?0*(\d+)\b/gi, 'Boardroom Ruling $1');
    s = s.replace(/\bCMD-BRD[- ]?0*(\d+)\b/gi, 'Command $1');
    s = s.replace(/\bCH0*(\d+)\b/gi, 'Chapter $1');
    s = s.replace(/\bAN\b/g, "Author's Note");

    // Expand common prose abbreviations
    s = s.replace(/\bvs\./gi, 'versus');
    s = s.replace(/\be\.g\./gi, 'for example');
    s = s.replace(/\bi\.e\./gi, 'that is');

    // Clean stray spaces before punctuation and collapse excess whitespace
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    return normalizeText(s);
  }

  function extractCleanText(el) {
    if (!el) return '';
    if (el.nodeType === 3) return normalizeText(el.nodeValue);
    var clone = el.cloneNode(true);
    var ignored = clone.querySelectorAll(IGNORE_TEXT_SELECTORS);
    for (var i = 0; i < ignored.length; i++) {
      if (ignored[i].parentNode) ignored[i].parentNode.removeChild(ignored[i]);
    }
    return normalizeText(clone.textContent || '');
  }

  function formatRate(rate) {
    var r = Number(rate);
    if (!isFinite(r)) return '1.05×';
    var s = (Math.round(r * 100) / 100).toString();
    if (s.indexOf('.') === -1) s += '.0';
    return s + '×';
  }

  function notify(msg, tone) {
    if (global.StudioBus && typeof global.StudioBus.toast === 'function') {
      global.StudioBus.toast(msg, tone || '');
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Bulletproof Sentence & Clause Chunking (<= 175 chars, exact punctuation)  */
  /* -------------------------------------------------------------------------- */

  function splitByHardLength(text, maxLen) {
    var parts = [];
    var remaining = text.trim();
    while (remaining.length > maxLen) {
      var cut = remaining.lastIndexOf(' ', maxLen);
      if (cut < Math.floor(maxLen * 0.45)) cut = maxLen;
      parts.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) parts.push(remaining);
    return parts;
  }

  function splitLongSentence(sentence, maxLen) {
    var s = sentence.trim();
    if (s.length <= maxLen) return s ? [s] : [];

    // Split on clause delimiters while keeping trailing punctuation attached
    var clauseTokens = s.match(/[^;:—–,]+[;:—–,]+["'”’\)\]]*\s*|[^;:—–,]+$/g) || [s];
    var chunks = [];
    var buf = '';

    for (var i = 0; i < clauseTokens.length; i++) {
      var tok = clauseTokens[i].trim();
      if (!tok) continue;

      if (!buf) {
        if (tok.length <= maxLen) {
          buf = tok;
        } else {
          var hard = splitByHardLength(tok, maxLen);
          for (var h = 0; h < hard.length - 1; h++) chunks.push(hard[h]);
          buf = hard[hard.length - 1] || '';
        }
      } else if ((buf.length + 1 + tok.length) <= maxLen) {
        buf = buf + ' ' + tok;
      } else {
        chunks.push(buf);
        if (tok.length <= maxLen) {
          buf = tok;
        } else {
          var hard2 = splitByHardLength(tok, maxLen);
          for (var h2 = 0; h2 < hard2.length - 1; h2++) chunks.push(hard2[h2]);
          buf = hard2[hard2.length - 1] || '';
        }
      }
    }
    if (buf) chunks.push(buf);
    return chunks;
  }

  function chunkText(rawText, maxLen) {
    var limit = (typeof maxLen === 'number' && maxLen >= 40) ? maxLen : MAX_CHUNK_LEN;
    var text = cleanForSpeech(rawText);
    if (!text) return [];

    // Split preserving sentence-ending punctuation & closing quotes/parens
    var rawSegments = text.match(/[^.!?…]+(?:[.!?…]+["'”’\)\]]*\s*|$)/g) || [text];
    var sentences = [];

    for (var i = 0; i < rawSegments.length; i++) {
      var seg = rawSegments[i].trim();
      if (!seg) continue;
      if (sentences.length > 0 && ABBREV_RE.test(sentences[sentences.length - 1])) {
        sentences[sentences.length - 1] = sentences[sentences.length - 1] + ' ' + seg;
      } else {
        sentences.push(seg);
      }
    }

    var out = [];
    var current = '';

    for (var j = 0; j < sentences.length; j++) {
      var sent = sentences[j];
      if (sent.length > limit) {
        if (current) {
          out.push(current);
          current = '';
        }
        var sub = splitLongSentence(sent, limit);
        for (var k = 0; k < sub.length; k++) out.push(sub[k]);
        continue;
      }

      if (!current) {
        current = sent;
      } else if ((current.length + 1 + sent.length) <= limit) {
        current = current + ' ' + sent;
      } else {
        out.push(current);
        current = sent;
      }
    }
    if (current) out.push(current);
    return out;
  }

  /* -------------------------------------------------------------------------- */
  /*  Smart Neural Voice Ranker                                                 */
  /* -------------------------------------------------------------------------- */

  function scoreVoice(v) {
    var name = String(v.name || '');
    var lang = String(v.lang || '');
    var uri = String(v.voiceURI || '');
    var hay = name + ' ' + uri;
    var score = 0;

    if (/^en-IN$/i.test(lang)) score += 62;
    else if (/^en-US$/i.test(lang)) score += 58;
    else if (/^en-GB$/i.test(lang)) score += 55;
    else if (/^en[-_]/i.test(lang)) score += 42;
    else score -= 30;

    for (var i = 0; i < VOICE_PRIORITY_TOKENS.length; i++) {
      if (VOICE_PRIORITY_TOKENS[i].re.test(hay)) score += VOICE_PRIORITY_TOKENS[i].score;
    }

    if (v.localService === false) score += 12; // often cloud neural
    if (v.default) score += 8;
    return score;
  }

  function voiceGroupLabel(lang) {
    var l = String(lang || '');
    if (/^en-IN/i.test(l)) return 'English (India)';
    if (/^en-US/i.test(l)) return 'English (US)';
    if (/^en-GB/i.test(l)) return 'English (UK)';
    if (/^en[-_]/i.test(l)) return 'English (Other)';
    return 'Other Languages';
  }

  function refreshVoices() {
    if (!synth || typeof synth.getVoices !== 'function') return [];
    var raw = synth.getVoices() || [];
    state.voices = raw.slice();
    state.rankedVoices = raw.slice().sort(function (a, b) {
      var diff = scoreVoice(b) - scoreVoice(a);
      if (diff !== 0) return diff;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    if (state.rankedVoices.length > 0 && !state.prefs.voiceURI) {
      state.prefs.voiceURI = state.rankedVoices[0].voiceURI;
    } else if (state.prefs.voiceURI && state.rankedVoices.length > 0) {
      var exists = state.rankedVoices.some(function (v) { return v.voiceURI === state.prefs.voiceURI; });
      if (!exists) state.prefs.voiceURI = state.rankedVoices[0].voiceURI;
    }

    renderVoiceSelect();
    return state.rankedVoices;
  }

  function getActiveVoice() {
    if (!state.rankedVoices.length) refreshVoices();
    if (!state.rankedVoices.length) return null;
    for (var i = 0; i < state.rankedVoices.length; i++) {
      if (state.rankedVoices[i].voiceURI === state.prefs.voiceURI) return state.rankedVoices[i];
    }
    return state.rankedVoices[0];
  }

  /* -------------------------------------------------------------------------- */
  /*  Keep-Alive Heartbeat (Chrome/Edge 15-second silence fix)                  */
  /* -------------------------------------------------------------------------- */

  function stopKeepAlive() {
    if (state.keepAliveTimer !== null) {
      clearInterval(state.keepAliveTimer);
      state.keepAliveTimer = null;
    }
  }

  function startKeepAlive(sessionId) {
    stopKeepAlive();
    if (!synth) return;
    state.keepAliveTimer = setInterval(function () {
      if (sessionId !== state.sessionId || !state.isSpeaking || state.isPaused) {
        stopKeepAlive();
        return;
      }
      try {
        if (synth.speaking && !synth.paused) {
          synth.pause();
          synth.resume();
        }
      } catch (e) { /* ignore browser quirks */ }
    }, KEEPALIVE_MS);
  }

  /* -------------------------------------------------------------------------- */
  /*  Sleep Timer                                                               */
  /* -------------------------------------------------------------------------- */

  function clearSleepTimer() {
    if (state.sleepTimerId !== null) {
      clearTimeout(state.sleepTimerId);
      state.sleepTimerId = null;
    }
    if (state.sleepTickId !== null) {
      clearInterval(state.sleepTickId);
      state.sleepTickId = null;
    }
    state.sleepMinutes = 0;
    state.sleepEndsAt = 0;
    updateSleepUI();
  }

  function setSleepTimer(minutes) {
    clearSleepTimer();
    var m = Number(minutes) || 0;
    if (m <= 0) {
      updateSleepUI();
      return;
    }
    state.sleepMinutes = m;
    state.sleepEndsAt = Date.now() + m * 60000;
    state.sleepTimerId = setTimeout(function () {
      clearSleepTimer();
      stop();
      notify('Sleep timer ended — audio stopped.', 'gold');
    }, m * 60000);
    state.sleepTickId = setInterval(updateSleepUI, 15000);
    updateSleepUI();
  }

  /* -------------------------------------------------------------------------- */
  /*  DOM Element Highlighting                                                  */
  /* -------------------------------------------------------------------------- */

  function clearActiveHighlight() {
    if (state.activeEl && state.activeEl.classList) {
      state.activeEl.classList.remove('tts-speaking-active');
    }
    state.activeEl = null;
  }

  function setActiveHighlight(el) {
    if (state.activeEl === el) return;
    clearActiveHighlight();
    if (el && el.nodeType === 1 && el.classList) {
      el.classList.add('tts-speaking-active');
      state.activeEl = el;
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch (e) {
        try { el.scrollIntoView(true); } catch (e2) { /* ignore */ }
      }
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Core Playback Engine (race-free via monotonic sessionId)                  */
  /* -------------------------------------------------------------------------- */

  function rebuildChunkIndex() {
    var total = 0;
    state.globalChunkOffset = [];
    for (var i = 0; i < state.queue.length; i++) {
      state.globalChunkOffset.push(total);
      total += state.queue[i].chunks.length;
    }
    state.totalChunks = total;
  }

  function getFlatChunkPosition() {
    if (!state.queue.length) return 0;
    var offset = state.globalChunkOffset[state.itemIndex] || 0;
    return Math.min(state.totalChunks, offset + state.chunkIndex + 1);
  }

  function cancelSpeechOnly() {
    state.sessionId += 1;
    stopKeepAlive();
    if (synth) {
      try { synth.cancel(); } catch (e) { /* ignore */ }
    }
  }

  function speakCurrentChunk() {
    if (!synth) {
      notify('Text-to-speech is not supported in this browser.', 'rose');
      return;
    }

    var item = state.queue[state.itemIndex];
    if (!item || !item.chunks.length) {
      finishPlayback();
      return;
    }

    if (state.chunkIndex >= item.chunks.length) {
      if (state.itemIndex + 1 < state.queue.length) {
        state.itemIndex += 1;
        state.chunkIndex = 0;
        item = state.queue[state.itemIndex];
      } else {
        finishPlayback();
        return;
      }
    }

    var chunk = item.chunks[state.chunkIndex];
    var mySession = ++state.sessionId;
    stopKeepAlive();

    state.isOpen = true;
    state.isSpeaking = true;
    state.isPaused = false;
    setActiveHighlight(item.el || null);
    updateDockUI();

    try { synth.cancel(); } catch (e) { /* ignore */ }

    var utter = new SpeechSynthesisUtterance(chunk);
    var voice = getActiveVoice();
    if (voice) {
      utter.voice = voice;
      if (voice.lang) utter.lang = voice.lang;
    }
    utter.rate = clamp(state.prefs.rate, 0.5, 5.0, 1.05);
    utter.pitch = clamp(state.prefs.pitch, 0.7, 1.3, 1.0);
    utter.volume = clamp(state.prefs.volume, 0.0, 1.0, 1.0);

    utter.onstart = function () {
      if (mySession !== state.sessionId) return;
      state.isSpeaking = true;
      state.isPaused = false;
      startKeepAlive(mySession);
      updateDockUI();
    };

    utter.onend = function () {
      if (mySession !== state.sessionId) return;
      stopKeepAlive();
      state.chunkIndex += 1;
      if (state.chunkIndex < item.chunks.length) {
        speakCurrentChunk();
      } else if (state.itemIndex + 1 < state.queue.length) {
        state.itemIndex += 1;
        state.chunkIndex = 0;
        speakCurrentChunk();
      } else {
        finishPlayback();
      }
    };

    utter.onerror = function (ev) {
      if (mySession !== state.sessionId) return;
      stopKeepAlive();
      var code = ev && ev.error ? String(ev.error) : '';
      if (code === 'canceled' || code === 'interrupted') return;
      // Skip problematic chunk gracefully instead of halting the entire queue
      state.chunkIndex += 1;
      if (state.chunkIndex < item.chunks.length || state.itemIndex + 1 < state.queue.length) {
        setTimeout(function () {
          if (mySession === state.sessionId) speakCurrentChunk();
        }, 60);
      } else {
        finishPlayback();
      }
    };

    // Tiny delay prevents Chrome from dropping utterances immediately after cancel()
    setTimeout(function () {
      if (mySession !== state.sessionId) return;
      try {
        synth.speak(utter);
      } catch (e) {
        finishPlayback();
      }
    }, 18);
  }

  function finishPlayback() {
    state.sessionId += 1;
    stopKeepAlive();
    state.isSpeaking = false;
    state.isPaused = false;
    clearActiveHighlight();
    if (state.queue.length) {
      state.itemIndex = state.queue.length - 1;
      state.chunkIndex = Math.max(0, state.queue[state.itemIndex].chunks.length - 1);
    }
    updateDockUI();
  }

  function speakQueue(items) {
    ensureUI();
    if (!Array.isArray(items) || !items.length) {
      notify('Nothing readable found here.', 'gold');
      return false;
    }

    var normalized = [];
    for (var i = 0; i < items.length; i++) {
      var raw = items[i];
      if (!raw) continue;
      var txt = cleanForSpeech(raw.text || '');
      if (!txt) continue;
      var chunks = chunkText(txt, MAX_CHUNK_LEN);
      if (!chunks.length) continue;
      normalized.push({
        text: txt,
        title: String(raw.title || 'ANTI-PHILOSOPHY').trim(),
        subtitle: String(raw.subtitle || '').trim(),
        el: raw.el || raw.sourceEl || null,
        chunks: chunks
      });
    }

    if (!normalized.length) {
      notify('Nothing readable found here.', 'gold');
      return false;
    }

    state.queue = normalized;
    state.itemIndex = 0;
    state.chunkIndex = 0;
    rebuildChunkIndex();
    state.isOpen = true;
    state.isMinimized = false;
    state.prefs.minimized = false;
    savePrefs();
    speakCurrentChunk();
    return true;
  }

  function speakText(text, opts) {
    var o = opts || {};
    return speakQueue([{
      text: text,
      title: o.title || 'Reading Aloud',
      subtitle: o.subtitle || '',
      el: o.sourceEl || o.el || null
    }]);
  }

  function pause() {
    if (!synth || !state.isSpeaking || state.isPaused) return;
    stopKeepAlive();
    state.isPaused = true;
    try { synth.pause(); } catch (e) { /* ignore */ }
    updateDockUI();
  }

  function resume() {
    if (!synth) return;
    if (!state.queue.length) {
      readActiveTab();
      return;
    }
    if (!state.isSpeaking) {
      if (state.itemIndex >= state.queue.length) state.itemIndex = 0;
      if (state.chunkIndex >= state.queue[state.itemIndex].chunks.length) state.chunkIndex = 0;
      speakCurrentChunk();
      return;
    }
    if (state.isPaused) {
      state.isPaused = false;
      try { synth.resume(); } catch (e) { speakCurrentChunk(); }
      startKeepAlive(state.sessionId);
      updateDockUI();
    }
  }

  function togglePlay() {
    if (state.isSpeaking && !state.isPaused) pause();
    else resume();
  }

  function stop() {
    cancelSpeechOnly();
    state.isSpeaking = false;
    state.isPaused = false;
    state.chunkIndex = 0;
    state.itemIndex = 0;
    clearActiveHighlight();
    updateDockUI();
  }

  function prev() {
    if (!state.queue.length) return;
    if (state.chunkIndex > 0) {
      state.chunkIndex -= 1;
    } else if (state.itemIndex > 0) {
      state.itemIndex -= 1;
      state.chunkIndex = Math.max(0, state.queue[state.itemIndex].chunks.length - 1);
    } else {
      state.chunkIndex = 0;
    }
    speakCurrentChunk();
  }

  function next() {
    if (!state.queue.length) return;
    var item = state.queue[state.itemIndex];
    if (item && state.chunkIndex + 1 < item.chunks.length) {
      state.chunkIndex += 1;
    } else if (state.itemIndex + 1 < state.queue.length) {
      state.itemIndex += 1;
      state.chunkIndex = 0;
    } else {
      finishPlayback();
      return;
    }
    speakCurrentChunk();
  }

  function seek(fraction) {
    if (!state.totalChunks || !state.queue.length) return;
    var f = clamp(fraction, 0, 1, 0);
    var targetFlat = Math.min(state.totalChunks - 1, Math.floor(f * state.totalChunks));
    for (var i = state.queue.length - 1; i >= 0; i--) {
      if (targetFlat >= state.globalChunkOffset[i]) {
        state.itemIndex = i;
        state.chunkIndex = Math.max(0, Math.min(state.queue[i].chunks.length - 1, targetFlat - state.globalChunkOffset[i]));
        break;
      }
    }
    speakCurrentChunk();
  }

  function setRate(rate) {
    state.prefs.rate = clamp(rate, 0.5, 5.0, 1.05);
    savePrefs();
    updateDockUI();
    if (state.isSpeaking && !state.isPaused) speakCurrentChunk();
  }

  function cycleSpeed() {
    var cur = state.prefs.rate;
    var nextIdx = 0;
    for (var i = 0; i < SPEED_STEPS.length; i++) {
      if (SPEED_STEPS[i] > cur + 0.02) {
        nextIdx = i;
        break;
      }
    }
    setRate(SPEED_STEPS[nextIdx]);
  }

  function setPitch(pitch) {
    state.prefs.pitch = clamp(pitch, 0.7, 1.3, 1.0);
    savePrefs();
    updateDockUI();
    if (state.isSpeaking && !state.isPaused) speakCurrentChunk();
  }

  function setVolume(vol) {
    state.prefs.volume = clamp(vol, 0.0, 1.0, 1.0);
    savePrefs();
    updateDockUI();
    if (state.isSpeaking && !state.isPaused) speakCurrentChunk();
  }

  function setVoice(voiceURI) {
    state.prefs.voiceURI = String(voiceURI || '');
    savePrefs();
    renderVoiceSelect();
    if (state.isSpeaking && !state.isPaused) speakCurrentChunk();
  }

  function show() {
    ensureUI();
    state.isOpen = true;
    state.isMinimized = false;
    state.prefs.minimized = false;
    savePrefs();
    updateDockUI();
  }

  function hide() {
    stop();
    state.isOpen = false;
    state.popoverOpen = false;
    updateDockUI();
  }

  function toggleMinimize() {
    ensureUI();
    state.isMinimized = !state.isMinimized;
    state.prefs.minimized = state.isMinimized;
    if (state.isMinimized) state.popoverOpen = false;
    savePrefs();
    updateDockUI();
  }

  function toggleDock() {
    ensureUI();
    if (!state.isOpen || state.isMinimized) {
      show();
    } else {
      hide();
    }
  }

  /* -------------------------------------------------------------------------- */
  /*  Context-Aware Queue Builders & readActiveTab()                            */
  /* -------------------------------------------------------------------------- */

  function buildManuscriptQueue(startEl) {
    var paras = Array.prototype.slice.call(document.querySelectorAll('#tab-manuscript .mr-para'));
    if (!paras.length) return [];
    var startIdx = startEl ? paras.indexOf(startEl) : 0;
    if (startIdx < 0) startIdx = 0;

    var secBtn = document.querySelector('#tab-manuscript .mr-sec-btn.active');
    var secLabel = secBtn ? normalizeText(secBtn.textContent || 'Manuscript') : 'Manuscript';

    var items = [];
    for (var i = startIdx; i < paras.length; i++) {
      var p = paras[i];
      var text = extractCleanText(p);
      if (!text) continue;
      items.push({
        text: text,
        title: secLabel.slice(0, 48),
        subtitle: 'Para ' + (i + 1) + ' of ' + paras.length,
        el: p
      });
    }
    return items;
  }

  function buildDialecticQueue(startEl) {
    var cards = Array.prototype.slice.call(document.querySelectorAll('#tab-dialectic .ds-card'));
    if (!cards.length) return [];
    var startIdx = startEl ? cards.indexOf(startEl) : 0;
    if (startIdx < 0) startIdx = 0;

    var items = [];
    for (var i = startIdx; i < cards.length; i++) {
      var c = cards[i];
      var titleEl = c.querySelector('.ds-card-title');
      var cardTitle = titleEl ? normalizeText(titleEl.textContent) : ('Boardroom Ruling ' + (i + 1));
      var text = extractCleanText(c);
      if (!text) continue;
      items.push({
        text: text,
        title: cardTitle.slice(0, 52),
        subtitle: 'Dialectic ' + (i + 1) + ' of ' + cards.length,
        el: c
      });
    }
    return items;
  }

  function readActiveTab() {
    ensureUI();
    var activeTab = document.querySelector('.atelier-tab.is-active');
    var tabId = activeTab ? activeTab.id : '';

    if (tabId === 'tab-manuscript') {
      var msQueue = buildManuscriptQueue(null);
      if (msQueue.length) return speakQueue(msQueue);
    }

    if (tabId === 'tab-xray') {
      var proseStage = document.querySelector('#tab-xray .pxr-prose-stage');
      if (proseStage) {
        var xText = extractCleanText(proseStage);
        if (xText) {
          return speakText(xText, { title: 'Para X-Ray', subtitle: 'Focused paragraph', sourceEl: proseStage });
        }
      }
    }

    if (tabId === 'tab-dialectic') {
      var dsQueue = buildDialecticQueue(null);
      if (dsQueue.length) return speakQueue(dsQueue);
    }

    if (tabId === 'tab-models') {
      var dossier = document.querySelector('#tab-models .mm-dossier');
      if (dossier) {
        var mTitle = dossier.querySelector('.mm-dos-title');
        var mText = extractCleanText(dossier);
        if (mText) {
          return speakText(mText, {
            title: mTitle ? normalizeText(mTitle.textContent).slice(0, 52) : 'Mental Model',
            subtitle: 'Model Dossier',
            sourceEl: dossier
          });
        }
      }
    }

    if (tabId === 'tab-linelab') {
      var llDossier = document.querySelector('#tab-linelab .ll-dossier');
      var llPull = document.querySelector('#tab-linelab .ll-pullquote');
      var llTarget = llDossier || llPull;
      if (llTarget) {
        var llText = extractCleanText(llTarget);
        if (llText) {
          return speakText(llText, { title: 'Line Lab', subtitle: 'Selected line analysis', sourceEl: llTarget });
        }
      }
    }

    if (tabId === 'tab-atlas') {
      var adCards = Array.prototype.slice.call(document.querySelectorAll('#tab-atlas .ad-card, #tab-atlas .ad-triage-item'));
      var adQueue = [];
      for (var i = 0; i < adCards.length; i++) {
        var aText = extractCleanText(adCards[i]);
        if (aText.length < 20) continue;
        adQueue.push({
          text: aText,
          title: 'Editorial Atlas',
          subtitle: 'Card ' + (adQueue.length + 1),
          el: adCards[i]
        });
      }
      if (adQueue.length) return speakQueue(adQueue);
    }

    if (activeTab) {
      var fallback = extractCleanText(activeTab);
      if (fallback) {
        return speakText(fallback.slice(0, 4000), { title: 'Active View', subtitle: tabId.replace(/^tab-/, '') });
      }
    }

    notify('No readable content found on the active tab.', 'gold');
    return false;
  }

  /* -------------------------------------------------------------------------- */
  /*  Styles & Glassmorphic Dock UI                                             */
  /* -------------------------------------------------------------------------- */

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.tts-speaking-active {',
      '  outline: 1px solid rgba(56, 189, 248, 0.72) !important;',
      '  box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.16), 0 10px 28px rgba(0, 0, 0, 0.28) !important;',
      '  background: rgba(56, 189, 248, 0.08) !important;',
      '  border-radius: 9px;',
      '  transition: background 180ms ease, box-shadow 180ms ease, outline-color 180ms ease;',
      '}',

      '#' + DOCK_ID + ' {',
      '  position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 9400;',
      '  display: none; flex-direction: column; align-items: stretch; gap: 6px;',
      '  min-width: 320px; width: min(94vw, 820px); max-width: min(94vw, 820px);',
      '  padding: 10px 14px; border-radius: 16px;',
      '  background: var(--bg-panel-glass, rgba(15, 19, 28, 0.86));',
      '  backdrop-filter: blur(18px) saturate(140%);',
      '  -webkit-backdrop-filter: blur(18px) saturate(140%);',
      '  border: 1px solid var(--border-strong, rgba(148, 163, 184, 0.28));',
      '  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.07);',
      '  color: var(--ink-primary, #f1f5f9);',
      '  font-family: var(--font-sans, system-ui, -apple-system, sans-serif);',
      '  user-select: none;',
      '}',
      '#' + DOCK_ID + '.is-open { display: flex; }',
      '#' + DOCK_ID + '.is-minimized { display: none; }',
      '.tts-main-row { display: flex; align-items: center; gap: 12px; flex-wrap: nowrap; min-width: 0; }',
      '.tts-caption-line {',
      '  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;',
      '  padding-top: 6px; border-top: 1px solid var(--border-hairline, rgba(255, 255, 255, 0.09));',
      '  font-size: 12px; line-height: 1.4; color: var(--ink-secondary, #cbd5e1);',
      '  font-style: italic; letter-spacing: 0.01em;',
      '  user-select: text;',
      '}',
      '.tts-caption-line.is-empty { display: none; }',

      '.tts-eq-bars {',
      '  display: flex; align-items: flex-end; gap: 2.5px; height: 22px; width: 22px; flex: 0 0 22px;',
      '}',
      '.tts-eq-bars span {',
      '  display: block; width: 3px; height: 5px; border-radius: 2px;',
      '  background: linear-gradient(180deg, var(--accent-cyan, #38bdf8), var(--accent-gold, #f5b942));',
      '  opacity: 0.45; transition: height 160ms ease, opacity 160ms ease;',
      '}',
      '#' + DOCK_ID + '.is-playing .tts-eq-bars span {',
      '  opacity: 1; animation: atelierEqPulse 920ms ease-in-out infinite alternate;',
      '}',
      '#' + DOCK_ID + '.is-playing .tts-eq-bars span:nth-child(2) { animation-delay: 140ms; }',
      '#' + DOCK_ID + '.is-playing .tts-eq-bars span:nth-child(3) { animation-delay: 280ms; }',
      '#' + DOCK_ID + '.is-playing .tts-eq-bars span:nth-child(4) { animation-delay: 90ms; }',
      '#' + DOCK_ID + '.is-playing .tts-eq-bars span:nth-child(5) { animation-delay: 210ms; }',
      '@keyframes atelierEqPulse {',
      '  0% { height: 4px; }',
      '  50% { height: 18px; }',
      '  100% { height: 9px; }',
      '}',

      '.tts-meta { min-width: 120px; max-width: 210px; flex: 1 1 170px; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }',
      '.tts-meta-title { font-size: 12.5px; font-weight: 600; color: var(--ink-primary, #f1f5f9); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.tts-meta-row { display: flex; align-items: center; gap: 7px; font-family: var(--font-mono, monospace); font-size: 10.5px; color: var(--ink-muted, #94a3b8); white-space: nowrap; }',
      '.tts-counter { color: var(--accent-cyan, #38bdf8); font-weight: 600; }',
      '.tts-sub { overflow: hidden; text-overflow: ellipsis; }',

      '.tts-controls { display: flex; align-items: center; gap: 5px; flex: 0 0 auto; }',
      '.tts-icon-btn {',
      '  appearance: none; background: rgba(255, 255, 255, 0.05); color: var(--ink-primary, #f1f5f9);',
      '  border: 1px solid var(--border-hairline, rgba(255, 255, 255, 0.1));',
      '  border-radius: 9px; width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center;',
      '  font-size: 12.5px; cursor: pointer; transition: background 140ms ease, border-color 140ms ease, transform 100ms ease;',
      '}',
      '.tts-icon-btn:hover { background: rgba(56, 189, 248, 0.16); border-color: rgba(56, 189, 248, 0.45); }',
      '.tts-icon-btn:active { transform: scale(0.95); }',
      '.tts-play-btn {',
      '  width: 34px; height: 34px; border-radius: 50%;',
      '  background: linear-gradient(135deg, rgba(56, 189, 248, 0.28), rgba(245, 185, 66, 0.22));',
      '  border-color: rgba(56, 189, 248, 0.55); font-size: 13.5px;',
      '}',

      '.tts-scrubber {',
      '  position: relative; width: 110px; flex: 1 1 90px; height: 6px; border-radius: 999px;',
      '  background: rgba(255, 255, 255, 0.12); cursor: pointer; overflow: hidden;',
      '}',
      '.tts-scrubber-fill {',
      '  height: 100%; width: 0%; border-radius: 999px;',
      '  background: linear-gradient(90deg, var(--accent-cyan, #38bdf8), var(--accent-gold, #f5b942));',
      '  transition: width 180ms ease;',
      '}',

      '.tts-chip {',
      '  appearance: none; height: 28px; padding: 0 9px; border-radius: 999px;',
      '  background: rgba(245, 185, 66, 0.12); color: var(--accent-gold, #f5b942);',
      '  border: 1px solid rgba(245, 185, 66, 0.35); font-family: var(--font-mono, monospace);',
      '  font-size: 11px; font-weight: 600; cursor: pointer; flex: 0 0 auto;',
      '}',
      '.tts-chip:hover { background: rgba(245, 185, 66, 0.22); }',
      '.tts-voice-btn { background: rgba(56, 189, 248, 0.1); color: var(--accent-cyan, #38bdf8); border-color: rgba(56, 189, 248, 0.32); font-family: var(--font-sans, system-ui, sans-serif); }',

      '.tts-voice-popover {',
      '  position: absolute; right: 10px; bottom: calc(100% + 10px); width: 300px; max-width: 90vw;',
      '  display: none; flex-direction: column; gap: 10px; padding: 14px;',
      '  border-radius: 14px; background: var(--bg-panel, rgba(15, 19, 28, 0.96));',
      '  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);',
      '  border: 1px solid var(--border-strong, rgba(148, 163, 184, 0.3));',
      '  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.6); z-index: 9410;',
      '}',
      '.tts-voice-popover.is-open { display: flex; }',
      '.tts-pop-head { display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink-muted, #94a3b8); }',
      '.tts-pop-field { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; color: var(--ink-secondary, #cbd5e1); }',
      '.tts-pop-field label { display: flex; justify-content: space-between; align-items: center; }',
      '.tts-pop-input, .tts-pop-select {',
      '  width: 100%; box-sizing: border-box; background: var(--bg-input, rgba(255,255,255,0.06));',
      '  color: var(--ink-primary, #f1f5f9); border: 1px solid var(--border-subtle, rgba(255,255,255,0.14));',
      '  border-radius: 8px; padding: 6px 8px; font-size: 12px; outline: none;',
      '}',
      '.tts-pop-select option, .tts-pop-select optgroup { background: #121622; color: #f1f5f9; }',
      '.tts-sleep-row { display: flex; gap: 5px; }',
      '.tts-sleep-btn {',
      '  flex: 1; padding: 5px 0; border-radius: 7px; font-size: 11px; font-family: var(--font-mono, monospace);',
      '  background: rgba(255,255,255,0.05); color: var(--ink-primary, #f1f5f9);',
      '  border: 1px solid var(--border-hairline, rgba(255,255,255,0.12)); cursor: pointer;',
      '}',
      '.tts-sleep-btn.is-active { background: rgba(56, 189, 248, 0.2); border-color: var(--accent-cyan, #38bdf8); color: var(--accent-cyan, #38bdf8); }',

      '#' + RESTORE_ID + ' {',
      '  position: fixed; right: 18px; bottom: 18px; z-index: 9390; display: none; align-items: center; gap: 7px;',
      '  padding: 8px 13px; border-radius: 999px;',
      '  background: var(--bg-panel-glass, rgba(15, 19, 28, 0.88)); backdrop-filter: blur(14px);',
      '  border: 1px solid rgba(56, 189, 248, 0.45); color: var(--ink-primary, #f1f5f9);',
      '  font-family: var(--font-sans, system-ui, sans-serif); font-size: 12px; font-weight: 600;',
      '  box-shadow: 0 12px 30px rgba(0,0,0,0.45); cursor: pointer;',
      '}',
      '#' + RESTORE_ID + '.is-visible { display: inline-flex; }',

      '.tts-inline-btn {',
      '  appearance: none; display: inline-flex; align-items: center; justify-content: center;',
      '  width: 24px; height: 24px; border-radius: 7px; padding: 0; margin-left: 6px;',
      '  background: rgba(56, 189, 248, 0.1); color: var(--accent-cyan, #38bdf8);',
      '  border: 1px solid rgba(56, 189, 248, 0.28); font-size: 12px; line-height: 1;',
      '  cursor: pointer; vertical-align: middle; opacity: 0.72; transition: opacity 140ms ease, background 140ms ease, transform 100ms ease;',
      '}',
      '.tts-inline-btn:hover { opacity: 1; background: rgba(56, 189, 248, 0.22); transform: scale(1.06); }',
      '.mr-para > .tts-inline-btn { position: absolute; right: 10px; top: 6px; margin-left: 0; opacity: 0; }',
      '.mr-para:hover > .tts-inline-btn, .mr-para:focus-within > .tts-inline-btn, .mr-para.tts-speaking-active > .tts-inline-btn { opacity: 0.92; }',
      '.pxr-prose-stage { position: relative; }',
      '.pxr-prose-stage > .tts-inline-btn { position: absolute; right: 10px; top: 10px; z-index: 4; margin-left: 0; }',
      '.mm-dossier { position: relative; }',
      '.mm-dossier > .tts-inline-btn { position: absolute; right: 12px; top: 12px; z-index: 4; margin-left: 0; }',
      '.ds-card { position: relative; }',
      '.ds-card-head .tts-inline-btn { margin-left: auto; flex: 0 0 auto; }',

      '#' + SEL_PILL_ID + ' {',
      '  position: fixed; z-index: 9450; display: none; align-items: center; gap: 5px;',
      '  padding: 6px 12px; border-radius: 999px; transform: translate(-50%, -100%);',
      '  background: rgba(15, 23, 42, 0.95); color: #f8fafc;',
      '  border: 1px solid rgba(56, 189, 248, 0.6);',
      '  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);',
      '  font-family: var(--font-sans, system-ui, sans-serif); font-size: 12px; font-weight: 600;',
      '  cursor: pointer; white-space: nowrap;',
      '}',
      '#' + SEL_PILL_ID + '.is-visible { display: inline-flex; }',
      '#' + SEL_PILL_ID + ':hover { background: rgba(14, 116, 144, 0.96); }',

      '@media (max-width: 720px) {',
      '  #' + DOCK_ID + ' { gap: 6px; padding: 9px 11px; bottom: 10px; }',
      '  .tts-main-row { flex-wrap: wrap; gap: 8px; }',
      '  .tts-scrubber { order: 10; flex: 1 0 100%; width: 100%; }',
      '  .tts-meta { max-width: none; }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) {
          node.setAttribute(k, attrs[k]);
        }
      }
    }
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function ensureUI() {
    ensureStyles();
    if (!document.body) return;
    if (dom.dock && document.getElementById(DOCK_ID)) return;

    var dock = el('div', { id: DOCK_ID, role: 'region', 'aria-label': 'Audio Studio Player' });

    var eq = el('div', { class: 'tts-eq-bars', 'aria-hidden': 'true' });
    for (var i = 0; i < 5; i++) eq.appendChild(el('span'));

    var meta = el('div', { class: 'tts-meta' });
    var titleEl = el('div', { class: 'tts-meta-title' }, 'Audio Studio Ready');
    var metaRow = el('div', { class: 'tts-meta-row' });
    var counterEl = el('span', { class: 'tts-counter' }, '0 / 0');
    var subEl = el('span', { class: 'tts-sub' }, '');
    metaRow.appendChild(counterEl);
    metaRow.appendChild(subEl);
    meta.appendChild(titleEl);
    meta.appendChild(metaRow);

    var controls = el('div', { class: 'tts-controls' });
    var prevBtn = el('button', { type: 'button', class: 'tts-icon-btn', title: 'Previous chunk', 'aria-label': 'Previous chunk' }, '⏮');
    var playBtn = el('button', { type: 'button', class: 'tts-icon-btn tts-play-btn', title: 'Play / Pause', 'aria-label': 'Play or Pause' }, '▶');
    var nextBtn = el('button', { type: 'button', class: 'tts-icon-btn', title: 'Next chunk', 'aria-label': 'Next chunk' }, '⏭');
    var stopBtn = el('button', { type: 'button', class: 'tts-icon-btn', title: 'Stop', 'aria-label': 'Stop' }, '⏹');
    controls.appendChild(prevBtn);
    controls.appendChild(playBtn);
    controls.appendChild(nextBtn);
    controls.appendChild(stopBtn);

    var scrubber = el('div', { class: 'tts-scrubber', role: 'slider', 'aria-label': 'Playback progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', title: 'Click to scrub' });
    var scrubberFill = el('div', { class: 'tts-scrubber-fill' });
    scrubber.appendChild(scrubberFill);

    var speedBtn = el('button', { type: 'button', class: 'tts-chip', title: 'Cycle playback speed' }, formatRate(state.prefs.rate));
    var voiceBtn = el('button', { type: 'button', class: 'tts-chip tts-voice-btn', title: 'Voice, pitch, volume & sleep timer' }, 'Voice');

    var minBtn = el('button', { type: 'button', class: 'tts-icon-btn', title: 'Minimize player', 'aria-label': 'Minimize' }, '—');
    var closeBtn = el('button', { type: 'button', class: 'tts-icon-btn', title: 'Close & stop', 'aria-label': 'Close' }, '✕');

    // Voice & Pitch Popover
    var popover = el('div', { class: 'tts-voice-popover', role: 'dialog', 'aria-label': 'Voice settings' });
    var popHead = el('div', { class: 'tts-pop-head' });
    popHead.appendChild(el('span', null, 'Voice & Studio'));
    var sleepBadge = el('span', { style: 'color: var(--accent-cyan, #38bdf8);' }, '');
    popHead.appendChild(sleepBadge);

    var searchField = el('div', { class: 'tts-pop-field' });
    searchField.appendChild(el('label', { for: 'tts-voice-search' }, 'Voice'));
    var voiceSearch = el('input', { id: 'tts-voice-search', type: 'search', class: 'tts-pop-input', placeholder: 'Filter voices (Natural, Rishi, Google...)' });
    var voiceSelect = el('select', { id: 'tts-voice-select', class: 'tts-pop-select', 'aria-label': 'Select voice' });
    searchField.appendChild(voiceSearch);
    searchField.appendChild(voiceSelect);

    var pitchField = el('div', { class: 'tts-pop-field' });
    var pitchLabel = el('label', { for: 'tts-pitch-slider' });
    pitchLabel.appendChild(el('span', null, 'Pitch'));
    var pitchVal = el('span', { style: 'font-family: var(--font-mono, monospace);' }, state.prefs.pitch.toFixed(2));
    pitchLabel.appendChild(pitchVal);
    var pitchSlider = el('input', { id: 'tts-pitch-slider', type: 'range', min: '0.7', max: '1.3', step: '0.05', value: String(state.prefs.pitch) });
    pitchField.appendChild(pitchLabel);
    pitchField.appendChild(pitchSlider);

    var volField = el('div', { class: 'tts-pop-field' });
    var volLabel = el('label', { for: 'tts-vol-slider' });
    volLabel.appendChild(el('span', null, 'Volume'));
    var volumeVal = el('span', { style: 'font-family: var(--font-mono, monospace);' }, Math.round(state.prefs.volume * 100) + '%');
    volLabel.appendChild(volumeVal);
    var volumeSlider = el('input', { id: 'tts-vol-slider', type: 'range', min: '0', max: '1', step: '0.05', value: String(state.prefs.volume) });
    volField.appendChild(volLabel);
    volField.appendChild(volumeSlider);

    var sleepField = el('div', { class: 'tts-pop-field' });
    sleepField.appendChild(el('label', null, 'Sleep Timer'));
    var sleepRow = el('div', { class: 'tts-sleep-row' });
    for (var s = 0; s < SLEEP_OPTIONS.length; s++) {
      var mins = SLEEP_OPTIONS[s];
      var sb = el('button', { type: 'button', class: 'tts-sleep-btn', 'data-sleep': String(mins) }, mins === 0 ? 'Off' : mins + 'm');
      sleepRow.appendChild(sb);
    }
    sleepField.appendChild(sleepRow);

    popover.appendChild(popHead);
    popover.appendChild(searchField);
    popover.appendChild(pitchField);
    popover.appendChild(volField);
    popover.appendChild(sleepField);

    var mainRow = el('div', { class: 'tts-main-row' });
    mainRow.appendChild(eq);
    mainRow.appendChild(meta);
    mainRow.appendChild(controls);
    mainRow.appendChild(scrubber);
    mainRow.appendChild(speedBtn);
    mainRow.appendChild(voiceBtn);
    mainRow.appendChild(minBtn);
    mainRow.appendChild(closeBtn);

    var captionEl = el('div', { class: 'tts-caption-line is-empty', 'aria-live': 'polite' }, '');

    dock.appendChild(mainRow);
    dock.appendChild(captionEl);
    dock.appendChild(popover);

    var restoreBtn = el('button', { id: RESTORE_ID, type: 'button', title: 'Restore Audio Studio' }, '🔊 Audio Studio');
    var selPill = el('button', { id: SEL_PILL_ID, type: 'button', title: 'Read highlighted text aloud' }, '🔊 Read Selection');

    document.body.appendChild(dock);
    document.body.appendChild(restoreBtn);
    document.body.appendChild(selPill);

    dom.dock = dock;
    dom.restoreBtn = restoreBtn;
    dom.selPill = selPill;
    dom.eqBars = eq;
    dom.titleEl = titleEl;
    dom.subEl = subEl;
    dom.counterEl = counterEl;
    dom.captionEl = captionEl;
    dom.playBtn = playBtn;
    dom.prevBtn = prevBtn;
    dom.nextBtn = nextBtn;
    dom.stopBtn = stopBtn;
    dom.scrubber = scrubber;
    dom.scrubberFill = scrubberFill;
    dom.speedBtn = speedBtn;
    dom.voiceBtn = voiceBtn;
    dom.popover = popover;
    dom.voiceSearch = voiceSearch;
    dom.voiceSelect = voiceSelect;
    dom.pitchSlider = pitchSlider;
    dom.pitchVal = pitchVal;
    dom.volumeSlider = volumeSlider;
    dom.volumeVal = volumeVal;
    dom.sleepRow = sleepRow;
    dom.sleepBadge = sleepBadge;
    dom.minBtn = minBtn;
    dom.closeBtn = closeBtn;

    // Wire events
    prevBtn.addEventListener('click', prev);
    playBtn.addEventListener('click', togglePlay);
    nextBtn.addEventListener('click', next);
    stopBtn.addEventListener('click', stop);
    speedBtn.addEventListener('click', cycleSpeed);
    minBtn.addEventListener('click', toggleMinimize);
    closeBtn.addEventListener('click', hide);
    restoreBtn.addEventListener('click', show);

    scrubber.addEventListener('click', function (ev) {
      var rect = scrubber.getBoundingClientRect();
      if (!rect.width) return;
      seek((ev.clientX - rect.left) / rect.width);
    });

    voiceBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      state.popoverOpen = !state.popoverOpen;
      if (state.popoverOpen) refreshVoices();
      updateDockUI();
    });

    voiceSearch.addEventListener('input', function () {
      state.voiceFilter = voiceSearch.value || '';
      renderVoiceSelect();
    });

    voiceSelect.addEventListener('change', function () {
      setVoice(voiceSelect.value);
    });

    pitchSlider.addEventListener('input', function () {
      setPitch(parseFloat(pitchSlider.value));
    });

    volumeSlider.addEventListener('input', function () {
      setVolume(parseFloat(volumeSlider.value));
    });

    sleepRow.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.tts-sleep-btn') : null;
      if (!btn) return;
      setSleepTimer(parseInt(btn.getAttribute('data-sleep'), 10) || 0);
    });

    selPill.addEventListener('mousedown', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
    });

    selPill.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      var txt = state.selectionText;
      hideSelectionPill();
      if (txt && txt.length >= MIN_SELECTION_LEN) {
        speakText(txt, { title: 'Selected Passage', subtitle: txt.length + ' chars' });
      }
    });

    document.addEventListener('click', function (ev) {
      if (state.popoverOpen && dom.dock && !dom.dock.contains(ev.target)) {
        state.popoverOpen = false;
        updateDockUI();
      }
    });

    renderVoiceSelect();
    updateSleepUI();
    updateDockUI();
  }

  function renderVoiceSelect() {
    if (!dom.voiceSelect) return;
    var select = dom.voiceSelect;
    while (select.firstChild) select.removeChild(select.firstChild);

    var q = normalizeText(state.voiceFilter).toLowerCase();
    var groups = {};
    var groupOrder = ['English (India)', 'English (US)', 'English (UK)', 'English (Other)', 'Other Languages'];

    var list = state.rankedVoices;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var label = v.name + ' (' + v.lang + ')';
      if (q && label.toLowerCase().indexOf(q) === -1) continue;
      var g = voiceGroupLabel(v.lang);
      if (!groups[g]) groups[g] = [];
      groups[g].push(v);
    }

    var added = 0;
    for (var gi = 0; gi < groupOrder.length; gi++) {
      var gName = groupOrder[gi];
      var gList = groups[gName];
      if (!gList || !gList.length) continue;
      var optGroup = el('optgroup', { label: gName });
      for (var vi = 0; vi < gList.length; vi++) {
        var voice = gList[vi];
        var opt = el('option', { value: voice.voiceURI }, voice.name + ' · ' + voice.lang);
        if (voice.voiceURI === state.prefs.voiceURI) opt.selected = true;
        optGroup.appendChild(opt);
        added++;
      }
      select.appendChild(optGroup);
    }

    if (!added) {
      select.appendChild(el('option', { value: '' }, state.rankedVoices.length ? 'No matching voices' : 'No system voices found'));
    }
  }

  function updateSleepUI() {
    if (!dom.sleepRow) return;
    var btns = dom.sleepRow.querySelectorAll('.tts-sleep-btn');
    for (var i = 0; i < btns.length; i++) {
      var m = parseInt(btns[i].getAttribute('data-sleep'), 10) || 0;
      btns[i].classList.toggle('is-active', m === state.sleepMinutes);
    }
    if (dom.sleepBadge) {
      if (state.sleepEndsAt > Date.now()) {
        var rem = Math.max(1, Math.ceil((state.sleepEndsAt - Date.now()) / 60000));
        dom.sleepBadge.textContent = 'Sleep: ' + rem + 'm';
      } else {
        dom.sleepBadge.textContent = '';
      }
    }
  }

  function updateDockUI() {
    if (!dom.dock) return;
    var isPlaying = state.isSpeaking && !state.isPaused;
    dom.dock.classList.toggle('is-open', state.isOpen);
    dom.dock.classList.toggle('is-minimized', state.isMinimized);
    dom.dock.classList.toggle('is-playing', isPlaying);
    dom.restoreBtn.classList.toggle('is-visible', state.isOpen && state.isMinimized);
    dom.popover.classList.toggle('is-open', state.popoverOpen && state.isOpen && !state.isMinimized);

    var item = state.queue[state.itemIndex];
    dom.titleEl.textContent = item ? item.title : 'Audio Studio Ready';
    dom.subEl.textContent = item && item.subtitle ? item.subtitle : '';

    if (dom.captionEl) {
      var activeChunk = (item && item.chunks && item.chunks[state.chunkIndex]) ? item.chunks[state.chunkIndex] : '';
      dom.captionEl.textContent = activeChunk;
      dom.captionEl.classList.toggle('is-empty', !activeChunk);
    }

    var pos = getFlatChunkPosition();
    dom.counterEl.textContent = state.totalChunks ? (pos + ' / ' + state.totalChunks) : '0 / 0';
    var pct = state.totalChunks ? Math.round((pos / state.totalChunks) * 100) : 0;
    dom.scrubberFill.style.width = pct + '%';
    dom.scrubber.setAttribute('aria-valuenow', String(pct));

    dom.playBtn.textContent = isPlaying ? '⏸' : '▶';
    dom.playBtn.title = isPlaying ? 'Pause' : 'Play';
    dom.speedBtn.textContent = formatRate(state.prefs.rate);
    dom.pitchSlider.value = String(state.prefs.pitch);
    dom.pitchVal.textContent = state.prefs.pitch.toFixed(2);
    dom.volumeSlider.value = String(state.prefs.volume);
    dom.volumeVal.textContent = Math.round(state.prefs.volume * 100) + '%';
  }

  /* -------------------------------------------------------------------------- */
  /*  Auto-Injected Inline 🔊 Buttons (idempotent MutationObserver)             */
  /* -------------------------------------------------------------------------- */

  function makeInlineBtn(kind, title) {
    return el('button', {
      type: 'button',
      class: 'tts-inline-btn',
      'data-tts-kind': kind,
      title: title,
      'aria-label': title
    }, '🔊');
  }

  function injectInlineButtons() {
    if (!document.body) return;

    // Manuscript paragraphs
    var paras = document.querySelectorAll('.mr-para');
    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (p.dataset.ttsInjected === '1' || p.querySelector(':scope > .tts-inline-btn')) continue;
      p.dataset.ttsInjected = '1';
      p.appendChild(makeInlineBtn('manuscript', 'Read chapter from this paragraph'));
    }

    // Dialectic / Boardroom ruling cards
    var cards = document.querySelectorAll('.ds-card');
    for (var j = 0; j < cards.length; j++) {
      var c = cards[j];
      if (c.dataset.ttsInjected === '1' || c.querySelector('.tts-inline-btn')) continue;
      var head = c.querySelector('.ds-card-head');
      c.dataset.ttsInjected = '1';
      var btn = makeInlineBtn('dialectic', 'Read rulings from this card');
      if (head) head.appendChild(btn);
      else c.appendChild(btn);
    }

    // Para X-Ray prose stage
    var stages = document.querySelectorAll('.pxr-prose-stage');
    for (var k = 0; k < stages.length; k++) {
      var st = stages[k];
      if (st.dataset.ttsInjected === '1' || st.querySelector(':scope > .tts-inline-btn')) continue;
      st.dataset.ttsInjected = '1';
      st.appendChild(makeInlineBtn('xray', 'Read Para X-Ray prose aloud'));
    }

    // Mental Model detail panels
    var dossiers = document.querySelectorAll('.mm-dossier');
    for (var m = 0; m < dossiers.length; m++) {
      var d = dossiers[m];
      if (d.dataset.ttsInjected === '1' || d.querySelector(':scope > .tts-inline-btn')) continue;
      d.dataset.ttsInjected = '1';
      d.appendChild(makeInlineBtn('model', 'Read mental model dossier aloud'));
    }
  }

  function scheduleInject() {
    if (state.injectScheduled) return;
    state.injectScheduled = true;
    setTimeout(function () {
      state.injectScheduled = false;
      injectInlineButtons();
    }, 120);
  }

  function bindDelegatedInlineClicks() {
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.tts-inline-btn') : null;
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();

      var kind = btn.getAttribute('data-tts-kind');
      if (kind === 'manuscript') {
        var para = btn.closest('.mr-para');
        var q = buildManuscriptQueue(para);
        if (q.length) speakQueue(q);
      } else if (kind === 'dialectic') {
        var card = btn.closest('.ds-card');
        var dq = buildDialecticQueue(card);
        if (dq.length) speakQueue(dq);
      } else if (kind === 'xray') {
        var stage = btn.closest('.pxr-prose-stage');
        var xTxt = extractCleanText(stage);
        if (xTxt) speakText(xTxt, { title: 'Para X-Ray', subtitle: 'Focused paragraph', sourceEl: stage });
      } else if (kind === 'model') {
        var dos = btn.closest('.mm-dossier');
        var mTitle = dos ? dos.querySelector('.mm-dos-title') : null;
        var mTxt = extractCleanText(dos);
        if (mTxt) {
          speakText(mTxt, {
            title: mTitle ? normalizeText(mTitle.textContent).slice(0, 52) : 'Mental Model',
            subtitle: 'Model Dossier',
            sourceEl: dos
          });
        }
      }
    });
  }

  function startObserver() {
    if (state.observer || typeof MutationObserver === 'undefined' || !document.body) return;
    state.observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        if (mutations[i].addedNodes && mutations[i].addedNodes.length) {
          scheduleInject();
          return;
        }
      }
    });
    state.observer.observe(document.body, { childList: true, subtree: true });
  }

  /* -------------------------------------------------------------------------- */
  /*  Text-Selection Floating Pill (#atelier-selection-tts-pill)                */
  /* -------------------------------------------------------------------------- */

  function hideSelectionPill() {
    state.selectionText = '';
    if (dom.selPill) dom.selPill.classList.remove('is-visible');
  }

  function updateSelectionPill() {
    if (!dom.selPill || !global.getSelection) return;
    var sel = global.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideSelectionPill();
      return;
    }

    var text = normalizeText(sel.toString());
    if (text.length < MIN_SELECTION_LEN) {
      hideSelectionPill();
      return;
    }

    var anchor = sel.anchorNode;
    var anchorEl = anchor && anchor.nodeType === 1 ? anchor : (anchor ? anchor.parentElement : null);
    if (anchorEl && ((dom.dock && dom.dock.contains(anchorEl)) || (dom.selPill && dom.selPill.contains(anchorEl)))) {
      hideSelectionPill();
      return;
    }

    var range = sel.getRangeAt(0);
    var rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideSelectionPill();
      return;
    }

    state.selectionText = text;
    var x = Math.min(global.innerWidth - 90, Math.max(90, rect.left + rect.width / 2));
    var y = Math.max(46, rect.top - 10);
    dom.selPill.style.left = x + 'px';
    dom.selPill.style.top = y + 'px';
    dom.selPill.classList.add('is-visible');
  }

  function bindSelectionListener() {
    function scheduleSelectionCheck() {
      if (state.selectionTimer) clearTimeout(state.selectionTimer);
      state.selectionTimer = setTimeout(updateSelectionPill, 90);
    }
    document.addEventListener('mouseup', scheduleSelectionCheck);
    document.addEventListener('keyup', scheduleSelectionCheck);
    document.addEventListener('selectionchange', scheduleSelectionCheck);
    global.addEventListener('scroll', hideSelectionPill, true);
    function isEditableTarget(node) {
      if (!node || node.nodeType !== 1) return false;
      var tag = String(node.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
      if (node.isContentEditable) return true;
      if (node.closest && node.closest('input, textarea, select, [contenteditable]')) return true;
      return false;
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        hideSelectionPill();
        if (state.popoverOpen) {
          state.popoverOpen = false;
          updateDockUI();
        }
        return;
      }

      if (!dom.dock || !dom.dock.classList.contains('is-open')) return;
      if (isEditableTarget(ev.target) || isEditableTarget(document.activeElement)) return;

      if ((ev.code === 'Space' || ev.key === ' ') && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.shiftKey) {
        if (ev.repeat) return;
        ev.preventDefault();
        togglePlay();
      } else if (ev.altKey && !ev.ctrlKey && !ev.metaKey && ev.key === 'ArrowRight') {
        ev.preventDefault();
        next();
      } else if (ev.altKey && !ev.ctrlKey && !ev.metaKey && ev.key === 'ArrowLeft') {
        ev.preventDefault();
        prev();
      }
    });
  }

  /* -------------------------------------------------------------------------- */
  /*  Initialization                                                            */
  /* -------------------------------------------------------------------------- */

  function init() {
    ensureUI();
    refreshVoices();
    if (synth) {
      try {
        if (typeof synth.addEventListener === 'function') {
          synth.addEventListener('voiceschanged', refreshVoices);
        } else {
          synth.onvoiceschanged = refreshVoices;
        }
      } catch (e) { /* ignore */ }
      setTimeout(refreshVoices, 350);
    }
    injectInlineButtons();
    bindDelegatedInlineClicks();
    bindSelectionListener();
    startObserver();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.AtelierTTS = {
    speakText: speakText,
    speakQueue: speakQueue,
    readActiveTab: readActiveTab,
    pause: pause,
    resume: resume,
    togglePlay: togglePlay,
    stop: stop,
    prev: prev,
    next: next,
    seek: seek,
    cycleSpeed: cycleSpeed,
    setRate: setRate,
    setPitch: setPitch,
    setVolume: setVolume,
    setVoice: setVoice,
    setSleepTimer: setSleepTimer,
    show: show,
    hide: hide,
    toggleDock: toggleDock,
    toggleMinimize: toggleMinimize,
    cleanForSpeech: cleanForSpeech,
    chunkText: chunkText,
    getVoices: function () { return state.rankedVoices.slice(); },
    getState: function () {
      return {
        isSpeaking: state.isSpeaking,
        isPaused: state.isPaused,
        isOpen: state.isOpen,
        isMinimized: state.isMinimized,
        itemIndex: state.itemIndex,
        queueLength: state.queue.length,
        chunkPosition: getFlatChunkPosition(),
        totalChunks: state.totalChunks,
        rate: state.prefs.rate,
        pitch: state.prefs.pitch,
        volume: state.prefs.volume,
        voiceURI: state.prefs.voiceURI,
        sleepMinutes: state.sleepMinutes
      };
    },
    refreshInlineButtons: injectInlineButtons
  };
})(window);
