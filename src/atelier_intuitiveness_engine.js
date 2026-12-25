/**
 * ANTI-PHILOSOPHY Command Center — Intuitiveness, Navigation & Workflow Guide Engine (v3.4)
 * Zero-dependency UX layer that makes the 7-tab studio immediately self-evident:
 *   1. Compact Contextual Strip below Topbar: Back/Forward History (Alt+[ / Alt+]),
 *      1-line plain-English tab orientation, and 3 context-aware 1-click workflow pills.
 *   2. Persistent "Resume Last Spot" (localStorage) across sessions.
 *   3. Non-blocking "🧭 Workflow Hub" popover (4 goal-first entry cards: Read & Listen,
 *      Hunt AI Slop, Review 136 Rulings, Search Everything ⌘K).
 *   4. Plain-English hover tooltips on all 7 tabs + single-key 1–7 workspace switching.
 */
(function (root) {
  'use strict';

  if (root.__ATELIER_INTUIT_INIT__) return;
  root.__ATELIER_INTUIT_INIT__ = true;

  const STORAGE_LAST = 'ap_atelier_last_spot_v1';
  const STORAGE_STRIP = 'ap_atelier_guide_collapsed_v1';

  const TAB_META = {
    graph: {
      name: 'Neural Graph',
      hint: 'Visual map of how chapters, concepts, and arguments connect. Click any node to inspect.',
      actions: [
        { id: 'go-manuscript', label: '📖 Read Manuscript' },
        { id: 'open-radar', label: '🎯 Hunt AI Slop' },
        { id: 'go-dialectic', label: '⚔️ 136 Rulings' }
      ]
    },
    models: {
      name: 'Mental Models',
      hint: 'All 67 core philosophical frameworks & definitions. Click any card to read or listen.',
      actions: [
        { id: 'open-cmdk', label: '🔍 Search Models (⌘K)' },
        { id: 'open-audio', label: '🔊 Audio Studio' },
        { id: 'go-manuscript', label: '📖 Read Manuscript' }
      ]
    },
    xray: {
      name: 'Para X-Ray',
      hint: 'Deep structural anatomy of one paragraph — dependencies, blast radius, and line roles.',
      actions: [
        { id: 'open-radar-para', label: '🎯 De-AI This Para' },
        { id: 'go-manuscript', label: '📖 Open in Reader' },
        { id: 'open-audio', label: '🔊 Listen' }
      ]
    },
    linelab: {
      name: 'Line Lab',
      hint: 'Sentence-level rhythm & load-bearing analysis across 6,798 lines. Click 🎯 on any row to fix.',
      actions: [
        { id: 'open-radar-line', label: '🎯 Line Hash Slop Radar' },
        { id: 'go-manuscript', label: '📖 Manuscript Reader' }
      ]
    },
    manuscript: {
      name: 'Manuscript Reader',
      hint: 'Full 111k-word book. Click 🔊 to listen, 🎯 to De-AI/rewrite, or highlight text to read aloud.',
      actions: [
        { id: 'open-radar', label: '🎯 Worst Slop First' },
        { id: 'open-audio', label: '🔊 Audio Studio' },
        { id: 'toggle-zen', label: '🧘 Zen Reading' }
      ]
    },
    atlas: {
      name: 'Atlas & Dojo',
      hint: '122 thinkers, structural seams, and revision tracks across the entire manuscript.',
      actions: [
        { id: 'open-cmdk', label: '🔍 Find Thinker (⌘K)' },
        { id: 'go-dialectic', label: '⚔️ Boardroom Rulings' }
      ]
    },
    dialectic: {
      name: 'Dialectic & Sources',
      hint: '136 verified adversarial critiques & boardroom rulings ready to apply or queue to Sheets.',
      actions: [
        { id: 'open-cmdk', label: '🔍 Filter Rulings (⌘K)' },
        { id: 'open-radar', label: '🎯 Slop Radar' },
        { id: 'go-manuscript', label: '📖 Manuscript' }
      ]
    }
  };

  const TAB_ORDER = ['graph', 'models', 'xray', 'linelab', 'manuscript', 'atlas', 'dialectic'];

  const state = {
    history: [],
    histIdx: -1,
    activeTab: 'graph',
    collapsed: false,
    hubOpen: false,
    lastSpot: null
  };

  function loadStorage() {
    try {
      state.collapsed = localStorage.getItem(STORAGE_STRIP) === '1';
      const raw = localStorage.getItem(STORAGE_LAST);
      if (raw) state.lastSpot = JSON.parse(raw);
    } catch (_) {}
  }

  function saveLastSpot(spot) {
    if (!spot) return;
    state.lastSpot = Object.assign({ ts: Date.now() }, spot);
    try { localStorage.setItem(STORAGE_LAST, JSON.stringify(state.lastSpot)); } catch (_) {}
    renderStrip();
  }

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function isEditable(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function getActiveTabFromDOM() {
    const btn = document.querySelector('.atelier-tab-btn.is-active');
    return (btn && btn.getAttribute('data-tab')) || 'graph';
  }

  function pushHistory(tab, pid) {
    const entry = { tab: tab || getActiveTabFromDOM(), pid: pid || null };
    const cur = state.history[state.histIdx];
    if (cur && cur.tab === entry.tab && cur.pid === entry.pid) return;
    state.history = state.history.slice(0, state.histIdx + 1);
    state.history.push(entry);
    if (state.history.length > 40) state.history.shift();
    state.histIdx = state.history.length - 1;
    renderStrip();
  }

  function navigateToEntry(entry) {
    if (!entry) return;
    if (entry.pid && root.StudioBus) {
      if (entry.tab === 'manuscript' && typeof root.StudioBus.goManuscript === 'function') {
        root.StudioBus.goManuscript(entry.pid);
        return;
      }
      if (entry.tab === 'xray' && typeof root.StudioBus.goPara === 'function') {
        root.StudioBus.goPara(entry.pid);
        return;
      }
    }
    switchTab(entry.tab);
  }

  function goBack() {
    if (state.histIdx <= 0) return;
    state.histIdx--;
    navigateToEntry(state.history[state.histIdx]);
    renderStrip();
  }

  function goForward() {
    if (state.histIdx >= state.history.length - 1) return;
    state.histIdx++;
    navigateToEntry(state.history[state.histIdx]);
    renderStrip();
  }

  function switchTab(tabId) {
    if (!TAB_META[tabId]) return;
    if (root.StudioBus && typeof root.StudioBus.switchTab === 'function') {
      root.StudioBus.switchTab(tabId);
    } else {
      const btn = document.querySelector(`.atelier-tab-btn[data-tab="${tabId}"]`);
      if (btn) btn.click();
    }
    state.activeTab = tabId;
    renderStrip();
  }

  function runAction(actionId) {
    if (actionId === 'go-manuscript') switchTab('manuscript');
    else if (actionId === 'go-dialectic') switchTab('dialectic');
    else if (actionId === 'open-radar') root.ProseSurgery && root.ProseSurgery.openRadar('para');
    else if (actionId === 'open-radar-line') root.ProseSurgery && root.ProseSurgery.openRadar('line');
    else if (actionId === 'open-radar-para') {
      const m = (document.querySelector('#para-xray-host')?.textContent || '').match(/\bP\d{4}-[0-9a-f]{4,8}\b/i);
      if (m && root.ProseSurgery) root.ProseSurgery.openItem(m[0]);
      else if (root.ProseSurgery) root.ProseSurgery.openRadar('para');
    } else if (actionId === 'open-audio') {
      if (root.AtelierTTS && typeof root.AtelierTTS.toggleDock === 'function') root.AtelierTTS.toggleDock();
    } else if (actionId === 'open-cmdk') {
      if (root.AtelierUX && typeof root.AtelierUX.openCmdPalette === 'function') root.AtelierUX.openCmdPalette();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
    } else if (actionId === 'toggle-zen') {
      if (root.AtelierUX && typeof root.AtelierUX.toggleZen === 'function') root.AtelierUX.toggleZen();
      else document.body.classList.toggle('atelier-zen');
    } else if (actionId === 'resume-spot' && state.lastSpot) {
      navigateToEntry(state.lastSpot);
    }
  }

  function injectStyles() {
    if (document.getElementById('atelier-intuit-css')) return;
    const style = document.createElement('style');
    style.id = 'atelier-intuit-css';
    style.textContent = `
      #atelier-guide-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 6px 16px;
        background: var(--bg-panel-elevated, rgba(20, 23, 33, 0.92));
        border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.08));
        font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
        font-size: 12px;
        color: var(--ink-secondary, #cbd5e1);
        position: relative;
        z-index: 95;
        min-height: 36px;
        box-sizing: border-box;
      }
      body.atelier-zen #atelier-guide-strip { display: none !important; }
      html[data-theme="parchment"] #atelier-guide-strip {
        background: #ede5d5;
        color: #3d352d;
        border-bottom-color: rgba(33,29,24,0.14);
      }
      #atelier-guide-strip.is-collapsed {
        padding: 3px 16px;
        min-height: 26px;
      }
      #atelier-guide-strip.is-collapsed .ag-hint,
      #atelier-guide-strip.is-collapsed .ag-actions { display: none; }

      .ag-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; }
      .ag-nav-group { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
      .ag-btn {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 3px 9px; border-radius: 7px; font-size: 11.5px; font-weight: 600;
        border: 1px solid var(--border-subtle, rgba(255,255,255,0.12));
        background: rgba(255,255,255,0.04); color: inherit; cursor: pointer;
        transition: border-color 0.14s, background 0.14s; white-space: nowrap;
      }
      .ag-btn:hover:not(:disabled) { border-color: var(--accent-gold, #d4a65a); background: rgba(212,166,90,0.12); }
      .ag-btn:disabled { opacity: 0.34; cursor: default; }
      .ag-btn.is-gold { border-color: rgba(212,166,90,0.42); color: var(--accent-gold, #d4a65a); background: rgba(212,166,90,0.10); }
      html[data-theme="parchment"] .ag-btn { background: rgba(33,29,24,0.05); border-color: rgba(33,29,24,0.16); }
      html[data-theme="parchment"] .ag-btn.is-gold { color: #8a5c22; border-color: rgba(138,92,34,0.45); background: rgba(138,92,34,0.10); }

      .ag-hint {
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        opacity: 0.85; font-size: 11.5px;
      }
      .ag-hint strong { color: var(--ink-prose, #f1f5f9); font-weight: 600; }
      html[data-theme="parchment"] .ag-hint strong { color: #211d18; }

      .ag-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      @media (max-width: 1120px) { .ag-hint { display: none; } }

      #atelier-hub-popover {
        position: fixed;
        top: 96px;
        left: 16px;
        width: min(520px, 94vw);
        background: var(--bg-panel, #11131a);
        color: var(--ink-prose, #e8e6e1);
        border: 1px solid var(--accent-gold, #d4a65a);
        border-radius: 14px;
        box-shadow: 0 20px 56px rgba(0,0,0,0.58);
        padding: 16px;
        z-index: 980;
        display: none;
        flex-direction: column;
        gap: 12px;
        font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
      }
      #atelier-hub-popover.is-open { display: flex; }
      html[data-theme="parchment"] #atelier-hub-popover { background: #f6f1e7; color: #211d18; border-color: #8a5c22; }
      .ag-hub-title {
        display: flex; align-items: center; justify-content: space-between;
        font-family: var(--font-display, 'Cormorant Garamond', Georgia, serif);
        font-size: 19px; font-weight: 700;
      }
      .ag-hub-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      @media (max-width: 520px) { .ag-hub-grid { grid-template-columns: 1fr; } }
      .ag-hub-card {
        text-align: left; padding: 11px 12px; border-radius: 10px;
        border: 1px solid var(--border-subtle, rgba(255,255,255,0.10));
        background: rgba(255,255,255,0.03); color: inherit; cursor: pointer;
        display: flex; flex-direction: column; gap: 4px;
        transition: border-color 0.14s, background 0.14s, transform 0.12s;
      }
      .ag-hub-card:hover { border-color: var(--accent-gold, #d4a65a); background: rgba(212,166,90,0.10); transform: translateY(-1px); }
      html[data-theme="parchment"] .ag-hub-card { background: rgba(33,29,24,0.04); border-color: rgba(33,29,24,0.15); }
      .ag-hub-card-h { font-size: 13px; font-weight: 700; }
      .ag-hub-card-p { font-size: 11.5px; opacity: 0.78; line-height: 1.4; }
      .ag-hub-foot {
        font-family: var(--font-mono, 'JetBrains Mono', monospace);
        font-size: 10.5px; opacity: 0.72; display: flex; justify-content: space-between; gap: 8px; flex-wrap: wrap;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureElements() {
    let strip = document.getElementById('atelier-guide-strip');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'atelier-guide-strip';
      const topbar = document.querySelector('.atelier-topbar');
      if (topbar && topbar.parentNode) {
        topbar.parentNode.insertBefore(strip, topbar.nextSibling);
      } else {
        document.body.prepend(strip);
      }
    }

    let hub = document.getElementById('atelier-hub-popover');
    if (!hub) {
      hub = document.createElement('div');
      hub.id = 'atelier-hub-popover';
      hub.setAttribute('role', 'dialog');
      hub.setAttribute('aria-label', 'Quick Workflow Hub');
      hub.innerHTML = `
        <div class="ag-hub-title">
          <span>🧭 Where do you want to start?</span>
          <button class="ag-btn" data-ag-close-hub>✕</button>
        </div>
        <div class="ag-hub-grid">
          <button class="ag-hub-card" data-ag-hub-act="go-manuscript">
            <span class="ag-hub-card-h">📖 Read & Listen</span>
            <span class="ag-hub-card-p">Open the 111k-word Manuscript Reader with inline Audio Studio & Zen mode.</span>
          </button>
          <button class="ag-hub-card" data-ag-hub-act="open-radar">
            <span class="ag-hub-card-h">🎯 Hunt AI Slop</span>
            <span class="ag-hub-card-p">6-axis forensic radar across all 1,110 para hashes & 6,218 line hashes.</span>
          </button>
          <button class="ag-hub-card" data-ag-hub-act="go-dialectic">
            <span class="ag-hub-card-h">⚔️ Review 136 Rulings</span>
            <span class="ag-hub-card-p">Inspect adversarial boardroom critiques and queue edits straight to Sheets.</span>
          </button>
          <button class="ag-hub-card" data-ag-hub-act="open-cmdk">
            <span class="ag-hub-card-h">🔍 Find Anything (⌘K)</span>
            <span class="ag-hub-card-p">Instant spotlight search across paragraphs, 67 models, chapters & rulings.</span>
          </button>
        </div>
        <div class="ag-hub-foot">
          <span>Keys: 1–7 switch tabs • ⌘K search • Alt+D Slop Radar • Alt+[ / ] Back/Fwd</span>
        </div>
      `;
      document.body.appendChild(hub);

      hub.querySelector('[data-ag-close-hub]').addEventListener('click', () => toggleHub(false));
      hub.querySelectorAll('[data-ag-hub-act]').forEach(card => {
        card.addEventListener('click', () => {
          const act = card.getAttribute('data-ag-hub-act');
          toggleHub(false);
          runAction(act);
        });
      });
    }
    return strip;
  }

  function toggleHub(force) {
    state.hubOpen = typeof force === 'boolean' ? force : !state.hubOpen;
    const hub = document.getElementById('atelier-hub-popover');
    if (hub) hub.classList.toggle('is-open', state.hubOpen);
  }

  function renderStrip() {
    const strip = ensureElements();
    strip.classList.toggle('is-collapsed', state.collapsed);
    const meta = TAB_META[state.activeTab] || TAB_META.graph;
    const canBack = state.histIdx > 0;
    const canFwd = state.histIdx < state.history.length - 1;

    const resumeHtml = (state.lastSpot && state.lastSpot.pid)
      ? `<button class="ag-btn is-gold" data-ag-act="resume-spot" title="Jump back to your last active paragraph">↩ Resume ${escapeHtml(state.lastSpot.pid)}</button>`
      : '';

    strip.innerHTML = `
      <div class="ag-left">
        <div class="ag-nav-group">
          <button class="ag-btn is-gold" data-ag-hub title="Quick Workflow Launcher">🧭 Hub</button>
          <button class="ag-btn" data-ag-back ${canBack ? '' : 'disabled'} title="Back (Alt+[)">←</button>
          <button class="ag-btn" data-ag-fwd ${canFwd ? '' : 'disabled'} title="Forward (Alt+])">→</button>
        </div>
        <div class="ag-hint"><strong>${escapeHtml(meta.name)}:</strong> ${escapeHtml(meta.hint)}</div>
      </div>
      <div class="ag-actions">
        ${resumeHtml}
        ${meta.actions.map(a => `<button class="ag-btn" data-ag-act="${a.id}">${a.label}</button>`).join('')}
      </div>
      <button class="ag-btn" data-ag-collapse title="${state.collapsed ? 'Expand guide bar' : 'Minimize guide bar'}" style="padding:2px 6px;">${state.collapsed ? '▾' : '▴'}</button>
    `;

    strip.querySelector('[data-ag-hub]').addEventListener('click', (e) => { e.stopPropagation(); toggleHub(); });
    strip.querySelector('[data-ag-back]').addEventListener('click', goBack);
    strip.querySelector('[data-ag-fwd]').addEventListener('click', goForward);
    strip.querySelector('[data-ag-collapse]').addEventListener('click', () => {
      state.collapsed = !state.collapsed;
      try { localStorage.setItem(STORAGE_STRIP, state.collapsed ? '1' : '0'); } catch (_) {}
      renderStrip();
    });
    strip.querySelectorAll('[data-ag-act]').forEach(btn => {
      btn.addEventListener('click', () => runAction(btn.getAttribute('data-ag-act')));
    });
  }

  function enhanceTabTooltips() {
    document.querySelectorAll('.atelier-tab-btn[data-tab]').forEach((btn, idx) => {
      const tab = btn.getAttribute('data-tab');
      const meta = TAB_META[tab];
      if (meta) btn.title = `${meta.name} (Key ${idx + 1}) — ${meta.hint}`;
    });
  }

  function bindGlobalListeners() {
    // Track tab clicks
    document.addEventListener('click', (e) => {
      const tabBtn = e.target.closest && e.target.closest('.atelier-tab-btn[data-tab]');
      if (tabBtn) {
        const t = tabBtn.getAttribute('data-tab');
        state.activeTab = t;
        pushHistory(t, null);
      }

      const paraEl = e.target.closest && e.target.closest('.mr-para[data-pid]');
      if (paraEl) {
        const pid = paraEl.getAttribute('data-pid');
        if (pid) {
          saveLastSpot({ tab: 'manuscript', pid });
          pushHistory('manuscript', pid);
        }
      }

      // Close hub when clicking outside
      if (state.hubOpen && !e.target.closest('#atelier-hub-popover') && !e.target.closest('[data-ag-hub]')) {
        toggleHub(false);
      }
    }, true);

    // Sync with StudioBus tab switches if emitted programmatically
    if (root.StudioBus && typeof root.StudioBus.on === 'function') {
      root.StudioBus.on('tab:change', (tab) => {
        if (tab && TAB_META[tab]) {
          state.activeTab = tab;
          pushHistory(tab, null);
        }
      });
      root.StudioBus.on('para:select', (payload) => {
        const pid = typeof payload === 'string' ? payload : (payload && payload.p_id);
        if (pid) saveLastSpot({ tab: getActiveTabFromDOM(), pid });
      });
    }

    // Keyboard shortcuts: 1-7 tabs, Alt+[ / Alt+] back/fwd, Esc closes hub
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.hubOpen) {
        toggleHub(false);
        return;
      }
      if (isEditable(e.target)) return;
      if (e.altKey && e.key === '[') { e.preventDefault(); goBack(); return; }
      if (e.altKey && e.key === ']') { e.preventDefault(); goForward(); return; }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[1-7]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        if (TAB_ORDER[idx]) {
          e.preventDefault();
          switchTab(TAB_ORDER[idx]);
          pushHistory(TAB_ORDER[idx], null);
        }
      }
    });
  }

  function init() {
    loadStorage();
    injectStyles();
    enhanceTabTooltips();
    state.activeTab = getActiveTabFromDOM();
    pushHistory(state.activeTab, null);
    bindGlobalListeners();
    renderStrip();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else setTimeout(init, 160);

  root.AtelierIntuit = {
    goBack,
    goForward,
    toggleHub,
    switchTab,
    renderStrip
  };
})(window);
