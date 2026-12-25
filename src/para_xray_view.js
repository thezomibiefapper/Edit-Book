/**
 * ANTI-PHILOSOPHY v28 — Tab 3: One-Paragraph Deep Analysis ("Para X-Ray")
 * Modular drop-in view component exposing `window.ParaXRayView`.
 *
 * Expects:
 *   - `container`: DOM element to mount into
 *   - `data`: `{ bookGraph, lexicon }` (or `book_graph.json` directly)
 *   - Optional `window.StudioBus` with `on(event, fn)`, `emit(event, payload)`
 *
 * Events emitted on `window.StudioBus`:
 *   - `para:selected`     -> { p_id, section, source: 'paraxray' }
 *   - `tab:switch`        -> { tab: 'line-analysis', p_id, line_id, text }
 *   - `toast`             -> { message, tone: 'info' | 'ok' | 'warn' }
 *
 * Events listened to on `window.StudioBus`:
 *   - `para:select` / `select:para` / `para:selected` (if source !== 'paraxray')
 *   - `xray:open`
 *
 * Zero alert()/confirm()/prompt(). Safe try/catch localStorage persistence.
 */
(function () {
  'use strict';

  const STORAGE_KEY_PINS = 'ap_v28_paraxray_pins_v1';
  const STORAGE_KEY_LAST = 'ap_v28_paraxray_last_pid_v1';

  const SPINE_QUICK_JUMPS = [
    { p_id: 'P0896-0a0409', label: 'MMP 3 Gears', hint: 'CH10 · in:56' },
    { p_id: 'P0508-f95874', label: '4 Freedoms', hint: 'CH05 · comp:15.0' },
    { p_id: 'P0622-fe565f', label: "Hume's Guillotine", hint: 'CH06 · comp:14.5' },
    { p_id: 'P0139-9edd2e', label: 'Rat vs Emp Synth', hint: 'CH01 · LBR:10' },
    { p_id: 'P0597-80b75c', label: 'The Missing If', hint: 'CH06 · LBR:10' },
    { p_id: 'P1091-f1586c', label: 'DID Breaks Parfit', hint: 'CH13 · LBR:10' },
    { p_id: 'P0417-ec02b6', label: 'Max Blast (169)', hint: 'CH04 · in:43' },
    { p_id: 'P1149-a76944', label: 'Full Stack Arch', hint: 'CH14 · LBR:10' }
  ];

  const LINE_ROLE_META = {
    thesis:     { label: 'THESIS',     color: '#fbbf24', bg: 'rgba(251,191,36,0.14)', border: 'rgba(251,191,36,0.55)' },
    definition: { label: 'DEFINITION', color: '#38bdf8', bg: 'rgba(56,189,248,0.13)', border: 'rgba(56,189,248,0.50)' },
    punchline:  { label: 'PUNCHLINE',  color: '#fb7185', bg: 'rgba(251,113,133,0.14)', border: 'rgba(251,113,133,0.55)' },
    evidence:   { label: 'EVIDENCE',   color: '#34d399', bg: 'rgba(52,211,153,0.12)', border: 'rgba(52,211,153,0.48)' },
    rebuttal:   { label: 'REBUTTAL',   color: '#c084fc', bg: 'rgba(192,132,252,0.13)', border: 'rgba(192,132,252,0.50)' },
    objection:  { label: 'OBJECTION',  color: '#f97316', bg: 'rgba(249,115,22,0.13)', border: 'rgba(249,115,22,0.50)' },
    callback:   { label: 'CALLBACK',   color: '#94a3b8', bg: 'rgba(148,163,184,0.15)', border: 'rgba(148,163,184,0.48)' }
  };

  const AI_SLOP_WORDS = [
    'delve', 'tapestry', 'testament', 'underscore', 'underscores', 'nuanced',
    'multifaceted', 'realm', 'beacon', 'crucial', 'pivotal', 'landscape',
    'navigate', 'interplay', 'symphony', 'intricate', 'holistic', 'foster',
    'embark', 'unveil', 'myriad', 'plethora', 'paradigm shift', 'game-changer',
    'at its core', 'in conclusion', 'it is worth noting', 'furthermore', 'moreover'
  ];

  // Safe localStorage helpers
  function safeStorageGet(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // ignore quota / private mode failures
    }
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function countWords(text) {
    const trimmed = String(text || '').trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  // SHA-256 6-char hex hash via Web Crypto (with deterministic FNV-1a fallback if insecure context)
  async function sha256Hex6(text) {
    const input = String(text || '');
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        const bytes = new TextEncoder().encode(input);
        const digest = await window.crypto.subtle.digest('SHA-256', bytes);
        const arr = Array.from(new Uint8Array(digest));
        return arr.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 6);
      }
    } catch (_) {
      // fall through
    }
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
  }

  function runHygieneAudit(text) {
    const s = String(text || '');
    const emDashes = (s.match(/—/g) || []).length;
    const enDashes = (s.match(/–/g) || []).length;
    const straightQuotes = (s.match(/["']/g) || []).length;
    const backticks = (s.match(/`/g) || []).length;
    const doubleSpaces = (s.match(/  +/g) || []).length;
    const lowerAfterPeriod = (s.match(/[.!?]\s+[a-z]/g) || []).length;

    const slopHits = [];
    const lower = s.toLowerCase();
    for (let i = 0; i < AI_SLOP_WORDS.length; i++) {
      const term = AI_SLOP_WORDS[i];
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('\\b' + escaped + '\\b', 'gi');
      const m = lower.match(re);
      if (m && m.length) slopHits.push({ term, count: m.length });
    }

    const totalIssues =
      emDashes + enDashes + straightQuotes + backticks + doubleSpaces + lowerAfterPeriod +
      slopHits.reduce((acc, x) => acc + x.count, 0);

    return {
      emDashes,
      enDashes,
      straightQuotes,
      backticks,
      doubleSpaces,
      lowerAfterPeriod,
      slopHits,
      totalIssues
    };
  }

  // Line-level diff (LCS-lite fallback: prefix/suffix + word delta preview)
  function buildSimpleDiff(origText, newText) {
    const a = String(origText || '').split(/\n+/);
    const b = String(newText || '').split(/\n+/);
    const maxLen = Math.max(a.length, b.length);
    const rows = [];
    for (let i = 0; i < maxLen; i++) {
      const la = a[i];
      const lb = b[i];
      if (la === lb) {
        if (la != null) rows.push({ kind: 'same', text: la });
      } else {
        if (la != null) rows.push({ kind: 'del', text: la });
        if (lb != null) rows.push({ kind: 'add', text: lb });
      }
    }
    return rows;
  }

  function injectStyles() {
    if (document.getElementById('paraxray-styles-v1')) return;
    const style = document.createElement('style');
    style.id = 'paraxray-styles-v1';
    style.textContent = `
      .pxr-root {
        --pxr-bg: #0f1117;
        --pxr-surface: #161922;
        --pxr-surface-2: #1c202c;
        --pxr-border: rgba(148,163,184,0.16);
        --pxr-text: #e2e8f0;
        --pxr-muted: #94a3b8;
        --pxr-gold: #f59e0b;
        --pxr-accent: #38bdf8;
        --pxr-danger: #fb7185;
        --pxr-ok: #34d399;
        color: var(--pxr-text);
        background: var(--pxr-bg);
        font-family: Inter, system-ui, -apple-system, sans-serif;
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
        min-height: 100%;
        box-sizing: border-box;
      }
      .pxr-root *, .pxr-root *::before, .pxr-root *::after { box-sizing: border-box; }
      .pxr-card {
        background: var(--pxr-surface);
        border: 1px solid var(--pxr-border);
        border-radius: 12px;
        padding: 14px 16px;
      }
      .pxr-selector-bar {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .pxr-selector-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
      }
      .pxr-search-wrap {
        position: relative;
        flex: 1 1 280px;
        min-width: 220px;
      }
      .pxr-input, .pxr-select, .pxr-textarea {
        width: 100%;
        background: var(--pxr-surface-2);
        color: var(--pxr-text);
        border: 1px solid var(--pxr-border);
        border-radius: 8px;
        padding: 8px 11px;
        font-size: 13px;
        outline: none;
      }
      .pxr-input:focus, .pxr-select:focus, .pxr-textarea:focus {
        border-color: var(--pxr-accent);
        box-shadow: 0 0 0 2px rgba(56,189,248,0.18);
      }
      .pxr-select { width: auto; min-width: 150px; cursor: pointer; }
      .pxr-btn {
        background: var(--pxr-surface-2);
        color: var(--pxr-text);
        border: 1px solid var(--pxr-border);
        border-radius: 8px;
        padding: 7px 11px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: border-color .15s, background .15s, color .15s;
        white-space: nowrap;
      }
      .pxr-btn:hover { border-color: var(--pxr-accent); background: #222736; }
      .pxr-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .pxr-btn-gold { border-color: rgba(245,158,11,0.55); color: #fcd34d; background: rgba(245,158,11,0.12); }
      .pxr-btn-accent { border-color: rgba(56,189,248,0.55); color: #7dd3fc; background: rgba(56,189,248,0.12); }
      .pxr-dropdown {
        position: absolute;
        top: calc(100% + 4px);
        left: 0;
        right: 0;
        max-height: 300px;
        overflow-y: auto;
        background: #141824;
        border: 1px solid rgba(56,189,248,0.35);
        border-radius: 10px;
        z-index: 40;
        box-shadow: 0 18px 40px rgba(0,0,0,0.45);
      }
      .pxr-drop-item {
        padding: 8px 11px;
        cursor: pointer;
        border-bottom: 1px solid rgba(148,163,184,0.08);
        font-size: 12px;
      }
      .pxr-drop-item:hover, .pxr-drop-item.active { background: rgba(56,189,248,0.14); }
      .pxr-chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .pxr-chip {
        font-size: 11px;
        padding: 4px 9px;
        border-radius: 999px;
        border: 1px solid var(--pxr-border);
        background: var(--pxr-surface-2);
        color: var(--pxr-muted);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .pxr-chip:hover { color: var(--pxr-text); border-color: var(--pxr-accent); }
      .pxr-chip.is-active { color: #fef08a; border-color: rgba(251,191,36,0.55); background: rgba(251,191,36,0.12); }
      .pxr-chip-label { font-size: 10px; letter-spacing: .06em; text-transform: uppercase; color: var(--pxr-muted); font-weight: 700; margin-right: 2px; }

      .pxr-main-grid {
        display: grid;
        grid-template-columns: minmax(0, 1.55fr) minmax(300px, 0.95fr);
        gap: 14px;
        align-items: start;
      }
      @media (max-width: 1040px) {
        .pxr-main-grid { grid-template-columns: 1fr; }
      }

      .pxr-meta-header {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        justify-content: space-between;
        padding-bottom: 10px;
        margin-bottom: 12px;
        border-bottom: 1px solid var(--pxr-border);
      }
      .pxr-pid {
        font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
        font-size: 15px;
        font-weight: 700;
        color: #f8fafc;
        letter-spacing: 0.02em;
      }
      .pxr-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11px;
        font-weight: 700;
        padding: 3px 8px;
        border-radius: 999px;
        border: 1px solid var(--pxr-border);
        background: var(--pxr-surface-2);
        color: var(--pxr-text);
      }
      .pxr-badge-gold { color: #fcd34d; border-color: rgba(245,158,11,0.55); background: rgba(245,158,11,0.14); }
      .pxr-badge-open { color: #6ee7b7; border-color: rgba(52,211,153,0.45); background: rgba(52,211,153,0.10); }
      .pxr-badge-flag { color: #fda4af; border-color: rgba(251,113,133,0.5); background: rgba(251,113,133,0.13); font-family: ui-monospace, monospace; font-size: 10px; }

      .pxr-summary {
        font-size: 13px;
        color: #cbd5e1;
        background: rgba(15,23,42,0.55);
        border-left: 3px solid var(--pxr-accent);
        padding: 9px 12px;
        border-radius: 0 8px 8px 0;
        margin-bottom: 14px;
        line-height: 1.5;
      }
      .pxr-prose-stage {
        font-family: Georgia, 'Iowan Old Style', 'Palatino Linotype', Cambria, serif;
        font-size: 17px;
        line-height: 1.82;
        color: #f1f5f9;
        padding: 6px 2px;
      }
      .pxr-line {
        display: inline;
        padding: 2px 4px;
        margin: 0 1px;
        border-radius: 5px;
        cursor: pointer;
        border-bottom: 2px solid transparent;
        transition: background .14s, border-color .14s;
      }
      .pxr-line:hover { background: rgba(148,163,184,0.16); }
      .pxr-line.is-selected { outline: 1px solid rgba(56,189,248,0.8); background: rgba(56,189,248,0.18) !important; }
      .pxr-role-pip {
        font-family: Inter, system-ui, sans-serif;
        font-size: 9px;
        font-weight: 800;
        letter-spacing: .05em;
        padding: 1px 5px;
        border-radius: 4px;
        margin-right: 4px;
        vertical-align: 2px;
      }
      .pxr-hover-bar {
        margin-top: 12px;
        min-height: 28px;
        padding: 6px 10px;
        border-radius: 8px;
        background: rgba(15,23,42,0.6);
        border: 1px dashed rgba(148,163,184,0.22);
        font-size: 12px;
        color: var(--pxr-muted);
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .pxr-popover {
        margin-top: 10px;
        padding: 11px 13px;
        border-radius: 10px;
        background: #131826;
        border: 1px solid rgba(56,189,248,0.45);
        font-size: 12px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .pxr-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid var(--pxr-border);
      }
      .pxr-concepts {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid var(--pxr-border);
      }
      .pxr-concept-pill {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(56,189,248,0.12);
        border: 1px solid rgba(56,189,248,0.35);
        color: #bae6fd;
      }
      .pxr-concept-pill.ref {
        background: rgba(148,163,184,0.1);
        border-color: rgba(148,163,184,0.3);
        color: #cbd5e1;
      }

      /* Dashboard */
      .pxr-dash { display: flex; flex-direction: column; gap: 12px; }
      .pxr-gauge-row { display: grid; grid-template-columns: 116px 1fr; gap: 12px; align-items: center; }
      .pxr-balance-bar {
        display: flex;
        height: 10px;
        border-radius: 999px;
        overflow: hidden;
        background: rgba(148,163,184,0.14);
        margin: 6px 0;
      }
      .pxr-hop-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .pxr-hop-box {
        background: var(--pxr-surface-2);
        border: 1px solid var(--pxr-border);
        border-radius: 8px;
        padding: 8px;
        text-align: center;
      }
      .pxr-hop-val { font-size: 18px; font-weight: 800; font-family: ui-monospace, monospace; }
      .pxr-hop-lbl { font-size: 10px; color: var(--pxr-muted); text-transform: uppercase; letter-spacing: .05em; }
      .pxr-hygiene-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; font-size: 11px; }
      .pxr-hyg-item {
        display: flex;
        justify-content: space-between;
        padding: 5px 8px;
        border-radius: 7px;
        background: var(--pxr-surface-2);
        border: 1px solid var(--pxr-border);
      }
      .pxr-hyg-item.warn { border-color: rgba(251,113,133,0.45); color: #fda4af; background: rgba(251,113,133,0.09); }
      .pxr-hyg-item.ok { color: #86efac; }

      /* Dependency flow */
      .pxr-flow-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 230px minmax(0, 1fr);
        gap: 12px;
        align-items: start;
      }
      @media (max-width: 960px) {
        .pxr-flow-grid { grid-template-columns: 1fr; }
      }
      .pxr-flow-col { display: flex; flex-direction: column; gap: 7px; max-height: 360px; overflow-y: auto; padding-right: 2px; }
      .pxr-flow-center {
        background: linear-gradient(180deg, rgba(56,189,248,0.16), rgba(245,158,11,0.10));
        border: 1px solid rgba(56,189,248,0.55);
        border-radius: 12px;
        padding: 14px;
        text-align: center;
      }
      .pxr-node-card {
        background: var(--pxr-surface-2);
        border: 1px solid var(--pxr-border);
        border-radius: 9px;
        padding: 8px 10px;
        cursor: pointer;
        transition: border-color .14s, transform .14s;
        text-align: left;
      }
      .pxr-node-card:hover { border-color: var(--pxr-accent); transform: translateY(-1px); }
      .pxr-node-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-family: ui-monospace, monospace; font-size: 11px; }
      .pxr-node-edge { font-size: 10px; color: #7dd3fc; margin-top: 3px; }
      .pxr-node-sum { font-size: 11px; color: var(--pxr-muted); margin-top: 3px; line-height: 1.35; }
      .pxr-node-card.is-dangling { opacity: 0.6; cursor: default; border-style: dashed; }

      /* Sandbox */
      .pxr-sandbox-body { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
      .pxr-textarea {
        font-family: Georgia, Cambria, serif;
        font-size: 15px;
        line-height: 1.65;
        min-height: 150px;
        resize: vertical;
      }
      .pxr-diff-box {
        background: #0b0e14;
        border: 1px solid var(--pxr-border);
        border-radius: 8px;
        padding: 10px;
        font-family: ui-monospace, monospace;
        font-size: 11.5px;
        line-height: 1.5;
        max-height: 220px;
        overflow-y: auto;
      }
      .pxr-diff-del { color: #fda4af; background: rgba(251,113,133,0.12); padding: 2px 6px; border-radius: 4px; margin-bottom: 3px; }
      .pxr-diff-add { color: #86efac; background: rgba(52,211,153,0.12); padding: 2px 6px; border-radius: 4px; margin-bottom: 3px; }
      .pxr-diff-same { color: #94a3b8; padding: 2px 6px; }
      .pxr-toast-inline { font-size: 11.5px; color: #6ee7b7; font-weight: 600; }
      .pxr-section-title { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: var(--pxr-muted); font-weight: 700; margin: 0 0 8px 0; }
      /* [AP_TAB7_HOOK:para_css] */
      .pxr-intel-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 4px 9px; border-radius: 999px; border: 1px solid rgba(56,189,248,0.38); background: rgba(56,189,248,0.09); color: #bae6fd; cursor: pointer; white-space: nowrap; transition: border-color .15s, background .15s; }
      .pxr-intel-pill:hover { border-color: #38bdf8; background: rgba(56,189,248,0.18); }
      .pxr-intel-stale-dot { display: inline-flex; align-items: center; gap: 3px; color: #fbbf24; font-weight: 700; margin-left: 2px; }
      .pxr-intel-stale-dot::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: #f59e0b; display: inline-block; }
      .pxr-audit-wrap { position: relative; display: inline-flex; }
      .pxr-audit-menu { position: absolute; top: calc(100% + 5px); right: 0; min-width: 175px; background: #141824; border: 1px solid rgba(245,158,11,0.45); border-radius: 9px; padding: 4px; z-index: 60; box-shadow: 0 12px 28px rgba(0,0,0,0.5); display: flex; flex-direction: column; gap: 2px; }
      .pxr-audit-item { text-align: left; background: transparent; border: none; color: #e2e8f0; font-size: 11.5px; font-weight: 500; padding: 6px 9px; border-radius: 6px; cursor: pointer; white-space: nowrap; }
      .pxr-audit-item:hover { background: rgba(245,158,11,0.16); color: #fde68a; }

      .pxr-deep-audit { margin-top: 12px; padding: 14px 16px; border-radius: 10px; border: 1px solid rgba(148,163,184,0.22); background: linear-gradient(180deg, rgba(15,23,42,0.92), rgba(15,23,42,0.78)); display: flex; flex-direction: column; gap: 10px; }
      .pxr-deep-audit.sev-high { border-color: rgba(248,113,113,0.55); box-shadow: inset 3px 0 0 #ef4444; }
      .pxr-deep-audit.sev-med { border-color: rgba(251,191,36,0.45); box-shadow: inset 3px 0 0 #f59e0b; }
      .pxr-deep-audit.sev-ok { border-color: rgba(52,211,153,0.32); box-shadow: inset 3px 0 0 #10b981; }
      .pxr-da-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
      .pxr-da-verdict { font-size: 13px; line-height: 1.55; color: #f1f5f9; }
      .pxr-da-tags { display: flex; flex-wrap: wrap; gap: 5px; }
      .pxr-da-tag { font-size: 10px; font-family: ui-monospace,monospace; padding: 2px 7px; border-radius: 999px; background: rgba(148,163,184,0.14); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.22); }
      .pxr-da-tag.tag-bad { background: rgba(239,68,68,0.16); color: #fca5a5; border-color: rgba(239,68,68,0.4); }
      .pxr-da-tag.tag-gold { background: rgba(245,158,11,0.18); color: #fde68a; border-color: rgba(245,158,11,0.45); }
      .pxr-da-conns { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; border-top: 1px dashed rgba(148,163,184,0.2); }
      .pxr-da-conn { font-size: 12px; line-height: 1.45; color: #cbd5e1; display: flex; flex-direction: column; gap: 2px; padding: 7px 10px; border-radius: 7px; background: rgba(30,41,59,0.65); border: 1px solid rgba(148,163,184,0.14); }
      .pxr-da-conn-top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .pxr-da-rel { font-size: 10px; font-weight: 700; font-family: ui-monospace,monospace; padding: 1px 6px; border-radius: 4px; background: rgba(56,189,248,0.16); color: #7dd3fc; }
      .pxr-da-rel.rel-CONTRADICTS { background: rgba(239,68,68,0.2); color: #fca5a5; }
      .pxr-da-rel.rel-CONFIRMS { background: rgba(16,185,129,0.2); color: #6ee7b7; }
      .pxr-da-rel.rel-PRECEDES { background: rgba(245,158,11,0.2); color: #fcd34d; }
      .pxr-da-link { color: #38bdf8; text-decoration: underline; font-size: 11px; margin-left: auto; }
      .pxr-da-action-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 8px; background: rgba(2,6,23,0.55); border: 1px solid rgba(56,189,248,0.24); }
      .pxr-da-action-txt { font-size: 12px; color: #e2e8f0; flex: 1 1 280px; line-height: 1.45; }
    `;
    document.head.appendChild(style);
  }

  function buildGraphIndexes(bookGraph) {
    const paragraphs = Array.isArray(bookGraph.paragraphs) ? bookGraph.paragraphs : [];
    const edges = Array.isArray(bookGraph.edges) ? bookGraph.edges : [];
    const byId = new Map();
    const indexById = new Map();
    const sectionOrder = [];
    const sectionsSeen = new Set();

    paragraphs.forEach((p, idx) => {
      byId.set(p.p_id, p);
      indexById.set(p.p_id, idx);
      if (!sectionsSeen.has(p.section)) {
        sectionsSeen.add(p.section);
        sectionOrder.push(p.section);
      }
    });

    // upstream[id] = array of { id, concept, type, origin }
    // downstream[id] = array of { id, concept, type, origin }
    const upstream = new Map();
    const downstream = new Map();
    const addEdge = (map, fromId, item) => {
      if (!map.has(fromId)) map.set(fromId, []);
      const list = map.get(fromId);
      const existing = list.find((x) => x.id === item.id);
      if (existing) {
        if (item.concept && !existing.concepts.includes(item.concept)) {
          existing.concepts.push(item.concept);
        }
        return;
      }
      list.push({
        id: item.id,
        concepts: item.concept ? [item.concept] : [],
        type: item.type || 'narrative',
        dangling: !byId.has(item.id)
      });
    };

    // 1. Typed graph edges
    //    depends_on: source depends on target => target is upstream of source; source is downstream of target
    //    foreshadows: source foreshadows target => source is upstream of target; target is downstream of source
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!e || !e.source || !e.target) continue;
      if (e.type === 'depends_on') {
        addEdge(upstream, e.source, { id: e.target, concept: e.concept, type: 'depends_on' });
        addEdge(downstream, e.target, { id: e.source, concept: e.concept, type: 'depends_on' });
      } else if (e.type === 'foreshadows') {
        addEdge(downstream, e.source, { id: e.target, concept: e.concept, type: 'foreshadows' });
        addEdge(upstream, e.target, { id: e.source, concept: e.concept, type: 'foreshadows' });
      }
    }

    // 2. Paragraph-level curated narrative links (depends_on / sets_up)
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      const deps = Array.isArray(p.depends_on) ? p.depends_on : [];
      for (let j = 0; j < deps.length; j++) {
        addEdge(upstream, p.p_id, { id: deps[j], concept: 'prereq', type: 'depends_on' });
        if (byId.has(deps[j])) {
          addEdge(downstream, deps[j], { id: p.p_id, concept: 'sets_up', type: 'sets_up' });
        }
      }
      const sets = Array.isArray(p.sets_up) ? p.sets_up : [];
      for (let j = 0; j < sets.length; j++) {
        addEdge(downstream, p.p_id, { id: sets[j], concept: 'sets_up', type: 'sets_up' });
        if (byId.has(sets[j])) {
          addEdge(upstream, sets[j], { id: p.p_id, concept: 'prereq', type: 'depends_on' });
        }
      }
    }

    return { paragraphs, edges, byId, indexById, sectionOrder, upstream, downstream };
  }

  function computeMultiHop(startId, adjMap, maxHops) {
    const seen = new Set([startId]);
    let frontier = [startId];
    const perHop = [];
    const byHop = {};

    for (let h = 1; h <= maxHops; h++) {
      const nextIds = [];
      const hopItems = [];
      for (let i = 0; i < frontier.length; i++) {
        const cur = frontier[i];
        const neighbors = adjMap.get(cur) || [];
        for (let j = 0; j < neighbors.length; j++) {
          const n = neighbors[j];
          if (!seen.has(n.id)) {
            seen.add(n.id);
            hopItems.push({ ...n, hop: h, via: cur });
            if (!n.dangling) nextIds.push(n.id);
          }
        }
      }
      perHop.push(hopItems.length);
      byHop[h] = hopItems;
      frontier = nextIds;
    }

    return {
      perHop,
      byHop,
      total: perHop.reduce((a, b) => a + b, 0)
    };
  }

  function buildRadialGaugeSvg(rank, composite) {
    const r = 44;
    const c = 2 * Math.PI * r;
    const pct = Math.max(0, Math.min(1, Number(rank || 0) / 10));
    const dashOffset = (c * (1 - pct)).toFixed(2);
    const stroke = rank >= 9 ? '#fb7185' : rank >= 7 ? '#fbbf24' : rank >= 5 ? '#38bdf8' : '#64748b';
    return `
      <svg viewBox="0 0 112 112" width="112" height="112" aria-label="Load bearing rank gauge">
        <circle cx="56" cy="56" r="${r}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="10" />
        <circle cx="56" cy="56" r="${r}" fill="none" stroke="${stroke}" stroke-width="10"
          stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${dashOffset}"
          transform="rotate(-90 56 56)" style="transition: stroke-dashoffset .45s ease, stroke .25s ease;" />
        <text x="56" y="52" text-anchor="middle" fill="#f8fafc" font-size="24" font-weight="800" font-family="ui-monospace, monospace">${esc(rank)}</text>
        <text x="56" y="69" text-anchor="middle" fill="#94a3b8" font-size="10" font-weight="700" letter-spacing="0.08em">LBR / 10</text>
        <text x="56" y="83" text-anchor="middle" fill="${stroke}" font-size="10" font-weight="700" font-family="ui-monospace, monospace">⚡${esc(composite)}</text>
      </svg>
    `;
  }

  function getParaIntelMap() {
    if (window.PARA_INTEL && typeof window.PARA_INTEL === 'object') return window.PARA_INTEL;
    try {
      const el = document.getElementById('data-para-intel');
      if (el && el.textContent) {
        window.PARA_INTEL = JSON.parse(el.textContent);
        return window.PARA_INTEL;
      }
    } catch (_) {}
    window.PARA_INTEL = {};
    return window.PARA_INTEL;
  }

  function matchesAuditFilter(p, auditFilter) {
    if (!auditFilter || auditFilter === 'ALL') return true;
    const intel = getParaIntelMap()[p.p_id];
    if (!intel) return false;
    if (auditFilter === 'HIGH60') return Number(intel.harsh_score || 0) >= 60;
    if (auditFilter === 'HIGH75') return Number(intel.harsh_score || 0) >= 75;
    if (auditFilter === 'VOICE_GOLD') return Array.isArray(intel.flaw_tags) && intel.flaw_tags.includes('VOICE_GOLD');
    if (auditFilter === 'HAS_SOURCES') return Array.isArray(intel.external_connections) && intel.external_connections.length > 0;
    return intel.verdict === auditFilter;
  }

  function fuzzyScore(p, q) {
    if (!q) return 1;
    const needle = q.toLowerCase();
    const pid = (p.p_id || '').toLowerCase();
    if (pid === needle) return 1000;
    if (pid.includes(needle)) return 500;
    const ci = (p.concepts_introduced || []).join(' ').toLowerCase();
    if (ci.includes(needle)) return 300;
    const cr = (p.concepts_referenced || []).join(' ').toLowerCase();
    if (cr.includes(needle)) return 180;
    const sum = (p.summary || '').toLowerCase();
    if (sum.includes(needle)) return 120;
    const sub = (p.subheading || '').toLowerCase();
    if (sub.includes(needle)) return 90;
    const body = (p.lines || []).map((l) => l.text).join(' ').toLowerCase();
    if (body.includes(needle)) return 60;
    return 0;
  }

  const ParaXRayView = {
    _state: null,

    mount(container, data) {
      if (!container) return;
      injectStyles();

      const bookGraph = (data && data.bookGraph) ? data.bookGraph : data;
      const lexicon = (data && data.lexicon) ? data.lexicon : (bookGraph && bookGraph.lexicon ? bookGraph.lexicon : []);
      const idx = buildGraphIndexes(bookGraph || { paragraphs: [], edges: [] });

      const savedPins = safeStorageGet(STORAGE_KEY_PINS, []);
      const lastPid = safeStorageGet(STORAGE_KEY_LAST, null);
      const initialPid = (lastPid && idx.byId.has(lastPid))
        ? lastPid
        : (idx.byId.has('P0896-0a0409') ? 'P0896-0a0409' : (idx.paragraphs[0] && idx.paragraphs[0].p_id));

      this._state = {
        container,
        idx,
        lexicon,
        currentPid: initialPid,
        chapterFilter: 'ALL',
        auditFilter: 'ALL',
        searchQuery: '',
        searchOpen: false,
        hopDepth: 1,
        selectedLineId: null,
        pins: new Set(Array.isArray(savedPins) ? savedPins : []),
        sandboxOpen: false,
        auditMenuOpen: false, /* [AP_TAB7_HOOK:para_state] */
        sandboxText: '',
        sandboxHash: '',
        origHash: '',
        statusMsg: '',
        busHandlers: []
      };

      this._bindGlobalEvents();
      this._bindStudioBus();
      this._syncSandboxToCurrent();
      this.render();
    },

    unmount() {
      if (!this._state) return;
      if (this._state.keyHandler) {
        window.removeEventListener('keydown', this._state.keyHandler);
      }
      if (window.StudioBus && typeof window.StudioBus.off === 'function') {
        this._state.busHandlers.forEach(([ev, fn]) => window.StudioBus.off(ev, fn));
      }
      this._state = null;
    },

    selectParagraph(p_id, opts) {
      const st = this._state;
      if (!st || !st.idx.byId.has(p_id)) return;
      st.currentPid = p_id;
      st.selectedLineId = null;
      st.searchOpen = false;
      st.auditMenuOpen = false; /* [AP_TAB7_HOOK:para_reset] */
      st.statusMsg = '';
      safeStorageSet(STORAGE_KEY_LAST, p_id);
      this._syncSandboxToCurrent();
      this.render();

      if ((!opts || !opts.silent) && window.StudioBus && typeof window.StudioBus.emit === 'function') {
        const p = st.idx.byId.get(p_id);
        window.StudioBus.emit('para:selected', { p_id, section: p.section, source: 'paraxray' });
      }
    },

    stepParagraph(delta) {
      const st = this._state;
      if (!st) return;
      const list = st.idx.paragraphs.filter((p) =>
        (st.chapterFilter === 'ALL' || p.section === st.chapterFilter) && matchesAuditFilter(p, st.auditFilter)
      );
      if (!list.length) return;
      const pos = list.findIndex((p) => p.p_id === st.currentPid);
      const nextPos = pos < 0 ? 0 : Math.max(0, Math.min(list.length - 1, pos + delta));
      if (list[nextPos] && list[nextPos].p_id !== st.currentPid) {
        this.selectParagraph(list[nextPos].p_id);
      }
    },

    _syncSandboxToCurrent() {
      const st = this._state;
      if (!st) return;
      const p = st.idx.byId.get(st.currentPid);
      const text = p ? (p.lines || []).map((l) => l.text).join('\n') : '';
      st.sandboxText = text;
      const targetPid = st.currentPid;
      sha256Hex6(text).then((h) => {
        if (this._state && this._state.currentPid === targetPid) {
          this._state.origHash = h;
          this._state.sandboxHash = h;
          const origEl = st.container.querySelector('[data-pxr-orig-hash]');
          const curEl = st.container.querySelector('[data-pxr-cur-hash]');
          if (origEl) origEl.textContent = h;
          if (curEl) curEl.textContent = h;
        }
      });
    },

    _bindGlobalEvents() {
      const st = this._state;
      st.keyHandler = (e) => {
        if (!this._state) return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === '[') {
          e.preventDefault();
          this.stepParagraph(-1);
        } else if (e.key === ']') {
          e.preventDefault();
          this.stepParagraph(1);
        }
      };
      window.addEventListener('keydown', st.keyHandler);
    },

    _bindStudioBus() {
      const st = this._state;
      if (!window.StudioBus || typeof window.StudioBus.on !== 'function') return;
      const onSelect = (payload) => {
        if (!payload || payload.source === 'paraxray') return;
        const pid = typeof payload === 'string' ? payload : payload.p_id;
        if (pid && this._state && this._state.idx.byId.has(pid)) {
          this.selectParagraph(pid, { silent: true });
        }
      };
      ['para:select', 'select:para', 'para:selected', 'xray:open'].forEach((ev) => {
        window.StudioBus.on(ev, onSelect);
        st.busHandlers.push([ev, onSelect]);
      });
      /* [AP_TAB7_HOOK:para_bus] */
      const onIntelUpdated = () => { if (this._state) this.render(); };
      window.StudioBus.on('intel:updated', onIntelUpdated);
      st.busHandlers.push(['intel:updated', onIntelUpdated]);
    },

    _buildAiBrief(p, downBlast) {
      const vpWarn = p.voice_protected
        ? 'WARNING: VOICE-PROTECTED PARAGRAPH (AN / CH01-CH04 / protected anchor). Preserve author cadence, punchlines, and raw idiom. Do NOT sanitize or smooth tone.'
        : 'OPEN FOR REVISION (voice_protected: false). Still verify philosophical rigor and terminology consistency.';
      const flags = (p.structural_flags && p.structural_flags.length)
        ? p.structural_flags.map((f) => '  - ' + f).join('\n')
        : '  - None';
      const downList = [];
      for (let h = 1; h <= 3; h++) {
        (downBlast.byHop[h] || []).slice(0, 12).forEach((n) => {
          const np = this._state.idx.byId.get(n.id);
          downList.push(`  - [H${h}] ${n.id} (${np ? np.section : 'MISSING'}) via [${n.concepts.join(', ') || n.type}]`);
        });
      }
      const hyg = runHygieneAudit(this._state.sandboxText);
      return [
        `=== AI PRE-EDIT BRIEF: ${p.p_id} (${p.section} · ${p.section_title}) ===`,
        `Role: ${p.role} | LBR: ${p.load_bearing_rank}/10 | Composite: ${p.composite_score} | Words: ${countWords(this._state.sandboxText)} (orig ${p.word_count})`,
        `SHA-256(6): orig=${this._state.origHash || 'pending'} -> draft=${this._state.sandboxHash || 'pending'}`,
        vpWarn,
        `Summary: ${p.summary}`,
        `Concepts Introduced: ${(p.concepts_introduced || []).join(', ') || 'None'}`,
        `Concepts Referenced: ${(p.concepts_referenced || []).join(', ') || 'None'}`,
        `Structural Flags:\n${flags}`,
        `Downstream Blast Radius: 1h=${downBlast.perHop[0]} | 2h=${downBlast.perHop[1]} | 3h=${downBlast.perHop[2]} (total ${downBlast.total})`,
        downList.length ? `Top Affected Downstream Nodes:\n${downList.join('\n')}` : 'Top Affected Downstream Nodes:\n  - None',
        `Draft Hygiene Issues: ${hyg.totalIssues} (em-dash:${hyg.emDashes}, straight-quote:${hyg.straightQuotes}, backticks:${hyg.backticks}, double-space:${hyg.doubleSpaces}, lower-after-period:${hyg.lowerAfterPeriod}, ai-slop:${hyg.slopHits.map((x) => x.term).join(',') || 'none'})`,
        `--- CURRENT DRAFT TEXT ---`,
        this._state.sandboxText
      ].join('\n');
    },

    render() {
      const st = this._state;
      if (!st) return;
      const p = st.idx.byId.get(st.currentPid);
      if (!p) {
        st.container.innerHTML = '<div class="pxr-root"><div class="pxr-card">No paragraphs loaded.</div></div>';
        return;
      }

      const fullOrigText = (p.lines || []).map((l) => l.text).join('\n');
      const keyLineMap = new Map();
      (p.key_lines || []).forEach((kl) => keyLineMap.set(kl.line_id, kl));

      const upBlast = computeMultiHop(p.p_id, st.idx.upstream, 3);
      const downBlast = computeMultiHop(p.p_id, st.idx.downstream, 3);
      const hyg = runHygieneAudit(st.sandboxOpen ? st.sandboxText : fullOrigText);

      const inDeg = Number(p.in_degree || 0);
      const outDeg = Number(p.out_degree || 0);
      const degSum = Math.max(1, inDeg + outDeg);
      const upPct = Math.round((outDeg / degSum) * 100);
      const downPct = 100 - upPct;

      const listForStepper = st.idx.paragraphs.filter((x) =>
        (st.chapterFilter === 'ALL' || x.section === st.chapterFilter) && matchesAuditFilter(x, st.auditFilter)
      );
      const curPos = listForStepper.findIndex((x) => x.p_id === p.p_id);

      const isPinned = st.pins.has(p.p_id);

      // Search matches
      const matches = st.searchOpen && st.searchQuery.trim()
        ? st.idx.paragraphs
            .filter((x) => st.chapterFilter === 'ALL' || x.section === st.chapterFilter)
            .map((x) => ({ p: x, score: fuzzyScore(x, st.searchQuery.trim()) }))
            .filter((x) => x.score > 0)
            .sort((a, b) => b.score - a.score || b.p.composite_score - a.p.composite_score)
            .slice(0, 14)
        : [];

      // Annotated lines HTML
      const linesHtml = (p.lines || []).map((ln) => {
        const kl = keyLineMap.get(ln.line_id);
        const meta = kl ? (LINE_ROLE_META[kl.line_role] || LINE_ROLE_META.callback) : null;
        const selected = st.selectedLineId === ln.line_id;
        const styleAttr = meta
          ? `style="background:${meta.bg}; border-bottom-color:${meta.border};"`
          : '';
        const pip = meta
          ? `<span class="pxr-role-pip" style="background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};">${esc(meta.label)}</span>`
          : '';
        return `<span class="pxr-line${selected ? ' is-selected' : ''}" data-pxr-line-id="${esc(ln.line_id)}" data-pxr-reason="${esc(kl ? kl.reason : '')}" data-pxr-lrole="${esc(kl ? kl.line_role : '')}" ${styleAttr}>${pip}${esc(ln.text)}</span> `;
      }).join('');

      const activeLine = st.selectedLineId ? (p.lines || []).find((l) => l.line_id === st.selectedLineId) : null;
      const activeKL = activeLine ? keyLineMap.get(activeLine.line_id) : null;

      // Flow columns up to st.hopDepth
      const collectFlow = (blastObj) => {
        const arr = [];
        for (let h = 1; h <= st.hopDepth; h++) {
          (blastObj.byHop[h] || []).forEach((item) => arr.push(item));
        }
        return arr;
      };
      const renderNodeCard = (item, directionLabel) => {
        const target = st.idx.byId.get(item.id);
        if (!target) {
          return `
            <div class="pxr-node-card is-dangling" title="Dangling reference in book_graph.json">
              <div class="pxr-node-top"><span>${esc(item.id)}</span><span>H${item.hop} · MISSING</span></div>
              <div class="pxr-node-edge">${esc(directionLabel)}: ${esc(item.concepts.join(', ') || item.type)}</div>
            </div>
          `;
        }
        return `
          <button type="button" class="pxr-node-card" data-pxr-jump="${esc(target.p_id)}">
            <div class="pxr-node-top">
              <strong style="color:#f8fafc;">${esc(target.p_id)}</strong>
              <span style="color:#cbd5e1;">${esc(target.section)} · H${item.hop} · LBR ${esc(target.load_bearing_rank)}</span>
            </div>
            <div class="pxr-node-edge">${esc(item.concepts.join(', ') || item.type)}</div>
            <div class="pxr-node-sum">${esc((target.summary || '').slice(0, 105))}</div>
          </button>
        `;
      };

      const upCards = collectFlow(upBlast);
      const downCards = collectFlow(downBlast);

      // Sandbox diff
      const draftChanged = st.sandboxText !== fullOrigText;
      const wcOrig = countWords(fullOrigText);
      const wcDraft = countWords(st.sandboxText);
      const wcDelta = wcDraft - wcOrig;
      const diffRows = st.sandboxOpen && draftChanged ? buildSimpleDiff(fullOrigText, st.sandboxText) : [];
      /* [AP_TAB7_HOOK:para_counts] */
      const intelCounts = (window.IntelIndex && typeof window.IntelIndex.getParaCounts === 'function')
        ? (window.IntelIndex.getParaCounts(p.p_id) || { critics: 0, sources: 0, stale: 0 })
        : { critics: 0, sources: 0, stale: 0 };

      const paraIntelMap = getParaIntelMap();
      const pi = paraIntelMap[p.p_id] || null;
      const auditCounts = (() => {
        const all = st.idx.paragraphs.filter((x) => st.chapterFilter === 'ALL' || x.section === st.chapterFilter);
        let h75 = 0, h60 = 0, cr = 0, fl = 0, cw = 0, tg = 0, vg = 0, hs = 0;
        for (const x of all) {
          const it = paraIntelMap[x.p_id];
          if (!it) continue;
          if (Number(it.harsh_score || 0) >= 75) h75++;
          if (Number(it.harsh_score || 0) >= 60) h60++;
          if (it.verdict === 'CRINGE_OR_REPEAT') cr++;
          if (it.verdict === 'FACT_OR_LOGIC_HOLE') fl++;
          if (it.verdict === 'COWARD_HEDGE') cw++;
          if (it.verdict === 'TIGHTEN') tg++;
          if (Array.isArray(it.flaw_tags) && it.flaw_tags.includes('VOICE_GOLD')) vg++;
          if (Array.isArray(it.external_connections) && it.external_connections.length) hs++;
        }
        return { all: all.length, h75, h60, cr, fl, cw, tg, vg, hs };
      })();
      const deepAuditHtml = pi ? (() => {
        const sc = Number(pi.harsh_score || 0);
        const sevCls = sc >= 60 ? 'sev-high' : (sc >= 35 ? 'sev-med' : 'sev-ok');
        const vColor = pi.verdict === 'FACT_OR_LOGIC_HOLE' || pi.verdict === 'CRINGE_OR_REPEAT' || pi.verdict === 'COWARD_HEDGE'
          ? 'background:rgba(239,68,68,0.2);color:#fca5a5;border-color:rgba(239,68,68,0.45);'
          : (pi.verdict === 'TIGHTEN'
            ? 'background:rgba(245,158,11,0.2);color:#fcd34d;border-color:rgba(245,158,11,0.45);'
            : 'background:rgba(16,185,129,0.18);color:#6ee7b7;border-color:rgba(16,185,129,0.4);');
        const tagsHtml = (pi.flaw_tags || []).map((t) => {
          const cls = t === 'VOICE_GOLD' ? 'tag-gold' : (['REPEATED_CRINGE','COWARD_LINE','STRAWMAN','UNVERIFIED_CLAIM','LOGIC_LEAP','SHALLOW_TAKE'].includes(t) ? 'tag-bad' : '');
          return `<span class="pxr-da-tag ${cls}">${esc(t)}</span>`;
        }).join('');
        const conns = Array.isArray(pi.external_connections) ? pi.external_connections : [];
        const connsHtml = conns.length ? `
          <div class="pxr-da-conns">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#94a3b8;">Verified External Canon & Research Links (${conns.length})</div>
            ${conns.map((c) => `
              <div class="pxr-da-conn">
                <div class="pxr-da-conn-top">
                  <span class="pxr-da-rel rel-${esc(c.relation || 'DEEPENS')}">${esc(c.relation || 'LINK')}</span>
                  <strong style="color:#f8fafc;">${esc(c.work || '')}</strong>
                  ${c.url ? `<a class="pxr-da-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Open Primary Source ↗</a>` : ''}
                </div>
                <div>${esc(c.note || '')}</div>
              </div>
            `).join('')}
          </div>
        ` : `<div style="font-size:11px;color:#64748b;">No external canon link attached (heading/transition or standalone narrative beat).</div>`;
        return `
          <div class="pxr-deep-audit ${sevCls}" data-pxr-deep-audit>
            <div class="pxr-da-head">
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                <span style="font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;">Pre-Loaded Deep Audit</span>
                <span class="pxr-badge" style="${vColor}">${esc(pi.verdict)}</span>
                <span class="pxr-badge" style="font-family:ui-monospace,monospace;">Flaw Score: ${sc}/100</span>
              </div>
              <div class="pxr-da-tags">${tagsHtml}</div>
            </div>
            <div class="pxr-da-verdict"><strong style="color:#fca5a5;">Editorial Verdict:</strong> ${esc(pi.blunt_verdict || '')}</div>
            ${connsHtml}
            <div class="pxr-da-action-bar">
              <div class="pxr-da-action-txt"><strong style="color:#7dd3fc;">Surgical Action:</strong> ${esc(pi.surgical_action || '')}</div>
              <button type="button" class="pxr-btn pxr-btn-accent" data-pxr-queue-fix title="Send this exact surgical fix to the bottom Command Dock (preserves P_Hash, L_Hash & Voice-Lock)">⚡ Queue Fix in Command Dock</button>
            </div>
          </div>
        `;
      })() : '';

      st.container.innerHTML = `
        <div class="pxr-root">
          <!-- 1. Instant Paragraph Selector Bar -->
          <div class="pxr-card pxr-selector-bar">
            <div class="pxr-selector-row">
              <div class="pxr-search-wrap">
                <input class="pxr-input" data-pxr-search type="text" placeholder="Search P-ID, concept, or phrase across 1,288 paragraphs..." value="${esc(st.searchQuery)}" />
                ${matches.length ? `
                  <div class="pxr-dropdown" data-pxr-dropdown>
                    ${matches.map(({ p: mp }) => `
                      <div class="pxr-drop-item" data-pxr-jump="${esc(mp.p_id)}">
                        <div style="display:flex;justify-content:space-between;gap:8px;">
                          <strong style="font-family:ui-monospace,monospace;color:#7dd3fc;">${esc(mp.p_id)}</strong>
                          <span style="color:#94a3b8;">${esc(mp.section)} · ${esc(mp.role)} · LBR ${esc(mp.load_bearing_rank)}</span>
                        </div>
                        <div style="color:#cbd5e1;margin-top:2px;">${esc((mp.summary || '').slice(0, 120))}</div>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>

              <select class="pxr-select" data-pxr-chapter aria-label="Filter by chapter">
                <option value="ALL" ${st.chapterFilter === 'ALL' ? 'selected' : ''}>All Sections (${st.idx.paragraphs.length})</option>
                ${st.idx.sectionOrder.map((sec) => {
                  const cnt = st.idx.paragraphs.filter((x) => x.section === sec).length;
                  return `<option value="${esc(sec)}" ${st.chapterFilter === sec ? 'selected' : ''}>${esc(sec)} (${cnt})</option>`;
                }).join('')}
              </select>

              <select class="pxr-select" data-pxr-audit-filter aria-label="Filter by editorial audit verdict" title="Step through flaws across the manuscript with Prev/Next">
                <option value="ALL" ${st.auditFilter === 'ALL' ? 'selected' : ''}>Audit: All (${auditCounts.all})</option>
                <option value="HIGH75" ${st.auditFilter === 'HIGH75' ? 'selected' : ''}>🔥 Worst Flaws ≥75 (${auditCounts.h75})</option>
                <option value="HIGH60" ${st.auditFilter === 'HIGH60' ? 'selected' : ''}>⚠ Priority Flaws ≥60 (${auditCounts.h60})</option>
                <option value="FACT_OR_LOGIC_HOLE" ${st.auditFilter === 'FACT_OR_LOGIC_HOLE' ? 'selected' : ''}>🧪 Fact/Logic Holes (${auditCounts.fl})</option>
                <option value="CRINGE_OR_REPEAT" ${st.auditFilter === 'CRINGE_OR_REPEAT' ? 'selected' : ''}>😬 Cringe / Repeat (${auditCounts.cr})</option>
                <option value="COWARD_HEDGE" ${st.auditFilter === 'COWARD_HEDGE' ? 'selected' : ''}>🛡 Coward Hedges (${auditCounts.cw})</option>
                <option value="TIGHTEN" ${st.auditFilter === 'TIGHTEN' ? 'selected' : ''}>✂ Tighten (${auditCounts.tg})</option>
                <option value="HAS_SOURCES" ${st.auditFilter === 'HAS_SOURCES' ? 'selected' : ''}>📚 Has External Canon (${auditCounts.hs})</option>
                <option value="VOICE_GOLD" ${st.auditFilter === 'VOICE_GOLD' ? 'selected' : ''}>★ Voice Gold (${auditCounts.vg})</option>
              </select>

              <button type="button" class="pxr-btn" data-pxr-prev ${curPos <= 0 ? 'disabled' : ''} title="Previous paragraph ([)">◀ Prev <span style="opacity:.6;">[</span></button>
              <span style="font-size:11px;font-family:ui-monospace,monospace;color:var(--pxr-muted);min-width:68px;text-align:center;">${curPos >= 0 ? curPos + 1 : 0} / ${listForStepper.length}</span>
              <button type="button" class="pxr-btn" data-pxr-next ${curPos >= listForStepper.length - 1 ? 'disabled' : ''} title="Next paragraph (])">Next ▶ <span style="opacity:.6;">]</span></button>

              <button type="button" class="pxr-btn ${isPinned ? 'pxr-btn-gold' : ''}" data-pxr-pin>
                ${isPinned ? '★ Pinned' : '☆ Pin'}
              </button>
            </div>

            <div class="pxr-chip-row">
              <span class="pxr-chip-label">Spine:</span>
              ${SPINE_QUICK_JUMPS.filter((q) => st.idx.byId.has(q.p_id)).map((q) => `
                <button type="button" class="pxr-chip ${p.p_id === q.p_id ? 'is-active' : ''}" data-pxr-jump="${esc(q.p_id)}">
                  <span>${esc(q.label)}</span>
                  <span style="opacity:.65;font-family:ui-monospace,monospace;">${esc(q.hint)}</span>
                </button>
              `).join('')}
            </div>

            ${st.pins.size ? `
              <div class="pxr-chip-row">
                <span class="pxr-chip-label">Pinned:</span>
                ${Array.from(st.pins).filter((id) => st.idx.byId.has(id)).map((id) => `
                  <button type="button" class="pxr-chip ${p.p_id === id ? 'is-active' : ''}" data-pxr-jump="${esc(id)}">★ ${esc(id)}</button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- 2 & 3. Main Split: Annotated Prose Stage + Telemetry Dashboard -->
          <div class="pxr-main-grid">
            <div class="pxr-card">
              <div class="pxr-meta-header">
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
                  <span class="pxr-pid">${esc(p.p_id)}</span>
                  <span class="pxr-badge">${esc(p.section)} · ${esc(p.role)}</span>
                  ${p.subheading ? `<span class="pxr-badge" style="color:#cbd5e1;">§ ${esc(p.subheading)}</span>` : ''}
                  <span class="pxr-badge" style="font-family:ui-monospace,monospace;">${esc(p.word_count)}w · ${esc(p.line_count)}L</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                  ${p.voice_protected
                    ? `<span class="pxr-badge pxr-badge-gold">🔒 Voice-Protected</span>`
                    : `<span class="pxr-badge pxr-badge-open">🔓 Open for Edit</span>`}
                  <!-- [AP_TAB7_HOOK:para_bar] -->
                  <button type="button" class="pxr-intel-pill" data-pxr-open-intel title="Open Tab 7 Dialectic & Sources filtered to this paragraph">
                    <span>${intelCounts.critics || 0} Critics · ${intelCounts.sources || 0} Sources</span>
                    ${(intelCounts.stale || 0) > 0 ? `<span class="pxr-intel-stale-dot">${intelCounts.stale} Stale</span>` : ''}
                  </button>
                  <button type="button" class="pxr-btn" data-pxr-quick-lookup title="Run Quick Lookup for this paragraph">🔎 Quick Lookup</button>
                  <div class="pxr-audit-wrap">
                    <button type="button" class="pxr-btn pxr-btn-gold" data-pxr-toggle-audit aria-expanded="${st.auditMenuOpen ? 'true' : 'false'}">⚔ Audit Para ▾</button>
                    ${st.auditMenuOpen ? `
                      <div class="pxr-audit-menu" data-pxr-audit-menu>
                        <button type="button" class="pxr-audit-item" data-pxr-audit-mission="PRIOR_ART_REBRAND">Prior-Art / Rebrand</button>
                        <button type="button" class="pxr-audit-item" data-pxr-audit-mission="STEELMAN_CRITIC">Steelman Critic</button>
                        <button type="button" class="pxr-audit-item" data-pxr-audit-mission="FACT_CHECK">Fact-Check</button>
                        <button type="button" class="pxr-audit-item" data-pxr-audit-mission="PRIMARY_SOURCES">Primary Sources</button>
                      </div>
                    ` : ''}
                  </div>
                  <button type="button" class="pxr-btn ${st.sandboxOpen ? 'pxr-btn-accent' : ''}" data-pxr-toggle-sandbox>
                    ${st.sandboxOpen ? '▾ Hide Sandbox' : '✎ Edit & Test Ripple'}
                  </button>
                </div>
              </div>

              <div class="pxr-summary">
                <strong style="color:#7dd3fc;">Structural Summary:</strong> ${esc(p.summary)}
              </div>

              <div class="pxr-prose-stage" data-pxr-prose>${linesHtml}</div>

              <div class="pxr-hover-bar" data-pxr-hover-bar>
                Hover any sentence to preview its key-line significance. Click a line to inspect or jump to Tab 4 (Line Analysis).
              </div>
              ${deepAuditHtml}

              ${activeLine ? `
                <div class="pxr-popover" data-pxr-popover>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                    <div style="display:flex;gap:8px;align-items:center;">
                      <strong style="font-family:ui-monospace,monospace;color:#7dd3fc;">${esc(activeLine.line_id)}</strong>
                      ${activeKL ? `<span class="pxr-badge">${esc(activeKL.line_role.toUpperCase())}</span>` : '<span class="pxr-badge" style="color:#94a3b8;">body line</span>'}
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="pxr-btn pxr-btn-accent" data-pxr-tab4="${esc(activeLine.line_id)}">Jump to Tab 4 →</button>
                      <button type="button" class="pxr-btn" data-pxr-close-pop>✕</button>
                    </div>
                  </div>
                  <div style="font-family:Georgia,serif;color:#f1f5f9;line-height:1.5;">"${esc(activeLine.text)}"</div>
                  ${activeKL ? `<div style="color:#cbd5e1;"><strong>Why it matters:</strong> ${esc(activeKL.reason)}</div>` : '<div style="color:#94a3b8;">No key_line annotation recorded in book_graph.json for this sentence.</div>'}
                </div>
              ` : ''}

              <div class="pxr-legend">
                ${Object.entries(LINE_ROLE_META).map(([, m]) => `
                  <span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:5px;background:${m.bg};color:${m.color};border:1px solid ${m.border};">${esc(m.label)}</span>
                `).join('')}
              </div>

              <div class="pxr-concepts">
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                  <span class="pxr-chip-label">Introduces:</span>
                  ${(p.concepts_introduced && p.concepts_introduced.length)
                    ? p.concepts_introduced.map((c) => `<span class="pxr-concept-pill">${esc(c)}</span>`).join('')
                    : '<span style="font-size:11px;color:var(--pxr-muted);">None</span>'}
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                  <span class="pxr-chip-label">References:</span>
                  ${(p.concepts_referenced && p.concepts_referenced.length)
                    ? p.concepts_referenced.map((c) => `<span class="pxr-concept-pill ref">${esc(c)}</span>`).join('')
                    : '<span style="font-size:11px;color:var(--pxr-muted);">None</span>'}
                </div>
              </div>
            </div>

            <!-- Right Column: Structural Telemetry & Hygiene Dashboard -->
            <div class="pxr-dash">
              <div class="pxr-card">
                <h4 class="pxr-section-title">Structural Telemetry</h4>
                <div class="pxr-gauge-row">
                  ${buildRadialGaugeSvg(p.load_bearing_rank, p.composite_score)}
                  <div style="display:flex;flex-direction:column;gap:8px;">
                    <div>
                      <div style="display:flex;justify-content:space-between;font-size:11px;color:#cbd5e1;">
                        <span>Upstream (out: ${outDeg})</span>
                        <span>Downstream (in: ${inDeg})</span>
                      </div>
                      <div class="pxr-balance-bar" title="Upstream vs Downstream edge balance">
                        <div style="width:${upPct}%;background:#38bdf8;"></div>
                        <div style="width:${downPct}%;background:#fb7185;"></div>
                      </div>
                    </div>
                    <div style="font-size:11px;color:var(--pxr-muted);">
                      Zone: <strong style="color:#e2e8f0;">${esc(p.zone)}</strong> · DocxIdx: <strong style="color:#e2e8f0;">#${esc(p.docx_idx)}</strong>
                    </div>
                  </div>
                </div>

                <div style="margin-top:10px;">
                  <div class="pxr-section-title" style="margin-bottom:6px;">Downstream Multi-Hop Blast Radius</div>
                  <div class="pxr-hop-grid">
                    <div class="pxr-hop-box"><div class="pxr-hop-val" style="color:#fb7185;">${downBlast.perHop[0]}</div><div class="pxr-hop-lbl">1-Hop</div></div>
                    <div class="pxr-hop-box"><div class="pxr-hop-val" style="color:#fbbf24;">${downBlast.perHop[1]}</div><div class="pxr-hop-lbl">2-Hop</div></div>
                    <div class="pxr-hop-box"><div class="pxr-hop-val" style="color:#38bdf8;">${downBlast.perHop[2]}</div><div class="pxr-hop-lbl">3-Hop</div></div>
                  </div>
                </div>
              </div>

              <div class="pxr-card">
                <h4 class="pxr-section-title">Structural Flags (${(p.structural_flags || []).length})</h4>
                ${(p.structural_flags && p.structural_flags.length)
                  ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">${p.structural_flags.map((fl) => `<span class="pxr-badge pxr-badge-flag">⚠ ${esc(fl)}</span>`).join('')}</div>`
                  : `<div style="font-size:12px;color:#6ee7b7;">✓ No structural flags on this paragraph.</div>`}
              </div>

              <div class="pxr-card">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                  <h4 class="pxr-section-title" style="margin:0;">Live Prose Hygiene Audit</h4>
                  <span class="pxr-badge ${hyg.totalIssues ? 'pxr-badge-flag' : 'pxr-badge-open'}">${hyg.totalIssues} issue${hyg.totalIssues === 1 ? '' : 's'}</span>
                </div>
                <div class="pxr-hygiene-grid">
                  <div class="pxr-hyg-item ${hyg.emDashes ? 'warn' : 'ok'}"><span>Em-dashes (—)</span><strong>${hyg.emDashes}</strong></div>
                  <div class="pxr-hyg-item ${hyg.straightQuotes ? 'warn' : 'ok'}"><span>Straight quotes</span><strong>${hyg.straightQuotes}</strong></div>
                  <div class="pxr-hyg-item ${hyg.backticks ? 'warn' : 'ok'}"><span>Backticks (\`)</span><strong>${hyg.backticks}</strong></div>
                  <div class="pxr-hyg-item ${hyg.doubleSpaces ? 'warn' : 'ok'}"><span>Double spaces</span><strong>${hyg.doubleSpaces}</strong></div>
                  <div class="pxr-hyg-item ${hyg.lowerAfterPeriod ? 'warn' : 'ok'}"><span>Lower after .</span><strong>${hyg.lowerAfterPeriod}</strong></div>
                  <div class="pxr-hyg-item ${hyg.slopHits.length ? 'warn' : 'ok'}"><span>AI-slop terms</span><strong>${hyg.slopHits.reduce((a, x) => a + x.count, 0)}</strong></div>
                </div>
                ${hyg.slopHits.length ? `
                  <div style="margin-top:8px;font-size:11px;color:#fda4af;">
                    Flagged: ${hyg.slopHits.map((x) => `${esc(x.term)} (×${x.count})`).join(', ')}
                  </div>
                ` : ''}
              </div>
            </div>
          </div>

          <!-- 4. Interactive Mini Dependency Flow (3-column) -->
          <div class="pxr-card">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
              <h4 class="pxr-section-title" style="margin:0;">Interactive Dependency Flow</h4>
              <div style="display:flex;gap:6px;align-items:center;">
                <span class="pxr-chip-label">Hop Depth:</span>
                ${[1, 2, 3].map((h) => `
                  <button type="button" class="pxr-btn ${st.hopDepth === h ? 'pxr-btn-accent' : ''}" data-pxr-hop="${h}">${h}-Hop</button>
                `).join('')}
              </div>
            </div>

            <div class="pxr-flow-grid">
              <div>
                <div class="pxr-chip-label" style="margin-bottom:6px;">Upstream Prerequisites (${upCards.length})</div>
                <div class="pxr-flow-col">
                  ${upCards.length
                    ? upCards.map((c) => renderNodeCard(c, 'prereq')).join('')
                    : '<div style="font-size:12px;color:var(--pxr-muted);padding:10px;border:1px dashed var(--pxr-border);border-radius:8px;">Root node — no upstream prerequisites within range.</div>'}
                </div>
              </div>

              <div class="pxr-flow-center">
                <div style="font-size:10px;letter-spacing:.08em;color:#7dd3fc;font-weight:800;text-transform:uppercase;">This Paragraph</div>
                <div class="pxr-pid" style="margin:6px 0;">${esc(p.p_id)}</div>
                <div style="font-size:11px;color:#cbd5e1;margin-bottom:6px;">${esc(p.section)} · ${esc(p.role)}</div>
                <div style="font-size:11px;color:#94a3b8;line-height:1.4;">${esc((p.summary || '').slice(0, 95))}</div>
                <div style="margin-top:8px;font-size:10px;font-family:ui-monospace,monospace;color:#fcd34d;">
                  ← ${upBlast.perHop[0]} prereqs &nbsp;|&nbsp; ${downBlast.perHop[0]} direct deps →
                </div>
              </div>

              <div>
                <div class="pxr-chip-label" style="margin-bottom:6px;">Downstream Dependents (${downCards.length})</div>
                <div class="pxr-flow-col">
                  ${downCards.length
                    ? downCards.map((c) => renderNodeCard(c, 'dependent')).join('')
                    : '<div style="font-size:12px;color:var(--pxr-muted);padding:10px;border:1px dashed var(--pxr-border);border-radius:8px;">Leaf node — no downstream dependents within range.</div>'}
                </div>
              </div>
            </div>
          </div>

          <!-- 5. Collapsible Live Edit & SHA-256 Re-Hash Sandbox -->
          <div class="pxr-card">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <h4 class="pxr-section-title" style="margin:0;">Live Edit &amp; SHA-256 Re-Hash Sandbox</h4>
                <span class="pxr-badge" style="font-family:ui-monospace,monospace;">orig: <strong data-pxr-orig-hash>${esc(st.origHash || '……')}</strong> → draft: <strong data-pxr-cur-hash style="color:${st.sandboxHash && st.sandboxHash !== st.origHash ? '#fcd34d' : '#6ee7b7'};">${esc(st.sandboxHash || '……')}</strong></span>
                <span class="pxr-badge" style="font-family:ui-monospace,monospace;">Δ ${wcDelta >= 0 ? '+' : ''}${wcDelta}w (${wcDraft}w)</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="pxr-btn pxr-btn-gold" data-pxr-copy-brief>📋 Copy AI Pre-Edit Brief</button>
                <button type="button" class="pxr-btn" data-pxr-toggle-sandbox>${st.sandboxOpen ? 'Collapse' : 'Expand'}</button>
              </div>
            </div>

            ${st.statusMsg ? `<div class="pxr-toast-inline" style="margin-top:8px;">${esc(st.statusMsg)}</div>` : ''}

            ${st.sandboxOpen ? `
              <div class="pxr-sandbox-body">
                ${p.voice_protected ? `
                  <div style="padding:8px 11px;border-radius:8px;border:1px solid rgba(245,158,11,0.5);background:rgba(245,158,11,0.11);color:#fde68a;font-size:12px;">
                    <strong>🔒 Voice-Protection Warning:</strong> ${esc(p.section)} / ${esc(p.p_id)} is locked to preserve Prabhat's original cadence. Review before applying any rewrite.
                  </div>
                ` : ''}

                <textarea class="pxr-textarea" data-pxr-textarea>${esc(st.sandboxText)}</textarea>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:11px;color:var(--pxr-muted);">Local scratchpad only — never mutates <code>book_graph.json</code> or your manuscript file.</span>
                  <button type="button" class="pxr-btn" data-pxr-reset ${!draftChanged ? 'disabled' : ''}>↺ Reset to v28</button>
                </div>

                ${draftChanged ? `
                  <div>
                    <div class="pxr-chip-label" style="margin-bottom:5px;">Live Diff Preview (v28 → Draft)</div>
                    <div class="pxr-diff-box">
                      ${diffRows.map((r) => `<div class="pxr-diff-${r.kind}">${r.kind === 'del' ? '− ' : r.kind === 'add' ? '+ ' : '  '}${esc(r.text)}</div>`).join('')}
                    </div>
                  </div>
                ` : ''}
              </div>
            ` : ''}
          </div>
        </div>
      `;

      this._attachDomHandlers();
    },

    _attachDomHandlers() {
      const st = this._state;
      const root = st.container;

      const searchInput = root.querySelector('[data-pxr-search]');
      if (searchInput) {
        searchInput.addEventListener('input', (e) => {
          st.searchQuery = e.target.value;
          st.searchOpen = true;
          this.render();
          const refocused = st.container.querySelector('[data-pxr-search]');
          if (refocused) {
            refocused.focus();
            refocused.setSelectionRange(st.searchQuery.length, st.searchQuery.length);
          }
        });
        searchInput.addEventListener('focus', () => {
          if (st.searchQuery.trim() && !st.searchOpen) {
            st.searchOpen = true;
            this.render();
          }
        });
      }

      const chapterSelect = root.querySelector('[data-pxr-chapter]');
      if (chapterSelect) {
        chapterSelect.addEventListener('change', (e) => {
          st.chapterFilter = e.target.value;
          this.render();
        });
      }

      const prevBtn = root.querySelector('[data-pxr-prev]');
      if (prevBtn) prevBtn.addEventListener('click', () => this.stepParagraph(-1));
      const nextBtn = root.querySelector('[data-pxr-next]');
      if (nextBtn) nextBtn.addEventListener('click', () => this.stepParagraph(1));

      const pinBtn = root.querySelector('[data-pxr-pin]');
      if (pinBtn) {
        pinBtn.addEventListener('click', () => {
          if (st.pins.has(st.currentPid)) st.pins.delete(st.currentPid);
          else st.pins.add(st.currentPid);
          safeStorageSet(STORAGE_KEY_PINS, Array.from(st.pins));
          this.render();
        });
      }

      root.querySelectorAll('[data-pxr-jump]').forEach((el) => {
        el.addEventListener('click', () => {
          const targetId = el.getAttribute('data-pxr-jump');
          if (targetId) this.selectParagraph(targetId);
        });
      });

      root.querySelectorAll('[data-pxr-hop]').forEach((el) => {
        el.addEventListener('click', () => {
          st.hopDepth = Number(el.getAttribute('data-pxr-hop')) || 1;
          this.render();
        });
      });

      const hoverBar = root.querySelector('[data-pxr-hover-bar]');
      root.querySelectorAll('[data-pxr-line-id]').forEach((el) => {
        el.addEventListener('mouseenter', () => {
          if (!hoverBar) return;
          const lid = el.getAttribute('data-pxr-line-id');
          const reason = el.getAttribute('data-pxr-reason');
          const lrole = el.getAttribute('data-pxr-lrole');
          if (reason) {
            hoverBar.innerHTML = `<strong style="font-family:ui-monospace,monospace;color:#7dd3fc;">${esc(lid)}</strong> <span class="pxr-badge">${esc((lrole || '').toUpperCase())}</span> <span style="color:#e2e8f0;">${esc(reason)}</span>`;
          } else {
            hoverBar.innerHTML = `<strong style="font-family:ui-monospace,monospace;color:#94a3b8;">${esc(lid)}</strong> <span>Click to inspect or jump to Tab 4 (Line Analysis).</span>`;
          }
        });
        el.addEventListener('click', () => {
          const lid = el.getAttribute('data-pxr-line-id');
          st.selectedLineId = (st.selectedLineId === lid) ? null : lid;
          this.render();
          if (window.StudioBus && typeof window.StudioBus.emit === 'function') {
            if (st.selectedLineId) {
              window.StudioBus.emit('lineSelected', { line_id: st.selectedLineId, p_id: st.currentPid, source: 'paraxray' });
            } else {
              window.StudioBus.emit('para:select', { p_id: st.currentPid, source: 'paraxray' });
            }
          }
        });
      });

      const closePop = root.querySelector('[data-pxr-close-pop]');
      if (closePop) {
        closePop.addEventListener('click', () => {
          st.selectedLineId = null;
          this.render();
        });
      }

      root.querySelectorAll('[data-pxr-tab4]').forEach((el) => {
        el.addEventListener('click', () => {
          const lid = el.getAttribute('data-pxr-tab4');
          const p = st.idx.byId.get(st.currentPid);
          const ln = p && (p.lines || []).find((x) => x.line_id === lid);
          if (window.StudioBus && typeof window.StudioBus.emit === 'function') {
            window.StudioBus.emit('tab:switch', {
              tab: 'line-analysis',
              p_id: st.currentPid,
              line_id: lid,
              text: ln ? ln.text : ''
            });
          } else {
            st.statusMsg = `Selected ${lid} for Tab 4 (Line Analysis).`;
            this.render();
          }
        });
      });

      root.querySelectorAll('[data-pxr-toggle-sandbox]').forEach((el) => {
        el.addEventListener('click', () => {
          st.sandboxOpen = !st.sandboxOpen;
          this.render();
        });
      });

      const auditFilterEl = root.querySelector('[data-pxr-audit-filter]');
      if (auditFilterEl) {
        auditFilterEl.addEventListener('change', (e) => {
          st.auditFilter = e.target.value || 'ALL';
          const filtered = st.idx.paragraphs.filter((x) =>
            (st.chapterFilter === 'ALL' || x.section === st.chapterFilter) && matchesAuditFilter(x, st.auditFilter)
          );
          if (filtered.length && !filtered.some((x) => x.p_id === st.currentPid)) {
            this.selectParagraph(filtered[0].p_id);
          } else {
            this.render();
          }
        });
      }

      const queueFixBtn = root.querySelector('[data-pxr-queue-fix]');
      if (queueFixBtn) {
        queueFixBtn.addEventListener('click', () => {
          const p = st.idx.byId.get(st.currentPid);
          const pi = p ? getParaIntelMap()[p.p_id] : null;
          if (!p || !pi) return;
          const fullText = (p.lines || []).map((l) => l.text).join(' ');
          const pHash = pi.p_hash || (p.p_id.includes('-') ? p.p_id.split('-').pop() : '');
          const lId = pi.l_id || ((p.lines && p.lines[0] && p.lines[0].line_id) || '');
          const lHash = pi.l_hash || (lId.includes('-') ? lId.split('-').pop() : '');
          const cmdText = `[${pi.verdict} · Score ${pi.harsh_score}] ${pi.surgical_action}`;
          if (window.CommandDock && typeof window.CommandDock.setTarget === 'function') {
            window.CommandDock.setTarget({
              target_type: 'PARA',
              section: p.section,
              p_id: p.p_id,
              p_hash: pHash,
              l_id: lId,
              l_hash: lHash,
              voice_locked: !!p.voice_protected,
              excerpt: fullText.slice(0, 260)
            });
            if (typeof window.CommandDock.queueCommand === 'function') {
              window.CommandDock.queueCommand(cmdText, {
                target_type: 'PARA',
                section: p.section,
                p_id: p.p_id,
                p_hash: pHash,
                l_id: lId,
                l_hash: lHash,
                voice_locked: !!p.voice_protected,
                excerpt: fullText.slice(0, 260)
              });
              if (typeof window.CommandDock.openDrawer === 'function') window.CommandDock.openDrawer();
            }
          }
          queueFixBtn.textContent = '✓ Queued in Command Dock';
          setTimeout(() => { queueFixBtn.textContent = '⚡ Queue Fix in Command Dock'; }, 1800);
        });
      }

      /* [AP_TAB7_HOOK:para_handlers] */
      const quickLookupBtn = root.querySelector('[data-pxr-quick-lookup]');
      if (quickLookupBtn) {
        quickLookupBtn.addEventListener('click', () => {
          const p = st.idx.byId.get(st.currentPid);
          if (!p) return;
          const fullText = (p.lines || []).map((l) => l.text).join('\n');
          const pHash = st.origHash || (p.p_id && p.p_id.includes('-') ? p.p_id.split('-').pop() : '');
          if (window.StudioBus && typeof window.StudioBus.emit === 'function') {
            window.StudioBus.emit('intel:quickLookup', {
              target_type: 'PARA',
              section: p.section,
              p_id: p.p_id,
              p_hash: pHash,
              voice_locked: !!p.voice_protected,
              excerpt: fullText.slice(0, 600)
            });
          }
        });
      }

      const openIntelBtn = root.querySelector('[data-pxr-open-intel]');
      if (openIntelBtn) {
        openIntelBtn.addEventListener('click', () => {
          const p = st.idx.byId.get(st.currentPid);
          if (!p) return;
          if (window.StudioBus && typeof window.StudioBus.emit === 'function') {
            window.StudioBus.emit('intel:openDossiers', { p_id: p.p_id });
          }
        });
      }

      const toggleAuditBtn = root.querySelector('[data-pxr-toggle-audit]');
      if (toggleAuditBtn) {
        toggleAuditBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          st.auditMenuOpen = !st.auditMenuOpen;
          this.render();
        });
      }

      root.querySelectorAll('[data-pxr-audit-mission]').forEach((el) => {
        el.addEventListener('click', () => {
          const missionType = el.getAttribute('data-pxr-audit-mission');
          const p = st.idx.byId.get(st.currentPid);
          st.auditMenuOpen = false;
          if (p && window.StudioBus && typeof window.StudioBus.emit === 'function') {
            const fullText = (p.lines || []).map((l) => l.text).join('\n');
            const pHash = st.origHash || (p.p_id && p.p_id.includes('-') ? p.p_id.split('-').pop() : '');
            window.StudioBus.emit('intel:queueMission', {
              mission_type: missionType,
              target_type: 'PARA',
              section: p.section,
              p_id: p.p_id,
              p_hash: pHash,
              voice_locked: !!p.voice_protected,
              excerpt: fullText.slice(0, 600)
            });
          }
          this.render();
        });
      });

      const ta = root.querySelector('[data-pxr-textarea]');
      if (ta) {
        ta.addEventListener('input', (e) => {
          st.sandboxText = e.target.value;
          const targetPid = st.currentPid;
          sha256Hex6(st.sandboxText).then((h) => {
            if (this._state && this._state.currentPid === targetPid) {
              this._state.sandboxHash = h;
              const curEl = st.container.querySelector('[data-pxr-cur-hash]');
              if (curEl) {
                curEl.textContent = h;
                curEl.style.color = h !== st.origHash ? '#fcd34d' : '#6ee7b7';
              }
            }
          });
          // Re-render hygiene + diff while keeping focus/cursor
          const start = ta.selectionStart;
          const end = ta.selectionEnd;
          this.render();
          const newTa = st.container.querySelector('[data-pxr-textarea]');
          if (newTa) {
            newTa.focus();
            newTa.setSelectionRange(start, end);
          }
        });
      }

      const resetBtn = root.querySelector('[data-pxr-reset]');
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          this._syncSandboxToCurrent();
          st.statusMsg = 'Sandbox reset to v28 baseline.';
          this.render();
        });
      }

      const copyBtn = root.querySelector('[data-pxr-copy-brief]');
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          const p = st.idx.byId.get(st.currentPid);
          const downBlast = computeMultiHop(p.p_id, st.idx.downstream, 3);
          const brief = this._buildAiBrief(p, downBlast);
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(brief);
              st.statusMsg = '✓ AI Pre-Edit Brief copied to clipboard.';
            } else {
              const tmp = document.createElement('textarea');
              tmp.value = brief;
              tmp.style.position = 'fixed';
              tmp.style.opacity = '0';
              document.body.appendChild(tmp);
              tmp.select();
              document.execCommand('copy');
              document.body.removeChild(tmp);
              st.statusMsg = '✓ AI Pre-Edit Brief copied (fallback).';
            }
          } catch (_) {
            st.statusMsg = 'Clipboard blocked by browser context; brief generated in console.';
            console.log(brief);
          }
          if (window.StudioBus && typeof window.StudioBus.emit === 'function') {
            window.StudioBus.emit('toast', { message: st.statusMsg, tone: 'ok' });
          }
          this.render();
        });
      }
    }
  };

  window.ParaXRayView = ParaXRayView;
})();
