/**
 * ANTI-PHILOSOPHY v28 — Interactive Manuscript Command Center
 * Module: command_dock.js (exposed as window.CommandDock)
 *
 * Persistent Obsidian-Editorial-Atelier Bottom Command Dock + Slide-Over Command Queue Drawer.
 * Zero external dependencies. Zero alert()/confirm()/prompt().
 * No Web Speech API / microphone controls (user dictates via OS/PC voice-to-text).
 *
 * Public API:
 *   window.CommandDock.mount(options?)
 *   window.CommandDock.unmount()
 *   window.CommandDock.setTarget(ctx)
 *   window.CommandDock.getTarget()
 *   window.CommandDock.queueCommand(text, overrides?)
 *   window.CommandDock.updateCommand(id, patch)
 *   window.CommandDock.deleteCommand(id)
 *   window.CommandDock.getCommands()
 *   window.CommandDock.openDrawer()
 *   window.CommandDock.closeDrawer()
 *   window.CommandDock.toggleDrawer()
 *   window.CommandDock.toggleCollapse(forceState?)
 *   window.CommandDock.refreshSyncStatus()
 *   window.CommandDock.copyBatchForGemini()
 *   window.CommandDock.exportJSON()
 */
(function (global) {
  'use strict';

  if (global.CommandDock && global.CommandDock.__initialized) {
    return;
  }

  const STORAGE_KEY = 'anti_philosophy_command_queue_v1';
  const COLLAPSED_KEY = 'anti_philosophy_command_dock_collapsed_v1';
  const STYLE_ID = 'cd-atelier-styles';
  const ROOT_ID = 'cd-root';

  const INTENTS = [
    'Add Story',
    'Rewrite',
    'Expand',
    'Cut / Trim',
    'Fix Logic',
    'Bridge / Seam',
    'Fact-Check',
    'General Note'
  ];

  const VALID_TARGETS = ['PARA', 'LINE', 'MODEL'];

  const state = {
    mounted: false,
    collapsed: false,
    drawerOpen: false,
    filter: 'ALL', // 'ALL' | 'PENDING' | 'EXECUTED' | 'THIS_TARGET'
    selectedIntent: 'General Note',
    target: null, // normalized target context
    linkedIntelId: null, /* [AP_TAB7_HOOK:cd_state] */
    linkedIntelVoiceWarn: false,
    commands: [],
    editingId: null,
    confirmDeleteId: null,
    syncing: false,
    cloudConnected: false,
    workspaceEl: null,
    originalWorkspacePaddingBottom: null,
    resizeObserver: null,
    busUnsubscribers: [],
    syncPollTimer: null,
    toastTimerSeq: 0,
    confirmDeleteTimer: null,
    onKeyDownBound: null
  };

  // In-memory fallback if localStorage is unavailable
  let memoryStore = [];

  /* -------------------------------------------------------------------------- */
  /* Utilities                                                                  */
  /* -------------------------------------------------------------------------- */

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function generateId() {
    const rand = Math.random().toString(36).slice(2, 8);
    return 'cmd_' + Date.now().toString(36) + '_' + rand;
  }

  function loadCommands() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return memoryStore.slice();
    }
  }

  function saveCommands() {
    memoryStore = state.commands.slice();
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.commands));
      }
    } catch (_) {
      // Storage quota or restricted mode; memory fallback already updated.
    }
  }

  function loadCollapsedPref() {
    try {
      // Default to the calm collapsed bar on first run; only expand when the user chose to ('0').
      return !global.localStorage || global.localStorage.getItem(COLLAPSED_KEY) !== '0';
    } catch (_) {
      return true;
    }
  }

  function saveCollapsedPref(val) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(COLLAPSED_KEY, val ? '1' : '0');
      }
    } catch (_) {}
  }

  function normalizeTargetType(raw) {
    if (!raw) return 'PARA';
    const upper = String(raw).toUpperCase().trim();
    if (upper === 'PARAGRAPH' || upper === 'PARA' || upper === 'P') return 'PARA';
    if (upper === 'LINE' || upper === 'SENTENCE' || upper === 'L') return 'LINE';
    if (upper === 'MODEL' || upper === 'MENTAL_MODEL' || upper === 'GRAPH' || upper === 'NODE') {
      return 'MODEL';
    }
    return VALID_TARGETS.includes(upper) ? upper : 'PARA';
  }

  function normalizeTarget(ctx) {
    if (!ctx || typeof ctx !== 'object') return null;
    const target_type = normalizeTargetType(
      ctx.target_type || ctx.type || ctx.kind || (ctx.l_id ? 'LINE' : ctx.model_term ? 'MODEL' : 'PARA')
    );
    const p_id = ctx.p_id || ctx.paraId || ctx.paragraphId || ctx.pid || null;
    const l_id = ctx.l_id || ctx.lineId || ctx.lid || null;
    const extractHash = (val) => {
      const s = val ? String(val) : '';
      const idx = s.lastIndexOf('-');
      return idx > -1 ? s.slice(idx + 1) : '';
    };
    const p_hash = ctx.p_hash || ctx.P_Hash || extractHash(p_id) || null;
    const l_hash = ctx.l_hash || ctx.L_Hash || extractHash(l_id) || null;
    const model_term = ctx.model_term || ctx.modelTerm || ctx.term || ctx.model || null;
    const section = ctx.section || ctx.chapter || ctx.ch || null;
    const voice_locked = Boolean(ctx.voice_locked !== undefined ? ctx.voice_locked : ctx.voiceLocked);
    const excerpt = typeof ctx.excerpt === 'string'
      ? ctx.excerpt.trim()
      : (typeof ctx.text === 'string' ? ctx.text.trim() : '');
    const blast_radius = ctx.blast_radius !== undefined
      ? ctx.blast_radius
      : (ctx.blastRadius !== undefined ? ctx.blastRadius : null);

    return {
      target_type,
      section: section ? String(section) : null,
      p_id: p_id ? String(p_id) : null,
      p_hash: p_hash ? String(p_hash) : null,
      l_id: l_id ? String(l_id) : null,
      l_hash: l_hash ? String(l_hash) : null,
      model_term: model_term ? String(model_term) : null,
      voice_locked,
      excerpt: excerpt.slice(0, 600),
      blast_radius
    };
  }

  function formatTargetPillLabel(target) {
    if (!target) return 'TARGET · UNLOCKED';
    if (target.target_type === 'LINE') {
      const parts = ['LINE'];
      if (target.l_id) parts.push(target.l_id);
      if (target.p_id) parts.push(target.p_id);
      else if (target.section) parts.push(target.section);
      return parts.join(' · ');
    }
    if (target.target_type === 'MODEL') {
      const parts = ['MODEL'];
      if (target.model_term) parts.push(target.model_term);
      else if (target.section) parts.push(target.section);
      return parts.join(' · ');
    }
    const parts = ['PARA'];
    if (target.p_id) parts.push(target.p_id);
    if (target.section) parts.push(target.section);
    return parts.join(' · ');
  }

  function formatBlastRadius(br) {
    if (br === null || br === undefined || br === '') return '';
    if (typeof br === 'string' || typeof br === 'number') return String(br);
    if (Array.isArray(br)) return br.join(', ');
    try {
      return JSON.stringify(br);
    } catch (_) {
      return '';
    }
  }

  function formatTimestamp(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'just now';
    if (diffSec < 3600) return Math.floor(diffSec / 60) + 'm ago';
    if (diffSec < 86400) return Math.floor(diffSec / 3600) + 'h ago';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
      ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  function isCloudConfigured() {
    const cs = global.CloudSync;
    if (!cs) return false;
    try {
      if (typeof cs.isConnected === 'function') return Boolean(cs.isConnected());
      if (typeof cs.isConfigured === 'function') return Boolean(cs.isConfigured());
      if (typeof cs.getStatus === 'function') {
        const s = cs.getStatus();
        if (typeof s === 'boolean') return s;
        if (s && typeof s === 'object') return Boolean(s.connected || s.configured || s.ok);
      }
      if (typeof cs.connected === 'boolean') return cs.connected;
      if (typeof cs.configured === 'boolean') return cs.configured;
    } catch (_) {
      return false;
    }
    return false;
  }

  function matchesCurrentTarget(cmd) {
    const t = state.target;
    if (!t) return false;
    if (t.target_type === 'LINE' && t.l_id) {
      return cmd.l_id === t.l_id;
    }
    if (t.target_type === 'MODEL' && t.model_term) {
      return cmd.target_type === 'MODEL' && cmd.model_term === t.model_term;
    }
    if (t.p_id) {
      return cmd.p_id === t.p_id;
    }
    if (t.model_term) {
      return cmd.model_term === t.model_term;
    }
    return false;
  }

  function getPendingCount() {
    let n = 0;
    for (let i = 0; i < state.commands.length; i++) {
      if (state.commands[i].status !== 'EXECUTED') n++;
    }
    return n;
  }

  function getFilteredCommands() {
    const list = state.commands.slice().sort(function (a, b) {
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
    if (state.filter === 'PENDING') {
      return list.filter(function (c) { return c.status !== 'EXECUTED'; });
    }
    if (state.filter === 'EXECUTED') {
      return list.filter(function (c) { return c.status === 'EXECUTED'; });
    }
    if (state.filter === 'THIS_TARGET') {
      return list.filter(matchesCurrentTarget);
    }
    return list;
  }

  /* -------------------------------------------------------------------------- */
  /* Toast Notifications (Zero alert/confirm/prompt)                            */
  /* -------------------------------------------------------------------------- */

  function showToast(message, variant) {
    if (typeof document === 'undefined') return;
    const container = document.getElementById('cd-toast-stack');
    if (!container) return;

    const el = document.createElement('div');
    el.className = 'cd-toast cd-toast--' + (variant || 'info');
    el.setAttribute('role', 'status');
    el.textContent = message;
    container.appendChild(el);

    global.requestAnimationFrame(function () {
      el.classList.add('cd-toast--visible');
    });

    global.setTimeout(function () {
      el.classList.remove('cd-toast--visible');
      global.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 240);
    }, 3200);
  }

  /* -------------------------------------------------------------------------- */
  /* Workspace Bottom Padding Synchronization                                   */
  /* -------------------------------------------------------------------------- */

  function syncWorkspacePadding() {
    if (typeof document === 'undefined') return;
    const dock = document.getElementById('cd-dock');
    const ws = document.querySelector('.atelier-workspace');
    if (!ws) return;

    if (state.workspaceEl !== ws) {
      state.workspaceEl = ws;
      state.originalWorkspacePaddingBottom = ws.style.paddingBottom || '';
    }

    if (!state.mounted || !dock) {
      ws.style.paddingBottom = state.originalWorkspacePaddingBottom || '';
      return;
    }

    if (state.collapsed) {
      const miniH = dock.offsetHeight || 48;
      ws.style.paddingBottom = (miniH + 20) + 'px';
    } else {
      const h = dock.offsetHeight || 138;
      ws.style.paddingBottom = (h + 24) + 'px';
    }
  }

  /* -------------------------------------------------------------------------- */
  /* Styles                                                                     */
  /* -------------------------------------------------------------------------- */

  const CSS_CONTENT = `
#${ROOT_ID} {
  --cd-bg: rgba(12, 12, 16, 0.88);
  --cd-bg-elevated: rgba(18, 18, 24, 0.96);
  --cd-surface: rgba(255, 255, 255, 0.035);
  --cd-surface-hover: rgba(255, 255, 255, 0.07);
  --cd-border: rgba(212, 175, 55, 0.22);
  --cd-border-subtle: rgba(255, 255, 255, 0.09);
  --cd-gold: #d4af37;
  --cd-gold-bright: #f0d068;
  --cd-gold-soft: rgba(212, 175, 55, 0.14);
  --cd-gold-glow: rgba(212, 175, 55, 0.34);
  --cd-text: #f3efe6;
  --cd-text-muted: #a6a095;
  --cd-text-dim: #736d64;
  --cd-emerald: #4ade80;
  --cd-emerald-soft: rgba(74, 222, 128, 0.14);
  --cd-amber: #fbbf24;
  --cd-amber-soft: rgba(251, 191, 36, 0.14);
  --cd-danger: #f87171;
  --cd-danger-soft: rgba(248, 113, 113, 0.15);
  --cd-font-sans: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
  --cd-font-mono: "JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace;
  --cd-font-serif: "Newsreader", "Iowan Old Style", Georgia, serif;
  font-family: var(--cd-font-sans);
  color: var(--cd-text);
  box-sizing: border-box;
}

#${ROOT_ID} *, #${ROOT_ID} *::before, #${ROOT_ID} *::after {
  box-sizing: border-box;
}

/* Toast Stack */
.cd-toast-stack {
  position: fixed;
  right: 20px;
  bottom: 164px;
  z-index: 10040;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
  max-width: min(380px, calc(100vw - 32px));
}

.cd-toast {
  background: rgba(18, 18, 24, 0.96);
  border: 1px solid var(--cd-border);
  border-left: 3px solid var(--cd-gold);
  color: var(--cd-text);
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 12.5px;
  line-height: 1.4;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  opacity: 0;
  transform: translateY(8px);
  transition: opacity 0.2s ease, transform 0.2s ease;
  pointer-events: auto;
}

.cd-toast--visible {
  opacity: 1;
  transform: translateY(0);
}

.cd-toast--success { border-left-color: var(--cd-emerald); }
.cd-toast--warning { border-left-color: var(--cd-amber); }
.cd-toast--error { border-left-color: var(--cd-danger); }

/* Persistent Bottom Command Dock */
.cd-dock {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9980;
  background: linear-gradient(180deg, rgba(16, 15, 20, 0.90) 0%, rgba(10, 10, 14, 0.95) 100%);
  backdrop-filter: blur(18px) saturate(145%);
  -webkit-backdrop-filter: blur(18px) saturate(145%);
  border-top: 1px solid var(--cd-border);
  box-shadow: 0 -14px 44px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 240, 190, 0.08);
  padding: 10px 16px 12px;
  transition: transform 0.22s ease, opacity 0.22s ease;
}

.cd-dock--collapsed {
  padding: 7px 16px;
}

.cd-dock-inner {
  max-width: 1440px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* Top Row: Target Lock Pill + Voice Lock + Collapse Toggle */
.cd-dock-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.cd-meta-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.cd-target-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid var(--cd-border);
  font-family: var(--cd-font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--cd-gold-bright);
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cd-target-pill--unlocked {
  border-color: var(--cd-border-subtle);
  color: var(--cd-text-muted);
}

.cd-target-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cd-gold);
  box-shadow: 0 0 8px var(--cd-gold-glow);
  flex-shrink: 0;
}

.cd-target-pill--unlocked .cd-target-dot {
  background: var(--cd-text-dim);
  box-shadow: none;
}

/* [AP_TAB7_HOOK:cd_css] */
.cd-intel-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.14);
  border: 1px solid rgba(56, 189, 248, 0.5);
  color: #bae6fd;
  font-family: var(--cd-font-mono);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}
.cd-intel-chip-close {
  appearance: none;
  background: transparent;
  border: none;
  color: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
  opacity: 0.8;
}
.cd-intel-chip-close:hover { opacity: 1; color: #ffffff; }
.cd-intel-voice-warn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  border: 1px solid rgba(245, 158, 11, 0.6);
  color: #fde68a;
  font-family: var(--cd-font-sans);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
}

.cd-voice-lock-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(212, 175, 55, 0.22), rgba(240, 208, 104, 0.14));
  border: 1px solid rgba(240, 208, 104, 0.65);
  color: #fae596;
  font-family: var(--cd-font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  box-shadow: 0 0 12px rgba(212, 175, 55, 0.2);
}

.cd-intent-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.cd-intent-chip {
  appearance: none;
  border: 1px solid var(--cd-border-subtle);
  background: var(--cd-surface);
  color: var(--cd-text-muted);
  font-family: var(--cd-font-sans);
  font-size: 11px;
  font-weight: 500;
  padding: 3px 9px;
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.cd-intent-chip:hover {
  background: var(--cd-surface-hover);
  color: var(--cd-text);
  border-color: rgba(212, 175, 55, 0.35);
}

.cd-intent-chip--active {
  background: var(--cd-gold-soft);
  border-color: var(--cd-gold);
  color: var(--cd-gold-bright);
  box-shadow: 0 0 10px rgba(212, 175, 55, 0.16);
}

.cd-meta-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cd-collapse-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: var(--cd-surface);
  border: 1px solid var(--cd-border-subtle);
  color: var(--cd-text-muted);
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cd-collapse-btn:hover {
  background: var(--cd-surface-hover);
  color: var(--cd-text);
  border-color: var(--cd-border);
}

/* Main Composer Row */
.cd-composer-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  align-items: flex-end;
}

.cd-dock--collapsed .cd-composer-row,
.cd-dock--collapsed .cd-intent-row {
  display: none;
}

.cd-input-wrap {
  position: relative;
  display: flex;
  align-items: stretch;
}

.cd-textarea {
  width: 100%;
  min-height: 44px;
  max-height: 180px;
  resize: none;
  overflow-y: auto;
  padding: 11px 14px;
  border-radius: 10px;
  border: 1px solid var(--cd-border-subtle);
  background: rgba(6, 6, 9, 0.72);
  color: var(--cd-text);
  font-family: var(--cd-font-sans);
  font-size: 13.5px;
  line-height: 1.45;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}

.cd-textarea::placeholder {
  color: var(--cd-text-dim);
}

.cd-textarea:focus {
  border-color: var(--cd-gold);
  background: rgba(8, 8, 12, 0.9);
  box-shadow: 0 0 0 3px rgba(212, 175, 55, 0.18), 0 0 18px rgba(212, 175, 55, 0.12);
}

/* Right Action Cluster */
.cd-actions-cluster {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.cd-btn-primary {
  appearance: none;
  border: 1px solid #f0d068;
  background: linear-gradient(135deg, #e5c158 0%, #b88c24 100%);
  color: #12100a;
  font-family: var(--cd-font-sans);
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.01em;
  padding: 10px 16px;
  border-radius: 10px;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 4px 18px rgba(212, 175, 55, 0.25);
  transition: transform 0.12s ease, filter 0.15s ease, box-shadow 0.15s ease;
}

.cd-btn-primary:hover {
  filter: brightness(1.07);
  box-shadow: 0 6px 22px rgba(212, 175, 55, 0.35);
}

.cd-btn-primary:active {
  transform: translateY(1px);
}

.cd-sync-pill {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 11px;
  border-radius: 10px;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
  border: 1px solid var(--cd-border-subtle);
  background: var(--cd-surface);
  color: var(--cd-text-muted);
}

.cd-sync-pill--connected {
  border-color: rgba(74, 222, 128, 0.35);
  background: var(--cd-emerald-soft);
  color: #9ff7bc;
}

.cd-sync-pill--local {
  border-color: rgba(251, 191, 36, 0.32);
  background: var(--cd-amber-soft);
  color: #fcd879;
}

.cd-sync-pill:hover {
  filter: brightness(1.12);
}

.cd-queue-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 13px;
  border-radius: 10px;
  border: 1px solid var(--cd-border);
  background: rgba(212, 175, 55, 0.09);
  color: var(--cd-gold-bright);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
}

.cd-queue-btn:hover {
  background: rgba(212, 175, 55, 0.18);
  border-color: var(--cd-gold);
}

.cd-queue-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--cd-gold);
  color: #14110a;
  font-family: var(--cd-font-mono);
  font-size: 11px;
  font-weight: 700;
}

/* Slide-Over Command Queue Drawer */
.cd-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10010;
  background: rgba(4, 4, 8, 0.58);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.22s ease;
}

.cd-drawer-backdrop--open {
  opacity: 1;
  pointer-events: auto;
}

.cd-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(560px, 100vw);
  z-index: 10020;
  background: linear-gradient(180deg, rgba(16, 15, 21, 0.98) 0%, rgba(11, 11, 15, 0.99) 100%);
  border-left: 1px solid var(--cd-border);
  box-shadow: -20px 0 60px rgba(0, 0, 0, 0.65);
  display: flex;
  flex-direction: column;
  transform: translateX(100%);
  transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
}

.cd-drawer--open {
  transform: translateX(0);
}

.cd-drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--cd-border-subtle);
}

.cd-drawer-title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cd-drawer-eyebrow {
  font-family: var(--cd-font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--cd-gold);
}

.cd-drawer-title {
  margin: 0;
  font-family: var(--cd-font-serif);
  font-size: 20px;
  font-weight: 600;
  color: var(--cd-text);
  letter-spacing: -0.01em;
}

.cd-close-btn {
  appearance: none;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: 1px solid var(--cd-border-subtle);
  background: var(--cd-surface);
  color: var(--cd-text-muted);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
}

.cd-close-btn:hover {
  background: var(--cd-surface-hover);
  color: var(--cd-text);
  border-color: var(--cd-border);
}

/* Top Drawer Action Bar */
.cd-drawer-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--cd-border-subtle);
  background: rgba(255, 255, 255, 0.015);
}

.cd-tool-btn {
  appearance: none;
  border: 1px solid var(--cd-border-subtle);
  background: var(--cd-surface);
  color: var(--cd-text);
  font-size: 11.5px;
  font-weight: 500;
  padding: 6px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.cd-tool-btn:hover:not(:disabled) {
  background: var(--cd-surface-hover);
  border-color: var(--cd-border);
  color: var(--cd-gold-bright);
}

.cd-tool-btn--accent {
  border-color: rgba(212, 175, 55, 0.45);
  background: var(--cd-gold-soft);
  color: var(--cd-gold-bright);
}

.cd-tool-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

/* Filter Pills */
.cd-filter-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--cd-border-subtle);
  flex-wrap: wrap;
}

.cd-filter-pill {
  appearance: none;
  border: 1px solid var(--cd-border-subtle);
  background: transparent;
  color: var(--cd-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 11px;
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cd-filter-pill:hover {
  color: var(--cd-text);
  border-color: rgba(255, 255, 255, 0.22);
}

.cd-filter-pill--active {
  background: var(--cd-gold-soft);
  border-color: var(--cd-gold);
  color: var(--cd-gold-bright);
}

/* Command Cards List */
.cd-drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px 28px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.cd-empty {
  text-align: center;
  padding: 46px 20px;
  color: var(--cd-text-dim);
  border: 1px dashed var(--cd-border-subtle);
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.6;
}

.cd-card {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--cd-border-subtle);
  border-radius: 12px;
  padding: 12px 13px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.cd-card:hover {
  border-color: rgba(212, 175, 55, 0.3);
  background: rgba(255, 255, 255, 0.042);
}

.cd-card--executed {
  opacity: 0.72;
  border-color: rgba(74, 222, 128, 0.18);
}

.cd-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.cd-card-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.cd-card-target {
  appearance: none;
  border: 1px solid var(--cd-border);
  background: rgba(212, 175, 55, 0.08);
  color: var(--cd-gold-bright);
  font-family: var(--cd-font-mono);
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.cd-card-target:hover {
  background: rgba(212, 175, 55, 0.2);
  border-color: var(--cd-gold-bright);
}

.cd-intent-tag {
  font-size: 10.5px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: var(--cd-text);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

.cd-sync-badge {
  font-family: var(--cd-font-mono);
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 5px;
}

.cd-sync-badge--synced {
  color: #9ff7bc;
  background: var(--cd-emerald-soft);
}

.cd-sync-badge--local {
  color: #fcd879;
  background: var(--cd-amber-soft);
}

.cd-card-time {
  font-family: var(--cd-font-mono);
  font-size: 10px;
  color: var(--cd-text-dim);
}

.cd-card-text {
  font-size: 13px;
  line-height: 1.5;
  color: var(--cd-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.cd-card-excerpt {
  font-family: var(--cd-font-serif);
  font-size: 12px;
  line-height: 1.45;
  color: var(--cd-text-muted);
  font-style: italic;
  border-left: 2px solid rgba(212, 175, 55, 0.35);
  padding-left: 9px;
  max-height: 54px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cd-card-edit-area {
  width: 100%;
  min-height: 76px;
  border-radius: 8px;
  border: 1px solid var(--cd-gold);
  background: rgba(8, 8, 12, 0.9);
  color: var(--cd-text);
  font-family: var(--cd-font-sans);
  font-size: 13px;
  line-height: 1.45;
  padding: 8px 10px;
  resize: vertical;
  outline: none;
}

.cd-card-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  padding-top: 4px;
  border-top: 1px solid rgba(255, 255, 255, 0.05);
  flex-wrap: wrap;
}

.cd-card-btn {
  appearance: none;
  border: 1px solid var(--cd-border-subtle);
  background: transparent;
  color: var(--cd-text-muted);
  font-size: 11px;
  font-weight: 500;
  padding: 4px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.cd-card-btn:hover {
  color: var(--cd-text);
  background: var(--cd-surface-hover);
  border-color: rgba(255, 255, 255, 0.2);
}

.cd-card-btn--status {
  color: var(--cd-gold-bright);
  border-color: rgba(212, 175, 55, 0.3);
}

.cd-card-btn--danger {
  color: #fca5a5;
  border-color: rgba(248, 113, 113, 0.32);
  background: var(--cd-danger-soft);
}

.cd-card-btn--save {
  color: #12100a;
  background: var(--cd-gold);
  border-color: var(--cd-gold-bright);
  font-weight: 700;
}

@media (max-width: 900px) {
  .cd-composer-row {
    grid-template-columns: 1fr;
  }
  .cd-actions-cluster {
    justify-content: space-between;
  }
  .cd-toast-stack {
    bottom: 210px;
  }
}
`;

  function injectStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS_CONTENT;
    document.head.appendChild(style);
  }

  /* -------------------------------------------------------------------------- */
  /* Rendering                                                                  */
  /* -------------------------------------------------------------------------- */

  function buildDockMetaHtml() {
    const t = state.target;
    const pillLabel = formatTargetPillLabel(t);
    const pillClass = t ? 'cd-target-pill' : 'cd-target-pill cd-target-pill--unlocked';
    const voiceChip = (t && t.voice_locked)
      ? '<span class="cd-voice-lock-chip" title="Protected voice passage — preserve rhythm & diction">🔒 VOICE-LOCKED</span>'
      : '';
    /* [AP_TAB7_HOOK:cd_meta] */
    const intelChip = state.linkedIntelId
      ? `<span class="cd-intel-chip" title="Linked Intel Item">Intel: ${escapeHtml(state.linkedIntelId)} <button type="button" class="cd-intel-chip-close" data-cd-action="clear-intel-link" aria-label="Unlink Intel">×</button></span>`
      : '';
    const intelVoiceWarnChip = (state.linkedIntelId && state.linkedIntelVoiceWarn)
      ? '<span class="cd-intel-voice-warn">⚠ Voice-Locked: surgical patch / endnote only — prose rewrites blocked</span>'
      : '';

    const pending = getPendingCount();
    const collapsedControls = state.collapsed
      ? `<button type="button" class="cd-queue-btn" data-cd-action="open-drawer">Queue <span class="cd-queue-badge">${pending}</span></button>`
      : '';

    return `
      <div class="cd-meta-left">
        <span class="${pillClass}" title="${escapeHtml(pillLabel)}">
          <span class="cd-target-dot"></span>
          <span>${escapeHtml(pillLabel)}</span>
        </span>
        ${intelChip}
        ${voiceChip}
        ${intelVoiceWarnChip}
      </div>
      <div class="cd-meta-right">
        ${collapsedControls}
        <button type="button" class="cd-collapse-btn" data-cd-action="toggle-collapse" aria-expanded="${String(!state.collapsed)}">
          ${state.collapsed ? '▲ Expand Dock' : '▼ Minimize'}
        </button>
      </div>
    `;
  }

  function buildIntentChipsHtml() {
    return INTENTS.map(function (intent) {
      const active = state.selectedIntent === intent;
      return `<button type="button" class="cd-intent-chip${active ? ' cd-intent-chip--active' : ''}" data-cd-intent="${escapeHtml(intent)}" aria-pressed="${String(active)}">${escapeHtml(intent)}</button>`;
    }).join('');
  }

  function buildSyncPillHtml() {
    const connected = state.cloudConnected;
    const cls = connected ? 'cd-sync-pill cd-sync-pill--connected' : 'cd-sync-pill cd-sync-pill--local';
    const label = connected ? '● Cloud Connected' : '● Local Only — Setup Cloud';
    return `<button type="button" class="${cls}" data-cd-action="open-cloud-modal" title="Configure Cloud Sync Backend">${label}</button>`;
  }

  function buildCardHtml(cmd) {
    const isExecuted = cmd.status === 'EXECUTED';
    const isEditing = state.editingId === cmd.id;
    const isConfirmDelete = state.confirmDeleteId === cmd.id;
    const targetLabel = formatTargetPillLabel(cmd);
    const syncBadge = cmd.synced
      ? '<span class="cd-sync-badge cd-sync-badge--synced">☁ Synced</span>'
      : '<span class="cd-sync-badge cd-sync-badge--local">⏳ Local</span>';
    const voiceBadge = cmd.voice_locked
      ? '<span class="cd-voice-lock-chip" style="font-size:9.5px;padding:2px 6px;">🔒 VOICE-LOCKED</span>'
      : '';
    /* [AP_TAB7_HOOK:cd_card] */
    const intelBadge = cmd.linked_intel_id
      ? `<span class="cd-intel-chip" style="font-size:9.5px;padding:2px 6px;">Intel: ${escapeHtml(cmd.linked_intel_id)}</span>`
      : '';
    const excerptHtml = cmd.excerpt
      ? `<div class="cd-card-excerpt">"${escapeHtml(cmd.excerpt)}"</div>`
      : '';

    const bodyHtml = isEditing
      ? `<textarea class="cd-card-edit-area" data-cd-edit-input="${escapeHtml(cmd.id)}">${escapeHtml(cmd.command_text)}</textarea>`
      : `<div class="cd-card-text">${escapeHtml(cmd.command_text)}</div>`;

    const actionButtonsHtml = isEditing
      ? `
        <button type="button" class="cd-card-btn" data-cd-action="cancel-edit" data-cd-id="${escapeHtml(cmd.id)}">Cancel</button>
        <button type="button" class="cd-card-btn cd-card-btn--save" data-cd-action="save-edit" data-cd-id="${escapeHtml(cmd.id)}">Save</button>
      `
      : isConfirmDelete
      ? `
        <button type="button" class="cd-card-btn" data-cd-action="cancel-delete" data-cd-id="${escapeHtml(cmd.id)}">Cancel</button>
        <button type="button" class="cd-card-btn cd-card-btn--danger" data-cd-action="confirm-delete" data-cd-id="${escapeHtml(cmd.id)}">Confirm Delete</button>
      `
      : `
        <button type="button" class="cd-card-btn" data-cd-action="start-edit" data-cd-id="${escapeHtml(cmd.id)}">Edit</button>
        <button type="button" class="cd-card-btn cd-card-btn--status" data-cd-action="toggle-status" data-cd-id="${escapeHtml(cmd.id)}">${isExecuted ? 'Reopen' : 'Mark Executed'}</button>
        <button type="button" class="cd-card-btn" data-cd-action="request-delete" data-cd-id="${escapeHtml(cmd.id)}">Delete</button>
      `;

    return `
      <article class="cd-card${isExecuted ? ' cd-card--executed' : ''}" data-cd-card-id="${escapeHtml(cmd.id)}">
        <div class="cd-card-top">
          <div class="cd-card-badges">
            <button type="button" class="cd-card-target" data-cd-action="jump-target" data-cd-id="${escapeHtml(cmd.id)}" title="Jump back to this target">${escapeHtml(targetLabel)}</button>
            <span class="cd-intent-tag">${escapeHtml(cmd.intent || 'General Note')}</span>
            ${intelBadge}
            ${voiceBadge}
            ${syncBadge}
          </div>
          <span class="cd-card-time" title="${escapeHtml(cmd.created_at || '')}">${escapeHtml(formatTimestamp(cmd.created_at))}</span>
        </div>
        ${excerptHtml}
        ${bodyHtml}
        <div class="cd-card-actions">${actionButtonsHtml}</div>
      </article>
    `;
  }

  function renderDockMetaAndActions() {
    if (!state.mounted) return;
    const dock = document.getElementById('cd-dock');
    const meta = document.getElementById('cd-dock-meta');
    const intents = document.getElementById('cd-intent-row');
    const syncWrap = document.getElementById('cd-sync-wrap');
    const queueBtn = document.getElementById('cd-queue-btn');

    if (dock) dock.classList.toggle('cd-dock--collapsed', state.collapsed);
    if (meta) meta.innerHTML = buildDockMetaHtml();
    if (intents) intents.innerHTML = buildIntentChipsHtml();
    if (syncWrap) syncWrap.innerHTML = buildSyncPillHtml();
    if (queueBtn) {
      const pending = getPendingCount();
      queueBtn.innerHTML = `Queue (${state.commands.length}) <span class="cd-queue-badge" title="${pending} pending">${pending}</span>`;
    }
    syncWorkspacePadding();
  }

  function renderDrawer() {
    if (!state.mounted) return;
    const backdrop = document.getElementById('cd-drawer-backdrop');
    const drawer = document.getElementById('cd-drawer');
    const filtersEl = document.getElementById('cd-filter-row');
    const listEl = document.getElementById('cd-drawer-body');
    const syncNowBtn = document.getElementById('cd-sync-now-btn');

    if (backdrop) backdrop.classList.toggle('cd-drawer-backdrop--open', state.drawerOpen);
    if (drawer) {
      drawer.classList.toggle('cd-drawer--open', state.drawerOpen);
      drawer.setAttribute('aria-hidden', String(!state.drawerOpen));
    }

    if (syncNowBtn) {
      syncNowBtn.disabled = state.syncing;
      syncNowBtn.textContent = state.syncing ? 'Syncing…' : 'Sync Now';
    }

    if (filtersEl) {
      const total = state.commands.length;
      const pending = getPendingCount();
      const executed = total - pending;
      const thisTarget = state.commands.filter(matchesCurrentTarget).length;
      const filterDefs = [
        { key: 'ALL', label: `All (${total})` },
        { key: 'PENDING', label: `Pending (${pending})` },
        { key: 'EXECUTED', label: `Executed (${executed})` },
        { key: 'THIS_TARGET', label: `This Para/Line (${thisTarget})` }
      ];
      filtersEl.innerHTML = filterDefs.map(function (f) {
        const active = state.filter === f.key;
        return `<button type="button" class="cd-filter-pill${active ? ' cd-filter-pill--active' : ''}" data-cd-filter="${f.key}">${escapeHtml(f.label)}</button>`;
      }).join('');
    }

    if (listEl) {
      const items = getFilteredCommands();
      if (items.length === 0) {
        const msg = state.filter === 'THIS_TARGET'
          ? 'No commands queued for the currently locked paragraph, line, or model.'
          : state.filter === 'PENDING'
          ? 'No pending commands. All caught up.'
          : state.filter === 'EXECUTED'
          ? 'No executed commands yet.'
          : 'Your command queue is empty.<br>Type or dictate an instruction in the bottom dock and press <strong>Ctrl+Enter</strong>.';
        listEl.innerHTML = `<div class="cd-empty">${msg}</div>`;
      } else {
        listEl.innerHTML = items.map(buildCardHtml).join('');
      }
    }
  }

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(Math.max(el.scrollHeight, 44), 180);
    el.style.height = next + 'px';
  }

  /* -------------------------------------------------------------------------- */
  /* Cloud Sync & StudioBus Bridges                                             */
  /* -------------------------------------------------------------------------- */

  function refreshSyncStatus() {
    const next = isCloudConfigured();
    if (next !== state.cloudConnected) {
      state.cloudConnected = next;
      renderDockMetaAndActions();
    }
    return state.cloudConnected;
  }

  function openCloudModal() {
    if (global.CloudSync && typeof global.CloudSync.openModal === 'function') {
      try {
        global.CloudSync.openModal();
        return true;
      } catch (err) {
        showToast('Could not open Cloud Sync modal: ' + (err && err.message ? err.message : err), 'error');
        return false;
      }
    }
    showToast('CloudSync backend module is not loaded yet. Commands remain safely saved locally.', 'warning');
    return false;
  }

  async function pushCommandToCloud(cmd) {
    if (!global.CloudSync || typeof global.CloudSync.pushCommand !== 'function') {
      return false;
    }
    if (!isCloudConfigured()) {
      return false;
    }
    try {
      const result = await Promise.resolve(global.CloudSync.pushCommand(cmd));
      if (result === false) return false;
      const target = state.commands.find(function (c) { return c.id === cmd.id; });
      if (target) {
        target.synced = true;
        target.sync_error = null;
        saveCommands();
        renderDrawer();
      }
      refreshSyncStatus();
      return true;
    } catch (err) {
      const target = state.commands.find(function (c) { return c.id === cmd.id; });
      if (target) {
        target.synced = false;
        target.sync_error = err && err.message ? String(err.message) : 'Sync failed';
        saveCommands();
        renderDrawer();
      }
      showToast('Queued locally; cloud push failed.', 'warning');
      return false;
    }
  }

  async function syncAll() {
    if (state.syncing) return;
    if (!global.CloudSync || typeof global.CloudSync.syncAll !== 'function') {
      showToast('CloudSync is not configured. Click Backend Setup to connect.', 'warning');
      return;
    }
    if (!isCloudConfigured()) {
      openCloudModal();
      return;
    }
    state.syncing = true;
    renderDrawer();
    try {
      await Promise.resolve(global.CloudSync.syncAll(state.commands.slice()));
      state.commands.forEach(function (c) {
        c.synced = true;
        c.sync_error = null;
      });
      saveCommands();
      refreshSyncStatus();
      showToast('All queued commands synced to cloud.', 'success');
    } catch (err) {
      showToast('Sync error: ' + (err && err.message ? err.message : 'Unable to sync'), 'error');
    } finally {
      state.syncing = false;
      renderDrawer();
    }
  }

  function jumpToTarget(cmd) {
    if (!cmd) return;
    const payload = {
      target_type: cmd.target_type,
      section: cmd.section,
      p_id: cmd.p_id,
      l_id: cmd.l_id,
      model_term: cmd.model_term,
      voice_locked: cmd.voice_locked,
      excerpt: cmd.excerpt,
      blast_radius: cmd.blast_radius
    };

    setTarget(payload);

    let emitted = false;
    const bus = global.StudioBus;
    if (bus && typeof bus.emit === 'function') {
      bus.emit('navigate:target', payload);
      if (cmd.target_type === 'PARA' && cmd.p_id) bus.emit('para:open', payload);
      if (cmd.target_type === 'LINE' && cmd.l_id) bus.emit('line:open', payload);
      if (cmd.target_type === 'MODEL' && cmd.model_term) bus.emit('model:open', payload);
      emitted = true;
    }

    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      global.dispatchEvent(new global.CustomEvent('commanddock:navigate', { detail: payload }));
    }

    closeDrawer();
    showToast(
      emitted
        ? 'Jumped to ' + formatTargetPillLabel(cmd)
        : 'Locked target: ' + formatTargetPillLabel(cmd),
      'info'
    );
  }

  function bindStudioBus() {
    unbindStudioBus();
    const bus = global.StudioBus;
    if (!bus || typeof bus.on !== 'function') return;

    const handleTarget = function (ctx) {
      if (ctx) setTarget(ctx);
    };
    const handleCloud = function () {
      refreshSyncStatus();
    };

    const events = [
      ['target:change', handleTarget],
      ['para:select', function (ctx) { setTarget(Object.assign({}, ctx, { target_type: 'PARA' })); }],
      ['line:select', function (ctx) { setTarget(Object.assign({}, ctx, { target_type: 'LINE' })); }],
      ['model:select', function (ctx) { setTarget(Object.assign({}, ctx, { target_type: 'MODEL' })); }],
      ['graph:select', function (ctx) { setTarget(Object.assign({}, ctx, { target_type: 'MODEL' })); }],
      ['cloud:status', handleCloud],
      ['cloud:connected', handleCloud],
      ['cloud:disconnected', handleCloud],
      /* [AP_TAB7_HOOK:cd_bus] */
      ['intel:toCommand', function (payload) {
        if (!payload || typeof payload !== 'object') return;
        const nextTarget = payload.target ? Object.assign({}, payload.target) : null;
        if (nextTarget) {
          if (payload.voiceLocked !== undefined && nextTarget.voice_locked === undefined && nextTarget.voiceLocked === undefined) {
            nextTarget.voice_locked = Boolean(payload.voiceLocked);
          }
          state.target = normalizeTarget(nextTarget);
        }
        state.linkedIntelId = payload.intelId ? String(payload.intelId) : null;
        state.linkedIntelVoiceWarn = Boolean(payload.voiceLocked || (state.target && state.target.voice_locked));
        const sugIntent = payload.suggestedIntent;
        state.selectedIntent = (sugIntent && INTENTS.includes(sugIntent)) ? sugIntent : 'General Note';
        if (state.collapsed) {
          state.collapsed = false;
          saveCollapsedPref(false);
        }
        renderDockMetaAndActions();
        const input = document.getElementById('cd-textarea');
        if (input) {
          if (typeof payload.draftCommand === 'string') {
            input.value = payload.draftCommand;
          }
          autoResizeTextarea(input);
          syncWorkspacePadding();
          input.focus();
        }
        if (state.linkedIntelVoiceWarn) {
          showToast('Voice-Locked: surgical patch / endnote only — prose rewrites blocked', 'warning');
        } else if (state.linkedIntelId) {
          showToast('Draft loaded from ' + state.linkedIntelId + ' — review & click Queue Command.', 'info');
        }
      }]
    ];

    events.forEach(function (pair) {
      try {
        const unsub = bus.on(pair[0], pair[1]);
        if (typeof unsub === 'function') {
          state.busUnsubscribers.push(unsub);
        } else if (typeof bus.off === 'function') {
          state.busUnsubscribers.push(function () { bus.off(pair[0], pair[1]); });
        }
      } catch (_) {}
    });
  }

  function unbindStudioBus() {
    while (state.busUnsubscribers.length) {
      const fn = state.busUnsubscribers.pop();
      try { fn(); } catch (_) {}
    }
  }

  /* -------------------------------------------------------------------------- */
  /* Core Actions                                                               */
  /* -------------------------------------------------------------------------- */

  function setTarget(ctx) {
    state.target = normalizeTarget(ctx);
    renderDockMetaAndActions();
    if (state.drawerOpen && state.filter === 'THIS_TARGET') {
      renderDrawer();
    }
    return state.target;
  }

  function getTarget() {
    return state.target ? Object.assign({}, state.target) : null;
  }

  function queueCommand(text, overrides) {
    const cleaned = String(text || '').trim();
    if (!cleaned) {
      showToast('Enter or dictate a command before queuing.', 'warning');
      const input = document.getElementById('cd-textarea');
      if (input) input.focus();
      return null;
    }

    const t = overrides ? normalizeTarget(Object.assign({}, state.target, overrides)) : state.target;
    const cmd = {
      id: generateId(),
      created_at: new Date().toISOString(),
      target_type: (t && t.target_type) ? t.target_type : 'PARA',
      section: (t && t.section) ? t.section : null,
      p_id: (t && t.p_id) ? t.p_id : null,
      p_hash: (t && t.p_hash) ? t.p_hash : ((t && t.p_id && String(t.p_id).includes('-')) ? String(t.p_id).split('-').pop() : null),
      l_id: (t && t.l_id) ? t.l_id : null,
      l_hash: (t && t.l_hash) ? t.l_hash : ((t && t.l_id && String(t.l_id).includes('-')) ? String(t.l_id).split('-').pop() : null),
      model_term: (t && t.model_term) ? t.model_term : null,
      voice_locked: Boolean(t && t.voice_locked),
      intent: (overrides && overrides.intent) || state.selectedIntent || 'General Note',
      status: 'PENDING',
      command_text: cleaned,
      excerpt: (t && t.excerpt) ? t.excerpt : '',
      blast_radius: (t && t.blast_radius !== undefined) ? t.blast_radius : null,
      linked_intel_id: (overrides && overrides.linked_intel_id) || state.linkedIntelId || null, /* [AP_TAB7_HOOK:cd_cmd] */
      synced: false
    };

    const _intelIdToApply = cmd.linked_intel_id; /* [AP_TAB7_HOOK:cd_apply] */
    state.linkedIntelId = null;
    state.linkedIntelVoiceWarn = false;

    state.commands.unshift(cmd);
    saveCommands();

    const input = document.getElementById('cd-textarea');
    if (input) {
      input.value = '';
      autoResizeTextarea(input);
    }

    renderDockMetaAndActions();
    renderDrawer();

    if (global.StudioBus && typeof global.StudioBus.emit === 'function') {
      try { global.StudioBus.emit('command:queued', cmd); } catch (_) {}
    }
    /* [AP_TAB7_HOOK:cd_sync_intel] */
    if (_intelIdToApply && global.CloudSync && typeof global.CloudSync.updateIntelStatus === 'function') {
      try {
        Promise.resolve(global.CloudSync.updateIntelStatus(_intelIdToApply, 'APPLIED', cmd.id)).catch(function () {});
      } catch (_) {}
    }

    const cloudReady = isCloudConfigured() && global.CloudSync && typeof global.CloudSync.pushCommand === 'function';
    if (cloudReady) {
      showToast('Command queued — syncing to cloud…', 'success');
      pushCommandToCloud(cmd);
    } else {
      showToast('Command queued locally (' + formatTargetPillLabel(cmd) + ').', 'success');
    }

    return cmd;
  }

  function updateCommand(id, patch) {
    const idx = state.commands.findIndex(function (c) { return c.id === id; });
    if (idx === -1) return null;
    const current = state.commands[idx];
    const updated = Object.assign({}, current, patch, {
      updated_at: new Date().toISOString(),
      synced: false
    });
    state.commands[idx] = updated;
    saveCommands();
    renderDockMetaAndActions();
    renderDrawer();

    if (isCloudConfigured() && global.CloudSync && typeof global.CloudSync.pushCommand === 'function') {
      pushCommandToCloud(updated);
    }
    return updated;
  }

  function deleteCommand(id) {
    const before = state.commands.length;
    state.commands = state.commands.filter(function (c) { return c.id !== id; });
    if (state.commands.length === before) return false;
    state.confirmDeleteId = null;
    saveCommands();
    renderDockMetaAndActions();
    renderDrawer();
    showToast('Command removed from queue.', 'info');
    return true;
  }

  function getCommands() {
    return state.commands.map(function (c) { return Object.assign({}, c); });
  }

  function buildGeminiBatchMarkdown() {
    const pending = state.commands
      .filter(function (c) { return c.status !== 'EXECUTED'; })
      .sort(function (a, b) {
        return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      });

    if (pending.length === 0) return '';

    const lines = [
      '# ANTI-PHILOSOPHY v28 — Command Queue Execution Brief',
      '',
      `- Generated: ${new Date().toISOString()}`,
      `- Pending Commands: ${pending.length}`,
      ''
    ];

    pending.forEach(function (cmd, index) {
      lines.push(`## ${index + 1}. [${cmd.intent || 'General Note'}] ${formatTargetPillLabel(cmd)}`);
      lines.push(`- **Command ID:** \`${cmd.id}\``);
      lines.push(`- **Target Type:** \`${cmd.target_type}\``);
      if (cmd.section) lines.push(`- **Section:** \`${cmd.section}\``);
      if (cmd.p_id) lines.push(`- **P_ID:** \`${cmd.p_id}\``);
      if (cmd.p_hash) lines.push(`- **P_Hash:** \`${cmd.p_hash}\``);
      if (cmd.l_id) lines.push(`- **L_ID:** \`${cmd.l_id}\``);
      if (cmd.l_hash) lines.push(`- **L_Hash:** \`${cmd.l_hash}\``);
      if (cmd.model_term) lines.push(`- **Model Term:** \`${cmd.model_term}\``);
      if (cmd.linked_intel_id) lines.push(`- **Linked Intel:** \`${cmd.linked_intel_id}\``); /* [AP_TAB7_HOOK:cd_md] */
      lines.push(`- **Voice_Locked:** ${cmd.voice_locked ? 'TRUE (Preserve voice/cadence strictly)' : 'FALSE'}`);
      const br = formatBlastRadius(cmd.blast_radius);
      if (br) lines.push(`- **Blast Radius:** ${br}`);
      lines.push(`- **Created:** ${cmd.created_at}`);
      if (cmd.excerpt) {
        lines.push(`- **Excerpt:**`);
        lines.push(`  > ${cmd.excerpt.replace(/\r?\n/g, '\n  > ')}`);
      }
      lines.push(`- **Command:**`);
      lines.push(`  ${cmd.command_text.replace(/\r?\n/g, '\n  ')}`);
      lines.push('');
    });

    return lines.join('\n');
  }

  async function copyBatchForGemini() {
    const md = buildGeminiBatchMarkdown();
    if (!md) {
      showToast('No pending commands to copy.', 'warning');
      return false;
    }
    try {
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        await global.navigator.clipboard.writeText(md);
      } else {
        const ta = document.createElement('textarea');
        ta.value = md;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      const pending = getPendingCount();
      showToast(`Copied ${pending} pending command${pending === 1 ? '' : 's'} as Markdown brief for Gemini.`, 'success');
      return true;
    } catch (_) {
      showToast('Could not access clipboard. Use Export JSON instead.', 'error');
      return false;
    }
  }

  function exportJSON() {
    if (state.commands.length === 0) {
      showToast('Nothing to export yet.', 'warning');
      return false;
    }
    try {
      const payload = JSON.stringify({
        source: 'ANTI-PHILOSOPHY v28 Command Dock',
        exported_at: new Date().toISOString(),
        count: state.commands.length,
        commands: state.commands
      }, null, 2);
      const blob = new global.Blob([payload], { type: 'application/json' });
      const url = global.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'anti-philosophy-commands-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 1000);
      showToast('Exported ' + state.commands.length + ' command(s) to JSON.', 'success');
      return true;
    } catch (_) {
      showToast('Export JSON failed in this browser context.', 'error');
      return false;
    }
  }

  function openDrawer() {
    state.drawerOpen = true;
    refreshSyncStatus();
    renderDrawer();
  }

  function closeDrawer() {
    state.drawerOpen = false;
    state.editingId = null;
    state.confirmDeleteId = null;
    renderDrawer();
  }

  function toggleDrawer() {
    if (state.drawerOpen) closeDrawer();
    else openDrawer();
  }

  function toggleCollapse(forceState) {
    state.collapsed = typeof forceState === 'boolean' ? forceState : !state.collapsed;
    saveCollapsedPref(state.collapsed);
    renderDockMetaAndActions();
  }

  /* -------------------------------------------------------------------------- */
  /* Event Delegation                                                           */
  /* -------------------------------------------------------------------------- */

  function onRootClick(e) {
    const intentBtn = e.target.closest('[data-cd-intent]');
    if (intentBtn) {
      const intent = intentBtn.getAttribute('data-cd-intent');
      state.selectedIntent = state.selectedIntent === intent ? 'General Note' : intent;
      renderDockMetaAndActions();
      return;
    }

    const filterBtn = e.target.closest('[data-cd-filter]');
    if (filterBtn) {
      state.filter = filterBtn.getAttribute('data-cd-filter') || 'ALL';
      renderDrawer();
      return;
    }

    const actionEl = e.target.closest('[data-cd-action]');
    if (!actionEl) return;
    const action = actionEl.getAttribute('data-cd-action');
    const id = actionEl.getAttribute('data-cd-id');

    switch (action) {
      case 'toggle-collapse':
        toggleCollapse();
        break;
      case 'submit-command': {
        const input = document.getElementById('cd-textarea');
        queueCommand(input ? input.value : '');
        break;
      }
      case 'open-cloud-modal':
        openCloudModal();
        break;
      case 'open-drawer':
        openDrawer();
        break;
      case 'close-drawer':
        closeDrawer();
        break;
      case 'sync-now':
        syncAll();
        break;
      case 'copy-batch':
        copyBatchForGemini();
        break;
      case 'export-json':
        exportJSON();
        break;
      case 'jump-target': {
        const cmd = state.commands.find(function (c) { return c.id === id; });
        jumpToTarget(cmd);
        break;
      }
      case 'start-edit': {
        state.editingId = id;
        state.confirmDeleteId = null;
        renderDrawer();
        const editBox = document.querySelector('[data-cd-edit-input="' + id + '"]');
        if (editBox) {
          editBox.focus();
          editBox.setSelectionRange(editBox.value.length, editBox.value.length);
        }
        break;
      }
      case 'cancel-edit':
        state.editingId = null;
        renderDrawer();
        break;
      case 'save-edit': {
        const editBox = document.querySelector('[data-cd-edit-input="' + id + '"]');
        const nextText = editBox ? editBox.value.trim() : '';
        if (!nextText) {
          showToast('Command text cannot be empty.', 'warning');
          return;
        }
        state.editingId = null;
        updateCommand(id, { command_text: nextText });
        showToast('Command updated.', 'success');
        break;
      }
      case 'toggle-status': {
        const cmd = state.commands.find(function (c) { return c.id === id; });
        if (cmd) {
          const nextStatus = cmd.status === 'EXECUTED' ? 'PENDING' : 'EXECUTED';
          updateCommand(id, { status: nextStatus });
          showToast(nextStatus === 'EXECUTED' ? 'Marked as executed.' : 'Reopened command.', 'info');
        }
        break;
      }
      case 'request-delete':
        state.confirmDeleteId = id;
        state.editingId = null;
        renderDrawer();
        if (state.confirmDeleteTimer) global.clearTimeout(state.confirmDeleteTimer);
        state.confirmDeleteTimer = global.setTimeout(function () {
          if (state.confirmDeleteId === id) {
            state.confirmDeleteId = null;
            renderDrawer();
          }
        }, 5000);
        break;
      case 'cancel-delete':
        state.confirmDeleteId = null;
        renderDrawer();
        break;
      case 'confirm-delete':
        deleteCommand(id);
        break;
      /* [AP_TAB7_HOOK:cd_action] */
      case 'clear-intel-link':
        state.linkedIntelId = null;
        state.linkedIntelVoiceWarn = false;
        renderDockMetaAndActions();
        break;
      default:
        break;
    }
  }

  function onTextareaInput(e) {
    if (e.target && e.target.id === 'cd-textarea') {
      autoResizeTextarea(e.target);
      syncWorkspacePadding();
    }
  }

  function onTextareaKeyDown(e) {
    if (e.target && e.target.id === 'cd-textarea') {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        queueCommand(e.target.value);
      }
    }
  }

  function onGlobalKeyDown(e) {
    if (e.key === 'Escape' && state.drawerOpen) {
      closeDrawer();
    }
  }

  /* -------------------------------------------------------------------------- */
  /* Mount / Unmount                                                            */
  /* -------------------------------------------------------------------------- */

  function mount(options) {
    if (typeof document === 'undefined') return global.CommandDock;
    if (state.mounted) {
      if (options && options.target) setTarget(options.target);
      refreshSyncStatus();
      return global.CommandDock;
    }

    state.commands = loadCommands();
    state.collapsed = (options && typeof options.collapsed === 'boolean')
      ? options.collapsed
      : loadCollapsedPref();
    if (options && options.target) {
      state.target = normalizeTarget(options.target);
    }

    injectStyles();

    const root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML = `
      <div id="cd-toast-stack" class="cd-toast-stack" aria-live="polite"></div>

      <section id="cd-dock" class="cd-dock${state.collapsed ? ' cd-dock--collapsed' : ''}" aria-label="Editorial Command Dock">
        <div class="cd-dock-inner">
          <div id="cd-dock-meta" class="cd-dock-meta"></div>
          <div id="cd-intent-row" class="cd-intent-row" role="group" aria-label="Quick Intent Tags"></div>
          <div class="cd-composer-row">
            <div class="cd-input-wrap">
              <textarea
                id="cd-textarea"
                class="cd-textarea"
                rows="1"
                placeholder="Type or dictate your command for this paragraph/line... (Ctrl+Enter to queue)"
                aria-label="Editorial command input"
              ></textarea>
            </div>
            <div class="cd-actions-cluster">
              <div id="cd-sync-wrap"></div>
              <button type="button" id="cd-queue-btn" class="cd-queue-btn" data-cd-action="open-drawer">
                Queue (0) <span class="cd-queue-badge">0</span>
              </button>
              <button type="button" class="cd-btn-primary" data-cd-action="submit-command">
                Queue Command →
              </button>
            </div>
          </div>
        </div>
      </section>

      <div id="cd-drawer-backdrop" class="cd-drawer-backdrop" data-cd-action="close-drawer"></div>

      <aside id="cd-drawer" class="cd-drawer" role="dialog" aria-modal="true" aria-hidden="true" aria-label="Command Queue Drawer">
        <header class="cd-drawer-header">
          <div class="cd-drawer-title-group">
            <span class="cd-drawer-eyebrow">ANTI-PHILOSOPHY v28</span>
            <h2 class="cd-drawer-title">Command Queue</h2>
          </div>
          <button type="button" class="cd-close-btn" data-cd-action="close-drawer" aria-label="Close Command Queue">×</button>
        </header>
        <div class="cd-drawer-toolbar">
          <button type="button" id="cd-sync-now-btn" class="cd-tool-btn" data-cd-action="sync-now">Sync Now</button>
          <button type="button" class="cd-tool-btn cd-tool-btn--accent" data-cd-action="copy-batch">Copy Batch for Gemini</button>
          <button type="button" class="cd-tool-btn" data-cd-action="export-json">Export JSON</button>
          <button type="button" class="cd-tool-btn" data-cd-action="open-cloud-modal">Backend Setup</button>
        </div>
        <div id="cd-filter-row" class="cd-filter-row" role="tablist" aria-label="Filter queued commands"></div>
        <div id="cd-drawer-body" class="cd-drawer-body"></div>
      </aside>
    `;

    document.body.appendChild(root);

    root.addEventListener('click', onRootClick);
    root.addEventListener('input', onTextareaInput);
    root.addEventListener('keydown', onTextareaKeyDown);

    state.onKeyDownBound = onGlobalKeyDown;
    document.addEventListener('keydown', state.onKeyDownBound);

    state.mounted = true;
    state.cloudConnected = isCloudConfigured();

    bindStudioBus();
    renderDockMetaAndActions();
    renderDrawer();

    const dock = document.getElementById('cd-dock');
    if (typeof global.ResizeObserver === 'function' && dock) {
      state.resizeObserver = new global.ResizeObserver(function () {
        syncWorkspacePadding();
      });
      state.resizeObserver.observe(dock);
    }

    state.syncPollTimer = global.setInterval(refreshSyncStatus, 4000);

    return global.CommandDock;
  }

  function unmount() {
    if (!state.mounted) return;
    unbindStudioBus();
    if (state.resizeObserver) {
      state.resizeObserver.disconnect();
      state.resizeObserver = null;
    }
    if (state.syncPollTimer) {
      global.clearInterval(state.syncPollTimer);
      state.syncPollTimer = null;
    }
    if (state.confirmDeleteTimer) {
      global.clearTimeout(state.confirmDeleteTimer);
      state.confirmDeleteTimer = null;
    }
    if (state.onKeyDownBound && typeof document !== 'undefined') {
      document.removeEventListener('keydown', state.onKeyDownBound);
      state.onKeyDownBound = null;
    }
    const root = typeof document !== 'undefined' && document.getElementById(ROOT_ID);
    if (root && root.parentNode) {
      root.parentNode.removeChild(root);
    }
    state.mounted = false;
    syncWorkspacePadding();
  }

  global.CommandDock = {
    __initialized: true,
    mount: mount,
    unmount: unmount,
    setTarget: setTarget,
    getTarget: getTarget,
    queueCommand: queueCommand,
    updateCommand: updateCommand,
    deleteCommand: deleteCommand,
    getCommands: getCommands,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    toggleDrawer: toggleDrawer,
    toggleCollapse: toggleCollapse,
    refreshSyncStatus: refreshSyncStatus,
    syncAll: syncAll,
    copyBatchForGemini: copyBatchForGemini,
    exportJSON: exportJSON
  };
})(typeof window !== 'undefined' ? window : globalThis);
