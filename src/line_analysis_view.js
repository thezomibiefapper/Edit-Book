/**
 * ANTI-PHILOSOPHY v28 — Tab 4: Line Analysis & Significance ("Line Lab")
 * Modular JS/HTML component exposed as window.LineAnalysisView
 * Zero alert()/confirm()/prompt(). Integrates cleanly with window.StudioBus.
 */
(function (global) {
  'use strict';

  const ROLE_ORDER = [
    'definition',
    'thesis',
    'punchline',
    'evidence',
    'rebuttal',
    'callback',
    'objection'
  ];

  const ROLE_META = {
    definition: { label: 'Definition', color: '#38bdf8', weight: 24, fn: 'Establishes a precise term, distinction, or conceptual frame.' },
    thesis:     { label: 'Thesis',     color: '#f59e0b', weight: 25, fn: 'Asserts a core claim or structural conclusion that carries the chapter.' },
    rebuttal:   { label: 'Rebuttal',   color: '#f43f5e', weight: 22, fn: 'Dismantles a competing claim, fallacy, or rival philosophical move.' },
    objection:  { label: 'Objection',  color: '#fb7185', weight: 18, fn: 'Steelmans a counter-argument or pressure-tests the book’s own thesis.' },
    punchline:  { label: 'Punchline',  color: '#a78bfa', weight: 17, fn: 'Crystallizes an argument into memorable, high-impact voice compression.' },
    callback:   { label: 'Callback',   color: '#2dd4bf', weight: 16, fn: 'Re-activates an earlier motif, analogy, or promise across chapters.' },
    evidence:   { label: 'Evidence',   color: '#4ade80', weight: 14, fn: 'Supplies empirical data, historical cases, thought experiments, or citations.' }
  };

  const SECTION_DEFAULT_ORDER = [
    'AN', 'INTRO',
    'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06', 'CH07',
    'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14',
    'EPILOGUE', 'CHEAT'
  ];

  const STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'with', 'this', 'from', 'into', 'your', 'just',
    'what', 'when', 'where', 'which', 'will', 'would', 'about', 'there', 'their',
    'they', 'them', 'then', 'than', 'have', 'been', 'were', 'because', 'only',
    'also', 'even', 'more', 'most', 'some', 'such', 'does', 'not', 'but', 'are',
    'you', 'who', 'how', 'why', 'its', 'can', 'one', 'two', 'all', 'out', 'has',
    'had', 'was', 'his', 'her', 'she', 'him', 'our', 'own', 'very', 'like', 'over',
    'make', 'made', 'being', 'still', 'those', 'these', 'while', 'here', 'without'
  ]);

  /* --------------------------------------------------------------------------
   * Pure-JS synchronous SHA-256 (works on file:// & http:// without WebCrypto)
   * Returns lowercase 64-char hex digest.
   * ------------------------------------------------------------------------ */
  function sha256Hex(str) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = '';
    const words = [];
    const utf8 = unescape(encodeURIComponent(String(str)));
    const asciiBitLength = utf8.length * 8;

    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    let padded = utf8 + '\x80';
    while ((padded.length % 64) - 56) padded += '\x00';
    for (let i = 0; i < padded.length; i++) {
      const j = padded.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function hash6(text) {
    return sha256Hex((text || '').trim()).slice(0, 6);
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function tokenizeKeywords(text) {
    const words = String(text || '').toLowerCase().match(/[a-z\u00c0-\u024f]{4,}/g) || [];
    const out = new Set();
    for (let i = 0; i < words.length; i++) {
      if (!STOP_WORDS.has(words[i])) out.add(words[i]);
    }
    return out;
  }

  function emitBus(eventName, payload) {
    const bus = global.StudioBus;
    if (!bus) return;
    if (typeof bus.emit === 'function') bus.emit(eventName, payload);
    else if (typeof bus.publish === 'function') bus.publish(eventName, payload);
    else if (typeof bus.dispatch === 'function') bus.dispatch(eventName, payload);
  }

  function onBus(eventName, handler) {
    const bus = global.StudioBus;
    if (!bus) return;
    if (typeof bus.on === 'function') bus.on(eventName, handler);
    else if (typeof bus.subscribe === 'function') bus.subscribe(eventName, handler);
  }

  function injectStyles() {
    if (document.getElementById('line-lab-styles')) return;
    const style = document.createElement('style');
    style.id = 'line-lab-styles';
    style.textContent = `
      .ll-root {
        --ll-bg: #0b0e14;
        --ll-surface: #121722;
        --ll-surface-2: #181f2e;
        --ll-border: #263044;
        --ll-text: #e6edf7;
        --ll-muted: #8b9bb4;
        --ll-accent: #f59e0b;
        --ll-danger: #f43f5e;
        --ll-ok: #4ade80;
        --ll-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        --ll-sans: Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        --ll-serif: Georgia, "Times New Roman", serif;
        font-family: var(--ll-sans);
        color: var(--ll-text);
        background: var(--ll-bg);
        display: flex;
        flex-direction: column;
        gap: 12px;
        height: 100%;
        min-height: 760px;
        padding: 12px;
        box-sizing: border-box;
      }
      .ll-root * { box-sizing: border-box; }
      .ll-panel {
        background: var(--ll-surface);
        border: 1px solid var(--ll-border);
        border-radius: 10px;
      }
      .ll-rhythm-card { padding: 10px 14px; }
      .ll-rhythm-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
        margin-bottom: 8px;
      }
      .ll-title {
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--ll-text);
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .ll-chip {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 999px;
        background: var(--ll-surface-2);
        border: 1px solid var(--ll-border);
        color: var(--ll-muted);
      }
      .ll-chip.active {
        border-color: var(--ll-accent);
        color: var(--ll-accent);
      }
      .ll-legend {
        display: flex;
        align-items: center;
        gap: 10px;
        flex-wrap: wrap;
        font-size: 11px;
        color: var(--ll-muted);
      }
      .ll-legend-dot {
        width: 8px; height: 8px; border-radius: 2px; display: inline-block; margin-right: 4px;
      }
      .ll-rhythm-controls { display: flex; align-items: center; gap: 6px; }
      .ll-btn {
        background: var(--ll-surface-2);
        color: var(--ll-text);
        border: 1px solid var(--ll-border);
        border-radius: 6px;
        padding: 4px 9px;
        font-size: 11px;
        cursor: pointer;
        transition: border-color .15s, background .15s;
      }
      .ll-btn:hover { border-color: #4b5c7e; background: #1f283a; }
      .ll-btn.active { border-color: var(--ll-accent); color: var(--ll-accent); background: rgba(245,158,11,0.1); }
      .ll-btn-primary {
        border-color: rgba(56,189,248,0.45);
        color: #7dd3fc;
        background: rgba(56,189,248,0.09);
      }
      .ll-rhythm-svg-wrap {
        position: relative;
        width: 100%;
        overflow-x: auto;
      }
      .ll-tooltip {
        position: fixed;
        pointer-events: none;
        background: #0d111a;
        border: 1px solid #33415c;
        border-radius: 8px;
        padding: 8px 10px;
        font-size: 11px;
        color: var(--ll-text);
        box-shadow: 0 10px 28px rgba(0,0,0,0.55);
        z-index: 9999;
        display: none;
        min-width: 165px;
      }
      .ll-split {
        display: grid;
        grid-template-columns: minmax(340px, 42%) 1fr;
        gap: 12px;
        flex: 1;
        min-height: 0;
      }
      @media (max-width: 1040px) {
        .ll-split { grid-template-columns: 1fr; }
      }
      .ll-explorer {
        display: flex;
        flex-direction: column;
        min-height: 540px;
        max-height: calc(100vh - 210px);
        overflow: hidden;
      }
      .ll-exp-top {
        padding: 10px;
        border-bottom: 1px solid var(--ll-border);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .ll-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }
      .ll-search {
        flex: 1;
        min-width: 180px;
        background: var(--ll-bg);
        border: 1px solid var(--ll-border);
        border-radius: 6px;
        color: var(--ll-text);
        padding: 6px 10px;
        font-size: 12px;
        outline: none;
      }
      .ll-search:focus { border-color: var(--ll-accent); }
      .ll-select {
        background: var(--ll-bg);
        border: 1px solid var(--ll-border);
        border-radius: 6px;
        color: var(--ll-text);
        padding: 5px 8px;
        font-size: 11px;
      }
      .ll-pills { display: flex; gap: 5px; flex-wrap: wrap; }
      .ll-pill {
        font-size: 11px;
        padding: 3px 8px;
        border-radius: 999px;
        border: 1px solid var(--ll-border);
        background: var(--ll-bg);
        color: var(--ll-muted);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .ll-pill.active {
        color: var(--ll-text);
        background: var(--ll-surface-2);
        border-color: currentColor;
      }
      .ll-list-meta {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        color: var(--ll-muted);
        padding: 0 2px;
      }
      .ll-list {
        flex: 1;
        overflow-y: auto;
        divide-y: 1px solid var(--ll-border);
      }
      .ll-item {
        padding: 9px 11px;
        border-bottom: 1px solid rgba(38,48,68,0.65);
        cursor: pointer;
        transition: background .12s;
      }
      .ll-item:hover { background: rgba(255,255,255,0.03); }
      .ll-item.selected {
        background: rgba(245,158,11,0.1);
        border-left: 3px solid var(--ll-accent);
        padding-left: 8px;
      }
      .ll-item-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-bottom: 4px;
        font-size: 11px;
      }
      .ll-mono { font-family: var(--ll-mono); }
      .ll-badge {
        font-size: 10px;
        font-weight: 600;
        padding: 1px 6px;
        border-radius: 4px;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }
      .ll-badge-vp {
        background: rgba(245,158,11,0.14);
        color: #fbbf24;
        border: 1px solid rgba(245,158,11,0.35);
      }
      .ll-badge-stale {
        background: rgba(244,63,94,0.16);
        color: #fda4af;
        border: 1px solid rgba(244,63,94,0.4);
      }
      .ll-item-text {
        font-size: 12px;
        line-height: 1.42;
        color: var(--ll-text);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .ll-item-sub {
        margin-top: 3px;
        font-size: 11px;
        color: var(--ll-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ll-load-more {
        width: 100%;
        padding: 10px;
        border: none;
        background: var(--ll-surface-2);
        color: #7dd3fc;
        font-size: 12px;
        cursor: pointer;
      }
      .ll-dossier {
        padding: 16px;
        overflow-y: auto;
        max-height: calc(100vh - 210px);
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .ll-dos-hdr {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        border-bottom: 1px solid var(--ll-border);
        padding-bottom: 12px;
      }
      .ll-dos-ids {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .ll-pullquote {
        font-family: var(--ll-serif);
        font-size: 20px;
        line-height: 1.48;
        color: #f8fafc;
        margin: 0;
        padding: 14px 18px;
        border-left: 3px solid var(--ll-accent);
        background: linear-gradient(90deg, rgba(245,158,11,0.08), transparent);
        border-radius: 0 8px 8px 0;
      }
      .ll-section-box {
        background: var(--ll-surface-2);
        border: 1px solid var(--ll-border);
        border-radius: 8px;
        padding: 12px 14px;
      }
      .ll-sec-label {
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--ll-muted);
        margin-bottom: 8px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
      }
      .ll-sig-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
        gap: 8px;
        margin-top: 10px;
      }
      .ll-bar-card {
        background: var(--ll-bg);
        border: 1px solid var(--ll-border);
        border-radius: 6px;
        padding: 7px 9px;
      }
      .ll-bar-lbl {
        display: flex;
        justify-content: space-between;
        font-size: 10px;
        color: var(--ll-muted);
        margin-bottom: 4px;
      }
      .ll-bar-track {
        height: 5px;
        background: #1e2638;
        border-radius: 3px;
        overflow: hidden;
      }
      .ll-bar-fill { height: 100%; border-radius: 3px; }
      .ll-concept-list { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
      .ll-concept {
        font-size: 11px;
        padding: 2px 7px;
        border-radius: 4px;
        background: var(--ll-bg);
        border: 1px solid var(--ll-border);
        color: #cbd5e1;
      }
      .ll-concept.pillar {
        border-color: rgba(56,189,248,0.5);
        color: #7dd3fc;
      }
      .ll-spotlight-para {
        font-family: var(--ll-serif);
        font-size: 14px;
        line-height: 1.72;
        background: var(--ll-bg);
        border: 1px solid var(--ll-border);
        border-radius: 6px;
        padding: 12px 14px;
      }
      .ll-spot-line {
        transition: opacity .15s, background .15s;
        border-radius: 3px;
        padding: 1px 3px;
        cursor: pointer;
      }
      .ll-spot-line.dim { opacity: 0.36; }
      .ll-spot-line.dim:hover { opacity: 0.78; }
      .ll-spot-line.glow {
        opacity: 1;
        background: rgba(245,158,11,0.22);
        box-shadow: 0 0 0 1px rgba(245,158,11,0.55);
        color: #fffbeb;
      }
      .ll-echo-item {
        padding: 8px 10px;
        border-radius: 6px;
        border: 1px solid var(--ll-border);
        background: var(--ll-bg);
        cursor: pointer;
        margin-bottom: 6px;
        transition: border-color .15s;
      }
      .ll-echo-item:last-child { margin-bottom: 0; }
      .ll-echo-item:hover { border-color: #38bdf8; }
      .ll-editor-ta {
        width: 100%;
        min-height: 76px;
        background: var(--ll-bg);
        border: 1px solid var(--ll-border);
        border-radius: 6px;
        color: var(--ll-text);
        font-family: var(--ll-serif);
        font-size: 14px;
        line-height: 1.5;
        padding: 9px 11px;
        resize: vertical;
        outline: none;
      }
      .ll-editor-ta:focus { border-color: #38bdf8; }
      .ll-hygiene-list {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 8px;
      }
      .ll-hyg {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid var(--ll-border);
      }
      .ll-hyg.ok { color: #4ade80; border-color: rgba(74,222,128,0.35); background: rgba(74,222,128,0.08); }
      .ll-hyg.warn { color: #fbbf24; border-color: rgba(251,191,36,0.4); background: rgba(251,191,36,0.08); }
      .ll-hyg.err { color: #fb7185; border-color: rgba(251,113,133,0.4); background: rgba(251,113,133,0.08); }
      /* [AP_TAB7_HOOK:line_css] */
      .ll-item--intel-src { border-left: 2px solid #34d399; padding-left: 9px; }
      .ll-item--intel-stale { border-left: 2px solid #f59e0b; padding-left: 9px; }
      .ll-item--intel-crit { border-left: 2px solid #f43f5e; padding-left: 9px; }
      .ll-item.selected.ll-item--intel-crit { border-left: 3px solid #f43f5e; padding-left: 8px; }
      .ll-item.selected.ll-item--intel-stale { border-left: 3px solid #f59e0b; padding-left: 8px; }
      .ll-item.selected.ll-item--intel-src { border-left: 3px solid #34d399; padding-left: 8px; }
    `;
    document.head.appendChild(style);
  }

  /* --------------------------------------------------------------------------
   * Line Hygiene Analyzer (pure local check for Micro-Editor)
   * ------------------------------------------------------------------------ */
  function analyzeLineHygiene(text, origText, voiceProtected) {
    const checks = [];
    const t = String(text || '');
    const words = t.trim() ? t.trim().split(/\s+/).length : 0;
    const origWords = String(origText || '').trim() ? String(origText).trim().split(/\s+/).length : 0;

    if (voiceProtected) {
      checks.push({ level: 'warn', msg: 'Voice-Locked parent paragraph — edit only with explicit approval' });
    }
    if (/  +/.test(t)) checks.push({ level: 'warn', msg: 'Double space detected' });
    if (/["']/.test(t)) checks.push({ level: 'warn', msg: 'Straight quote(s) — prefer typographic “ ” / ’' });
    if (/--/.test(t)) checks.push({ level: 'warn', msg: 'Double hyphen (--) — consider em-dash or period' });
    if (/\b(is|are|was|were|be|been|being)\s+\w+ed\b/i.test(t)) {
      checks.push({ level: 'warn', msg: 'Possible passive voice' });
    }
    const openParens = (t.match(/\(/g) || []).length;
    const closeParens = (t.match(/\)/g) || []).length;
    if (openParens !== closeParens) checks.push({ level: 'err', msg: 'Unbalanced parentheses' });
    if (words > 42) checks.push({ level: 'warn', msg: 'Long sentence (' + words + ' words) — check punch' });
    if (words === 0) checks.push({ level: 'err', msg: 'Line is empty' });

    if (checks.length === 0 || (checks.length === 1 && voiceProtected)) {
      checks.push({ level: 'ok', msg: 'Hygiene clean' });
    }
    return { checks, words, wordDelta: words - origWords, charDelta: t.length - String(origText || '').length };
  }

  /* --------------------------------------------------------------------------
   * Data Indexing Engine
   * ------------------------------------------------------------------------ */
  function buildIndex(bookGraph) {
    const paragraphs = Array.isArray(bookGraph.paragraphs) ? bookGraph.paragraphs : [];
    const edges = Array.isArray(bookGraph.edges) ? bookGraph.edges : [];
    const lexicon = Array.isArray(bookGraph.lexicon) ? bookGraph.lexicon : [];

    // Reverse dependency adjacency: target -> sources that depend on target
    const dependents = new Map();
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!dependents.has(e.target)) dependents.set(e.target, []);
      dependents.get(e.target).push(e.source);
    }

    const blastCache = new Map();
    function getBlastRadius(pid) {
      if (blastCache.has(pid)) return blastCache.get(pid);
      const visited = new Set();
      const stack = [pid];
      while (stack.length) {
        const cur = stack.pop();
        const deps = dependents.get(cur);
        if (!deps) continue;
        for (let i = 0; i < deps.length; i++) {
          const d = deps[i];
          if (d !== pid && !visited.has(d)) {
            visited.add(d);
            stack.push(d);
          }
        }
      }
      blastCache.set(pid, visited.size);
      return visited.size;
    }

    let maxBlast = 1;
    for (let i = 0; i < paragraphs.length; i++) {
      const b = getBlastRadius(paragraphs[i].p_id);
      if (b > maxBlast) maxBlast = b;
    }

    // Pillar concept indices
    const pillarTerms = new Set();
    const pillarByDefLine = new Map();
    const pillarByIntroPara = new Map();
    for (let i = 0; i < lexicon.length; i++) {
      const item = lexicon[i];
      if (item.spine_tier !== 'pillar') continue;
      pillarTerms.add(item.term);
      if (item.defining_line_id) pillarByDefLine.set(item.defining_line_id, item.term);
      const intros = item.introduced_in_pids || [];
      for (let j = 0; j < intros.length; j++) {
        const pid = intros[j];
        if (!pillarByIntroPara.has(pid)) pillarByIntroPara.set(pid, []);
        pillarByIntroPara.get(pid).push(item.term);
      }
    }

    const paraMap = new Map();
    const sectionStats = new Map();
    const sectionOrder = [];
    const lines = [];
    const lineById = new Map();
    const keyLines = [];
    let staleKeyLineCount = 0;

    let bookOrd = 0;
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      paraMap.set(p.p_id, p);

      const sec = p.section || 'UNK';
      if (!sectionStats.has(sec)) {
        sectionOrder.push(sec);
        const counts = {};
        ROLE_ORDER.forEach(r => { counts[r] = 0; });
        sectionStats.set(sec, {
          section: sec,
          title: p.section_title || sec,
          totalLines: 0,
          totalKeyLines: 0,
          roles: counts
        });
      }
      const st = sectionStats.get(sec);

      const blast = getBlastRadius(p.p_id);
      const lbr = Number(p.load_bearing_rank || 0);
      const pIntroPillars = pillarByIntroPara.get(p.p_id) || [];
      const klList = Array.isArray(p.key_lines) ? p.key_lines : [];
      const klById = new Map();
      const matchedKlIds = new Set();

      for (let k = 0; k < klList.length; k++) {
        klById.set(klList[k].line_id, klList[k]);
      }

      const pLines = Array.isArray(p.lines) ? p.lines : [];
      const pLineIds = [];

      for (let j = 0; j < pLines.length; j++) {
        const ln = pLines[j];
        const lid = ln.line_id;
        pLineIds.push(lid);
        const kl = klById.get(lid) || null;
        if (kl) matchedKlIds.add(lid);

        const isKeyLine = Boolean(kl);
        const role = kl ? kl.line_role : null;
        const pillarDefTerm = pillarByDefLine.get(lid) || null;

        // Significance Score (0-100) components
        const cKey = isKeyLine ? 20 : 0;
        const cRole = isKeyLine && ROLE_META[role] ? ROLE_META[role].weight : 0;
        const cLbr = (Math.max(0, Math.min(10, lbr)) / 10) * 20;
        const cBlast = blast > 0 ? (Math.log1p(blast) / Math.log1p(maxBlast)) * 20 : 0;
        const cPillar = pillarDefTerm ? 15 : (pIntroPillars.length > 0 ? (isKeyLine ? 8 : 4) : 0);
        const sigScore = Math.min(100, Math.round((cKey + cRole + cLbr + cBlast + cPillar) * 10) / 10);

        const text = ln.text || '';
        const rec = {
          bookOrd: bookOrd++,
          line_id: lid,
          p_id: p.p_id,
          lineIndexInPara: j,
          section: sec,
          section_title: p.section_title || sec,
          subheading: p.subheading || '',
          text,
          length: text.length,
          wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
          isKeyLine,
          staleHash: false,
          role,
          reason: kl ? (kl.reason || '') : '',
          voice_protected: Boolean(p.voice_protected),
          load_bearing_rank: lbr,
          blast_radius: blast,
          pillarDefTerm,
          pillarIntroTerms: pIntroPillars,
          concepts_introduced: p.concepts_introduced || [],
          concepts_referenced: p.concepts_referenced || [],
          sigScore,
          sigBreakdown: {
            keyLine: cKey,
            role: cRole,
            lbr: Math.round(cLbr * 10) / 10,
            blast: Math.round(cBlast * 10) / 10,
            pillar: cPillar
          },
          searchBlob: (
            lid + ' ' + p.p_id + ' ' + sec + ' ' + text + ' ' +
            (kl ? kl.reason + ' ' + kl.line_role : '') + ' ' +
            (p.concepts_introduced || []).join(' ') + ' ' +
            (p.concepts_referenced || []).join(' ')
          ).toLowerCase(),
          kwSet: isKeyLine ? tokenizeKeywords(text + ' ' + (kl ? kl.reason : '')) : null
        };

        lines.push(rec);
        lineById.set(lid, rec);
        st.totalLines++;
        if (isKeyLine) {
          keyLines.push(rec);
          st.totalKeyLines++;
          if (st.roles[role] != null) st.roles[role]++;
        }
      }

      // Attach any unmatched (stale-hash) key_lines gracefully so count stays 1,493
      for (let k = 0; k < klList.length; k++) {
        const kl = klList[k];
        if (matchedKlIds.has(kl.line_id)) continue;
        staleKeyLineCount++;
        const role = kl.line_role;
        const pillarDefTerm = pillarByDefLine.get(kl.line_id) || null;
        const cKey = 20;
        const cRole = ROLE_META[role] ? ROLE_META[role].weight : 0;
        const cLbr = (Math.max(0, Math.min(10, lbr)) / 10) * 20;
        const cBlast = blast > 0 ? (Math.log1p(blast) / Math.log1p(maxBlast)) * 20 : 0;
        const cPillar = pillarDefTerm ? 15 : (pIntroPillars.length > 0 ? 8 : 0);
        const sigScore = Math.min(100, Math.round((cKey + cRole + cLbr + cBlast + cPillar) * 10) / 10);
        const text = kl.text || '';
        const rec = {
          bookOrd: bookOrd++,
          line_id: kl.line_id,
          p_id: p.p_id,
          lineIndexInPara: -1,
          section: sec,
          section_title: p.section_title || sec,
          subheading: p.subheading || '',
          text,
          length: text.length,
          wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
          isKeyLine: true,
          staleHash: true,
          role,
          reason: kl.reason || '',
          voice_protected: Boolean(p.voice_protected),
          load_bearing_rank: lbr,
          blast_radius: blast,
          pillarDefTerm,
          pillarIntroTerms: pIntroPillars,
          concepts_introduced: p.concepts_introduced || [],
          concepts_referenced: p.concepts_referenced || [],
          sigScore,
          sigBreakdown: {
            keyLine: cKey,
            role: cRole,
            lbr: Math.round(cLbr * 10) / 10,
            blast: Math.round(cBlast * 10) / 10,
            pillar: cPillar
          },
          searchBlob: (
            kl.line_id + ' ' + p.p_id + ' ' + sec + ' ' + text + ' ' +
            (kl.reason || '') + ' ' + (role || '') + ' ' +
            (p.concepts_introduced || []).join(' ') + ' ' +
            (p.concepts_referenced || []).join(' ')
          ).toLowerCase(),
          kwSet: tokenizeKeywords(text + ' ' + (kl.reason || ''))
        };
        lineById.set(kl.line_id, rec);
        keyLines.push(rec);
        st.totalKeyLines++;
        if (st.roles[role] != null) st.roles[role]++;
      }
    }

    // Order sections canonically
    sectionOrder.sort((a, b) => {
      const ia = SECTION_DEFAULT_ORDER.indexOf(a);
      const ib = SECTION_DEFAULT_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });

    // Concept -> keyLines inverted index for fast Cross-Book Echoes
    const conceptToKeyLines = new Map();
    for (let i = 0; i < keyLines.length; i++) {
      const kl = keyLines[i];
      const allC = new Set([...kl.concepts_introduced, ...kl.concepts_referenced]);
      allC.forEach(c => {
        if (!conceptToKeyLines.has(c)) conceptToKeyLines.set(c, []);
        conceptToKeyLines.get(c).push(kl);
      });
    }

    return {
      lines,
      keyLines,
      lineById,
      paraMap,
      pillarTerms,
      sectionOrder,
      sectionStats,
      conceptToKeyLines,
      maxBlast,
      staleKeyLineCount
    };
  }

  /* --------------------------------------------------------------------------
   * Main View Controller
   * ------------------------------------------------------------------------ */
  const LineAnalysisView = {
    _container: null,
    _idx: null,
    _state: {
      scope: 'key',            // 'key' | 'all'
      section: null,           // null | section code
      role: 'all',             // 'all' | ROLE_ORDER item
      voiceOnly: false,
      sortBy: 'significance',  // 'significance' | 'book' | 'blast' | 'length'
      search: '',
      rhythmMode: 'count',     // 'count' | 'density'
      pageLimit: 80,
      selectedLineId: null,
      draftText: ''
    },
    _filtered: [],
    _searchTimer: null,
    _tooltip: null,

    mount(containerOrSelector, bookGraph) {
      injectStyles();
      const el = typeof containerOrSelector === 'string'
        ? document.querySelector(containerOrSelector)
        : containerOrSelector;
      if (!el) throw new Error('LineAnalysisView: mount container not found');
      this._container = el;
      this._idx = buildIndex(bookGraph || { paragraphs: [], edges: [], lexicon: [] });

      // Default select highest-significance key line
      const sortedKL = this._idx.keyLines.slice().sort((a, b) => b.sigScore - a.sigScore);
      this._state.selectedLineId = sortedKL.length
        ? sortedKL[0].line_id
        : (this._idx.lines[0] ? this._idx.lines[0].line_id : null);

      this._renderShell();
      this._wireEvents();
      this._applyFilters();
      this._renderRhythmStrip();
      this._renderDossier();

      // StudioBus inbound listeners
      onBus('selectLine', payload => {
        const lid = typeof payload === 'string' ? payload : payload && payload.line_id;
        if (lid && this._idx.lineById.has(lid)) this.selectLine(lid, { switchScopeIfNeeded: true });
      });
      onBus('filterSection', payload => {
        const sec = typeof payload === 'string' ? payload : payload && payload.section;
        this._state.section = sec || null;
        this._state.pageLimit = 80;
        this._applyFilters();
        this._renderRhythmStrip();
      });
      /* [AP_TAB7_HOOK:line_bus] */
      onBus('intel:updated', () => {
        if (!this._container) return;
        this._renderList();
        this._renderDossier();
      });
      return this;
    },

    selectLine(lineId, opts) {
      const rec = this._idx && this._idx.lineById.get(lineId);
      if (!rec) return;
      if (opts && opts.switchScopeIfNeeded && !rec.isKeyLine && this._state.scope === 'key') {
        this._state.scope = 'all';
        this._syncScopeButtons();
      }
      this._state.selectedLineId = lineId;
      this._state.draftText = rec.text;
      this._renderList();
      this._renderDossier();
      emitBus('lineSelected', { line_id: rec.line_id, p_id: rec.p_id, section: rec.section, role: rec.role, sigScore: rec.sigScore });
    },

    _renderShell() {
      const totalAll = this._idx.lines.length;
      const totalKey = this._idx.keyLines.length;
      const staleNote = this._idx.staleKeyLineCount > 0
        ? `<span class="ll-chip" title="Key lines whose hashed line_id no longer matches parent lines[]">${this._idx.staleKeyLineCount} stale hashes</span>`
        : '';

      this._container.innerHTML = `
        <div class="ll-root" id="ll-root">
          <div class="ll-panel ll-rhythm-card">
            <div class="ll-rhythm-hdr">
              <div class="ll-title">
                <span>Line Lab · Chapter Rhetorical Rhythm</span>
                <span class="ll-chip" id="ll-sec-filter-chip">All 18 Sections</span>
                ${staleNote}
              </div>
              <div class="ll-legend">
                ${ROLE_ORDER.map(r => `<span><i class="ll-legend-dot" style="background:${ROLE_META[r].color}"></i>${ROLE_META[r].label}</span>`).join('')}
              </div>
              <div class="ll-rhythm-controls">
                <button type="button" class="ll-btn active" data-rhythm-mode="count">Count</button>
                <button type="button" class="ll-btn" data-rhythm-mode="density">Density %</button>
                <button type="button" class="ll-btn" id="ll-clear-sec" style="display:none">Clear Section</button>
              </div>
            </div>
            <div class="ll-rhythm-svg-wrap" id="ll-rhythm-wrap"></div>
          </div>

          <div class="ll-split">
            <div class="ll-panel ll-explorer">
              <div class="ll-exp-top">
                <div class="ll-row">
                  <button type="button" class="ll-btn active" data-scope="key">Key Lines (${totalKey.toLocaleString()})</button>
                  <button type="button" class="ll-btn" data-scope="all">All Lines (${totalAll.toLocaleString()})</button>
                  <button type="button" class="ll-btn" id="ll-voice-toggle">Voice-Locked</button>
                  <select class="ll-select" id="ll-sort-select" aria-label="Sort lines">
                    <option value="significance">Sort: Significance</option>
                    <option value="book">Sort: Book Order</option>
                    <option value="blast">Sort: Blast Radius</option>
                    <option value="length">Sort: Line Length</option>
                  </select>
                </div>
                <div class="ll-row">
                  <input type="search" class="ll-search" id="ll-search-input" placeholder="Search 6,798 lines, L-ID, P-ID, reason, or concept..." />
                </div>
                <div class="ll-pills" id="ll-role-pills"></div>
                <div class="ll-list-meta">
                  <span id="ll-result-count">0 lines</span>
                  <span id="ll-active-scope-note"></span>
                </div>
              </div>
              <div class="ll-list" id="ll-line-list"></div>
            </div>

            <div class="ll-panel ll-dossier" id="ll-dossier"></div>
          </div>
        </div>
        <div class="ll-tooltip" id="ll-tooltip"></div>
      `;
      this._tooltip = this._container.querySelector('#ll-tooltip');
    },

    _wireEvents() {
      const root = this._container;

      root.querySelectorAll('[data-rhythm-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          this._state.rhythmMode = btn.getAttribute('data-rhythm-mode');
          root.querySelectorAll('[data-rhythm-mode]').forEach(b => b.classList.toggle('active', b === btn));
          this._renderRhythmStrip();
        });
      });

      root.querySelector('#ll-clear-sec').addEventListener('click', () => {
        this._state.section = null;
        this._state.pageLimit = 80;
        this._applyFilters();
        this._renderRhythmStrip();
      });

      root.querySelectorAll('[data-scope]').forEach(btn => {
        btn.addEventListener('click', () => {
          this._state.scope = btn.getAttribute('data-scope');
          this._state.pageLimit = 80;
          this._syncScopeButtons();
          this._applyFilters();
        });
      });

      root.querySelector('#ll-voice-toggle').addEventListener('click', e => {
        this._state.voiceOnly = !this._state.voiceOnly;
        e.currentTarget.classList.toggle('active', this._state.voiceOnly);
        this._state.pageLimit = 80;
        this._applyFilters();
      });

      root.querySelector('#ll-sort-select').addEventListener('change', e => {
        this._state.sortBy = e.target.value;
        this._applyFilters();
      });

      root.querySelector('#ll-search-input').addEventListener('input', e => {
        const val = e.target.value;
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => {
          this._state.search = val.trim().toLowerCase();
          this._state.pageLimit = 80;
          this._applyFilters();
        }, 120);
      });

      root.querySelector('#ll-line-list').addEventListener('click', e => {
        const moreBtn = e.target.closest('#ll-load-more-btn');
        if (moreBtn) {
          this._state.pageLimit += 120;
          this._renderList();
          return;
        }
        const item = e.target.closest('[data-line-id]');
        if (item) {
          this.selectLine(item.getAttribute('data-line-id'));
        }
      });
    },

    _syncScopeButtons() {
      this._container.querySelectorAll('[data-scope]').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-scope') === this._state.scope);
      });
    },

    _getBasePool(ignoreRole) {
      const src = this._state.scope === 'key' ? this._idx.keyLines : this._idx.lines;
      const sec = this._state.section;
      const vpOnly = this._state.voiceOnly;
      const q = this._state.search;
      const role = ignoreRole ? 'all' : this._state.role;

      const out = [];
      for (let i = 0; i < src.length; i++) {
        const r = src[i];
        if (sec && r.section !== sec) continue;
        if (vpOnly && !r.voice_protected) continue;
        if (role !== 'all' && r.role !== role) continue;
        if (q && r.searchBlob.indexOf(q) === -1) continue;
        out.push(r);
      }
      return out;
    },

    _applyFilters() {
      // Role pill counts reflect current scope/section/voice/search
      const baseForCounts = this._getBasePool(true);
      const counts = { all: baseForCounts.length };
      ROLE_ORDER.forEach(role => { counts[role] = 0; });
      for (let i = 0; i < baseForCounts.length; i++) {
        const rl = baseForCounts[i].role;
        if (rl && counts[rl] != null) counts[rl]++;
      }
      this._renderRolePills(counts);

      const list = this._state.role === 'all' ? baseForCounts : this._getBasePool(false);
      switch (this._state.sortBy) {
        case 'book':
          list.sort((a, b) => a.bookOrd - b.bookOrd);
          break;
        case 'blast':
          list.sort((a, b) => (b.blast_radius - a.blast_radius) || (b.sigScore - a.sigScore));
          break;
        case 'length':
          list.sort((a, b) => (b.length - a.length) || (b.sigScore - a.sigScore));
          break;
        default:
          list.sort((a, b) => (b.sigScore - a.sigScore) || (a.bookOrd - b.bookOrd));
      }
      this._filtered = list;

      const secChip = this._container.querySelector('#ll-sec-filter-chip');
      const clearBtn = this._container.querySelector('#ll-clear-sec');
      if (this._state.section) {
        secChip.textContent = 'Filtered: ' + this._state.section;
        secChip.classList.add('active');
        clearBtn.style.display = 'inline-block';
      } else {
        secChip.textContent = 'All ' + this._idx.sectionOrder.length + ' Sections';
        secChip.classList.remove('active');
        clearBtn.style.display = 'none';
      }

      this._renderList();
    },

    _renderRolePills(counts) {
      const wrap = this._container.querySelector('#ll-role-pills');
      const pills = [
        `<button type="button" class="ll-pill ${this._state.role === 'all' ? 'active' : ''}" data-role="all">All <span>${counts.all}</span></button>`
      ];
      ROLE_ORDER.forEach(r => {
        const meta = ROLE_META[r];
        const active = this._state.role === r;
        pills.push(
          `<button type="button" class="ll-pill ${active ? 'active' : ''}" data-role="${r}" style="${active ? 'color:' + meta.color : ''}">
            <i class="ll-legend-dot" style="background:${meta.color};margin-right:0"></i>
            ${meta.label} <span>${counts[r] || 0}</span>
          </button>`
        );
      });
      wrap.innerHTML = pills.join('');
      wrap.querySelectorAll('[data-role]').forEach(btn => {
        btn.addEventListener('click', () => {
          this._state.role = btn.getAttribute('data-role');
          this._state.pageLimit = 80;
          this._applyFilters();
        });
      });
    },

    _renderRhythmStrip() {
      const wrap = this._container.querySelector('#ll-rhythm-wrap');
      const order = this._idx.sectionOrder;
      const stats = order.map(s => this._idx.sectionStats.get(s));
      const mode = this._state.rhythmMode;

      const W = Math.max(820, order.length * 52);
      const H = 132;
      const padL = 32, padR = 12, padT = 10, padB = 28;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const colW = plotW / Math.max(1, stats.length);
      const barW = Math.min(30, colW * 0.68);

      const maxVal = mode === 'density'
        ? Math.max(10, ...stats.map(st => st.totalLines ? (st.totalKeyLines / st.totalLines) * 100 : 0))
        : Math.max(1, ...stats.map(st => st.totalKeyLines));

      const yTicks = [0, 0.5, 1].map(f => {
        const v = Math.round(maxVal * f);
        const y = padT + plotH - f * plotH;
        return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#1e2638" stroke-dasharray="2,3"/>
                <text x="${padL - 5}" y="${y + 3}" text-anchor="end" fill="#64748b" font-size="9" font-family="var(--ll-mono)">${mode === 'density' ? v + '%' : v}</text>`;
      }).join('');

      const bars = stats.map((st, i) => {
        const cx = padL + i * colW + colW / 2;
        const x = cx - barW / 2;
        const isActive = this._state.section === st.section;
        const dim = this._state.section && !isActive;

        let yCursor = padT + plotH;
        const segs = [];
        const denom = mode === 'density' ? Math.max(1, st.totalLines) : 1;

        ROLE_ORDER.forEach(role => {
          const cnt = st.roles[role] || 0;
          if (!cnt) return;
          const val = mode === 'density' ? (cnt / denom) * 100 : cnt;
          const segH = (val / maxVal) * plotH;
          yCursor -= segH;
          segs.push(`<rect x="${x.toFixed(1)}" y="${yCursor.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, segH).toFixed(1)}" fill="${ROLE_META[role].color}" rx="1"/>`);
        });

        const shortLbl = st.section === 'EPILOGUE' ? 'EPIL' : st.section;
        return `
          <g class="ll-rhythm-bar" data-sec="${escHtml(st.section)}" style="cursor:pointer;opacity:${dim ? 0.34 : 1}">
            ${isActive ? `<rect x="${(x - 4).toFixed(1)}" y="${padT - 3}" width="${(barW + 8).toFixed(1)}" height="${plotH + 6}" rx="4" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" stroke-width="1"/>` : ''}
            ${segs.join('')}
            <rect x="${(cx - colW / 2).toFixed(1)}" y="${padT}" width="${colW.toFixed(1)}" height="${plotH + padB}" fill="transparent"/>
            <text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="${isActive ? '#fbbf24' : '#94a3b8'}" font-size="9.5" font-weight="${isActive ? '700' : '500'}" font-family="var(--ll-mono)">${escHtml(shortLbl)}</text>
          </g>
        `;
      }).join('');

      wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="display:block">${yTicks}${bars}</svg>`;

      wrap.querySelectorAll('.ll-rhythm-bar').forEach(g => {
        const sec = g.getAttribute('data-sec');
        const st = this._idx.sectionStats.get(sec);
        g.addEventListener('click', () => {
          this._state.section = this._state.section === sec ? null : sec;
          this._state.pageLimit = 80;
          this._applyFilters();
          this._renderRhythmStrip();
          emitBus('sectionFilterChanged', { section: this._state.section });
        });
        g.addEventListener('mousemove', e => {
          const pct = st.totalLines ? ((st.totalKeyLines / st.totalLines) * 100).toFixed(1) : '0.0';
          this._tooltip.style.display = 'block';
          this._tooltip.style.left = (e.clientX + 14) + 'px';
          this._tooltip.style.top = (e.clientY + 14) + 'px';
          this._tooltip.innerHTML = `
            <div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${escHtml(st.section)} · ${st.totalKeyLines}/${st.totalLines} (${pct}%)</div>
            ${ROLE_ORDER.map(r => `<div style="display:flex;justify-content:space-between;gap:12px">
              <span><i class="ll-legend-dot" style="background:${ROLE_META[r].color}"></i>${ROLE_META[r].label}</span>
              <span class="ll-mono">${st.roles[r] || 0}</span>
            </div>`).join('')}
          `;
        });
        g.addEventListener('mouseleave', () => {
          this._tooltip.style.display = 'none';
        });
      });
    },

    _renderList() {
      const listEl = this._container.querySelector('#ll-line-list');
      const countEl = this._container.querySelector('#ll-result-count');
      const scopeEl = this._container.querySelector('#ll-active-scope-note');

      const total = this._filtered.length;
      const shown = Math.min(total, this._state.pageLimit);
      countEl.textContent = `${total.toLocaleString()} matching · showing ${shown.toLocaleString()}`;
      scopeEl.textContent = this._state.section ? `Section ${this._state.section}` : 'Full Manuscript';

      if (total === 0) {
        listEl.innerHTML = `<div style="padding:24px;color:var(--ll-muted);font-size:12px;text-align:center">No lines match your active filters.</div>`;
        return;
      }

      const rows = [];
      for (let i = 0; i < shown; i++) {
        const r = this._filtered[i];
        const sel = r.line_id === this._state.selectedLineId;
        const meta = r.role ? ROLE_META[r.role] : null;
        const roleBadge = meta
          ? `<span class="ll-badge" style="color:${meta.color};background:${meta.color}1c;border:1px solid ${meta.color}55">${meta.label}</span>`
          : `<span class="ll-badge" style="color:#64748b;border:1px solid #263044">Body</span>`;
        const staleBadge = r.staleHash ? `<span class="ll-badge ll-badge-stale">stale</span>` : '';
        const vpBadge = r.voice_protected ? `<span class="ll-badge ll-badge-vp">VL</span>` : '';
        /* [AP_TAB7_HOOK:line_row] */
        const ic = (global.IntelIndex && typeof global.IntelIndex.getLineCounts === 'function')
          ? global.IntelIndex.getLineCounts(r.line_id)
          : null;
        let intelCls = '';
        if (ic) {
          if ((ic.highSeverity || ic.high_severity || ic.high_critics || 0) > 0 || ic.hasHighSeverity) {
            intelCls = 'll-item--intel-crit';
          } else if ((ic.stale || 0) > 0) {
            intelCls = 'll-item--intel-stale';
          } else if ((ic.verified || ic.verified_sources || ic.sources || 0) > 0) {
            intelCls = 'll-item--intel-src';
          }
        }
        rows.push(`
          <div class="ll-item ${sel ? 'selected' : ''} ${intelCls}" data-line-id="${escHtml(r.line_id)}">
            <div class="ll-item-hdr">
              <div style="display:flex;align-items:center;gap:5px;min-width:0">
                <span class="ll-mono" style="color:#94a3b8">${escHtml(r.section)}</span>
                <span class="ll-mono" style="color:#cbd5e1">${escHtml(r.line_id)}</span>
                ${roleBadge}${vpBadge}${staleBadge}
              </div>
              <span class="ll-mono" style="font-weight:700;color:${r.sigScore >= 80 ? '#fbbf24' : r.sigScore >= 60 ? '#7dd3fc' : '#94a3b8'}">${r.sigScore.toFixed(1)}</span>
            </div>
            <div class="ll-item-text">${escHtml(r.text)}</div>
            <div class="ll-item-sub">${escHtml(r.reason || (r.p_id + ' · Rank ' + r.load_bearing_rank + ' · Blast ' + r.blast_radius))}</div>
          </div>
        `);
      }
      if (shown < total) {
        rows.push(`<button type="button" class="ll-load-more" id="ll-load-more-btn">Load ${Math.min(120, total - shown)} more (${(total - shown).toLocaleString()} remaining)</button>`);
      }
      listEl.innerHTML = rows.join('');
    },

    _findEchoes(rec, maxCount) {
      const limit = maxCount || 6;
      const myConcepts = new Set([...rec.concepts_introduced, ...rec.concepts_referenced]);
      const myKws = rec.kwSet || tokenizeKeywords(rec.text + ' ' + rec.reason);
      const candidates = new Map();

      myConcepts.forEach(c => {
        const list = this._idx.conceptToKeyLines.get(c) || [];
        for (let i = 0; i < list.length; i++) {
          const other = list[i];
          if (other.section === rec.section || other.line_id === rec.line_id) continue;
          if (!candidates.has(other.line_id)) {
            candidates.set(other.line_id, { rec: other, sharedConcepts: [], sharedKws: 0, score: 0 });
          }
          const entry = candidates.get(other.line_id);
          entry.sharedConcepts.push(c);
          entry.score += this._idx.pillarTerms.has(c) ? 4 : 2;
        }
      });

      // Fallback/augment with lexical echoes for callbacks or zero-concept matches
      if (candidates.size < limit || rec.role === 'callback') {
        const kls = this._idx.keyLines;
        for (let i = 0; i < kls.length; i++) {
          const other = kls[i];
          if (other.section === rec.section || other.line_id === rec.line_id) continue;
          if (!other.kwSet || myKws.size === 0) continue;
          let overlap = 0;
          myKws.forEach(w => { if (other.kwSet.has(w)) overlap++; });
          if (overlap >= 2) {
            if (!candidates.has(other.line_id)) {
              candidates.set(other.line_id, { rec: other, sharedConcepts: [], sharedKws: 0, score: 0 });
            }
            const entry = candidates.get(other.line_id);
            entry.sharedKws = overlap;
            entry.score += overlap * 1.2 + (other.role === 'callback' ? 1.5 : 0);
          }
        }
      }

      return Array.from(candidates.values())
        .sort((a, b) => (b.score - a.score) || (b.rec.sigScore - a.rec.sigScore))
        .slice(0, limit);
    },

    _renderGaugeSvg(score, color) {
      const r = 24;
      const circ = 2 * Math.PI * r;
      const dash = Math.max(0, Math.min(1, score / 100)) * circ;
      return `
        <svg width="62" height="62" viewBox="0 0 62 62" aria-label="Significance Score ${score}">
          <circle cx="31" cy="31" r="${r}" fill="none" stroke="#1e2638" stroke-width="6"/>
          <circle cx="31" cy="31" r="${r}" fill="none" stroke="${color}" stroke-width="6"
                  stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"
                  stroke-linecap="round" transform="rotate(-90 31 31)"/>
          <text x="31" y="34" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="700" font-family="var(--ll-mono)">${Math.round(score)}</text>
        </svg>
      `;
    },

    _renderDossier() {
      const el = this._container.querySelector('#ll-dossier');
      const rec = this._idx.lineById.get(this._state.selectedLineId);
      if (!rec) {
        el.innerHTML = `<div style="color:var(--ll-muted);padding:24px">Select a line from the explorer to inspect its significance dossier.</div>`;
        return;
      }

      const para = this._idx.paraMap.get(rec.p_id) || { lines: [], summary: '' };
      const pLines = para.lines || [];
      const meta = rec.role ? ROLE_META[rec.role] : { label: 'Body Line', color: '#64748b', fn: 'Supporting connective prose inside the parent paragraph.' };
      const liveHash = hash6(rec.text);
      const echoes = this._findEchoes(rec, 6);
      const sb = rec.sigBreakdown;

      const allConcepts = Array.from(new Set([...rec.concepts_introduced, ...rec.concepts_referenced]));
      const conceptHtml = allConcepts.length
        ? allConcepts.map(c => `<span class="ll-concept ${this._idx.pillarTerms.has(c) ? 'pillar' : ''}">${this._idx.pillarTerms.has(c) ? '★ ' : ''}${escHtml(c)}</span>`).join('')
        : `<span style="font-size:11px;color:var(--ll-muted)">No explicit concepts anchored on parent paragraph.</span>`;

      const spotHtml = pLines.length
        ? pLines.map((ln, idx) => {
            const active = ln.line_id === rec.line_id;
            return `<span class="ll-spot-line ${active ? 'glow' : 'dim'}" data-spot-lid="${escHtml(ln.line_id)}" title="${escHtml(ln.line_id)}">${escHtml(ln.text)}</span>${idx < pLines.length - 1 ? ' ' : ''}`;
          }).join('')
        : `<span style="color:var(--ll-muted);font-size:12px">Parent lines unavailable.</span>`;

      const prevLid = rec.lineIndexInPara > 0 && pLines[rec.lineIndexInPara - 1] ? pLines[rec.lineIndexInPara - 1].line_id : null;
      const nextLid = rec.lineIndexInPara >= 0 && rec.lineIndexInPara < pLines.length - 1 ? pLines[rec.lineIndexInPara + 1].line_id : null;

      const echoHtml = echoes.length
        ? echoes.map(ec => {
            const o = ec.rec;
            const om = ROLE_META[o.role] || { label: o.role, color: '#94a3b8' };
            const why = ec.sharedConcepts.length
              ? 'Shared concept: ' + ec.sharedConcepts.slice(0, 3).join(', ')
              : ec.sharedKws + ' shared key terms';
            return `
              <div class="ll-echo-item" data-echo-lid="${escHtml(o.line_id)}">
                <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;margin-bottom:3px">
                  <span><span class="ll-mono" style="color:#7dd3fc">${escHtml(o.section)}</span> · <span class="ll-mono" style="color:#94a3b8">${escHtml(o.line_id)}</span> · <span style="color:${om.color}">${escHtml(om.label)}</span></span>
                  <span style="color:var(--ll-muted)">${escHtml(why)}</span>
                </div>
                <div style="font-size:12px;color:var(--ll-text)">${escHtml(o.text)}</div>
              </div>
            `;
          }).join('')
        : `<div style="font-size:12px;color:var(--ll-muted)">No cross-chapter echoes found via shared concepts or key vocabulary.</div>`;

      const idPrefix = rec.line_id.split('-')[0] || 'L00000';
      const draftVal = this._state.draftText || rec.text;

      el.innerHTML = `
        <div class="ll-dos-hdr">
          <div>
            <div class="ll-dos-ids">
              <span class="ll-mono" style="font-size:14px;font-weight:700;color:#f8fafc">${escHtml(rec.line_id)}</span>
              <span class="ll-chip ll-mono" title="Live SHA-256 prefix of exact line text">sha256:${escHtml(liveHash)}</span>
              <span class="ll-badge" style="color:${meta.color};background:${meta.color}1c;border:1px solid ${meta.color}66">${escHtml(meta.label)}</span>
              ${rec.voice_protected
                ? `<span class="ll-badge ll-badge-vp">Voice-Locked</span>`
                : `<span class="ll-badge" style="color:#94a3b8;border:1px solid #33415c">Editable</span>`}
              ${rec.staleHash
                ? `<span class="ll-badge ll-badge-stale" title="This key_line hash was not found in parent lines[] — likely stale from a v28 edit">Stale Hash</span>`
                : ''}
            </div>
            <div style="font-size:11px;color:var(--ll-muted);margin-top:5px">
              ${escHtml(rec.section)} · ${escHtml(rec.section_title)}${rec.subheading ? ' › ' + escHtml(rec.subheading) : ''} · Parent <span class="ll-mono">${escHtml(rec.p_id)}</span>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <!-- [AP_TAB7_HOOK:line_hdr] -->
            <div style="display:flex;align-items:center;gap:5px">
              <button type="button" class="ll-btn" id="ll-quick-lookup" title="Quick Lookup for this line">🔎 Quick Lookup</button>
              <button type="button" class="ll-btn active" id="ll-audit-line" title="Queue LINE_STRESS_TEST mission">⚔ Audit Line</button>
            </div>
            <div style="text-align:right">
              <div style="font-size:10px;text-transform:uppercase;color:var(--ll-muted);letter-spacing:0.06em">Significance</div>
              <div class="ll-mono" style="font-size:12px;color:${meta.color}">${rec.sigScore.toFixed(1)} / 100</div>
            </div>
            ${this._renderGaugeSvg(rec.sigScore, meta.color)}
          </div>
        </div>

        <blockquote class="ll-pullquote">${escHtml(rec.text)}</blockquote>

        <div class="ll-section-box">
          <div class="ll-sec-label">
            <span>Why This Line Matters</span>
            <span>Ripple Impact: <strong style="color:#fbbf24">${rec.blast_radius}</strong> downstream paragraph${rec.blast_radius === 1 ? '' : 's'}</span>
          </div>
          <div style="font-size:13px;line-height:1.5;color:#f1f5f9">
            ${rec.isKeyLine
              ? `<strong>Verified Key-Line Reason:</strong> ${escHtml(rec.reason)}`
              : `<strong>Structural Context:</strong> Non-key body line inside <span class="ll-mono">${escHtml(rec.p_id)}</span> (load-bearing rank ${rec.load_bearing_rank}/10). ${escHtml(para.summary || '')}`}
          </div>
          <div style="font-size:12px;color:var(--ll-muted);margin-top:5px">
            <strong>Rhetorical Function:</strong> ${escHtml(meta.fn)}
            ${rec.pillarDefTerm ? ` · <span style="color:#7dd3fc">Primary defining line for pillar concept <strong>${escHtml(rec.pillarDefTerm)}</strong>.</span>` : ''}
          </div>
          <div class="ll-sig-grid">
            ${this._barCard('Key-Line Status', sb.keyLine, 20, '#f59e0b')}
            ${this._barCard('Role Weight', sb.role, 25, meta.color)}
            ${this._barCard('Parent LBR (' + rec.load_bearing_rank + '/10)', sb.lbr, 20, '#38bdf8')}
            ${this._barCard('Blast Radius (' + rec.blast_radius + ')', sb.blast, 20, '#f43f5e')}
            ${this._barCard('Pillar Anchor', sb.pillar, 15, '#a78bfa')}
          </div>
          <div class="ll-concept-list">${conceptHtml}</div>
        </div>

        <div class="ll-section-box">
          <div class="ll-sec-label">
            <span>In-Paragraph Spotlight (${pLines.length} line${pLines.length === 1 ? '' : 's'})</span>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              <button type="button" class="ll-btn" id="ll-prev-in-para" ${prevLid ? '' : 'disabled'}>← Prev</button>
              <button type="button" class="ll-btn" id="ll-next-in-para" ${nextLid ? '' : 'disabled'}>Next →</button>
              <button type="button" class="ll-btn ll-btn-primary" id="ll-open-xray">Open Parent in Para X-Ray</button>
              <button type="button" class="ll-btn ll-btn-primary" id="ll-locate-graph">Locate in Neural Graph</button>
            </div>
          </div>
          <div class="ll-spotlight-para">${spotHtml}</div>
        </div>

        <div class="ll-section-box">
          <div class="ll-sec-label">
            <span>Cross-Book Echoes (${echoes.length})</span>
            <span>Other chapters sharing concepts or callbacks</span>
          </div>
          <div>${echoHtml}</div>
        </div>

        <div class="ll-section-box">
          <div class="ll-sec-label">
            <span>Live Line Micro-Editor (Non-Destructive Sandbox)</span>
            <button type="button" class="ll-btn" id="ll-reset-draft">Reset</button>
          </div>
          <textarea class="ll-editor-ta" id="ll-micro-ta" spellcheck="true">${escHtml(draftVal)}</textarea>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px;font-size:11px">
            <div class="ll-mono" id="ll-draft-hash-out"></div>
            <div class="ll-mono" id="ll-draft-delta-out" style="color:var(--ll-muted)"></div>
          </div>
          <div class="ll-hygiene-list" id="ll-hygiene-out"></div>
        </div>
      `;

      // Wire dossier controls
      const prevBtn = el.querySelector('#ll-prev-in-para');
      if (prevBtn && prevLid) prevBtn.addEventListener('click', () => this.selectLine(prevLid, { switchScopeIfNeeded: true }));
      const nextBtn = el.querySelector('#ll-next-in-para');
      if (nextBtn && nextLid) nextBtn.addEventListener('click', () => this.selectLine(nextLid, { switchScopeIfNeeded: true }));

      el.querySelector('#ll-open-xray').addEventListener('click', () => {
        emitBus('openParaXRay', { p_id: rec.p_id, line_id: rec.line_id, section: rec.section });
        emitBus('navigateTab', { tab: 'xray', p_id: rec.p_id, line_id: rec.line_id });
      });
      /* [AP_TAB7_HOOK:line_handlers] */
      const pHash = (rec.p_id && rec.p_id.includes('-')) ? rec.p_id.split('-').pop() : '';
      const qlBtn = el.querySelector('#ll-quick-lookup');
      if (qlBtn) {
        qlBtn.addEventListener('click', () => {
          emitBus('intel:quickLookup', {
            target_type: 'LINE',
            section: rec.section,
            p_id: rec.p_id,
            p_hash: pHash,
            l_id: rec.line_id,
            line_id: rec.line_id,
            l_hash: liveHash,
            voice_locked: !!rec.voice_protected,
            excerpt: String(rec.text || '').slice(0, 600)
          });
        });
      }
      const auditLineBtn = el.querySelector('#ll-audit-line');
      if (auditLineBtn) {
        auditLineBtn.addEventListener('click', () => {
          emitBus('intel:queueMission', {
            mission_type: 'LINE_STRESS_TEST',
            target_type: 'LINE',
            section: rec.section,
            p_id: rec.p_id,
            p_hash: pHash,
            l_id: rec.line_id,
            line_id: rec.line_id,
            l_hash: liveHash,
            voice_locked: !!rec.voice_protected,
            excerpt: String(rec.text || '').slice(0, 600)
          });
        });
      }
      el.querySelector('#ll-locate-graph').addEventListener('click', () => {
        emitBus('locateInGraph', { p_id: rec.p_id, line_id: rec.line_id, section: rec.section });
        emitBus('navigateTab', { tab: 'graph', p_id: rec.p_id });
      });

      el.querySelectorAll('[data-spot-lid]').forEach(sp => {
        sp.addEventListener('click', () => {
          this.selectLine(sp.getAttribute('data-spot-lid'), { switchScopeIfNeeded: true });
        });
      });
      el.querySelectorAll('[data-echo-lid]').forEach(ec => {
        ec.addEventListener('click', () => {
          this.selectLine(ec.getAttribute('data-echo-lid'), { switchScopeIfNeeded: true });
        });
      });

      const ta = el.querySelector('#ll-micro-ta');
      const updateDraft = () => {
        const val = ta.value;
        this._state.draftText = val;
        const newH = hash6(val);
        const changed = newH !== liveHash;
        el.querySelector('#ll-draft-hash-out').innerHTML = changed
          ? `New ID: <strong style="color:#fbbf24">${escHtml(idPrefix)}-${escHtml(newH)}</strong> <span style="color:var(--ll-muted)">(was ${escHtml(liveHash)})</span>`
          : `Hash unchanged: <span style="color:#4ade80">${escHtml(idPrefix)}-${escHtml(newH)}</span>`;
        const hyg = analyzeLineHygiene(val, rec.text, rec.voice_protected);
        const signW = hyg.wordDelta > 0 ? '+' : '';
        const signC = hyg.charDelta > 0 ? '+' : '';
        el.querySelector('#ll-draft-delta-out').textContent =
          `${hyg.words} words (${signW}${hyg.wordDelta}) · ${val.length} chars (${signC}${hyg.charDelta})`;
        el.querySelector('#ll-hygiene-out').innerHTML = hyg.checks
          .map(c => `<span class="ll-hyg ${c.level}">${escHtml(c.msg)}</span>`).join('');
      };
      ta.addEventListener('input', updateDraft);
      el.querySelector('#ll-reset-draft').addEventListener('click', () => {
        ta.value = rec.text;
        updateDraft();
      });
      updateDraft();
    },

    _barCard(label, val, max, color) {
      const pct = Math.max(0, Math.min(100, (val / max) * 100));
      return `
        <div class="ll-bar-card">
          <div class="ll-bar-lbl"><span>${escHtml(label)}</span><span class="ll-mono">${val}/${max}</span></div>
          <div class="ll-bar-track"><div class="ll-bar-fill" style="width:${pct.toFixed(1)}%;background:${color}"></div></div>
        </div>
      `;
    }
  };

  global.LineAnalysisView = LineAnalysisView;
})(typeof window !== 'undefined' ? window : globalThis);
