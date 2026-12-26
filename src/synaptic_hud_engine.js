/* ==========================================================================
   ANTI-PHILOSOPHY: Synaptic HUD Engine v1.0
   5 self-contained UX superpowers for reading and editing a 111k-word book:
     1. Studio Theme & Typography Lab (Alt+T) + Bionic Anchor Reading (Alt+B)
     2. Instant X-Ray Hover Preview Portal (320ms intent delay + output-only TTS)
     3. Pinned Argument Scratchpad & Split-Peek Compare 2 Drawer (Alt+P / Shift+Alt+P)
     4. Smooth Reading Ruler & Focus Dimmer (Alt+R)
     5. Live 2px Reading Telemetry Laser + Shortcut Matrix (Alt+/ or ?)

   Hard rules honored:
     - Zero microphone or speech-recognition APIs (output-only window.speechSynthesis)
     - Zero external network calls
     - Complete HTML escaping via esc()
     - Ultra-minimal persistent chrome (2px top laser only)
   ========================================================================== */
(function (root) {
  'use strict';

  if (root.__SYNAPTIC_HUD_LOADED__) return;
  root.__SYNAPTIC_HUD_LOADED__ = true;

  const PREFS_KEY = 'ap_v28_synaptic_prefs_v1';
  const PINS_KEY = 'ap_v28_synaptic_pins_v1';
  const VALID_THEMES = ['obsidian', 'parchment', 'midnight'];
  const VALID_GLOW = ['on', 'subtle', 'off'];
  const VALID_DISPLAY_FONTS = ['Fraunces', 'Newsreader'];
  const RULER_HEIGHTS = { narrow: 88, medium: 128, wide: 184 };

  const PID_RE = /\b(P\d{4}-[a-f0-9]{6})\b/i;
  const LID_RE = /\b(L\d{4}-[a-f0-9]{6})\b/i;

  const DEFAULT_PREFS = Object.freeze({
    theme: 'obsidian',
    fontScale: 1,
    lineHeight: 1.78,
    measure: 68,
    displayFont: 'Newsreader',
    glow: 'on',
    bionic: false,
    ruler: false,
    rulerSize: 'medium'
  });

  // Stopwords ignored when computing shared concepts between two pinned items
  const STOPWORDS = new Set([
    'about', 'above', 'after', 'again', 'against', 'always', 'among', 'because',
    'before', 'being', 'below', 'between', 'could', 'doing', 'during', 'every',
    'first', 'found', 'great', 'having', 'hence', 'however', 'inside', 'itself',
    'makes', 'making', 'never', 'other', 'others', 'outside', 'rather', 'should',
    'since', 'still', 'their', 'there', 'these', 'thing', 'things', 'think',
    'those', 'though', 'through', 'under', 'until', 'where', 'which', 'while',
    'within', 'without', 'would', 'years', 'human', 'world', 'point', 'sense',
    'system', 'state', 'level', 'power', 'right', 'wrong', 'given', 'based'
  ]);

  const SHORTCUT_GROUPS = [
    {
      title: 'Navigation & Modes',
      items: [
        { keys: ['W'], label: 'Toggle full-screen Work Mode reader' },
        { keys: ['1', '7'], join: '–', label: 'Switch Studio tabs (Graph through Dialectic)' },
        { keys: ['⌘K'], alt: 'Ctrl+K', label: 'Open Spotlight Search Palette' },
        { keys: ['Alt', '['], label: 'Navigate back in Studio history' },
        { keys: ['Alt', ']'], label: 'Navigate forward in Studio history' }
      ]
    },
    {
      title: 'Synaptic HUD & Reading',
      items: [
        { keys: ['Alt', 'T'], label: 'Theme & Typography Lab popover' },
        { keys: ['Alt', 'P'], label: 'Pinned Argument Scratchpad & Compare 2' },
        { keys: ['Shift', 'Alt', 'P'], label: 'Pin hovered or active paragraph / line' },
        { keys: ['Alt', 'B'], label: 'Toggle Bionic Anchor Reading (reversible)' },
        { keys: ['Alt', 'R'], label: 'Toggle smooth Reading Ruler & dimmer' },
        { keys: ['Alt', '/'], alt: '?', label: 'Open this Shortcut Matrix' }
      ]
    },
    {
      title: 'Diagnostics & Editorial',
      items: [
        { keys: ['Alt', 'Q'], label: 'Quick Queue / Command Dock focus' },
        { keys: ['Alt', 'E'], label: 'Open editorial command composer' },
        { keys: ['Alt', 'D'], label: 'Forensic Hash Slop Radar' },
        { keys: ['Alt', 'X'], label: 'Alien Intelligence Command Deck' },
        { keys: ['Esc'], label: 'Dismiss active portal, popover, or modal' }
      ]
    }
  ];

  // ------------------------------------------------------------------------
  // 1. UTILITIES
  // ------------------------------------------------------------------------
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clamp(num, min, max) {
    const n = Number(num);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function wordCountOf(text) {
    const s = String(text || '').trim();
    if (!s) return 0;
    return s.split(/\s+/).length;
  }

  function truncateExcerpt(text, maxLen) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    const slice = clean.slice(0, maxLen);
    const lastSpace = slice.lastIndexOf(' ');
    const cut = lastSpace > maxLen * 0.65 ? slice.slice(0, lastSpace) : slice;
    return cut.replace(/[,;:\s]+$/, '') + '…';
  }

  function cleanForSpeech(text) {
    return String(text || '')
      .replace(/\*\*/g, '')
      .replace(/__+/g, '')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/[\u2014\u2013]/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normPid(raw) {
    const m = String(raw || '').match(PID_RE);
    return m ? 'P' + m[1].slice(1).toLowerCase() : null;
  }

  function normLid(raw) {
    const m = String(raw || '').match(LID_RE);
    return m ? 'L' + m[1].slice(1).toLowerCase() : null;
  }

  function isEditableTarget(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    if (typeof el.closest === 'function' && el.closest('[contenteditable="true"], [contenteditable=""]')) return true;
    return false;
  }

  function notify(msg, tone) {
    if (root.StudioBus && typeof root.StudioBus.toast === 'function') {
      root.StudioBus.toast(msg, tone || 'mint');
    }
  }

  function copyText(text, successMsg) {
    const str = String(text || '');
    const done = () => notify(successMsg || 'Copied to clipboard', 'mint');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(str).then(done).catch(() => fallbackCopy(str, done));
    } else {
      fallbackCopy(str, done);
    }
  }

  function fallbackCopy(str, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      if (done) done();
    } catch (e) {
      notify('Clipboard copy unavailable', 'rose');
    }
  }

  // ------------------------------------------------------------------------
  // 2. DATA INDEXER (lazy, cache-invalidated when globals hydrate)
  // ------------------------------------------------------------------------
  const indexCache = {
    paraCount: -1,
    edgeCount: -1,
    modelCount: -1,
    byPid: new Map(),
    byLid: new Map(),
    downstream: new Map(),
    blastCache: new Map(),
    modelsByKey: new Map(),
    modelList: []
  };

  function getBookGraph() {
    return root.BOOK_GRAPH || root.__BOOK_GRAPH__ || null;
  }

  function getMentalModels() {
    const mm = root.MENTAL_MODELS || root.__MENTAL_MODELS__ || null;
    if (!mm) return [];
    if (Array.isArray(mm)) return mm;
    if (Array.isArray(mm.models)) return mm.models;
    if (Array.isArray(mm.items)) return mm.items;
    return [];
  }

  function ensureIndex(force) {
    const bg = getBookGraph();
    const paras = bg && Array.isArray(bg.paragraphs) ? bg.paragraphs : [];
    const edges = bg && Array.isArray(bg.edges) ? bg.edges : [];
    const models = getMentalModels();

    if (
      !force &&
      indexCache.paraCount === paras.length &&
      indexCache.edgeCount === edges.length &&
      indexCache.modelCount === models.length
    ) {
      return indexCache;
    }

    indexCache.paraCount = paras.length;
    indexCache.edgeCount = edges.length;
    indexCache.modelCount = models.length;
    indexCache.byPid.clear();
    indexCache.byLid.clear();
    indexCache.downstream.clear();
    indexCache.blastCache.clear();
    indexCache.modelsByKey.clear();
    indexCache.modelList = models.slice();

    const addDown = (fromId, toId) => {
      if (!fromId || !toId || fromId === toId) return;
      let set = indexCache.downstream.get(fromId);
      if (!set) {
        set = new Set();
        indexCache.downstream.set(fromId, set);
      }
      set.add(toId);
    };

    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      if (!p || !p.p_id) continue;
      indexCache.byPid.set(p.p_id, p);

      const lines = Array.isArray(p.lines) ? p.lines : [];
      for (let j = 0; j < lines.length; j++) {
        const ln = lines[j];
        if (ln && ln.line_id) {
          indexCache.byLid.set(ln.line_id, { line: ln, para: p, isKey: false, index: j });
        }
      }
      const keyLines = Array.isArray(p.key_lines) ? p.key_lines : [];
      for (let k = 0; k < keyLines.length; k++) {
        const kl = keyLines[k];
        if (!kl || !kl.line_id) continue;
        const existing = indexCache.byLid.get(kl.line_id);
        if (existing) {
          existing.isKey = true;
          existing.keyMeta = kl;
        } else {
          indexCache.byLid.set(kl.line_id, { line: kl, para: p, isKey: true, keyMeta: kl, index: -1 });
        }
      }

      const deps = Array.isArray(p.depends_on) ? p.depends_on : [];
      for (let d = 0; d < deps.length; d++) {
        addDown(deps[d], p.p_id);
      }
      const sets = Array.isArray(p.sets_up) ? p.sets_up : [];
      for (let s = 0; s < sets.length; s++) {
        addDown(p.p_id, sets[s]);
      }
    }

    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!e || !e.source || !e.target) continue;
      if (e.type === 'depends_on') {
        addDown(e.target, e.source);
      } else if (e.type === 'foreshadows') {
        addDown(e.source, e.target);
      }
    }

    for (let i = 0; i < models.length; i++) {
      const m = models[i];
      if (!m) continue;
      const term = String(m.term || m.name || m.title || '').trim();
      if (!term) continue;
      indexCache.modelsByKey.set(term.toLowerCase(), m);
      if (m.model_id) indexCache.modelsByKey.set(String(m.model_id).toLowerCase(), m);
      if (Array.isArray(m.aliases)) {
        for (let a = 0; a < m.aliases.length; a++) {
          const al = String(m.aliases[a] || '').trim().toLowerCase();
          if (al && !indexCache.modelsByKey.has(al)) indexCache.modelsByKey.set(al, m);
        }
      }
    }

    return indexCache;
  }

  function getParaText(p) {
    if (!p) return '';
    if (Array.isArray(p.lines) && p.lines.length) {
      return p.lines.map((l) => (l && l.text ? l.text : '')).filter(Boolean).join(' ');
    }
    return String(p.text || p.raw_text || p.content || '');
  }

  function getParaWordCount(p) {
    if (!p) return 0;
    if (Number.isFinite(Number(p.word_count)) && Number(p.word_count) > 0) return Number(p.word_count);
    return wordCountOf(getParaText(p));
  }

  function getParaConcepts(p) {
    if (!p) return [];
    const seen = new Set();
    const out = [];
    const addList = (arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        const c = String(arr[i] || '').trim();
        const k = c.toLowerCase();
        if (c && !seen.has(k)) {
          seen.add(k);
          out.push(c);
        }
      }
    };
    addList(p.concepts_introduced);
    addList(p.concepts_referenced);
    addList(p.concepts);
    return out;
  }

  function getBlastRadius(pid) {
    const idx = ensureIndex();
    if (!pid || !idx.byPid.has(pid)) return 0;
    const p = idx.byPid.get(pid);
    if (Number.isFinite(Number(p.blast_radius))) return Number(p.blast_radius);
    if (idx.blastCache.has(pid)) return idx.blastCache.get(pid);

    // 3-hop downstream blast count (aligned with para_xray_view.js)
    const seen = new Set([pid]);
    let frontier = [pid];
    let total = 0;
    for (let h = 1; h <= 3; h++) {
      const next = [];
      for (let i = 0; i < frontier.length; i++) {
        const neighbors = idx.downstream.get(frontier[i]);
        if (!neighbors) continue;
        neighbors.forEach((nId) => {
          if (!seen.has(nId)) {
            seen.add(nId);
            total++;
            if (idx.byPid.has(nId)) next.push(nId);
          }
        });
      }
      frontier = next;
    }
    idx.blastCache.set(pid, total);
    return total;
  }

  function resolveRecord(kind, id) {
    const idx = ensureIndex();
    if (!id) return null;
    if (kind === 'line' || (!kind && normLid(id))) {
      const lid = normLid(id) || id;
      const entry = idx.byLid.get(lid);
      if (entry && entry.para) {
        const p = entry.para;
        const text = String((entry.line && entry.line.text) || '');
        return {
          kind: 'line',
          id: lid,
          p_id: p.p_id,
          section: p.section || 'SEC',
          sectionTitle: p.section_title || '',
          voiceLocked: Boolean(p.voice_protected),
          rank: Number.isFinite(Number(p.load_bearing_rank)) ? Number(p.load_bearing_rank) : 0,
          blast: getBlastRadius(p.p_id),
          words: wordCountOf(text),
          role: p.role || 'line',
          text: text,
          concepts: getParaConcepts(p),
          isKey: Boolean(entry.isKey)
        };
      }
    }
    if (kind === 'para' || (!kind && normPid(id))) {
      const pid = normPid(id) || id;
      const p = idx.byPid.get(pid);
      if (p) {
        const text = getParaText(p);
        return {
          kind: 'para',
          id: p.p_id,
          p_id: p.p_id,
          section: p.section || 'SEC',
          sectionTitle: p.section_title || '',
          voiceLocked: Boolean(p.voice_protected),
          rank: Number.isFinite(Number(p.load_bearing_rank)) ? Number(p.load_bearing_rank) : 0,
          blast: getBlastRadius(p.p_id),
          words: getParaWordCount(p),
          role: p.role || 'prose',
          text: text,
          concepts: getParaConcepts(p)
        };
      }
    }
    const key = String(id).trim().toLowerCase();
    const m = idx.modelsByKey.get(key);
    if (m) {
      const term = String(m.term || m.name || m.title || id);
      const def = String(m.crisp_definition || m.cheat_sheet_definition || m.book_definition || m.summary || '');
      return {
        kind: 'model',
        id: term,
        p_id: m.defining_p_id || '',
        section: m.defining_section || 'MODEL',
        sectionTitle: '',
        voiceLocked: false,
        rank: 0,
        blast: Array.isArray(m.appearances) ? m.appearances.length : 0,
        words: wordCountOf(def),
        role: 'mental model',
        text: def,
        concepts: Array.isArray(m.contrasts) ? m.contrasts.map((c) => (typeof c === 'string' ? c : (c && c.term) || '')).filter(Boolean) : []
      };
    }
    return null;
  }

  // ------------------------------------------------------------------------
  // 3. STATE & PERSISTENCE
  // ------------------------------------------------------------------------
  function sanitizePrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      theme: VALID_THEMES.includes(src.theme) ? src.theme : DEFAULT_PREFS.theme,
      fontScale: clamp(src.fontScale != null ? src.fontScale : DEFAULT_PREFS.fontScale, 0.85, 1.38),
      lineHeight: clamp(src.lineHeight != null ? src.lineHeight : DEFAULT_PREFS.lineHeight, 1.45, 2.15),
      measure: Math.round(clamp(src.measure != null ? src.measure : DEFAULT_PREFS.measure, 52, 86)),
      displayFont: VALID_DISPLAY_FONTS.includes(src.displayFont) ? src.displayFont : DEFAULT_PREFS.displayFont,
      glow: VALID_GLOW.includes(src.glow) ? src.glow : DEFAULT_PREFS.glow,
      bionic: Boolean(src.bionic),
      ruler: Boolean(src.ruler),
      rulerSize: RULER_HEIGHTS[src.rulerSize] ? src.rulerSize : DEFAULT_PREFS.rulerSize
    };
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return sanitizePrefs(DEFAULT_PREFS);
      return sanitizePrefs(JSON.parse(raw));
    } catch (e) {
      return sanitizePrefs(DEFAULT_PREFS);
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
    } catch (e) {
      // storage full or restricted
    }
  }

  function loadPins() {
    try {
      const raw = localStorage.getItem(PINS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((x) => x && x.id).slice(0, 120) : [];
    } catch (e) {
      return [];
    }
  }

  function savePins() {
    try {
      localStorage.setItem(PINS_KEY, JSON.stringify(state.pins));
    } catch (e) {
      // ignore quota failures
    }
  }

  const state = {
    prefs: loadPrefs(),
    pins: loadPins(),
    compareMode: false,
    compareIds: [],
    clearArmed: false,
    clearTimer: null,
    activeContext: { kind: null, id: null, p_id: null },
    hoveredTarget: { kind: null, id: null, p_id: null },
    portal: {
      el: null,
      showTimer: null,
      hideTimer: null,
      currentKey: null,
      currentRec: null,
      pointerX: 0,
      pointerY: 0,
      targetEl: null,
      speakingKey: null
    },
    ruler: {
      el: null,
      bandEl: null,
      rafId: 0,
      targetY: 260,
      currentY: 260,
      active: false
    },
    laser: {
      el: null,
      fillEl: null,
      rafId: 0,
      pendingRatio: 0,
      activeScroller: null
    },
    bionic: {
      observer: null,
      timer: null,
      applying: false
    },
    ui: {
      themeEl: null,
      pinsEl: null,
      shortcutsEl: null,
      themeOpen: false,
      themeOpenedAt: 0,
      pinsOpen: false,
      shortcutsOpen: false
    }
  };

  // ------------------------------------------------------------------------
  // 4. STYLES (theme-aware frosted glass using Atelier Lux CSS variables)
  // ------------------------------------------------------------------------
  function injectStyles() {
    if (document.getElementById('synaptic-hud-styles')) return;
    const style = document.createElement('style');
    style.id = 'synaptic-hud-styles';
    style.textContent = `
      /* Ambient Glow Modes */
      html[data-hud-glow="subtle"] {
        --glow-1: rgba(212, 175, 106, 0.032) !important;
        --glow-2: rgba(224, 122, 95, 0.02) !important;
        --glow-3: rgba(120, 100, 70, 0.015) !important;
      }
      html[data-hud-glow="off"] {
        --glow-1: transparent !important;
        --glow-2: transparent !important;
        --glow-3: transparent !important;
      }
      html[data-theme="parchment"][data-hud-glow="subtle"] {
        --glow-1: rgba(154, 107, 47, 0.035) !important;
        --glow-2: rgba(180, 83, 60, 0.018) !important;
        --glow-3: rgba(255, 252, 244, 0.25) !important;
      }

      /* Live reader typography sync */
      .mr-column { max-width: var(--reader-measure, 68ch); }
      .mr-para, .pxr-prose-line, .wm-para-body, .wm-line-text {
        line-height: var(--reader-line-height, 1.78);
      }

      /* Bionic Anchor Reading spans (completely reversible) */
      .syn-ba {
        font-weight: 700;
        color: var(--ink-primary, #f5f1e8);
      }
      html[data-theme="parchment"] .syn-ba { color: #14110e; }

      /* 2px Top Telemetry Progress Laser */
      #syn-progress-laser {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 2px;
        z-index: 100010;
        pointer-events: none;
        background: transparent;
      }
      #syn-progress-laser .syn-laser-fill {
        width: 100%;
        height: 100%;
        transform-origin: left center;
        transform: scaleX(0);
        background: linear-gradient(90deg, var(--accent-gold, #d4af6a) 0%, var(--accent-cyan, #67c5e8) 100%);
        box-shadow: 0 0 10px rgba(103, 197, 232, 0.45), 0 0 4px rgba(212, 175, 106, 0.55);
        transition: transform 80ms linear;
        will-change: transform;
      }

      /* Smooth Reading Ruler & Focus Dimmer */
      #syn-reading-ruler {
        position: fixed;
        inset: 0;
        z-index: 100005;
        pointer-events: none;
        display: none;
        --syn-ry: 260px;
        --syn-rh: 128px;
      }
      #syn-reading-ruler.is-active { display: block; }
      #syn-reading-ruler .syn-ruler-top {
        position: fixed;
        left: 0;
        right: 0;
        top: 0;
        height: max(0px, calc(var(--syn-ry) - var(--syn-rh) * 0.5));
        background: rgba(6, 7, 10, 0.46);
        backdrop-filter: saturate(0.86);
        border-bottom: 1px solid rgba(212, 175, 106, 0.28);
        box-shadow: 0 1px 12px rgba(212, 175, 106, 0.14);
      }
      #syn-reading-ruler .syn-ruler-bottom {
        position: fixed;
        left: 0;
        right: 0;
        top: calc(var(--syn-ry) + var(--syn-rh) * 0.5);
        bottom: 0;
        background: rgba(6, 7, 10, 0.46);
        backdrop-filter: saturate(0.86);
        border-top: 1px solid rgba(103, 197, 232, 0.24);
        box-shadow: 0 -1px 12px rgba(103, 197, 232, 0.12);
      }
      html[data-theme="parchment"] #syn-reading-ruler .syn-ruler-top,
      html[data-theme="parchment"] #syn-reading-ruler .syn-ruler-bottom {
        background: rgba(34, 27, 18, 0.19);
        border-color: rgba(138, 92, 34, 0.28);
      }
      html[data-theme="midnight"] #syn-reading-ruler .syn-ruler-top,
      html[data-theme="midnight"] #syn-reading-ruler .syn-ruler-bottom {
        background: rgba(3, 8, 22, 0.5);
      }

      /* Shared frosted-glass surface base */
      .syn-hud-surface {
        color: var(--ink-primary, #f5f1e8);
        font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
        background: var(--bg-panel-elevated, rgba(20, 20, 26, 0.92));
        border: 1px solid var(--border-strong, rgba(212, 175, 106, 0.32));
        backdrop-filter: blur(20px) saturate(1.25);
        -webkit-backdrop-filter: blur(20px) saturate(1.25);
        box-shadow: 0 24px 68px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.08);
        box-sizing: border-box;
      }
      .syn-hud-surface *, .syn-hud-surface *::before, .syn-hud-surface *::after {
        box-sizing: border-box;
      }
      html[data-theme="parchment"] .syn-hud-surface {
        background: rgba(248, 243, 233, 0.96);
        box-shadow: 0 22px 58px rgba(28, 25, 23, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.8);
      }
      html[data-theme="midnight"] .syn-hud-surface {
        background: rgba(12, 20, 38, 0.94);
      }

      /* Shared badges & buttons */
      .syn-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: 999px;
        font-family: var(--font-mono, monospace);
        font-size: 10px;
        font-weight: 600;
        letter-spacing: 0.04em;
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.2));
        color: var(--ink-secondary, #a8a29e);
        background: var(--bg-card, rgba(255, 255, 255, 0.04));
        white-space: nowrap;
      }
      .syn-badge.is-gold { color: var(--accent-gold, #d4af6a); border-color: rgba(212, 175, 106, 0.42); background: rgba(212, 175, 106, 0.12); }
      .syn-badge.is-cyan { color: var(--accent-cyan, #67c5e8); border-color: rgba(103, 197, 232, 0.38); background: rgba(103, 197, 232, 0.11); }
      .syn-badge.is-mint { color: var(--accent-mint, #52c79a); border-color: rgba(82, 199, 154, 0.38); background: rgba(82, 199, 154, 0.11); }
      .syn-badge.is-rose { color: var(--accent-rose, #e07a5f); border-color: rgba(224, 122, 95, 0.42); background: rgba(224, 122, 95, 0.12); }

      .syn-btn {
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        padding: 5px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.22));
        background: var(--bg-card, rgba(255, 255, 255, 0.04));
        color: var(--ink-primary, #f5f1e8);
        font-family: var(--font-sans, sans-serif);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: transform 110ms ease, border-color 140ms ease, background 140ms ease, color 140ms ease;
        white-space: nowrap;
      }
      .syn-btn:hover {
        border-color: var(--border-strong, rgba(212, 175, 106, 0.5));
        background: rgba(212, 175, 106, 0.12);
      }
      .syn-btn:active { transform: scale(0.97); }
      .syn-btn.is-gold {
        border-color: rgba(212, 175, 106, 0.45);
        background: rgba(212, 175, 106, 0.14);
        color: var(--accent-gold, #d4af6a);
      }
      .syn-btn.is-cyan {
        border-color: rgba(103, 197, 232, 0.4);
        background: rgba(103, 197, 232, 0.12);
        color: var(--accent-cyan, #67c5e8);
      }
      .syn-btn.is-mint {
        border-color: rgba(82, 199, 154, 0.42);
        background: rgba(82, 199, 154, 0.13);
        color: var(--accent-mint, #52c79a);
      }
      .syn-btn.is-rose {
        border-color: rgba(224, 122, 95, 0.45);
        background: rgba(224, 122, 95, 0.14);
        color: var(--accent-rose, #e07a5f);
      }
      .syn-btn.is-icon {
        width: 26px;
        height: 26px;
        padding: 0;
        font-size: 13px;
        border-radius: 7px;
      }
      .syn-btn[disabled] { opacity: 0.42; cursor: not-allowed; pointer-events: none; }

      /* 1. Theme & Typography Lab Popover */
      #syn-theme-popover {
        position: fixed;
        top: 62px;
        right: 16px;
        width: min(352px, calc(100vw - 24px));
        max-height: calc(100vh - 80px);
        overflow-y: auto;
        z-index: 100030;
        border-radius: 16px;
        padding: 15px 16px 14px;
        display: none;
        animation: synPopIn 170ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      #syn-theme-popover.is-open { display: block; }
      @keyframes synPopIn {
        from { opacity: 0; transform: translateY(-8px) scale(0.975); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .syn-pop-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 12px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.16));
      }
      .syn-pop-title {
        font-family: var(--font-display, Georgia, serif);
        font-size: 19px;
        font-weight: 600;
        letter-spacing: -0.01em;
        margin: 0;
        line-height: 1.1;
      }
      .syn-pop-sub {
        font-family: var(--font-mono, monospace);
        font-size: 10px;
        color: var(--ink-muted, #706b65);
        letter-spacing: 0.06em;
        text-transform: uppercase;
        margin-top: 2px;
      }
      .syn-ctrl { margin-bottom: 12px; }
      .syn-ctrl-label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--ink-secondary, #a8a29e);
        margin-bottom: 6px;
      }
      .syn-ctrl-val {
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        color: var(--accent-gold, #d4af6a);
        text-transform: none;
      }
      .syn-seg {
        display: grid;
        gap: 6px;
      }
      .syn-seg.cols-3 { grid-template-columns: repeat(3, 1fr); }
      .syn-seg.cols-2 { grid-template-columns: repeat(2, 1fr); }
      .syn-seg-btn {
        appearance: none;
        padding: 7px 6px;
        border-radius: 9px;
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.2));
        background: var(--bg-card, rgba(255, 255, 255, 0.03));
        color: var(--ink-secondary, #a8a29e);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 140ms ease;
        text-align: center;
      }
      .syn-seg-btn:hover { color: var(--ink-primary, #f5f1e8); border-color: var(--border-strong, rgba(212, 175, 106, 0.42)); }
      .syn-seg-btn.is-active {
        color: var(--accent-gold, #d4af6a);
        border-color: var(--accent-gold, #d4af6a);
        background: rgba(212, 175, 106, 0.14);
        box-shadow: inset 0 0 0 1px rgba(212, 175, 106, 0.16);
      }
      .syn-theme-swatch {
        display: inline-block;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        margin-right: 5px;
        vertical-align: -1px;
        border: 1px solid rgba(255, 255, 255, 0.25);
      }
      .syn-range {
        width: 100%;
        height: 5px;
        border-radius: 999px;
        appearance: none;
        background: rgba(148, 163, 184, 0.24);
        outline: none;
        cursor: pointer;
      }
      .syn-range::-webkit-slider-thumb {
        appearance: none;
        width: 15px;
        height: 15px;
        border-radius: 50%;
        background: var(--accent-gold, #d4af6a);
        border: 2px solid var(--bg-panel-elevated, #121218);
        box-shadow: 0 0 0 2px rgba(212, 175, 106, 0.24);
      }
      .syn-range::-moz-range-thumb {
        width: 15px;
        height: 15px;
        border-radius: 50%;
        background: var(--accent-gold, #d4af6a);
        border: 2px solid var(--bg-panel-elevated, #121218);
      }
      .syn-toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 10px;
        background: var(--bg-card, rgba(255, 255, 255, 0.03));
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.16));
        margin-bottom: 8px;
      }
      .syn-toggle-title { font-size: 12px; font-weight: 600; color: var(--ink-primary, #f5f1e8); }
      .syn-toggle-sub { font-size: 10.5px; color: var(--ink-muted, #706b65); margin-top: 1px; }
      .syn-switch {
        position: relative;
        width: 36px;
        height: 20px;
        border-radius: 999px;
        border: 1px solid var(--border-strong, rgba(212, 175, 106, 0.34));
        background: rgba(148, 163, 184, 0.18);
        cursor: pointer;
        flex-shrink: 0;
        padding: 0;
        transition: background 160ms ease, border-color 160ms ease;
      }
      .syn-switch::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--ink-secondary, #a8a29e);
        transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background 160ms ease;
      }
      .syn-switch.is-on {
        background: rgba(212, 175, 106, 0.28);
        border-color: var(--accent-gold, #d4af6a);
      }
      .syn-switch.is-on::after {
        transform: translateX(16px);
        background: var(--accent-gold, #d4af6a);
      }
      .syn-pop-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.14));
      }

      /* 2. Instant X-Ray Hover Preview Portal */
      #syn-hover-portal {
        position: fixed;
        top: 0;
        left: 0;
        width: min(410px, calc(100vw - 24px));
        z-index: 100020;
        border-radius: 14px;
        padding: 12px 13px 11px;
        display: none;
        opacity: 0;
        transform: translateY(4px) scale(0.985);
        transition: opacity 150ms ease, transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
        pointer-events: auto;
      }
      #syn-hover-portal.is-visible {
        display: block;
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .syn-portal-top {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px;
        margin-bottom: 8px;
      }
      .syn-portal-metrics {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        color: var(--ink-secondary, #a8a29e);
        margin-bottom: 8px;
        padding-bottom: 7px;
        border-bottom: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.14));
      }
      .syn-portal-metrics strong { color: var(--ink-primary, #f5f1e8); font-weight: 700; }
      .syn-portal-excerpt {
        font-family: var(--font-serif, Georgia, serif);
        font-size: 13.5px;
        line-height: 1.56;
        color: var(--ink-prose, #e9e3d5);
        margin: 0 0 10px;
        max-height: 165px;
        overflow-y: auto;
      }
      .syn-portal-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      /* 3. Pinned Argument Scratchpad & Compare 2 Drawer */
      #syn-pins-drawer {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        width: min(460px, 95vw);
        z-index: 100040;
        border-left: 1px solid var(--border-strong, rgba(212, 175, 106, 0.32));
        border-top: none;
        border-right: none;
        border-bottom: none;
        display: flex;
        flex-direction: column;
        transform: translateX(104%);
        transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), width 200ms ease;
      }
      #syn-pins-drawer.is-open { transform: translateX(0); }
      #syn-pins-drawer.is-compare { width: min(790px, 96vw); }
      .syn-drawer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 14px 16px 12px;
        border-bottom: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.16));
      }
      .syn-drawer-toolbar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        padding: 10px 16px;
        border-bottom: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.12));
      }
      .syn-pin-form {
        display: flex;
        gap: 6px;
        padding: 9px 16px;
        border-bottom: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.12));
      }
      .syn-input {
        flex: 1;
        min-width: 0;
        padding: 6px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.24));
        background: var(--bg-card, rgba(0, 0, 0, 0.22));
        color: var(--ink-primary, #f5f1e8);
        font-family: var(--font-mono, monospace);
        font-size: 11.5px;
        outline: none;
      }
      .syn-input:focus { border-color: var(--accent-gold, #d4af6a); }
      .syn-drawer-body {
        flex: 1;
        overflow-y: auto;
        padding: 12px 16px 24px;
      }
      .syn-pin-card {
        border-radius: 12px;
        padding: 11px 12px;
        margin-bottom: 10px;
        background: var(--bg-card, rgba(255, 255, 255, 0.035));
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.18));
        transition: border-color 140ms ease;
      }
      .syn-pin-card.is-selected {
        border-color: var(--accent-cyan, #67c5e8);
        box-shadow: inset 0 0 0 1px rgba(103, 197, 232, 0.22);
      }
      .syn-pin-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-bottom: 6px;
      }
      .syn-pin-meta {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 5px;
        min-width: 0;
      }
      .syn-pin-prose {
        font-family: var(--font-serif, Georgia, serif);
        font-size: 13px;
        line-height: 1.54;
        color: var(--ink-prose, #e9e3d5);
        margin: 0 0 9px;
      }
      .syn-pin-actions {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px;
      }
      .syn-pin-btn-row { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
      .syn-empty {
        text-align: center;
        padding: 36px 20px;
        color: var(--ink-secondary, #a8a29e);
        font-size: 13px;
        line-height: 1.6;
      }
      .syn-cmp-telemetry {
        border-radius: 12px;
        padding: 11px 13px;
        margin-bottom: 12px;
        background: var(--bg-card, rgba(255, 255, 255, 0.035));
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.2));
      }
      .syn-cmp-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 9px;
      }
      .syn-cmp-kpi {
        padding: 6px 8px;
        border-radius: 8px;
        background: rgba(148, 163, 184, 0.08);
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
      }
      .syn-cmp-kpi-k { color: var(--ink-muted, #706b65); text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.05em; }
      .syn-cmp-kpi-v { color: var(--ink-primary, #f5f1e8); font-weight: 700; margin-top: 2px; }
      .syn-cmp-cols {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      @media (max-width: 680px) {
        .syn-cmp-cols { grid-template-columns: 1fr; }
        .syn-cmp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      .syn-cmp-pane {
        border-radius: 12px;
        padding: 12px 13px;
        background: var(--bg-card, rgba(255, 255, 255, 0.03));
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.2));
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .syn-select {
        width: 100%;
        padding: 6px 8px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.26));
        background: var(--bg-panel-elevated, #15151b);
        color: var(--ink-primary, #f5f1e8);
        font-family: var(--font-mono, monospace);
        font-size: 11px;
      }
      .syn-cmp-prose {
        font-family: var(--font-serif, Georgia, serif);
        font-size: 13.5px;
        line-height: 1.66;
        color: var(--ink-prose, #e9e3d5);
        white-space: pre-wrap;
        max-height: 58vh;
        overflow-y: auto;
        margin: 0;
      }
      .syn-chip-row { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }

      /* 5. Shortcut Matrix Modal */
      #syn-shortcuts-backdrop {
        position: fixed;
        inset: 0;
        z-index: 100050;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(5, 6, 9, 0.64);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
      }
      #syn-shortcuts-backdrop.is-open { display: flex; }
      #syn-shortcuts-modal {
        width: min(760px, 100%);
        max-height: min(84vh, 720px);
        overflow-y: auto;
        border-radius: 18px;
        padding: 20px 22px 16px;
        animation: synPopIn 180ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .syn-sc-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 14px;
        margin-top: 12px;
      }
      @media (max-width: 720px) {
        .syn-sc-grid { grid-template-columns: 1fr; }
      }
      .syn-sc-group {
        border-radius: 12px;
        padding: 12px 13px;
        background: var(--bg-card, rgba(255, 255, 255, 0.03));
        border: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.16));
      }
      .syn-sc-group-title {
        font-family: var(--font-mono, monospace);
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--accent-gold, #d4af6a);
        margin: 0 0 10px;
      }
      .syn-sc-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 0;
        border-bottom: 1px solid rgba(148, 163, 184, 0.1);
        font-size: 11.5px;
      }
      .syn-sc-row:last-child { border-bottom: none; padding-bottom: 0; }
      .syn-sc-desc { color: var(--ink-prose, #e9e3d5); line-height: 1.3; }
      .syn-kbd-wrap { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
      .syn-kbd {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 21px;
        height: 20px;
        padding: 0 5px;
        border-radius: 5px;
        border: 1px solid var(--border-strong, rgba(212, 175, 106, 0.32));
        background: rgba(148, 163, 184, 0.12);
        color: var(--ink-primary, #f5f1e8);
        font-family: var(--font-mono, monospace);
        font-size: 10px;
        font-weight: 700;
        box-shadow: 0 1px 0 rgba(0, 0, 0, 0.35);
      }
      .syn-sc-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 14px;
        padding-top: 11px;
        border-top: 1px solid var(--border-subtle, rgba(212, 175, 106, 0.14));
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        color: var(--ink-muted, #706b65);
      }
    `;
    document.head.appendChild(style);
  }

  // ------------------------------------------------------------------------
  // 5. SUPERPOWER 1: THEME, TYPOGRAPHY & BIONIC ANCHOR ENGINE
  // ------------------------------------------------------------------------
  function applyPrefsToDom() {
    const p = state.prefs;
    const html = document.documentElement;
    html.setAttribute('data-theme', p.theme);
    html.setAttribute('data-hud-glow', p.glow);
    html.style.setProperty('--reader-font-scale', String(p.fontScale));
    html.style.setProperty('--reader-line-height', String(p.lineHeight));
    html.style.setProperty('--reader-measure', p.measure + 'ch');

    if (p.displayFont === 'Fraunces') {
      html.style.setProperty('--font-display', '"Fraunces", "Newsreader", "Iowan Old Style", Georgia, serif');
    } else {
      html.style.setProperty('--font-display', '"Newsreader", "Iowan Old Style", "Palatino Linotype", Georgia, serif');
    }

    if (p.bionic) {
      enableBionic();
    } else {
      disableBionic();
    }

    if (p.ruler) {
      enableRuler();
    } else {
      disableRuler();
    }

    if (state.ui.themeOpen) renderThemePopover();
  }

  // Bionic Anchor Reading: strictly reversible text-node wrappers
  const BIONIC_SCOPES = '.mr-para-text, .mr-para, .wm-para-text, .wm-para-body, .wm-line-text, .pxr-prose-line, .pxr-prose-stage, .ll-detail-text, [data-hud-bionic-scope]';
  const BIONIC_SKIP_SEL = 'script, style, noscript, input, textarea, select, button, code, pre, kbd, svg, .syn-bionic, .syn-hud-surface, .mr-actions, .mr-pid, .wm-hash, .wm-chip, .wm-pid, .wm-meta, .pxr-badge, .pxr-actions, .ll-mono, .mr-sec-btn';

  function shouldSkipTextNode(node) {
    if (!node || !node.parentElement) return true;
    const val = node.nodeValue;
    if (!val || val.trim().length < 2) return true;
    if (node.parentElement.closest(BIONIC_SKIP_SEL)) return true;
    return false;
  }

  function buildBionicSpan(origText) {
    const span = document.createElement('span');
    span.className = 'syn-bionic';
    span.setAttribute('data-syn-bionic', '1');
    span.setAttribute('data-syn-orig', origText);

    const frag = document.createDocumentFragment();
    const tokenRe = /([A-Za-z\u00C0-\u024F]{2,}|[^A-Za-z\u00C0-\u024F]+)/g;
    let match;
    let hasBold = false;
    while ((match = tokenRe.exec(origText)) !== null) {
      const tok = match[0];
      const idx = match.index;
      // Preserve paragraph/line hashes untouched (e.g. P0417-ec02b6, L0012-abcd12)
      const prevChar = idx > 0 ? origText[idx - 1] : '';
      const nextChar = idx + tok.length < origText.length ? origText[idx + tok.length] : '';
      const isHashWord = (prevChar === '-' || nextChar === '-' || /^[PL]\d/i.test(tok)) && /^[0-9A-Fa-fPL]+$/.test(tok);

      if (/^[A-Za-z\u00C0-\u024F]{2,}$/.test(tok) && !isHashWord) {
        const anchorLen = Math.max(1, Math.ceil(tok.length * 0.4));
        const b = document.createElement('b');
        b.className = 'syn-ba';
        b.textContent = tok.slice(0, anchorLen);
        frag.appendChild(b);
        if (anchorLen < tok.length) {
          frag.appendChild(document.createTextNode(tok.slice(anchorLen)));
        }
        hasBold = true;
      } else {
        frag.appendChild(document.createTextNode(tok));
      }
    }
    if (!hasBold) return null;
    span.appendChild(frag);
    return span;
  }

  function applyBionicPass(rootEl) {
    if (state.bionic.applying || !state.prefs.bionic) return;
    state.bionic.applying = true;
    try {
      const scopeRoot = rootEl || document;
      const containers = scopeRoot.querySelectorAll ? scopeRoot.querySelectorAll(BIONIC_SCOPES) : [];
      const seenContainers = new Set();

      for (let i = 0; i < containers.length; i++) {
        const el = containers[i];
        if (!el || seenContainers.has(el) || el.closest('.syn-hud-surface')) continue;
        // Skip outer scope if inner matching scope exists to keep work minimal
        seenContainers.add(el);

        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        const targets = [];
        let n;
        while ((n = walker.nextNode())) {
          if (!shouldSkipTextNode(n)) targets.push(n);
        }
        for (let j = 0; j < targets.length; j++) {
          const textNode = targets[j];
          if (!textNode.parentNode) continue;
          const span = buildBionicSpan(textNode.nodeValue);
          if (span) textNode.parentNode.replaceChild(span, textNode);
        }
      }
    } finally {
      state.bionic.applying = false;
    }
  }

  function disableBionic() {
    if (state.bionic.observer) {
      state.bionic.observer.disconnect();
      state.bionic.observer = null;
    }
    if (state.bionic.timer) {
      clearTimeout(state.bionic.timer);
      state.bionic.timer = null;
    }
    const wrappers = document.querySelectorAll('span.syn-bionic[data-syn-bionic="1"]');
    const parents = new Set();
    for (let i = 0; i < wrappers.length; i++) {
      const sp = wrappers[i];
      const orig = sp.getAttribute('data-syn-orig');
      const p = sp.parentNode;
      if (p && orig != null) {
        p.replaceChild(document.createTextNode(orig), sp);
        parents.add(p);
      }
    }
    parents.forEach((p) => {
      try { p.normalize(); } catch (e) {}
    });
  }

  function enableBionic() {
    applyBionicPass(document);
    if (state.bionic.observer || typeof MutationObserver !== 'function') return;
    state.bionic.observer = new MutationObserver(() => {
      if (state.bionic.applying || !state.prefs.bionic) return;
      if (state.bionic.timer) clearTimeout(state.bionic.timer);
      state.bionic.timer = setTimeout(() => applyBionicPass(document), 140);
    });
    if (document.body) {
      state.bionic.observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  function ensureThemePopover() {
    if (state.ui.themeEl) return state.ui.themeEl;
    const el = document.createElement('div');
    el.id = 'syn-theme-popover';
    el.className = 'syn-hud-surface';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Studio Theme & Typography Lab');
    document.body.appendChild(el);
    state.ui.themeEl = el;
    el.addEventListener('input', handleThemeInput);
    el.addEventListener('click', handleThemeClick);
    return el;
  }

  function renderThemePopover() {
    const el = ensureThemePopover();
    const p = state.prefs;
    el.innerHTML = `
      <div class="syn-pop-head">
        <div>
          <h3 class="syn-pop-title">Theme &amp; Typography Lab</h3>
          <div class="syn-pop-sub">Alt+T · Persisted locally</div>
        </div>
        <button type="button" class="syn-btn is-icon" data-syn-t-close title="Close (Esc)">×</button>
      </div>

      <div class="syn-ctrl">
        <div class="syn-ctrl-label"><span>Theme</span><span class="syn-ctrl-val">${esc(p.theme)}</span></div>
        <div class="syn-seg cols-3">
          <button type="button" class="syn-seg-btn ${p.theme === 'obsidian' ? 'is-active' : ''}" data-syn-theme="obsidian">
            <span class="syn-theme-swatch" style="background:#09090b;border-color:#d4af6a;"></span>Obsidian
          </button>
          <button type="button" class="syn-seg-btn ${p.theme === 'parchment' ? 'is-active' : ''}" data-syn-theme="parchment">
            <span class="syn-theme-swatch" style="background:#f6f1e7;border-color:#8a5c22;"></span>Parchment
          </button>
          <button type="button" class="syn-seg-btn ${p.theme === 'midnight' ? 'is-active' : ''}" data-syn-theme="midnight">
            <span class="syn-theme-swatch" style="background:#0c1426;border-color:#67c5e8;"></span>Midnight
          </button>
        </div>
      </div>

      <div class="syn-ctrl">
        <div class="syn-ctrl-label"><span>Font Scale</span><span class="syn-ctrl-val" data-syn-val-scale>${p.fontScale.toFixed(2)}×</span></div>
        <input class="syn-range" type="range" min="0.85" max="1.38" step="0.01" value="${p.fontScale}" data-syn-range="fontScale">
      </div>

      <div class="syn-ctrl">
        <div class="syn-ctrl-label"><span>Line Height</span><span class="syn-ctrl-val" data-syn-val-lh>${p.lineHeight.toFixed(2)}</span></div>
        <input class="syn-range" type="range" min="1.45" max="2.15" step="0.01" value="${p.lineHeight}" data-syn-range="lineHeight">
      </div>

      <div class="syn-ctrl">
        <div class="syn-ctrl-label"><span>Reading Measure</span><span class="syn-ctrl-val" data-syn-val-measure>${p.measure}ch</span></div>
        <input class="syn-range" type="range" min="52" max="86" step="1" value="${p.measure}" data-syn-range="measure">
      </div>

      <div class="syn-ctrl">
        <div class="syn-ctrl-label"><span>Display Heading Font</span><span class="syn-ctrl-val">${esc(p.displayFont)}</span></div>
        <div class="syn-seg cols-2">
          <button type="button" class="syn-seg-btn ${p.displayFont === 'Fraunces' ? 'is-active' : ''}" data-syn-font="Fraunces" style="font-family:'Fraunces',Georgia,serif;">Fraunces</button>
          <button type="button" class="syn-seg-btn ${p.displayFont === 'Newsreader' ? 'is-active' : ''}" data-syn-font="Newsreader" style="font-family:'Newsreader',Georgia,serif;">Newsreader</button>
        </div>
      </div>

      <div class="syn-ctrl">
        <div class="syn-ctrl-label"><span>Ambient Glow</span><span class="syn-ctrl-val">${esc(p.glow)}</span></div>
        <div class="syn-seg cols-3">
          <button type="button" class="syn-seg-btn ${p.glow === 'on' ? 'is-active' : ''}" data-syn-glow="on">On</button>
          <button type="button" class="syn-seg-btn ${p.glow === 'subtle' ? 'is-active' : ''}" data-syn-glow="subtle">Subtle</button>
          <button type="button" class="syn-seg-btn ${p.glow === 'off' ? 'is-active' : ''}" data-syn-glow="off">Off</button>
        </div>
      </div>

      <div class="syn-toggle-row">
        <div>
          <div class="syn-toggle-title">Bionic Anchor Reading</div>
          <div class="syn-toggle-sub">Bolds word heads (reversible) · Alt+B</div>
        </div>
        <button type="button" class="syn-switch ${p.bionic ? 'is-on' : ''}" data-syn-toggle="bionic" aria-pressed="${p.bionic}"></button>
      </div>

      <div class="syn-toggle-row" style="margin-bottom:6px;">
        <div>
          <div class="syn-toggle-title">Smooth Reading Ruler</div>
          <div class="syn-toggle-sub">Horizontal focus band · Alt+R</div>
        </div>
        <button type="button" class="syn-switch ${p.ruler ? 'is-on' : ''}" data-syn-toggle="ruler" aria-pressed="${p.ruler}"></button>
      </div>

      ${p.ruler ? `
      <div class="syn-ctrl" style="margin-top:6px;">
        <div class="syn-ctrl-label"><span>Ruler Band Height</span><span class="syn-ctrl-val">${RULER_HEIGHTS[p.rulerSize]}px</span></div>
        <div class="syn-seg cols-3">
          <button type="button" class="syn-seg-btn ${p.rulerSize === 'narrow' ? 'is-active' : ''}" data-syn-ruler-size="narrow">Narrow</button>
          <button type="button" class="syn-seg-btn ${p.rulerSize === 'medium' ? 'is-active' : ''}" data-syn-ruler-size="medium">Medium</button>
          <button type="button" class="syn-seg-btn ${p.rulerSize === 'wide' ? 'is-active' : ''}" data-syn-ruler-size="wide">Wide</button>
        </div>
      </div>` : ''}

      <div class="syn-pop-foot">
        <button type="button" class="syn-btn" data-syn-reset>Reset Defaults</button>
        <button type="button" class="syn-btn is-gold" data-syn-open-shortcuts>Shortcuts (?)</button>
      </div>
    `;
  }

  function handleThemeInput(e) {
    const key = e.target && e.target.getAttribute('data-syn-range');
    if (!key) return;
    const val = Number(e.target.value);
    if (!Number.isFinite(val)) return;
    if (key === 'fontScale') {
      state.prefs.fontScale = clamp(val, 0.85, 1.38);
      document.documentElement.style.setProperty('--reader-font-scale', String(state.prefs.fontScale));
      const out = state.ui.themeEl && state.ui.themeEl.querySelector('[data-syn-val-scale]');
      if (out) out.textContent = state.prefs.fontScale.toFixed(2) + '×';
    } else if (key === 'lineHeight') {
      state.prefs.lineHeight = clamp(val, 1.45, 2.15);
      document.documentElement.style.setProperty('--reader-line-height', String(state.prefs.lineHeight));
      const out = state.ui.themeEl && state.ui.themeEl.querySelector('[data-syn-val-lh]');
      if (out) out.textContent = state.prefs.lineHeight.toFixed(2);
    } else if (key === 'measure') {
      state.prefs.measure = Math.round(clamp(val, 52, 86));
      document.documentElement.style.setProperty('--reader-measure', state.prefs.measure + 'ch');
      const out = state.ui.themeEl && state.ui.themeEl.querySelector('[data-syn-val-measure]');
      if (out) out.textContent = state.prefs.measure + 'ch';
    }
    savePrefs();
  }

  function handleThemeClick(e) {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.hasAttribute('data-syn-t-close')) {
      openThemeLab(false);
      return;
    }
    const theme = t.getAttribute('data-syn-theme');
    if (theme && VALID_THEMES.includes(theme)) {
      state.prefs.theme = theme;
      savePrefs();
      applyPrefsToDom();
      notify('Theme: ' + theme, 'gold');
      return;
    }
    const font = t.getAttribute('data-syn-font');
    if (font && VALID_DISPLAY_FONTS.includes(font)) {
      state.prefs.displayFont = font;
      savePrefs();
      applyPrefsToDom();
      return;
    }
    const glow = t.getAttribute('data-syn-glow');
    if (glow && VALID_GLOW.includes(glow)) {
      state.prefs.glow = glow;
      savePrefs();
      applyPrefsToDom();
      return;
    }
    const rsize = t.getAttribute('data-syn-ruler-size');
    if (rsize && RULER_HEIGHTS[rsize]) {
      state.prefs.rulerSize = rsize;
      savePrefs();
      applyRulerGeometry();
      renderThemePopover();
      return;
    }
    const toggle = t.getAttribute('data-syn-toggle');
    if (toggle === 'bionic') {
      toggleBionic();
      return;
    }
    if (toggle === 'ruler') {
      toggleRuler();
      return;
    }
    if (t.hasAttribute('data-syn-reset')) {
      resetPrefs();
      return;
    }
    if (t.hasAttribute('data-syn-open-shortcuts')) {
      openThemeLab(false);
      openShortcuts(true);
    }
  }

  function openThemeLab(force) {
    const next = typeof force === 'boolean' ? force : !state.ui.themeOpen;
    const el = ensureThemePopover();
    state.ui.themeOpen = next;
    if (next) {
      state.ui.themeOpenedAt = Date.now();
      renderThemePopover();
      el.classList.add('is-open');
    } else {
      el.classList.remove('is-open');
    }
    return next;
  }

  function setTheme(theme) {
    if (!VALID_THEMES.includes(theme)) return state.prefs.theme;
    state.prefs.theme = theme;
    savePrefs();
    applyPrefsToDom();
    return theme;
  }

  function toggleBionic(force) {
    const next = typeof force === 'boolean' ? force : !state.prefs.bionic;
    state.prefs.bionic = next;
    savePrefs();
    if (next) {
      enableBionic();
      notify('Bionic Anchor Reading: ON', 'mint');
    } else {
      disableBionic();
      notify('Bionic Anchor Reading: OFF', 'gold');
    }
    if (state.ui.themeOpen) renderThemePopover();
    return next;
  }

  function resetPrefs() {
    state.prefs = sanitizePrefs(DEFAULT_PREFS);
    savePrefs();
    applyPrefsToDom();
    notify('Typography & theme reset to defaults', 'gold');
    return getPrefs();
  }

  function getPrefs() {
    return Object.assign({}, state.prefs);
  }

  // ------------------------------------------------------------------------
  // 6. SUPERPOWER 2: INSTANT X-RAY HOVER PREVIEW PORTAL
  // ------------------------------------------------------------------------
  function stopSpeech() {
    try {
      if (root.speechSynthesis) root.speechSynthesis.cancel();
    } catch (e) {}
    state.portal.speakingKey = null;
    if (state.portal.el) {
      const btn = state.portal.el.querySelector('[data-syn-p-speak]');
      if (btn) {
        btn.textContent = 'Speak';
        btn.classList.remove('is-rose');
      }
    }
  }

  function speakExcerpt(text, key) {
    if (!root.speechSynthesis || typeof root.SpeechSynthesisUtterance !== 'function') {
      notify('Speech synthesis unavailable in this browser', 'rose');
      return;
    }
    if (state.portal.speakingKey === key) {
      stopSpeech();
      return;
    }
    stopSpeech();
    const clean = cleanForSpeech(text);
    if (!clean) return;
    try {
      const utter = new root.SpeechSynthesisUtterance(clean);
      utter.rate = 1.02;
      utter.pitch = 1.0;
      state.portal.speakingKey = key;
      utter.onend = () => {
        if (state.portal.speakingKey === key) stopSpeech();
      };
      utter.onerror = () => {
        if (state.portal.speakingKey === key) stopSpeech();
      };
      root.speechSynthesis.speak(utter);
      if (state.portal.el) {
        const btn = state.portal.el.querySelector('[data-syn-p-speak]');
        if (btn) {
          btn.textContent = 'Stop';
          btn.classList.add('is-rose');
        }
      }
    } catch (e) {
      stopSpeech();
    }
  }

  function extractTargetFromElement(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.closest && el.closest('.syn-hud-surface')) return null;

    // 1. Attribute match (fast & authoritative)
    const lidAttrEl = el.closest('[data-lid],[data-line-id]');
    if (lidAttrEl) {
      const lid = normLid(lidAttrEl.getAttribute('data-lid') || lidAttrEl.getAttribute('data-line-id'));
      if (lid && ensureIndex().byLid.has(lid)) {
        return { kind: 'line', id: lid, el: lidAttrEl };
      }
    }
    const pidAttrEl = el.closest('[data-pid],[data-p-id]');
    if (pidAttrEl) {
      const pid = normPid(pidAttrEl.getAttribute('data-pid') || pidAttrEl.getAttribute('data-p-id'));
      // On full manuscript/work-mode paragraphs, hover preview triggers on hash chips or compact nodes,
      // not giant paragraph bodies while simply reading.
      const cls = String(pidAttrEl.className || '');
      const isLargeProseBlock = (cls.indexOf('mr-para') >= 0 || cls.indexOf('wm-para') >= 0 || cls.indexOf('wm-group') >= 0) &&
        pidAttrEl.getBoundingClientRect && pidAttrEl.getBoundingClientRect().height > 110;
      if (pid && ensureIndex().byPid.has(pid) && !isLargeProseBlock) {
        return { kind: 'para', id: pid, el: pidAttrEl };
      }
      // Track active hovered paragraph for Shift+Alt+P even if tooltip stays quiet
      if (pid && ensureIndex().byPid.has(pid)) {
        state.hoveredTarget = { kind: 'para', id: pid, p_id: pid };
      }
    }

    // 2. Compact inline text match (IDs printed as chips, links, table cells, labels)
    let cur = el;
    for (let depth = 0; depth < 3 && cur && cur.nodeType === 1; depth++) {
      if (cur.closest && cur.closest('.syn-hud-surface')) return null;
      const txt = cur.textContent || '';
      if (txt.length > 0 && txt.length <= 130) {
        const lid = normLid(txt);
        if (lid && ensureIndex().byLid.has(lid)) return { kind: 'line', id: lid, el: cur };
        const pid = normPid(txt);
        if (pid && ensureIndex().byPid.has(pid)) return { kind: 'para', id: pid, el: cur };
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function ensurePortal() {
    if (state.portal.el) return state.portal.el;
    const el = document.createElement('div');
    el.id = 'syn-hover-portal';
    el.className = 'syn-hud-surface';
    el.setAttribute('role', 'tooltip');
    document.body.appendChild(el);
    state.portal.el = el;

    el.addEventListener('mouseenter', () => {
      if (state.portal.hideTimer) {
        clearTimeout(state.portal.hideTimer);
        state.portal.hideTimer = null;
      }
    });
    el.addEventListener('mouseleave', () => {
      scheduleHidePortal(160);
    });
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || !state.portal.currentRec) return;
      const rec = state.portal.currentRec;
      if (btn.hasAttribute('data-syn-p-xray')) {
        hidePortal();
        if (root.StudioBus && typeof root.StudioBus.goPara === 'function') {
          root.StudioBus.goPara(rec.p_id || rec.id);
        }
      } else if (btn.hasAttribute('data-syn-p-line')) {
        hidePortal();
        if (root.StudioBus && typeof root.StudioBus.goLine === 'function') {
          root.StudioBus.goLine(rec.id);
        }
      } else if (btn.hasAttribute('data-syn-p-graph')) {
        hidePortal();
        if (root.StudioBus && typeof root.StudioBus.goGraph === 'function') {
          root.StudioBus.goGraph(rec.p_id || rec.id);
        }
      } else if (btn.hasAttribute('data-syn-p-pin')) {
        const added = pinItem({ kind: rec.kind, id: rec.id });
        btn.textContent = added ? 'Pinned' : 'Pin';
        btn.classList.toggle('is-mint', added);
      } else if (btn.hasAttribute('data-syn-p-speak')) {
        speakExcerpt(rec.text, rec.kind + ':' + rec.id);
      } else if (btn.hasAttribute('data-syn-p-close')) {
        hidePortal();
      }
    });
    return el;
  }

  function isPinned(kind, id) {
    return state.pins.some((p) => p.kind === kind && p.id === id);
  }

  function positionPortal(el, targetEl, px, py) {
    const pad = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    el.style.left = '0px';
    el.style.top = '0px';
    const rect = el.getBoundingClientRect();
    const w = rect.width || 380;
    const h = rect.height || 220;

    let anchorX = px;
    let anchorY = py;
    let anchorBottom = py + 12;
    if (targetEl && targetEl.getBoundingClientRect) {
      const tr = targetEl.getBoundingClientRect();
      if (tr.width > 0 && tr.height > 0) {
        anchorX = tr.left + Math.min(tr.width * 0.25, 48);
        anchorY = tr.top;
        anchorBottom = tr.bottom;
      }
    }

    let left = anchorX;
    if (left + w + pad > vw) left = vw - w - pad;
    if (left < pad) left = pad;

    let top = anchorBottom + 10;
    if (top + h + pad > vh) {
      const above = anchorY - h - 10;
      top = above >= pad ? above : Math.max(pad, vh - h - pad);
    }

    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }

  function showPortal(target) {
    const rec = resolveRecord(target.kind, target.id);
    if (!rec) return;

    const el = ensurePortal();
    const key = rec.kind + ':' + rec.id;
    state.portal.currentKey = key;
    state.portal.currentRec = rec;
    state.hoveredTarget = { kind: rec.kind, id: rec.id, p_id: rec.p_id };

    const pinned = isPinned(rec.kind, rec.id);
    const speaking = state.portal.speakingKey === key;
    const excerpt = truncateExcerpt(rec.text, 340);

    el.innerHTML = `
      <div class="syn-portal-top">
        <span class="syn-badge is-gold">${esc(rec.id)}</span>
        <span class="syn-badge is-cyan">${esc(rec.section)}</span>
        ${rec.kind === 'line' && rec.p_id ? `<span class="syn-badge">${esc(rec.p_id)}</span>` : ''}
        <span class="syn-badge ${rec.voiceLocked ? 'is-rose' : 'is-mint'}">${rec.voiceLocked ? 'VOICE-LOCKED' : 'EDITABLE'}</span>
        <button type="button" class="syn-btn is-icon" data-syn-p-close style="margin-left:auto;width:22px;height:22px;font-size:12px;" title="Dismiss">×</button>
      </div>
      <div class="syn-portal-metrics">
        <span>LBR <strong>${esc(rec.rank)}/10</strong></span>
        <span>Blast <strong>${esc(rec.blast)}</strong></span>
        <span>Words <strong>${esc(rec.words)}</strong></span>
        <span>${esc(rec.role)}</span>
      </div>
      <p class="syn-portal-excerpt">${esc(excerpt || 'No excerpt text available.')}</p>
      <div class="syn-portal-actions">
        <button type="button" class="syn-btn is-gold" data-syn-p-xray>X-Ray</button>
        ${rec.kind === 'line' ? '<button type="button" class="syn-btn" data-syn-p-line>Line</button>' : ''}
        <button type="button" class="syn-btn is-cyan" data-syn-p-graph>Graph</button>
        <button type="button" class="syn-btn ${pinned ? 'is-mint' : ''}" data-syn-p-pin>${pinned ? 'Pinned' : 'Pin'}</button>
        <button type="button" class="syn-btn ${speaking ? 'is-rose' : ''}" data-syn-p-speak>${speaking ? 'Stop' : 'Speak'}</button>
      </div>
    `;

    el.classList.add('is-visible');
    positionPortal(el, target.el, state.portal.pointerX, state.portal.pointerY);
  }

  function scheduleHidePortal(delay) {
    if (state.portal.showTimer) {
      clearTimeout(state.portal.showTimer);
      state.portal.showTimer = null;
    }
    if (state.portal.hideTimer) clearTimeout(state.portal.hideTimer);
    state.portal.hideTimer = setTimeout(() => hidePortal(), delay || 140);
  }

  function hidePortal() {
    if (state.portal.showTimer) {
      clearTimeout(state.portal.showTimer);
      state.portal.showTimer = null;
    }
    if (state.portal.hideTimer) {
      clearTimeout(state.portal.hideTimer);
      state.portal.hideTimer = null;
    }
    if (state.portal.el) {
      state.portal.el.classList.remove('is-visible');
    }
    state.portal.currentKey = null;
    state.portal.currentRec = null;
  }

  function onGlobalMouseOver(e) {
    const wmOpen = document.getElementById('work-mode');
    if (wmOpen && wmOpen.classList.contains('is-open')) {
      hidePortal();
      return;
    }
    if (e.target && e.target.closest && e.target.closest('#syn-hover-portal')) return;
    const hit = extractTargetFromElement(e.target);
    if (!hit) {
      if (state.portal.showTimer) {
        clearTimeout(state.portal.showTimer);
        state.portal.showTimer = null;
      }
      return;
    }
    state.hoveredTarget = { kind: hit.kind, id: hit.id, p_id: hit.kind === 'para' ? hit.id : null };
    const hitKey = hit.kind + ':' + hit.id;
    state.portal.pointerX = e.clientX;
    state.portal.pointerY = e.clientY;
    state.portal.targetEl = hit.el;

    if (state.portal.hideTimer) {
      clearTimeout(state.portal.hideTimer);
      state.portal.hideTimer = null;
    }
    if (state.portal.currentKey === hitKey && state.portal.el && state.portal.el.classList.contains('is-visible')) {
      return;
    }
    if (state.portal.showTimer) clearTimeout(state.portal.showTimer);
    state.portal.showTimer = setTimeout(() => {
      state.portal.showTimer = null;
      showPortal(hit);
    }, 320);
  }

  function onGlobalMouseOut(e) {
    if (e.target && e.target.closest && e.target.closest('#syn-hover-portal')) return;
    const rel = e.relatedTarget;
    if (rel && rel.closest && rel.closest('#syn-hover-portal')) return;
    if (state.portal.targetEl && rel && state.portal.targetEl.contains(rel)) return;
    if (state.portal.showTimer) {
      clearTimeout(state.portal.showTimer);
      state.portal.showTimer = null;
    }
    if (state.portal.el && state.portal.el.classList.contains('is-visible')) {
      scheduleHidePortal(180);
    }
  }

  // ------------------------------------------------------------------------
  // 7. SUPERPOWER 3: PINNED ARGUMENT SCRATCHPAD & COMPARE 2 DRAWER
  // ------------------------------------------------------------------------
  function makePinObject(input) {
    if (!input) return null;
    let kind = null;
    let id = null;
    if (typeof input === 'string') {
      const s = input.trim();
      const lid = normLid(s);
      const pid = normPid(s);
      if (lid) { kind = 'line'; id = lid; }
      else if (pid) { kind = 'para'; id = pid; }
      else if (s) { kind = 'model'; id = s; }
    } else if (typeof input === 'object') {
      kind = input.kind || input.type || null;
      id = input.id || input.p_id || input.line_id || input.term || null;
      if (id && !kind) {
        if (normLid(id)) kind = 'line';
        else if (normPid(id)) kind = 'para';
        else kind = 'model';
      }
      if (kind === 'paragraph') kind = 'para';
    }
    if (!id) return null;
    const rec = resolveRecord(kind, id);
    if (rec) {
      return {
        kind: rec.kind,
        id: rec.id,
        p_id: rec.p_id || '',
        section: rec.section || '',
        voiceLocked: Boolean(rec.voiceLocked),
        rank: rec.rank || 0,
        blast: rec.blast || 0,
        words: rec.words || 0,
        excerpt: truncateExcerpt(rec.text, 280),
        pinnedAt: Date.now()
      };
    }
    if (input && typeof input === 'object' && input.text) {
      return {
        kind: kind || 'para',
        id: String(id),
        p_id: input.p_id || (kind === 'para' ? String(id) : ''),
        section: input.section || '',
        voiceLocked: Boolean(input.voiceLocked),
        rank: Number(input.rank || 0),
        blast: Number(input.blast || 0),
        words: Number(input.words || wordCountOf(input.text)),
        excerpt: truncateExcerpt(input.text, 280),
        pinnedAt: Date.now()
      };
    }
    return null;
  }

  function pinItem(item) {
    const obj = makePinObject(item);
    if (!obj) {
      notify('No matching paragraph, line, or model found to pin', 'rose');
      return false;
    }
    const idx = state.pins.findIndex((p) => p.kind === obj.kind && p.id === obj.id);
    if (idx >= 0) {
      // Toggle off when re-pinned from portal? Keep idempotent add unless removed explicitly,
      // except notify cleanly so user knows it is already saved.
      notify('Already pinned: ' + obj.id, 'gold');
      if (state.ui.pinsOpen) renderPinsDrawer();
      return true;
    }
    state.pins.unshift(obj);
    savePins();
    notify('Pinned ' + obj.id, 'mint');
    if (state.ui.pinsOpen) renderPinsDrawer();
    return true;
  }

  function removePin(id, kind) {
    const before = state.pins.length;
    state.pins = state.pins.filter((p) => !(p.id === id && (!kind || p.kind === kind)));
    state.compareIds = state.compareIds.filter((ck) => ck !== (kind ? kind + ':' + id : ck) && !ck.endsWith(':' + id));
    if (state.pins.length !== before) {
      savePins();
      if (state.ui.pinsOpen) renderPinsDrawer();
    }
  }

  function movePin(index, delta) {
    const next = index + delta;
    if (index < 0 || next < 0 || index >= state.pins.length || next >= state.pins.length) return;
    const tmp = state.pins[index];
    state.pins[index] = state.pins[next];
    state.pins[next] = tmp;
    savePins();
    renderPinsDrawer();
  }

  function getPins() {
    return state.pins.map((p) => Object.assign({}, p));
  }

  function getActivePinCandidate() {
    // 1. Currently hovered target
    if (state.hoveredTarget && state.hoveredTarget.id) {
      return state.hoveredTarget;
    }
    // 2. Highlighted text selection containing an ID
    try {
      const sel = root.getSelection ? String(root.getSelection() || '') : '';
      const lid = normLid(sel);
      if (lid && ensureIndex().byLid.has(lid)) return { kind: 'line', id: lid };
      const pid = normPid(sel);
      if (pid && ensureIndex().byPid.has(pid)) return { kind: 'para', id: pid };
    } catch (e) {}
    // 3. Last StudioBus selection
    if (state.activeContext && state.activeContext.id) {
      return state.activeContext;
    }
    // 4. Visible active DOM marker (Work Mode or Manuscript)
    const domEl = document.querySelector('.wm-line.is-active[data-lid], .wm-para.is-active[data-pid], .mr-para.is-highlight[data-pid], .mr-para.is-active[data-pid]');
    if (domEl) {
      const lid = domEl.getAttribute('data-lid');
      if (lid) return { kind: 'line', id: normLid(lid) || lid };
      const pid = domEl.getAttribute('data-pid');
      if (pid) return { kind: 'para', id: normPid(pid) || pid };
    }
    return null;
  }

  function resolvePinFull(pin) {
    const live = resolveRecord(pin.kind, pin.id);
    if (live) return live;
    return {
      kind: pin.kind || 'para',
      id: pin.id,
      p_id: pin.p_id || '',
      section: pin.section || '',
      voiceLocked: Boolean(pin.voiceLocked),
      rank: Number(pin.rank || 0),
      blast: Number(pin.blast || 0),
      words: Number(pin.words || wordCountOf(pin.excerpt || '')),
      role: pin.kind || 'item',
      text: pin.excerpt || '',
      concepts: []
    };
  }

  function computeSharedConcepts(recA, recB) {
    const setA = new Set((recA.concepts || []).map((c) => c.toLowerCase()));
    const shared = [];
    const seen = new Set();
    (recB.concepts || []).forEach((c) => {
      const k = c.toLowerCase();
      if (setA.has(k) && !seen.has(k)) {
        seen.add(k);
        shared.push(c);
      }
    });
    if (shared.length > 0) return shared;

    // Fallback: shared meaningful lexical anchors (len >= 5, non-stopword)
    const wordsOf = (txt) => {
      const s = new Set();
      const tokens = String(txt || '').toLowerCase().match(/[a-z\u00C0-\u024F]{5,}/g) || [];
      tokens.forEach((t) => { if (!STOPWORDS.has(t)) s.add(t); });
      return s;
    };
    const wA = wordsOf(recA.text);
    const wB = wordsOf(recB.text);
    wA.forEach((w) => {
      if (wB.has(w) && shared.length < 10) shared.push(w);
    });
    return shared;
  }

  function buildMarkdownBundle() {
    if (!state.pins.length) return '';
    const lines = [
      '# ANTI-PHILOSOPHY: Pinned Argument Bundle',
      `Exported: ${new Date().toISOString().slice(0, 10)} · Items: ${state.pins.length}`,
      ''
    ];
    state.pins.forEach((pin, idx) => {
      const r = resolvePinFull(pin);
      lines.push(`## ${idx + 1}. ${r.id} (${r.section || r.kind})`);
      const meta = [];
      meta.push(`Type: ${r.kind}`);
      if (r.kind !== 'model') meta.push(`Voice: ${r.voiceLocked ? 'VOICE-LOCKED' : 'EDITABLE'}`);
      if (r.rank) meta.push(`LBR: ${r.rank}/10`);
      if (r.blast) meta.push(`Blast: ${r.blast}`);
      meta.push(`Words: ${r.words}`);
      lines.push(`- ${meta.join(' | ')}`);
      if (r.concepts && r.concepts.length) {
        lines.push(`- Concepts: ${r.concepts.slice(0, 10).join(', ')}`);
      }
      lines.push('');
      lines.push(r.text || '');
      lines.push('');
      lines.push('---');
      lines.push('');
    });
    return lines.join('\n').trim() + '\n';
  }

  function ensureComparePair() {
    const keys = state.pins.map((p) => p.kind + ':' + p.id);
    state.compareIds = state.compareIds.filter((k) => keys.includes(k));
    while (state.compareIds.length < Math.min(2, keys.length)) {
      const next = keys.find((k) => !state.compareIds.includes(k));
      if (!next) break;
      state.compareIds.push(next);
    }
    return state.compareIds.slice(0, 2);
  }

  function ensurePinsDrawer() {
    if (state.ui.pinsEl) return state.ui.pinsEl;
    const el = document.createElement('aside');
    el.id = 'syn-pins-drawer';
    el.className = 'syn-hud-surface';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Pinned Argument Scratchpad');
    document.body.appendChild(el);
    state.ui.pinsEl = el;
    el.addEventListener('click', handlePinsClick);
    el.addEventListener('change', handlePinsChange);
    el.addEventListener('submit', handlePinsSubmit);
    return el;
  }

  function renderPinsDrawer() {
    const el = ensurePinsDrawer();
    const compareActive = state.compareMode && state.pins.length >= 2;
    el.classList.toggle('is-compare', compareActive);

    const pair = compareActive ? ensureComparePair() : [];
    const pinKey = (p) => p.kind + ':' + p.id;
    const findByKey = (k) => state.pins.find((p) => pinKey(p) === k);

    let bodyHtml = '';
    if (!state.pins.length) {
      bodyHtml = `
        <div class="syn-empty">
          <div style="font-family:var(--font-display,Georgia,serif);font-size:20px;color:var(--ink-primary);margin-bottom:8px;">Scratchpad empty</div>
          Pin any paragraph, line, or mental model from the hover preview portal, paste an ID above, or press <span class="syn-kbd">Shift</span>+<span class="syn-kbd">Alt</span>+<span class="syn-kbd">P</span> while reading.
        </div>
      `;
    } else if (compareActive) {
      const pA = findByKey(pair[0]) || state.pins[0];
      const pB = findByKey(pair[1]) || state.pins[1];
      const rA = resolvePinFull(pA);
      const rB = resolvePinFull(pB);
      const shared = computeSharedConcepts(rA, rB);
      const diff = rA.words - rB.words;
      const diffStr = diff === 0 ? 'even' : (diff > 0 ? '+' + diff + ' A' : Math.abs(diff) + ' B');

      const optsFor = (selectedKey) => state.pins.map((p) => {
        const k = pinKey(p);
        return `<option value="${esc(k)}" ${k === selectedKey ? 'selected' : ''}>${esc(p.id)} (${esc(p.section || p.kind)})</option>`;
      }).join('');

      bodyHtml = `
        <div class="syn-cmp-telemetry">
          <div class="syn-cmp-grid">
            <div class="syn-cmp-kpi"><div class="syn-cmp-kpi-k">Words</div><div class="syn-cmp-kpi-v">${esc(rA.words)} vs ${esc(rB.words)} (${esc(diffStr)})</div></div>
            <div class="syn-cmp-kpi"><div class="syn-cmp-kpi-k">Section</div><div class="syn-cmp-kpi-v">${esc(rA.section || '-')} / ${esc(rB.section || '-')}</div></div>
            <div class="syn-cmp-kpi"><div class="syn-cmp-kpi-k">LBR Rank</div><div class="syn-cmp-kpi-v">${esc(rA.rank)} vs ${esc(rB.rank)}</div></div>
            <div class="syn-cmp-kpi"><div class="syn-cmp-kpi-k">Blast</div><div class="syn-cmp-kpi-v">${esc(rA.blast)} vs ${esc(rB.blast)}</div></div>
          </div>
          <div class="syn-chip-row">
            <span class="syn-badge is-cyan">Shared (${shared.length})</span>
            ${shared.length
              ? shared.map((c) => `<span class="syn-badge">${esc(c)}</span>`).join('')
              : '<span style="font-size:11px;color:var(--ink-muted);">No shared concept tags</span>'}
          </div>
        </div>
        <div class="syn-cmp-cols">
          ${[
            { slot: 0, key: pinKey(pA), r: rA, label: 'A' },
            { slot: 1, key: pinKey(pB), r: rB, label: 'B' }
          ].map((col) => `
            <div class="syn-cmp-pane">
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="syn-badge is-gold">${col.label}</span>
                <select class="syn-select" data-syn-cmp-slot="${col.slot}">${optsFor(col.key)}</select>
              </div>
              <div class="syn-chip-row">
                <span class="syn-badge is-cyan">${esc(col.r.section || col.r.kind)}</span>
                ${col.r.kind !== 'model' ? `<span class="syn-badge ${col.r.voiceLocked ? 'is-rose' : 'is-mint'}">${col.r.voiceLocked ? 'VOICE-LOCKED' : 'EDITABLE'}</span>` : ''}
                <span class="syn-badge">${esc(col.r.words)}w</span>
              </div>
              <p class="syn-cmp-prose">${esc(col.r.text || '')}</p>
              <div class="syn-pin-btn-row">
                <button type="button" class="syn-btn is-gold" data-syn-jump="xray" data-syn-kind="${esc(col.r.kind)}" data-syn-id="${esc(col.r.id)}" data-syn-pid="${esc(col.r.p_id)}" data-syn-sec="${esc(col.r.section)}">X-Ray</button>
                ${col.r.kind !== 'model' ? `<button type="button" class="syn-btn" data-syn-jump="manuscript" data-syn-kind="${esc(col.r.kind)}" data-syn-id="${esc(col.r.id)}" data-syn-pid="${esc(col.r.p_id)}" data-syn-sec="${esc(col.r.section)}">Manuscript</button>` : ''}
                ${col.r.kind !== 'model' ? `<button type="button" class="syn-btn is-cyan" data-syn-jump="graph" data-syn-kind="${esc(col.r.kind)}" data-syn-id="${esc(col.r.id)}" data-syn-pid="${esc(col.r.p_id)}" data-syn-sec="${esc(col.r.section)}">Graph</button>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      bodyHtml = state.pins.map((pin, idx) => {
        const r = resolvePinFull(pin);
        const k = pinKey(pin);
        const isSel = state.compareIds.includes(k);
        return `
          <div class="syn-pin-card ${isSel ? 'is-selected' : ''}">
            <div class="syn-pin-card-head">
              <div class="syn-pin-meta">
                <span class="syn-badge is-gold">${esc(r.id)}</span>
                <span class="syn-badge is-cyan">${esc(r.section || r.kind)}</span>
                ${r.kind !== 'model' ? `<span class="syn-badge ${r.voiceLocked ? 'is-rose' : 'is-mint'}">${r.voiceLocked ? 'LOCKED' : 'EDIT'}</span>` : '<span class="syn-badge is-gold">MODEL</span>'}
                ${r.rank ? `<span class="syn-badge">LBR ${esc(r.rank)}</span>` : ''}
                <span class="syn-badge">${esc(r.words)}w</span>
              </div>
              <div style="display:flex;gap:3px;flex-shrink:0;">
                <button type="button" class="syn-btn is-icon" data-syn-move="${idx}" data-syn-dir="-1" ${idx === 0 ? 'disabled' : ''} title="Move up">↑</button>
                <button type="button" class="syn-btn is-icon" data-syn-move="${idx}" data-syn-dir="1" ${idx === state.pins.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
                <button type="button" class="syn-btn is-icon" data-syn-rm-id="${esc(pin.id)}" data-syn-rm-kind="${esc(pin.kind)}" title="Remove">×</button>
              </div>
            </div>
            <p class="syn-pin-prose">${esc(truncateExcerpt(r.text, 240))}</p>
            <div class="syn-pin-actions">
              <div class="syn-pin-btn-row">
                ${r.kind === 'model'
                  ? `<button type="button" class="syn-btn is-gold" data-syn-jump="model" data-syn-kind="model" data-syn-id="${esc(r.id)}" data-syn-pid="${esc(r.p_id)}" data-syn-sec="${esc(r.section)}">Open Model</button>`
                  : `
                    <button type="button" class="syn-btn is-gold" data-syn-jump="xray" data-syn-kind="${esc(r.kind)}" data-syn-id="${esc(r.id)}" data-syn-pid="${esc(r.p_id)}" data-syn-sec="${esc(r.section)}">X-Ray</button>
                    ${r.kind === 'line' ? `<button type="button" class="syn-btn" data-syn-jump="line" data-syn-kind="line" data-syn-id="${esc(r.id)}" data-syn-pid="${esc(r.p_id)}" data-syn-sec="${esc(r.section)}">Line</button>` : ''}
                    <button type="button" class="syn-btn" data-syn-jump="manuscript" data-syn-kind="${esc(r.kind)}" data-syn-id="${esc(r.id)}" data-syn-pid="${esc(r.p_id)}" data-syn-sec="${esc(r.section)}">MS</button>
                    <button type="button" class="syn-btn is-cyan" data-syn-jump="graph" data-syn-kind="${esc(r.kind)}" data-syn-id="${esc(r.id)}" data-syn-pid="${esc(r.p_id)}" data-syn-sec="${esc(r.section)}">Graph</button>
                  `}
              </div>
              <button type="button" class="syn-btn ${isSel ? 'is-cyan' : ''}" data-syn-pick="${esc(k)}">${isSel ? 'In Compare' : 'Compare'}</button>
            </div>
          </div>
        `;
      }).join('');
    }

    el.innerHTML = `
      <div class="syn-drawer-head">
        <div>
          <h3 class="syn-pop-title" style="font-size:20px;">Pinned Scratchpad <span class="syn-badge is-gold" style="vertical-align:2px;">${state.pins.length}</span></h3>
          <div class="syn-pop-sub">Alt+P · Shift+Alt+P pins active target</div>
        </div>
        <button type="button" class="syn-btn is-icon" data-syn-pins-close title="Close (Esc)">×</button>
      </div>
      <div class="syn-drawer-toolbar">
        <button type="button" class="syn-btn ${compareActive ? 'is-cyan' : ''}" data-syn-compare-toggle ${state.pins.length < 2 ? 'disabled' : ''}>${compareActive ? 'List View' : 'Compare 2'}</button>
        <button type="button" class="syn-btn is-gold" data-syn-copy-md ${!state.pins.length ? 'disabled' : ''}>Copy Markdown</button>
        <button type="button" class="syn-btn" data-syn-pin-active>Pin Active</button>
        <button type="button" class="syn-btn ${state.clearArmed ? 'is-rose' : ''}" data-syn-clear-all style="margin-left:auto;" ${!state.pins.length ? 'disabled' : ''}>${state.clearArmed ? 'Confirm Clear' : 'Clear'}</button>
      </div>
      <form class="syn-pin-form" data-syn-pin-form>
        <input class="syn-input" type="text" name="pinQuery" placeholder="P0417-ec02b6, L-id, or mental model term…">
        <button type="submit" class="syn-btn is-mint">+ Pin</button>
      </form>
      <div class="syn-drawer-body">${bodyHtml}</div>
    `;
  }

  function handlePinsSubmit(e) {
    if (!e.target.matches('[data-syn-pin-form]')) return;
    e.preventDefault();
    const input = e.target.querySelector('input[name="pinQuery"]');
    if (!input) return;
    const val = input.value.trim();
    if (!val) return;
    if (pinItem(val)) input.value = '';
  }

  function handlePinsChange(e) {
    const slotAttr = e.target && e.target.getAttribute('data-syn-cmp-slot');
    if (slotAttr == null) return;
    const slot = Number(slotAttr);
    ensureComparePair();
    state.compareIds[slot] = e.target.value;
    renderPinsDrawer();
  }

  function handlePinsClick(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-syn-pins-close')) {
      openPins(false);
      return;
    }
    if (btn.hasAttribute('data-syn-compare-toggle')) {
      if (state.pins.length >= 2) {
        state.compareMode = !state.compareMode;
        if (state.compareMode) ensureComparePair();
        renderPinsDrawer();
      }
      return;
    }
    if (btn.hasAttribute('data-syn-copy-md')) {
      const md = buildMarkdownBundle();
      if (md) copyText(md, 'Copied ' + state.pins.length + ' pinned items as Markdown');
      return;
    }
    if (btn.hasAttribute('data-syn-pin-active')) {
      const cand = getActivePinCandidate();
      if (cand) pinItem(cand);
      else notify('Hover or select a paragraph/line first', 'rose');
      return;
    }
    if (btn.hasAttribute('data-syn-clear-all')) {
      if (!state.clearArmed) {
        state.clearArmed = true;
        renderPinsDrawer();
        if (state.clearTimer) clearTimeout(state.clearTimer);
        state.clearTimer = setTimeout(() => {
          state.clearArmed = false;
          if (state.ui.pinsOpen) renderPinsDrawer();
        }, 3200);
      } else {
        state.clearArmed = false;
        state.pins = [];
        state.compareIds = [];
        state.compareMode = false;
        savePins();
        renderPinsDrawer();
        notify('Scratchpad cleared', 'gold');
      }
      return;
    }
    const rmId = btn.getAttribute('data-syn-rm-id');
    if (rmId) {
      removePin(rmId, btn.getAttribute('data-syn-rm-kind'));
      return;
    }
    const moveIdx = btn.getAttribute('data-syn-move');
    if (moveIdx != null) {
      movePin(Number(moveIdx), Number(btn.getAttribute('data-syn-dir')));
      return;
    }
    const pick = btn.getAttribute('data-syn-pick');
    if (pick) {
      const i = state.compareIds.indexOf(pick);
      if (i >= 0) {
        state.compareIds.splice(i, 1);
      } else {
        if (state.compareIds.length >= 2) state.compareIds.shift();
        state.compareIds.push(pick);
      }
      renderPinsDrawer();
      return;
    }
    const jump = btn.getAttribute('data-syn-jump');
    if (jump && root.StudioBus) {
      const id = btn.getAttribute('data-syn-id');
      const pid = btn.getAttribute('data-syn-pid') || id;
      const sec = btn.getAttribute('data-syn-sec');
      const kind = btn.getAttribute('data-syn-kind');
      if (jump === 'xray' && typeof root.StudioBus.goPara === 'function') {
        root.StudioBus.goPara(pid);
      } else if (jump === 'line' && typeof root.StudioBus.goLine === 'function') {
        root.StudioBus.goLine(id);
      } else if (jump === 'graph' && typeof root.StudioBus.goGraph === 'function') {
        root.StudioBus.goGraph(pid);
      } else if (jump === 'manuscript' && typeof root.StudioBus.goManuscript === 'function') {
        root.StudioBus.goManuscript(sec, pid);
      } else if (jump === 'model' && typeof root.StudioBus.goModel === 'function') {
        root.StudioBus.goModel(kind === 'model' ? id : pid);
      }
    }
  }

  function openPins(force) {
    const next = typeof force === 'boolean' ? force : !state.ui.pinsOpen;
    const el = ensurePinsDrawer();
    state.ui.pinsOpen = next;
    if (next) {
      renderPinsDrawer();
      el.classList.add('is-open');
    } else {
      el.classList.remove('is-open');
    }
    return next;
  }

  // ------------------------------------------------------------------------
  // 8. SUPERPOWER 4: SMOOTH READING RULER & FOCUS DIMMER
  // ------------------------------------------------------------------------
  function ensureRuler() {
    if (state.ruler.el) return state.ruler.el;
    const el = document.createElement('div');
    el.id = 'syn-reading-ruler';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="syn-ruler-top"></div><div class="syn-ruler-bottom"></div>';
    document.body.appendChild(el);
    state.ruler.el = el;
    applyRulerGeometry();
    return el;
  }

  function applyRulerGeometry() {
    if (!state.ruler.el) return;
    const h = RULER_HEIGHTS[state.prefs.rulerSize] || RULER_HEIGHTS.medium;
    state.ruler.el.style.setProperty('--syn-rh', h + 'px');
    state.ruler.el.style.setProperty('--syn-ry', state.ruler.currentY.toFixed(1) + 'px');
  }

  function onRulerMove(e) {
    state.ruler.targetY = e.clientY;
  }

  function tickRuler() {
    if (!state.ruler.active) {
      state.ruler.rafId = 0;
      return;
    }
    const dy = state.ruler.targetY - state.ruler.currentY;
    if (Math.abs(dy) > 0.25) {
      state.ruler.currentY += dy * 0.24;
      if (state.ruler.el) {
        state.ruler.el.style.setProperty('--syn-ry', state.ruler.currentY.toFixed(1) + 'px');
      }
    }
    state.ruler.rafId = requestAnimationFrame(tickRuler);
  }

  function enableRuler() {
    const el = ensureRuler();
    el.classList.add('is-active');
    if (state.ruler.active) return;
    state.ruler.active = true;
    document.addEventListener('pointermove', onRulerMove, { passive: true });
    if (!state.ruler.rafId) state.ruler.rafId = requestAnimationFrame(tickRuler);
  }

  function disableRuler() {
    state.ruler.active = false;
    document.removeEventListener('pointermove', onRulerMove);
    if (state.ruler.rafId) {
      cancelAnimationFrame(state.ruler.rafId);
      state.ruler.rafId = 0;
    }
    if (state.ruler.el) state.ruler.el.classList.remove('is-active');
  }

  function toggleRuler(force) {
    const next = typeof force === 'boolean' ? force : !state.prefs.ruler;
    state.prefs.ruler = next;
    savePrefs();
    if (next) {
      enableRuler();
      notify('Reading Ruler: ON (Alt+R)', 'cyan');
    } else {
      disableRuler();
      notify('Reading Ruler: OFF', 'gold');
    }
    if (state.ui.themeOpen) renderThemePopover();
    return next;
  }

  // ------------------------------------------------------------------------
  // 9. SUPERPOWER 5: 2PX PROGRESS LASER + SHORTCUT MATRIX
  // ------------------------------------------------------------------------
  function ensureProgressLaser() {
    if (state.laser.el) return state.laser.el;
    const el = document.createElement('div');
    el.id = 'syn-progress-laser';
    el.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('div');
    fill.className = 'syn-laser-fill';
    el.appendChild(fill);
    document.body.appendChild(el);
    state.laser.el = el;
    state.laser.fillEl = fill;
    return el;
  }

  function computeScrollRatio(target) {
    const isDoc = !target || target === document || target === document.documentElement || target === document.body || target === window;
    if (isDoc) {
      const se = document.scrollingElement || document.documentElement;
      const max = (se.scrollHeight || 0) - window.innerHeight;
      return max > 4 ? clamp(se.scrollTop / max, 0, 1) : 0;
    }
    if (target.scrollHeight != null && target.clientHeight != null) {
      const max = target.scrollHeight - target.clientHeight;
      if (max > 4) return clamp(target.scrollTop / max, 0, 1);
    }
    return 0;
  }

  function paintLaser() {
    state.laser.rafId = 0;
    if (!state.laser.fillEl) return;
    state.laser.fillEl.style.transform = `scaleX(${state.laser.pendingRatio.toFixed(4)})`;
  }

  function onAnyScroll(e) {
    if (state.portal.el && state.portal.el.classList.contains('is-visible')) {
      hidePortal();
    }
    const target = e.target;
    if (target && target.closest && target.closest('.syn-hud-surface')) return;
    state.laser.pendingRatio = computeScrollRatio(target);
    if (!state.laser.rafId) state.laser.rafId = requestAnimationFrame(paintLaser);
  }

  function ensureShortcutsModal() {
    if (state.ui.shortcutsEl) return state.ui.shortcutsEl;
    const backdrop = document.createElement('div');
    backdrop.id = 'syn-shortcuts-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Keyboard Shortcut Matrix');
    document.body.appendChild(backdrop);
    state.ui.shortcutsEl = backdrop;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.closest('[data-syn-sc-close]')) {
        openShortcuts(false);
      }
    });
    return backdrop;
  }

  function renderShortcutsModal() {
    const backdrop = ensureShortcutsModal();
    const idx = ensureIndex();
    const groupsHtml = SHORTCUT_GROUPS.map((g) => `
      <div class="syn-sc-group">
        <h4 class="syn-sc-group-title">${esc(g.title)}</h4>
        ${g.items.map((it) => `
          <div class="syn-sc-row">
            <span class="syn-sc-desc">${esc(it.label)}</span>
            <span class="syn-kbd-wrap">
              ${it.keys.map((k, i) => `${i > 0 ? `<span style="color:var(--ink-muted);font-size:9px;">${esc(it.join || '+')}</span>` : ''}<kbd class="syn-kbd">${esc(k)}</kbd>`).join('')}
              ${it.alt ? `<span style="color:var(--ink-muted);font-size:9px;">/</span><kbd class="syn-kbd">${esc(it.alt)}</kbd>` : ''}
            </span>
          </div>
        `).join('')}
      </div>
    `).join('');

    backdrop.innerHTML = `
      <div id="syn-shortcuts-modal" class="syn-hud-surface">
        <div class="syn-pop-head" style="margin-bottom:4px;">
          <div>
            <h3 class="syn-pop-title" style="font-size:23px;">Shortcut Matrix</h3>
            <div class="syn-pop-sub">ANTI-PHILOSOPHY Command Center · Synaptic HUD v1.0</div>
          </div>
          <button type="button" class="syn-btn is-icon" data-syn-sc-close title="Close (Esc)">×</button>
        </div>
        <div class="syn-sc-grid">${groupsHtml}</div>
        <div class="syn-sc-foot">
          <span>Index live: ${idx.paraCount.toLocaleString()} paras · ${idx.byLid.size.toLocaleString()} lines · ${idx.modelCount.toLocaleString()} models</span>
          <span>Hover any P-ID or L-ID for instant X-Ray portal</span>
        </div>
      </div>
    `;
  }

  function openShortcuts(force) {
    const next = typeof force === 'boolean' ? force : !state.ui.shortcutsOpen;
    const backdrop = ensureShortcutsModal();
    state.ui.shortcutsOpen = next;
    if (next) {
      renderShortcutsModal();
      backdrop.classList.add('is-open');
    } else {
      backdrop.classList.remove('is-open');
    }
    return next;
  }

  function closeAll() {
    hidePortal();
    openThemeLab(false);
    openPins(false);
    openShortcuts(false);
  }

  // ------------------------------------------------------------------------
  // 10. GLOBAL KEYBOARD, CLICK-OUTSIDE & STUDIOBUS WIRING
  // ------------------------------------------------------------------------
  function onKeyDown(e) {
    if (e.key === 'Escape') {
      let handled = false;
      if (state.ui.shortcutsOpen) { openShortcuts(false); handled = true; }
      else if (state.ui.themeOpen) { openThemeLab(false); handled = true; }
      else if (state.ui.pinsOpen) { openPins(false); handled = true; }
      if (state.portal.el && state.portal.el.classList.contains('is-visible')) {
        hidePortal();
        handled = true;
      }
      if (handled) e.stopPropagation();
      return;
    }

    const inField = isEditableTarget(e.target);

    // Alt+T: Theme & Typography Lab
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyT') {
      e.preventDefault();
      openThemeLab();
      return;
    }

    // Shift+Alt+P: Pin currently hovered / active target
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyP') {
      e.preventDefault();
      const cand = getActivePinCandidate();
      if (cand) pinItem(cand);
      else notify('Hover or select a paragraph/line to pin', 'rose');
      return;
    }

    // Alt+P: Pinned Argument Scratchpad Drawer
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyP') {
      e.preventDefault();
      openPins();
      return;
    }

    // Alt+B: Bionic Anchor Reading
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyB') {
      e.preventDefault();
      toggleBionic();
      return;
    }

    // Alt+R: Smooth Reading Ruler & Focus Dimmer
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyR') {
      e.preventDefault();
      toggleRuler();
      return;
    }

    // Alt+/: Shortcut Matrix
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      openShortcuts();
      return;
    }

    // ? outside inputs: Shortcut Matrix
    if (!inField && !e.altKey && !e.ctrlKey && !e.metaKey && e.key === '?') {
      e.preventDefault();
      openShortcuts();
    }
  }

  function onDocumentClick(e) {
    if (state.ui.themeOpen && state.ui.themeEl && !state.ui.themeEl.contains(e.target)) {
      // Ignore the same click tick that opened the popover from an external trigger button
      if (Date.now() - state.ui.themeOpenedAt < 80) return;
      if (e.target && e.target.closest && e.target.closest('[data-syn-trigger="theme"]')) return;
      openThemeLab(false);
    }
  }

  function wireStudioBus() {
    if (!root.StudioBus || typeof root.StudioBus.on !== 'function') return;
    const setPara = (p) => {
      if (p && p.p_id) state.activeContext = { kind: 'para', id: p.p_id, p_id: p.p_id };
    };
    const setLine = (p) => {
      const lid = p && (p.line_id || p.l_id);
      if (lid) state.activeContext = { kind: 'line', id: lid, p_id: p.p_id || null };
    };
    const setModel = (p) => {
      if (p && p.term) state.activeContext = { kind: 'model', id: p.term, p_id: null };
    };
    root.StudioBus.on('para:select', setPara);
    root.StudioBus.on('para:selected', setPara);
    root.StudioBus.on('selectLine', setLine);
    root.StudioBus.on('lineSelected', setLine);
    root.StudioBus.on('model:select', setModel);
    root.StudioBus.on('tab:change', () => {
      state.laser.pendingRatio = computeScrollRatio(document);
      if (!state.laser.rafId) state.laser.rafId = requestAnimationFrame(paintLaser);
      if (state.prefs.bionic) setTimeout(() => applyBionicPass(document), 120);
    });
  }

  // ------------------------------------------------------------------------
  // 11. BOOT & PUBLIC API
  // ------------------------------------------------------------------------
  function init() {
    injectStyles();
    ensureProgressLaser();
    applyPrefsToDom();
    wireStudioBus();

    document.addEventListener('mouseover', onGlobalMouseOver, true);
    document.addEventListener('mouseout', onGlobalMouseOut, true);
    document.addEventListener('scroll', onAnyScroll, { capture: true, passive: true });
    document.addEventListener('keydown', onKeyDown, false);
    document.addEventListener('click', onDocumentClick, false);

    state.laser.pendingRatio = computeScrollRatio(document);
    paintLaser();
  }

  root.SynapticHUD = {
    openThemeLab,
    openPins,
    pinItem,
    toggleBionic,
    toggleRuler,
    openShortcuts,
    getPrefs,
    // Convenience API
    closeAll,
    getPins,
    removePin,
    setTheme,
    resetPrefs,
    stopSpeech,
    refreshIndex: () => ensureIndex(true)
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
