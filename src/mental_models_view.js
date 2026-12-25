/**
 * ANTI-PHILOSOPHY v28 — Tab 2: Mental Models Lab (window.MentalModelsView)
 * Interactive Atlas of all 55 original_framework Mental Models + 12 Backbone Pillar Models.
 * Includes 4 dynamic SVG schematic renderers + Diagnostic Situation Matcher + Split-Pane Dossier.
 */
(function (global) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const DOMAIN_COLORS = {
    method: '#38bdf8',
    epistemic: '#a78bfa',
    normative: '#fb7185',
    mmp: '#f5b942',
    compass: '#34d399',
    temporal: '#60a5fa',
    backbone_indian_philosophy: '#fbbf24',
    backbone_cognitive_science: '#2dd4bf',
    backbone_psychoanalysis: '#f472b6'
  };

  function ensureStyles() {
    if (document.getElementById('mm-view-styles')) return;
    const style = document.createElement('style');
    style.id = 'mm-view-styles';
    style.textContent = `
      .mm-shell { display: grid; grid-template-columns: minmax(320px, 410px) minmax(0, 1fr); gap: 18px; min-height: calc(100vh - 140px); align-items: start; }
      @media (max-width: 1040px) { .mm-shell { grid-template-columns: 1fr; } }
      .mm-diag-strip {
        background: linear-gradient(135deg, rgba(21, 24, 34, 0.92), rgba(15, 17, 23, 0.95));
        border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px 16px; margin-bottom: 16px;
      }
      .mm-diag-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
      .mm-diag-title { font-family: var(--font-mono); font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent-mint); }
      .mm-trap-pills { display: flex; flex-wrap: wrap; gap: 7px; }
      .mm-trap-btn {
        appearance: none; border: 1px solid rgba(255,255,255,0.09); background: rgba(255,255,255,0.03);
        color: var(--ink-secondary); font-size: 12px; font-weight: 500; padding: 6px 11px; border-radius: 999px;
        cursor: pointer; transition: all 140ms ease;
      }
      .mm-trap-btn:hover { color: var(--ink-primary); border-color: rgba(52, 211, 153, 0.45); background: rgba(52, 211, 153, 0.09); }
      .mm-trap-btn.active { color: #a7f3d0; border-color: var(--accent-mint); background: rgba(52, 211, 153, 0.18); box-shadow: 0 0 16px rgba(52, 211, 153, 0.16); }
      .mm-trap-banner {
        margin-top: 10px; padding: 10px 12px; border-radius: 9px; background: rgba(52, 211, 153, 0.08);
        border: 1px solid rgba(52, 211, 153, 0.25); font-size: 12.5px; color: var(--ink-prose);
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .mm-left {
        background: var(--bg-panel); border: 1px solid var(--border-hairline); border-radius: 14px;
        padding: 14px; display: flex; flex-direction: column; gap: 10px; max-height: calc(100vh - 155px); position: sticky; top: 72px;
      }
      .mm-search {
        width: 100%; background: var(--bg-input); border: 1px solid var(--border-subtle); border-radius: 9px;
        color: var(--ink-primary); padding: 9px 12px; font-size: 13px; outline: none;
      }
      .mm-search:focus { border-color: var(--accent-mint); }
      .mm-domains { display: flex; flex-wrap: wrap; gap: 5px; }
      .mm-dom-pill {
        appearance: none; border: 1px solid var(--border-hairline); background: rgba(255,255,255,0.025);
        color: var(--ink-secondary); font-size: 11px; padding: 4px 8px; border-radius: 999px; cursor: pointer;
      }
      .mm-dom-pill:hover { color: var(--ink-primary); border-color: var(--border-strong); }
      .mm-dom-pill.active { color: var(--ink-primary); background: rgba(245, 185, 66, 0.16); border-color: rgba(245, 185, 66, 0.45); }
      .mm-list { overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding-right: 4px; flex: 1; }
      .mm-card {
        text-align: left; width: 100%; background: var(--bg-card); border: 1px solid var(--border-hairline);
        border-radius: 10px; padding: 10px 12px; cursor: pointer; transition: all 140ms ease; color: inherit;
      }
      .mm-card:hover { background: var(--bg-card-hover); border-color: var(--border-strong); transform: translateY(-1px); }
      .mm-card.active { background: linear-gradient(135deg, rgba(52, 211, 153, 0.12), rgba(21, 24, 34, 0.96)); border-color: rgba(52, 211, 153, 0.5); box-shadow: 0 0 20px rgba(52, 211, 153, 0.1); }
      .mm-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .mm-card-name { font-weight: 600; font-size: 13.5px; color: var(--ink-prose); }
      .mm-card-sec { font-family: var(--font-mono); font-size: 10px; color: var(--ink-muted); }
      .mm-card-def { font-size: 12px; color: var(--ink-secondary); margin-top: 4px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .mm-card-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 7px; font-family: var(--font-mono); font-size: 10px; color: var(--ink-muted); }
      .mm-dossier {
        background: var(--bg-panel); border: 1px solid var(--border-hairline); border-radius: 16px; padding: 22px 24px;
        display: flex; flex-direction: column; gap: 18px;
      }
      .mm-dos-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap; border-bottom: 1px solid var(--border-hairline); padding-bottom: 16px; }
      .mm-dos-title { margin: 0; font-family: var(--font-serif); font-size: 28px; font-weight: 500; color: var(--ink-prose); line-height: 1.18; }
      .mm-dos-actions { display: flex; gap: 7px; flex-wrap: wrap; }
      .mm-btn {
        appearance: none; border: 1px solid var(--border-subtle); background: var(--bg-card); color: var(--ink-primary);
        border-radius: 8px; padding: 7px 11px; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 140ms ease;
      }
      .mm-btn:hover { border-color: var(--accent-cyan); background: rgba(56, 189, 248, 0.12); }
      .mm-btn.gold { border-color: rgba(245, 185, 66, 0.45); color: var(--accent-gold); background: rgba(245, 185, 66, 0.1); }
      .mm-btn.mint { border-color: rgba(52, 211, 153, 0.45); color: var(--accent-mint); background: rgba(52, 211, 153, 0.1); }
      .mm-svg-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
      .mm-svg-box {
        background: rgba(8, 9, 13, 0.72); border: 1px solid var(--border-hairline); border-radius: 12px; padding: 12px 14px;
      }
      .mm-svg-label {
        display: flex; align-items: center; justify-content: space-between; font-family: var(--font-mono);
        font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-muted); margin-bottom: 8px;
      }
      .mm-svg { width: 100%; height: auto; display: block; }
      .mm-def-block { font-family: var(--font-serif); font-size: 17.5px; line-height: 1.65; color: var(--ink-prose); margin: 0; }
      .mm-quote {
        padding: 12px 16px; border-left: 2px solid var(--accent-gold); background: rgba(245, 185, 66, 0.06);
        border-radius: 0 10px 10px 0; font-family: var(--font-serif); font-style: italic; font-size: 16px; color: var(--ink-prose);
      }
      .mm-chip-group { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
      .mm-chip {
        font-family: var(--font-mono); font-size: 11px; padding: 4px 9px; border-radius: 999px;
        border: 1px solid var(--border-subtle); background: var(--bg-card); color: var(--ink-primary); cursor: pointer;
      }
      .mm-chip:hover { border-color: var(--accent-cyan); color: var(--accent-cyan); }
      .mm-chip.rose { border-color: rgba(251, 113, 133, 0.4); color: #fda4af; background: rgba(251, 113, 133, 0.1); }
      .mm-chip.mint { border-color: rgba(52, 211, 153, 0.4); color: #6ee7b7; background: rgba(52, 211, 153, 0.1); }
      .mm-app-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
      .mm-app-item {
        background: var(--bg-card); border: 1px solid var(--border-hairline); border-radius: 9px; padding: 9px 11px;
        cursor: pointer; text-align: left; color: inherit; transition: border-color 140ms ease;
      }
      .mm-app-item:hover { border-color: var(--accent-cyan); }
      /* [AP_TAB7_HOOK:model_css] */
      .mm-intel-pill { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-mono); font-size: 9.5px; font-weight: 600; padding: 2px 6px; border-radius: 999px; border: 1px solid rgba(56,189,248,0.35); background: rgba(56,189,248,0.1); color: #7dd3fc; white-space: nowrap; }
      .mm-intel-pill.is-tier { border-color: rgba(52,211,153,0.45); background: rgba(52,211,153,0.12); color: #6ee7b7; }
      .mm-intel-pill.is-risk { border-color: rgba(251,113,133,0.5); background: rgba(251,113,133,0.14); color: #fda4af; }
    `;
    document.head.appendChild(style);
  }

  // 1) Triad / Mode Matrix SVG
  function renderTriadMatrixSVG(model) {
    const items = model.term.startsWith('Mode ') || model.term.includes('MMP')
      ? [
          { code: 'MODE S', sub: 'Logos · Stability', active: model.term === 'Mode S' || model.term.includes('MMP') },
          { code: 'MODE N', sub: 'Will · Intensity', active: model.term === 'Mode N' || model.term.includes('MMP') },
          { code: 'MODE R', sub: 'Realism · Action', active: model.term === 'Mode R' || model.term.includes('MMP') }
        ]
      : [
          { code: model.term.slice(0, 16), sub: model.defining_section || 'ORIGIN', active: true },
          { code: (model.prerequisites[0] || 'FOUNDATION').slice(0, 16), sub: 'PREREQUISITE', active: false },
          { code: (model.contrasts[0]?.term || model.downstream[0] || 'OUTPUT').slice(0, 16), sub: model.contrasts[0] ? 'CONTRAST' : 'DOWNSTREAM', active: false }
        ];
    const pts = [[210, 42], [90, 150], [330, 150]];
    return `<svg viewBox="0 0 420 195" class="mm-svg" role="img" aria-label="Triad matrix">
      <polygon points="210,42 90,150 330,150" fill="rgba(56,189,248,0.04)" stroke="rgba(148,163,184,0.3)" stroke-width="1.5"/>
      <line x1="210" y1="42" x2="210" y2="112" stroke="rgba(245,185,66,0.35)" stroke-dasharray="4 3"/>
      <circle cx="210" cy="112" r="4" fill="#f5b942"/>
      ${pts.map(([x, y], i) => {
        const it = items[i];
        return `<g>
          <rect x="${x - 68}" y="${y - 23}" width="136" height="46" rx="9"
            fill="${it.active ? 'rgba(245,185,66,0.18)' : 'rgba(21,24,34,0.95)'}"
            stroke="${it.active ? '#f5b942' : 'rgba(255,255,255,0.14)'}" stroke-width="${it.active ? 1.8 : 1}"/>
          <text x="${x}" y="${y - 3}" text-anchor="middle" fill="#f4f1ea" font-size="11" font-weight="700" font-family="JetBrains Mono, monospace">${esc(it.code)}</text>
          <text x="${x}" y="${y + 13}" text-anchor="middle" fill="#a0a6b8" font-size="9">${esc(it.sub)}</text>
        </g>`;
      }).join('')}
    </svg>`;
  }

  // 2) Filter / Funnel SVG
  function renderFilterFunnelSVG(model) {
    const label = model.term.length > 22 ? model.term.slice(0, 21) + '…' : model.term;
    const noise = model.contrasts[0]?.term || 'Academic / Ego Noise';
    return `<svg viewBox="0 0 420 185" class="mm-svg" role="img" aria-label="Filter funnel">
      <rect x="12" y="48" width="102" height="76" rx="9" fill="rgba(21,24,34,0.95)" stroke="rgba(255,255,255,0.14)"/>
      <text x="63" y="78" text-anchor="middle" fill="#f4f1ea" font-size="10" font-weight="700" font-family="JetBrains Mono, monospace">RAW INPUT</text>
      <text x="63" y="94" text-anchor="middle" fill="#a0a6b8" font-size="8.5">Claims · Stress</text>
      <text x="63" y="107" text-anchor="middle" fill="#a0a6b8" font-size="8.5">Real-World Load</text>
      <line x1="114" y1="86" x2="148" y2="86" stroke="#38bdf8" stroke-width="1.8"/>
      <polygon points="150,34 272,34 238,136 184,136" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" stroke-width="1.6"/>
      <text x="211" y="72" text-anchor="middle" fill="#38bdf8" font-size="9" font-weight="700" font-family="JetBrains Mono, monospace">FILTER</text>
      <text x="211" y="90" text-anchor="middle" fill="#f4f1ea" font-size="9.5" font-weight="600">${esc(label)}</text>
      <line x1="255" y1="68" x2="296" y2="52" stroke="#34d399" stroke-width="1.8"/>
      <rect x="298" y="26" width="110" height="48" rx="9" fill="rgba(52,211,153,0.14)" stroke="#34d399"/>
      <text x="353" y="47" text-anchor="middle" fill="#6ee7b7" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">SIGNAL (PASS)</text>
      <text x="353" y="61" text-anchor="middle" fill="#cbd5e1" font-size="8.5">Actionable Truth</text>
      <line x1="242" y1="110" x2="296" y2="126" stroke="#fb7185" stroke-width="1.5" stroke-dasharray="4 3"/>
      <rect x="298" y="102" width="110" height="48" rx="9" fill="rgba(251,113,133,0.11)" stroke="#fb7185"/>
      <text x="353" y="123" text-anchor="middle" fill="#fda4af" font-size="9.5" font-weight="700" font-family="JetBrains Mono, monospace">NOISE (DROP)</text>
      <text x="353" y="137" text-anchor="middle" fill="#cbd5e1" font-size="8">${esc(noise.slice(0, 21))}</text>
    </svg>`;
  }

  // 3) Dependency & Contrast Constellation SVG
  function renderConstellationSVG(model) {
    const prereqs = (model.prerequisites || []).slice(0, 3);
    const down = (model.downstream || []).slice(0, 3);
    const contr = (model.contrasts || [])[0];
    return `<svg viewBox="0 0 420 195" class="mm-svg" role="img" aria-label="Dependency constellation">
      ${prereqs.map((p, i) => {
        const y = 34 + i * 44;
        return `<path d="M112,${y} C134,${y} 132,78 152,78" fill="none" stroke="rgba(56,189,248,0.55)" stroke-width="1.4"/>
          <rect x="6" y="${y - 14}" width="106" height="28" rx="7" fill="rgba(21,24,34,0.95)" stroke="rgba(56,189,248,0.4)"/>
          <text x="59" y="${y + 4}" text-anchor="middle" fill="#bae6fd" font-size="8.5">${esc(p.slice(0, 17))}</text>`;
      }).join('')}
      ${down.map((d, i) => {
        const y = 34 + i * 44;
        return `<path d="M268,78 C288,78 286,${y} 308,${y}" fill="none" stroke="rgba(52,211,153,0.55)" stroke-width="1.4"/>
          <rect x="308" y="${y - 14}" width="106" height="28" rx="7" fill="rgba(21,24,34,0.95)" stroke="rgba(52,211,153,0.4)"/>
          <text x="361" y="${y + 4}" text-anchor="middle" fill="#a7f3d0" font-size="8.5">${esc(d.slice(0, 17))}</text>`;
      }).join('')}
      <rect x="152" y="54" width="116" height="48" rx="10" fill="rgba(245,185,66,0.18)" stroke="#f5b942" stroke-width="1.8"/>
      <text x="210" y="75" text-anchor="middle" fill="#f4f1ea" font-size="9.5" font-weight="700">${esc(model.term.slice(0, 18))}</text>
      <text x="210" y="90" text-anchor="middle" fill="#f5b942" font-size="8" font-family="JetBrains Mono, monospace">${esc(model.defining_section || 'CORE')}</text>
      ${contr ? `
        <line x1="210" y1="102" x2="210" y2="146" stroke="#fb7185" stroke-width="1.5" stroke-dasharray="4 3"/>
        <rect x="134" y="148" width="152" height="32" rx="8" fill="rgba(251,113,133,0.12)" stroke="#fb7185"/>
        <text x="210" y="162" text-anchor="middle" fill="#fda4af" font-size="8" font-family="JetBrains Mono, monospace">CONTRAST</text>
        <text x="210" y="174" text-anchor="middle" fill="#f4f1ea" font-size="9">${esc(contr.term.slice(0, 24))}</text>
      ` : `
        <text x="210" y="165" text-anchor="middle" fill="#636a7e" font-size="9">Prerequisites (left) → Model → Downstream (right)</text>
      `}
    </svg>`;
  }

  // 4) 18-Chapter Footprint Timeline SVG
  function renderFootprintSVG(model, sectionOrder) {
    const fp = model.footprint || [];
    const maxV = Math.max(1, ...fp);
    const barW = 18;
    const gap = 4.5;
    return `<svg viewBox="0 0 420 120" class="mm-svg" role="img" aria-label="18-chapter footprint">
      ${sectionOrder.map((sec, i) => {
        const v = fp[i] || 0;
        const h = v > 0 ? Math.max(10, Math.round((v / maxV) * 68)) : 3;
        const x = 10 + i * (barW + gap);
        const y = 84 - h;
        const isBirth = sec === model.defining_section;
        const fill = isBirth ? '#f5b942' : (v > 0 ? '#34d399' : 'rgba(255,255,255,0.08)');
        return `<g>
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="3" fill="${fill}">
            <title>${esc(sec)}: ${v} mention(s)${isBirth ? ' (Origin)' : ''}</title>
          </rect>
          ${v > 0 ? `<text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" fill="${isBirth ? '#f5b942' : '#a7f3d0'}" font-size="8" font-family="JetBrains Mono, monospace">${v}</text>` : ''}
          <text x="${x + barW / 2}" y="102" text-anchor="middle" fill="${isBirth ? '#f5b942' : '#636a7e'}" font-size="7" font-family="JetBrains Mono, monospace">${esc(sec.replace('EPILOGUE', 'EPI').replace('INTRO', 'INT').replace('CHEAT', 'CS'))}</text>
        </g>`;
      }).join('')}
    </svg>`;
  }

  /* [AP_TAB7_HOOK:model_helper] */
  function renderModelIntelPill(term) {
    const mc = (global.IntelIndex && typeof global.IntelIndex.getModelCounts === 'function')
      ? global.IntelIndex.getModelCounts(term)
      : null;
    if (mc) {
      const tier = mc.novelty_tier || mc.noveltyTier || mc.tier;
      const risk = mc.rebrand_risk || mc.rebrandRisk || mc.risk;
      if (risk === true || risk === 'HIGH' || risk === 'high' || risk === 'Rebrand Risk') {
        return `<span class="mm-intel-pill is-risk">Rebrand Risk</span>`;
      }
      if (tier) {
        return `<span class="mm-intel-pill is-tier">Novelty: ${esc(String(tier).startsWith('Tier') ? tier : 'Tier ' + tier)}</span>`;
      }
    }
    return `<span class="mm-intel-pill">Audit Prior Art</span>`;
  }

  window.MentalModelsView = {
    root: null,
    payload: null,
    state: {
      query: '',
      domain: 'all',
      activeTrap: null,
      selectedTerm: null,
      diagramOverride: null
    },

    mount(container, payload) {
      ensureStyles();
      this.root = typeof container === 'string' ? document.querySelector(container) : container;
      this.payload = payload || { section_order: [], domains: [], diagnostic_traps: [], models: [] };
      if (!this.state.selectedTerm && this.payload.models.length) {
        const mmp = this.payload.models.find((m) => m.term.includes('MMP')) || this.payload.models[0];
        this.state.selectedTerm = mmp.term;
      }
      this.render();
      if (global.StudioBus && typeof global.StudioBus.on === 'function' && !this._bound) {
        this._bound = true;
        global.StudioBus.on('model:select', (payload) => {
          const term = payload && payload.term;
          if (term && payload.source !== 'models') this.selectModel(term, { silent: true });
        });
        /* [AP_TAB7_HOOK:model_bus] */
        global.StudioBus.on('intel:updated', () => {
          if (this.root && this.payload) this.render();
        });
      }
    },

    selectModel(term, opts) {
      const low = String(term || '').toLowerCase();
      const found = (this.payload.models || []).find((m) =>
        m.term.toLowerCase() === low || (m.aliases || []).some((a) => a.toLowerCase() === low)
      );
      if (found) {
        this.state.selectedTerm = found.term;
        this.state.diagramOverride = null;
        this.render();
        if ((!opts || !opts.silent) && global.StudioBus && typeof global.StudioBus.emit === 'function') {
          global.StudioBus.emit('model:select', { term: found.term, source: 'models' });
        }
      }
    },

    _filteredModels() {
      const q = this.state.query.trim().toLowerCase();
      const trap = this.state.activeTrap
        ? (this.payload.diagnostic_traps || []).find((t) => t.id === this.state.activeTrap)
        : null;
      const trapSet = trap ? new Set(trap.models.map((x) => x.toLowerCase())) : null;

      return (this.payload.models || []).filter((m) => {
        if (trapSet && !trapSet.has(m.term.toLowerCase())) return false;
        if (this.state.domain !== 'all' && m.domain !== this.state.domain) return false;
        if (q) {
          const hay = `${m.term} ${(m.aliases || []).join(' ')} ${m.crisp_definition} ${m.defining_section} ${m.defining_p_id}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },

    render() {
      if (!this.root || !this.payload) return;
      const models = this._filteredModels();
      let selected = (this.payload.models || []).find((m) => m.term === this.state.selectedTerm);
      if (!selected && models.length) {
        selected = models[0];
        this.state.selectedTerm = selected.term;
      }
      const activeTrapObj = (this.payload.diagnostic_traps || []).find((t) => t.id === this.state.activeTrap);
      const diagType = this.state.diagramOverride || (selected ? selected.diagram_type : 'constellation');

      const mainSvg = selected
        ? (diagType === 'triad' ? renderTriadMatrixSVG(selected)
          : diagType === 'funnel' ? renderFilterFunnelSVG(selected)
          : renderConstellationSVG(selected))
        : '';

      this.root.innerHTML = `
        <div class="mm-diag-strip">
          <div class="mm-diag-head">
            <span class="mm-diag-title">Diagnostic Situation Matcher — Click a trap to surface ANTI-PHILOSOPHY countermeasures</span>
            ${activeTrapObj ? `<button class="mm-dom-pill active" data-clear-trap>Clear Trap Filter ×</button>` : ''}
          </div>
          <div class="mm-trap-pills">
            ${(this.payload.diagnostic_traps || []).map((tr) => `
              <button class="mm-trap-btn ${this.state.activeTrap === tr.id ? 'active' : ''}" data-trap="${esc(tr.id)}">
                ${esc(tr.label)}
              </button>
            `).join('')}
          </div>
          ${activeTrapObj ? `
            <div class="mm-trap-banner">
              <span><strong>Symptom:</strong> ${esc(activeTrapObj.symptom)}</span>
              <span style="font-family:var(--font-mono);font-size:11px;color:var(--accent-mint)">${models.length} matching models</span>
            </div>
          ` : ''}
        </div>

        <div class="mm-shell">
          <div class="mm-left">
            <input class="mm-search" type="search" id="mm-search-input" placeholder="Search 55 original models + 12 backbone pillars..." value="${esc(this.state.query)}"/>
            <div class="mm-domains">
              <button class="mm-dom-pill ${this.state.domain === 'all' ? 'active' : ''}" data-domain="all">All (${this.payload.models.length})</button>
              ${(this.payload.domains || []).map((d) => `
                <button class="mm-dom-pill ${this.state.domain === d.id ? 'active' : ''}" data-domain="${esc(d.id)}">${esc(d.label)}</button>
              `).join('')}
            </div>
            <div class="mm-list">
              ${models.length ? models.map((m) => `
                <button class="mm-card ${selected && selected.term === m.term ? 'active' : ''}" data-select-model="${esc(m.term)}">
                  <div class="mm-card-top">
                    <span class="mm-card-name">${esc(m.term)}</span>
                    <span class="mm-card-sec" style="color:${DOMAIN_COLORS[m.domain] || '#94a3b8'}">${esc(m.defining_section || 'CORE')}</span>
                  </div>
                  <div class="mm-card-def">${esc(m.crisp_definition || m.cheat_sheet_definition || m.book_role)}</div>
                  <div class="mm-card-foot">
                    <span>${esc(m.defining_p_id || '')}</span>
                    <!-- [AP_TAB7_HOOK:model_card] -->
                    ${renderModelIntelPill(m.term)}
                    <span>${m.reference_count} refs · ${(m.prerequisites || []).length} pre</span>
                  </div>
                </button>
              `).join('') : `<div style="padding:24px;text-align:center;color:var(--ink-muted)">No mental models match this filter.</div>`}
            </div>
          </div>

          <div class="mm-dossier">
            ${selected ? `
              <div class="mm-dos-head">
                <div>
                  <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;flex-wrap:wrap">
                    <span class="semantic-pill is-mint">${esc(selected.category.replace(/_/g, ' '))}</span>
                    <span class="semantic-pill is-gold">${esc(selected.defining_section || 'BOOK')}</span>
                    <span class="mono-id">${esc(selected.defining_p_id || 'N/A')}</span>
                    <span class="mono-id">${selected.reference_count} cross-book refs</span>
                    <!-- [AP_TAB7_HOOK:model_hdr_pill] -->
                    ${renderModelIntelPill(selected.term)}
                  </div>
                  <h2 class="mm-dos-title">${esc(selected.term)}</h2>
                </div>
                <div class="mm-dos-actions">
                  <button class="mm-btn gold" data-audit-prior-art="${esc(selected.term)}">⚔ Audit Prior Art (Anti-Rebrand)</button>
                  ${selected.defining_p_id ? `<button class="mm-btn gold" data-go-para="${esc(selected.defining_p_id)}">X-Ray Origin Para →</button>` : ''}
                  ${selected.defining_line_id ? `<button class="mm-btn" data-go-line="${esc(selected.defining_line_id)}">Inspect Origin Line</button>` : ''}
                  <button class="mm-btn mint" data-go-graph="${esc(selected.term)}">Concept Web</button>
                </div>
              </div>

              <p class="mm-def-block">${esc(selected.crisp_definition || selected.cheat_sheet_definition || 'No definition recorded.')}</p>
              ${selected.defining_line_text ? `<div class="mm-quote">“${esc(selected.defining_line_text)}”</div>` : ''}

              <div class="mm-svg-grid">
                <div class="mm-svg-box">
                  <div class="mm-svg-label">
                    <span>Interactive Architecture Schematic</span>
                    <span style="display:flex;gap:4px">
                      <button class="mm-dom-pill ${diagType === 'constellation' ? 'active' : ''}" data-diag="constellation">Web</button>
                      <button class="mm-dom-pill ${diagType === 'triad' ? 'active' : ''}" data-diag="triad">Triad</button>
                      <button class="mm-dom-pill ${diagType === 'funnel' ? 'active' : ''}" data-diag="funnel">Filter</button>
                    </span>
                  </div>
                  ${mainSvg}
                </div>
                <div class="mm-svg-box">
                  <div class="mm-svg-label">
                    <span>18-Chapter Manuscript Footprint</span>
                    <span style="color:#f5b942">Gold = Origin (${esc(selected.defining_section || '—')})</span>
                  </div>
                  ${renderFootprintSVG(selected, this.payload.section_order || [])}
                  ${selected.book_role ? `<div style="margin-top:8px;font-size:12px;color:var(--ink-secondary)"><strong style="color:var(--ink-primary)">Book Role:</strong> ${esc(selected.book_role)}</div>` : ''}
                </div>
              </div>

              ${selected.cheat_sheet_definition ? `
                <div class="mm-svg-box" style="border-color:rgba(52,211,153,0.28)">
                  <div class="mm-svg-label">
                    <span>Cheat Sheet Entry ${selected.cheat_sheet_p_id ? '(' + esc(selected.cheat_sheet_p_id) + ')' : '(Draft Ready)'}</span>
                    <button class="mm-dom-pill active" data-copy-cs>Copy Entry</button>
                  </div>
                  <div style="font-size:13.5px;line-height:1.55;color:var(--ink-prose)">${esc(selected.cheat_sheet_definition)}</div>
                </div>
              ` : ''}

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">
                <div>
                  <div class="mm-svg-label">Prerequisites (${(selected.prerequisites || []).length})</div>
                  <div class="mm-chip-group">
                    ${(selected.prerequisites || []).length ? selected.prerequisites.map((p) => `<button class="mm-chip" data-jump-term="${esc(p)}">← ${esc(p)}</button>`).join('') : `<span style="font-size:12px;color:var(--ink-muted)">Root foundational model</span>`}
                  </div>
                </div>
                <div>
                  <div class="mm-svg-label">Downstream Models (${(selected.downstream || []).length})</div>
                  <div class="mm-chip-group">
                    ${(selected.downstream || []).length ? selected.downstream.map((d) => `<button class="mm-chip mint" data-jump-term="${esc(d)}">${esc(d)} →</button>`).join('') : `<span style="font-size:12px;color:var(--ink-muted)">Terminal synthesis model</span>`}
                  </div>
                </div>
                <div>
                  <div class="mm-svg-label">Contrasts / Tensions (${(selected.contrasts || []).length})</div>
                  <div class="mm-chip-group">
                    ${(selected.contrasts || []).length ? selected.contrasts.map((c) => `<button class="mm-chip rose" data-jump-term="${esc(c.term)}" title="${esc(c.axis)}">⚡ ${esc(c.term)}</button>`).join('') : `<span style="font-size:12px;color:var(--ink-muted)">No direct contrast pair</span>`}
                  </div>
                </div>
              </div>

              ${(selected.appearances || []).length ? `
                <div>
                  <div class="mm-svg-label">Manuscript Appearances (${selected.appearances.length}) — Click any card to X-Ray</div>
                  <div class="mm-app-list">
                    ${selected.appearances.map((a) => `
                      <button class="mm-app-item" data-go-para="${esc(a.p_id)}">
                        <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:10.5px;margin-bottom:4px">
                          <span style="color:var(--accent-cyan)">${esc(a.p_id)}</span>
                          <span style="color:var(--ink-muted)">${esc(a.section)}</span>
                        </div>
                        <div style="font-size:12px;color:var(--ink-secondary);line-height:1.4">${esc(a.summary || 'Jump to paragraph X-Ray')}</div>
                      </button>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
            ` : `<div style="padding:40px;text-align:center;color:var(--ink-muted)">Select a Mental Model to inspect its architecture.</div>`}
          </div>
        </div>
      `;

      this._bindEvents(selected);
    },

    _bindEvents(selected) {
      const r = this.root;
      const inp = r.querySelector('#mm-search-input');
      if (inp) {
        inp.oninput = (e) => {
          this.state.query = e.target.value;
          const pos = e.target.selectionStart;
          this.render();
          const nextInp = this.root.querySelector('#mm-search-input');
          if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
        };
      }
      r.querySelectorAll('[data-trap]').forEach((b) => {
        b.onclick = () => {
          this.state.activeTrap = this.state.activeTrap === b.dataset.trap ? null : b.dataset.trap;
          this.render();
        };
      });
      const clr = r.querySelector('[data-clear-trap]');
      if (clr) clr.onclick = () => { this.state.activeTrap = null; this.render(); };
      r.querySelectorAll('[data-domain]').forEach((b) => {
        b.onclick = () => { this.state.domain = b.dataset.domain; this.render(); };
      });
      r.querySelectorAll('[data-select-model]').forEach((b) => {
        b.onclick = () => {
          this.selectModel(b.dataset.selectModel);
        };
      });
      r.querySelectorAll('[data-diag]').forEach((b) => {
        b.onclick = () => { this.state.diagramOverride = b.dataset.diag; this.render(); };
      });
      r.querySelectorAll('[data-jump-term]').forEach((b) => {
        b.onclick = () => {
          const term = b.dataset.jumpTerm;
          const match = (this.payload.models || []).find((m) => m.term.toLowerCase() === term.toLowerCase());
          if (match) {
            this.selectModel(match.term);
          } else if (global.StudioBus) {
            global.StudioBus.goGraphConcept(term);
          }
        };
      });
      r.querySelectorAll('[data-go-para]').forEach((b) => {
        b.onclick = () => global.StudioBus && global.StudioBus.goPara(b.dataset.goPara);
      });
      r.querySelectorAll('[data-go-line]').forEach((b) => {
        b.onclick = () => global.StudioBus && global.StudioBus.goLine(b.dataset.goLine);
      });
      r.querySelectorAll('[data-go-graph]').forEach((b) => {
        b.onclick = () => global.StudioBus && global.StudioBus.goGraphConcept(b.dataset.goGraph);
      });
      /* [AP_TAB7_HOOK:model_handler] */
      r.querySelectorAll('[data-audit-prior-art]').forEach((b) => {
        b.onclick = () => {
          if (!selected || !global.StudioBus || typeof global.StudioBus.emit !== 'function') return;
          global.StudioBus.emit('intel:queueMission', {
            mission_type: 'PRIOR_ART_REBRAND',
            target_type: 'MODEL',
            model_term: selected.term,
            section: selected.defining_section || null,
            p_id: selected.defining_p_id || null,
            excerpt: String(selected.crisp_definition || selected.cheat_sheet_definition || '').slice(0, 600)
          });
        };
      });
      const copyCs = r.querySelector('[data-copy-cs]');
      if (copyCs && selected && selected.cheat_sheet_definition) {
        copyCs.onclick = async () => {
          const txt = `${selected.term}: ${selected.cheat_sheet_definition}`;
          try { await navigator.clipboard.writeText(txt); } catch {}
          if (global.StudioBus) global.StudioBus.toast(`Copied Cheat Sheet entry for ${selected.term}`, 'mint');
        };
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
