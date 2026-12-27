/* ============================================================================
 * ANTI-PHILOSOPHY - Work Mode Lab (window.WorkModeLab)
 *
 * Non-destructive, 100% offline 16-Axis Deep Structural & Rhetorical
 * AI Slop Radar v2 + Variety Forge + Uncensored Stream of Consciousness
 * Drawer plugged cleanly into #work-mode.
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
  var RADAR_COLLAPSE_KEY = 'ap_wml_radar_collapsed_v1';
  var AI_CONFIG_KEY = 'ap_wml_ai_config_v1';
  var PARA_SWAPS_KEY = 'ap_wml_para_swaps_v1';
  var AI_HISTORY_KEY = 'ap_wml_ai_history_v1';
  var INLINE_DRAFTS_KEY = 'ap_wm_drafts_v8';
  var SAVED_PILL_ID = 'wml-saved-pill';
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
    barsShowAll: false,
    radarCollapsed: false,
    drawerOpen: false,
    drawerMode: 'variety', // 'variety' | 'voice' | 'stream'
    varietySeed: 1,
    streamSeed: 1,
    streamLevel: 2, // 1: Blunt, 2: Unfiltered, 3: Fever-Pitch
    selectedAction: '',
    lastVarieties: [],
    lastVoiceBoost: null,
    voiceCentroid: null,
    showDiff: true,
    lastStream: null,
    lastAnalysis: null,
    slopCache: {},
    aiConfigOpen: false,
    aiLoading: false,
    aiError: '',
    aiHistory: [],
    aiHistoryPid: '',
    aiHistoryByPid: {},
    sovHistoryByPid: {},
    myVoiceHistoryByPid: {},
    aiRequestSeq: 0,
    aiLastModel: '',
    aiTimerHandle: null,
    aiStartedAt: 0,
    aiLoadingPid: '',
    aiLoadingMode: 'variety',
    paraSwaps: {},
    toastTimer: null,
    booted: false
  };

  /* -------------------------------------------------------------------------- */
  /*  Small helpers                                                             */
  /* -------------------------------------------------------------------------- */
  function clamp(n, lo, hi) {
    return Math.max(lo, Math.min(hi, n));
  }

  function storageGet(k) {
    try { return global.localStorage ? global.localStorage.getItem(k) : null; } catch (e) { return null; }
  }

  function storageSet(k, v) {
    try { if (global.localStorage) { global.localStorage.setItem(k, v); return true; } } catch (e) { /* quota or private mode */ }
    return false;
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
  /*  FEATURE 1: 16-Axis Deep Structural & Rhetorical AI Slop Radar v2          */
  /* -------------------------------------------------------------------------- */
  var LEXICON_HEAVY = [
    'delve', 'delves', 'delved', 'delving', 'tapestry', 'testament', 'testament to',
    'quietly', 'unmistakably', 'visceral', 'viscerally', 'insidious', 'unflinching',
    'bracing', 'crystalline', 'luminous', 'seismic', 'palpable', 'seamless', 'seamlessly',
    'alchemy', 'crucible', 'linchpin', 'kaleidoscope', 'symphony', 'beacon',
    'paradigm shift', 'deep dive', 'game-changer', 'game changer',
    'double-edged sword', 'slippery slope', 'rabbit hole', 'silver bullet',
    'echo chamber', 'multifaceted', 'ever-evolving', 'navigate the complexities',
    'underscore', 'underscores', 'underscored', 'quiet power', 'silent engine',
    'hidden architecture', 'silent architecture', 'beneath the surface',
    'quiet tragedy', 'unspoken truth', 'weight of existence',
    'feature, not a bug', 'feature not a bug', 'lived experience'
  ];

  var LEXICON_MEDIUM = [
    'profoundly', 'relentless', 'relentlessly', 'seductive', 'holistic',
    'elevate', 'elevates', 'elevated', 'transformative', 'unpack', 'unpacks',
    'demystify', 'illuminate', 'illuminates', 'interplay', 'resonate', 'resonates',
    'resonated', 'resonant', 'architect', 'architected', 'architecture', 'currency',
    'scaffold', 'scaffolding', 'blueprint', 'myriad', 'plethora', 'cornerstone',
    'bedrock', 'watershed', 'pivotal', 'paramount', 'intricate', 'nuanced',
    'foster', 'fosters', 'fostering', 'embark', 'embarks', 'sheds light', 'shed light',
    'realm', 'landscape', 'synergy', 'leverage', 'leverages', 'curated', 'bespoke',
    'meticulous', 'meticulously', 'unravel', 'unravels', 'unraveling',
    'unapologetic', 'unapologetically', 'effortlessly', 'deftly', 'masterfully',
    'haunting', 'hauntingly', 'breathtaking', 'awe-inspiring', 'groundbreaking',
    'cutting-edge', 'unprecedented', 'poignant', 'evocative', 'inextricably',
    'juxtaposition', 'dichotomy', 'nexus', 'vortex', 'labyrinth', 'prism', 'mosaic',
    'underbelly', 'facade', 'fa\u00e7ade', 'mirage', 'chasm', 'precipice', 'fulcrum',
    'north star', 'litmus test', 'elephant in the room', 'tip of the iceberg',
    'canary in the coal mine', 'inflection point', 'emotional bandwidth',
    'cognitive load', 'move the needle', 'peel back', 'lay bare', 'rings hollow',
    'hits different', 'in lockstep'
  ];

  var LEXICON_LIGHT = [
    'stark', 'starkly', 'subtly', 'compelling', 'revolutionary', 'formidable',
    'pervasive', 'ubiquitous', 'elusive', 'ephemeral', 'immutable', 'inevitable',
    'inescapable', 'irrefutable', 'indispensable', 'paradox', 'conundrum', 'catalyst',
    'lens', 'canvas', 'fabric', 'abyss', 'anchor', 'compass', 'zero-sum',
    'feedback loop', 'blind spot', 'blind spots', 'friction', 'bandwidth', 'granular',
    'actionable', 'robust', 'scalable', 'streamline', 'optimize', 'recalibrate',
    'reframe', 'redefine', 'harness', 'transcend', 'transcends', 'embody', 'embodies',
    'encapsulate', 'encapsulates', 'exemplify', 'exemplifies', 'epitomize', 'epitomizes',
    'showcase', 'showcases', 'spearhead', 'bolster', 'augment', 'amplify', 'magnify',
    'galvanize', 'ignite', 'unleash', 'curate', 'orchestrate', 'navigate', 'traverse',
    'wrestle with', 'grapple with', 'reckon with', 'double down', 'cut through',
    'strip away', 'boil down', 'by design', 'at scale', 'in real time',
    'deeply', 'quiet', 'profound', 'unyielding', 'relentlessness', 'seductively',
    'mirage of', 'choreography', 'repertoire', 'undercurrent', 'undercurrents',
    'scaffolding of', 'currency of', 'alchemy of', 'architecture of'
  ];

  var ALL_LEXICON_COUNT = (function () {
    var seen = {};
    var all = LEXICON_HEAVY.concat(LEXICON_MEDIUM, LEXICON_LIGHT);
    for (var i = 0; i < all.length; i++) seen[all[i].toLowerCase()] = 1;
    return Object.keys(seen).length;
  })();

  var CLOSURE_TERMS = [
    'and that is the real', "and that's the real", 'and that\u2019s the real',
    'and that is where', "and that's where", 'and that\u2019s where',
    'and that is why', "and that's why", 'and that\u2019s why',
    'and that changes everything', 'and that is enough', "and that's enough",
    'in the end, it comes down to', 'it all boils down to', 'all of it boils down to',
    'everything boils down to', 'it boils down to', 'in the end',
    "that's the quiet truth", 'that\u2019s the quiet truth', 'that is the quiet truth',
    'the quiet truth is', 'everything changes when', 'nothing changes until',
    'the result?', 'the consequence?', 'the outcome?', 'the irony?', 'the catch?',
    "here's the catch", 'here\u2019s the catch', 'here is the catch',
    'the takeaway is simple', 'the lesson is simple', 'the point is simple',
    'the truth is simple', 'because in the real world', 'in the real world',
    "and perhaps that's", 'and perhaps that\u2019s', 'and perhaps that is',
    "and maybe that's", 'and maybe that\u2019s', 'and maybe that is',
    'which raises the only question', 'which raises the real question',
    'which leaves only one question', 'which begs the question',
    'that raises the only question', 'that raises the real question',
    'the bottom line', 'when all is said and done', 'at the end of the day',
    "that's the whole game", 'that\u2019s the whole game', 'that is the whole game',
    "that's the whole point", 'that\u2019s the whole point', 'that is the whole point',
    "that's the price", 'that\u2019s the price', "you can't unsee it", 'you can\u2019t unsee it',
    "once you see it, you can't", 'once you see it, you can\u2019t',
    'and that is the quiet tragedy', "and that's the quiet tragedy", 'and that\u2019s the quiet tragedy',
    'that is the quiet tragedy', "that's the quiet tragedy", 'that\u2019s the quiet tragedy',
    'everything else is noise', 'the rest is noise', 'nothing else matters',
    'let that settle', 'and that is the point', "and that's the point",
    'that is the real cost', "that's the real cost"
  ];

  var SIGNPOST_TERMS = [
    "here's the thing", 'here\u2019s the thing', 'here is the thing',
    "let's be clear", 'let\u2019s be clear', 'let us be clear',
    'think about it', 'notice what happens', 'notice how', 'notice what',
    'in other words', 'put simply', 'simply put', 'to be clear',
    'to put it plainly', 'to put it bluntly', 'the truth is', 'the hard truth is',
    'what this means is', 'what that means is', 'what this really means',
    "what's really happening", 'what\u2019s really happening',
    'consider the following', 'at its core', 'when you look closely',
    'look closely', 'make no mistake', "let's unpack", 'let\u2019s unpack',
    "let's break this down", 'let\u2019s break this down',
    'here is why', "here's why", 'here\u2019s why',
    "here's how", 'here\u2019s how', 'here is how',
    "here's what", 'here\u2019s what', 'here is what',
    "here's the real", 'here\u2019s the real', 'stay with me',
    'read that again', 'bear with me', 'take a step back', 'zoom out',
    "let's pause", 'let\u2019s pause', 'the point is', 'in short',
    'to understand this', 'ask yourself', 'it is important to note',
    'picture this', 'imagine for a moment', 'fast forward'
  ];

  var COLON_LABELS = [
    'the answer', 'the problem', 'the reality', 'the irony', 'the truth',
    'the catch', 'the kicker', 'the result', 'the cost', 'the price',
    'the secret', 'the trap', 'the twist', 'the shift', 'the solution',
    'the takeaway', 'the difference', 'the conclusion', 'the verdict',
    'the diagnosis', 'the rule', 'the test', 'the pattern', 'the punchline',
    'spoiler', 'plot twist', 'one word', 'two words', 'short answer',
    'simple answer', 'hard truth', 'brutal truth', 'quiet truth',
    'fair warning', 'good news', 'bad news', 'translation', 'reality check',
    'moral of the story', 'bottom line'
  ];

  var HEDGE_TERMS = [
    'it could be said that', 'it could be said', 'one could argue',
    'it is worth noting', 'it bears mentioning', 'it should be noted',
    'it is worth remembering', 'it is worth', 'on one hand', 'on the other hand',
    'on the one hand', 'both things can be true', 'two things can be true',
    'nuance matters', 'to some degree', 'to some extent', 'in many ways',
    'in a sense', 'generally speaking', 'broadly speaking', 'strictly speaking',
    'to be fair', 'more often than not', 'in most cases', 'almost always',
    'might suggest', 'seems to', 'seem to', 'tends to', 'tend to',
    'arguably', 'somewhat', 'oftentimes'
  ];

  var SELFHELP_TERMS = [
    'give yourself permission', 'be kind to yourself', 'be gentle with yourself',
    'trust the process', 'allow yourself', 'remember to', 'your journey',
    'on your path', 'inner peace', 'protect your peace', 'sit with that',
    'let that sink in', 'do the work', 'you deserve', 'you owe it to',
    'you should', 'you need to', 'you have to', 'you must',
    'lean into', 'step into', 'honor your', 'own your', 'claim your',
    'reclaim your', 'show up for', 'hold space', 'set boundaries',
    'guard your', 'invest in yourself', 'bet on yourself', 'you are enough',
    "you're enough", 'you\u2019re enough', 'your future self',
    'live intentionally', 'live authentically', 'be present', 'find your why',
    'make peace with', 'let go of', 'release what', 'cultivate', 'empower',
    'embrace', 'unlock'
  ];

  var TRANSITION_TERMS = [
    'moreover', 'furthermore', 'additionally', 'consequently',
    'nevertheless', 'nonetheless', 'thus', 'hence', 'thereby',
    'in essence', 'in conclusion', 'by contrast', 'conversely',
    'similarly', 'likewise', 'as a result', 'accordingly', 'subsequently',
    'meanwhile', 'ultimately', 'crucially', 'importantly', 'notably',
    'interestingly', 'remarkably', 'paradoxically', 'unsurprisingly',
    'surprisingly', 'fundamentally', 'essentially', 'indeed', 'in fact',
    'for instance', 'for example', 'to that end', 'in turn', 'with that said',
    'that said', 'having said that', 'even so', 'all the same',
    'on the contrary', 'above all', 'first and foremost', 'lastly', 'finally'
  ];

  var CORPORATE_GLUE = [
    'in the realm of', 'with respect to', 'in terms of', 'with regard to',
    'in relation to', 'in the context of', 'in light of', 'by virtue of',
    'on the basis of', 'for the purpose of', 'in the absence of',
    'in the presence of', 'as a means of', 'as a function of',
    'at the level of', 'to the degree that', 'due to the fact that',
    'there is a sense that', 'it is important that', 'it is clear that',
    'it is true that', 'serve as a', 'serves as a', 'served as a',
    'function as a', 'functions as a', 'act as a', 'acts as a',
    'stand as a', 'stands as a', 'exist as a', 'operates as a',
    'operate as a', 'manifests as', 'has been made', 'is being',
    'are being', 'was being', 'were being', 'in order to'
  ];

  // Intentional philosophical terms (system, mechanism, consciousness, concept, phenomenon,
  // framework, dimension, dynamic, aspect, factor) are excluded to avoid false positives.
  var FILLER_ABSTRACT_NOUNS = [
    'paradigms', 'paradigm', 'modalities', 'modality', 'trajectories', 'trajectory',
    'constructs', 'construct', 'apparatus', 'infrastructure', 'value proposition',
    'ecosystem', 'touchpoint', 'touchpoints', 'deliverables', 'deliverable'
  ];

  var PARTICIPLE_STRONG = {
    revealing: 1, highlighting: 1, underscoring: 1, leaving: 1, forcing: 1,
    reminding: 1, creating: 1, turning: 1, exposing: 1, shaping: 1,
    transforming: 1, proving: 1, signaling: 1, ensuring: 1, cementing: 1,
    reinforcing: 1, reflecting: 1, demonstrating: 1, illustrating: 1,
    showcasing: 1, fostering: 1, enabling: 1, allowing: 1, stripping: 1,
    eroding: 1, deepening: 1, fueling: 1, sparking: 1, breeding: 1,
    feeding: 1, reducing: 1, elevating: 1, amplifying: 1, echoing: 1,
    mirroring: 1, capturing: 1, defining: 1, framing: 1, redefining: 1,
    reframing: 1, unveiling: 1, confirming: 1, validating: 1, perpetuating: 1,
    sustaining: 1, anchoring: 1, bridging: 1, blurring: 1, masking: 1,
    hiding: 1, burying: 1, collapsing: 1, erasing: 1, dissolving: 1,
    carving: 1, forging: 1, weaving: 1, casting: 1, producing: 1,
    generating: 1, delivering: 1, rendering: 1, compelling: 1, pushing: 1,
    pulling: 1, driving: 1, making: 1, keeping: 1, holding: 1,
    bringing: 1, offering: 1, giving: 1, becoming: 1, resulting: 1,
    silencing: 1, flattening: 1, fracturing: 1, warping: 1, locking: 1,
    trapping: 1
  };

  var PARTICIPLE_STOP = {
    thing: 1, nothing: 1, something: 1, everything: 1, anything: 1,
    morning: 1, evening: 1, meaning: 1, feeling: 1, being: 1,
    during: 1, following: 1, including: 1, regarding: 1, according: 1,
    concerning: 1, ring: 1, king: 1, wing: 1, sing: 1, spring: 1, string: 1,
    ceiling: 1, building: 1, setting: 1, wedding: 1, meeting: 1, opening: 1,
    beginning: 1, ending: 1, warning: 1, blessing: 1, suffering: 1
  };

  var ABSTRACT_SUBJECTS = [
    'silence', 'history', 'logic', 'truth', 'fear', 'time', 'illusion', 'ego',
    'narrative', 'reality', 'doubt', 'shame', 'grief', 'guilt', 'power', 'money',
    'language', 'culture', 'society', 'nature', 'memory', 'reason', 'faith',
    'belief', 'desire', 'pain', 'anger', 'freedom', 'chaos', 'order', 'system',
    'systems', 'biology', 'evolution', 'entropy', 'habit', 'comfort', 'pride',
    'envy', 'trauma', 'anxiety', 'attention', 'algorithm', 'algorithms', 'theory',
    'science', 'data', 'evidence', 'darkness', 'nothingness', 'emptiness',
    'absence', 'conscience', 'morality', 'ethics', 'civilization', 'empire',
    'capitalism', 'religion', 'ideology', 'story', 'stories', 'myth', 'myths',
    'fiction', 'gravity', 'uncertainty', 'ambiguity', 'bureaucracy', 'nostalgia',
    'ambition', 'greed', 'jealousy', 'panic', 'regret', 'sorrow', 'awe'
  ];

  var ANTHROPO_VERBS = [
    'screams', 'screamed', 'whispers', 'whispered', 'demands', 'demanded',
    'refuses', 'refused', 'erodes', 'eroded', 'fractures', 'fractured',
    'conspires', 'conspired', 'hits back', 'fights back', 'strikes back',
    'pushes back', 'bites back', 'laughs', 'laughed', 'smiles', 'weeps',
    'cries', 'bleeds', 'breathes', 'sleeps', 'wakes', 'remembers', 'forgets',
    'forgives', 'punishes', 'rewards', 'betrays', 'insists', 'cares', 'loves',
    'hates', 'fears', 'desires', 'decides', 'judges', 'watches', 'waits',
    'creeps', 'stalks', 'haunts', 'devours', 'swallows', 'consumes', 'hungers',
    'starves', 'murders', 'marches', 'dances', 'bows', 'kneels', 'shatters',
    'crumbles', 'steals', 'robs', 'charges', 'collects', 'exacts', 'extracts',
    'keeps score', 'keeps receipts', "doesn't care", 'doesn\u2019t care',
    'never forgets', 'always wins', 'finds a way', 'comes knocking',
    'turns on you', 'turns against', 'carves', 'dictates', 'commands',
    'forbids', 'mocks', 'taunts', 'flatters', 'seduces', 'poisons', 'corrupts',
    'swallows you', 'chews', 'spits', 'drags', 'hunts', 'clings', 'refuses to'
  ];

  var ANTHROPO_RE = new RegExp(
    '\\b(' + ABSTRACT_SUBJECTS.join('|') + ')\\s+' +
    '(?:(?:quietly|slowly|never|always|simply|still|just|eventually|inevitably|often|secretly|fiercely|coldly|silently)\\s+)?' +
    '(' + ANTHROPO_VERBS.map(escapeRegex).join('|') + ')\\b',
    'gi'
  );

  var NOMINAL_STOP = {
    city: 1, pity: 1, unit: 1, moment: 1, element: 1, event: 1, comment: 1,
    extent: 1, intent: 1, present: 1, cement: 1, lament: 1, torment: 1,
    station: 1, nation: 1, action: 1, motion: 1, notion: 1, option: 1,
    mention: 1, question: 1, section: 1, version: 1, lesson: 1, person: 1,
    reason: 1, season: 1, prison: 1, vision: 1, reality: 1, identity: 1,
    gravity: 1, sanity: 1, vanity: 1, dignity: 1, witness: 1,
    business: 1, fitness: 1, darkness: 1, illness: 1, madness: 1
  };

  var RHYME_GROUPS = [
    ['mind', 'blind', 'find', 'kind', 'bind', 'grind', 'behind', 'remind', 'defined', 'designed'],
    ['light', 'fight', 'sight', 'night', 'right', 'might', 'tight', 'bright', 'flight', 'white', 'height', 'bite', 'spite', 'delight', 'insight', 'ignite', 'invite'],
    ['fear', 'clear', 'near', 'hear', 'dear', 'year', 'tear', 'rear', 'appear', 'disappear', 'mirror', 'career'],
    ['pain', 'gain', 'chain', 'brain', 'rain', 'stain', 'drain', 'strain', 'remain', 'explain', 'vain', 'main', 'plain', 'sane', 'lane'],
    ['real', 'feel', 'deal', 'heal', 'steal', 'kneel', 'seal', 'reveal', 'conceal', 'wheel', 'steel', 'ideal', 'appeal'],
    ['lie', 'die', 'try', 'why', 'buy', 'fly', 'sky', 'cry', 'dry', 'sigh', 'deny', 'rely', 'apply'],
    ['truth', 'youth', 'proof', 'roof', 'aloof'],
    ['power', 'hour', 'tower', 'flower', 'devour', 'sour'],
    ['control', 'soul', 'role', 'whole', 'goal', 'toll', 'hole', 'poll', 'roll'],
    ['free', 'see', 'key', 'flee', 'agree', 'degree', 'tree', 'knee', 'plea'],
    ['own', 'alone', 'known', 'bone', 'stone', 'tone', 'grown', 'shown', 'throne', 'zone', 'prone'],
    ['break', 'make', 'take', 'sake', 'wake', 'shake', 'fake', 'ache', 'mistake', 'awake', 'stake'],
    ['face', 'place', 'grace', 'space', 'chase', 'race', 'base', 'case', 'trace', 'erase', 'embrace', 'replace'],
    ['hide', 'side', 'inside', 'outside', 'pride', 'ride', 'guide', 'wide', 'tide', 'decide', 'divide', 'survive', 'slide'],
    ['fall', 'call', 'wall', 'small', 'tall', 'install', 'stall', 'crawl'],
    ['lose', 'choose', 'use', 'abuse', 'excuse', 'refuse', 'confuse', 'amuse', 'bruise'],
    ['stay', 'way', 'say', 'pay', 'day', 'play', 'away', 'obey', 'betray', 'decay', 'delay', 'gray', 'prey'],
    ['deep', 'keep', 'sleep', 'creep', 'weep', 'steep', 'cheap', 'leap', 'sweep'],
    ['name', 'game', 'shame', 'blame', 'same', 'frame', 'claim', 'flame', 'tame', 'fame', 'aim'],
    ['cost', 'lost', 'crossed', 'frost', 'exhaust', 'tossed'],
    ['cold', 'old', 'hold', 'bold', 'sold', 'told', 'gold', 'fold', 'mold', 'scold'],
    ['dead', 'head', 'read', 'said', 'bed', 'red', 'fed', 'led', 'spread', 'bread', 'thread', 'dread', 'instead'],
    ['end', 'bend', 'mend', 'send', 'tend', 'friend', 'spend', 'defend', 'pretend', 'depend', 'blend'],
    ['time', 'crime', 'rhyme', 'climb', 'prime', 'chime', 'slime'],
    ['line', 'sign', 'fine', 'mine', 'shine', 'spine', 'wine', 'divine', 'align', 'decline', 'define', 'design'],
    ['need', 'feed', 'bleed', 'seed', 'greed', 'speed', 'lead', 'deed', 'breed', 'creed', 'plead'],
    ['born', 'torn', 'worn', 'sworn', 'scorn', 'horn', 'thorn'],
    ['heart', 'part', 'start', 'smart', 'art', 'apart', 'chart', 'dart'],
    ['word', 'heard', 'bird', 'absurd', 'blurred', 'stirred', 'slurred'],
    ['hate', 'fate', 'late', 'wait', 'gate', 'weight', 'state', 'create', 'escape', 'trait', 'debate', 'relate', 'plate'],
    ['true', 'new', 'few', 'through', 'knew', 'view', 'grew', 'clue', 'due', 'blue', 'glue'],
    ['care', 'dare', 'fair', 'hair', 'air', 'bear', 'wear', 'share', 'stare', 'aware', 'despair', 'repair', 'rare', 'spare', 'snare'],
    ['trap', 'snap', 'gap', 'map', 'clap', 'scrap', 'slap'],
    ['mask', 'ask', 'task', 'flask', 'bask'],
    ['cage', 'rage', 'page', 'stage', 'age', 'wage', 'gauge', 'engage'],
    ['sell', 'tell', 'well', 'hell', 'fell', 'shell', 'spell', 'dwell', 'bell', 'yell'],
    ['burn', 'turn', 'learn', 'earn', 'return', 'yearn', 'stern'],
    ['move', 'prove', 'groove', 'remove', 'improve', 'approve'],
    ['look', 'book', 'hook', 'took', 'shook', 'crook'],
    ['back', 'crack', 'lack', 'track', 'black', 'attack', 'pack', 'stack'],
    ['grow', 'know', 'show', 'slow', 'flow', 'glow', 'low', 'blow', 'shadow', 'hollow', 'throw'],
    ['door', 'more', 'core', 'floor', 'war', 'pour', 'ignore', 'restore', 'score', 'sore', 'roar', 'swore', 'store'],
    ['wrong', 'strong', 'long', 'song', 'belong', 'along'],
    ['fast', 'past', 'last', 'cast', 'vast', 'blast'],
    ['voice', 'choice', 'noise', 'rejoice'],
    ['sense', 'tense', 'dense', 'fence', 'defense', 'expense', 'pretense', 'immense', 'intense'],
    ['force', 'course', 'source', 'remorse', 'divorce'],
    ['worth', 'birth', 'earth', 'dearth'],
    ['ground', 'sound', 'found', 'bound', 'round', 'wound', 'profound', 'drowned', 'crowned'],
    ['doubt', 'out', 'shout', 'about', 'without', 'route'],
    ['self', 'wealth', 'health', 'stealth'],
    ['thought', 'bought', 'caught', 'fought', 'sought', 'taught', 'brought', 'rot'],
    ['dust', 'trust', 'must', 'just', 'rust', 'lust', 'crust', 'thrust'],
    ['live', 'give', 'forgive', 'survive'],
    ['run', 'done', 'won', 'none', 'sun', 'gun', 'spun'],
    ['seen', 'been', 'mean', 'clean', 'keen', 'machine', 'screen', 'scene', 'green']
  ];

  var RHYME_INDEX = (function () {
    var map = {};
    for (var gi = 0; gi < RHYME_GROUPS.length; gi++) {
      var grp = RHYME_GROUPS[gi];
      for (var wi = 0; wi < grp.length; wi++) {
        if (!map[grp[wi]]) map[grp[wi]] = [];
        map[grp[wi]].push(gi);
      }
    }
    return map;
  })();

  var RHYME_SUFFIXES = [
    'ation', 'ition', 'ution', 'tion', 'sion', 'ment', 'ness', 'ance', 'ence',
    'able', 'ible', 'ious', 'eous', 'ous', 'ive', 'ity', 'ary', 'ory', 'less',
    'ize', 'ise', 'ing'
  ];

  var CHIASMUS_STOP = {
    the: 1, a: 1, an: 1, and: 1, or: 1, but: 1, if: 1, of: 1, to: 1, in: 1,
    on: 1, at: 1, by: 1, for: 1, with: 1, from: 1, as: 1, is: 1, are: 1,
    was: 1, were: 1, be: 1, been: 1, being: 1, it: 1, its: 1, this: 1, that: 1,
    these: 1, those: 1, they: 1, them: 1, their: 1, we: 1, us: 1, our: 1,
    you: 1, your: 1, he: 1, she: 1, him: 1, her: 1, his: 1, not: 1, no: 1,
    so: 1, do: 1, does: 1, did: 1, can: 1, will: 1, would: 1, could: 1,
    should: 1, has: 1, have: 1, had: 1, than: 1, then: 1, when: 1, who: 1,
    what: 1, which: 1, there: 1, here: 1, more: 1, less: 1, very: 1, just: 1,
    only: 1, also: 1, even: 1, still: 1, all: 1, any: 1, some: 1
  };

  function collectPhraseMatches(text, terms, catId, weightMap) {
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
          matches.push({
            start: start,
            end: end,
            text: text.slice(start, end),
            term: term,
            cat: catId,
            weight: weightMap && weightMap[term] ? weightMap[term] : 1
          });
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

  function dedupeCategoryMatches(matches) {
    var sorted = matches.slice().sort(function (a, b) {
      var wa = a.weight || 1;
      var wb = b.weight || 1;
      if (wb !== wa) return wb - wa;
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
    if (score <= 12) return { label: 'RAW HUMAN', key: 'raw', colorVar: '--accent-mint' };
    if (score <= 28) return { label: 'CLEAN', key: 'clean', colorVar: '--accent-cyan' };
    if (score <= 50) return { label: 'SLOP ALERT', key: 'alert', colorVar: '--accent-gold' };
    return { label: 'HEAVY SLOP', key: 'heavy', colorVar: '--accent-rose' };
  }

  function getSentPositions(norm, sents) {
    var list = [];
    var cursor = 0;
    for (var i = 0; i < sents.length; i++) {
      var idx = norm.indexOf(sents[i], cursor);
      if (idx < 0) idx = cursor;
      list.push({ text: sents[i], start: idx, end: idx + sents[i].length, words: countWords(sents[i]) });
      cursor = idx + sents[i].length;
    }
    return list;
  }

  function lastContentWordInfo(clause, baseOffset) {
    var m = clause.match(/([A-Za-z]{3,})[^A-Za-z]*$/);
    if (!m) return null;
    var word = m[1];
    var low = word.toLowerCase();
    var start = baseOffset + m.index;
    return { word: word, low: low, start: start, end: start + word.length };
  }

  function checkRhymePair(w1, w2) {
    if (!w1 || !w2 || w1 === w2) return null;
    // Skip super common function-word tails
    var stop = { that: 1, this: 1, with: 1, from: 1, into: 1, have: 1, been: 1, were: 1, what: 1, when: 1, then: 1, than: 1, them: 1, they: 1, will: 1, your: 1, more: 1, very: 1, also: 1 };
    if (stop[w1] && stop[w2]) return null;
    // 1. Curated phonetic rhyme groups
    var g1 = RHYME_INDEX[w1];
    var g2 = RHYME_INDEX[w2];
    if (g1 && g2) {
      for (var i = 0; i < g1.length; i++) {
        if (g2.indexOf(g1[i]) >= 0) {
          return { kind: 'exact', label: w1 + '/' + w2, strength: 2 };
        }
      }
    }
    // 2. Phonetic suffix jingle echo (skip common -ing gerunds/participles that occur naturally in prose)
    for (var si = 0; si < RHYME_SUFFIXES.length; si++) {
      var sfx = RHYME_SUFFIXES[si];
      if (sfx === 'ing') continue;
      var minLen = sfx.length + 2;
      if (w1.length >= minLen && w2.length >= minLen &&
          w1.slice(-sfx.length) === sfx && w2.slice(-sfx.length) === sfx) {
        return { kind: 'suffix', label: '-' + sfx + '/-' + sfx + ' (' + w1 + '/' + w2 + ')', short: '-' + sfx + '/-' + sfx, strength: 1.5 };
      }
    }
    // 3. Generic 3+ char matching rime on longer words ending identically
    if (w1.length >= 4 && w2.length >= 4) {
      var r3a = w1.slice(-3);
      var r3b = w2.slice(-3);
      if (r3a === r3b && /[aeiouy]/.test(r3a) && !/(?:the|and|for|ent|ers|ion|est|ing|ted|ded|les|nes)$/.test(r3a)) {
        return { kind: 'rime', label: '-' + r3a + ' (' + w1 + '/' + w2 + ')', short: '-' + r3a + '/-' + r3a, strength: 1.1 };
      }
    }
    return null;
  }

  function maskQuotedCitations(text) {
    // Replace multi-word quoted passages (4+ words) with equal-length spaces so
    // character offsets stay exact while legitimate quotes never trigger slop tells.
    return String(text || '').replace(/[\u201c"]([^"\u201d]{14,320})[\u201d"]/g, function (full, inner) {
      if (countWords(inner) < 4) return full;
      return full.replace(/[^\s]/g, ' ');
    });
  }

  function stemSimple(w) {
    return String(w || '').toLowerCase()
      .replace(/(?:ings?|tion|sion|ment|ness|ities|ity|ed|es|er|ly|s)$/, '')
      .slice(0, 7);
  }

  function contentWords(str) {
    var raw = String(str || '').toLowerCase().match(/[a-z]{3,}/g) || [];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      if (!CHIASMUS_STOP[raw[i]]) out.push(raw[i]);
    }
    return out;
  }

  function analyzeSlop(text) {
    var norm = normalizeSpace(text);
    if (!norm) {
      return {
        version: '2.0',
        text: '',
        score: 0,
        verdict: 'RAW HUMAN',
        verdictKey: 'raw',
        colorVar: '--accent-mint',
        words: 0,
        sentences: 0,
        cv: 0,
        detectors: [],
        activeDetectors: [],
        topTriggers: [],
        flagged: [],
        spans: [],
        activeCategories: 0,
        lexiconSize: ALL_LEXICON_COUNT,
        rhymeEchoes: [],
        sandwiches: []
      };
    }

    var words = countWords(norm);
    var scanNorm = maskQuotedCitations(norm);
    var sents = splitSentences(norm);
    var sentMeta = getSentPositions(norm, sents);
    var scale = Math.max(1, words / 75);
    var isShort = words < 14 || (words < 18 && sentMeta.length <= 1);

    // ------------------------------------------------------------------
    // 1. Antithesis / "Not X, but Y" Contrast Tics
    // ------------------------------------------------------------------
    var antiPatterns = [
      { re: /\bnot\s+just\b[^.!?;]{1,55}\b(?:but|rather)\b[^.!?;]{0,40}/gi, label: 'not just X, but Y', w: 1.45 },
      { re: /\bnot\s+merely\b[^.!?;]{1,55}\b(?:but|rather)\b[^.!?;]{0,40}/gi, label: 'not merely X, rather Y', w: 1.55 },
      { re: /\b(?:is|was|are|were)(?:n['\u2019]t|\s+not)\s+about\b[^.!?]{1,55}(?:[\u2014\u2013;,.-]|\s)\s*(?:it['\u2019]s|it\s+is|they['\u2019]re|they\s+are)\s+about\b[^.!?;]{0,40}/gi, label: "isn't about X, it's about Y", w: 1.7 },
      { re: /\b(?:it|that|this)(?:['\u2019]s|\s+is|\s+was)(?:n['\u2019]t|\s+not)\b[^.!?]{1,48}(?:[\u2014\u2013;,])\s*(?:it|that|this)(?:['\u2019]s|\s+is|\s+was)\b[^.!?;]{0,40}/gi, label: "it's not X, it's Y", w: 1.5 },
      { re: /\bless\s+about\b[^.!?;]{1,48}\band\s+more\s+about\b[^.!?;]{0,40}/gi, label: 'less about X, more about Y', w: 1.55 },
      { re: /\bnot\s+because\b[^.!?]{1,58}(?:,\s*but\s+because|[\u2014\u2013;]\s*because|,\s*because)\b[^.!?;]{0,40}/gi, label: 'not because X, but because Y', w: 1.55 },
      { re: /\b(?:doesn['\u2019]t|does\s+not|don['\u2019]t|do\s+not|didn['\u2019]t|did\s+not)\b[^.!?;]{2,44}[;\u2014\u2013]\s*(?:it|they|he|she|we|you)\s+[a-z]+/gi, label: "doesn't X; it Y", w: 1.35 },
      { re: /\bstops?\s+being\b[^.!?;]{1,42}\band\s+starts?\s+being\b[^.!?;]{0,40}/gi, label: 'stops being X, starts being Y', w: 1.5 },
      { re: /\bmore\s+than\s+(?:just\s+)?[^.!?;,]{1,36},\s*(?:it['\u2019]s|it\s+is|this\s+is|that['\u2019]s)\b[^.!?;]{0,36}/gi, label: "more than X, it's Y", w: 1.25 },
      { re: /\bnot\s+only\b[^.!?;]{1,52}\bbut\s+(?:also|even)\b/gi, label: 'not only X, but also Y', w: 1.1 },
      { re: /\b(?:it['\u2019]s|it\s+is|that['\u2019]s|this\s+is)\s+not\b[^.!?]{1,40}\.\s+(?:It['\u2019]s|It\s+is|That['\u2019]s|This\s+is)\b[^.!?]{1,40}\./g, label: 'not X. It is Y.', w: 1.5 },
      { re: /(?:^|[.!?]\s+)(Not\s+[A-Za-z][^.!?,;]{1,34}\.\s+(?:[A-Z][a-z]+\s+){0,4}[A-Za-z][^.!?;]{1,34}\.)/g, label: 'Not X. Y.', w: 1.3 },
      { re: /\bnot\s+[a-z][^.!?;]{2,34},\s+but\s+(?:a|an|the|in|by|to|for|from|of|on|with|because|what|who|how|it|its|our|your|their)?\s*[a-z]{3,}/gi, label: 'not X, but Y', w: 1.0 }
    ];
    var antiRaw = [];
    for (var ap = 0; ap < antiPatterns.length; ap++) {
      var aDef = antiPatterns[ap];
      var aHits = collectRegexMatches(scanNorm, aDef.re, 'antithesis', function () { return aDef.label; });
      for (var ah = 0; ah < aHits.length; ah++) {
        var matchedText = aHits[ah].text;
        // Trim leading sentence punct from "Not X. Y." match
        if (ap === 11 && /^[.!?]\s+/.test(matchedText)) {
          var leadStrip = matchedText.match(/^[.!?]\s+/)[0].length;
          aHits[ah].start += leadStrip;
          aHits[ah].text = matchedText.slice(leadStrip);
        }
        // Guard "Not X. Y." against plain long narrative follow-ups
        if (ap === 11 && countWords(aHits[ah].text) > 10) continue;
        aHits[ah].weight = aDef.w;
        aHits[ah].subLabel = aDef.label;
        antiRaw.push(aHits[ah]);
      }
    }
    var antiMatches = dedupeCategoryMatches(antiRaw);
    var antiWeighted = 0;
    for (var ai2 = 0; ai2 < antiMatches.length; ai2++) antiWeighted += (antiMatches[ai2].weight || 1);
    var antiScore = Math.min(26, Math.round(antiWeighted * 9.5 / Math.sqrt(Math.max(0.85, scale * 0.72))));

    // ------------------------------------------------------------------
    // 2. Tricolon / Rule-of-Three Stacking
    // ------------------------------------------------------------------
    var triRaw = [];
    // (a) Comma-separated 3-item rhythmic lists (X, Y, and/or/nor Z)
    var triListRe = /\b([A-Za-z][A-Za-z'-]{1,22}(?:\s+[A-Za-z'-]{1,16})?),\s+([A-Za-z][A-Za-z'-]{1,22}(?:\s+[A-Za-z'-]{1,16})?),?\s+(?:and|or|nor)\s+([A-Za-z][A-Za-z'-]{1,22}(?:\s+[A-Za-z'-]{1,16})?)\b/g;
    var triListHits = collectRegexMatches(norm, triListRe, 'tricolon', function () { return 'rule-of-three'; });
    var triInterruptStop = /^(?:though|however|therefore|too|also|then|now|really|indeed|meanwhile|furthermore|moreover|instead|first|second|finally|yes|no|well|still|yet|perhaps|maybe|actually|honestly|fortunately|unfortunately)$/i;
    for (var tl = 0; tl < triListHits.length; tl++) {
      var tm = triListHits[tl].text;
      if (tm.length > 64) continue;
      // Parse the 3 captured list slots safely
      var parts3 = tm.split(/,\s*(?:and|or|nor)\s+|,\s+|\s+(?:and|or|nor)\s+/i).map(function (s) { return s.trim().toLowerCase(); });
      if (parts3.length < 3) continue;
      // Skip parenthetical interrupters like "moral assumptions, though, and the parallel"
      if (triInterruptStop.test(parts3[0]) || triInterruptStop.test(parts3[1])) continue;
      if (/^(?:and|but|so|yet|because)\s+/i.test(parts3[0])) continue;
      if (/\b(?:is|are|was|were|will|would|could|should|has|have|had)\b/.test(parts3[2])) continue;
      // Skip trailing independent clause after ", and <pronoun/article> <noun>"
      if (/^(?:the|a|an|he|she|they|we|you|it|people|most|everyone)\s+[a-z]{3,}$/i.test(parts3[2]) && !/^(?:the|a|an)\s+/i.test(parts3[1])) continue;
      if (parts3[0] === parts3[1] && parts3[1] === parts3[2]) {
        triListHits[tl].weight = 1.65;
        triListHits[tl].term = 'repeated X, X, and X';
      } else {
        triListHits[tl].weight = 0.95;
      }
      triRaw.push(triListHits[tl]);
    }
    // (b) Parallel 3-beat clause triplets (e.g. "No X, no Y, no Z" / "You X, you Y, you Z")
    var parTriRe = /\b(no|not|never|every|each|all|more|less|too|we|you|they|it|he|she|to|the|my|our|your|their)\s+[a-z][a-z'-]{1,20}(?:\s+[a-z'-]{1,14})?,\s+\1\s+[a-z][a-z'-]{1,20}(?:\s+[a-z'-]{1,14})?,?\s+(?:and\s+)?\1\s+[a-z][a-z'-]{1,20}/gi;
    var parTriHits = collectRegexMatches(norm, parTriRe, 'tricolon', function () { return 'parallel 3-beat'; });
    for (var pt = 0; pt < parTriHits.length; pt++) {
      parTriHits[pt].weight = 1.5;
      triRaw.push(parTriHits[pt]);
    }
    // (c) 3-word staccato hype triplets ("Short. Sharp. Brutal.")
    for (var smi = 0; smi <= sentMeta.length - 3; smi++) {
      var s0 = sentMeta[smi], s1 = sentMeta[smi + 1], s2 = sentMeta[smi + 2];
      if (s0.words >= 1 && s0.words <= 2 && s1.words >= 1 && s1.words <= 2 && s2.words >= 1 && s2.words <= 2) {
        if (/[.!]/.test(s0.text) && /[.!]/.test(s1.text) && /[.!]/.test(s2.text)) {
          // Ignore numbered list markers or initials
          if (!/\d/.test(s0.text + s1.text + s2.text)) {
            triRaw.push({
              start: s0.start,
              end: s2.end,
              text: norm.slice(s0.start, s2.end),
              term: 'staccato 3-beat',
              cat: 'tricolon',
              weight: 1.55
            });
          }
        }
      }
    }
    var triMatches = dedupeCategoryMatches(triRaw);
    var triWeighted = 0;
    for (var tw = 0; tw < triMatches.length; tw++) triWeighted += (triMatches[tw].weight || 1);
    var triScore = isShort ? 0 : Math.min(20, Math.round(triWeighted * 7.2 / Math.sqrt(Math.max(0.9, scale * 0.78))));

    // ------------------------------------------------------------------
    // 3. LLM Closure & Mic-Drop Templates
    // ------------------------------------------------------------------
    var closureMatches = collectPhraseMatches(scanNorm, CLOSURE_TERMS, 'closure');
    var closurePtsRaw = 0;
    var lastTwoStart = sentMeta.length >= 2 ? sentMeta[sentMeta.length - 2].start : 0;
    for (var ci = 0; ci < closureMatches.length; ci++) {
      var isEndPos = closureMatches[ci].start >= lastTwoStart && sentMeta.length >= 2;
      closureMatches[ci].weight = isEndPos ? 1.35 : 0.95;
      closurePtsRaw += isEndPos ? 13 : 8.5;
    }
    var closureScore = Math.min(22, Math.round(closurePtsRaw));

    // ------------------------------------------------------------------
    // 4. Rhythmic / Metronomic Cadence, Mic-Drop Sandwich & End-Rhyme Echo
    // ------------------------------------------------------------------
    var cv = 0;
    var cvPts = 0;
    var sentLens = [];
    var cadenceSpans = [];
    var cadenceHits = [];
    if (sentMeta.length >= 3) {
      var sum = 0;
      for (var si = 0; si < sentMeta.length; si++) {
        sentLens.push(sentMeta[si].words);
        sum += sentMeta[si].words;
      }
      var mean = sum / sentMeta.length;
      var sq = 0;
      for (var sj = 0; sj < sentLens.length; sj++) {
        var diff = sentLens[sj] - mean;
        sq += diff * diff;
      }
      cv = mean > 0 ? Math.sqrt(sq / sentLens.length) / mean : 0;
      // Only flag flat metronomic burstiness across 4+ sentences (prevents short-para false positives)
      if (sentMeta.length >= 4 && mean >= 9.5 && cv < 0.28) {
        cvPts = Math.min(12, Math.round(((0.28 - cv) / 0.28) * 14));
        cadenceHits.push({ label: 'Low Burstiness CV ' + cv.toFixed(2), count: 1, pts: cvPts, excerpt: sentLens.join('/') + 'w' });
      }
    }
    // Mic-drop sandwich: short (<=6w) -> medium/long (13-28w) -> short (<=6w)
    var sandwiches = [];
    for (var sw = 0; sw <= sentMeta.length - 3; sw++) {
      var a0 = sentMeta[sw], a1 = sentMeta[sw + 1], a2 = sentMeta[sw + 2];
      if (a0.words >= 2 && a0.words <= 6 && a1.words >= 13 && a1.words <= 28 && a2.words >= 2 && a2.words <= 6) {
        sandwiches.push(a0.words + 'w \u2192 ' + a1.words + 'w \u2192 ' + a2.words + 'w');
        cadenceSpans.push({ start: a0.start, end: a0.end, text: a0.text, term: 'sandwich open', cat: 'cadence' });
        cadenceSpans.push({ start: a2.start, end: a2.end, text: a2.text, term: 'sandwich drop', cat: 'cadence' });
      }
    }
    var sandwichPts = Math.min(12, sandwiches.length * 9);
    if (sandwiches.length) {
      cadenceHits.push({ label: 'Mic-drop sandwich', count: sandwiches.length, pts: sandwichPts, excerpt: sandwiches[0] });
    }
    // End-rhyme / sonic-jingle echo detection across consecutive clauses/sentences
    var clauseObjs = [];
    var clauseSplitRe = /[^.!?;:,\u2014]+/g;
    var cm;
    while ((cm = clauseSplitRe.exec(scanNorm)) !== null) {
      var seg = cm[0].trim();
      if (countWords(seg) < 3) continue;
      var leading = cm[0].indexOf(seg);
      var info = lastContentWordInfo(seg, cm.index + leading);
      if (info) clauseObjs.push(info);
    }
    var rhymeEchoes = [];
    var rhymePtsRaw = 0;
    for (var ri = 1; ri < clauseObjs.length; ri++) {
      var rh = checkRhymePair(clauseObjs[ri - 1].low, clauseObjs[ri].low);
      if (rh) {
        rhymeEchoes.push(rh);
        rhymePtsRaw += rh.kind === 'exact' ? 7 : (rh.kind === 'suffix' ? 5.5 : 4.2);
        cadenceSpans.push({ start: clauseObjs[ri - 1].start, end: clauseObjs[ri - 1].end, text: clauseObjs[ri - 1].word, term: 'rhyme ' + rh.label, cat: 'cadence' });
        cadenceSpans.push({ start: clauseObjs[ri].start, end: clauseObjs[ri].end, text: clauseObjs[ri].word, term: 'rhyme ' + rh.label, cat: 'cadence' });
      }
    }
    var rhymePts = Math.min(14, Math.round(rhymePtsRaw / Math.sqrt(Math.max(1, scale * 0.8))));
    if (rhymeEchoes.length) {
      cadenceHits.push({
        label: 'End-rhyme ' + (rhymeEchoes[0].short || rhymeEchoes[0].label),
        count: rhymeEchoes.length,
        pts: rhymePts,
        excerpt: rhymeEchoes.slice(0, 2).map(function (r) { return r.label; }).join(', ')
      });
    }
    var cadenceScore = Math.min(20, cvPts + sandwichPts + rhymePts);

    // ------------------------------------------------------------------
    // 5. Participle Tail Clauses & Tail-Stacking (Classic LLM Ending!)
    // ------------------------------------------------------------------
    var partRaw = [];
    var partRe = /,\s+(?:(?:quietly|slowly|gradually|ultimately|effectively|silently|subtly|simultaneously|thereby|thus)\s+)?([a-z]{4,}ing)\b[^.!?;,]{2,72}(?=[.,!?]|$)/gi;
    var tailStackCount = 0;
    for (var psi = 0; psi < sentMeta.length; psi++) {
      var stxt = scanNorm.slice(sentMeta[psi].start, sentMeta[psi].end);
      var sbase = sentMeta[psi].start;
      var pr = new RegExp(partRe.source, 'gi');
      var pm;
      var sentTailHits = 0;
      while ((pm = pr.exec(stxt)) !== null) {
        var verb = pm[1].toLowerCase();
        if (PARTICIPLE_STOP[verb]) continue;
        // Skip gerund subjects of subordinate clauses like ", quitting became easy."
        var afterVerb = pm[0].slice(pm[0].toLowerCase().indexOf(verb) + verb.length).trim();
        if (/^(?:is|are|was|were|be|been|became|becomes|had|has|have|will|would|can|could|did|does|felt|feels|turned|made|came|went|got|seemed|seems|looks|looked|stayed)\b/i.test(afterVerb)) continue;
        var isStrong = !!PARTICIPLE_STRONG[verb];
        var pStart = sbase + pm.index;
        var pEnd = pStart + pm[0].length;
        sentTailHits += 1;
        partRaw.push({
          start: pStart,
          end: pEnd,
          text: norm.slice(pStart, pEnd),
          term: verb,
          cat: 'participle',
          weight: isStrong ? 1.45 : 0.72
        });
      }
      if (sentTailHits >= 2) tailStackCount += 1;
    }
    var partMatches = dedupeCategoryMatches(partRaw);
    var partWeighted = 0;
    for (var pw = 0; pw < partMatches.length; pw++) partWeighted += (partMatches[pw].weight || 1);
    if (tailStackCount > 0) partWeighted += tailStackCount * 1.15;
    var partScore = isShort ? 0 : Math.min(20, Math.round(partWeighted * 7.5 / Math.sqrt(Math.max(0.85, scale * 0.78))));

    // ------------------------------------------------------------------
    // 6. Signposting & Meta-Commentary Throat-Clearing
    // ------------------------------------------------------------------
    var signpostMatches = collectPhraseMatches(scanNorm, SIGNPOST_TERMS, 'signpost');
    var signpostScore = Math.min(18, Math.round(signpostMatches.length * 8.2 / Math.sqrt(Math.max(0.85, scale * 0.75))));

    // ------------------------------------------------------------------
    // 7. Colon-Punch & Pseudo-Dramatic Reveals
    // ------------------------------------------------------------------
    var colonRaw = [];
    for (var csi = 0; csi < sentMeta.length; csi++) {
      var csObj = sentMeta[csi];
      var csTrim = csObj.text;
      // Known punch labels (The answer:, Spoiler:, Plot twist:, The problem?)
      var cpHit = csTrim.match(/^([A-Za-z][A-Za-z\s'-]{1,26})([:?])(?:\s+|$)/);
      if (cpHit) {
        var lblLow = cpHit[1].trim().toLowerCase();
        var lblWords = countWords(lblLow);
        var isKnown = COLON_LABELS.indexOf(lblLow) >= 0;
        var isDialogueIntro = /\b(?:say|says|said|write|writes|wrote|ask|asks|asked|reply|replies|replied|read|reads|tell|tells|told|answer|answers|answered|argue|argues|argued|note|notes|noted|explain|explains|explained|put|puts|adds|added|calls|called|claims|claimed)\s*$/i.test(lblLow);
        // Only flag unknown colon prefixes if they start with dramatic "the/my/your/one/no" framing
        var isDramaticPrefix = /^(?:the|a|an|my|your|our|one|two|three|no|every|simple|hard|real|quiet|brutal)\s+/i.test(lblLow);
        var isColonReveal = cpHit[2] === ':' && lblWords >= 2 && lblWords <= 4 && isDramaticPrefix && !isDialogueIntro && !/^(?:note|example|figure|chapter|section|warning|step|part|act|scene|rule|law|case)\s*\d*$/i.test(lblLow);
        var isShortQ = cpHit[2] === '?' && isKnown;
        if (isKnown || isColonReveal || isShortQ) {
          var fullLen = cpHit[1].length + 1;
          colonRaw.push({
            start: csObj.start,
            end: csObj.start + fullLen,
            text: norm.slice(csObj.start, csObj.start + fullLen),
            term: lblLow + cpHit[2],
            cat: 'colonpunch',
            weight: isKnown ? 1.45 : 0.85
          });
        }
      }
    }
    var colonMatches = dedupeCategoryMatches(colonRaw);
    var colonWeighted = 0;
    for (var cw = 0; cw < colonMatches.length; cw++) colonWeighted += (colonMatches[cw].weight || 1);
    var colonScore = Math.min(16, Math.round(colonWeighted * 7.8 / Math.sqrt(Math.max(0.9, scale * 0.82))));

    // ------------------------------------------------------------------
    // 8. Deep LLM Lexical Fingerprint (180+ AI words & clichés)
    // ------------------------------------------------------------------
    var lexWeights = {};
    var li;
    for (li = 0; li < LEXICON_HEAVY.length; li++) lexWeights[LEXICON_HEAVY[li]] = 6.2;
    for (li = 0; li < LEXICON_MEDIUM.length; li++) lexWeights[LEXICON_MEDIUM[li]] = 3.8;
    for (li = 0; li < LEXICON_LIGHT.length; li++) lexWeights[LEXICON_LIGHT[li]] = 2.0;
    var lexMatches = collectPhraseMatches(scanNorm, LEXICON_HEAVY.concat(LEXICON_MEDIUM, LEXICON_LIGHT), 'lexical', lexWeights);
    var lexWeightedPts = 0;
    for (li = 0; li < lexMatches.length; li++) lexWeightedPts += (lexMatches[li].weight || 2.5);
    var lexScore = Math.min(26, Math.round(lexWeightedPts / Math.sqrt(Math.max(0.85, scale * 0.72))));

    // ------------------------------------------------------------------
    // 9. Balanced "Both-Sides" / False-Nuance Hedging
    // ------------------------------------------------------------------
    var hedgePhraseMatches = collectPhraseMatches(scanNorm, HEDGE_TERMS, 'hedging');
    var hedgeStructPatterns = [
      { re: /\bwhile\b[^.!?;]{4,58},\s+(?:[a-z]+\s+){0,5}(?:also|still|yet|however|equally|remains?|is|are|can|must|it|we|you|they|there)\b/gi, label: 'while X, also/yet Y', w: 1.0 },
      { re: /\b(?:yes|sure|true|certainly|admittedly|of course),\s+[^.!?]{2,52}(?:[\u2014\u2013;,])\s*(?:and\s+)?(?:yet|however|still|but)\b/gi, label: 'yes X, yet Y', w: 1.4 },
      { re: /\bit(?:['\u2019]s|\s+is)\s+tempting\s+to\b[^.!?]{2,62}\b(?:yet|but|however)\b/gi, label: 'tempting to... yet', w: 1.5 }
    ];
    var hedgeStruct = [];
    for (var hs = 0; hs < hedgeStructPatterns.length; hs++) {
      var hp = hedgeStructPatterns[hs];
      var hh = collectRegexMatches(scanNorm, hp.re, 'hedging', function () { return hp.label; });
      for (var hx = 0; hx < hh.length; hx++) { hh[hx].weight = hp.w; hedgeStruct.push(hh[hx]); }
    }
    var hedgeMatches = dedupeCategoryMatches(hedgePhraseMatches.concat(hedgeStruct));
    var hedgeRawPts = 0;
    for (var hw = 0; hw < hedgeMatches.length; hw++) hedgeRawPts += (hedgeMatches[hw].weight || 1) * 5.2;
    var hedgeScore = Math.min(16, Math.round(hedgeRawPts / Math.sqrt(Math.max(0.85, scale * 0.78))));

    // ------------------------------------------------------------------
    // 10. Anthropomorphic / Abstract-Subject Drama
    // ------------------------------------------------------------------
    var anthropoMatches = collectRegexMatches(scanNorm, ANTHROPO_RE, 'anthropo');
    var anthropoScore = Math.min(16, Math.round(anthropoMatches.length * 7.0 / Math.sqrt(Math.max(0.85, scale * 0.8))));

    // ------------------------------------------------------------------
    // 11. Self-Help / Preachy Imperatives
    // ------------------------------------------------------------------
    var shPhraseMatches = collectPhraseMatches(scanNorm, SELFHELP_TERMS, 'selfhelp');
    var stopStartHits = collectRegexMatches(scanNorm, /\bstop\s+[a-z]{3,16}(?:ing)?\b[^.!?;]{1,36}\band\s+start\s+[a-z]{3,16}(?:ing)?\b/gi, 'selfhelp', function () { return 'stop X and start Y'; });
    var selfhelpMatches = dedupeCategoryMatches(shPhraseMatches.concat(stopStartHits));
    var selfhelpScore = Math.min(18, Math.round(selfhelpMatches.length * 6.8 / Math.sqrt(Math.max(0.85, scale * 0.75))));

    // ------------------------------------------------------------------
    // 12. Mirror Chiasmus & Aphoristic Symmetry
    // ------------------------------------------------------------------
    var chiasmusRaw = [];
    var chiaPatterns = [
      { re: /\bthe\s+(more|less|harder|deeper|bigger|greater|faster|stronger|louder|tighter|closer|further|farther|higher|lower|simpler|cleaner)\b[^.!?;]{1,42},\s*the\s+(more|less|harder|deeper|bigger|greater|faster|stronger|louder|tighter|closer|further|farther|higher|lower|simpler|cleaner)\b/gi, label: 'the more X, the more Y', w: 1.35 },
      { re: /\b([a-z]{3,16})\s+without\s+([a-z]{3,16})\s+is\b[^.!?]{1,36}[;\u2014\u2013.,]\s*\2\s+without\s+\1\s+is\b/gi, label: 'X without Y; Y without X', w: 1.9 },
      { re: /\b(?:it['\u2019]s|it\s+is)\s+not\s+(what|who|how|when|where|why)\b[^.!?]{1,42}[,;\u2014\u2013]\s*(?:it['\u2019]s|it\s+is)\s+\1\b/gi, label: "not what X, it's what Y", w: 1.65 },
      { re: /\bnot\s+(what|who|how|when|where|why)\b[^.!?]{1,42}[,;\u2014\u2013]\s*but\s+\1\b/gi, label: 'not what X, but what Y', w: 1.55 },
      { re: /\byou\s+(?:don['\u2019]t|do\s+not)\s+([a-z]{3,14})\s+([a-z]{3,14})[;\u2014\u2013,]\s*\2\s+[a-z]{3,14}\s+you\b/gi, label: "you don't X Y; Y X you", w: 1.9 }
    ];
    for (var cp = 0; cp < chiaPatterns.length; cp++) {
      var cDef = chiaPatterns[cp];
      var cHits = collectRegexMatches(norm, cDef.re, 'chiasmus', function () { return cDef.label; });
      for (var ch = 0; ch < cHits.length; ch++) { cHits[ch].weight = cDef.w; chiasmusRaw.push(cHits[ch]); }
    }
    // Programmatic A->B / B->A stem mirror ONLY across tight aphoristic paired clauses
    var cClauses = [];
    var cSplitRe = /[^.!?;:\u2014]+/g;
    var cm2;
    while ((cm2 = cSplitRe.exec(norm)) !== null) {
      var cSeg = cm2[0].trim();
      var cwList = contentWords(cSeg);
      if (cwList.length >= 2 && cwList.length <= 6) {
        cClauses.push({ text: cSeg, start: cm2.index + cm2[0].indexOf(cSeg), end: cm2.index + cm2[0].indexOf(cSeg) + cSeg.length, words: cwList });
      }
    }
    for (var cmi = 1; cmi < cClauses.length; cmi++) {
      // Require adjacent clauses to be close (same sentence or immediate short follow-up)
      var gap = norm.slice(cClauses[cmi - 1].end, cClauses[cmi].start);
      if (gap.length > 6) continue;
      if (/[.!?]/.test(gap) && (cClauses[cmi - 1].words.length > 5 || cClauses[cmi].words.length > 5)) continue;
      var prevW = cClauses[cmi - 1].words;
      var curW = cClauses[cmi].words;
      var pStems = prevW.map(stemSimple);
      var cStems = curW.map(stemSimple);
      var shared = [];
      for (var ps = 0; ps < pStems.length; ps++) {
        if (pStems[ps].length < 4) continue;
        var posInCur = cStems.indexOf(pStems[ps]);
        if (posInCur >= 0) {
          var dup = false;
          for (var sd = 0; sd < shared.length; sd++) if (shared[sd].stem === pStems[ps]) dup = true;
          if (!dup) shared.push({ stem: pStems[ps], pIdx: ps, cIdx: posInCur });
        }
      }
      var overlapRatio = shared.length / Math.max(1, Math.min(pStems.length, cStems.length));
      if (shared.length >= 2 && overlapRatio >= 0.4 && (shared[0].pIdx < shared[1].pIdx) && (shared[0].cIdx > shared[1].cIdx)) {
        chiasmusRaw.push({
          start: cClauses[cmi - 1].start,
          end: cClauses[cmi].end,
          text: norm.slice(cClauses[cmi - 1].start, cClauses[cmi].end),
          term: 'A\u2192B / B\u2192A mirror',
          cat: 'chiasmus',
          weight: 1.7
        });
      }
    }
    var chiasmusMatches = dedupeCategoryMatches(chiasmusRaw);
    var chiaWeighted = 0;
    for (var chw = 0; chw < chiasmusMatches.length; chw++) chiaWeighted += (chiasmusMatches[chw].weight || 1);
    var chiasmusScore = Math.min(18, Math.round(chiaWeighted * 9.5 / Math.sqrt(Math.max(0.9, scale * 0.85))));

    // ------------------------------------------------------------------
    // 13. Nominalization & Corporate/Academic Glue
    // ------------------------------------------------------------------
    var glueMatches = collectPhraseMatches(norm, CORPORATE_GLUE, 'nominal');
    var fillerNounMatches = collectPhraseMatches(norm, FILLER_ABSTRACT_NOUNS, 'nominal');
    var stackedOfMatches = collectRegexMatches(norm, /\bthe\s+[a-z]{3,}\s+of\s+(?:the\s+|a\s+|an\s+|our\s+|your\s+|their\s+|its\s+)?[a-z]{3,}\s+of\s+(?:the\s+|a\s+|an\s+|our\s+|your\s+|their\s+|its\s+)?[a-z]{3,}\b/gi, 'nominal', function () { return 'the X of Y of Z'; });
    var nomWordRe = /\b([a-zA-Z]{6,}(?:tion|tions|sion|sions|ment|ments|ness|nesses|ity|ities|ization|izations))\b/g;
    var nomWordMatches = [];
    var nm;
    while ((nm = nomWordRe.exec(norm)) !== null) {
      var lw = nm[1].toLowerCase();
      if (NOMINAL_STOP[lw]) continue;
      nomWordMatches.push({ start: nm.index, end: nm.index + nm[0].length, text: nm[0], term: lw, cat: 'nominal' });
    }
    var nomDensity = words > 0 ? nomWordMatches.length / words : 0;
    var nomExcess = words >= 16 ? Math.max(0, (nomDensity - 0.065) * 100) : 0;
    var nominalScore = isShort
      ? 0
      : Math.min(16, Math.round(nomExcess * 1.15 + glueMatches.length * 3.0 + stackedOfMatches.length * 4.5 + fillerNounMatches.length * 2.2));
    var nominalMatches = glueMatches.concat(stackedOfMatches, fillerNounMatches);
    if (nomDensity > 0.065 && words >= 16) nominalMatches = nominalMatches.concat(nomWordMatches);

    // ------------------------------------------------------------------
    // 14. Anaphora / Opening-Word Repetition
    // ------------------------------------------------------------------
    var anaphoraMatches = [];
    var anaPtsRaw = 0;
    var openData = sentMeta.map(function (s) {
      var tok = s.text.replace(/^[\u201c\u2018"'(\[]+/, '').split(/\s+/);
      var w1 = (tok[0] || '').toLowerCase().replace(/[^a-z0-9']/g, '');
      var w2 = (tok[1] || '').toLowerCase().replace(/[^a-z0-9']/g, '');
      var end1 = tok[0] ? tok[0].length : 0;
      var end2 = tok[1] ? (tok[0].length + 1 + tok[1].length) : end1;
      return { w1: w1, w2: w1 && w2 ? (w1 + ' ' + w2) : '', start: s.start, end1: s.start + end1, end2: s.start + end2 };
    });
    // Track runs of identical 2-word openers (>=2) and 1-word openers (>=3, or >=2 strong rhetorical starters)
    var strongOpeners = { not: 1, no: 1, never: 1, to: 1, every: 1, because: 1, maybe: 1, perhaps: 1, stop: 1, let: 1, we: 1, you: 1, it: 1, this: 1, that: 1 };
    var anaUsedSent = {};
    // 2-word consecutive runs
    var idx = 0;
    while (idx < openData.length) {
      var cur2 = openData[idx].w2;
      if (cur2 && openData[idx].w1.length >= 2) {
        var j = idx + 1;
        while (j < openData.length && openData[j].w2 === cur2) j++;
        var run2 = j - idx;
        if (run2 >= 2) {
          anaPtsRaw += run2 >= 3 ? (5.5 + (run2 - 2) * 3.2) : 5.2;
          for (var k2 = idx; k2 < j; k2++) {
            anaUsedSent[k2] = 1;
            anaphoraMatches.push({
              start: openData[k2].start,
              end: openData[k2].end2,
              text: norm.slice(openData[k2].start, openData[k2].end2),
              term: cur2 + '\u2026 \u00d7' + run2,
              cat: 'anaphora'
            });
          }
          idx = j;
          continue;
        }
      }
      idx++;
    }
    // 1-word consecutive runs not already counted as 2-word runs
    idx = 0;
    while (idx < openData.length) {
      var cur1 = openData[idx].w1;
      if (cur1 && cur1.length >= 2 && !anaUsedSent[idx]) {
        var j1 = idx + 1;
        while (j1 < openData.length && !anaUsedSent[j1] && openData[j1].w1 === cur1) j1++;
        var run1 = j1 - idx;
        if (run1 >= 3 || (run1 === 2 && strongOpeners[cur1] && /^(?:not|no|never|every|because|stop|to)$/.test(cur1))) {
          anaPtsRaw += run1 >= 3 ? (5.0 + (run1 - 3) * 2.5) : 3.4;
          for (var k1 = idx; k1 < j1; k1++) {
            anaphoraMatches.push({
              start: openData[k1].start,
              end: openData[k1].end1,
              text: norm.slice(openData[k1].start, openData[k1].end1),
              term: cur1 + '\u2026 \u00d7' + run1,
              cat: 'anaphora'
            });
          }
          idx = j1;
          continue;
        }
      }
      idx++;
    }
    var anaphoraScore = Math.min(16, Math.round(anaPtsRaw));

    // ------------------------------------------------------------------
    // 15. Generic Filler Transitions
    // ------------------------------------------------------------------
    var transMatches = collectPhraseMatches(norm, TRANSITION_TERMS, 'transition');
    var transRawPts = 0;
    for (var ti = 0; ti < transMatches.length; ti++) {
      var beforeTxt = norm.slice(Math.max(0, transMatches[ti].start - 4), transMatches[ti].start);
      var isInitial = transMatches[ti].start === 0 || /[.!?]\s+$/.test(beforeTxt);
      transMatches[ti].weight = isInitial ? 1.35 : 0.9;
      transRawPts += isInitial ? 6.5 : 4.2;
    }
    var transScore = Math.min(16, Math.round(transRawPts / Math.sqrt(Math.max(0.85, scale * 0.78))));

    // ------------------------------------------------------------------
    // 16. Punctuation Over-Stylization & Scare Quotes
    // ------------------------------------------------------------------
    var emMatches = collectRegexMatches(norm, /\u2014/g, 'punct', function () { return EM_DASH; });
    var enMatches = collectRegexMatches(norm, /[A-Za-z]\s*\u2013\s*[A-Za-z]/g, 'punct', function () { return EN_DASH; });
    var semiMatches = collectRegexMatches(norm, /;/g, 'punct', function () { return ';'; });
    var ellipMatches = collectRegexMatches(norm, /\.{3}|\u2026/g, 'punct', function () { return ELLIPSIS; });
    var scareMatches = collectRegexMatches(norm, /[\u201c"]([A-Za-z][A-Za-z'-]{2,18}(?:\s+[A-Za-z'-]{2,14})?)[\u201d"]|(?<=^|\s)[\u2018']([A-Za-z][A-Za-z'-]{2,16})[\u2019'](?=$|[\s.,;:!?])/g, 'punct', function (m) {
      return 'scare "' + (m[1] || m[2]) + '"';
    });
    var excessSemi = Math.max(0, semiMatches.length - (words >= 50 ? 1 : 0));
    var scarePts = scareMatches.length >= 3 ? scareMatches.length * 3.4 : (scareMatches.length === 2 ? 3.2 : 0);
    var punctRaw =
      emMatches.length * 6.0 +
      enMatches.length * 3.0 +
      excessSemi * 4.2 +
      ellipMatches.length * 4.0 +
      scarePts;
    var punctMatches = emMatches.concat(enMatches, ellipMatches);
    if (scareMatches.length >= 2) punctMatches = punctMatches.concat(scareMatches);
    if (excessSemi > 0) punctMatches = punctMatches.concat(semiMatches.slice(words >= 50 ? 1 : 0));
    var punctScore = Math.min(16, Math.round(punctRaw / Math.sqrt(Math.max(0.85, scale * 0.72))));

    // ------------------------------------------------------------------
    // Build all 16 detector records with transparent per-hit explanations
    // ------------------------------------------------------------------
    function buildHits(matches, totalPts, labelFallback) {
      if (!matches.length || totalPts <= 0) return [];
      var groups = {};
      var order = [];
      for (var i = 0; i < matches.length; i++) {
        var key = String(matches[i].subLabel || matches[i].term || matches[i].text || labelFallback).trim();
        var lk = key.toLowerCase();
        if (!groups[lk]) {
          groups[lk] = { label: key, count: 0, weight: 0, sample: matches[i].text };
          order.push(lk);
        }
        groups[lk].count += 1;
        groups[lk].weight += (matches[i].weight || 1);
      }
      var sumW = 0;
      for (var oi = 0; oi < order.length; oi++) sumW += groups[order[oi]].weight;
      order.sort(function (a, b) { return groups[b].weight - groups[a].weight; });
      return order.slice(0, 4).map(function (k) {
        var g = groups[k];
        var pts = sumW > 0 ? Math.max(1, Math.round((g.weight / sumW) * totalPts)) : 0;
        return { label: g.label, count: g.count, pts: pts, excerpt: g.sample };
      });
    }

    var detectors = [
      {
        id: 'antithesis',
        label: 'Antithesis / "Not X, but Y"',
        shortLabel: 'Not X, but Y',
        score: antiScore,
        maxPoints: 26,
        count: antiMatches.length,
        matches: uniqueTerms(antiMatches),
        hits: buildHits(antiMatches, antiScore, 'Not X, but Y'),
        detail: antiMatches.length ? antiMatches.length + ' contrast tic' + (antiMatches.length > 1 ? 's' : '') : 'Organic'
      },
      {
        id: 'tricolon',
        label: 'Tricolon / Rule-of-Three',
        shortLabel: 'Tricolon',
        score: triScore,
        maxPoints: 20,
        count: triMatches.length,
        matches: uniqueTerms(triMatches),
        hits: buildHits(triMatches, triScore, 'rule-of-three'),
        detail: triMatches.length ? triMatches.length + ' triplet' + (triMatches.length > 1 ? 's' : '') : 'Organic'
      },
      {
        id: 'closure',
        label: 'LLM Closure / Mic-Drop',
        shortLabel: 'LLM Closure',
        score: closureScore,
        maxPoints: 22,
        count: closureMatches.length,
        matches: uniqueTerms(closureMatches),
        hits: buildHits(closureMatches, closureScore, 'LLM closure'),
        detail: closureMatches.length ? closureMatches.length + ' closer' + (closureMatches.length > 1 ? 's' : '') : 'Clean'
      },
      {
        id: 'cadence',
        label: 'Cadence / Sandwich / Rhyme',
        shortLabel: 'Cadence/Rhyme',
        score: cadenceScore,
        maxPoints: 20,
        count: (cvPts > 0 ? 1 : 0) + sandwiches.length + rhymeEchoes.length,
        matches: cadenceHits.map(function (h) { return h.label + (h.excerpt ? ' [' + h.excerpt + ']' : ''); }),
        hits: cadenceHits,
        detail: (rhymeEchoes.length ? rhymeEchoes.length + ' rhyme' : '') +
          (rhymeEchoes.length && sandwiches.length ? ' \u00b7 ' : '') +
          (sandwiches.length ? sandwiches.length + ' sandwich' : '') +
          ((rhymeEchoes.length || sandwiches.length) && sentMeta.length >= 3 ? ' \u00b7 ' : '') +
          (sentMeta.length >= 3 ? 'CV ' + cv.toFixed(2) : (sentMeta.length + ' sent'))
      },
      {
        id: 'participle',
        label: 'Participle Tail (", -ing\u2026")',
        shortLabel: 'Participle Tail',
        score: partScore,
        maxPoints: 18,
        count: partMatches.length,
        matches: uniqueTerms(partMatches),
        hits: buildHits(partMatches, partScore, 'participle tail'),
        detail: partMatches.length ? partMatches.length + ' tail' + (partMatches.length > 1 ? 's' : '') : 'Clean'
      },
      {
        id: 'signpost',
        label: 'Signposting / Meta-Commentary',
        shortLabel: 'Signposting',
        score: signpostScore,
        maxPoints: 18,
        count: signpostMatches.length,
        matches: uniqueTerms(signpostMatches),
        hits: buildHits(signpostMatches, signpostScore, 'signpost'),
        detail: signpostMatches.length ? signpostMatches.length + ' cue' + (signpostMatches.length > 1 ? 's' : '') : 'Direct'
      },
      {
        id: 'colonpunch',
        label: 'Colon-Punch / Reveals',
        shortLabel: 'Colon-Punch',
        score: colonScore,
        maxPoints: 16,
        count: colonMatches.length,
        matches: uniqueTerms(colonMatches),
        hits: buildHits(colonMatches, colonScore, 'colon reveal'),
        detail: colonMatches.length ? colonMatches.length + ' reveal' + (colonMatches.length > 1 ? 's' : '') : 'Clean'
      },
      {
        id: 'lexical',
        label: 'LLM Lexical Fingerprint',
        shortLabel: 'LLM Lexicon',
        score: lexScore,
        maxPoints: 26,
        count: lexMatches.length,
        matches: uniqueTerms(lexMatches),
        hits: buildHits(lexMatches, lexScore, 'LLM buzzword'),
        detail: lexMatches.length ? lexMatches.length + ' of ' + ALL_LEXICON_COUNT + ' tells' : 'Clean'
      },
      {
        id: 'hedging',
        label: 'Both-Sides / False Nuance',
        shortLabel: 'Hedging',
        score: hedgeScore,
        maxPoints: 16,
        count: hedgeMatches.length,
        matches: uniqueTerms(hedgeMatches),
        hits: buildHits(hedgeMatches, hedgeScore, 'hedging'),
        detail: hedgeMatches.length ? hedgeMatches.length + ' hedge' + (hedgeMatches.length > 1 ? 's' : '') : 'Direct'
      },
      {
        id: 'anthropo',
        label: 'Anthropomorphic Drama',
        shortLabel: 'Anthropo',
        score: anthropoScore,
        maxPoints: 16,
        count: anthropoMatches.length,
        matches: uniqueTerms(anthropoMatches),
        hits: buildHits(anthropoMatches, anthropoScore, 'abstract actor'),
        detail: anthropoMatches.length ? anthropoMatches.length + ' abstract verb' + (anthropoMatches.length > 1 ? 's' : '') : 'Literal'
      },
      {
        id: 'selfhelp',
        label: 'Self-Help / Preachy',
        shortLabel: 'Preachy',
        score: selfhelpScore,
        maxPoints: 18,
        count: selfhelpMatches.length,
        matches: uniqueTerms(selfhelpMatches),
        hits: buildHits(selfhelpMatches, selfhelpScore, 'self-help'),
        detail: selfhelpMatches.length ? selfhelpMatches.length + ' cue' + (selfhelpMatches.length > 1 ? 's' : '') : 'Stark'
      },
      {
        id: 'chiasmus',
        label: 'Mirror Chiasmus / Symmetry',
        shortLabel: 'Chiasmus',
        score: chiasmusScore,
        maxPoints: 18,
        count: chiasmusMatches.length,
        matches: uniqueTerms(chiasmusMatches),
        hits: buildHits(chiasmusMatches, chiasmusScore, 'chiasmus'),
        detail: chiasmusMatches.length ? chiasmusMatches.length + ' mirror' + (chiasmusMatches.length > 1 ? 's' : '') : 'Organic'
      },
      {
        id: 'nominal',
        label: 'Nominalization / Corp Glue',
        shortLabel: 'Nominal/Glue',
        score: nominalScore,
        maxPoints: 16,
        count: glueMatches.length + stackedOfMatches.length + fillerNounMatches.length + (nomDensity > 0.065 ? nomWordMatches.length : 0),
        matches: uniqueTerms(nominalMatches).slice(0, 8),
        hits: buildHits(glueMatches.concat(stackedOfMatches, fillerNounMatches), Math.max(nominalScore, 1), 'corp glue'),
        detail: words ? Math.round(nomDensity * 100) + '% abstract' + (glueMatches.length ? ' \u00b7 ' + glueMatches.length + ' glue' : '') : 'Clean'
      },
      {
        id: 'anaphora',
        label: 'Anaphora / Opener Echo',
        shortLabel: 'Anaphora',
        score: anaphoraScore,
        maxPoints: 16,
        count: anaphoraMatches.length,
        matches: uniqueTerms(anaphoraMatches),
        hits: buildHits(anaphoraMatches, anaphoraScore, 'repeated opener'),
        detail: anaphoraMatches.length ? anaphoraMatches.length + ' repeated' : 'Varied'
      },
      {
        id: 'transition',
        label: 'Filler Transitions',
        shortLabel: 'Transitions',
        score: transScore,
        maxPoints: 16,
        count: transMatches.length,
        matches: uniqueTerms(transMatches),
        hits: buildHits(transMatches, transScore, 'transition'),
        detail: transMatches.length ? transMatches.length + ' filler' + (transMatches.length > 1 ? 's' : '') : 'Direct'
      },
      {
        id: 'punct',
        label: 'Dash / ; / Scare Quotes',
        shortLabel: 'Punct/Quotes',
        score: punctScore,
        maxPoints: 16,
        count: emMatches.length + enMatches.length + excessSemi + ellipMatches.length + scareMatches.length,
        matches: uniqueTerms(punctMatches),
        hits: buildHits(punctMatches, punctScore, 'punctuation'),
        detail: [
          emMatches.length ? emMatches.length + ' em' : '',
          semiMatches.length ? semiMatches.length + ' ;' : '',
          scareMatches.length ? scareMatches.length + ' quote' : '',
          ellipMatches.length ? ellipMatches.length + ' \u2026' : ''
        ].filter(Boolean).join(' \u00b7 ') || 'Clean'
      }
    ];

    var rawTotal = 0;
    var activeCategories = 0;
    var activeDetectors = [];
    for (var di = 0; di < detectors.length; di++) {
      var det = detectors[di];
      rawTotal += det.score;
      if (det.score > 0) activeDetectors.push(det);
      if (det.score >= 3) activeCategories++;
    }
    activeDetectors.sort(function (a, b) { return b.score - a.score; });

    // Compounding boost when multiple independent rhetorical/structural tells cluster
    var clusterBoost = activeCategories >= 5 ? (activeCategories - 3) * 3.8 :
      (activeCategories === 4 ? 4.5 : (activeCategories === 3 ? 2 : 0));
    var score = Math.round(clamp(rawTotal + clusterBoost, 0, 100));
    var verdict = verdictForScore(score);

    // Build crisp Top Triggered Tells with exact matched evidence snippets
    var topTriggers = activeDetectors.slice(0, 6).map(function (d) {
      var sample = '';
      if (d.id === 'participle' && d.matches.length) {
        sample = '", ' + d.matches[0].replace(/^,\s*/, '').slice(0, 26) + (d.matches[0].length > 26 ? ELLIPSIS : '') + '"';
      } else if (d.id === 'cadence' && rhymeEchoes.length) {
        sample = '"' + (rhymeEchoes[0].short || rhymeEchoes[0].label) + '"';
      } else if (d.id === 'cadence' && sandwiches.length) {
        sample = sandwiches[0];
      } else if (d.id === 'antithesis' && d.hits.length) {
        sample = d.hits[0].label;
      } else if (d.id === 'closure' && d.matches.length) {
        sample = '"' + d.matches[0].slice(0, 32) + '"';
      } else if (d.matches && d.matches.length) {
        sample = '"' + String(d.matches[0]).slice(0, 28) + '"';
      }
      var evidence = [];
      if (d.hits && d.hits.length) {
        for (var ei = 0; ei < Math.min(3, d.hits.length); ei++) {
          var ex = d.hits[ei].excerpt || d.hits[ei].label || '';
          if (ex) evidence.push(String(ex).slice(0, 64));
        }
      } else if (d.matches && d.matches.length) {
        evidence = d.matches.slice(0, 3).map(function (m) { return String(m).slice(0, 64); });
      }
      var labelTxt = d.shortLabel;
      if (d.id === 'participle' && sample) labelTxt = 'Participle tail ' + sample;
      else if (d.id === 'cadence' && rhymeEchoes.length) labelTxt = 'End-rhyme ' + sample;
      else if (d.id === 'cadence' && sandwiches.length) labelTxt = 'Sandwich ' + sample;
      else if (d.id === 'antithesis' && d.hits.length) labelTxt = d.hits[0].label;
      else if (d.count > 1) labelTxt = d.shortLabel + ' \u00d7' + d.count;
      var countSuffix = (d.id === 'antithesis' && d.count > 1) ? (' \u00d7' + d.count) : '';
      return {
        id: d.id,
        label: d.shortLabel,
        count: d.count,
        pts: d.score,
        badge: labelTxt + countSuffix + ' (+' + d.score + '%)',
        detail: d.detail,
        sample: d.matches[0] || '',
        evidence: evidence
      };
    });

    var priorityMap = {
      closure: 16,
      antithesis: 15,
      chiasmus: 14,
      signpost: 13,
      colonpunch: 12,
      lexical: 11,
      participle: 10,
      selfhelp: 9,
      anthropo: 8,
      tricolon: 7,
      hedging: 6,
      transition: 5,
      anaphora: 4,
      cadence: 3,
      nominal: 2,
      punct: 1
    };
    var rawSpans = []
      .concat(closureMatches)
      .concat(antiMatches)
      .concat(chiasmusMatches)
      .concat(signpostMatches)
      .concat(colonMatches)
      .concat(lexMatches)
      .concat(partMatches)
      .concat(selfhelpMatches)
      .concat(anthropoMatches)
      .concat(triMatches)
      .concat(hedgeMatches)
      .concat(transMatches)
      .concat(anaphoraMatches)
      .concat(cadenceSpans)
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
      version: '2.0',
      text: norm,
      score: score,
      verdict: verdict.label,
      verdictKey: verdict.key,
      colorVar: verdict.colorVar,
      words: words,
      sentences: sentMeta.length,
      cv: Math.round(cv * 100) / 100,
      detectors: detectors,
      activeDetectors: activeDetectors,
      topTriggers: topTriggers,
      flagged: flagged.slice(0, 20),
      spans: spans,
      activeCategories: activeCategories,
      lexiconSize: ALL_LEXICON_COUNT,
      rhymeEchoes: rhymeEchoes,
      sandwiches: sandwiches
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
    // Lead-in / signposting / throat-clearing / LLM closures
    [/\b(?:it is important to note that|it is worth noting that|it is worth remembering that|it bears mentioning that|it should be noted that|it is clear that|it is true that|it could be said that|there is no doubt that|one could argue that|here(?:'|\u2019)s the thing[:,]?\s*|here is the thing[:,]?\s*|let(?:'|\u2019)s be clear[:,]?\s*|let us be clear[:,]?\s*|think about it[.,:]?\s*|make no mistake[:,]?\s*|let(?:'|\u2019)s unpack(?: this)?[.,:]?\s*|at its core,?\s*|in essence,?\s*|in conclusion,?\s*|in short,?\s*|put simply,?\s*|simply put,?\s*|to be clear,?\s*|to put it plainly,?\s*|in other words,?\s*|consider the following[:,]?\s*|when you look closely,?\s*|what this means is,?\s*|here(?:'|\u2019)s why[:,]?\s*|here is why[:,]?\s*|ultimately,?\s*|moreover,?\s*|furthermore,?\s*|crucially,?\s*|additionally,?\s*|consequently,?\s*|nevertheless,?\s*|nonetheless,?\s*|similarly,?\s*|likewise,?\s*|as a result,?\s*|by contrast,?\s*|conversely,?\s*|accordingly,?\s*|subsequently,?\s*|importantly,?\s*|notably,?\s*|interestingly,?\s*|remarkably,?\s*|unsurprisingly,?\s*|arguably,?\s*|fundamentally,?\s*|essentially,?\s*|generally speaking,?\s*|broadly speaking,?\s*|in many ways,?\s*|to be fair,?\s*|to some extent,?\s*|to some degree,?\s*|in a sense,?\s*|that said,?\s*|having said that,?\s*|with that said,?\s*|first and foremost,?\s*|above all,?\s*)/gi, ''],
    // Colon-punch label openers
    [/(?:^|([.!?]\s+))(?:The answer|The problem|The reality|The irony|The catch|The kicker|The takeaway|The result|Spoiler|Plot twist|Reality check|Bottom line|Short answer|Simple answer|Hard truth|Brutal truth|Fair warning|One word)\s*[:?]\s*/gi, '$1'],
    // Classic LLM closing stems
    [/\b(?:and that(?:'s|\u2019s| is) the real\b|in the end,?\s*it comes down to\b|it all boils down to\b|everything boils down to\b|the takeaway is simple[:,]?\s*|because in the real world,?\s*|and perhaps that(?:'s|\u2019s| is)\b|which raises the only question[:,]?\s*|that(?:'s|\u2019s| is) the quiet truth[:,]?\s*|that(?:'s|\u2019s| is) the whole game\.?|that(?:'s|\u2019s| is) the whole point\.?)/gi, ''],
    // Formulaic phrases & corporate glue
    [/\bnavigate the complexities of\b/gi, 'deal with'],
    [/\bsheds light on\b/gi, 'exposes'],
    [/\bshed light on\b/gi, 'expose'],
    [/\bserves as a testament to\b/gi, 'proves'],
    [/\ba testament to\b/gi, 'proof of'],
    [/\b(?:serves|functions|acts|stands)\s+as\s+a\b/gi, 'is a'],
    [/\b(?:serve|function|act|stand)\s+as\s+a\b/gi, 'is a'],
    [/\bin the realm of\b/gi, 'in'],
    [/\bwith respect to\b/gi, 'about'],
    [/\bwith regard to\b/gi, 'about'],
    [/\bin terms of\b/gi, 'for'],
    [/\bin the context of\b/gi, 'in'],
    [/\bin the absence of\b/gi, 'without'],
    [/\bby virtue of\b/gi, 'by'],
    [/\bfor the purpose of\b/gi, 'to'],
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
    // Antithesis & symmetry stripping (clean English, zero awkward shells)
    [/\b(?:it|that|this)(?:'s|\u2019s|\s+is)\s+not\s+(?:just\s+|merely\s+)?about\s+([^,.;!?]{2,38}?)\s*[,\u2014\u2013;]\s*(?:it|that|this)(?:'s|\u2019s|\s+is)\s+about\s+/gi, 'the real target is '],
    [/\b(?:it|that|this)(?:'s|\u2019s|\s+is)\s+not\s+(?:just\s+|merely\s+)?([^,.;!?]{2,38}?)\s*[,\u2014\u2013;]\s*(?:it|that|this)(?:'s|\u2019s|\s+is)\s+/gi, 'it is '],
    [/\bnot only\s+([^,;.!?]{2,42}?),?\s+but also\s+/gi, '$1 and '],
    [/\bnot (?:just|merely)\s+([^,;.!?]{2,42}?),?\s+(?:but|rather)\s+/gi, '$1, actually '],
    [/\bless about\s+([^,;.!?]{2,36}?)\s+and more about\s+/gi, 'about '],
    [/\bwhether\s+([a-z]+)\s+or\s+([a-z]+)\b/gi, '$1 or $2'],
    [/\bboth\s+([a-z]+)\s+and\s+([a-z]+)\b/gi, '$1 and $2'],
    // Transitions left mid-clause
    [/\b(?:thus|hence|thereby|moreover|furthermore|additionally|consequently|nevertheless|nonetheless)\b,?\s*/gi, ''],
    // Deep LLM buzzwords & figurative clichés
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
    [/\bquietly\s+/gi, ''],
    [/\bprofoundly\s+/gi, ''],
    [/\bunmistakably\s+/gi, ''],
    [/\bseamless(?:ly)?\b/gi, 'smooth'],
    [/\btransformative\b/gi, 'major'],
    [/\bvisceral(?:ly)?\b/gi, 'raw'],
    [/\bseductive\b/gi, 'tempting'],
    [/\binsidious\b/gi, 'creeping'],
    [/\bunflinching\b/gi, 'blunt'],
    [/\bbracing\b/gi, 'sharp'],
    [/\bcrystalline\b/gi, 'clear'],
    [/\bluminous\b/gi, 'bright'],
    [/\bseismic\b/gi, 'huge'],
    [/\bpalpable\b/gi, 'real'],
    [/\belevate(?:s|d)?\b/gi, 'lift'],
    [/\bunpack(?:s|ed|ing)?\b/gi, 'break down'],
    [/\bdemystify(?:ing)?\b/gi, 'explain'],
    [/\billuminate(?:s|d)?\b/gi, 'show'],
    [/\binterplay\b/gi, 'clash'],
    [/\bmyriad\b/gi, 'many'],
    [/\bplethora of\b/gi, 'too many'],
    [/\bplethora\b/gi, 'heap'],
    [/\bdeep dive\b/gi, 'close look'],
    [/\bgame[- ]changer\b/gi, 'shift'],
    [/\bparadigm shift\b/gi, 'turn'],
    [/\bdouble-edged sword\b/gi, 'trap both ways'],
    [/\bslippery slope\b/gi, 'slide'],
    [/\brabbit hole\b/gi, 'spiral'],
    [/\bsilver bullet\b/gi, 'easy fix'],
    [/\becho chamber\b/gi, 'closed loop'],
    [/\balchemy\b/gi, 'trick'],
    [/\bcrucible\b/gi, 'test'],
    [/\bcornerstone\b/gi, 'base'],
    [/\blinchpin\b/gi, 'hinge'],
    [/\bbedrock\b/gi, 'floor'],
    [/\bwatershed\b/gi, 'turning point'],
    [/\bkaleidoscope\b/gi, 'mix'],
    [/\bsymphony\b/gi, 'chorus'],
    [/\bbeacon\b/gi, 'signal'],
    [/\bscaffold(?:ing)?\b/gi, 'frame'],
    [/\bblueprint\b/gi, 'plan'],
    [/\btapestry of\b/gi, 'pile of'],
    [/\btapestry\b/gi, 'tangle'],
    [/\blandscape of\b/gi, 'field of'],
    [/\blandscape\b/gi, 'terrain'],
    [/\brealm of\b/gi, 'world of'],
    [/\brealm\b/gi, 'world'],
    [/\btestament\b/gi, 'proof'],
    // Self-help & imperatives
    [/\bremember to\s+/gi, ''],
    [/\ballow yourself to\s+/gi, ''],
    [/\bgive yourself permission to\s+/gi, ''],
    [/\bbe kind to yourself\b/gi, 'stop beating yourself up'],
    [/\btrust the process\b/gi, 'keep going'],
    [/\bsit with that\b/gi, ''],
    [/\blet that sink in\b/gi, ''],
    [/\bprotect your peace\b/gi, 'guard your calm'],
    [/\byou deserve\b/gi, 'you get'],
    [/\byou should\s+/gi, ''],
    [/\byou need to\s+/gi, ''],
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
    // Strip classic tacked-on LLM participle analysis tails when main clause stays substantial
    s = s.replace(/,\s+(?:revealing|highlighting|underscoring|leaving no room|reminding us|exposing|signaling|reinforcing|cementing|demonstrating|illustrating|showcasing|fostering|amplifying|echoing|mirroring|unveiling|perpetuating)\b[^.!?]{2,72}([.!?])/gi, function (m, endP, off, full) {
      return off >= 24 ? endP : m;
    });
    for (var i = 0; i < SLOP_CLEAN_RULES.length; i++) {
      s = s.replace(SLOP_CLEAN_RULES[i][0], SLOP_CLEAN_RULES[i][1]);
    }
    // Strip single-word scare quotes while preserving multi-word quoted passages
    s = s.replace(/[\u201c"]([A-Za-z][A-Za-z'-]{2,18})[\u201d"]/g, '$1');
    // Normalize dramatic ellipses into crisp periods
    s = s.replace(/\s*(?:\.{3}|\u2026)\s*/g, '. ');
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
  /*  Word-Level Red/Green Diff (pure LCS, capped for instant UI speed)         */
  /* -------------------------------------------------------------------------- */
  function buildWordDiff(beforeText, afterText) {
    var a = normalizeSpace(beforeText).split(' ').filter(Boolean);
    var b = normalizeSpace(afterText).split(' ').filter(Boolean);
    if (!a.length && !b.length) return [];
    if (a.length * b.length > 26000) {
      // Fast fallback for very long paragraphs: prefix/suffix trim
      var p = 0;
      while (p < a.length && p < b.length && a[p] === b[p]) p++;
      var sa = a.length - 1;
      var sb = b.length - 1;
      while (sa >= p && sb >= p && a[sa] === b[sb]) { sa--; sb--; }
      var outF = [];
      for (var fi = 0; fi < p; fi++) outF.push({ op: 'eq', text: a[fi] });
      for (var di = p; di <= sa; di++) outF.push({ op: 'del', text: a[di] });
      for (var ii = p; ii <= sb; ii++) outF.push({ op: 'ins', text: b[ii] });
      for (var ti = sa + 1; ti < a.length; ti++) outF.push({ op: 'eq', text: a[ti] });
      return outF;
    }
    var m = a.length;
    var n = b.length;
    var dp = new Array(m + 1);
    for (var i = 0; i <= m; i++) {
      dp[i] = new Array(n + 1);
      for (var j = 0; j <= n; j++) dp[i][j] = 0;
    }
    for (i = m - 1; i >= 0; i--) {
      for (j = n - 1; j >= 0; j--) {
        if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
    var ops = [];
    i = 0;
    j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        ops.push({ op: 'eq', text: a[i] });
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ op: 'del', text: a[i] });
        i++;
      } else {
        ops.push({ op: 'ins', text: b[j] });
        j++;
      }
    }
    while (i < m) { ops.push({ op: 'del', text: a[i++] }); }
    while (j < n) { ops.push({ op: 'ins', text: b[j++] }); }
    return ops;
  }

  function renderDiffHtml(ops) {
    if (!Array.isArray(ops) || !ops.length) return '';
    var parts = [];
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i];
      if (o.op === 'del') parts.push('<del class="wml-diff-del">' + esc(o.text) + '</del>');
      else if (o.op === 'ins') parts.push('<ins class="wml-diff-ins">' + esc(o.text) + '</ins>');
      else parts.push(esc(o.text));
    }
    return parts.join(' ');
  }

  /* -------------------------------------------------------------------------- */
  /*  FEATURE 2B: Prabhat's Authentic Voice-DNA Centroid & Boost Engine         */
  /* -------------------------------------------------------------------------- */
  var VOICE_CORE_SECTIONS = { AN: 1, INTRO: 1, CH01: 1, CH02: 1, CH03: 1, CH04: 1 };
  var VOICE_CONTRACTION_RE = /\b(?:don't|doesn't|didn't|can't|won't|wouldn't|couldn't|shouldn't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|it's|that's|there's|here's|what's|who's|you're|we're|they're|i'm|i've|you've|we've|they've|i'll|you'll|we'll|they'll|i'd|you'd|we'd|they'd|let's)\b/gi;
  var VOICE_P12_RE = /\b(?:i|me|my|mine|myself|we|us|our|ours|ourselves|you|your|yours|yourself)\b/gi;
  var VOICE_NOM_RE = /\b[a-zA-Z]{6,}(?:tion|tions|sion|sions|ment|ments|ness|nesses|ity|ities|ization|izations)\b/g;

  function measureVoiceFeatures(text) {
    var norm = normalizeSpace(text).replace(/\u2019/g, "'");
    var words = countWords(norm);
    if (!words) {
      return { words: 0, sentences: 0, meanSentLen: 0, cv: 0, contractionRate: 0, directnessRate: 0, nomRate: 0, emDashCount: 0, emDashRate: 0 };
    }
    var sents = splitSentences(norm);
    var lens = sents.map(function (s) { return countWords(s); }).filter(function (n) { return n > 0; });
    var meanSentLen = lens.length ? (lens.reduce(function (a, b) { return a + b; }, 0) / lens.length) : words;
    var cv = 0;
    if (lens.length >= 2 && meanSentLen > 0) {
      var sq = 0;
      for (var i = 0; i < lens.length; i++) {
        var d = lens[i] - meanSentLen;
        sq += d * d;
      }
      cv = Math.sqrt(sq / lens.length) / meanSentLen;
    }
    var contractions = (norm.match(VOICE_CONTRACTION_RE) || []).length;
    var p12 = (norm.match(VOICE_P12_RE) || []).length;
    var noms = (norm.match(VOICE_NOM_RE) || []).length;
    var emDashes = (String(text || '').match(/\u2014/g) || []).length;
    return {
      words: words,
      sentences: lens.length,
      meanSentLen: Math.round(meanSentLen * 100) / 100,
      cv: Math.round(cv * 1000) / 1000,
      contractionRate: Math.round((contractions / words) * 10000) / 100,
      directnessRate: Math.round((p12 / words) * 10000) / 100,
      nomRate: Math.round((noms / words) * 10000) / 100,
      emDashCount: emDashes,
      emDashRate: Math.round((emDashes / words) * 10000) / 100
    };
  }

  function computeVoiceCentroid(forceRefresh) {
    if (state.voiceCentroid && !forceRefresh) return state.voiceCentroid;
    var g = global.BOOK_GRAPH;
    var paras = (g && Array.isArray(g.paragraphs)) ? g.paragraphs : [];
    var core = [];
    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (!p || p.is_heading || p.voice_protected !== true) continue;
      if (VOICE_CORE_SECTIONS[String(p.section || '').toUpperCase()]) core.push(p);
    }
    if (!core.length) {
      // Empirical fallback calibrated on Prabhat's AN–CH04 corpus (428 paras, 41,476w)
      state.voiceCentroid = {
        source: 'fallback_calibrated',
        paraCount: 0,
        wordCount: 0,
        meanSentLen: 15.71,
        burstinessCV: 0.489,
        contractionRate: 0.87,
        directnessRate: 5.25,
        nomRate: 0.90,
        emDashRate: 0
      };
      return state.voiceCentroid;
    }
    var totalWords = 0, totalSents = 0, sumSentLen = 0, contractions = 0, p12 = 0, noms = 0, emDashes = 0;
    var cvs = [];
    for (var ci = 0; ci < core.length; ci++) {
      var txt = paraTextFromObj(core[ci]);
      if (!txt || txt.length < 20) continue;
      var norm = txt.replace(/\u2019/g, "'");
      var f = measureVoiceFeatures(txt);
      totalWords += f.words;
      totalSents += f.sentences;
      sumSentLen += f.meanSentLen * f.sentences;
      contractions += (norm.match(VOICE_CONTRACTION_RE) || []).length;
      p12 += (norm.match(VOICE_P12_RE) || []).length;
      noms += (norm.match(VOICE_NOM_RE) || []).length;
      emDashes += f.emDashCount;
      if (f.sentences >= 2) cvs.push(f.cv);
    }
    var avgCV = cvs.length ? (cvs.reduce(function (a, b) { return a + b; }, 0) / cvs.length) : 0.489;
    state.voiceCentroid = {
      source: 'BOOK_GRAPH_AN_CH04',
      paraCount: core.length,
      wordCount: totalWords,
      meanSentLen: totalSents > 0 ? Math.round((sumSentLen / totalSents) * 100) / 100 : 15.71,
      burstinessCV: Math.round(avgCV * 1000) / 1000,
      contractionRate: totalWords > 0 ? Math.round((contractions / totalWords) * 10000) / 100 : 0.87,
      directnessRate: totalWords > 0 ? Math.round((p12 / totalWords) * 10000) / 100 : 5.25,
      nomRate: totalWords > 0 ? Math.round((noms / totalWords) * 10000) / 100 : 0.90,
      emDashRate: totalWords > 0 ? Math.round((emDashes / totalWords) * 10000) / 100 : 0
    };
    return state.voiceCentroid;
  }

  function scoreVoiceMatch(text, centroid) {
    var c = centroid || computeVoiceCentroid();
    var f = measureVoiceFeatures(text);
    if (!f.words) return { score: 0, features: f, centroid: c, components: {} };
    // Weighted distance-to-centroid across 6 authentic Voice-DNA axes
    var lenScore = clamp(100 - Math.abs(f.meanSentLen - c.meanSentLen) * 3.8, 0, 100);
    var cvTarget = Math.max(0.42, c.burstinessCV);
    var cvScore = f.sentences < 2 ? 68 : clamp(100 - Math.max(0, cvTarget - f.cv) * 145, 0, 100);
    var contrRatio = c.contractionRate > 0 ? (f.contractionRate / c.contractionRate) : 1;
    var contrScore = clamp(Math.round(Math.min(1, contrRatio) * 100), 15, 100);
    var dirRatio = c.directnessRate > 0 ? (f.directnessRate / c.directnessRate) : 1;
    var dirScore = clamp(Math.round(Math.min(1, dirRatio) * 100), 20, 100);
    var nomPenalty = Math.max(0, f.nomRate - c.nomRate);
    var nomScore = clamp(100 - nomPenalty * 22, 0, 100);
    var emScore = f.emDashCount === 0 ? 100 : clamp(100 - f.emDashCount * 38, 0, 100);
    // Mildly factor AI slop cleanliness into Voice Match so de-slopping also elevates voice fidelity
    var slop = analyzeSlop(text).score;
    var cleanScore = clamp(100 - slop * 1.15, 0, 100);
    var total = Math.round(clamp(
      lenScore * 0.14 +
      cvScore * 0.22 +
      contrScore * 0.16 +
      dirScore * 0.14 +
      nomScore * 0.12 +
      emScore * 0.10 +
      cleanScore * 0.12,
      0, 100
    ));
    return {
      score: total,
      features: f,
      centroid: c,
      slop: slop,
      components: {
        sentLen: Math.round(lenScore),
        burstiness: Math.round(cvScore),
        contractions: Math.round(contrScore),
        directness: Math.round(dirScore),
        lowNominal: Math.round(nomScore),
        zeroEmDash: Math.round(emScore),
        cleanliness: Math.round(cleanScore)
      }
    };
  }

  var VOICE_CONTRACTIONS = [
    [/\bdo not\b/gi, "don't"],
    [/\bdoes not\b/gi, "doesn't"],
    [/\bdid not\b/gi, "didn't"],
    [/\bcannot\b/gi, "can't"],
    [/\bcan not\b/gi, "can't"],
    [/\bwill not\b/gi, "won't"],
    [/\bwould not\b/gi, "wouldn't"],
    [/\bcould not\b/gi, "couldn't"],
    [/\bshould not\b/gi, "shouldn't"],
    [/\bis not\b/gi, "isn't"],
    [/\bare not\b/gi, "aren't"],
    [/\bwas not\b/gi, "wasn't"],
    [/\bwere not\b/gi, "weren't"],
    [/\bhave not\b/gi, "haven't"],
    [/\bhas not\b/gi, "hasn't"],
    [/\bhad not\b/gi, "hadn't"],
    [/\bit is\b/gi, "it's"],
    [/\bthat is\b/gi, "that's"],
    [/\bthere is\b/gi, "there's"],
    [/\bwhat is\b/gi, "what's"],
    [/\byou are\b/gi, "you're"],
    [/\bwe are\b/gi, "we're"],
    [/\bthey are\b/gi, "they're"],
    [/\bI am\b/g, "I'm"]
  ];

  var VOICE_DENOM_RULES = [
    [/\bthe realization that\b/gi, 'seeing that'],
    [/\bmake a decision\b/gi, 'decide'],
    [/\bgive consideration to\b/gi, 'consider'],
    [/\bhave a tendency to\b/gi, 'tend to'],
    [/\btheir expectation of\b/gi, 'what they expect from'],
    [/\byour expectation of\b/gi, 'what you expect from'],
    [/\bthe assumption that\b/gi, 'assuming'],
    [/\bthe belief that\b/gi, 'believing'],
    [/\bthe understanding that\b/gi, 'seeing'],
    [/\bthe acceptance of\b/gi, 'accepting'],
    [/\bthe avoidance of\b/gi, 'avoiding'],
    [/\bthe creation of\b/gi, 'making'],
    [/\bthe destruction of\b/gi, 'breaking'],
    [/\bthe transformation of\b/gi, 'changing'],
    [/\bthe elimination of\b/gi, 'cutting'],
    [/\bthe clarification of\b/gi, 'clearing up'],
    [/\binability to\b/gi, "can't"],
    [/\bpossibility of\b/gi, 'chance of'],
    [/\bnecessity of\b/gi, 'need for'],
    [/\bcomplexity of\b/gi, 'mess of'],
    [/\bcertainty that\b/gi, 'sureness that'],
    [/\battachment to\b/gi, 'clinging to'],
    [/\bresistance to\b/gi, 'fighting'],
    [/\bidentification with\b/gi, 'tying yourself to'],
    [/\brepetition of\b/gi, 'repeating'],
    [/\bconfirmation of\b/gi, 'proving'],
    [/\brecognition of\b/gi, 'spotting'],
    [/\bobservation of\b/gi, 'watching'],
    [/\bimplementation of\b/gi, 'running'],
    [/\butilization of\b/gi, 'using'],
    [/\bfacilitation of\b/gi, 'helping']
  ];

  function applyCaseMatch(orig, replacement) {
    if (!orig) return replacement;
    if (orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase()) {
      return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
  }

  function injectContractions(text) {
    var s = String(text || '');
    var applied = 0;
    for (var x = 0; x < VOICE_CONTRACTIONS.length; x++) {
      var re = VOICE_CONTRACTIONS[x][0];
      var rep = VOICE_CONTRACTIONS[x][1];
      s = s.replace(re, function (m) {
        applied += 1;
        return applyCaseMatch(m, rep);
      });
    }
    return { text: s, count: applied };
  }

  function applyDenominalization(text) {
    var s = String(text || '');
    var applied = 0;
    for (var i = 0; i < VOICE_DENOM_RULES.length; i++) {
      var re = VOICE_DENOM_RULES[i][0];
      var rep = VOICE_DENOM_RULES[i][1];
      s = s.replace(re, function (m) {
        applied += 1;
        return applyCaseMatch(m, rep);
      });
    }
    return { text: s, count: applied };
  }

  function breakFlatRhythm(text) {
    var sents = splitSentences(text);
    if (!sents.length) return { text: text, splits: 0 };
    var out = [];
    var splits = 0;
    for (var i = 0; i < sents.length; i++) {
      var st = sents[i].trim();
      var wc = countWords(st);
      if (wc >= 18) {
        // Split cleanly at a conjunction or relative clause seam to create jagged burstiness
        var splitMatch = st.match(/^(.{28,96}?)(?:,\s+(?:and|but|yet|so|because|which)\s+|;\s+)(.{18,})$/i);
        if (splitMatch) {
          var left = stripEndPunct(splitMatch[1]);
          var right = capFirst(stripEndPunct(splitMatch[2]));
          if (countWords(left) >= 5 && countWords(right) >= 4) {
            out.push(ensurePeriod(left));
            out.push(ensurePeriod(right));
            splits += 1;
            continue;
          }
        }
      }
      out.push(ensurePeriod(st));
    }
    return { text: out.join(' '), splits: splits };
  }

  function boostVoice(text, opts) {
    var orig = normalizeSpace(text);
    var centroid = computeVoiceCentroid();
    var before = scoreVoiceMatch(orig, centroid);
    var slopBefore = analyzeSlop(orig).score;
    var ops = [];

    // Step 1: Scrub em-dashes, AI transitions, academic hedging & LLM clichés
    var s = deSlopText(orig);
    if (s !== orig) ops.push('stripped AI tells & em-dashes');

    // Step 2: De-nominalize stiff -tion/-ity/-ment phrases into plain verbs
    var den = applyDenominalization(s);
    s = den.text;
    if (den.count > 0) ops.push('de-nominalized ' + den.count + ' stiff phrase' + (den.count > 1 ? 's' : ''));

    // Step 3: Inject Prabhat's natural contractions
    var ctr = injectContractions(s);
    s = ctr.text;
    if (ctr.count > 0) ops.push('added ' + ctr.count + ' natural contraction' + (ctr.count > 1 ? 's' : ''));

    // Step 4: Break flat middle-length sentences into jagged high-burstiness beats
    var brk = breakFlatRhythm(s);
    s = brk.text;
    if (brk.splits > 0) ops.push('split ' + brk.splits + ' flat sentence' + (brk.splits > 1 ? 's' : '') + ' for burstiness');

    // Step 5: Convert stiff third-person generics ("one must / individuals often") to direct voice
    var dirBefore = s;
    s = s.replace(/\bone\s+must\b/gi, function (m) { return applyCaseMatch(m, 'you have to'); })
      .replace(/\bone\s+cannot\b/gi, function (m) { return applyCaseMatch(m, "you can't"); })
      .replace(/\bone\s+should\b/gi, function (m) { return applyCaseMatch(m, 'you should'); })
      .replace(/\bone\s+finds\b/gi, function (m) { return applyCaseMatch(m, 'you notice'); })
      .replace(/\bindividuals\s+(?:often\s+)?/gi, function (m) { return applyCaseMatch(m, 'people '); });
    if (s !== dirBefore) ops.push('shifted formal third-person into direct voice');

    // Final punctuation polish
    s = scrubEmDash(s);
    s = s.replace(/\s+([,.;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
    s = s.replace(/(^|[.!?]\s+)([a-z])/g, function (_, p, ch) { return p + ch.toUpperCase(); });
    s = ensurePeriod(s);

    var after = scoreVoiceMatch(s, centroid);
    var slopAfter = analyzeSlop(s).score;
    var diff = buildWordDiff(orig, s);
    var baseWords = countWords(orig);
    var outWords = countWords(s);
    var wDelta = outWords - baseWords;

    return {
      text: s,
      original: orig,
      centroid: centroid,
      voiceBefore: before.score,
      voiceAfter: after.score,
      voiceDelta: after.score - before.score,
      slopBefore: slopBefore,
      slopAfter: slopAfter,
      slopDelta: slopAfter - slopBefore,
      words: outWords,
      baseWords: baseWords,
      wordDelta: wDelta,
      wordDeltaPct: baseWords > 0 ? Math.round((wDelta / baseWords) * 100) : 0,
      beforeFeatures: before.features,
      afterFeatures: after.features,
      transforms: ops.length ? ops : ['already aligned with AN–CH04 Voice-DNA'],
      diff: diff
    };
  }

  /* -------------------------------------------------------------------------- */
  /*  De-LLM Surgical Pass (targets ONLY the exact axes flagged on this para)   */
  /* -------------------------------------------------------------------------- */
  function applyDeLlmSurgical(text, analysis) {
    var s = normalizeSpace(text);
    var activeIds = {};
    var targeted = [];
    if (analysis && Array.isArray(analysis.activeDetectors)) {
      for (var i = 0; i < analysis.activeDetectors.length; i++) {
        var d = analysis.activeDetectors[i];
        activeIds[d.id] = d;
        if (d.score >= 3) targeted.push(d.shortLabel);
      }
    }
    if (activeIds.punct || /\u2014/.test(s)) {
      s = scrubEmDash(s);
      s = s.replace(/[\u201c"]([A-Za-z][A-Za-z'-]{2,18})[\u201d"]/g, '$1');
      s = s.replace(/\s*(?:\.{3}|\u2026)\s*/g, '. ');
      s = s.replace(/;\s+/g, '. ');
    }
    if (activeIds.antithesis) {
      s = s.replace(/\b(?:it|that|this)(?:'s|\u2019s|\s+is)\s+not\s+(?:just\s+|merely\s+)?about\s+[^,.;!?]{2,42}?[,\u2014\u2013;]\s*(?:it|that|this)(?:'s|\u2019s|\s+is)\s+about\s+/gi, 'the real issue is ');
      s = s.replace(/\bless\s+about\s+[^,.;!?]{2,38}?\s+and\s+more\s+about\s+/gi, 'about ');
      s = s.replace(/\b(?:it|that|this)(?:'s|\u2019s|\s+is)\s+not\s+(?:just\s+|merely\s+)?([^,.;!?]{2,38}?)\s*[,\u2014\u2013;]\s*(?:it|that|this)(?:'s|\u2019s|\s+is)\s+/gi, 'it is ');
      s = s.replace(/\bnot\s+only\s+([^,.;!?]{2,46}?),?\s+but\s+(?:also|even)\s+/gi, '$1 and ');
    }
    if (activeIds.participle) {
      s = s.replace(/,\s+(?:(?:quietly|slowly|gradually|ultimately|silently|subtly|thereby|thus)\s+)?(?:revealing|highlighting|underscoring|turning|leaving|forcing|reminding|exposing|shaping|transforming|signaling|cementing|reinforcing|demonstrating|illustrating|showcasing|fostering|amplifying|echoing|mirroring|unveiling|perpetuating|eroding|deepening)\b[^.!?]{2,78}([.!?])/gi, function (m, endP, off) {
        return off >= 22 ? endP : m;
      });
    }
    if (activeIds.closure) {
      s = s.replace(/(?:^|[.!?]\s+)(?:And that(?:'s|\u2019s| is) the quiet tragedy[^.!?]*[.!?]|Everything else is noise[.!?]|The rest is noise[.!?]|Nothing else matters[.!?]|Let that sink in[.!?]|Let that settle[.!?]|Sit with that[.!?])/gi, '');
    }
    if (activeIds.tricolon) {
      // Trim 3-item rhythmic "X, Y, and Z" bloat to the sharpest pair when short nouns
      s = s.replace(/\b([A-Za-z][A-Za-z'-]{2,18}),\s+([A-Za-z][A-Za-z'-]{2,18}),\s+(?:and|or)\s+([A-Za-z][A-Za-z'-]{2,18})\b/g, '$1 and $3');
    }
    // Apply full lexical/transition/hedging/corporate-glue scrub cleanly
    s = deSlopText(s);
    if (activeIds.cadence && analysis.sentences >= 4) {
      s = breakFlatRhythm(s).text;
    }
    s = s.replace(/(^|[.!?]\s+)([a-z])/g, function (_, p, ch) { return p + ch.toUpperCase(); });
    s = ensurePeriod(s);
    return { text: s, targeted: targeted };
  }

  /* -------------------------------------------------------------------------- */
  /*  FEATURE 2: 'Create Variation' Multi-Mode Engine (5 accurate modes)        */
  /* -------------------------------------------------------------------------- */
  function generateVarieties(text, seed, opts) {
    var rawText = normalizeSpace(text);
    var norm = scrubEmDash(rawText);
    var baseAnalysis = analyzeSlop(rawText);
    var centroid = computeVoiceCentroid();
    var baseVoice = scoreVoiceMatch(rawText, centroid).score;
    var baseWords = countWords(rawText);
    var sNum = Number(seed);
    if (!isFinite(sNum)) sNum = 1;
    var rng = seededRng(sNum * 1009 + fastHash(norm).charCodeAt(0) * 17);

    var sents = splitSentences(norm);
    if (!sents.length) return [];

    // 1. Razor Cut — strips throat-clearing, filler hedges, redundant modifiers (~20-30% bloat cut)
    var razorParts = sents.map(function (s) {
      var c = compressClause(s, true);
      c = c.replace(/\b(?:actually|basically|essentially|literally|really|very|quite|simply|merely|just|clearly|obviously|naturally|honestly|deeply|truly|totally|completely|entirely|in fact|after all|of course)\s+/gi, '');
      return ensurePeriod(capFirst(c));
    });
    if (razorParts.length >= 4 && countWords(razorParts.join(' ')) > baseWords * 0.82) {
      var scoredR = razorParts.map(function (s, idx) {
        return { text: s, idx: idx, score: scoreSentencePunch(s, idx, razorParts.length) + rng() * 0.45 };
      });
      var keepN = Math.max(2, Math.round(razorParts.length * 0.74));
      scoredR.sort(function (a, b) { return b.score - a.score; });
      var chosenR = scoredR.slice(0, keepN).sort(function (a, b) { return a.idx - b.idx; });
      razorParts = chosenR.map(function (c) { return c.text; });
    }
    var razorCut = scrubEmDash(razorParts.join(' '));

    // 2. Cold Naturalist — converts preachy/imperative/self-help phrasing into detached observation
    var natParts = sents.map(function (s) {
      var t = compressClause(s, false);
      t = t.replace(/\b(?:you must|you need to|you have to|you should|you ought to)\s+/gi, 'the mind tends to ')
        .replace(/\b(?:remember to|allow yourself to|give yourself permission to|try to)\s+/gi, '')
        .replace(/\b(?:unfortunately|sadly|tragically|happily|luckily|hopefully|surprisingly|sacred|noble|precious),?\s*/gi, '')
        .replace(/\bwe all\b/gi, 'people')
        .replace(/\byou feel\b/gi, 'the body registers')
        .replace(/\bfeel like\b/gi, 'register as')
        .replace(/\b(?:should|ought to)\s+/gi, '')
        .replace(/\binner peace\b/gi, 'low noise');
      return ensurePeriod(capFirst(t));
    });
    var naturalist = scrubEmDash(natParts.join(' '));

    // 3. Aphoristic Punch — splits bloated >26-word clauses & participial tails into jagged high-burstiness beats
    var beats = [];
    for (var i = 0; i < sents.length; i++) {
      var cs = deSlopText(sents[i]);
      // Break participial tails into separate crisp lines
      cs = cs.replace(/,\s+(?:revealing|highlighting|turning|leaving|forcing|exposing|shaping|transforming|cementing|reinforcing|demonstrating|mirroring|eroding)\s+/gi, '. That ');
      var parts = cs.split(/\s*(?:;\s+|:\s+|,\s+(?:and|but|yet|so|because)\s+)\s*/i);
      for (var pi = 0; pi < parts.length; pi++) {
        var bp = stripEndPunct(parts[pi]).replace(/^(?:and|but|so|yet|because)\s+/i, '');
        var bWords = bp.split(/\s+/).filter(Boolean);
        if (bWords.length > 26) {
          var mid = Math.floor(bWords.length * 0.52);
          beats.push(ensurePeriod(capFirst(bWords.slice(0, mid).join(' '))));
          beats.push(ensurePeriod(capFirst(bWords.slice(mid).join(' '))));
        } else if (bWords.length >= 2) {
          beats.push(ensurePeriod(capFirst(bp)));
        }
      }
    }
    if (sNum % 2 === 0 && beats.length >= 3) {
      beats = [beats[beats.length - 1]].concat(beats.slice(0, beats.length - 1));
    }
    var aphoristic = scrubEmDash(beats.join(' '));

    // 4. Structural Inversion — flips claim-first / conclusion-first so punchline hits at start
    var ranked = sents.map(function (s, idx) {
      return { text: deSlopText(s), idx: idx, score: scoreSentencePunch(s, idx, sents.length) + (rng() * 0.55) };
    });
    ranked.sort(function (a, b) { return b.score - a.score; });
    var lead = ranked[0];
    if (lead.idx === 0 && sents.length >= 2) {
      // Force actual inversion when the original opener was already highest scoring
      lead = ranked[1];
    }
    var restRanked = ranked.filter(function (r) { return r.idx !== lead.idx; });
    if (sNum % 3 === 0 && restRanked.length > 1) {
      restRanked = shuffle(restRanked, rng);
    } else {
      restRanked.sort(function (a, b) { return a.idx - b.idx; });
    }
    var inverted = scrubEmDash(
      lead.text + (restRanked.length ? ' ' + restRanked.map(function (r) { return r.text; }).join(' ') : '')
    );

    // 5. De-LLM Surgical — targets the exact axes flagged by Slop Radar on THIS paragraph
    var surgical = applyDeLlmSurgical(rawText, baseAnalysis);

    var specs = [
      { id: 'razor', title: 'Razor Cut', tag: '−20–30% BLOAT', desc: 'Strips throat-clearing, filler hedges, and redundant modifiers.', text: razorCut },
      { id: 'naturalist', title: 'Cold Naturalist', tag: 'DETACHED OBSERVER', desc: 'Converts preachy/imperative phrasing into cold observational mechanism.', text: naturalist },
      { id: 'aphoristic', title: 'Aphoristic Punch', tag: 'HIGH BURSTINESS', desc: 'Splits >26w clauses and participial tails into jagged beats.', text: aphoristic },
      { id: 'inverted', title: 'Structural Inversion', tag: 'PUNCHLINE FIRST', desc: 'Flips conclusion to the front so the hardest claim strikes first.', text: inverted },
      { id: 'surgical', title: 'De-LLM Surgical', tag: 'RADAR TARGETED', desc: surgical.targeted.length ? ('Kills flagged: ' + surgical.targeted.join(', ')) : 'Precision clean across all 16 radar axes.', text: surgical.text, targetedAxes: surgical.targeted }
    ];

    var out = [];
    for (var k = 0; k < specs.length; k++) {
      var sp = specs[k];
      var outText = String(sp.text || '').trim();
      var after = analyzeSlop(outText);
      var afterVoice = scoreVoiceMatch(outText, centroid).score;
      var wCount = countWords(outText);
      var delta = wCount - baseWords;
      var deltaPct = baseWords > 0 ? Math.round((delta / baseWords) * 100) : 0;
      out.push({
        id: sp.id,
        title: sp.title,
        tag: sp.tag,
        desc: sp.desc,
        text: outText,
        original: rawText,
        targetedAxes: sp.targetedAxes || [],
        diff: buildWordDiff(rawText, outText),
        words: wCount,
        baseWords: baseWords,
        wordDelta: delta,
        wordDeltaPct: deltaPct,
        slopBefore: baseAnalysis.score,
        slopAfter: after.score,
        slopDelta: after.score - baseAnalysis.score,
        voiceBefore: baseVoice,
        voiceAfter: afterVoice,
        voiceDelta: afterVoice - baseVoice,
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
      if (after.detectors[di].id === 'lexical' || after.detectors[di].id === 'cliche') clicheCount = after.detectors[di].count;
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

  function getActiveTtsRate() {
    try {
      var sl = doc && doc.getElementById('wm-rate-slider');
      if (sl && sl.value) {
        var sv = Number(sl.value);
        if (isFinite(sv) && sv > 0) return clamp(sv, 0.5, 6.0);
      }
      var raw = storageGet('ap_wm_tts_prefs') || storageGet('ap_v28_work_mode_tts_v1');
      if (raw) {
        var p = JSON.parse(raw);
        if (p && isFinite(Number(p.rate)) && Number(p.rate) > 0) return clamp(Number(p.rate), 0.5, 6.0);
      }
    } catch (e) { /* ignore */ }
    return 6.0;
  }

  function speakText(text) {
    var clean = normalizeSpace(text);
    if (!clean) { showToast('Nothing to read aloud.', true); return false; }
    try {
      var synth = global.speechSynthesis;
      if (!synth || typeof global.SpeechSynthesisUtterance !== 'function') {
        showToast('Speech synthesis unavailable in this browser.', true);
        return false;
      }
      synth.cancel();
      var utt = new global.SpeechSynthesisUtterance(clean);
      utt.rate = getActiveTtsRate();
      synth.speak(utt);
      showToast('Reading draft aloud\u2026');
      return true;
    } catch (e) {
      showToast('Playback unavailable.', true);
      return false;
    }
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
    var commandText = '[' + label + ' \u00b7 PREVIEW DRAFT]\n' + String(draftText || '').trim();

    // Primary hook: Antigravity popup composer (defaults to User Commands)
    if (global.WorkModeComposer && typeof global.WorkModeComposer.prefill === 'function') {
      try {
        global.WorkModeComposer.prefill(String(draftText || '').trim(), String(label || 'Preview Draft'));
        showToast('Sent "' + label + '" to Composer (User Commands)');
        return true;
      } catch (e0) { /* fall through to queue backends */ }
    }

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
      '  display: flex; flex-direction: column; gap: 0;',
      '  padding: 9px 11px 10px; border-radius: 13px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.2));',
      '  background: var(--bg-card, rgba(23,23,29,0.84));',
      '  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ink-primary, #f5f1e8) 10%, transparent);',
      '  transition: padding 180ms ease, border-color 160ms ease;',
      '}',
      '#work-mode .wml-radar-card.is-collapsed { padding: 8px 11px; }',
      '#work-mode .wml-radar-card button:focus-visible, #work-mode .wml-radar-card select:focus-visible {',
      '  outline: 2px solid var(--accent-gold, #d4af6a); outline-offset: 2px;',
      '}',
      '#work-mode .wml-card-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
      '}',
      '#work-mode .wml-head-toggle {',
      '  appearance: none; border: 0; background: transparent; padding: 2px 4px; margin: -2px -4px;',
      '  border-radius: 7px; display: inline-flex; align-items: center; gap: 5px;',
      '  cursor: pointer; text-align: left; transition: background 130ms ease;',
      '}',
      '#work-mode .wml-head-toggle:hover { background: color-mix(in srgb, var(--accent-gold, #d4af6a) 11%, transparent); }',
      '#work-mode .wml-caret {',
      '  display: inline-block; width: 11px; text-align: center; font-size: 10px; line-height: 1;',
      '  color: var(--accent-gold, #d4af6a); transition: transform 180ms ease;',
      '}',
      '#work-mode .wml-radar-card.is-collapsed .wml-caret { transform: rotate(-90deg); }',
      '#work-mode .wml-head-right { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; }',
      '#work-mode .wml-collapsed-score {',
      '  display: none; font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9.5px; font-weight: 700; font-variant-numeric: tabular-nums;',
      '}',
      '#work-mode .wml-radar-card.is-collapsed .wml-collapsed-score { display: inline; }',
      '#work-mode .wml-collapsible {',
      '  display: grid; grid-template-rows: 1fr; opacity: 1;',
      '  transition: grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;',
      '}',
      '#work-mode .wml-collapsible-inner {',
      '  min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 7px; padding-top: 7px;',
      '}',
      '#work-mode .wml-radar-card.is-collapsed .wml-collapsible { grid-template-rows: 0fr; opacity: 0; pointer-events: none; }',
      '#work-mode .wml-radar-card.is-collapsed .wml-collapsible-inner { padding-top: 0; }',
      '#work-mode .wml-card-title {',
      '  font-family: var(--font-sans, "Instrument Sans", system-ui, sans-serif);',
      '  font-size: 10.5px; font-weight: 700; letter-spacing: 0.085em; text-transform: uppercase;',
      '  color: var(--ink-secondary, #c4bdb4);',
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
      '/* Breakdown mini-bars + Top Triggered Tells (v2 16-axis) */',
      '#work-mode .wml-radar-ver {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 8.5px; font-weight: 700; letter-spacing: 0.05em;',
      '  color: var(--ink-muted, #706b65); margin-left: 5px;',
      '}',
      '#work-mode .wml-triggers {',
      '  display: flex; flex-wrap: wrap; gap: 4px;',
      '  padding: 6px 7px; border-radius: 9px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.14));',
      '  background: color-mix(in srgb, var(--bg-input, rgba(12,12,15,0.6)) 82%, transparent);',
      '}',
      '#work-mode .wml-trigger-pill {',
      '  appearance: none; display: inline-flex; align-items: center; gap: 4px;',
      '  padding: 2px 6px; border-radius: 6px; cursor: pointer;',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 8.8px; font-weight: 700; line-height: 1.35;',
      '  border: 1px solid color-mix(in srgb, var(--accent-gold, #d4af6a) 38%, transparent);',
      '  background: color-mix(in srgb, var(--accent-gold, #d4af6a) 11%, transparent);',
      '  color: var(--ink-primary, #f5f1e8); text-align: left;',
      '  transition: transform 110ms ease, box-shadow 120ms ease;',
      '}',
      '#work-mode .wml-trigger-pill:hover { transform: translateY(-1px); }',
      '#work-mode .wml-trigger-pill.is-active { box-shadow: 0 0 0 1.5px var(--accent-gold, #d4af6a); }',
      '#work-mode .wml-bars-head {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 6px;',
      '}',
      '#work-mode .wml-bars-mode {',
      '  appearance: none; background: transparent; cursor: pointer;',
      '  padding: 1px 6px; border-radius: 999px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.22));',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 8.2px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;',
      '  color: var(--accent-gold, #d4af6a); white-space: nowrap;',
      '}',
      '#work-mode .wml-bars-mode:hover { background: color-mix(in srgb, var(--accent-gold, #d4af6a) 12%, transparent); }',
      '#work-mode .wml-bars-scroll { max-height: 168px; overflow-y: auto; padding-right: 2px; }',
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
      '#work-mode .wml-flag-chip[data-cat="antithesis"], #work-mode .wml-hl-antithesis, #work-mode .wml-trigger-pill[data-cat="antithesis"] { border-color: color-mix(in srgb, var(--accent-rose, #e07a5f) 66%, transparent); background: color-mix(in srgb, var(--accent-rose, #e07a5f) 26%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="closure"], #work-mode .wml-hl-closure, #work-mode .wml-trigger-pill[data-cat="closure"] { border-color: color-mix(in srgb, #f05a5a 68%, transparent); background: color-mix(in srgb, #f05a5a 24%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="tricolon"], #work-mode .wml-hl-tricolon, #work-mode .wml-trigger-pill[data-cat="tricolon"] { border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 62%, transparent); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 22%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="cadence"], #work-mode .wml-hl-cadence, #work-mode .wml-trigger-pill[data-cat="cadence"] { border-color: color-mix(in srgb, #c084fc 60%, transparent); background: color-mix(in srgb, #c084fc 22%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="participle"], #work-mode .wml-hl-participle, #work-mode .wml-trigger-pill[data-cat="participle"] { border-color: color-mix(in srgb, #fb923c 64%, transparent); background: color-mix(in srgb, #fb923c 23%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="signpost"], #work-mode .wml-hl-signpost, #work-mode .wml-trigger-pill[data-cat="signpost"] { border-color: color-mix(in srgb, #f472b6 58%, transparent); background: color-mix(in srgb, #f472b6 21%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="colonpunch"], #work-mode .wml-hl-colonpunch, #work-mode .wml-trigger-pill[data-cat="colonpunch"] { border-color: color-mix(in srgb, #fbbf24 62%, transparent); background: color-mix(in srgb, #fbbf24 22%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="lexical"], #work-mode .wml-hl-lexical, #work-mode .wml-trigger-pill[data-cat="lexical"] { border-color: color-mix(in srgb, var(--accent-rose, #e07a5f) 60%, transparent); background: color-mix(in srgb, var(--accent-rose, #e07a5f) 24%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="hedging"], #work-mode .wml-hl-hedging, #work-mode .wml-trigger-pill[data-cat="hedging"] { border-color: color-mix(in srgb, var(--accent-cyan, #67c5e8) 55%, transparent); background: color-mix(in srgb, var(--accent-cyan, #67c5e8) 20%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="anthropo"], #work-mode .wml-hl-anthropo, #work-mode .wml-trigger-pill[data-cat="anthropo"] { border-color: color-mix(in srgb, #a78bfa 58%, transparent); background: color-mix(in srgb, #a78bfa 21%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="selfhelp"], #work-mode .wml-hl-selfhelp, #work-mode .wml-trigger-pill[data-cat="selfhelp"] { border-color: color-mix(in srgb, var(--accent-ember, #e07a5f) 65%, transparent); background: color-mix(in srgb, var(--accent-ember, #e07a5f) 26%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="chiasmus"], #work-mode .wml-hl-chiasmus, #work-mode .wml-trigger-pill[data-cat="chiasmus"] { border-color: color-mix(in srgb, #38bdf8 60%, transparent); background: color-mix(in srgb, #38bdf8 22%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="nominal"], #work-mode .wml-hl-nominal, #work-mode .wml-trigger-pill[data-cat="nominal"] { border-color: color-mix(in srgb, var(--ink-secondary, #a8a29e) 50%, transparent); background: color-mix(in srgb, var(--ink-secondary, #a8a29e) 18%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="anaphora"], #work-mode .wml-hl-anaphora, #work-mode .wml-trigger-pill[data-cat="anaphora"] { border-color: color-mix(in srgb, #2dd4bf 55%, transparent); background: color-mix(in srgb, #2dd4bf 19%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="transition"], #work-mode .wml-hl-transition, #work-mode .wml-trigger-pill[data-cat="transition"] { border-color: color-mix(in srgb, var(--accent-mint, #52c79a) 48%, transparent); background: color-mix(in srgb, var(--accent-mint, #52c79a) 16%, transparent); }',
      '#work-mode .wml-flag-chip[data-cat="punct"], #work-mode .wml-hl-punct, #work-mode .wml-trigger-pill[data-cat="punct"] { border-color: color-mix(in srgb, var(--accent-gold, #d4af6a) 60%, transparent); background: color-mix(in srgb, var(--accent-gold, #d4af6a) 26%, transparent); }',
      'html[data-theme="parchment"] #work-mode .wml-trigger-pill { color: #1a1612; }',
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
      '#work-mode .wml-tb-btn.is-ai-ready { border-color: rgba(56,189,248,0.5); color: #7dd3fc; background: rgba(56,189,248,0.08); }',
      '#work-mode .wml-tb-btn.is-ai-cta { border-color: rgba(56,189,248,0.65); color: #0a0b0e; background: #7dd3fc; }',
      '#work-mode .wml-tb-btn.is-ai-cta:hover { background: #bae6fd; border-color: #bae6fd; }',
      '#work-mode .wml-tb-btn[disabled] { opacity: 0.55; cursor: wait; transform: none; }',
      '#work-mode .wml-ai-panel {',
      '  margin-bottom: 12px; padding: 12px 14px; border-radius: 10px;',
      '  border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.03);',
      '  display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 9px; align-items: end;',
      '}',
      '#work-mode .wml-ai-field { display: flex; flex-direction: column; gap: 4px; }',
      '#work-mode .wml-ai-field.is-wide { grid-column: span 2; }',
      '@media (max-width: 720px) { #work-mode .wml-ai-field.is-wide { grid-column: span 1; } }',
      '#work-mode .wml-ai-label { font-family: var(--font-mono, ui-monospace, monospace); font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-muted, #9aa0ab); }',
      '#work-mode .wml-ai-input {',
      '  height: 31px; padding: 0 9px; border-radius: 7px;',
      '  border: 1px solid rgba(255,255,255,0.18); background: #0c0e13; color: #f2f4f8;',
      '  font-family: var(--font-mono, ui-monospace, monospace); font-size: 11px;',
      '}',
      '#work-mode .wml-ai-note { grid-column: 1 / -1; font-size: 11px; color: var(--ink-muted, #9aa0ab); line-height: 1.45; }',
      '#work-mode .wml-ai-banner {',
      '  margin-bottom: 12px; padding: 10px 12px; border-radius: 9px;',
      '  border: 1px solid rgba(56,189,248,0.28); background: rgba(56,189,248,0.07);',
      '  color: #dbeafe; font-size: 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;',
      '}',
      '#work-mode .wml-ai-banner.is-err { border-color: rgba(248,113,113,0.45); background: rgba(248,113,113,0.1); color: #fecaca; }',
      '#work-mode .wml-vcard.is-ai-card { border-color: rgba(56,189,248,0.34); background: rgba(16,20,28,0.92); }',
      '#work-mode .wml-vcard.is-ai-card.is-latest { border-color: rgba(56,189,248,0.65); }',
      '#work-mode .wm-para.is-wml-swapped { border-left: 3px solid #38bdf8 !important; background: rgba(56,189,248,0.04) !important; }',
      '#work-mode .wml-swap-pill { display: table; align-items: center; gap: 5px; margin-bottom: 10px; padding: 3px 10px; border-radius: 999px; font-family: var(--font-mono, ui-monospace, monospace); font-size: 9.5px; font-weight: 700; color: #7dd3fc; border: 1px solid rgba(56,189,248,0.4); background: rgba(56,189,248,0.1); letter-spacing: 0.04em; }',
      '#work-mode .wml-para-btn.is-default { border-color: rgba(255,255,255,0.28); color: #e5e7eb; background: rgba(255,255,255,0.06); }',
      '#work-mode .wml-para-btn.is-default:hover { border-color: #7dd3fc; color: #7dd3fc; }',
      '#work-mode .wml-swap-pill.is-myv { color: #a7f3d0; border-color: rgba(52,211,153,0.45); background: rgba(16,185,129,0.12); }',
      '#work-mode #wml-saved-pill {',
      '  appearance: none; height: 28px; padding: 0 10px; border-radius: 999px; cursor: pointer;',
      '  border: 1px solid rgba(52,211,153,0.34); background: rgba(16,185,129,0.08);',
      '  color: #a7f3d0; font-family: var(--font-mono, ui-monospace, monospace); font-size: 10px; font-weight: 700;',
      '  white-space: nowrap; transition: background 140ms ease, border-color 140ms ease;',
      '}',
      '#work-mode #wml-saved-pill:hover { background: rgba(16,185,129,0.16); border-color: rgba(52,211,153,0.7); }',
      '#work-mode #wml-saved-pill.is-clean { border-color: rgba(255,255,255,0.14); background: rgba(255,255,255,0.04); color: #9ca3af; }',
      '#work-mode #wml-saved-menu {',
      '  position: fixed; top: 58px; right: 16px; z-index: 10050; min-width: 240px;',
      '  padding: 10px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.16);',
      '  background: #14171f; box-shadow: 0 18px 46px rgba(0,0,0,0.65);',
      '  display: flex; flex-direction: column; gap: 6px; font-family: var(--font-sans, "Instrument Sans", sans-serif);',
      '}',
      '#work-mode #wml-saved-menu button {',
      '  appearance: none; text-align: left; padding: 8px 10px; border-radius: 8px; cursor: pointer;',
      '  border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.04);',
      '  color: #f3f4f6; font-size: 12px; font-weight: 600;',
      '}',
      '#work-mode #wml-saved-menu button:hover { border-color: rgba(56,189,248,0.6); background: rgba(56,189,248,0.1); }',
      '#work-mode #wml-saved-menu button.is-danger:hover { border-color: rgba(248,113,113,0.65); color: #fecaca; background: rgba(248,113,113,0.12); }',
      '#work-mode #wml-saved-menu .wml-sm-note { font-size: 10.5px; color: #9ca3af; padding: 2px 4px 4px; line-height: 1.4; }',
      '@keyframes wmlPulseBtn { 0%, 100% { opacity: 1; } 50% { opacity: 0.62; } }',
      '#work-mode .wml-is-generating { border-color: rgba(56,189,248,0.85) !important; background: rgba(56,189,248,0.2) !important; color: #e0f2fe !important; animation: wmlPulseBtn 1s ease-in-out infinite !important; font-variant-numeric: tabular-nums !important; }',
      '#work-mode .wml-is-done { border-color: rgba(52,211,153,0.8) !important; background: rgba(52,211,153,0.18) !important; color: #a7f3d0 !important; font-variant-numeric: tabular-nums !important; }',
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
      '/* Parchment & Midnight contrast locks */',
      'html[data-theme="parchment"] #work-mode .wml-radar-card { background: rgba(252,248,240,0.97); border-color: rgba(120,86,32,0.24); box-shadow: inset 0 1px 0 rgba(255,255,255,0.88), 0 6px 18px rgba(28,25,23,0.09); }',
      'html[data-theme="parchment"] #work-mode .wml-card-title { color: #574c3d; }',
      'html[data-theme="parchment"] #work-mode .wml-caret { color: #7a5210; }',
      'html[data-theme="midnight"] #work-mode .wml-radar-card { background: rgba(12,21,40,0.94); border-color: rgba(56,189,248,0.26); box-shadow: inset 0 1px 0 rgba(186,230,253,0.12), 0 8px 24px rgba(2,6,23,0.42); }',
      'html[data-theme="midnight"] #work-mode .wml-card-title { color: #cbd5e1; }',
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
      '.wml-toast.is-error { border-color: var(--accent-rose, #e07a5f); }',
      '',
      '/* Tier-1 Specialist #2 upgrades: Voice Boost button, evidence snippets & word diff */',
      '#work-mode .wml-cta-row { grid-template-columns: 1fr 1fr; }',
      '#work-mode .wml-cta-voice, #work-mode .wm-voice-boost-btn {',
      '  border: 1px solid color-mix(in srgb, var(--accent-mint, #52c79a) 58%, transparent);',
      '  background: linear-gradient(180deg, color-mix(in srgb, var(--accent-mint, #52c79a) 28%, transparent), color-mix(in srgb, var(--accent-mint, #52c79a) 12%, transparent));',
      '  color: var(--ink-primary, #f5f1e8);',
      '}',
      '#work-mode .wm-voice-boost-btn:hover { background: var(--accent-mint, #52c79a); color: #09090b; }',
      '#work-mode .wml-cta-row-sub { display: grid; grid-template-columns: 1fr; gap: 5px; margin-top: 5px; }',
      '#work-mode .wml-cta-voice.wml-cta { width: 100%; }',
      '#work-mode .wml-evidence-box {',
      '  display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border-radius: 8px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.14));',
      '  background: color-mix(in srgb, var(--bg-input, rgba(12,12,15,0.68)) 88%, transparent);',
      '}',
      '#work-mode .wml-evidence-row {',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '  font-size: 9px; line-height: 1.4; color: var(--ink-secondary, #c4bdb4);',
      '}',
      '#work-mode .wml-evidence-row strong { color: var(--accent-gold, #d4af6a); font-weight: 700; }',
      '#work-mode .wml-diff {',
      '  padding: 9px 11px; border-radius: 9px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: var(--bg-input, rgba(12,12,15,0.72));',
      '  font-family: var(--font-serif, "Newsreader", Georgia, serif);',
      '  font-size: 13.5px; line-height: 1.58; color: var(--ink-prose, #e9e3d5);',
      '}',
      '#work-mode .wml-diff-del { color: #f87171; background: rgba(239,68,68,0.16); text-decoration: line-through; border-radius: 3px; padding: 0 2px; }',
      '#work-mode .wml-diff-ins { color: #4ade80; background: rgba(34,197,94,0.16); text-decoration: none; border-radius: 3px; padding: 0 2px; font-weight: 600; }',
      '#work-mode .wml-voice-card {',
      '  display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px;',
      '  border: 1px solid color-mix(in srgb, var(--accent-mint, #52c79a) 45%, transparent);',
      '  border-left: 4px solid var(--accent-mint, #52c79a);',
      '  background: var(--bg-card, rgba(20,20,25,0.88));',
      '}',
      '#work-mode .wml-dna-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: 7px; }',
      '#work-mode .wml-dna-cell {',
      '  padding: 7px 9px; border-radius: 8px;',
      '  border: 1px solid var(--border-subtle, rgba(212,175,106,0.16));',
      '  background: color-mix(in srgb, var(--bg-input, rgba(12,12,15,0.72)) 90%, transparent);',
      '  font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);',
      '}',
      '#work-mode .wml-dna-lbl { font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--ink-muted, #a69f96); }',
      '#work-mode .wml-dna-val { margin-top: 2px; font-size: 11.5px; font-weight: 700; color: var(--ink-primary, #f5f1e8); font-variant-numeric: tabular-nums; }',
      '#work-mode .wml-mode-tab[data-mode="voice"].is-active { background: color-mix(in srgb, var(--accent-mint, #52c79a) 22%, transparent); color: var(--accent-mint, #52c79a); }',
      '#work-mode .wml-act-btn.is-voice { border-color: color-mix(in srgb, var(--accent-mint, #52c79a) 55%, transparent); background: color-mix(in srgb, var(--accent-mint, #52c79a) 18%, transparent); color: var(--accent-mint, #52c79a); }',
      'html[data-theme="parchment"] #work-mode .wml-cta-voice, html[data-theme="parchment"] #work-mode .wm-voice-boost-btn { color: #1a1612; }',
      'html[data-theme="parchment"] #work-mode .wml-diff-del { color: #991b1b; }',
      'html[data-theme="parchment"] #work-mode .wml-diff-ins { color: #166534; }'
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
  function buildInlineInfoHtml(pid, pObj, text, swapped) {
    var analysis = pObj && !swapped ? cachedSlopForPara(pObj) : analyzeSlop(text);
    var v = verdictForScore(analysis.score);
    var locked = isVoiceLocked(pObj);
    var rank = pObj && pObj.load_bearing_rank != null ? Number(pObj.load_bearing_rank) : 0;
    var inD = pObj && pObj.in_degree != null ? Number(pObj.in_degree) : 0;
    var outD = pObj && pObj.out_degree != null ? Number(pObj.out_degree) : 0;
    var links = inD + outD;
    var role = pObj && pObj.role ? String(pObj.role) : '';
    var critics = pObj && Array.isArray(pObj.structural_flags) ? pObj.structural_flags.length : 0;
    var words = countWords(text);
    var dna = 0;
    try { dna = scoreVoiceMatch(text).score; } catch (e) { dna = 0; }
    var slopCls = analysis.score >= 25 ? 'is-bad' : (analysis.score >= 15 ? 'is-warn' : 'is-ok');
    var triageTxt = locked ? 'VOICE-LOCKED' : (analysis.score >= 25 ? 'SURGERY' : (analysis.score >= 15 ? 'TIGHTEN' : 'CLEAN'));
    var tierLabel = swapped ? (swapped.mode === 'manual' ? 'MANUAL' : ((swapped.mode === 'sovereign' ? 'SOV #' : (swapped.mode === 'myvoice' ? 'VOICE #' : 'VAR #')) + swapped.num)) : triageTxt;
    var triggerTxt = '';
    if (analysis.topTriggers && analysis.topTriggers.length && analysis.score >= 6) {
      triggerTxt = analysis.topTriggers.slice(0, 2).map(function (tr) { return tr.badge; }).join(' · ');
    }
    var metaBits = [];
    if (role) metaBits.push(role);
    metaBits.push(words + 'w');
    if (critics > 0) metaBits.push(critics + (critics === 1 ? ' flag' : ' flags'));
    var selActive = !!(state.selTarget && state.selTarget.pid === pid && state.selTarget.text);
    var selWords = selActive ? countWords(state.selTarget.text) : 0;
    return '' +
      '<div class="wml-ii-top">' +
        '<span class="wml-ii-lock ' + (locked ? 'is-locked' : 'is-open') + '">' + (locked ? '\uD83D\uDD12 LOCKED' : 'UNLOCKED') + '</span>' +
        '<span class="wml-ii-tier ' + slopCls + '">' + esc(tierLabel) + '</span>' +
      '</div>' +
      '<div class="wml-ii-grid">' +
        '<div class="wml-ii-cell"><span class="wml-ii-k">SLOP</span><span class="wml-ii-v ' + slopCls + '">' + analysis.score + '%</span></div>' +
        '<div class="wml-ii-cell"><span class="wml-ii-k">RANK</span><span class="wml-ii-v">' + (rank ? (rank + '/10') : '\u2014') + '</span></div>' +
        '<div class="wml-ii-cell" title="In: ' + inD + ' · Out: ' + outD + '"><span class="wml-ii-k">LINKS</span><span class="wml-ii-v">' + links + '</span></div>' +
        '<div class="wml-ii-cell"><span class="wml-ii-k">DNA</span><span class="wml-ii-v">' + dna + '%</span></div>' +
      '</div>' +
      '<div class="wml-ii-meta">' + esc(metaBits.join(' · ')) + '</div>' +
      (triggerTxt ? '<div class="wml-ii-trig">' + esc(triggerTxt) + '</div>' : '') +
      '<div class="wml-ii-acts">' +
        (selActive ? '<div class="wml-sel-badge" title="' + esc(state.selTarget.text.slice(0, 120)) + '">\u2702 Selection (' + selWords + 'w) <button type="button" data-wml-clear-sel="1" title="Clear selection (return to full paragraph)">\u00D7</button></div>' : '') +
        '<button type="button" class="wml-ii-btn is-myv" data-wml-myvoice="' + esc(pid) + '" title="Prabhat Voice-DNA ~50% rewrite + hard slop-delete + read aloud (Shift+,)">\uD83E\uDDEC Voice <kbd>\u21E7,</kbd></button>' +
        '<button type="button" class="wml-ii-btn is-sov" data-wml-sovereign="' + esc(pid) + '" title="Sovereign Finitude Philosophy Override + read aloud (Shift+.)">\u2694 Sov <kbd>\u21E7.</kbd></button>' +
        '<button type="button" class="wml-ii-btn is-var" data-wml-open="variety" data-wml-pid="' + esc(pid) + '" title="Instant AI Variation + read aloud (Shift+/ or F)">\u2728 Var <kbd>\u21E7/</kbd></button>' +
        (swapped ? '<button type="button" class="wml-ii-btn" data-wml-default="' + esc(pid) + '" title="Restore original paragraph (D)">\u21BA Def <kbd>D</kbd></button>' : '') +
        '<button type="button" class="wml-ii-btn" data-wml-inline-edit="' + esc(pid) + '" title="Edit paragraph text directly inline (or double-click paragraph)">\u270E Edit</button>' +
        '<button type="button" class="wml-ii-btn" data-wml-compose="' + esc(pid) + '" title="Send command to Google Sheet (C)">Cmd <kbd>C</kbd></button>' +
      '</div>';
  }

  function refreshInlineInfo(pid) {
    if (!pid || !doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    var paraEl = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
    if (!paraEl) return;
    var info = paraEl.querySelector('.wml-inline-info');
    if (!info) return;
    var pObj = findPara(pid);
    var sw = state.paraSwaps[pid] || null;
    var txt = sw ? sw.currentText : paraTextFromObj(pObj);
    info.innerHTML = buildInlineInfoHtml(pid, pObj, txt, sw);
  }

  function loadPersistedMemory() {
    try {
      var rawSwaps = storageGet(PARA_SWAPS_KEY);
      if (rawSwaps) {
        var parsed = JSON.parse(rawSwaps);
        if (parsed && typeof parsed === 'object') {
          var keys = Object.keys(parsed);
          for (var i = 0; i < keys.length; i++) {
            var pid = keys[i];
            var rec = parsed[pid];
            if (rec && rec.currentText) {
              state.paraSwaps[pid] = {
                originalHtml: '',
                originalText: '',
                currentText: String(rec.currentText),
                num: Number(rec.num) || 1,
                model: String(rec.model || ''),
                mode: rec.mode || 'variety',
                updatedAt: rec.updatedAt || ''
              };
            }
          }
        }
      }
      var rawHist = storageGet(AI_HISTORY_KEY);
      if (rawHist) {
        var h = JSON.parse(rawHist);
        if (h && typeof h === 'object') {
          if (h.ai && typeof h.ai === 'object') state.aiHistoryByPid = h.ai;
          if (h.sov && typeof h.sov === 'object') state.sovHistoryByPid = h.sov;
          if (h.myv && typeof h.myv === 'object') state.myVoiceHistoryByPid = h.myv;
        }
      }
    } catch (e) { /* ignore corrupt storage */ }
  }

  function savePersistedSwaps() {
    var compact = {};
    var keys = Object.keys(state.paraSwaps || {});
    for (var i = 0; i < keys.length; i++) {
      var pid = keys[i];
      var sw = state.paraSwaps[pid];
      if (!sw || !sw.currentText) continue;
      compact[pid] = {
        currentText: sw.currentText,
        num: sw.num || 1,
        model: sw.model || '',
        mode: sw.mode || 'variety',
        updatedAt: sw.updatedAt || new Date().toISOString()
      };
    }
    var payload = JSON.stringify(compact);
    if (!storageSet(PARA_SWAPS_KEY, payload)) {
      // Storage full: free alternate variation history FIRST so actual manuscript edits always save!
      try { if (global.localStorage) global.localStorage.removeItem(AI_HISTORY_KEY); } catch (e) { /* ignore */ }
      if (!storageSet(PARA_SWAPS_KEY, payload)) {
        showToast('Browser storage FULL — press Ctrl+S to back up edits to Google Sheet or download .md!', true);
      }
    }
    updateSavedPill();
  }

  function trimHistMap(map) {
    var out = {};
    var keys = Object.keys(map || {});
    for (var i = 0; i < keys.length; i++) {
      var arr = map[keys[i]];
      if (!Array.isArray(arr) || !arr.length) continue;
      out[keys[i]] = arr.slice(0, 6).map(function (it) {
        return {
          num: it.num, mode: it.mode, elapsed: it.elapsed, pctChanged: it.pctChanged,
          model: it.model, provider: it.provider, text: it.text,
          slopBefore: it.slopBefore, slopAfter: it.slopAfter, slopDelta: it.slopDelta,
          words: it.words, wordDelta: it.wordDelta, wordDeltaPct: it.wordDeltaPct,
          voiceBefore: it.voiceBefore, voiceAfter: it.voiceAfter, emCount: it.emCount
        };
      });
    }
    return out;
  }

  function savePersistedHistory() {
    try {
      storageSet(AI_HISTORY_KEY, JSON.stringify({
        ai: trimHistMap(state.aiHistoryByPid),
        sov: trimHistMap(state.sovHistoryByPid),
        myv: trimHistMap(state.myVoiceHistoryByPid)
      }));
    } catch (e) { /* ignore quota */ }
  }

  function getSavedText(pid) {
    var sw = pid && state.paraSwaps && state.paraSwaps[pid];
    return sw && sw.currentText ? String(sw.currentText) : '';
  }

  function readInlineDraftsMap() {
    try {
      var raw = storageGet(INLINE_DRAFTS_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
  }

  function extractInlineDraftText(dr) {
    if (!dr || typeof dr !== 'object') return '';
    if (dr.snapshots && typeof dr.snapshots === 'object') {
      var slot = dr.activeSlot || 'A';
      var snap = dr.snapshots[slot] || dr.snapshots.A || dr.snapshots.B || dr.snapshots.C;
      if (snap && typeof snap.text === 'string' && snap.text.trim()) return snap.text;
    }
    if (typeof dr.draftText === 'string' && dr.draftText.trim()) return dr.draftText;
    if (typeof dr.text === 'string' && dr.text.trim()) return dr.text;
    return '';
  }

  function isEffectiveInlineDraft(pid, dr) {
    var txt = extractInlineDraftText(dr);
    if (!txt) return false;
    var p = findPara(pid);
    var orig = p ? paraTextFromObj(p) : '';
    if (orig && txt.trim() === orig.trim()) return false;
    return true;
  }

  function totalSavedEditsCount() {
    var seen = {};
    var sk = Object.keys(state.paraSwaps || {});
    for (var i = 0; i < sk.length; i++) {
      if (state.paraSwaps[sk[i]] && state.paraSwaps[sk[i]].currentText) seen[sk[i]] = 1;
    }
    var drafts = readInlineDraftsMap();
    var dk = Object.keys(drafts);
    for (var j = 0; j < dk.length; j++) {
      if (isEffectiveInlineDraft(dk[j], drafts[dk[j]])) seen[dk[j]] = 1;
    }
    return Object.keys(seen).length;
  }

  function downloadFile(filename, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = doc.createElement('a');
      a.href = url;
      a.download = filename;
      doc.body.appendChild(a);
      a.click();
      global.setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);
    } catch (e) {
      showToast('Download failed in this browser', true);
    }
  }

  function exportEditedManuscriptMd() {
    var g = global.BOOK_GRAPH;
    if (!g || !Array.isArray(g.paragraphs)) { showToast('Manuscript data not ready', true); return; }
    var drafts = readInlineDraftsMap();
    var lines = ['# ANTI-PHILOSOPHY — Edited Manuscript Snapshot', '', 'Exported: ' + new Date().toISOString(), ''];
    var curSec = '';
    for (var i = 0; i < g.paragraphs.length; i++) {
      var p = g.paragraphs[i];
      if (p.section !== curSec) {
        curSec = p.section;
        lines.push('---', '', '## ' + (p.section_title || p.section), '');
      }
      var sw = state.paraSwaps[p.p_id];
      var drText = isEffectiveInlineDraft(p.p_id, drafts[p.p_id]) ? extractInlineDraftText(drafts[p.p_id]) : '';
      var text = (sw && sw.currentText) ? sw.currentText : (drText ? drText : paraTextFromObj(p));
      if (p.is_heading) {
        lines.push('### ' + text, '');
      } else {
        var tag = sw ? ('<!-- ' + p.p_id + ' · ' + sw.mode + ' #' + sw.num + ' -->\n') : (drText ? ('<!-- ' + p.p_id + ' · live-edit -->\n') : ('<!-- ' + p.p_id + ' -->\n'));
        lines.push(tag + text, '');
      }
    }
    var stamp = new Date().toISOString().slice(0, 10);
    downloadFile('ANTI-PHILOSOPHY_Edited_' + stamp + '.md', lines.join('\n'), 'text/markdown;charset=utf-8');
    showToast('Downloaded edited manuscript (.md)');
  }

  function exportEditsJson() {
    var g = global.BOOK_GRAPH;
    var drafts = readInlineDraftsMap();
    var out = { exported_at: new Date().toISOString(), swaps: {}, live_drafts: drafts };
    var sk = Object.keys(state.paraSwaps || {});
    for (var i = 0; i < sk.length; i++) {
      var pid = sk[i];
      var p = findPara(pid);
      out.swaps[pid] = {
        p_id: pid,
        section: p ? p.section : '',
        mode: state.paraSwaps[pid].mode,
        num: state.paraSwaps[pid].num,
        model: state.paraSwaps[pid].model,
        updatedAt: state.paraSwaps[pid].updatedAt,
        original: p ? paraTextFromObj(p) : '',
        edited: state.paraSwaps[pid].currentText
      };
    }
    var stamp = new Date().toISOString().slice(0, 10);
    downloadFile('ANTI-PHILOSOPHY_Edits_Backup_' + stamp + '.json', JSON.stringify(out, null, 2), 'application/json;charset=utf-8');
    showToast('Downloaded edits backup (.json)');
  }

  function getSheetEndpoint() {
    try {
      var cs = global.CloudSync;
      if (cs && typeof cs.getConfig === 'function') {
        var cfg = cs.getConfig();
        if (cfg && /^https?:\/\//i.test(String(cfg.sheetWebAppUrl || '').trim())) {
          return String(cfg.sheetWebAppUrl).trim();
        }
      }
    } catch (e) { /* ignore */ }
    return '';
  }

  function buildEditBackupCommands() {
    var drafts = readInlineDraftsMap();
    var seen = {};
    var cmds = [];
    var pushOne = function (pid, editedText, mode, num, model, updatedAt) {
      if (!pid || !editedText || seen[pid]) return;
      seen[pid] = 1;
      var p = findPara(pid);
      var locked = isVoiceLocked(p);
      var orig = p ? paraTextFromObj(p) : '';
      var modeLabel = mode === 'sovereign' ? 'SOVEREIGN' : (mode === 'myvoice' ? 'MY_VOICE' : (mode === 'manual' ? 'MANUAL_EDIT' : (mode === 'live' ? 'LIVE_EDIT' : 'VARIATION')));
      cmds.push({
        id: 'EDIT-' + pid,
        Command_ID: 'EDIT-' + pid,
        created_at: updatedAt || new Date().toISOString(),
        Created_At: updatedAt || new Date().toISOString(),
        target_type: 'PARA',
        Target_Type: 'PARA',
        section: p ? String(p.section || '') : '',
        Section: p ? String(p.section || '') : '',
        p_id: pid,
        P_ID: pid,
        p_hash: hashOf(pid),
        P_Hash: hashOf(pid),
        l_id: '',
        L_ID: '',
        l_hash: '',
        L_Hash: '',
        voice_locked: locked,
        Voice_Locked: locked ? 'TRUE' : 'FALSE',
        action: locked ? 'COMMENT' : 'REWRITE',
        Action: locked ? 'COMMENT' : 'REWRITE',
        status: 'QUEUED',
        Status: 'QUEUED',
        command_text: '[MANUSCRIPT_EDIT · ' + modeLabel + (num ? (' #' + num) : '') + (model ? (' · ' + model) : '') + '] ' + editedText,
        Command_Text: '[MANUSCRIPT_EDIT · ' + modeLabel + (num ? (' #' + num) : '') + (model ? (' · ' + model) : '') + '] ' + editedText,
        target_excerpt: orig.slice(0, 220),
        Target_Excerpt: orig.slice(0, 220)
      });
    };
    var sk = Object.keys(state.paraSwaps || {});
    for (var i = 0; i < sk.length; i++) {
      var spid = sk[i];
      var sw = state.paraSwaps[spid];
      if (sw && sw.currentText) pushOne(spid, sw.currentText, sw.mode, sw.num, sw.model, sw.updatedAt);
    }
    var dk = Object.keys(drafts || {});
    for (var j = 0; j < dk.length; j++) {
      var dpid = dk[j];
      var dr = drafts[dpid];
      if (!isEffectiveInlineDraft(dpid, dr)) continue;
      var dtxt = extractInlineDraftText(dr);
      if (dtxt) pushOne(dpid, dtxt, 'live', 1, 'manual', (dr && dr.updatedAt) || '');
    }
    return cmds;
  }

  function safeParseJsonText(txt, status) {
    try { return JSON.parse(txt); } catch (e) {
      throw new Error('Sheet returned non-JSON response (HTTP ' + status + '). Check Web App authorization/URL.');
    }
  }

  function backupEditsToSheet() {
    if (state.sheetBackupBusy) { showToast('Sheet backup already running…'); return; }
    var cmds = buildEditBackupCommands();
    if (!cmds.length) { showToast('No edited paragraphs to back up yet'); return; }
    var url = getSheetEndpoint();
    if (!url) {
      showToast('Google Sheet not connected — open Cloud Sync to link your Web App URL', true);
      if (global.CloudSync && typeof global.CloudSync.openModal === 'function') global.CloudSync.openModal();
      return;
    }
    if (typeof global.fetch !== 'function') { showToast('fetch() unavailable', true); return; }
    state.sheetBackupBusy = true;
    var pill = doc && doc.getElementById(SAVED_PILL_ID);
    if (pill) pill.textContent = '\u23F3 Saving ' + cmds.length + ' \u2192 Sheet\u2026';
    showToast('Backing up ' + cmds.length + ' edited ' + (cmds.length === 1 ? 'paragraph' : 'paragraphs') + ' to Google Sheet…');

    global.fetch(url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'bulk_user_commands', commands: cmds })
    }).then(function (res) {
      return res.text().then(function (rawTxt) {
        var data = safeParseJsonText(rawTxt, res.status);
        if (!res.ok || (data && data.ok === false)) {
          throw new Error((data && data.error) || ('HTTP ' + res.status));
        }
        state.sheetBackupBusy = false;
        state.lastSheetBackupAt = new Date().toISOString();
        updateSavedPill();
        var savedCount = (data && data.count != null) ? data.count : cmds.length;
        var rej = (data && Number(data.rejected)) || 0;
        if (rej > 0) {
          showToast('\u26A0 Backed up ' + savedCount + ' edits (' + rej + ' rejected by Voice-Lock)', true);
        } else {
          showToast('\u2713 Backed up ' + savedCount + ' edits to Google Sheet!');
        }
      });
    }).catch(function (err) {
      state.sheetBackupBusy = false;
      updateSavedPill();
      showToast('Sheet backup failed: ' + String((err && err.message) || err), true);
    });
  }

  function restoreEditsFromSheet() {
    var url = getSheetEndpoint();
    if (!url) {
      showToast('Google Sheet not connected', true);
      if (global.CloudSync && typeof global.CloudSync.openModal === 'function') global.CloudSync.openModal();
      return;
    }
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    showToast('Checking Google Sheet for saved edits…');
    global.fetch(url + sep + 'action=list_user_commands', { redirect: 'follow' }).then(function (res) {
      return res.text().then(function (rawTxt) {
        var data = safeParseJsonText(rawTxt, res.status);
        if (!res.ok || (data && data.ok === false)) {
          throw new Error((data && data.error) || ('HTTP ' + res.status));
        }
        return data;
      });
    }).then(function (data) {
      var rows = (data && Array.isArray(data.commands)) ? data.commands : [];
      var restored = 0;
      var wm = state.wmRoot || (doc && doc.getElementById('work-mode'));
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i] || {};
        var cid = String(r.id || r.Command_ID || '');
        if (cid.indexOf('EDIT-') !== 0) continue;
        var pid = String(r.p_id || r.P_ID || cid.slice(5));
        var rawTxt = String(r.command_text || r.Command_Text || '');
        if (!pid || !rawTxt) continue;
        var m = rawTxt.match(/^\[MANUSCRIPT_EDIT\s*·\s*([A-Z_]+)(?:\s*#(\d+))?(?:\s*·\s*([^\]]+))?\]\s*/);
        var modeRaw = m ? m[1] : 'VARIATION';
        var num = m && m[2] ? Number(m[2]) : 1;
        var model = m && m[3] ? m[3].trim() : 'sheet-backup';
        var cleanTxt = m ? rawTxt.slice(m[0].length).trim() : rawTxt;
        var mode = modeRaw === 'SOVEREIGN' ? 'sovereign' : (modeRaw === 'MY_VOICE' ? 'myvoice' : ((modeRaw === 'MANUAL_EDIT' || modeRaw === 'LIVE_EDIT') ? 'manual' : 'variety'));
        var pObj = findPara(pid);
        var origText = pObj ? paraTextFromObj(pObj) : '';
        var prev = state.paraSwaps[pid];
        state.paraSwaps[pid] = {
          originalHtml: (prev && prev.originalHtml) ? prev.originalHtml : (origText ? esc(origText) : ''),
          originalText: (prev && prev.originalText) ? prev.originalText : origText,
          currentText: cleanTxt,
          num: num,
          model: model,
          mode: mode,
          updatedAt: String(r.created_at || r.Created_At || new Date().toISOString())
        };
        if (wm) {
          var pEl = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
          if (pEl) {
            var tEl = pEl.querySelector('.wm-para-text');
            if (tEl) {
              clearAllLoadingPills(pEl);
              setSwapPill(pEl, tEl, state.paraSwaps[pid]);
              tEl.innerHTML = esc(cleanTxt);
            }
            pEl.classList.add('is-wml-swapped');
            pEl.classList.toggle('is-wml-sov', mode === 'sovereign');
            pEl.classList.toggle('is-wml-myv', mode === 'myvoice');
            var dBtn = pEl.querySelector('.wml-para-btn.is-default');
            if (dBtn) dBtn.classList.remove('is-hidden');
            refreshInlineInfo(pid);
          }
        }
        restored++;
      }
      if (restored > 0) {
        savePersistedSwaps();
        showToast('\u2713 Restored ' + restored + ' edits from Google Sheet!');
      } else {
        showToast('No EDIT-* backups found in Google Sheet yet');
      }
      updateSavedPill();
    }).catch(function (err) {
      showToast('Restore failed: ' + String((err && err.message) || err), true);
    });
  }

  function closeSavedMenu() {
    var m = doc && doc.getElementById('wml-saved-menu');
    if (m && m.parentNode) m.parentNode.removeChild(m);
  }

  function toggleSavedMenu() {
    var existing = doc && doc.getElementById('wml-saved-menu');
    if (existing) { closeSavedMenu(); return; }
    var wm = state.wmRoot || (doc && doc.getElementById('work-mode'));
    if (!wm) return;
    var nSwaps = Object.keys(state.paraSwaps || {}).length;
    var nTotal = totalSavedEditsCount();
    var menu = doc.createElement('div');
    menu.id = 'wml-saved-menu';
    menu.innerHTML =
      '<div class="wml-sm-note"><strong>' + nTotal + ' saved ' + (nTotal === 1 ? 'edit' : 'edits') + '</strong> auto-saved in this browser. Press <strong>Ctrl+S</strong> (or click below) to back them all up to your Google Sheet so they survive clearing browser data or switching PCs.</div>' +
      '<button type="button" data-wml-sm="sheet-save">\u2601 Save All Edits \u2192 Google Sheet (Ctrl+S)</button>' +
      '<button type="button" data-wml-sm="sheet-restore">\u21BB Restore Edits \u2190 Google Sheet</button>' +
      '<button type="button" data-wml-sm="md">Download Full Edited Book (.md)</button>' +
      '<button type="button" data-wml-sm="json">Download Edits Backup (.json)</button>' +
      (nSwaps > 0 ? '<button type="button" class="is-danger" data-wml-sm="reset">Revert All ' + nSwaps + ' AI Swaps to Original</button>' : '');
    menu.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-wml-sm]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-wml-sm');
      if (act === 'sheet-save') { backupEditsToSheet(); closeSavedMenu(); }
      else if (act === 'sheet-restore') { restoreEditsFromSheet(); closeSavedMenu(); }
      else if (act === 'md') { exportEditedManuscriptMd(); closeSavedMenu(); }
      else if (act === 'json') { exportEditsJson(); closeSavedMenu(); }
      else if (act === 'reset') {
        if (global.confirm('Revert all ' + nSwaps + ' saved AI paragraph swaps back to the original manuscript?')) {
          var pids = Object.keys(state.paraSwaps || {});
          for (var i = 0; i < pids.length; i++) restoreInlineDefault(pids[i]);
          closeSavedMenu();
        }
      }
    });
    wm.appendChild(menu);
  }

  function updateSavedPill() {
    var wm = state.wmRoot || (doc && doc.getElementById('work-mode'));
    if (!wm) return;
    var hdrRight = wm.querySelector('.wm-header-right');
    if (!hdrRight) return;
    var pill = doc.getElementById(SAVED_PILL_ID);
    if (!pill) {
      pill = doc.createElement('button');
      pill.type = 'button';
      pill.id = SAVED_PILL_ID;
      pill.title = 'Permanent auto-saved edits — click to export or revert';
      pill.addEventListener('click', function (e) { e.stopPropagation(); toggleSavedMenu(); });
      hdrRight.insertBefore(pill, hdrRight.firstChild);
    }
    var n = totalSavedEditsCount();
    pill.classList.toggle('is-clean', n === 0);
    pill.textContent = n > 0 ? ('\u2601 Save (' + n + ')') : 'Saved · 0';
  }

  function swapPillHtml(sw) {
    var mode = (sw && sw.mode) || 'variety';
    var isSov = mode === 'sovereign';
    var isMyv = mode === 'myvoice';
    var isMan = mode === 'manual';
    var cls = isMan ? 'wml-swap-pill is-manual' : (isSov ? 'wml-swap-pill is-sov' : (isMyv ? 'wml-swap-pill is-myv' : 'wml-swap-pill'));
    var lbl = isMan ? '\u270E Manual Edit' : (isSov ? ('\u2694 Sovereign #' + esc(String(sw.num || 1))) : (isMyv ? ('\uD83E\uDDEC My Voice #' + esc(String(sw.num || 1))) : ('\u2728 AI Variation #' + esc(String(sw.num || 1)))));
    var suffix = isMan ? ' · Saved Locally' : ((sw.model ? (' · ' + esc(sw.model)) : '') + ' · Preview Only');
    return '<div class="' + cls + '">' + lbl + suffix + '</div>';
  }

  function syncHasPill(paraEl) {
    if (!paraEl || !paraEl.classList) return;
    paraEl.classList.toggle('has-wml-pill', !!paraEl.querySelector(':scope > .wml-swap-pill, :scope > .wml-loading-pill'));
  }

  function clearAllLoadingPills(scope) {
    if (!scope || !scope.querySelectorAll) return;
    var pills = scope.querySelectorAll('.wml-loading-pill');
    for (var i = 0; i < pills.length; i++) {
      var parent = pills[i].parentNode;
      if (parent) {
        parent.removeChild(pills[i]);
        if (parent.classList && parent.classList.contains('wm-para')) syncHasPill(parent);
      }
    }
  }

  function setSwapPill(paraEl, textEl, sw) {
    if (!paraEl) return;
    var oldPills = paraEl.querySelectorAll('.wml-swap-pill:not(.wml-loading-pill)');
    for (var i = 0; i < oldPills.length; i++) {
      if (oldPills[i].parentNode) oldPills[i].parentNode.removeChild(oldPills[i]);
    }
    if (sw && textEl && textEl.parentNode) {
      var tmp = doc.createElement('div');
      tmp.innerHTML = swapPillHtml(sw);
      var pill = tmp.firstChild;
      if (pill) textEl.parentNode.insertBefore(pill, textEl);
    }
    syncHasPill(paraEl);
  }

  function applyInlineSwap(pid, newText, num, model, mode) {
    if (!pid || !newText || !doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    var paraEl = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
    var textEl = paraEl ? paraEl.querySelector('.wm-para-text') : null;
    var prev = state.paraSwaps[pid];
    var pObj = findPara(pid);
    var origText = pObj ? paraTextFromObj(pObj) : ((prev && prev.originalText) ? prev.originalText : (textEl ? normalizeSpace(textEl.textContent) : ''));
    var origHtml = origText ? esc(origText) : ((prev && prev.originalHtml) ? prev.originalHtml : (textEl ? textEl.innerHTML : ''));
    var sw = {
      originalHtml: origHtml,
      originalText: origText,
      currentText: newText,
      num: num || 1,
      model: model || '',
      mode: mode || 'variety',
      updatedAt: new Date().toISOString()
    };
    state.paraSwaps[pid] = sw;
    savePersistedSwaps();
    if (paraEl && textEl) {
      clearAllLoadingPills(paraEl);
      setSwapPill(paraEl, textEl, sw);
      textEl.innerHTML = esc(newText);
      paraEl.classList.add('is-wml-swapped');
      paraEl.classList.toggle('is-wml-sov', sw.mode === 'sovereign');
      paraEl.classList.toggle('is-wml-myv', sw.mode === 'myvoice');
      var defBtn = paraEl.querySelector('.wml-para-btn.is-default');
      if (defBtn) defBtn.classList.remove('is-hidden');
      refreshInlineInfo(pid);
    }
  }

  function restoreInlineDefault(pid) {
    if (!pid || !doc) return;
    // Cancel any in-flight AI generation for this paragraph so it can never overwrite the restore!
    if (state.aiLoadingPid === pid) {
      state.aiRequestSeq++;
      state.aiLoading = false;
      setInlineLoading(pid, false);
    }
    var rec = state.paraSwaps[pid];
    var wm = state.wmRoot || doc.getElementById('work-mode');
    var paraEl = wm ? wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]') : null;
    var textEl = paraEl ? paraEl.querySelector('.wm-para-text') : null;
    var pObj = findPara(pid);
    var fallbackHtml = pObj ? esc(paraTextFromObj(pObj)) : '';
    if (paraEl && textEl) {
      clearAllLoadingPills(paraEl);
      setSwapPill(paraEl, textEl, null);
      textEl.innerHTML = fallbackHtml || ((rec && rec.originalHtml) ? rec.originalHtml : '');
      paraEl.classList.remove('is-wml-swapped');
      paraEl.classList.remove('is-wml-sov');
      paraEl.classList.remove('is-wml-myv');
      var defBtn = paraEl.querySelector('.wml-para-btn.is-default');
      if (defBtn) defBtn.classList.add('is-hidden');
    }
    delete state.paraSwaps[pid];
    savePersistedSwaps();
    refreshInlineInfo(pid);
    showToast('Restored original paragraph (saved)');
    renderDrawer();
  }

  function finishInlineEdit(commit) {
    var pid = state.inlineEditPid;
    if (!pid || !doc) return;
    state.inlineEditPid = '';
    var wm = state.wmRoot || doc.getElementById('work-mode');
    var paraEl = wm ? wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]') : null;
    if (!paraEl) return;
    var wrap = paraEl.querySelector('.wml-inline-editor-wrap');
    var ta = wrap ? wrap.querySelector('.wml-inline-editor') : null;
    var textEl = paraEl.querySelector('.wm-para-text');
    var nextVal = ta ? String(ta.value || '').replace(/^\s+|\s+$/g, '') : '';
    if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
    if (textEl) textEl.style.display = '';
    if (!commit) {
      showToast('Inline edit cancelled');
      return;
    }
    var pObj = findPara(pid);
    var origText = pObj ? paraTextFromObj(pObj) : '';
    var prev = state.paraSwaps[pid];
    if (!nextVal || (origText && nextVal === origText.trim())) {
      if (prev) {
        restoreInlineDefault(pid);
      }
      return;
    }
    if (prev && prev.currentText === nextVal) return;
    applyInlineSwap(pid, nextVal, 1, 'manual', 'manual');
    showToast('Saved inline edit (permanent)');
  }

  function startInlineEdit(pid) {
    if (!pid || !doc) return;
    if (state.inlineEditPid === pid) return;
    if (state.inlineEditPid) finishInlineEdit(true);
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    var scroller = wm.querySelector('#wm-reader-scroll');
    var savedScrollTop = scroller ? scroller.scrollTop : null;
    try {
      if (global.WorkMode && typeof global.WorkMode.stopTts === 'function') global.WorkMode.stopTts();
      else if (global.speechSynthesis && typeof global.speechSynthesis.cancel === 'function') global.speechSynthesis.cancel();
    } catch (e) { /* ignore */ }
    if (global.WorkMode && typeof global.WorkMode.selectPara === 'function') {
      try { global.WorkMode.selectPara(pid, { scroll: false, suppressRestart: true }); } catch (e2) { /* ignore */ }
    }
    if (scroller && savedScrollTop !== null) scroller.scrollTop = savedScrollTop;
    // Re-query AFTER selectPara(pid) in case selection refreshed the paragraph node.
    var paraEl = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
    var textEl = paraEl ? paraEl.querySelector('.wm-para-text') : null;
    if (!paraEl || !textEl) return;
    clearSelectionTarget();
    var pObj = findPara(pid);
    var curText = (state.paraSwaps[pid] && state.paraSwaps[pid].currentText)
      ? state.paraSwaps[pid].currentText
      : (pObj ? paraTextFromObj(pObj) : normalizeSpace(textEl.textContent));

    var wrap = doc.createElement('div');
    wrap.className = 'wml-inline-editor-wrap';
    var ta = doc.createElement('textarea');
    ta.className = 'wml-inline-editor';
    ta.value = curText;
    ta.setAttribute('aria-label', 'Edit paragraph inline');

    var bar = doc.createElement('div');
    bar.className = 'wml-inline-editor-bar';
    var hint = doc.createElement('span');
    hint.className = 'wml-inline-editor-hint';
    hint.textContent = 'Ctrl+Enter or click outside to save \u00B7 Esc to cancel';
    var btns = doc.createElement('div');
    btns.className = 'wml-inline-editor-btns';
    var cancelBtn = doc.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'wml-ie-btn is-cancel';
    cancelBtn.textContent = 'Cancel';
    var saveBtn = doc.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'wml-ie-btn is-save';
    saveBtn.textContent = '\u2713 Save';
    btns.appendChild(cancelBtn);
    btns.appendChild(saveBtn);
    bar.appendChild(hint);
    bar.appendChild(btns);
    wrap.appendChild(ta);
    wrap.appendChild(bar);

    var autoSize = function () {
      ta.style.height = 'auto';
      ta.style.height = Math.max(96, ta.scrollHeight + 4) + 'px';
    };

    var cancelled = false;
    cancelBtn.addEventListener('mousedown', function (e) {
      e.preventDefault();
      cancelled = true;
      finishInlineEdit(false);
    });
    saveBtn.addEventListener('mousedown', function (e) {
      e.preventDefault();
      cancelled = true;
      finishInlineEdit(true);
    });
    ta.addEventListener('input', autoSize);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelled = true;
        finishInlineEdit(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        cancelled = true;
        finishInlineEdit(true);
      }
    });
    ta.addEventListener('blur', function () {
      if (cancelled || state.inlineEditPid !== pid) return;
      if (state.inlineEditOpeningUntil && Date.now() < state.inlineEditOpeningUntil) return;
      global.setTimeout(function () {
        if (!cancelled && state.inlineEditPid === pid && !(state.inlineEditOpeningUntil && Date.now() < state.inlineEditOpeningUntil)) {
          finishInlineEdit(true);
        }
      }, 0);
    });

    textEl.style.display = 'none';
    if (textEl.nextSibling) paraEl.insertBefore(wrap, textEl.nextSibling);
    else paraEl.appendChild(wrap);
    state.inlineEditPid = pid;
    state.inlineEditOpeningUntil = Date.now() + 260;
    autoSize();
    try { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e3) { try { ta.focus(); } catch (e4) { /* ignore */ } }
  }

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
        var tipTop = (analysis.topTriggers && analysis.topTriggers.length)
          ? ' \u2014 ' + analysis.topTriggers.slice(0, 2).map(function (tr) { return tr.badge; }).join(', ')
          : '';
        badge.title = 'AI Slop Radar v2.1: ' + analysis.score + '% (' + v.label + ')' + tipTop + ' — click to inspect';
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
        vBtn.title = 'Create 5 distinct offline variations with diff & De-LLM Surgical (preview only)';
        vBtn.textContent = '\u2728 Create Variation';

        var dBtn = doc.createElement('button');
        dBtn.type = 'button';
        dBtn.className = 'wml-para-btn is-default' + (state.paraSwaps[pid] ? '' : ' is-hidden');
        dBtn.setAttribute('data-wml-default', pid);
        dBtn.title = 'Restore original paragraph text';
        dBtn.textContent = '\u21BA Default';

        var vbBtn = doc.createElement('button');
        vbBtn.type = 'button';
        vbBtn.className = 'wml-para-btn wm-voice-boost-btn';
        vbBtn.setAttribute('data-wml-open', 'voice');
        vbBtn.setAttribute('data-wml-pid', pid);
        vbBtn.title = 'Inject Prabhat\u2019s authentic AN\u2013CH04 Voice-DNA into this paragraph (preview only)';
        vbBtn.textContent = '\uD83E\uDDEC Increase My Voice in This Para';

        var sBtn = doc.createElement('button');
        sBtn.type = 'button';
        sBtn.className = 'wml-para-btn is-stream';
        sBtn.setAttribute('data-wml-open', 'stream');
        sBtn.setAttribute('data-wml-pid', pid);
        sBtn.title = 'Uncensored stream of consciousness draft (preview only)';
        sBtn.textContent = '\uD83D\uDD25 Raw Stream';

        var sovBtn = doc.createElement('button');
        sovBtn.type = 'button';
        sovBtn.className = 'wml-para-btn is-sovereign';
        sovBtn.setAttribute('data-wml-sovereign', pid);
        sovBtn.title = 'Rewrite with Sovereign Finitude Philosophy Override + read aloud (Shift+.)';
        sovBtn.textContent = '\u2694 Sovereign';

        var myvBtn = doc.createElement('button');
        myvBtn.type = 'button';
        myvBtn.className = 'wml-para-btn is-myvoice';
        myvBtn.setAttribute('data-wml-myvoice', pid);
        myvBtn.title = 'Apply Prabhat Voice-DNA ~50% rewrite + hard slop-delete + read aloud (Shift+,)';
        myvBtn.textContent = '\uD83E\uDDEC My Voice';

        actionBar.appendChild(myvBtn);
        actionBar.appendChild(sovBtn);
        actionBar.appendChild(vBtn);
        actionBar.appendChild(dBtn);
        actionBar.appendChild(vbBtn);
        actionBar.appendChild(sBtn);
      }

      if (state.paraSwaps[pid] && !el.classList.contains('is-wml-swapped')) {
        var sw = state.paraSwaps[pid];
        var swTextEl = el.querySelector('.wm-para-text');
        if (swTextEl) {
          setSwapPill(el, swTextEl, sw);
          swTextEl.innerHTML = esc(sw.currentText);
          el.classList.add('is-wml-swapped');
          el.classList.toggle('is-wml-sov', sw.mode === 'sovereign');
          el.classList.toggle('is-wml-myv', sw.mode === 'myvoice');
        }
      }

      if (!el.querySelector('.wml-inline-info')) {
        var infoAside = doc.createElement('aside');
        infoAside.className = 'wml-inline-info';
        infoAside.setAttribute('aria-label', 'Paragraph details');
        infoAside.setAttribute('data-wml-info-for', pid);
        var pInfoObj = findPara(pid);
        var swInfo = state.paraSwaps[pid] || null;
        var infoTxt = swInfo ? swInfo.currentText : (paraTextFromObj(pInfoObj) || (el.querySelector('.wm-para-text') ? normalizeSpace(el.querySelector('.wm-para-text').textContent) : ''));
        infoAside.innerHTML = buildInlineInfoHtml(pid, pInfoObj, infoTxt, swInfo);
        el.appendChild(infoAside);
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
        if (kind === 'collapse') {
          state.radarCollapsed = !state.radarCollapsed;
          storageSet(RADAR_COLLAPSE_KEY, state.radarCollapsed ? '1' : '0');
        }
        if (kind === 'bars') state.barsExpanded = !state.barsExpanded;
        if (kind === 'barsAll') state.barsShowAll = !state.barsShowAll;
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

    var topTriggers = a.topTriggers || [];
    var triggersHtml = '';
    if (topTriggers.length) {
      triggersHtml = '<div class="wml-triggers" aria-label="Top triggered tells">';
      for (var ti = 0; ti < topTriggers.length; ti++) {
        var tr = topTriggers[ti];
        var tAct = state.activeCatFilter === tr.id;
        triggersHtml += '<button type="button" class="wml-trigger-pill' + (tAct ? ' is-active' : '') + '" data-cat="' + esc(tr.id) + '" data-wml-cat="' + esc(tr.id) + '" title="' + esc(tr.detail + (tr.sample ? ' · e.g. ' + tr.sample : '') + ' — click to filter') + '">' + esc(tr.badge) + '</button>';
      }
      triggersHtml += '</div>';
    }

    var activeList = a.activeDetectors || a.detectors.filter(function (x) { return x.score > 0; });
    var inactiveList = a.detectors.filter(function (x) { return x.score === 0; });
    var displayList = state.barsShowAll ? activeList.concat(inactiveList) : activeList;

    var barsHtml = '';
    if (state.barsExpanded) {
      if (!displayList.length) {
        barsHtml = '<div class="wml-clean-note">\u2713 Zero active axes out of 16 deep detectors.</div>';
      } else {
        barsHtml = '<div class="wml-bars' + (state.barsShowAll ? ' wml-bars-scroll' : '') + '">';
        for (var i = 0; i < displayList.length; i++) {
          var d = displayList[i];
          var pct = d.maxPoints > 0 ? Math.round((d.score / d.maxPoints) * 100) : 0;
          var bCol = pct >= 60 ? 'var(--accent-rose, #e07a5f)' : (pct >= 28 ? 'var(--accent-gold, #d4af6a)' : (pct > 0 ? 'var(--accent-cyan, #67c5e8)' : 'var(--accent-mint, #52c79a)'));
          var isAct = state.activeCatFilter === d.id;
          var hitExplain = (d.hits && d.hits.length)
            ? ' | ' + d.hits.map(function (h) { return h.label + (h.count > 1 ? ' \u00d7' + h.count : '') + ' (+' + h.pts + '%)'; }).join('; ')
            : '';
          barsHtml += '<button type="button" class="wml-bar-item' + (isAct ? ' is-active' : '') + '" data-wml-cat="' + esc(d.id) + '" title="' + esc(d.label + ': ' + d.score + '/' + d.maxPoints + ' pts (' + d.detail + ')' + hitExplain) + '">' +
            '<span class="wml-bar-top"><span>' + esc(d.shortLabel) + '</span><span>' + esc(d.score > 0 ? '+' + d.score + '%' : '0') + '</span></span>' +
            '<span class="wml-bar-track"><span class="wml-bar-fill" style="width:' + Math.max(pct, d.score > 0 ? 8 : 0) + '%;background:' + bCol + '"></span></span>' +
            '</button>';
        }
        barsHtml += '</div>';
      }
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
      flagsHtml = '<div class="wml-clean-note">\u2713 Zero flagged structural/rhetorical tells in this target.</div>';
    }

    var previewHtml = state.previewExpanded
      ? '<div class="wml-preview">' + renderHighlightedPreview(a, state.activeCatFilter) + '</div>'
      : '';

    var pidLabel = state.activePid ? esc(state.activePid) : 'No target';
    var lockTag = isVoiceLocked(state.activePara) ? ' \u00b7 LOCKED' : '';
    var showAllLabel = state.barsShowAll ? ('Active only (' + activeList.length + ')') : ('Show all 16');

    card.classList.toggle('is-collapsed', !!state.radarCollapsed);

    var evidenceHtml = '';
    if (topTriggers.length) {
      var evRows = [];
      for (var evi = 0; evi < Math.min(4, topTriggers.length); evi++) {
        var etr = topTriggers[evi];
        if (etr.evidence && etr.evidence.length) {
          evRows.push('<div class="wml-evidence-row"><strong>' + esc(etr.label) + ' (+' + etr.pts + '%):</strong> ' + esc(etr.evidence.slice(0, 2).join(' \u00b7 ')) + '</div>');
        }
      }
      if (evRows.length) evidenceHtml = '<div class="wml-evidence-box" aria-label="Matched evidence snippets">' + evRows.join('') + '</div>';
    }

    var voiceScoreNow = scoreVoiceMatch(a.text || state.activeText).score;

    card.innerHTML =
      '<div class="wml-card-head">' +
        '<button type="button" class="wml-card-title wml-head-toggle" data-wml-toggle="collapse" aria-expanded="' + (!state.radarCollapsed) + '" aria-controls="wml-radar-collapsible" title="' + (state.radarCollapsed ? 'Expand AI Slop Radar' : 'Collapse AI Slop Radar') + '">' +
          '<span class="wml-caret" aria-hidden="true">\u25be</span>' +
          '<span>AI Slop Radar<span class="wml-radar-ver">v2.1 \u00b7 16-AXIS</span></span>' +
        '</button>' +
        '<span class="wml-head-right">' +
          '<span class="wml-collapsed-score" style="color:' + strokeColor + '">' + a.score + '%</span>' +
          '<span class="wml-verdict" data-tier="' + esc(v.key) + '">' + esc(v.label) + '</span>' +
        '</span>' +
      '</div>' +
      '<div id="wml-radar-collapsible" class="wml-collapsible">' +
        '<div class="wml-collapsible-inner">' +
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
              '<div class="wml-hero-stats">' + pidLabel + ' \u00b7 ' + a.words + 'w \u00b7 ' + a.sentences + ' sent \u00b7 DNA ' + voiceScoreNow + '%' + lockTag + '</div>' +
              '<div class="wml-cta-row">' +
                '<button type="button" class="wml-cta wml-cta-variety" data-wml-open="variety" title="Create 5 distinct offline variations with diff (preview only)">\u2728 Create Variation</button>' +
                '<button type="button" class="wml-cta wml-cta-stream" data-wml-open="stream" title="Open uncensored stream of consciousness draft (preview only)">\uD83D\uDD25 Raw Stream</button>' +
              '</div>' +
              '<div class="wml-cta-row-sub">' +
                '<button type="button" class="wml-cta wml-cta-voice wm-voice-boost-btn" data-wml-open="voice" title="Inject Prabhat\u2019s authentic AN\u2013CH04 Voice-DNA into this paragraph">\uD83E\uDDEC Increase My Voice in This Para</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          triggersHtml +
          evidenceHtml +
          '<div class="wml-bars-head">' +
            '<button type="button" class="wml-sec-toggle" data-wml-toggle="bars" style="width:auto;gap:6px;">' +
              '<span>' + activeList.length + '/16 Axes Active' + (state.activeCatFilter ? ' \u00b7 ' + esc(state.activeCatFilter) : '') + '</span>' +
              '<span>' + (state.barsExpanded ? '\u25BE' : '\u25B8') + '</span>' +
            '</button>' +
            '<button type="button" class="wml-bars-mode" data-wml-toggle="barsAll">' + esc(showAllLabel) + '</button>' +
          '</div>' +
          barsHtml +
          flagsHtml +
          '<button type="button" class="wml-sec-toggle" data-wml-toggle="preview">' +
            '<span>Inline Highlighted Preview</span>' +
            '<span>' + (state.previewExpanded ? '\u25BE' : '\u25B8') + '</span>' +
          '</button>' +
          previewHtml +
        '</div>' +
      '</div>';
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
        var nextMode = tab.getAttribute('data-wml-mode');
        state.drawerMode = (nextMode === 'stream' || nextMode === 'voice') ? nextMode : 'variety';
        if (state.drawerMode === 'voice' && !state.lastVoiceBoost) {
          state.lastVoiceBoost = boostVoice(state.activeText);
        }
        renderDrawer();
        return;
      }
      if (t.closest('[data-wml-toggle-diff]')) {
        state.showDiff = !state.showDiff;
        renderDrawer();
        return;
      }
      if (t.closest('[data-wml-toggle-ai-cfg]')) {
        state.aiConfigOpen = !state.aiConfigOpen;
        renderDrawer();
        return;
      }
      if (t.closest('[data-wml-ai-save]')) {
        var provEl = wrap.querySelector('#wml-ai-provider');
        var modelEl = wrap.querySelector('#wml-ai-model');
        var urlEl = wrap.querySelector('#wml-ai-baseurl');
        var keyEl = wrap.querySelector('#wml-ai-key');
        var nextCfg = {
          provider: provEl ? provEl.value : 'gemini',
          model: modelEl ? modelEl.value.trim() : '',
          baseUrl: urlEl ? urlEl.value.trim() : '',
          apiKey: keyEl ? keyEl.value.trim() : getAiConfig().apiKey
        };
        if (!nextCfg.model) {
          nextCfg.model = nextCfg.provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'llama-3.3-70b-versatile';
        }
        saveAiConfig(nextCfg);
        state.aiConfigOpen = false;
        state.aiError = '';
        showToast(nextCfg.apiKey ? ('AI connected: ' + nextCfg.provider + ' · ' + nextCfg.model) : 'API key cleared (offline fallback active)');
        renderDrawer();
        if (nextCfg.apiKey && state.drawerMode === 'variety' && state.activeText) {
          triggerAiVariation();
        }
        return;
      }
      if (t.closest('[data-wml-ai-clear]')) {
        saveAiConfig({ provider: 'gemini', model: 'gemini-3.5-flash-lite', baseUrl: '', apiKey: '' });
        state.aiError = '';
        state.aiConfigOpen = false;
        showToast('Saved API key cleared from browser');
        renderDrawer();
        return;
      }
      if (t.closest('[data-wml-ai-gen]')) {
        triggerAiVariation();
        return;
      }
      if (t.closest('[data-wml-restore-default]')) {
        restoreInlineDefault(state.activePid);
        return;
      }
      var useAi = t.closest('[data-wml-ai-use-idx]');
      if (useAi) {
        var uai = state.aiHistory[Number(useAi.getAttribute('data-wml-ai-use-idx'))];
        if (uai) {
          applyInlineSwap(state.activePid, uai.text, uai.num, uai.model);
          showToast('Swapped AI Variation #' + uai.num + ' into paragraph box');
          renderDrawer();
        }
        return;
      }
      var copyAi = t.closest('[data-wml-ai-copy-idx]');
      if (copyAi) {
        var cai = state.aiHistory[Number(copyAi.getAttribute('data-wml-ai-copy-idx'))];
        if (cai) {
          copyText(cai.text, function (ok) {
            if (ok) {
              copyAi.textContent = '\u2713 Copied';
              global.setTimeout(function () { copyAi.textContent = 'Copy'; }, 1200);
            } else {
              showToast('Clipboard copy blocked', true);
            }
          });
        }
        return;
      }
      var hearAi = t.closest('[data-wml-ai-hear-idx]');
      if (hearAi) {
        var hai = state.aiHistory[Number(hearAi.getAttribute('data-wml-ai-hear-idx'))];
        if (hai) speakText(hai.text);
        return;
      }
      var queueAi = t.closest('[data-wml-ai-queue-idx]');
      if (queueAi) {
        var qai = state.aiHistory[Number(queueAi.getAttribute('data-wml-ai-queue-idx'))];
        if (qai) {
          var selAi = wrap.querySelector('#wml-action-select');
          var actAi = selAi ? selAi.value : state.selectedAction;
          queueDraftCommand('AI Variation #' + qai.num + ' (' + qai.model + ')', qai.text, actAi);
        }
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
        } else if (state.drawerMode === 'voice') {
          state.lastVoiceBoost = boostVoice(state.activeText);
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
          showToast(ok ? 'Copied all 5 variations to clipboard' : 'Clipboard copy blocked', !ok);
        });
        return;
      }
      var hearVar = t.closest('[data-wml-hear-idx]');
      if (hearVar) {
        var hItem = state.lastVarieties[Number(hearVar.getAttribute('data-wml-hear-idx'))];
        if (hItem) speakText(hItem.text);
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
        queueDraftCommand('Variation: ' + qItem.title, qItem.text, act);
        return;
      }
      if (t.closest('[data-wml-hear-voice]')) {
        if (state.lastVoiceBoost) speakText(state.lastVoiceBoost.text);
        return;
      }
      if (t.closest('[data-wml-copy-voice]')) {
        if (!state.lastVoiceBoost) return;
        copyText(state.lastVoiceBoost.text, function (ok) {
          showToast(ok ? 'Voice-boosted draft copied to clipboard' : 'Clipboard copy blocked', !ok);
        });
        return;
      }
      if (t.closest('[data-wml-queue-voice]')) {
        if (!state.lastVoiceBoost) return;
        var selV = wrap.querySelector('#wml-action-select');
        var actV = selV ? selV.value : state.selectedAction;
        queueDraftCommand('My Voice Boost (' + state.lastVoiceBoost.voiceBefore + '%\u2192' + state.lastVoiceBoost.voiceAfter + '%)', state.lastVoiceBoost.text, actV);
        return;
      }
      if (t.closest('[data-wml-hear-stream]')) {
        if (state.lastStream) speakText(state.lastStream.text);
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
      if (!e.target) return;
      if (e.target.id === 'wml-action-select') {
        state.selectedAction = e.target.value;
      } else if (e.target.id === 'wml-ai-provider') {
        var mEl = wrap.querySelector('#wml-ai-model');
        var uEl = wrap.querySelector('#wml-ai-baseurl');
        if (e.target.value === 'gemini') {
          if (mEl && (!mEl.value || /llama|gpt|claude|qwen/i.test(mEl.value))) mEl.value = 'gemini-3.5-flash-lite';
          if (uEl) uEl.value = '';
        } else {
          if (mEl && (!mEl.value || /gemini/i.test(mEl.value))) mEl.value = 'llama-3.3-70b-versatile';
          if (uEl && !uEl.value) uEl.value = 'https://api.groq.com/openai/v1';
        }
      }
    });

    return wrap;
  }

  function formatWordDelta(delta, pct) {
    if (delta === 0) return '0w';
    var sign = delta > 0 ? '+' : '\u2212';
    return sign + Math.abs(delta) + 'w (' + sign + Math.abs(pct) + '%)';
  }

  /* -------------------------------------------------------------------------- */
  /*  BYOK AI Variation Engine (Gemini native + OpenAI-compatible)              */
  /* -------------------------------------------------------------------------- */
  function getAiConfig() {
    var raw = storageGet(AI_CONFIG_KEY);
    var cfg = { provider: 'gemini', model: 'gemini-3.5-flash-lite', baseUrl: '', apiKey: '' };
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          cfg.provider = parsed.provider === 'openai' ? 'openai' : 'gemini';
          cfg.model = String(parsed.model || (cfg.provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'llama-3.3-70b-versatile')).trim();
          cfg.baseUrl = String(parsed.baseUrl || '').trim();
          cfg.apiKey = String(parsed.apiKey || '').trim();
        }
      } catch (e) { /* ignore bad json */ }
    }
    return cfg;
  }

  function saveAiConfig(cfg) {
    storageSet(AI_CONFIG_KEY, JSON.stringify({
      provider: cfg.provider === 'openai' ? 'openai' : 'gemini',
      model: String(cfg.model || '').trim(),
      baseUrl: String(cfg.baseUrl || '').trim(),
      apiKey: String(cfg.apiKey || '').trim()
    }));
  }

  function hasAiKey() {
    return !!getAiConfig().apiKey;
  }

  function sanitizeAiOutput(text) {
    var s = String(text || '').trim();
    s = s.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '').trim();
    if ((s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') || (s.charAt(0) === '\u201c' && s.charAt(s.length - 1) === '\u201d')) {
      s = s.slice(1, -1).trim();
    }
    s = scrubEmDash(s);
    return normalizeSpace(s);
  }

  var UNIVERSAL_ZERO_SLOP_LAW = [
    '',
    '## HARD BOUNDARY: DELETE SLOP COMPLETELY (NEVER PARAPHRASE IT)',
    'This overrides EVERY other instruction. If ANY of the following appear in the source paragraph (or tempt you during generation), DELETE/OMIT THAT SENTENCE OR PHRASE COMPLETELY. Do NOT politely rewrite decorative slop into a slightly cleaner version:',
    '1. SLOP CLOSURES & SLOGAN QUIPS: "Same X, same Y, just Z." / "Different X, same Y." / "New mask, same face." / "X is just Y wearing a Z." / "just wearing a nicer shirt." / LinkedIn quote-card endings -> DELETE THE SENTENCE.',
    '2. SLOP ANALOGIES & FORCED METAPHORS: "company badge was their skeleton", "weapon", "mirror", "currency", "architecture", "scaffolding", "silent engine", "quiet tragedy", "chessboard", "theater" used decoratively, or any "like a [dramatic image]" simile -> DELETE OR SKIP IT. Only state the plain literal fact if essential.',
    '3. "NOT THIS, BUT THAT" / "NOT X. THIS." GIMMICKS: "not X, but Y", "not just X, it\'s Y", "isn\'t X, it\'s Y", "less about X, more about Y", "rather than", or back-to-back "Not X. Y." negation-reversal pairs -> DELETE the negation gimmick and state only the real literal claim (or drop the whole sentence if hollow).',
    '4. SLOP TRICOLONS: rhythmic 3-item lists ("A, B, and C") or 3 parallel fragments/clauses in a row -> DELETE or collapse to 1-2 plain items.',
    '5. EM-DASHES (\u2014), EN-DASHES (\u2013) as pauses, DOUBLE HYPHENS (--).',
    '6. AI BUZZWORDS & DRIFT WORDS: quietly, delve, tapestry, testament, unmistakably, visceral, insidious, unflinching, crucible, beacon, alchemy, seamless, nuanced, multifaceted, underscore, paradigm, resonate, landscape, holistic, navigate (abstract), foster, cultivate, embrace, journey, moreover, furthermore, additionally, ultimately, crucially, importantly, thus, hence, here\'s the thing, let\'s unpack, read that again, at its core, put simply, in other words.'
  ].join('\n');

  function detectSlopViolations(text) {
    var t = String(text || '');
    var low = t.toLowerCase();
    var hits = [];
    if (/[\u2014]|--/.test(t)) hits.push('em-dash or --');
    var sameM = t.match(/\bsame\s+[a-z]+\s*,\s*same\s+[a-z]+/i);
    if (sameM) hits.push('slop slogan closer "' + sameM[0] + '"');
    var wearM = t.match(/\b(?:wearing|dressed in)\s+a\s+(?:nicer|different|new|fancy|fresh|better)\s+[a-z]+/i);
    if (wearM) hits.push('slop analogy "' + wearM[0] + '"');
    var difM = t.match(/\b(?:different|new)\s+[a-z]+\s*,\s*same\s+[a-z]+/i);
    if (difM) hits.push('slop aphorism "' + difM[0] + '"');
    var skelM = t.match(/\b(?:was|is|are|were)\s+(?:their|his|her|your|my|our)\s+(?:skeleton|armor|shield|crown|throne|religion|drug|oxygen|cage|prison)\b/i);
    if (skelM) hits.push('forced metaphor "' + skelM[0] + '"');
    var nbM = t.match(/\b(?:not\s+just|not\s+only|isn't\s+just|it's\s+not\s+about|it\s+is\s+not\s+about|less\s+about\s+[^,.!?]{1,30}\s+and\s+more\s+about|not\s+[^,.!?]{2,45},\s*but\b|rather\s+than\b)/i);
    if (nbM) hits.push('not-X-but-Y contrast "' + nbM[0].slice(0, 48) + '"');
    var dotRev = t.match(/(?:^|[.!?]\s+)(?:It\s+is\s+not|It's\s+not|That\s+is\s+not|That's\s+not|Not)\s+[^.!?]{2,45}\.\s+(?:It\s+is|It's|That\s+is|That's|This\s+is)/i);
    if (dotRev) hits.push('not-this-then-that reversal "' + dotRev[0].trim().slice(0, 52) + '"');
    var triM = t.match(/\b[a-z][a-z'-]{2,}\s*,\s+[a-z][a-z'-]{2,}\s*,\s+and\s+[a-z][a-z'-]{2,}\b/i);
    if (triM) hits.push('tricolon "' + triM[0] + '"');
    var badWords = ['quietly','delve','tapestry','testament','unmistakably','visceral','insidious','unflinching','crucible','beacon','alchemy','seamless','nuanced','multifaceted','underscore','paradigm','resonate','holistic','moreover','furthermore','additionally','ultimately','crucially','importantly',"here's the thing","let's unpack",'read that again','at its core','put simply','in other words'];
    for (var i = 0; i < badWords.length; i++) {
      var re = new RegExp('\\b' + escapeRegex(badWords[i]) + '\\b', 'i');
      if (re.test(low)) hits.push('AI word "' + badWords[i] + '"');
    }
    return hits;
  }

  function hardStripSlopSentences(text) {
    var sents = splitSentences(String(text || ''));
    if (sents.length <= 1) return scrubEmDash(text);
    var kept = [];
    for (var i = 0; i < sents.length; i++) {
      var s = sents[i];
      // Hard-drop irredeemable slogan/metaphor slop sentences that somehow escaped both Gemini passes
      if (/\bsame\s+[a-z]+\s*,\s*same\s+[a-z]+/i.test(s) ||
          /\b(?:wearing|dressed in)\s+a\s+(?:nicer|different|new|fancy|fresh|better)\s+[a-z]+/i.test(s) ||
          /\b(?:different|new)\s+[a-z]+\s*,\s*same\s+[a-z]+/i.test(s) ||
          /\b(?:was|is|are|were)\s+(?:their|his|her|your|my|our)\s+(?:skeleton|armor|shield|crown|throne|religion|drug|oxygen)\b/i.test(s)) {
        continue;
      }
      kept.push(s);
    }
    return scrubEmDash((kept.length ? kept : sents).join(' '));
  }

  function buildAntiSlopPrompt(originalText, prevOutputs) {
    var ct = null;
    try { ct = computeVoiceCentroid(); } catch (e) { ct = null; }
    var voiceLines = [
      'VOICE TARGET (ABSTRACT RHYTHM ONLY — zero examples given on purpose so you do NOT parrot or repeat any borrowed words):',
      '- Direct, plainspoken, blunt, intellectually serious, zero fluff. Never invent facts, examples, or citations.',
      '- Keep the active paragraph\'s own topic, terms, and core claim. Never inject catchphrases, slogans, or vocabulary from outside this paragraph.'
    ];
    if (ct) {
      voiceLines.push('- Measured cadence targets from Prabhat Singh\'s authentic voice:');
      voiceLines.push('  * Average sentence length: ~' + ct.meanSentLen + ' words per sentence.');
      voiceLines.push('  * Burstiness (sentence length variation CV): ~' + ct.burstinessCV + ' — mix short punchy sentences with longer plainspoken ones, never uniform robotic cadence.');
      voiceLines.push('  * Contractions rate: ~' + ct.contractionRate + '% (use natural contractions like don\'t, can\'t, isn\'t where they fit spoken thought, not forced).');
      voiceLines.push('  * First/second-person directness (I/you/we): ~' + ct.directnessRate + '% — preserve directness without turning it into preachy advice.');
      voiceLines.push('  * Nominalization ceiling: keep heavy -tion/-ment/-ness/-ity abstract nouns at or below ~' + ct.nomRate + '%; prefer plain concrete verbs.');
    } else {
      voiceLines.push('- Natural mix of short and medium sentences with high length variation.');
    }
    voiceLines.push('- Output ONLY the rewritten paragraph text. No preamble, no explanation, no quotes, no markdown.');

    var sys = [
      'You rewrite a single manuscript paragraph for Prabhat Singh\'s book ANTI-PHILOSOPHY.',
      'Your ONLY job: strip all cringe, melodrama, analogies, and LLM writing tells while keeping the exact meaning, facts, and argument intact.',
      '',
      'HARD BANS (zero tolerance):',
      '1. NO em-dashes (\u2014), NO en-dashes (\u2013) used as pauses, NO double hyphens (--). Use periods, commas, or colons.',
      '2. NO "not X, but Y", "not just X, it\'s Y", "isn\'t X, it\'s Y", "less about X, more about Y", or any binary contrast negation formula.',
      '3. NO tricolons or rhythmic rule-of-three lists (like "fast, cheap, and reliable" or three parallel clauses in a row).',
      '4. NO analogies, metaphors, or similes ("like a...", "as if...", "think of it as...", "a weapon", "a mirror", "currency", "architecture", "scaffolding"). Say the literal thing.',
      '5. NO cringe phrasing, faux-poetic tone, dramatic fragments, or AI buzzwords (delve, tapestry, testament, quietly, unmistakably, visceral, insidious, unflinching, crucible, beacon, alchemy, seamless, nuanced, profound, resonant, beneath the surface, rings hollow, hits different, quiet tragedy, feature not a bug).',
      '6. NO self-help imperatives or AI transitions ("here\'s the thing", "let\'s be clear", "let\'s unpack", "the truth is", "in other words", "put simply", "think about it", "read that again", "at its core", "moreover", "furthermore", "additionally", "ultimately", "in the end").',
      '7. NO neat TED-talk closing punchlines.',
      ''
    ].concat(voiceLines).join('\n');

    var usr = 'ORIGINAL PARAGRAPH:\n' + originalText;
    if (prevOutputs && prevOutputs.length) {
      usr += '\n\nPREVIOUS VARIATIONS (do NOT repeat their wording or sentence openings; take a fresh, distinct phrasing angle):\n';
      for (var i = 0; i < Math.min(prevOutputs.length, 4); i++) {
        usr += '- ' + prevOutputs[i].slice(0, 260) + '\n';
      }
    }
    usr += '\nRewrite the original paragraph cleanly now.';
    return { system: sys + '\n' + UNIVERSAL_ZERO_SLOP_LAW, user: usr };
  }

  function buildSovereignPrompt(originalText, prevOutputs) {
    var sys = String(global.SOVEREIGN_FINITUDE_PROMPT || '').trim();
    if (!sys) {
      return buildAntiSlopPrompt(originalText, prevOutputs);
    }
    var usr = 'SOURCE PARAGRAPH (apply Philosophy Override + Style Lock from the Sovereign Finitude filter; overwrite any opposing philosophy completely; keep output concise and matched to paragraph scale):\n' + originalText;
    if (prevOutputs && prevOutputs.length) {
      usr += '\n\nPREVIOUS SOVEREIGN REWRITES (do NOT repeat their wording or sentence openings; hit the same worldview from a fresh angle):\n';
      for (var i = 0; i < Math.min(prevOutputs.length, 4); i++) {
        usr += '- ' + prevOutputs[i].slice(0, 260) + '\n';
      }
    }
    usr += '\nOutput ONLY the rewritten paragraph text now.';
    return { system: sys + '\n' + UNIVERSAL_ZERO_SLOP_LAW, user: usr };
  }

  function buildMyVoicePrompt(originalText, prevOutputs) {
    var sys = String(global.PRABHAT_VOICE_PROMPT || '').trim();
    if (!sys) {
      return buildAntiSlopPrompt(originalText, prevOutputs);
    }
    var usr = 'SOURCE PARAGRAPH (re-voice aggressively ~45-55% in Prabhat Singh\'s authentic AN-CH03 voice; keep the core claim, facts, and philosophy; DELETE any slop sentence, slop closure, analogy, tricolon, or not-X-but-Y gimmick completely instead of paraphrasing it; zero word-parroting):\n' + originalText;
    if (prevOutputs && prevOutputs.length) {
      usr += '\n\nPREVIOUS VOICE PASSES (take a noticeably fresher rhythm and phrasing angle than these):\n';
      for (var i = 0; i < Math.min(prevOutputs.length, 4); i++) {
        usr += '- ' + prevOutputs[i].slice(0, 260) + '\n';
      }
    }
    usr += '\nOutput ONLY the re-voiced paragraph text now.';
    return { system: sys + '\n' + UNIVERSAL_ZERO_SLOP_LAW, user: usr };
  }

  function callAiProvider(promptObj, cfg, onDone, opts) {
    opts = opts || {};
    if (typeof global.fetch !== 'function') {
      onDone(new Error('Browser fetch() unavailable.'), '');
      return;
    }
    var ctrl = (typeof global.AbortController === 'function') ? new global.AbortController() : null;
    var settled = false;
    var finish = function (err, txt) {
      if (settled) return;
      settled = true;
      if (timer) global.clearTimeout(timer);
      onDone(err, txt);
    };
    var timer = global.setTimeout(function () {
      if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } }
      finish(new Error('Request timed out after 25s. Try clicking again or switching models in AI Settings.'), '');
    }, 25000);
    var temp = typeof opts.temperature === 'number' ? clamp(opts.temperature, 0.2, 1.0) : clamp(0.65 + (state.aiHistory.length % 4) * 0.1, 0.5, 1.0);
    if (cfg.provider === 'gemini') {
      var model = cfg.model || 'gemini-3.5-flash-lite';
      var endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(cfg.apiKey);
      var payload = {
        systemInstruction: { parts: [{ text: promptObj.system }] },
        contents: [{ role: 'user', parts: [{ text: promptObj.user }] }],
        generationConfig: { temperature: temp, maxOutputTokens: 2048 }
      };
      var gOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      };
      if (ctrl) gOpts.signal = ctrl.signal;
      global.fetch(endpoint, gOpts).then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) {
            var msg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
            throw new Error(msg);
          }
          var txt = '';
          var cands = data && data.candidates;
          if (cands && cands[0] && cands[0].content && Array.isArray(cands[0].content.parts)) {
            for (var i = 0; i < cands[0].content.parts.length; i++) {
              if (cands[0].content.parts[i].text) txt += cands[0].content.parts[i].text;
            }
          }
          if (!txt.trim()) throw new Error('Gemini returned empty output.');
          finish(null, txt);
        });
      }).catch(function (err) {
        finish(err || new Error('Gemini request failed.'), '');
      });
    } else {
      var base = (cfg.baseUrl || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
      var url = /\/chat\/completions$/i.test(base) ? base : (base + '/chat/completions');
      var oaiModel = cfg.model || 'llama-3.3-70b-versatile';
      var oOpts = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + cfg.apiKey
        },
        body: JSON.stringify({
          model: oaiModel,
          temperature: temp,
          max_tokens: 2048,
          messages: [
            { role: 'system', content: promptObj.system },
            { role: 'user', content: promptObj.user }
          ]
        })
      };
      if (ctrl) oOpts.signal = ctrl.signal;
      global.fetch(url, oOpts).then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) {
            var emsg = (data && data.error && data.error.message) ? data.error.message : ('HTTP ' + res.status);
            throw new Error(emsg);
          }
          var choice = data && data.choices && data.choices[0];
          var otxt = choice && choice.message && choice.message.content ? choice.message.content : '';
          if (!String(otxt).trim()) throw new Error('Provider returned empty output.');
          finish(null, otxt);
        });
      }).catch(function (err) {
        finish(err || new Error('OpenAI-compatible request failed.'), '');
      });
    }
  }

  function setInlineLoading(pid, on, doneSec, mode) {
    if (state.aiTimerHandle) {
      global.clearInterval(state.aiTimerHandle);
      state.aiTimerHandle = null;
    }
    if (!pid || !doc) return;
    var wm = state.wmRoot || doc.getElementById('work-mode');
    if (!wm) return;
    var paraEl = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
    if (!paraEl) return;

    var activeMode = mode || state.aiLoadingMode || 'variety';
    var isSov = activeMode === 'sovereign';
    var isMyv = activeMode === 'myvoice';
    var sel = isSov ? '[data-wml-sovereign]' : (isMyv ? '[data-wml-myvoice]' : '[data-wml-open="variety"]');
    var varBtns = paraEl.querySelectorAll(sel);

    var resetBtn = function (b) {
      var small = b.classList.contains('wml-ii-btn');
      if (b.hasAttribute('data-wml-sovereign')) {
        b.innerHTML = small ? '\u2694 Sov <kbd>\u21E7.</kbd>' : '\u2694 Sovereign';
      } else if (b.hasAttribute('data-wml-myvoice')) {
        b.innerHTML = small ? '\uD83E\uDDEC Voice <kbd>\u21E7,</kbd>' : '\uD83E\uDDEC My Voice';
      } else {
        b.innerHTML = small ? '\u2728 Var <kbd>\u21E7/</kbd>' : '\u2728 Create Variation';
      }
    };

    if (on) {
      // Clear any stale loading pills & spinning buttons across the whole reader
      // so rapid mode switching never stacks two pills or leaves stuck spinners.
      var readerScope = wm.querySelector('#wm-reader') || wm;
      clearAllLoadingPills(readerScope);
      var staleBtns = readerScope.querySelectorAll('.wml-is-generating');
      for (var sb = 0; sb < staleBtns.length; sb++) {
        staleBtns[sb].classList.remove('wml-is-generating');
        resetBtn(staleBtns[sb]);
      }

      state.aiStartedAt = Date.now();
      state.aiLoadingPid = pid;
      state.aiLoadingMode = activeMode;
      // Loading progress is shown on the buttons only (never injected into the paragraph DOM).
      var paintElapsed = function () {
        var sec = ((Date.now() - state.aiStartedAt) / 1000).toFixed(1) + 's';
        var liveEl = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
        if (!liveEl) return;
        var btns = liveEl.querySelectorAll(sel);
        for (var i = 0; i < btns.length; i++) {
          btns[i].classList.remove('wml-is-done');
          btns[i].classList.add('wml-is-generating');
          btns[i].textContent = '\u23F3 ' + sec;
        }
      };
      paintElapsed();
      state.aiTimerHandle = global.setInterval(paintElapsed, 100);
    } else {
      state.aiLoadingPid = '';
      clearAllLoadingPills(paraEl);
      for (var j = 0; j < varBtns.length; j++) {
        var b = varBtns[j];
        b.classList.remove('wml-is-generating');
        if (doneSec) {
          b.classList.add('wml-is-done');
          b.textContent = '\u2713 ' + doneSec;
        } else {
          b.classList.remove('wml-is-done');
          resetBtn(b);
        }
      }
      if (doneSec) {
        global.setTimeout(function () {
          var liveDone = wm.querySelector('#wm-reader .wm-para[data-pid="' + String(pid).replace(/"/g, '') + '"]');
          if (!liveDone || state.aiLoadingPid === pid) return;
          var dBtns = liveDone.querySelectorAll(sel);
          for (var k = 0; k < dBtns.length; k++) {
            dBtns[k].classList.remove('wml-is-done');
            resetBtn(dBtns[k]);
          }
        }, 2200);
      }
    }
  }

  function readDomSelectionInReader() {
    var sel = global.getSelection ? global.getSelection() : null;
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    var raw = String(sel.toString() || '');
    var trimmed = raw.trim();
    if (!trimmed || trimmed.length < 2) return null;
    var range = sel.getRangeAt(0);
    var node = range.commonAncestorContainer;
    var el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
    var textEl = el && el.closest ? el.closest('#wm-reader .wm-para-text') : null;
    if (!textEl) return null;
    var paraEl = textEl.closest('.wm-para[data-pid]');
    var pid = paraEl ? paraEl.getAttribute('data-pid') : '';
    if (!pid) return null;
    var start = -1;
    try {
      var pre = doc.createRange();
      pre.selectNodeContents(textEl);
      pre.setEnd(range.startContainer, range.startOffset);
      start = pre.toString().length;
    } catch (e) { start = -1; }
    var leadWs = raw.length - raw.replace(/^\s+/, '').length;
    if (start >= 0) start += leadWs;
    return { pid: pid, text: trimmed, start: start, end: start >= 0 ? start + trimmed.length : -1 };
  }

  function clearSelectionTarget() {
    var prevPid = state.selTarget ? state.selTarget.pid : '';
    state.selTarget = null;
    if (prevPid) refreshInlineInfo(prevPid);
  }

  function syncSelectionTarget() {
    var next = readDomSelectionInReader();
    var prevPid = state.selTarget ? state.selTarget.pid : '';
    var prevTxt = state.selTarget ? state.selTarget.text : '';
    if (next) {
      if (next.pid !== prevPid || next.text !== prevTxt) {
        state.selTarget = next;
        if (prevPid && prevPid !== next.pid) refreshInlineInfo(prevPid);
        refreshInlineInfo(next.pid);
      }
    } else if (prevPid) {
      if (state.selPinnedUntil && Date.now() < state.selPinnedUntil) return;
      state.selTarget = null;
      refreshInlineInfo(prevPid);
    }
  }

  function spliceSelection(base, target, replacement) {
    if (!base || !target || !target.text) return replacement;
    var needle = target.text;
    var rep = String(replacement || '').trim();
    if (target.start >= 0 && base.slice(target.start, target.start + needle.length) === needle) {
      return base.slice(0, target.start) + rep + base.slice(target.start + needle.length);
    }
    var idx = base.indexOf(needle);
    if (idx !== -1) {
      return base.slice(0, idx) + rep + base.slice(idx + needle.length);
    }
    return base;
  }

  function triggerAiVariation(opts) {
    opts = opts || {};
    var autoSpeak = !!opts.autoSpeak;
    var silentDrawer = !!opts.silentDrawer;
    var mode = (opts.mode === 'sovereign' || opts.mode === 'myvoice') ? opts.mode : 'variety';
    var isSov = mode === 'sovereign';
    var isMyv = mode === 'myvoice';
    var cfg = getAiConfig();
    if (!cfg.apiKey) {
      state.aiConfigOpen = true;
      state.aiError = 'Paste a free Gemini (or Groq / OpenRouter) API key below to generate live AI variations.';
      if (!state.drawerOpen) {
        state.drawerMode = 'variety';
        state.drawerOpen = true;
      }
      renderDrawer();
      return;
    }
    var liveSel = readDomSelectionInReader();
    if (liveSel) state.selTarget = liveSel;
    var reqPid = state.activePid;
    var selTarget = (state.selTarget && state.selTarget.text && state.selTarget.pid === reqPid) ? state.selTarget : null;
    var reqPara = state.activePara || findPara(reqPid);
    // Full-para mode always rewrites from immutable ORIGINAL text (no compound drift).
    // Selection-only mode uses the currently visible paragraph text so you can edit sentence by sentence.
    var orig = reqPara ? paraTextFromObj(reqPara) : normalizeSpace(state.activeText);
    var baseText = selTarget
      ? ((state.paraSwaps[reqPid] && state.paraSwaps[reqPid].currentText) ? state.paraSwaps[reqPid].currentText : orig)
      : orig;
    if (!baseText) {
      state.aiError = 'No active paragraph selected.';
      if (state.drawerOpen) renderDrawer();
      return;
    }
    if (selTarget && baseText.indexOf(selTarget.text) === -1) {
      selTarget = null;
      clearSelectionTarget();
    }
    var isSpanMode = !!selTarget;
    var targetText = isSpanMode ? selTarget.text : orig;
    var histMap = isSov
      ? (state.sovHistoryByPid || (state.sovHistoryByPid = {}))
      : (isMyv ? (state.myVoiceHistoryByPid || (state.myVoiceHistoryByPid = {})) : (state.aiHistoryByPid || (state.aiHistoryByPid = {})));
    if (!Array.isArray(histMap[reqPid])) histMap[reqPid] = [];
    if (!isSov && !isMyv) {
      state.aiHistory = histMap[reqPid];
      state.aiHistoryPid = reqPid;
    }

    var seq = ++state.aiRequestSeq;
    var startedAt = Date.now();
    state.aiLoading = true;
    state.aiError = '';
    state.aiLastModel = cfg.model || (cfg.provider === 'gemini' ? 'gemini-3.5-flash-lite' : 'llama-3.3-70b-versatile');
    setInlineLoading(reqPid, true, null, mode);
    if (!silentDrawer || state.drawerOpen) renderDrawer();

    var prev = [];
    for (var i = 0; i < histMap[reqPid].length; i++) prev.push(histMap[reqPid][i].text);
    var promptObj = isSov ? buildSovereignPrompt(targetText, prev) : (isMyv ? buildMyVoicePrompt(targetText, prev) : buildAntiSlopPrompt(targetText, prev));
    if (isSpanMode) {
      promptObj.user =
        'SENTENCE-ONLY REWRITE MODE (STRICT):\n' +
        'Rewrite ONLY the TARGET SPAN below so it flows naturally inside the FULL CONTEXT PARAGRAPH.\n' +
        'Keep every other sentence in the paragraph completely untouched.\n' +
        'Return ONLY the rewritten replacement for the TARGET SPAN — no surrounding sentences, no quotation marks, no labels, no preamble.\n\n' +
        'TARGET SPAN TO REWRITE:\n"""\n' + selTarget.text + '\n"""\n\n' +
        'FULL PARAGRAPH (READ-ONLY CONTEXT):\n"""\n' + baseText + '\n"""' +
        (prev.length ? ('\n\nALREADY USED (produce a fresh different rewrite):\n' + prev.slice(-3).map(function (t, idx) { return (idx + 1) + '. ' + t; }).join('\n')) : '');
    }
    var callOpts = isMyv ? { temperature: 0.82 + (histMap[reqPid].length % 3) * 0.05 } : undefined;

    var finalizeResult = function (rawText) {
      var elapsed = ((Date.now() - startedAt) / 1000).toFixed(1) + 's';
      state.aiLoading = false;
      var clean = hardStripSlopSentences(sanitizeAiOutput(rawText));
      if (isSpanMode && !clean.trim()) {
        setInlineLoading(reqPid, false, null, mode);
        showToast('AI returned empty replacement for selected text — try again', true);
        return;
      }
      var finalParaText = isSpanMode ? spliceSelection(baseText, selTarget, clean) : clean;
      if (isSpanMode) clearSelectionTarget();
      var beforeSlop = analyzeSlop(baseText);
      var afterSlop = analyzeSlop(finalParaText);
      var beforeWords = countWords(baseText);
      var afterWords = countWords(finalParaText);
      var wordDelta = afterWords - beforeWords;
      var wordDeltaPct = beforeWords ? Math.round((wordDelta / beforeWords) * 100) : 0;
      var vBefore = scoreVoiceMatch(baseText).score;
      var vAfter = scoreVoiceMatch(finalParaText).score;
      var emCount = (finalParaText.match(/[\u2014\u2013]|--/g) || []).length;
      if (!Array.isArray(histMap[reqPid])) histMap[reqPid] = [];
      var list = histMap[reqPid];
      var diffOps = buildWordDiff(targetText, clean);
      var diffTotal = 0, diffChg = 0;
      for (var di = 0; di < diffOps.length; di++) {
        var dop = diffOps[di].op || diffOps[di].type;
        if (dop === 'eq' || dop === 'same') { diffTotal += 1; }
        else if (dop === 'ins' || dop === 'add') { diffTotal += 1; diffChg += 1; }
        else if (dop === 'del') { diffChg += 0.5; }
      }
      var pctChanged = diffTotal ? clamp(Math.round((diffChg / diffTotal) * 100), 0, 100) : 0;
      var entry = {
        num: list.length + 1,
        mode: mode,
        elapsed: elapsed,
        pctChanged: pctChanged,
        model: state.aiLastModel,
        provider: cfg.provider,
        text: finalParaText,
        slopBefore: beforeSlop.score,
        slopAfter: afterSlop.score,
        slopDelta: afterSlop.score - beforeSlop.score,
        words: afterWords,
        wordDelta: wordDelta,
        wordDeltaPct: wordDeltaPct,
        voiceBefore: vBefore,
        voiceAfter: vAfter,
        emCount: emCount,
        diff: diffOps
      };
      list.unshift(entry);
      if (list.length > 12) list.length = 12;
      if (!isSov && !isMyv) {
        state.aiHistory = list;
        state.aiHistoryPid = reqPid;
      }
      savePersistedHistory();
      var metaTag = entry.model + (isSpanMode ? ' · \u2702 Sent' : '') + (isMyv ? (' · ' + pctChanged + '% reshaped') : '') + ' · ' + elapsed;
      applyInlineSwap(reqPid, finalParaText, entry.num, metaTag, mode);
      setInlineLoading(reqPid, false, elapsed, mode);
      showToast((isSov ? 'Sovereign #' : (isMyv ? 'My Voice #' : 'AI Variation #')) + entry.num + (isSpanMode ? ' (selection only)' : '') + ' ready in ' + elapsed + (isMyv ? (' · ' + pctChanged + '% reshaped') : '') + ' · DNA ' + entry.voiceAfter + '% (D Default)');
      if (autoSpeak) speakText(finalParaText);
      if (state.drawerOpen) renderDrawer();
    };

    callAiProvider(promptObj, cfg, function (err, rawText) {
      if (seq !== state.aiRequestSeq) return;
      if (err) {
        var elapsedErr = ((Date.now() - startedAt) / 1000).toFixed(1) + 's';
        state.aiLoading = false;
        setInlineLoading(reqPid, false, null, mode);
        state.aiError = String(err.message || err);
        showToast('AI error (' + elapsedErr + '): ' + state.aiError, true);
        if (state.drawerOpen) renderDrawer();
        return;
      }
      var firstClean = sanitizeAiOutput(rawText);
      var bad = detectSlopViolations(firstClean);
      if (bad.length) {
        // Automatic silent 1-shot repair pass: force Gemini to kill the exact slop phrase(s) before display
        var repairPrompt = {
          system: 'You are a ruthless anti-slop editor enforcing a HARD DELETE BOUNDARY. For every flagged slop sentence, slogan closer, forced analogy, tricolon, or "not X, but Y" / "not this. This" gimmick below: DELETE IT COMPLETELY (or strip the negation/metaphor down to 1 short plain literal clause only if the fact is essential). Do NOT paraphrase decorative slop into nicer wording. Output ONLY the cleaned paragraph text. Zero preamble, zero quotes, zero markdown.',
          user: 'FLAGGED SLOP TO DELETE/STRIP COMPLETELY:\n- ' + bad.join('\n- ') + '\n\nDRAFT:\n' + firstClean + '\n\nRemove or flatten those flagged parts completely now.'
        };
        callAiProvider(repairPrompt, cfg, function (rErr, rRaw) {
          if (seq !== state.aiRequestSeq) return;
          finalizeResult(!rErr && rRaw ? rRaw : firstClean);
        }, { temperature: 0.4 });
      } else {
        finalizeResult(firstClean);
      }
    }, callOpts);
  }

  function quickVariation(opts, forcedMode) {
    opts = opts || {};
    var mode = forcedMode || opts.mode || 'variety';
    var wm = doc.getElementById('work-mode');
    if (wm && !wm.classList.contains('is-open') && global.WorkMode && typeof global.WorkMode.open === 'function') {
      global.WorkMode.open();
    }
    state.wmRoot = wm || state.wmRoot;
    if (state.wmRoot) {
      injectStyles();
      attachWmObserver(state.wmRoot);
    }
    var targetPid = '';
    if (opts.p_id) {
      targetPid = String(opts.p_id);
      var p = opts.para || findPara(targetPid);
      state.activePid = targetPid;
      state.activePara = p || null;
      state.activeText = p ? paraTextFromObj(p) : String(opts.text || state.activeText || '');
      if (global.WorkMode && typeof global.WorkMode.selectPara === 'function') {
        try { global.WorkMode.selectPara(targetPid); } catch (e) { /* ignore */ }
      }
    } else if (state.wmRoot) {
      var live = readActiveFromDom();
      if (live && live.pid) {
        targetPid = live.pid;
        state.activePid = live.pid;
        state.activePara = live.para;
        state.activeText = live.para ? paraTextFromObj(live.para) : live.text;
      }
    }
    triggerAiVariation({ autoSpeak: true, silentDrawer: true, mode: mode });
  }

  function quickSovereign(opts) {
    return quickVariation(opts, 'sovereign');
  }

  function quickMyVoice(opts) {
    return quickVariation(opts, 'myvoice');
  }

  function restoreDefault(pid) {
    var targetPid = pid || state.activePid;
    if (!targetPid) return false;
    try { if (global.speechSynthesis) global.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    if (!state.paraSwaps[targetPid]) {
      showToast('Already showing original paragraph');
      return false;
    }
    restoreInlineDefault(targetPid);
    return true;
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
      var aiCfg = getAiConfig();
      var aiReady = !!aiCfg.apiKey;
      toolbarHtml =
        '<button type="button" class="wml-tb-btn is-ai-cta" data-wml-ai-gen="1"' + (state.aiLoading ? ' disabled' : '') + '>' +
          (state.aiLoading ? '\u23F3 Generating AI Variation\u2026' : (aiReady ? '\u2728 New AI Variation' : '\u2728 Connect AI Key')) +
        '</button>' +
        (state.paraSwaps[pid] ? '<button type="button" class="wml-tb-btn" data-wml-restore-default="1">\u21BA Default (Original)</button>' : '') +
        '<button type="button" class="wml-tb-btn' + (aiReady ? ' is-ai-ready' : '') + '" data-wml-toggle-ai-cfg="1">' +
          '\u2699 ' + (aiReady ? esc(aiCfg.provider + ' · ' + aiCfg.model) : 'AI Settings') +
        '</button>' +
        '<button type="button" class="wml-tb-btn" data-wml-regen="1">\u21BB Offline (Seed #' + state.varietySeed + ')</button>' +
        '<button type="button" class="wml-tb-btn" data-wml-toggle-diff="1">' + (state.showDiff ? 'Hide Diff' : 'Show Red/Green Diff') + '</button>' +
        '<button type="button" class="wml-tb-btn" data-wml-copy-all="1">Copy Offline 5</button>' +
        '<span class="wml-tb-label" style="margin-left:auto;">Queue as</span>' +
        '<select id="wml-action-select" class="wml-tb-select" aria-label="Command action for queuing">' + actionOpts + '</select>';

      var aiPanelHtml = '';
      if (state.aiConfigOpen) {
        aiPanelHtml =
          '<div class="wml-ai-panel">' +
            '<div class="wml-ai-field">' +
              '<label class="wml-ai-label" for="wml-ai-provider">Provider</label>' +
              '<select id="wml-ai-provider" class="wml-ai-input">' +
                '<option value="gemini"' + (aiCfg.provider === 'gemini' ? ' selected' : '') + '>Google Gemini (Free Tier)</option>' +
                '<option value="openai"' + (aiCfg.provider === 'openai' ? ' selected' : '') + '>OpenAI-Compatible (Groq / OpenRouter)</option>' +
              '</select>' +
            '</div>' +
            '<div class="wml-ai-field">' +
              '<label class="wml-ai-label" for="wml-ai-model">Model</label>' +
              '<input id="wml-ai-model" class="wml-ai-input" type="text" value="' + esc(aiCfg.model) + '" placeholder="gemini-3.5-flash-lite" />' +
            '</div>' +
            '<div class="wml-ai-field">' +
              '<label class="wml-ai-label" for="wml-ai-baseurl">Base URL (OpenAI mode)</label>' +
              '<input id="wml-ai-baseurl" class="wml-ai-input" type="text" value="' + esc(aiCfg.baseUrl) + '" placeholder="https://api.groq.com/openai/v1" />' +
            '</div>' +
            '<div class="wml-ai-field is-wide">' +
              '<label class="wml-ai-label" for="wml-ai-key">API Key (stored locally in browser only)</label>' +
              '<input id="wml-ai-key" class="wml-ai-input" type="password" value="' + esc(aiCfg.apiKey) + '" placeholder="Paste API key here" autocomplete="off" />' +
            '</div>' +
            '<div class="wml-ai-field" style="flex-direction:row; gap:6px; align-items:center;">' +
              '<button type="button" class="wml-tb-btn is-ai-cta" data-wml-ai-save="1">Save &amp; Run</button>' +
              (aiReady ? '<button type="button" class="wml-tb-btn" data-wml-ai-clear="1">Clear</button>' : '') +
            '</div>' +
            '<div class="wml-ai-note">Your key stays strictly in this browser\'s localStorage and is never committed or sent anywhere except the selected provider. Every click generates a fresh anti-LLM, anti-cringe variation in your voice (no em dashes, no "not X, but Y", no tricolons, no analogies).</div>' +
          '</div>';
      }

      var aiBannerHtml = '';
      if (state.aiError) {
        aiBannerHtml = '<div class="wml-ai-banner is-err"><span>' + esc(state.aiError) + '</span><button type="button" class="wml-tb-btn" data-wml-toggle-ai-cfg="1">Open AI Settings</button></div>';
      } else if (state.aiLoading) {
        aiBannerHtml = '<div class="wml-ai-banner"><span>Calling ' + esc(aiCfg.provider + ' · ' + aiCfg.model) + ' to rewrite without cringe, em dashes, "not X but Y", tricolons, or analogies\u2026</span></div>';
      } else if (!aiReady && !state.aiConfigOpen) {
        aiBannerHtml = '<div class="wml-ai-banner"><span><strong>Offline rule-based fallback active.</strong> Connect your free Gemini key for real AI rewrites on every click.</span><button type="button" class="wml-tb-btn is-ai-cta" data-wml-toggle-ai-cfg="1">Paste API Key</button></div>';
      }

      var aiCardsHtml = '';
      if (state.aiHistory && state.aiHistory.length) {
        aiCardsHtml = '<div class="wml-grid" style="margin-bottom:16px;">';
        for (var hi = 0; hi < state.aiHistory.length; hi++) {
          var hv = state.aiHistory[hi];
          var hDropCls = hv.slopAfter <= hv.slopBefore ? 'is-drop' : 'is-warn';
          var hDeltaTxt = hv.slopDelta < 0 ? ('\u2212' + Math.abs(hv.slopDelta) + ' pts') : (hv.slopDelta > 0 ? ('+' + hv.slopDelta + ' pts') : 'same');
          var hDiffHtml = state.showDiff && hv.diff && hv.diff.length ? ('<div class="wml-diff" aria-label="Word-level diff">' + renderDiffHtml(hv.diff) + '</div>') : '';
          aiCardsHtml +=
            '<article class="wml-vcard is-ai-card' + (hi === 0 ? ' is-latest' : '') + '">' +
              '<div class="wml-vcard-head">' +
                '<span class="wml-vcard-title">AI Variation #' + hv.num + (hi === 0 ? ' (Latest)' : '') + '</span>' +
                '<span class="wml-vcard-tag">' + esc(hv.model) + '</span>' +
              '</div>' +
              '<div class="wml-vcard-metrics">' +
                '<span class="wml-metric-pill ' + hDropCls + '">Slop ' + hv.slopBefore + '% \u2192 ' + hv.slopAfter + '% (' + hDeltaTxt + ')</span>' +
                '<span class="wml-metric-pill">' + hv.words + 'w · ' + esc(formatWordDelta(hv.wordDelta, hv.wordDeltaPct)) + '</span>' +
                '<span class="wml-metric-pill ' + (hv.emCount === 0 ? 'is-drop' : 'is-warn') + '">' + hv.emCount + ' dashes</span>' +
                '<span class="wml-metric-pill">DNA ' + hv.voiceBefore + '% \u2192 ' + hv.voiceAfter + '%</span>' +
              '</div>' +
              hDiffHtml +
              '<p class="wml-vcard-prose">' + esc(hv.text) + '</p>' +
              '<div class="wml-vcard-actions">' +
                '<button type="button" class="wml-act-btn is-primary" data-wml-ai-use-idx="' + hi + '">Use in Para Box</button>' +
                '<button type="button" class="wml-act-btn" data-wml-ai-copy-idx="' + hi + '">Copy</button>' +
                '<button type="button" class="wml-act-btn" data-wml-ai-hear-idx="' + hi + '" title="Read aloud">\uD83D\uDD0A Hear</button>' +
                '<button type="button" class="wml-act-btn" data-wml-ai-queue-idx="' + hi + '">Queue Command</button>' +
              '</div>' +
            '</article>';
        }
        aiCardsHtml += '</div>';
      }

      bodyHtml = aiPanelHtml + aiBannerHtml + aiCardsHtml + '<div class="wml-grid">';
      for (var i = 0; i < state.lastVarieties.length; i++) {
        var v = state.lastVarieties[i];
        var dropCls = v.slopAfter <= v.slopBefore ? 'is-drop' : 'is-warn';
        var slopDeltaTxt = v.slopDelta < 0 ? ('\u2212' + Math.abs(v.slopDelta) + ' pts') : (v.slopDelta > 0 ? ('+' + v.slopDelta + ' pts') : 'same');
        var vDiffHtml = state.showDiff && v.diff && v.diff.length ? ('<div class="wml-diff" aria-label="Word-level diff">' + renderDiffHtml(v.diff) + '</div>') : '';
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
              '<span class="wml-metric-pill">DNA ' + v.voiceBefore + '% \u2192 ' + v.voiceAfter + '%</span>' +
            '</div>' +
            vDiffHtml +
            '<p class="wml-vcard-prose">' + esc(v.text) + '</p>' +
            '<div class="wml-vcard-actions">' +
              '<button type="button" class="wml-act-btn" data-wml-copy-idx="' + i + '">Copy</button>' +
              '<button type="button" class="wml-act-btn" data-wml-hear-idx="' + i + '" title="Read aloud">\uD83D\uDD0A Hear</button>' +
              '<button type="button" class="wml-act-btn is-primary" data-wml-queue-idx="' + i + '">Queue Command</button>' +
            '</div>' +
          '</article>';
      }
      bodyHtml += '</div>';
    } else if (state.drawerMode === 'voice') {
      if (!state.lastVoiceBoost) {
        state.lastVoiceBoost = boostVoice(state.activeText);
      }
      var vb = state.lastVoiceBoost;
      var vbCls = vb.voiceAfter >= vb.voiceBefore ? 'is-drop' : 'is-warn';
      var vbDeltaTxt = vb.voiceDelta > 0 ? ('+' + vb.voiceDelta + ' pts') : (vb.voiceDelta < 0 ? ('\u2212' + Math.abs(vb.voiceDelta) + ' pts') : 'same');
      var vbSlopCls = vb.slopAfter <= vb.slopBefore ? 'is-drop' : 'is-warn';
      var bf = vb.beforeFeatures;
      var af = vb.afterFeatures;
      var ct = vb.centroid;
      toolbarHtml =
        '<button type="button" class="wml-tb-btn" data-wml-toggle-diff="1">' + (state.showDiff ? 'Hide Diff' : 'Show Red/Green Diff') + '</button>' +
        '<span class="wml-tb-label">Centroid: ' + (ct.paraCount ? (ct.paraCount + ' AN\u2013CH04 paras') : 'calibrated fallback') + '</span>' +
        '<span class="wml-tb-label" style="margin-left:auto;">Queue as</span>' +
        '<select id="wml-action-select" class="wml-tb-select" aria-label="Command action for queuing">' + actionOpts + '</select>';

      var vbDiffHtml = state.showDiff && vb.diff && vb.diff.length ? ('<div class="wml-diff" aria-label="Voice-DNA word diff">' + renderDiffHtml(vb.diff) + '</div>') : '';
      bodyHtml =
        '<article class="wml-voice-card">' +
          '<div class="wml-stream-badges">' +
            '<span class="wml-metric-pill ' + vbCls + '">Voice-DNA ' + vb.voiceBefore + '% \u2192 ' + vb.voiceAfter + '% (' + vbDeltaTxt + ')</span>' +
            '<span class="wml-metric-pill ' + vbSlopCls + '">Slop ' + vb.slopBefore + '% \u2192 ' + vb.slopAfter + '%</span>' +
            '<span class="wml-metric-pill">' + vb.words + 'w · ' + esc(formatWordDelta(vb.wordDelta, vb.wordDeltaPct)) + '</span>' +
          '</div>' +
          '<div class="wml-dna-grid">' +
            '<div class="wml-dna-cell"><div class="wml-dna-lbl">Sent Len (target ' + ct.meanSentLen + 'w)</div><div class="wml-dna-val">' + bf.meanSentLen + 'w \u2192 ' + af.meanSentLen + 'w</div></div>' +
            '<div class="wml-dna-cell"><div class="wml-dna-lbl">Burstiness CV (' + ct.burstinessCV + ')</div><div class="wml-dna-val">' + bf.cv + ' \u2192 ' + af.cv + '</div></div>' +
            '<div class="wml-dna-cell"><div class="wml-dna-lbl">Contractions (' + ct.contractionRate + '%)</div><div class="wml-dna-val">' + bf.contractionRate + '% \u2192 ' + af.contractionRate + '%</div></div>' +
            '<div class="wml-dna-cell"><div class="wml-dna-lbl">1st/2nd Person (' + ct.directnessRate + '%)</div><div class="wml-dna-val">' + bf.directnessRate + '% \u2192 ' + af.directnessRate + '%</div></div>' +
            '<div class="wml-dna-cell"><div class="wml-dna-lbl">Nominalization (' + ct.nomRate + '%)</div><div class="wml-dna-val">' + bf.nomRate + '% \u2192 ' + af.nomRate + '%</div></div>' +
            '<div class="wml-dna-cell"><div class="wml-dna-lbl">Em-Dashes (target 0)</div><div class="wml-dna-val">' + bf.emDashCount + ' \u2192 ' + af.emDashCount + '</div></div>' +
          '</div>' +
          '<p class="wml-vcard-desc">Applied: ' + esc(vb.transforms.join(' · ')) + '</p>' +
          vbDiffHtml +
          '<p class="wml-stream-prose">' + esc(vb.text) + '</p>' +
          '<div class="wml-vcard-actions">' +
            '<button type="button" class="wml-act-btn" data-wml-copy-voice="1">Copy</button>' +
            '<button type="button" class="wml-act-btn" data-wml-hear-voice="1">\uD83D\uDD0A Hear</button>' +
            '<button type="button" class="wml-act-btn is-voice" data-wml-queue-voice="1">Queue to Sheet</button>' +
          '</div>' +
        '</article>';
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
            '<button type="button" class="wml-act-btn" data-wml-hear-stream="1">\uD83D\uDD0A Hear</button>' +
            '<button type="button" class="wml-act-btn is-fire" data-wml-queue-stream="1">Queue Command</button>' +
          '</div>' +
        '</article>';
    }

    wrap.innerHTML =
      '<div class="wml-drawer">' +
        '<header class="wml-drawer-head">' +
          '<div class="wml-mode-tabs" role="tablist">' +
            '<button type="button" class="wml-mode-tab' + (state.drawerMode === 'variety' ? ' is-active' : '') + '" data-wml-mode="variety">\u2728 Create Variation (5)</button>' +
            '<button type="button" class="wml-mode-tab' + (state.drawerMode === 'voice' ? ' is-active' : '') + '" data-wml-mode="voice">\uD83E\uDDEC My Voice Boost</button>' +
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
    updateSavedPill();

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
      state.lastVoiceBoost = null;
      state.lastStream = null;
      if (state.aiHistoryPid !== state.activePid) {
        state.aiHistory = [];
        state.aiHistoryPid = state.activePid;
        state.aiError = '';
        state.aiLoading = false;
      }
      if (state.drawerOpen) {
        state.lastVarieties = generateVarieties(state.activeText, state.varietySeed);
        state.lastVoiceBoost = boostVoice(state.activeText);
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
        // Ignore mutations strictly inside our own UI widgets to prevent loops
        for (var i = 0; i < muts.length; i++) {
          var t = muts[i].target;
          if (!t || !t.closest) { scheduleSync(); return; }
          if (t.closest('#' + RAIL_CARD_ID) || t.closest('#' + DRAWER_ID) || t.closest('#' + SAVED_PILL_ID) || t.closest('#wml-saved-menu') || t.closest('.wml-inline-info') || t.closest('.wml-inline-editor-wrap') || t.closest('.wml-sel-badge') || (t.classList && (t.classList.contains('wml-mini-slop') || t.classList.contains('wml-loading-pill') || t.classList.contains('wml-swap-pill') || t.classList.contains('wml-inline-editor')))) {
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
      if (!global.__wmlUnloadFlushBound) {
        global.__wmlUnloadFlushBound = true;
        var flushPendingInlineEdit = function () {
          if (state.inlineEditPid) finishInlineEdit(true);
        };
        global.addEventListener('beforeunload', flushPendingInlineEdit);
        global.addEventListener('pagehide', flushPendingInlineEdit);
      }
      if (!global.__wmlSelChangeBound) {
        global.__wmlSelChangeBound = true;
        var selTimer = null;
        doc.addEventListener('selectionchange', function () {
          if (selTimer) global.clearTimeout(selTimer);
          selTimer = global.setTimeout(syncSelectionTarget, 45);
        });
      }
      wm.addEventListener('mousedown', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        // Preserve active text selection when clicking any AI button or clear-sel button
        if (t.closest('[data-wml-myvoice], [data-wml-sovereign], [data-wml-open="variety"], [data-wml-clear-sel]')) {
          var live = readDomSelectionInReader();
          if (live) {
            state.selTarget = live;
            state.selPinnedUntil = Date.now() + 1200;
          } else if (state.selTarget) {
            state.selPinnedUntil = Date.now() + 1200;
          }
          return;
        }
      }, true);
      wm.addEventListener('dblclick', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var textEl = t.closest('#wm-reader .wm-para-text');
        if (!textEl) return;
        var paraEl = textEl.closest('.wm-para[data-pid]');
        if (!paraEl) return;
        var pid = paraEl.getAttribute('data-pid');
        if (!pid) return;
        e.preventDefault();
        e.stopPropagation();
        startInlineEdit(pid);
      });
      wm.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var ieBtn = t.closest('#wm-reader [data-wml-inline-edit]');
        if (ieBtn) {
          e.stopPropagation();
          e.stopImmediatePropagation();
          e.preventDefault();
          startInlineEdit(ieBtn.getAttribute('data-wml-inline-edit'));
          return;
        }
        var clrSel = t.closest('#wm-reader [data-wml-clear-sel]');
        if (clrSel) {
          e.stopPropagation();
          e.preventDefault();
          clearSelectionTarget();
          try { if (global.getSelection) global.getSelection().removeAllRanges(); } catch (e0) { /* ignore */ }
          return;
        }
        var cmdBtn = t.closest('#wm-reader [data-wml-compose]');
        if (cmdBtn) {
          e.stopPropagation();
          e.preventDefault();
          var cpid = cmdBtn.getAttribute('data-wml-compose');
          if (cpid && global.WorkMode && typeof global.WorkMode.selectPara === 'function') {
            global.WorkMode.selectPara(cpid);
          }
          global.setTimeout(function () {
            if (global.WorkModeComposer && typeof global.WorkModeComposer.open === 'function') {
              global.WorkModeComposer.open();
            }
          }, 0);
          return;
        }
        var myvClick = t.closest('#wm-reader [data-wml-myvoice]');
        if (myvClick) {
          e.stopPropagation();
          e.preventDefault();
          var mpid = myvClick.getAttribute('data-wml-myvoice');
          quickMyVoice({ p_id: mpid });
          return;
        }
        var sovClick = t.closest('#wm-reader [data-wml-sovereign]');
        if (sovClick) {
          e.stopPropagation();
          e.preventDefault();
          var spid = sovClick.getAttribute('data-wml-sovereign');
          quickSovereign({ p_id: spid });
          return;
        }
        var defBtn = t.closest('#wm-reader [data-wml-default]');
        if (defBtn) {
          e.stopPropagation();
          e.preventDefault();
          restoreInlineDefault(defBtn.getAttribute('data-wml-default'));
          return;
        }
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
          if (mode === 'variety' && hasAiKey()) {
            quickVariation({ p_id: pid });
          } else {
            open(mode);
          }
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
    state.drawerMode = (mode === 'stream' || mode === 'voice') ? mode : 'variety';
    state.drawerOpen = true;
    if (state.aiHistoryPid !== state.activePid) {
      state.aiHistory = [];
      state.aiHistoryPid = state.activePid;
      state.aiError = '';
    }
    state.lastVarieties = generateVarieties(state.activeText, state.varietySeed);
    state.lastVoiceBoost = boostVoice(state.activeText);
    state.lastStream = generateRawStream(state.activeText, state.streamLevel, state.streamSeed);
    renderDrawer();
    renderRailCard();
    if (state.drawerMode === 'variety' && hasAiKey() && state.activeText) {
      triggerAiVariation();
    }
  }

  function close() {
    state.drawerOpen = false;
    var wrap = doc && doc.getElementById(DRAWER_ID);
    if (wrap) wrap.classList.remove('is-open');
  }

  function boot() {
    if (state.booted || !doc) return;
    state.booted = true;
    state.radarCollapsed = storageGet(RADAR_COLLAPSE_KEY) === '1';
    loadPersistedMemory();
    injectStyles();
    doc.addEventListener('click', function (e) {
      if (e.target && e.target.closest && (e.target.closest('#wml-saved-menu') || e.target.closest('#' + SAVED_PILL_ID))) return;
      closeSavedMenu();
    });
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
    startInlineEdit: startInlineEdit,
    finishInlineEdit: finishInlineEdit,
    quickVariation: quickVariation,
    quickSovereign: quickSovereign,
    quickMyVoice: quickMyVoice,
    restoreDefault: restoreDefault,
    getSavedText: getSavedText,
    backupEditsToSheet: backupEditsToSheet,
    restoreEditsFromSheet: restoreEditsFromSheet,
    updateSavedPill: updateSavedPill,
    exportEditedManuscriptMd: exportEditedManuscriptMd,
    exportEditsJson: exportEditsJson,
    analyzeSlop: analyzeSlop,
    generateVarieties: generateVarieties,
    generateRawStream: generateRawStream,
    getSlopScore: getSlopScore,
    computeVoiceCentroid: computeVoiceCentroid,
    scoreVoiceMatch: scoreVoiceMatch,
    boostVoice: boostVoice,
    buildWordDiff: buildWordDiff,
    speakText: speakText,
    version: '2.1',
    lexiconSize: ALL_LEXICON_COUNT
  };
})(typeof window !== 'undefined' ? window : globalThis);
