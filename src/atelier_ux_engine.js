/* ============================================================================
 * ANTI-PHILOSOPHY Manuscript Command Center — Atelier UX Engine
 * Zero-dependency vanilla JS module exposing window.AtelierUX
 *
 * Modules:
 *  1. Topbar Atelier Utility Cluster (.atelier-util-cluster)
 *  2. Spotlight Command Palette (Cmd+K / Ctrl+K) with instant fuzzy/substring search
 *  3. Kinetic Tab Indicator (.atelier-tab-indicator) + Reading Progress Rail
 *  4. Toast Notification System (#atelier-toast-stack)
 *  5. Global Keyboard Shortcuts (1-7, Cmd+K, T, Z, D, ?, Esc)
 *  6. Smooth Card Reveal Observer (.atelier-reveal -> .is-visible)
 *  7. Typography Tuner (--reader-font-scale), Theme Cycle, Zen Focus Mode
 * ============================================================================ */
(function (root) {
  'use strict';

  const STORAGE_KEYS = {
    theme: 'atelier_theme_v1',
    fontScale: 'atelier_reader_font_scale_v1',
    zen: 'atelier_zen_mode_v1'
  };

  const THEMES = ['obsidian', 'parchment', 'midnight'];
  const FONT_SCALE_MIN = 0.85;
  const FONT_SCALE_MAX = 1.35;
  const FONT_SCALE_STEP = 0.05;
  const FONT_SCALE_DEFAULT = 1.0;

  const TAB_DEFS = [
    { key: '1', id: 'graph', label: 'Neural Graph', desc: 'Switch to Tab 1: Neural Graph' },
    { key: '2', id: 'models', label: 'Mental Models', desc: 'Switch to Tab 2: Mental Models' },
    { key: '3', id: 'xray', label: 'Para X-Ray', desc: 'Switch to Tab 3: Paragraph X-Ray' },
    { key: '4', id: 'linelab', label: 'Line Lab', desc: 'Switch to Tab 4: Line Lab' },
    { key: '5', id: 'manuscript', label: 'Manuscript', desc: 'Switch to Tab 5: Manuscript Reader' },
    { key: '6', id: 'atlas', label: 'Atlas & Dojo', desc: 'Switch to Tab 6: Atlas & Dojo' },
    { key: '7', id: 'dialectic', label: 'Dialectic & Sources', desc: 'Switch to Tab 7: Dialectic & CEO Boardroom' }
  ];

  const CMDK_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'ruling', label: 'Rulings' },
    { id: 'model', label: 'Models' },
    { id: 'chapter', label: 'Chapters' },
    { id: 'para', label: 'Paras' },
    { id: 'action', label: 'Actions' }
  ];

  const state = {
    initialized: false,
    indexBuilt: false,
    cmdIndex: [],
    cmdOpen: false,
    cmdFilter: 'all',
    cmdCounts: { all: 0, ruling: 0, model: 0, chapter: 0, para: 0, action: 0 },
    cmdMatches: [],
    cmdCursor: 0,
    cmdSearchTimer: null,
    cmdQuery: '',
    typeOpen: false,
    shortcutsOpen: false,
    zenMode: false,
    theme: 'obsidian',
    fontScale: FONT_SCALE_DEFAULT,
    revealObserver: null,
    tabMutationObserver: null,
    tabResizeObserver: null,
    wsObserver: null,
    scrollRaf: 0
  };

  /* --------------------------------------------------------------------------
   * Utilities
   * ------------------------------------------------------------------------ */
  function esc(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function safeStorageGet(key) {
    try { return root.localStorage ? root.localStorage.getItem(key) : null; }
    catch (_) { return null; }
  }

  function safeStorageSet(key, val) {
    try { if (root.localStorage) root.localStorage.setItem(key, String(val)); }
    catch (_) { /* ignore quota/privacy errors */ }
  }

  function parseJsonScript(id) {
    const el = document.getElementById(id);
    if (!el || !el.textContent) return null;
    try { return JSON.parse(el.textContent); }
    catch (_) { return null; }
  }

  function getBookGraph() {
    if (root.__BOOK_GRAPH__) return root.__BOOK_GRAPH__;
    if (root.BOOK_GRAPH) return root.BOOK_GRAPH;
    const parsed = parseJsonScript('data-book-graph');
    if (parsed) root.__BOOK_GRAPH__ = parsed;
    return parsed || { paragraphs: [], lexicon: [], edges: [] };
  }

  function getMentalModels() {
    if (root.__MENTAL_MODELS__) return root.__MENTAL_MODELS__;
    if (root.MENTAL_MODELS) return root.MENTAL_MODELS;
    const parsed = parseJsonScript('data-mental-models');
    if (parsed) root.__MENTAL_MODELS__ = parsed;
    return parsed || { models: [] };
  }

  function getSeedIntel() {
    if (root.__SEED_INTEL__) return root.__SEED_INTEL__;
    if (root.SEED_INTEL) return root.SEED_INTEL;
    const parsed = parseJsonScript('data-seed-intel');
    if (parsed) root.__SEED_INTEL__ = parsed;
    return Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.records) ? parsed.records : []);
  }

  function isEditableTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    if (el.closest && el.closest('[contenteditable="true"], [contenteditable=""]')) return true;
    return false;
  }

  function switchTab(tabId) {
    if (root.StudioBus && typeof root.StudioBus.switchTab === 'function') {
      root.StudioBus.switchTab(tabId);
    } else if (root.AppController && typeof root.AppController.switchTab === 'function') {
      root.AppController.switchTab(tabId);
    } else {
      document.querySelectorAll('.atelier-tab-btn').forEach(function (b) {
        b.classList.toggle('is-active', b.dataset.tab === tabId);
      });
      document.querySelectorAll('.atelier-tab').forEach(function (s) {
        s.classList.toggle('is-active', s.id === 'tab-' + tabId);
      });
      if (typeof root.__ensureTabMounted === 'function') root.__ensureTabMounted(tabId);
    }
    requestAnimationFrame(function () {
      updateTabIndicator();
      updateProgressRail();
    });
  }

  function getActiveTabId() {
    const activeBtn = document.querySelector('.atelier-tab-btn.is-active');
    if (activeBtn && activeBtn.dataset.tab) return activeBtn.dataset.tab;
    const activeSec = document.querySelector('.atelier-tab.is-active');
    if (activeSec && activeSec.id) return activeSec.id.replace(/^tab-/, '');
    return 'graph';
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  /* --------------------------------------------------------------------------
   * Scoped Styles (ensures crisp UX even if external CSS is loaded later)
   * ------------------------------------------------------------------------ */
  function injectStyles() {
    if (document.getElementById('atelier-ux-styles')) return;
    const style = document.createElement('style');
    style.id = 'atelier-ux-styles';
    style.textContent = `
      #atelier-progress-rail {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 2px;
        z-index: 9990;
        pointer-events: none;
        background: transparent;
      }
      #atelier-progress-rail > .atelier-progress-fill {
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, var(--accent-gold, #f5b942), var(--accent-mint, #38d9a9));
        box-shadow: 0 0 8px rgba(245, 185, 66, 0.55);
        transition: width 110ms linear;
      }

      .atelier-tabs {
        position: relative;
      }
      .atelier-tab-indicator {
        position: absolute;
        bottom: 0;
        left: 0;
        height: 2px;
        width: 0;
        border-radius: 2px;
        background: var(--accent-gold, #f5b942);
        box-shadow: 0 0 10px rgba(245, 185, 66, 0.55);
        pointer-events: none;
        transform: translateX(0px);
        transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1), width 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
        z-index: 2;
      }

      .atelier-util-cluster {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin-left: auto;
        padding: 3px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: rgba(16, 18, 24, 0.55);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        flex-shrink: 0;
        position: relative;
        z-index: 5;
      }
      :root[data-theme="parchment"] .atelier-util-cluster {
        background: rgba(245, 239, 226, 0.82);
        border-color: rgba(45, 36, 24, 0.14);
      }
      .atelier-util-btn {
        appearance: none;
        border: 1px solid transparent;
        background: transparent;
        color: var(--ink-prose, #e8e6e1);
        font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 11px;
        font-weight: 600;
        line-height: 1;
        height: 26px;
        padding: 0 8px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        white-space: nowrap;
        transition: background 140ms ease, border-color 140ms ease, color 140ms ease, transform 120ms ease;
      }
      .atelier-util-btn:hover {
        background: rgba(245, 185, 66, 0.14);
        border-color: rgba(245, 185, 66, 0.35);
        color: var(--accent-gold, #f5b942);
      }
      .atelier-util-btn:active {
        transform: scale(0.96);
      }
      .atelier-util-btn.is-active {
        background: rgba(245, 185, 66, 0.18);
        border-color: rgba(245, 185, 66, 0.45);
        color: var(--accent-gold, #f5b942);
      }
      :root[data-theme="parchment"] .atelier-util-btn {
        color: #2c2419;
      }

      /* Typography Tuner Popover */
      #atelier-type-popover {
        position: fixed;
        top: 54px;
        right: 16px;
        width: 248px;
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(18, 20, 27, 0.94);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.48);
        color: var(--ink-prose, #eceae4);
        z-index: 9980;
        display: none;
      }
      #atelier-type-popover.is-open { display: block; }
      :root[data-theme="parchment"] #atelier-type-popover {
        background: rgba(250, 245, 234, 0.96);
        border-color: rgba(45, 36, 24, 0.18);
        color: #2c2419;
      }
      .atelier-type-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        font-family: var(--font-mono, monospace);
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--ink-muted, #9aa0ae);
        margin-bottom: 10px;
      }
      .atelier-type-controls {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .atelier-type-controls input[type="range"] {
        flex: 1;
        accent-color: var(--accent-gold, #f5b942);
        cursor: pointer;
      }
      .atelier-type-btn {
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(255, 255, 255, 0.04);
        color: inherit;
        border-radius: 7px;
        width: 28px;
        height: 26px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .atelier-type-btn:hover {
        border-color: var(--accent-gold, #f5b942);
        color: var(--accent-gold, #f5b942);
      }
      .atelier-type-reset {
        margin-top: 10px;
        width: 100%;
        padding: 5px 8px;
        border-radius: 7px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: transparent;
        color: var(--ink-muted, #9aa0ae);
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        cursor: pointer;
      }
      .atelier-type-reset:hover {
        color: var(--accent-gold, #f5b942);
        border-color: rgba(245, 185, 66, 0.4);
      }

      /* Theme overrides (lightweight hooks for parchment & midnight) */
      :root[data-theme="parchment"] body {
        background: #f5efe2 !important;
        color: #241d14 !important;
      }
      :root[data-theme="midnight"] body {
        background: #070b14 !important;
        color: #e6edf7 !important;
      }

      /* Zen Focus Mode */
      body.atelier-zen-mode .atelier-topbar {
        display: none !important;
      }
      body.atelier-zen-mode .atelier-workspace {
        padding-top: 0 !important;
        margin-top: 0 !important;
      }
      body.atelier-zen-mode #neural-graph-host {
        height: 100vh !important;
      }
      #atelier-zen-exit {
        position: fixed;
        top: 14px;
        right: 16px;
        z-index: 9995;
        display: none;
        align-items: center;
        gap: 6px;
        padding: 7px 12px;
        border-radius: 999px;
        border: 1px solid rgba(245, 185, 66, 0.45);
        background: rgba(14, 16, 22, 0.84);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        color: #f5b942;
        font-family: var(--font-mono, monospace);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.42);
      }
      body.atelier-zen-mode #atelier-zen-exit {
        display: inline-flex;
      }

      /* Spotlight Command Palette */
      #atelier-cmdk-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10000;
        background: rgba(6, 8, 12, 0.68);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        display: none;
        align-items: flex-start;
        justify-content: center;
        padding-top: 11vh;
      }
      #atelier-cmdk-backdrop.is-open { display: flex; }
      .atelier-cmdk-modal {
        width: min(680px, calc(100vw - 28px));
        border-radius: 16px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(16, 18, 25, 0.96);
        box-shadow: 0 28px 72px rgba(0, 0, 0, 0.62);
        overflow: hidden;
        color: var(--ink-prose, #eceae4);
      }
      :root[data-theme="parchment"] .atelier-cmdk-modal {
        background: rgba(250, 245, 234, 0.98);
        border-color: rgba(45, 36, 24, 0.2);
        color: #241d14;
      }
      .atelier-cmdk-input-row {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 13px 16px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .atelier-cmdk-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: inherit;
        font-size: 14px;
        font-family: var(--font-sans, system-ui, sans-serif);
      }
      .atelier-cmdk-results {
        max-height: min(60vh, 460px);
        overflow-y: auto;
        padding: 6px;
      }
      .atelier-cmdk-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 9px 11px;
        border-radius: 10px;
        cursor: pointer;
        border: 1px solid transparent;
        transition: background 100ms ease, border-color 100ms ease;
      }
      .atelier-cmdk-item.is-selected,
      .atelier-cmdk-item:hover {
        background: rgba(245, 185, 66, 0.12);
        border-color: rgba(245, 185, 66, 0.28);
      }
      .cmdk-badge {
        flex-shrink: 0;
        font-family: var(--font-mono, monospace);
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.05em;
        padding: 3px 6px;
        border-radius: 6px;
        min-width: 60px;
        text-align: center;
        text-transform: uppercase;
        border: 1px solid transparent;
      }
      .cmdk-badge.is-ruling  { background: rgba(244, 114, 182, 0.14); color: #f472b6; border-color: rgba(244, 114, 182, 0.3); }
      .cmdk-badge.is-model   { background: rgba(245, 185, 66, 0.14);  color: #f5b942; border-color: rgba(245, 185, 66, 0.32); }
      .cmdk-badge.is-para    { background: rgba(56, 217, 169, 0.13);  color: #38d9a9; border-color: rgba(56, 217, 169, 0.28); }
      .cmdk-badge.is-chapter { background: rgba(96, 165, 250, 0.14);  color: #60a5fa; border-color: rgba(96, 165, 250, 0.3); }
      .cmdk-badge.is-action  { background: rgba(167, 139, 250, 0.14); color: #a78bfa; border-color: rgba(167, 139, 250, 0.3); }
      .atelier-cmdk-meta { min-width: 0; flex: 1; }
      .atelier-cmdk-title {
        font-size: 13px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .atelier-cmdk-sub {
        font-size: 11.5px;
        color: var(--ink-muted, #9aa0ae);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .atelier-cmdk-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 7px 14px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        font-family: var(--font-mono, monospace);
        font-size: 10px;
        color: var(--ink-muted, #9aa0ae);
      }
      .cmdk-filter-bar {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        overflow-x: auto;
        scrollbar-width: none;
      }
      .cmdk-filter-bar::-webkit-scrollbar { display: none; }
      :root[data-theme="parchment"] .cmdk-filter-bar {
        border-bottom-color: rgba(45, 36, 24, 0.12);
      }
      .cmdk-filter-pill {
        appearance: none;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.04);
        color: var(--ink-muted, #9aa0ae);
        font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 10.5px;
        font-weight: 600;
        letter-spacing: 0.02em;
        line-height: 1.2;
        cursor: pointer;
        white-space: nowrap;
        transition: background 140ms ease, border-color 140ms ease, color 140ms ease, transform 100ms ease;
      }
      .cmdk-filter-pill:hover {
        border-color: rgba(245, 185, 66, 0.4);
        color: var(--accent-gold, #f5b942);
        background: rgba(245, 185, 66, 0.08);
      }
      .cmdk-filter-pill.is-active {
        background: rgba(245, 185, 66, 0.18);
        border-color: rgba(245, 185, 66, 0.55);
        color: var(--accent-gold, #f5b942);
      }
      .cmdk-filter-pill:active { transform: scale(0.96); }
      .cmdk-pill-count {
        font-size: 9.5px;
        font-weight: 700;
        opacity: 0.8;
        padding: 1px 5px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.08);
      }
      .cmdk-filter-pill.is-active .cmdk-pill-count {
        background: rgba(245, 185, 66, 0.22);
        color: inherit;
        opacity: 1;
      }
      :root[data-theme="parchment"] .cmdk-filter-pill {
        border-color: rgba(45, 36, 24, 0.18);
        background: rgba(45, 36, 24, 0.04);
        color: #5b4d3a;
      }
      :root[data-theme="parchment"] .cmdk-filter-pill.is-active {
        background: rgba(180, 120, 18, 0.14);
        border-color: rgba(180, 120, 18, 0.52);
        color: #8a5600;
      }
      @keyframes atelierCmdkJumpFlash {
        0% {
          box-shadow: 0 0 0 0 rgba(245, 185, 66, 0.85), 0 0 0 2px rgba(245, 185, 66, 0.9);
          background-color: rgba(245, 185, 66, 0.22);
        }
        45% {
          box-shadow: 0 0 22px 2px rgba(245, 185, 66, 0.5), 0 0 0 2px rgba(245, 185, 66, 0.72);
          background-color: rgba(245, 185, 66, 0.14);
        }
        100% {
          box-shadow: 0 0 0 0 rgba(245, 185, 66, 0), 0 0 0 0 rgba(245, 185, 66, 0);
        }
      }
      .cmdk-jump-flash {
        animation: atelierCmdkJumpFlash 2s cubic-bezier(0.22, 1, 0.36, 1) 1 forwards !important;
        outline: 1.5px solid rgba(245, 185, 66, 0.75) !important;
        outline-offset: 2px;
        scroll-margin-top: 84px;
      }

      /* Keyboard Shortcuts Modal */
      #atelier-shortcuts-backdrop {
        position: fixed;
        inset: 0;
        z-index: 10010;
        background: rgba(6, 8, 12, 0.65);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        display: none;
        align-items: center;
        justify-content: center;
      }
      #atelier-shortcuts-backdrop.is-open { display: flex; }
      .atelier-shortcuts-modal {
        width: min(440px, calc(100vw - 28px));
        border-radius: 14px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(16, 18, 25, 0.96);
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.58);
        color: var(--ink-prose, #eceae4);
        padding: 16px 18px;
      }
      .atelier-shortcut-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 7px 0;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        font-size: 12.5px;
      }
      .atelier-shortcut-row:last-child { border-bottom: none; }
      .atelier-kbd {
        font-family: var(--font-mono, monospace);
        font-size: 10.5px;
        padding: 2px 6px;
        border-radius: 5px;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.06);
        color: var(--accent-gold, #f5b942);
      }

      /* Glassmorphic Toast Stack */
      #atelier-toast-stack {
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 10020;
        display: flex;
        flex-direction: column;
        gap: 8px;
        pointer-events: none;
        max-width: min(360px, calc(100vw - 32px));
      }
      .atelier-toast {
        pointer-events: auto;
        padding: 9px 13px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.14);
        background: rgba(18, 20, 27, 0.86);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        color: #f3f4f6;
        font-size: 12.5px;
        font-weight: 500;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
        opacity: 0;
        transform: translateY(10px) scale(0.98);
        transition: opacity 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .atelier-toast.is-shown {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      .atelier-toast.is-mint { border-color: rgba(56, 217, 169, 0.42); color: #b7f5e1; }
      .atelier-toast.is-gold { border-color: rgba(245, 185, 66, 0.48); color: #fde68a; }
      .atelier-toast.is-warn,
      .atelier-toast.is-error { border-color: rgba(248, 113, 113, 0.45); color: #fecaca; }

      /* Smooth Card Reveal */
      .atelier-reveal {
        opacity: 0;
        transform: translateY(14px);
        transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1), transform 420ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      .atelier-reveal.is-visible {
        opacity: 1;
        transform: translateY(0);
      }
    `;
    document.head.appendChild(style);
  }

  /* --------------------------------------------------------------------------
   * Toast Notification System
   * ------------------------------------------------------------------------ */
  function ensureToastStack() {
    let stack = document.getElementById('atelier-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'atelier-toast-stack';
      stack.setAttribute('aria-live', 'polite');
      stack.setAttribute('aria-atomic', 'false');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(msg, kind) {
    const stack = ensureToastStack();
    const el = document.createElement('div');
    const normalizedKind = kind === 'ok' ? 'mint' : (kind === 'success' ? 'mint' : (kind || 'info'));
    el.className = 'atelier-toast is-' + normalizedKind;
    el.textContent = String(msg || '');
    stack.appendChild(el);
    requestAnimationFrame(function () {
      el.classList.add('is-shown');
    });
    setTimeout(function () {
      el.classList.remove('is-shown');
      setTimeout(function () { el.remove(); }, 220);
    }, 2600);
    return el;
  }

  /* --------------------------------------------------------------------------
   * Theme, Font Scale & Zen Focus Mode
   * ------------------------------------------------------------------------ */
  function applyTheme(theme, silent) {
    const next = THEMES.indexOf(theme) >= 0 ? theme : 'obsidian';
    state.theme = next;
    document.documentElement.dataset.theme = next;
    safeStorageSet(STORAGE_KEYS.theme, next);
    const btn = document.getElementById('atelier-theme-btn');
    if (btn) btn.title = 'Theme: ' + next + ' (click or press T to cycle)';
    if (!silent) toast('Theme: ' + next.charAt(0).toUpperCase() + next.slice(1), 'gold');
    return next;
  }

  function cycleTheme() {
    const idx = THEMES.indexOf(state.theme);
    const next = THEMES[(idx + 1) % THEMES.length];
    return applyTheme(next, false);
  }

  function applyFontScale(scale, silent) {
    const clamped = Math.round(clamp(Number(scale) || FONT_SCALE_DEFAULT, FONT_SCALE_MIN, FONT_SCALE_MAX) * 100) / 100;
    state.fontScale = clamped;
    document.documentElement.style.setProperty('--reader-font-scale', String(clamped));
    safeStorageSet(STORAGE_KEYS.fontScale, String(clamped));
    const slider = document.getElementById('atelier-type-slider');
    const readout = document.getElementById('atelier-type-readout');
    if (slider) slider.value = String(clamped);
    if (readout) readout.textContent = Math.round(clamped * 100) + '%';
    if (!silent) toast('Reader scale: ' + Math.round(clamped * 100) + '%', 'info');
    return clamped;
  }

  function toggleZen(force) {
    const next = typeof force === 'boolean' ? force : !state.zenMode;
    state.zenMode = next;
    document.body.classList.toggle('atelier-zen-mode', next);
    safeStorageSet(STORAGE_KEYS.zen, next ? '1' : '0');
    const btn = document.getElementById('atelier-zen-btn');
    if (btn) btn.classList.toggle('is-active', next);
    toast(next ? 'Zen Focus Mode ON (Esc or Z to exit)' : 'Zen Focus Mode OFF', 'gold');
    requestAnimationFrame(updateTabIndicator);
    return next;
  }

  function toggleAudio() {
    if (root.AtelierTTS) {
      if (typeof root.AtelierTTS.toggleDock === 'function') {
        root.AtelierTTS.toggleDock();
        return true;
      }
      if (typeof root.AtelierTTS.readActiveTab === 'function') {
        root.AtelierTTS.readActiveTab();
        return true;
      }
    }
    toast('Audio reader engine not loaded yet', 'warn');
    return false;
  }

  /* --------------------------------------------------------------------------
   * Topbar Utility Cluster + Popover + Zen Exit Button
   * ------------------------------------------------------------------------ */
  function mountUtilityCluster() {
    const topbar = document.querySelector('.atelier-topbar');
    if (!topbar || topbar.querySelector('.atelier-util-cluster')) return;

    const cluster = document.createElement('div');
    cluster.className = 'atelier-util-cluster';
    cluster.setAttribute('role', 'toolbar');
    cluster.setAttribute('aria-label', 'Atelier Utility Controls');

    cluster.innerHTML = [
      '<button type="button" class="atelier-tools-btn" id="atelier-tools-btn" aria-haspopup="true" aria-expanded="false" title="Tools">Tools <span class="atelier-tools-caret" aria-hidden="true">▾</span></button>',
      '<div class="atelier-tools-menu" id="atelier-tools-menu" role="menu" aria-label="Atelier Tools">',
      '  <div class="atelier-tools-label">Tools</div>',
      '  <button type="button" class="atelier-util-btn" id="atelier-cmdk-btn" role="menuitem" title="Spotlight Command Palette (Cmd+K / Ctrl+K)"><span class="util-ico">⌘</span><span class="util-label">Spotlight Palette</span><kbd>⌘K</kbd></button>',
      '  <button type="button" class="atelier-util-btn" id="atelier-audio-btn" role="menuitem" title="Toggle Audio Reader"><span class="util-ico">🔊</span><span class="util-label">Audio Reader</span></button>',
      '  <button type="button" class="atelier-util-btn" id="atelier-type-btn" role="menuitem" title="Typography Tuner"><span class="util-ico">Aa</span><span class="util-label">Typography</span></button>',
      '  <div class="atelier-tools-sep" role="separator"></div>',
      '  <div class="atelier-tools-label">Diagnostics</div>',
      '  <button type="button" class="atelier-util-btn" role="menuitem" data-proxy-target="#atelier-slop-radar-btn" title="Forensic Hash Slop Radar (Alt+D)"><span class="util-ico">⌖</span><span class="util-label">Slop Radar</span><kbd>Alt+D</kbd></button>',
      '  <button type="button" class="atelier-util-btn" role="menuitem" data-proxy-target="#atelier-alien-btn" title="Alien Intelligence Command Deck (Alt+X)"><span class="util-ico">👽</span><span class="util-label">Alien Lab</span><kbd>Alt+X</kbd></button>',
      '  <div class="atelier-tools-sep" role="separator"></div>',
      '  <button type="button" class="atelier-util-btn" id="atelier-theme-btn" role="menuitem" title="Cycle Theme (T)"><span class="util-ico">◐</span><span class="util-label">Cycle Theme</span><kbd>T</kbd></button>',
      '  <button type="button" class="atelier-util-btn" id="atelier-zen-btn" role="menuitem" title="Zen Focus Mode (Z)"><span class="util-ico">⛶</span><span class="util-label">Zen Focus</span><kbd>Z</kbd></button>',
      '  <button type="button" class="atelier-util-btn" id="atelier-shortcuts-btn" role="menuitem" title="Keyboard Shortcuts (?)"><span class="util-ico">?</span><span class="util-label">Shortcuts</span><kbd>?</kbd></button>',
      '</div>'
    ].join('');

    topbar.appendChild(cluster);

    // Single "Tools ▾" entry point: wires the menu, keeps all legacy button IDs working.
    (function bindToolsMenu() {
      const toolsBtn = cluster.querySelector('#atelier-tools-btn');
      const toolsMenu = cluster.querySelector('#atelier-tools-menu');
      if (!toolsBtn || !toolsMenu) return;
      function setToolsOpen(open) {
        toolsBtn.classList.toggle('is-active', open);
        toolsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        toolsMenu.classList.toggle('is-open', open);
      }
      toolsBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        setToolsOpen(!toolsMenu.classList.contains('is-open'));
      });
      toolsMenu.addEventListener('click', function (e) {
        const item = e.target && e.target.closest ? e.target.closest('.atelier-util-btn') : null;
        if (!item) return;
        const proxySel = item.getAttribute('data-proxy-target');
        if (proxySel) {
          const real = document.querySelector(proxySel);
          if (real) real.click();
        }
        setToolsOpen(false);
      });
      document.addEventListener('click', function (e) {
        if (!toolsMenu.classList.contains('is-open')) return;
        if (cluster.contains(e.target)) return;
        setToolsOpen(false);
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && toolsMenu.classList.contains('is-open')) setToolsOpen(false);
      });
    })();

    document.getElementById('atelier-cmdk-btn').addEventListener('click', function () {
      openCommandPalette();
    });
    document.getElementById('atelier-audio-btn').addEventListener('click', function () {
      toggleAudio();
    });
    document.getElementById('atelier-type-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      toggleTypePopover();
    });
    document.getElementById('atelier-theme-btn').addEventListener('click', function () {
      cycleTheme();
    });
    document.getElementById('atelier-zen-btn').addEventListener('click', function () {
      toggleZen();
    });
    document.getElementById('atelier-shortcuts-btn').addEventListener('click', function () {
      toggleShortcutsModal(true);
    });

    // Typography Tuner Popover
    if (!document.getElementById('atelier-type-popover')) {
      const pop = document.createElement('div');
      pop.id = 'atelier-type-popover';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Typography Tuner');
      pop.innerHTML = [
        '<div class="atelier-type-head"><span>Reader Font Scale</span><span id="atelier-type-readout">100%</span></div>',
        '<div class="atelier-type-controls">',
        '  <button type="button" class="atelier-type-btn" id="atelier-type-dec" aria-label="Decrease font size">−</button>',
        '  <input type="range" id="atelier-type-slider" min="' + FONT_SCALE_MIN + '" max="' + FONT_SCALE_MAX + '" step="' + FONT_SCALE_STEP + '" value="' + state.fontScale + '" />',
        '  <button type="button" class="atelier-type-btn" id="atelier-type-inc" aria-label="Increase font size">+</button>',
        '</div>',
        '<button type="button" class="atelier-type-reset" id="atelier-type-reset">Reset to 100%</button>'
      ].join('');
      document.body.appendChild(pop);

      pop.addEventListener('click', function (e) { e.stopPropagation(); });
      document.getElementById('atelier-type-slider').addEventListener('input', function (e) {
        applyFontScale(e.target.value, true);
      });
      document.getElementById('atelier-type-dec').addEventListener('click', function () {
        applyFontScale(state.fontScale - FONT_SCALE_STEP, false);
      });
      document.getElementById('atelier-type-inc').addEventListener('click', function () {
        applyFontScale(state.fontScale + FONT_SCALE_STEP, false);
      });
      document.getElementById('atelier-type-reset').addEventListener('click', function () {
        applyFontScale(FONT_SCALE_DEFAULT, false);
      });
      document.addEventListener('click', function () {
        if (state.typeOpen) toggleTypePopover(false);
      });
    }

    // Floating Zen Exit Button
    if (!document.getElementById('atelier-zen-exit')) {
      const zenExit = document.createElement('button');
      zenExit.type = 'button';
      zenExit.id = 'atelier-zen-exit';
      zenExit.textContent = '✕ Exit Zen (Z)';
      zenExit.addEventListener('click', function () { toggleZen(false); });
      document.body.appendChild(zenExit);
    }
  }

  function toggleTypePopover(force) {
    const pop = document.getElementById('atelier-type-popover');
    if (!pop) return;
    const next = typeof force === 'boolean' ? force : !state.typeOpen;
    state.typeOpen = next;
    pop.classList.toggle('is-open', next);
    const btn = document.getElementById('atelier-type-btn');
    if (btn) btn.classList.toggle('is-active', next);
  }

  /* --------------------------------------------------------------------------
   * Kinetic Tab Indicator & Reading Progress Rail
   * ------------------------------------------------------------------------ */
  function updateTabIndicator() {
    const tabsEl = document.querySelector('.atelier-tabs');
    if (!tabsEl) return;
    let indicator = tabsEl.querySelector('.atelier-tab-indicator');
    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = 'atelier-tab-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      tabsEl.appendChild(indicator);
    }
    const activeBtn = tabsEl.querySelector('.atelier-tab-btn.is-active');
    if (!activeBtn) {
      indicator.style.opacity = '0';
      return;
    }
    const parentRect = tabsEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const x = btnRect.left - parentRect.left + tabsEl.scrollLeft;
    indicator.style.opacity = '1';
    indicator.style.width = Math.max(0, btnRect.width) + 'px';
    indicator.style.transform = 'translateX(' + x + 'px)';
  }

  function mountTabIndicator() {
    const tabsEl = document.querySelector('.atelier-tabs');
    if (!tabsEl) return;
    updateTabIndicator();

    tabsEl.addEventListener('click', function () {
      requestAnimationFrame(updateTabIndicator);
    });
    tabsEl.addEventListener('scroll', updateTabIndicator, { passive: true });

    if (typeof ResizeObserver === 'function' && !state.tabResizeObserver) {
      state.tabResizeObserver = new ResizeObserver(function () {
        requestAnimationFrame(updateTabIndicator);
      });
      state.tabResizeObserver.observe(tabsEl);
    }
    if (typeof MutationObserver === 'function' && !state.tabMutationObserver) {
      state.tabMutationObserver = new MutationObserver(function () {
        requestAnimationFrame(function () {
          updateTabIndicator();
          updateProgressRail();
        });
      });
      state.tabMutationObserver.observe(tabsEl, {
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
      });
    }
    root.addEventListener('resize', updateTabIndicator, { passive: true });
  }

  function updateProgressRail() {
    const rail = document.querySelector('#atelier-progress-rail > .atelier-progress-fill');
    if (!rail) return;
    const activeTab = document.querySelector('.atelier-tab.is-active');
    let pct = 0;

    if (activeTab && activeTab.scrollHeight > activeTab.clientHeight + 8) {
      pct = (activeTab.scrollTop / (activeTab.scrollHeight - activeTab.clientHeight)) * 100;
    } else {
      const doc = document.documentElement;
      const scrollTop = root.scrollY || doc.scrollTop || document.body.scrollTop || 0;
      const maxScroll = Math.max(0, (doc.scrollHeight || 0) - (root.innerHeight || doc.clientHeight || 0));
      pct = maxScroll > 0 ? (scrollTop / maxScroll) * 100 : 0;
    }
    rail.style.width = clamp(pct, 0, 100).toFixed(2) + '%';
  }

  function mountProgressRail() {
    if (!document.getElementById('atelier-progress-rail')) {
      const rail = document.createElement('div');
      rail.id = 'atelier-progress-rail';
      rail.setAttribute('aria-hidden', 'true');
      rail.innerHTML = '<div class="atelier-progress-fill"></div>';
      document.body.appendChild(rail);
    }
    const schedule = function () {
      if (state.scrollRaf) return;
      state.scrollRaf = requestAnimationFrame(function () {
        state.scrollRaf = 0;
        updateProgressRail();
      });
    };
    root.addEventListener('scroll', schedule, { passive: true });
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    updateProgressRail();
  }

  /* --------------------------------------------------------------------------
   * Spotlight Command Palette (Cmd+K / Ctrl+K)
   * ------------------------------------------------------------------------ */
  function buildIndex() {
    const items = [];
    const bg = getBookGraph();
    const mm = getMentalModels();
    const seed = getSeedIntel();

    // 1. Quick Actions
    for (let i = 0; i < TAB_DEFS.length; i++) {
      const t = TAB_DEFS[i];
      items.push({
        type: 'action',
        badge: 'ACTION',
        title: 'Switch to ' + t.key + '. ' + t.label,
        sub: t.desc,
        action: 'tab',
        id: t.id,
        weight: 22
      });
    }
    items.push(
      { type: 'action', badge: 'ACTION', title: 'Read Active Tab Aloud', sub: 'Toggle AtelierTTS audio dock / reader', action: 'audio', id: 'audio', weight: 20 },
      { type: 'action', badge: 'ACTION', title: 'Cycle Theme (Obsidian / Parchment / Midnight)', sub: 'Shortcut: T', action: 'theme', id: 'theme', weight: 20 },
      { type: 'action', badge: 'ACTION', title: 'Toggle Zen Focus Mode', sub: 'Hide topbar chrome · Shortcut: Z', action: 'zen', id: 'zen', weight: 20 },
      { type: 'action', badge: 'ACTION', title: 'Open Keyboard Shortcuts', sub: 'View all Studio hotkeys · Shortcut: ?', action: 'shortcuts', id: 'shortcuts', weight: 18 },
      { type: 'action', badge: 'ACTION', title: 'Reset Reader Font Scale (100%)', sub: 'Restore default --reader-font-scale', action: 'reset-font', id: 'reset-font', weight: 16 }
    );

    // 2. Dialectic & CEO Boardroom Rulings (136 entries, INT-BRD01–61 etc.)
    for (let i = 0; i < seed.length; i++) {
      const r = seed[i];
      if (!r || typeof r !== 'object') continue;
      const intelId = r.Intel_ID || r.id || '';
      const title = r.Title || r.title || intelId || 'Ruling';
      const summary = r.Summary_Text || r.summary || '';
      const verdict = r.Verdict ? (' · ' + r.Verdict) : '';
      const sec = r.Section ? (' · ' + r.Section) : '';
      const pid = r.P_ID || r.p_id || '';
      items.push({
        type: 'ruling',
        badge: 'RULING',
        title: (intelId ? intelId + ' · ' : '') + title,
        sub: (r.Intel_Kind || r.Origin_Engine || 'DIALECTIC') + sec + verdict + (summary ? ' — ' + summary.slice(0, 140) : ''),
        id: intelId || pid,
        p_id: pid,
        section: r.Section || '',
        model_term: r.Model_Term || '',
        weight: /INT-BRD/i.test(intelId) ? 18 : 14
      });
    }

    // 3. Mental Models (67 entries)
    const modelsArr = Array.isArray(mm) ? mm : (mm.models || []);
    for (let i = 0; i < modelsArr.length; i++) {
      const m = modelsArr[i];
      if (!m || !m.term) continue;
      items.push({
        type: 'model',
        badge: 'MODEL',
        title: m.term,
        sub: (m.defining_section || '') + (m.crisp_definition ? ' · ' + m.crisp_definition : ''),
        id: m.term,
        p_id: m.defining_p_id || '',
        weight: 16
      });
    }

    // 4. Chapters (derived uniquely from BOOK_GRAPH.paragraphs) + Paragraphs (1,288)
    const seenChapters = new Map();
    const paras = bg.paragraphs || [];
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      if (!p) continue;
      const sec = p.section || '';
      if (sec && !seenChapters.has(sec)) {
        const secTitle = p.section_title || sec;
        seenChapters.set(sec, { count: 1, title: secTitle, firstPid: p.p_id || '' });
      } else if (sec) {
        seenChapters.get(sec).count += 1;
      }
      const firstLine = (p.lines && p.lines[0] && p.lines[0].text) ? p.lines[0].text : '';
      items.push({
        type: 'para',
        badge: 'PARA',
        title: (p.p_id || '') + (sec ? ' (' + sec + (p.load_bearing_rank ? ' · Rk ' + p.load_bearing_rank : '') + ')' : ''),
        sub: p.summary || firstLine || '',
        id: p.p_id || '',
        section: sec,
        weight: 10
      });
    }

    seenChapters.forEach(function (info, sec) {
      items.push({
        type: 'chapter',
        badge: 'CHAPTER',
        title: sec + ' — ' + info.title,
        sub: info.count + ' paragraphs · Jump to Manuscript',
        id: sec,
        p_id: info.firstPid,
        weight: 17
      });
    });

    // Precompute lowercase search string for instant filtering
    for (let i = 0; i < items.length; i++) {
      const x = items[i];
      x._hayTitle = String(x.title || '').toLowerCase();
      x._haySub = String(x.sub || '').toLowerCase();
      x._hayId = String(x.id || '').toLowerCase();
    }

    state.cmdIndex = items;
    state.indexBuilt = true;
    return items.length;
  }

  function scoreItem(item, q, tokens) {
    let score = item.weight || 0;
    const t = item._hayTitle;
    const s = item._haySub;
    const id = item._hayId;

    if (id === q) score += 200;
    else if (t === q) score += 180;
    else if (t.startsWith(q)) score += 120;
    else if (id.startsWith(q)) score += 110;
    else if (t.includes(q)) score += 75;
    else if (s.includes(q)) score += 40;
    else {
      // Fuzzy / multi-token match
      let tokenHits = 0;
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (t.includes(tok)) { score += 22; tokenHits++; }
        else if (s.includes(tok)) { score += 10; tokenHits++; }
        else if (id.includes(tok)) { score += 18; tokenHits++; }
      }
      if (tokenHits < tokens.length) return -1;
    }
    return score;
  }

  function cssEsc(val) {
    const s = String(val == null ? '' : val);
    if (root.CSS && typeof root.CSS.escape === 'function') return root.CSS.escape(s);
    return s.replace(/["\\#.:[\](),]/g, '\\$&');
  }

  function flashElement(el) {
    if (!el) return;
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    el.classList.remove('cmdk-jump-flash', 'is-highlighted');
    // Force reflow so rapid consecutive jumps restart the 2s gold pulse
    void el.offsetWidth;
    el.classList.add('cmdk-jump-flash');
    clearTimeout(el._cmdkFlashTimer);
    el._cmdkFlashTimer = setTimeout(function () {
      el.classList.remove('cmdk-jump-flash');
    }, 2050);
  }

  function computeCategoryResults(query, filter) {
    if (!state.indexBuilt) buildIndex();
    const q = String(query || '').trim().toLowerCase();
    const activeFilter = CMDK_FILTERS.some(function (f) { return f.id === filter; }) ? filter : 'all';
    const counts = { all: 0, ruling: 0, model: 0, chapter: 0, para: 0, action: 0 };

    if (!q) {
      for (let i = 0; i < state.cmdIndex.length; i++) {
        const t = state.cmdIndex[i].type;
        if (counts[t] !== undefined) counts[t] += 1;
        counts.all += 1;
      }
      if (activeFilter === 'all') {
        const actions = state.cmdIndex.filter(function (x) { return x.type === 'action'; }).slice(0, 7);
        const rulings = state.cmdIndex.filter(function (x) { return x.type === 'ruling'; }).slice(0, 6);
        const chapters = state.cmdIndex.filter(function (x) { return x.type === 'chapter'; }).slice(0, 4);
        const models = state.cmdIndex.filter(function (x) { return x.type === 'model'; }).slice(0, 4);
        const paras = state.cmdIndex.filter(function (x) { return x.type === 'para'; }).slice(0, 3);
        return { items: actions.concat(rulings, chapters, models, paras).slice(0, 24), counts: counts };
      }
      const bucket = state.cmdIndex.filter(function (x) { return x.type === activeFilter; });
      return { items: bucket.slice(0, 24), counts: counts };
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    const ranked = [];
    for (let i = 0; i < state.cmdIndex.length; i++) {
      const item = state.cmdIndex[i];
      const sc = scoreItem(item, q, tokens);
      if (sc > 0) {
        counts.all += 1;
        if (counts[item.type] !== undefined) counts[item.type] += 1;
        if (activeFilter === 'all' || item.type === activeFilter) {
          ranked.push({ item: item, score: sc });
        }
      }
    }
    ranked.sort(function (a, b) {
      return b.score - a.score;
    });
    return { items: ranked.slice(0, 24).map(function (r) { return r.item; }), counts: counts };
  }

  function searchIndex(query, filter) {
    return computeCategoryResults(query, filter || 'all').items;
  }

  function setCmdFilter(filterId, shouldFocusInput) {
    const valid = CMDK_FILTERS.some(function (f) { return f.id === filterId; }) ? filterId : 'all';
    state.cmdFilter = valid;
    const bar = document.getElementById('cmdk-filter-bar');
    if (bar) {
      bar.querySelectorAll('.cmdk-filter-pill').forEach(function (btn) {
        const active = btn.dataset.cmdkFilter === valid;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    const input = document.getElementById('atelier-cmdk-input');
    const q = input ? input.value : state.cmdQuery;
    renderCommandResults(q);
    if (shouldFocusInput && input) input.focus();
  }

  function cycleCmdFilter(dir) {
    const step = dir < 0 ? -1 : 1;
    const idx = CMDK_FILTERS.findIndex(function (f) { return f.id === state.cmdFilter; });
    const nextIdx = (idx + step + CMDK_FILTERS.length) % CMDK_FILTERS.length;
    setCmdFilter(CMDK_FILTERS[nextIdx].id, false);
  }

  function findDialecticCard(host, item) {
    const id = String(item.id || '').trim();
    if (id) {
      const escId = cssEsc(id);
      let target = host.querySelector('[data-intel-id="' + escId + '"]');
      if (target) return target.classList.contains('ds-card') ? target : (target.closest('.ds-card') || target);

      const actionBtn = host.querySelector(
        '[data-jump-id="' + escId + '"], [data-to-cmd="' + escId + '"], [data-apply-id="' + escId + '"], [data-dismiss-id="' + escId + '"]'
      );
      if (actionBtn) return actionBtn.closest('.ds-card') || actionBtn;
    }

    const cards = host.querySelectorAll('.ds-card');
    const idLow = id.toLowerCase();
    const rawTitle = String(item.title || '').replace(/^[^·]+·\s*/, '').trim().toLowerCase();
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const titleEl = card.querySelector('.ds-card-title');
      const titleText = titleEl ? titleEl.textContent.trim().toLowerCase() : '';
      if (rawTitle && titleText && (titleText === rawTitle || titleText.includes(rawTitle))) {
        return card;
      }
      if (idLow && card.textContent.toLowerCase().includes(idLow)) {
        return card;
      }
    }
    return null;
  }

  function executeCommandItem(item, opts) {
    const shiftKey = Boolean(opts && opts.shiftKey);
    closeCommandPalette();
    if (!item) return;

    if (item.type === 'action') {
      if (item.action === 'tab') {
        switchTab(item.id);
        toast('Switched to ' + item.title.replace(/^Switch to /, ''), 'info');
      } else if (item.action === 'audio') {
        toggleAudio();
      } else if (item.action === 'theme') {
        cycleTheme();
      } else if (item.action === 'zen') {
        toggleZen();
      } else if (item.action === 'shortcuts') {
        toggleShortcutsModal(true);
      } else if (item.action === 'reset-font') {
        applyFontScale(FONT_SCALE_DEFAULT, false);
      }
      return;
    }

    if (item.type === 'model') {
      if (root.StudioBus && typeof root.StudioBus.goModel === 'function') {
        root.StudioBus.goModel(item.id);
      } else {
        switchTab('models');
        if (root.MentalModelsView && typeof root.MentalModelsView.selectModel === 'function') {
          root.MentalModelsView.selectModel(item.id);
        } else if (root.StudioBus && typeof root.StudioBus.emit === 'function') {
          root.StudioBus.emit('model:select', { term: item.id, source: 'cmdk' });
        }
      }
      setTimeout(function () {
        const host = document.getElementById('mental-models-host') || document.getElementById('tab-models');
        if (!host) return;
        const term = String(item.id || '');
        const escTerm = cssEsc(term);
        let target = host.querySelector('[data-select-model="' + escTerm + '"]');
        if (!target) {
          const candidates = host.querySelectorAll('.mm-card, .mm-item');
          const low = term.toLowerCase();
          for (let i = 0; i < candidates.length; i++) {
            const nameEl = candidates[i].querySelector('.mm-card-name') || candidates[i];
            if (nameEl.textContent.trim().toLowerCase() === low || nameEl.textContent.toLowerCase().includes(low)) {
              target = candidates[i];
              break;
            }
          }
        }
        if (target) {
          if (!target.classList.contains('active')) {
            try { target.click(); } catch (_) { /* ignore */ }
          }
          flashElement(target);
        }
      }, 90);
      toast('Model: ' + item.title, 'gold');
      return;
    }

    if (item.type === 'para') {
      const pid = String(item.id || '');
      if (shiftKey) {
        if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
          root.StudioBus.goManuscript(item.section || undefined, pid);
        } else {
          switchTab('manuscript');
          if (root.ManuscriptView && typeof root.ManuscriptView.jumpTo === 'function') {
            root.ManuscriptView.jumpTo(item.section || undefined, pid);
          }
        }
        setTimeout(function () {
          const host = document.getElementById('manuscript-host') || document.getElementById('tab-manuscript');
          if (!host || !pid) return;
          const el = host.querySelector('[data-pid="' + cssEsc(pid) + '"], [data-p-id="' + cssEsc(pid) + '"]');
          if (el) flashElement(el);
        }, 120);
        toast('Manuscript Para: ' + pid, 'mint');
        return;
      }

      if (root.StudioBus && typeof root.StudioBus.goPara === 'function') {
        root.StudioBus.goPara(pid);
      } else {
        switchTab('xray');
        if (root.StudioBus && typeof root.StudioBus.emit === 'function') {
          root.StudioBus.emit('para:select', { p_id: pid, source: 'cmdk' });
        }
      }
      if (root.ParaXRayView && typeof root.ParaXRayView.selectParagraph === 'function') {
        try { root.ParaXRayView.selectParagraph(pid); } catch (_) { /* ignore */ }
      }
      setTimeout(function () {
        const host = document.getElementById('para-xray-host') || document.getElementById('tab-xray');
        if (!host || !pid) return;
        const el = host.querySelector('[data-p-id="' + cssEsc(pid) + '"], [data-pid="' + cssEsc(pid) + '"]');
        if (el) {
          try { el.click(); } catch (_) { /* ignore */ }
          flashElement(el);
        }
      }, 100);
      toast('Paragraph: ' + pid + ' (Shift+Enter opens Manuscript)', 'mint');
      return;
    }

    if (item.type === 'chapter') {
      const sec = String(item.id || '');
      const pid = String(item.p_id || '');
      if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
        root.StudioBus.goManuscript(sec, pid || undefined);
      } else {
        switchTab('manuscript');
        if (root.ManuscriptView && typeof root.ManuscriptView.jumpTo === 'function') {
          root.ManuscriptView.jumpTo(sec, pid || undefined);
        }
      }
      setTimeout(function () {
        const host = document.getElementById('manuscript-host') || document.getElementById('tab-manuscript');
        if (!host) return;
        if (sec) {
          const secBtn = host.querySelector('.mr-sec-btn[data-sec="' + cssEsc(sec) + '"]');
          if (secBtn && !secBtn.classList.contains('active')) {
            try { secBtn.click(); } catch (_) { /* ignore */ }
          }
        }
        setTimeout(function () {
          const target = (pid && host.querySelector('[data-pid="' + cssEsc(pid) + '"]')) ||
            host.querySelector('.mr-para.is-heading') ||
            host.querySelector('.mr-para');
          if (target) flashElement(target);
        }, 60);
      }, 90);
      toast('Chapter: ' + item.title, 'info');
      return;
    }

    if (item.type === 'ruling') {
      switchTab('dialectic');
      if (root.StudioBus && typeof root.StudioBus.emit === 'function') {
        root.StudioBus.emit('dialectic:select', { intel_id: item.id, p_id: item.p_id, model_term: item.model_term });
      }
      const attemptJump = function (didResetFilters) {
        const host = document.getElementById('dialectic-host') || document.getElementById('tab-dialectic');
        if (!host) return;

        // Ensure Dossiers subview is active so .ds-card items are mounted
        const dossiersTab = host.querySelector('[data-subview="dossiers"]');
        if (dossiersTab && !dossiersTab.classList.contains('active') && !didResetFilters) {
          dossiersTab.click();
          setTimeout(function () { attemptJump(false); }, 80);
          return;
        }

        let target = findDialecticCard(host, item);
        if (!target && !didResetFilters) {
          // Clear any active search input or category filter so the target card is rendered
          const searchInput = host.querySelector('input[type="search"], input[type="text"]');
          if (searchInput && searchInput.value) {
            searchInput.value = '';
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
          const allChip = host.querySelector('[data-filter="all"]');
          if (allChip && !allChip.classList.contains('active')) {
            allChip.click();
          }
          setTimeout(function () { attemptJump(true); }, 100);
          return;
        }

        if (target) {
          flashElement(target);
        }
      };
      setTimeout(function () { attemptJump(false); }, 110);
      toast('Ruling: ' + item.id, 'gold');
    }
  }

  function ensureCommandPaletteDOM() {
    if (document.getElementById('atelier-cmdk-backdrop')) return;
    const backdrop = document.createElement('div');
    backdrop.id = 'atelier-cmdk-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Spotlight Command Palette');

    const pillsHtml = CMDK_FILTERS.map(function (f) {
      const isAct = f.id === state.cmdFilter;
      return '<button type="button" class="cmdk-filter-pill' + (isAct ? ' is-active' : '') + '" data-cmdk-filter="' + f.id + '" aria-pressed="' + (isAct ? 'true' : 'false') + '">' +
        esc(f.label) + ' <span class="cmdk-pill-count" data-cmdk-count="' + f.id + '">0</span>' +
        '</button>';
    }).join('');

    backdrop.innerHTML = [
      '<div class="atelier-cmdk-modal">',
      '  <div class="atelier-cmdk-input-row">',
      '    <span style="color:var(--accent-gold,#f5b942);font-family:var(--font-mono,monospace);font-weight:700;">⌘</span>',
      '    <input type="text" class="atelier-cmdk-input" id="atelier-cmdk-input" placeholder="Search 18 chapters, 1,288 paras, 67 models, 136 rulings (INT-BRD01…61), or actions..." autocomplete="off" spellcheck="false" />',
      '    <span class="atelier-kbd">ESC</span>',
      '  </div>',
      '  <div class="cmdk-filter-bar" id="cmdk-filter-bar" role="toolbar" aria-label="Filter results by category">',
      '    ' + pillsHtml,
      '  </div>',
      '  <div class="atelier-cmdk-results" id="atelier-cmdk-results" role="listbox"></div>',
      '  <div class="atelier-cmdk-foot">',
      '    <span>↑↓ navigate · ⇥ filter · ↵ jump · ⇧↵ para→manuscript · esc close</span>',
      '    <span id="atelier-cmdk-count"></span>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeCommandPalette();
    });

    const filterBar = document.getElementById('cmdk-filter-bar');
    filterBar.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-cmdk-filter]');
      if (!btn) return;
      setCmdFilter(btn.dataset.cmdkFilter, true);
    });

    const input = document.getElementById('atelier-cmdk-input');
    input.addEventListener('input', function (e) {
      const val = e.target.value;
      state.cmdQuery = val;
      if (state.cmdSearchTimer) clearTimeout(state.cmdSearchTimer);
      state.cmdSearchTimer = setTimeout(function () {
        state.cmdSearchTimer = null;
        renderCommandResults(val);
      }, 40);
    });
  }

  function updateCmdkSelection() {
    const list = document.getElementById('atelier-cmdk-results');
    if (!list) return;
    const items = list.querySelectorAll('.atelier-cmdk-item');
    items.forEach(function (el, idx) {
      const sel = idx === state.cmdCursor;
      el.classList.toggle('is-selected', sel);
      el.setAttribute('aria-selected', sel ? 'true' : 'false');
      if (sel && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function renderCommandResults(query) {
    const resultsEl = document.getElementById('atelier-cmdk-results');
    const countEl = document.getElementById('atelier-cmdk-count');
    if (!resultsEl) return;

    state.cmdQuery = String(query || '');
    const res = computeCategoryResults(state.cmdQuery, state.cmdFilter);
    state.cmdMatches = res.items;
    state.cmdCounts = res.counts;
    state.cmdCursor = 0;

    // Update live match counts on filter pills
    CMDK_FILTERS.forEach(function (f) {
      const badge = document.querySelector('[data-cmdk-count="' + f.id + '"]');
      if (badge) badge.textContent = String(res.counts[f.id] || 0);
    });

    if (countEl) {
      const activeTotal = res.counts[state.cmdFilter] || 0;
      countEl.textContent = state.cmdMatches.length + ' shown · ' + activeTotal + ' matches (' + state.cmdIndex.length + ' indexed)';
    }

    if (!state.cmdMatches.length) {
      const filterLabel = state.cmdFilter === 'all' ? 'entries' : state.cmdFilter + 's';
      resultsEl.innerHTML = '<div style="padding:26px;text-align:center;color:var(--ink-muted,#9aa0ae);font-size:12.5px;">No matching ' + esc(filterLabel) + '. Press <span class="atelier-kbd">Tab</span> to switch category filter.</div>';
      return;
    }

    resultsEl.innerHTML = state.cmdMatches.map(function (m, i) {
      const badgeCls = 'is-' + m.type;
      return [
        '<div class="atelier-cmdk-item' + (i === 0 ? ' is-selected' : '') + '" role="option" aria-selected="' + (i === 0 ? 'true' : 'false') + '" data-cmdk-idx="' + i + '">',
        '  <span class="cmdk-badge ' + badgeCls + '">' + esc(m.badge) + '</span>',
        '  <div class="atelier-cmdk-meta">',
        '    <div class="atelier-cmdk-title">' + esc(m.title) + '</div>',
        '    <div class="atelier-cmdk-sub">' + esc(m.sub) + '</div>',
        '  </div>',
        '</div>'
      ].join('');
    }).join('');

    resultsEl.querySelectorAll('[data-cmdk-idx]').forEach(function (el) {
      el.addEventListener('click', function (ev) {
        const idx = Number(el.dataset.cmdkIdx);
        executeCommandItem(state.cmdMatches[idx], { shiftKey: ev.shiftKey });
      });
    });
  }

  function openCommandPalette(initialQuery, initialFilter) {
    if (!state.indexBuilt) buildIndex();
    ensureCommandPaletteDOM();
    toggleTypePopover(false);
    toggleShortcutsModal(false);

    // Close legacy command palette if open
    const legacy = document.getElementById('cmd-backdrop');
    if (legacy) legacy.classList.remove('is-open');

    if (initialFilter && CMDK_FILTERS.some(function (f) { return f.id === initialFilter; })) {
      state.cmdFilter = initialFilter;
    }
    const bar = document.getElementById('cmdk-filter-bar');
    if (bar) {
      bar.querySelectorAll('.cmdk-filter-pill').forEach(function (btn) {
        const active = btn.dataset.cmdkFilter === state.cmdFilter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    const backdrop = document.getElementById('atelier-cmdk-backdrop');
    const input = document.getElementById('atelier-cmdk-input');
    backdrop.classList.add('is-open');
    state.cmdOpen = true;
    input.value = initialQuery || '';
    state.cmdQuery = input.value;
    if (state.cmdSearchTimer) {
      clearTimeout(state.cmdSearchTimer);
      state.cmdSearchTimer = null;
    }
    renderCommandResults(input.value);
    setTimeout(function () { input.focus(); }, 16);
  }

  function closeCommandPalette() {
    if (state.cmdSearchTimer) {
      clearTimeout(state.cmdSearchTimer);
      state.cmdSearchTimer = null;
    }
    const backdrop = document.getElementById('atelier-cmdk-backdrop');
    if (backdrop) backdrop.classList.remove('is-open');
    state.cmdOpen = false;
  }

  /* --------------------------------------------------------------------------
   * Keyboard Shortcuts Modal
   * ------------------------------------------------------------------------ */
  function ensureShortcutsModal() {
    if (document.getElementById('atelier-shortcuts-backdrop')) return;
    const backdrop = document.createElement('div');
    backdrop.id = 'atelier-shortcuts-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Keyboard Shortcuts');
    backdrop.innerHTML = [
      '<div class="atelier-shortcuts-modal">',
      '  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">',
      '    <strong style="font-size:13.5px;letter-spacing:0.02em;">Keyboard Shortcuts</strong>',
      '    <span class="atelier-kbd">ESC</span>',
      '  </div>',
      '  <div class="atelier-shortcut-row"><span>Spotlight Command Palette</span><span><span class="atelier-kbd">⌘K</span> / <span class="atelier-kbd">Ctrl+K</span></span></div>',
      '  <div class="atelier-shortcut-row"><span>Switch Studio Tabs</span><span class="atelier-kbd">1 – 7</span></div>',
      '  <div class="atelier-shortcut-row"><span>Cycle Theme (Obsidian / Parchment / Midnight)</span><span class="atelier-kbd">T</span></div>',
      '  <div class="atelier-shortcut-row"><span>Toggle Zen Focus Mode</span><span class="atelier-kbd">Z</span></div>',
      '  <div class="atelier-shortcut-row"><span>Jump to Dialectic &amp; Boardroom Rulings</span><span class="atelier-kbd">D</span></div>',
      '  <div class="atelier-shortcut-row"><span>Open This Shortcuts Reference</span><span class="atelier-kbd">?</span></div>',
      '  <div class="atelier-shortcut-row"><span>Close Palette / Popover / Exit Zen</span><span class="atelier-kbd">Esc</span></div>',
      '</div>'
    ].join('');
    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) toggleShortcutsModal(false);
    });
  }

  function toggleShortcutsModal(force) {
    ensureShortcutsModal();
    const backdrop = document.getElementById('atelier-shortcuts-backdrop');
    if (!backdrop) return;
    const next = typeof force === 'boolean' ? force : !state.shortcutsOpen;
    state.shortcutsOpen = next;
    backdrop.classList.toggle('is-open', next);
  }

  /* --------------------------------------------------------------------------
   * Global Keyboard Shortcuts (capture phase to prevent double Cmd+K palettes)
   * ------------------------------------------------------------------------ */
  function bindKeyboardShortcuts() {
    root.addEventListener('keydown', function (e) {
      const key = e.key || '';
      const low = key.toLowerCase();

      // Cmd+K / Ctrl+K always opens Spotlight Palette (overrides legacy palette)
      if ((e.metaKey || e.ctrlKey) && low === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (state.cmdOpen) closeCommandPalette();
        else openCommandPalette('');
        return;
      }

      // Active Command Palette navigation
      if (state.cmdOpen) {
        if (key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          closeCommandPalette();
        } else if (key === 'Tab') {
          e.preventDefault();
          e.stopImmediatePropagation();
          cycleCmdFilter(e.shiftKey ? -1 : 1);
          const input = document.getElementById('atelier-cmdk-input');
          if (input && document.activeElement !== input) input.focus();
        } else if (key === 'ArrowDown') {
          e.preventDefault();
          if (state.cmdMatches.length) {
            state.cmdCursor = (state.cmdCursor + 1) % state.cmdMatches.length;
            updateCmdkSelection();
          }
        } else if (key === 'ArrowUp') {
          e.preventDefault();
          if (state.cmdMatches.length) {
            state.cmdCursor = (state.cmdCursor - 1 + state.cmdMatches.length) % state.cmdMatches.length;
            updateCmdkSelection();
          }
        } else if (key === 'Enter') {
          e.preventDefault();
          if (state.cmdSearchTimer) {
            clearTimeout(state.cmdSearchTimer);
            state.cmdSearchTimer = null;
            const input = document.getElementById('atelier-cmdk-input');
            renderCommandResults(input ? input.value : state.cmdQuery);
          }
          executeCommandItem(state.cmdMatches[state.cmdCursor], { shiftKey: e.shiftKey });
        }
        return;
      }

      // Escape closes overlays or exits Zen mode
      if (key === 'Escape') {
        if (state.shortcutsOpen) { e.preventDefault(); toggleShortcutsModal(false); return; }
        if (state.typeOpen) { e.preventDefault(); toggleTypePopover(false); return; }
        if (state.zenMode) { e.preventDefault(); toggleZen(false); return; }
        return;
      }

      // Ignore single-key shortcuts inside form controls / editable content
      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;

      if (key >= '1' && key <= '7') {
        const def = TAB_DEFS[Number(key) - 1];
        if (def) {
          e.preventDefault();
          switchTab(def.id);
          toast(def.key + '. ' + def.label, 'info');
        }
        return;
      }

      if (low === 't') {
        e.preventDefault();
        cycleTheme();
      } else if (low === 'z') {
        e.preventDefault();
        toggleZen();
      } else if (low === 'd') {
        e.preventDefault();
        switchTab('dialectic');
        toast('7. Dialectic & Sources', 'info');
      } else if (key === '?') {
        e.preventDefault();
        toggleShortcutsModal();
      }
    }, true);
  }

  /* --------------------------------------------------------------------------
   * Smooth Card Reveal Observer (.atelier-reveal -> .is-visible)
   * ------------------------------------------------------------------------ */
  function observeReveals(scope) {
    const container = scope && scope.querySelectorAll ? scope : document;
    const nodes = container.querySelectorAll('.atelier-reveal:not(.is-visible)');
    if (!nodes.length) return;

    if (typeof IntersectionObserver !== 'function') {
      nodes.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }

    if (!state.revealObserver) {
      state.revealObserver = new IntersectionObserver(function (entries, observer) {
        let batchIdx = 0;
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          const delay = Math.min(batchIdx * 36, 220);
          batchIdx++;
          setTimeout(function () {
            el.classList.add('is-visible');
          }, delay);
          observer.unobserve(el);
        });
      }, { rootMargin: '0px 0px -32px 0px', threshold: 0.05 });
    }

    nodes.forEach(function (el) {
      state.revealObserver.observe(el);
    });
  }

  /* --------------------------------------------------------------------------
   * Public Init & API
   * ------------------------------------------------------------------------ */
  function init() {
    if (state.initialized || root.__ATELIER_UX_INIT__) return root.AtelierUX;
    state.initialized = true;
    root.__ATELIER_UX_INIT__ = true;

    injectStyles();

    // Restore persisted theme, font scale, and zen state
    const savedTheme = safeStorageGet(STORAGE_KEYS.theme);
    applyTheme(savedTheme || document.documentElement.dataset.theme || 'obsidian', true);

    const savedScale = safeStorageGet(STORAGE_KEYS.fontScale);
    applyFontScale(savedScale ? parseFloat(savedScale) : FONT_SCALE_DEFAULT, true);

    mountUtilityCluster();
    mountTabIndicator();
    mountProgressRail();
    ensureToastStack();
    bindKeyboardShortcuts();

    if (safeStorageGet(STORAGE_KEYS.zen) === '1') {
      state.zenMode = true;
      document.body.classList.add('atelier-zen-mode');
      const zenBtn = document.getElementById('atelier-zen-btn');
      if (zenBtn) zenBtn.classList.add('is-active');
    }

    // Build Command Palette search index lazily on idle (or immediately on open)
    if (typeof root.requestIdleCallback === 'function') {
      root.requestIdleCallback(function () { buildIndex(); }, { timeout: 600 });
    } else {
      setTimeout(buildIndex, 120);
    }

    observeReveals(document);

    // Re-scan reveals when dynamic tabs mount (single observer instance)
    const workspace = document.querySelector('.atelier-workspace');
    if (workspace && typeof MutationObserver === 'function' && !state.wsObserver) {
      state.wsObserver = new MutationObserver(function () {
        observeReveals(workspace);
      });
      state.wsObserver.observe(workspace, { childList: true, subtree: true });
    }

    return root.AtelierUX;
  }

  const AtelierUX = {
    init: init,
    toast: toast,
    openCommandPalette: openCommandPalette,
    closeCommandPalette: closeCommandPalette,
    setCmdFilter: setCmdFilter,
    searchIndex: searchIndex,
    rebuildIndex: buildIndex,
    switchTab: switchTab,
    getActiveTabId: getActiveTabId,
    cycleTheme: cycleTheme,
    setTheme: function (theme) { return applyTheme(theme, false); },
    getTheme: function () { return state.theme; },
    setFontScale: function (scale) { return applyFontScale(scale, false); },
    getFontScale: function () { return state.fontScale; },
    toggleTypePopover: toggleTypePopover,
    toggleZen: toggleZen,
    toggleAudio: toggleAudio,
    toggleShortcutsModal: toggleShortcutsModal,
    updateTabIndicator: updateTabIndicator,
    updateProgressRail: updateProgressRail,
    observeReveals: observeReveals
  };

  root.AtelierUX = AtelierUX;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
