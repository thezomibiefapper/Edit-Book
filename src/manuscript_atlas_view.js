/**
 * ANTI-PHILOSOPHY v28 — Tab 5 (Manuscript Reader) & Tab 6 (Editorial Atlas & Study Dojo)
 * Zero alert()/confirm()/prompt(). Hooks seamlessly into window.StudioBus.
 */
(function (global) {
  'use strict';

  const SECTION_ORDER = [
    'AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06', 'CH07',
    'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14', 'EPILOGUE', 'CHEAT'
  ];

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function safeReadLS(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
  }
  function safeWriteLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function ensureStyles() {
    if (document.getElementById('mr-ad-styles')) return;
    const style = document.createElement('style');
    style.id = 'mr-ad-styles';
    style.textContent = `
      .mr-shell { display: grid; grid-template-columns: 264px minmax(0, 1fr); gap: 16px; min-height: calc(100vh - 120px); }
      .mr-shell.is-focus { grid-template-columns: minmax(0, 1fr); }
      .mr-shell.is-focus .mr-rail { display: none; }
      @media (max-width: 960px) { .mr-shell { grid-template-columns: 1fr; } }
      .mr-rail {
        background: var(--bg-panel); border: 1px solid var(--border-hairline); border-radius: 14px;
        padding: 12px 10px; max-height: calc(100vh - 110px); overflow-y: auto; position: sticky; top: 72px;
      }
      .mr-sec-btn {
        width: 100%; text-align: left; background: transparent; border: 1px solid transparent;
        border-radius: 9px; padding: 8px 10px; margin-bottom: 4px; color: var(--ink-primary); cursor: pointer; transition: all 140ms ease;
      }
      .mr-sec-btn:hover { background: rgba(255,255,255,0.035); }
      .mr-sec-btn.active { background: rgba(56, 189, 248, 0.12); border-color: rgba(56, 189, 248, 0.35); }
      .mr-main { background: var(--bg-panel); border: 1px solid var(--border-hairline); border-radius: 16px; overflow: hidden; }
      .mr-toolbar {
        position: sticky; top: 0; z-index: 15; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
        gap: 10px; padding: 11px 20px; background: rgba(15, 17, 23, 0.92); backdrop-filter: blur(10px); border-bottom: 1px solid var(--border-hairline);
      }
      .mr-btn {
        appearance: none; background: var(--bg-card); color: var(--ink-primary); border: 1px solid var(--border-subtle);
        border-radius: 7px; padding: 5px 10px; font-size: 12px; cursor: pointer;
      }
      .mr-btn:hover { border-color: var(--accent-cyan); }
      .mr-btn.active { background: rgba(245, 185, 66, 0.16); border-color: var(--accent-gold); color: var(--accent-gold); }
      .mr-column {
        max-width: 72ch; margin: 0 auto; padding: 28px 28px 110px 108px;
        font-family: var(--font-serif); font-size: var(--mr-font-size, 18.5px); line-height: 1.76; color: var(--ink-prose);
      }
      @media (max-width: 760px) { .mr-column { padding: 20px 16px 80px 16px; } .mr-gutter { position: static !important; flex-direction: row !important; width: auto !important; margin-bottom: 6px; } }
      .mr-telemetry {
        font-family: var(--font-sans); background: var(--bg-card); border: 1px solid var(--border-hairline);
        border-radius: 13px; padding: 16px 18px; margin-bottom: 30px;
      }
      .mr-para { position: relative; margin: 0 0 1.25em; padding: 5px 10px; border-radius: 8px; transition: background 140ms ease; }
      .mr-para:hover { background: rgba(255,255,255,0.03); }
      .mr-para.is-highlight { background: rgba(245, 185, 66, 0.14); box-shadow: 0 0 0 1px rgba(245, 185, 66, 0.45); }
      .mr-para.is-heading { font-family: var(--font-sans); font-weight: 700; font-size: 1.15em; margin-top: 1.8em; line-height: 1.3; color: #fff; }
      .mr-gutter {
        position: absolute; left: -98px; top: 6px; width: 88px; display: flex; flex-direction: column;
        align-items: flex-end; gap: 3px; font-family: var(--font-mono); font-size: 10px; color: var(--ink-muted); user-select: none;
      }
      .mr-actions {
        position: absolute; right: 8px; top: -18px; z-index: 6; display: none; gap: 4px; padding: 3px;
        background: var(--bg-card-active); border: 1px solid var(--border-strong); border-radius: 8px;
        box-shadow: 0 8px 22px rgba(0,0,0,0.45); font-family: var(--font-sans);
      }
      .mr-para:hover .mr-actions, .mr-para:focus-within .mr-actions { display: flex; }
      .mr-act-btn { background: transparent; color: var(--ink-primary); border: 0; border-radius: 5px; padding: 3px 8px; font-size: 11px; cursor: pointer; }
      .mr-act-btn:hover { background: rgba(56, 189, 248, 0.18); color: var(--accent-cyan); }
      .mr-term { color: #f5d384; border-bottom: 1px dotted rgba(245, 185, 66, 0.7); cursor: pointer; }
      .mr-term:hover { background: rgba(245, 185, 66, 0.16); border-radius: 3px; }
      .mr-shell.no-xray .mr-term { color: inherit; border-bottom-color: transparent; background: transparent; cursor: inherit; }

      /* Tab 6: Atlas & Dojo */
      .ad-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
      .ad-pill {
        appearance: none; padding: 8px 15px; border-radius: 999px; border: 1px solid var(--border-subtle);
        background: var(--bg-card); color: var(--ink-secondary); font-size: 12.5px; font-weight: 600; cursor: pointer;
      }
      .ad-pill.active { background: rgba(56, 189, 248, 0.16); border-color: var(--accent-cyan); color: #fff; }
      .ad-grid-2 { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.65fr); gap: 16px; align-items: start; }
      @media (max-width: 1020px) { .ad-grid-2 { grid-template-columns: 1fr; } }
      .ad-card { background: var(--bg-panel); border: 1px solid var(--border-hairline); border-radius: 14px; padding: 16px 18px; }
      .ad-hm-table { border-collapse: separate; border-spacing: 2px; font-family: var(--font-mono); font-size: 10px; }
      .ad-hm-table th { color: var(--ink-muted); padding: 3px 4px; text-align: center; }
      .ad-hm-cell {
        width: 28px; height: 24px; text-align: center; border-radius: 4px; cursor: pointer;
        color: rgba(255,255,255,0.9); border: 1px solid transparent; transition: transform 80ms ease;
      }
      .ad-hm-cell:hover { border-color: #fff; transform: scale(1.1); }
      .ad-hm-cell.selected { border-color: var(--accent-gold); box-shadow: 0 0 0 1px var(--accent-gold); }
      .ad-triage-item { background: var(--bg-card); border: 1px solid var(--border-hairline); border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
      .ad-dec-btn {
        padding: 5px 11px; border-radius: 7px; border: 1px solid var(--border-subtle); background: var(--bg-panel);
        color: var(--ink-secondary); font-size: 11px; font-weight: 700; cursor: pointer;
      }
      .ad-dec-btn.active-APPROVE { background: rgba(52,211,153,0.18); border-color: var(--accent-mint); color: var(--accent-mint); }
      .ad-dec-btn.active-HOLD { background: rgba(245,185,66,0.18); border-color: var(--accent-gold); color: var(--accent-gold); }
      .ad-dec-btn.active-REJECT { background: rgba(251,113,133,0.18); border-color: var(--accent-rose); color: var(--accent-rose); }
      .dojo-stage { perspective: 1200px; max-width: 700px; margin: 16px auto; }
      .dojo-card {
        position: relative; width: 100%; min-height: 310px; transform-style: preserve-3d;
        transition: transform 520ms cubic-bezier(.22,.61,.36,1); cursor: pointer;
      }
      .dojo-card.flipped { transform: rotateY(180deg); }
      .dojo-face {
        position: absolute; inset: 0; backface-visibility: hidden; -webkit-backface-visibility: hidden;
        border-radius: 16px; border: 1px solid var(--border-subtle); background: var(--bg-card);
        padding: 28px; display: flex; flex-direction: column; justify-content: space-between;
      }
      .dojo-back { transform: rotateY(180deg); background: linear-gradient(155deg, #171c2b, #0f1117); border-color: rgba(245,185,66,0.45); }
    `;
    document.head.appendChild(style);
  }

  function buildLexiconMatcher(lexicon) {
    const map = new Map();
    const terms = [];
    for (const item of lexicon || []) {
      const cands = [item.term, ...(item.aliases || [])].filter((t) => typeof t === 'string' && t.trim().length >= 4);
      for (const c of cands) {
        const k = c.trim().toLowerCase();
        if (!map.has(k)) { map.set(k, item); terms.push(c.trim()); }
      }
    }
    terms.sort((a, b) => b.length - a.length);
    const escaped = terms.slice(0, 260).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = escaped.length ? new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi') : null;
    return { map, regex };
  }

  function highlightText(rawText, matcher, enabled) {
    const safe = esc(rawText);
    if (!enabled || !matcher.regex) return safe;
    return safe.replace(matcher.regex, (m) => {
      const entry = matcher.map.get(m.toLowerCase());
      return entry ? `<span class="mr-term" data-term="${esc(entry.term)}">${m}</span>` : m;
    });
  }

  window.ManuscriptView = {
    root: null,
    data: null,
    sections: [],
    bySection: new Map(),
    matcher: { map: new Map(), regex: null },
    state: { section: 'CH10', fontSize: 18.5, focusMode: false, xrayHighlights: true, activePid: null },

    mount(container, bookGraph) {
      ensureStyles();
      this.root = typeof container === 'string' ? document.querySelector(container) : container;
      this.data = bookGraph || { paragraphs: [], lexicon: [], edges: [] };
      this.matcher = buildLexiconMatcher(this.data.lexicon);
      this._index();
      this.render();
    },

    _index() {
      this.bySection.clear();
      const meta = new Map();
      for (const p of this.data.paragraphs || []) {
        const sid = p.section || 'AN';
        if (!this.bySection.has(sid)) {
          this.bySection.set(sid, []);
          meta.set(sid, { id: sid, title: p.section_title || sid, words: 0, paras: 0, locked: 0 });
        }
        this.bySection.get(sid).push(p);
        const m = meta.get(sid);
        m.words += Number(p.word_count || 0);
        m.paras += 1;
        if (p.voice_protected) m.locked += 1;
      }
      this.sections = [...meta.values()].sort((a, b) => SECTION_ORDER.indexOf(a.id) - SECTION_ORDER.indexOf(b.id));
    },

    jumpTo(section, pid) {
      const targetSec = section || (this.data.paragraphs.find((p) => p.p_id === pid) || {}).section;
      if (targetSec && this.bySection.has(targetSec)) {
        this.state.section = targetSec;
        this.state.activePid = pid || null;
        this.render();
        if (pid) {
          requestAnimationFrame(() => {
            const el = this.root && this.root.querySelector(`[data-pid="${CSS.escape(pid)}"]`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }
      }
    },

    render() {
      if (!this.root) return;
      const s = this.state;
      const paras = this.bySection.get(s.section) || [];
      const secMeta = this.sections.find((x) => x.id === s.section) || { id: s.section, title: s.section, words: 0, locked: 0 };
      const lockedPct = paras.length ? Math.round((secMeta.locked / paras.length) * 100) : 0;
      const topSpine = [...paras].sort((a, b) => (b.composite_score || 0) - (a.composite_score || 0)).slice(0, 5);

      this.root.innerHTML = `
        <div class="mr-shell ${s.focusMode ? 'is-focus' : ''} ${s.xrayHighlights ? '' : 'no-xray'}" style="--mr-font-size:${s.fontSize}px">
          <aside class="mr-rail">
            <div style="display:flex;justify-content:space-between;padding:4px 8px 10px;font-family:var(--font-mono);font-size:10.5px;color:var(--ink-muted);text-transform:uppercase">
              <span>18 Sections</span><span>111,199 w</span>
            </div>
            ${this.sections.map((sec) => `
              <button class="mr-sec-btn ${sec.id === s.section ? 'active' : ''}" data-sec="${esc(sec.id)}">
                <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px">
                  <span style="color:var(--accent-cyan);font-weight:700">${esc(sec.id)}</span>
                  ${sec.locked > 0 ? `<span style="color:var(--accent-gold)">🔒 ${sec.locked}</span>` : ''}
                </div>
                <div style="font-size:12px;margin-top:2px;color:var(--ink-prose);line-height:1.3">${esc(sec.title)}</div>
                <div style="font-size:10.5px;color:var(--ink-muted);margin-top:3px">${sec.words.toLocaleString()} w · ${sec.paras} ¶</div>
              </button>
            `).join('')}
          </aside>

          <main class="mr-main">
            <div class="mr-toolbar">
              <div style="display:flex;gap:8px;align-items:center">
                <button class="mr-btn" data-toggle-focus>${s.focusMode ? 'Show Outline' : 'Focus Mode'}</button>
                <button class="mr-btn ${s.xrayHighlights ? 'active' : ''}" data-toggle-xray>Concept Highlights: ${s.xrayHighlights ? 'ON' : 'OFF'}</button>
              </div>
              <div style="display:flex;gap:6px;align-items:center">
                <button class="mr-btn" data-font="-1">A-</button>
                <span style="font-family:var(--font-mono);font-size:11px;color:var(--ink-muted)">${s.fontSize}px</span>
                <button class="mr-btn" data-font="1">A+</button>
              </div>
            </div>
            <article class="mr-column">
              <header class="mr-telemetry">
                <div style="font-family:var(--font-mono);font-size:11px;color:var(--accent-gold);margin-bottom:4px">${esc(secMeta.id)} · ~${Math.max(1, Math.round(secMeta.words / 238))} MIN READ · ${lockedPct}% VOICE-LOCKED</div>
                <h2 style="margin:0 0 10px;font-family:var(--font-serif);font-size:24px;font-weight:500">${esc(secMeta.title)}</h2>
                <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:11px">
                  <span style="color:var(--ink-muted)">Top Spine:</span>
                  ${topSpine.map((p) => `<button class="mr-btn" style="font-family:var(--font-mono);font-size:10.5px" data-xray="${esc(p.p_id)}">${esc(p.p_id)} (Rk ${p.load_bearing_rank})</button>`).join('')}
                </div>
              </header>
              ${paras.map((p) => {
                const text = (p.lines || []).map((l) => l.text).join(' ');
                const klCount = (p.key_lines || []).length;
                return `
                  <div class="mr-para ${p.is_heading ? 'is-heading' : ''} ${s.activePid === p.p_id ? 'is-highlight' : ''}" data-pid="${esc(p.p_id)}">
                    <div class="mr-gutter">
                      <span>${esc(p.p_id.split('-')[0])}</span>
                      <span style="display:flex;gap:3px">
                        <span style="color:var(--accent-cyan)">R${p.load_bearing_rank}</span>
                        ${p.voice_protected ? `<span style="color:var(--accent-gold)">🔒</span>` : ''}
                        ${klCount ? `<span style="color:var(--accent-mint)">${klCount}✦</span>` : ''}
                      </span>
                    </div>
                    <div class="mr-actions">
                      <button class="mr-act-btn" data-queue-cmd="${esc(p.p_id)}" style="color:var(--accent-gold);font-weight:600">+ Queue Cmd</button>
                      <button class="mr-act-btn" data-xray="${esc(p.p_id)}">X-Ray Para</button>
                      <button class="mr-act-btn" data-lines="${esc(p.p_id)}">Lines (${(p.lines || []).length})</button>
                      <button class="mr-act-btn" data-graph="${esc(p.p_id)}">Graph</button>
                    </div>
                    <div>${highlightText(text, this.matcher, s.xrayHighlights)}</div>
                  </div>
                `;
              }).join('')}
            </article>
          </main>
        </div>
      `;

      const r = this.root;
      r.querySelectorAll('[data-sec]').forEach((b) => { b.onclick = () => { this.state.section = b.dataset.sec; this.state.activePid = null; this.render(); }; });
      const fb = r.querySelector('[data-toggle-focus]'); if (fb) fb.onclick = () => { this.state.focusMode = !this.state.focusMode; this.render(); };
      const xb = r.querySelector('[data-toggle-xray]'); if (xb) xb.onclick = () => { this.state.xrayHighlights = !this.state.xrayHighlights; this.render(); };
      r.querySelectorAll('[data-font]').forEach((b) => { b.onclick = () => { this.state.fontSize = Math.min(24, Math.max(14, this.state.fontSize + Number(b.dataset.font))); this.render(); }; });
      r.querySelectorAll('[data-xray]').forEach((b) => { b.onclick = () => global.StudioBus && global.StudioBus.goPara(b.dataset.xray); });
      r.querySelectorAll('[data-lines]').forEach((b) => {
        b.onclick = () => {
          const p = (this.data.paragraphs || []).find((x) => x.p_id === b.dataset.lines);
          const lid = p && p.key_lines && p.key_lines[0] ? p.key_lines[0].line_id : (p && p.lines && p.lines[0] ? p.lines[0].line_id : null);
          if (global.StudioBus && lid) global.StudioBus.goLine(lid);
        };
      });
      r.querySelectorAll('[data-graph]').forEach((b) => { b.onclick = () => global.StudioBus && global.StudioBus.goGraph(b.dataset.graph); });
      r.querySelectorAll('[data-queue-cmd]').forEach((b) => {
        b.onclick = (e) => {
          e.stopPropagation();
          const pid = b.dataset.queueCmd;
          this.state.activePid = pid;
          if (global.StudioBus) global.StudioBus.emit('para:select', { p_id: pid, source: 'manuscript' });
          if (global.CommandDock && typeof global.CommandDock.focusInput === 'function') global.CommandDock.focusInput();
        };
      });
      r.querySelectorAll('.mr-para[data-pid]').forEach((el) => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('button') || e.target.closest('[data-term]')) return;
          const pid = el.dataset.pid;
          this.state.activePid = pid;
          r.querySelectorAll('.mr-para.is-highlight').forEach((n) => n.classList.remove('is-highlight'));
          el.classList.add('is-highlight');
          if (global.StudioBus) global.StudioBus.emit('para:select', { p_id: pid, source: 'manuscript' });
        });
      });
      r.querySelectorAll('[data-term]').forEach((el) => { el.onclick = () => global.StudioBus && global.StudioBus.goModel(el.dataset.term); });
    }
  };

  window.AtlasDojoView = {
    root: null,
    data: null,
    state: {
      subtab: 'heatmap',
      selectedCell: null,
      triage: safeReadLS('ap_v28_triage_v2', {}),
      stance: 'ALL',
      thinkerQ: '',
      trackDone: safeReadLS('ap_v28_tracks_v2', {}),
      dojoCat: 'ALL',
      dojoIdx: 0,
      dojoFlipped: false,
      dojoMastered: safeReadLS('ap_v28_dojo_v2', {})
    },

    mount(container, bundle) {
      ensureStyles();
      this.root = typeof container === 'string' ? document.querySelector(container) : container;
      this.data = bundle;
      this._buildMatrix();
      this.render();
      if (!this._kbdBound) {
        this._kbdBound = true;
        window.addEventListener('keydown', (e) => {
          if (this.state.subtab !== 'dojo') return;
          const sec = document.getElementById('tab-atlas');
          if (!sec || !sec.classList.contains('is-active')) return;
          if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
          if (e.code === 'Space') { e.preventDefault(); this.state.dojoFlipped = !this.state.dojoFlipped; this.render(); }
          else if (e.key === 'ArrowRight') { this._stepDojo(1); }
          else if (e.key === 'ArrowLeft') { this._stepDojo(-1); }
        });
      }
    },

    _buildMatrix() {
      const pMap = new Map((this.data.bookGraph.paragraphs || []).map((p) => [p.p_id, p]));
      const cells = new Map();
      let maxCount = 1;
      for (const e of this.data.bookGraph.edges || []) {
        const sP = pMap.get(e.source);
        const tP = pMap.get(e.target);
        if (!sP || !tP) continue;
        const key = `${sP.section}->${tP.section}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push({ source: e.source, target: e.target, concept: e.concept || '', type: e.type || 'depends_on' });
        if (cells.get(key).length > maxCount) maxCount = cells.get(key).length;
      }
      this.matrix = { cells, maxCount };
    },

    _dojoDeck() {
      const all = this.data.ankiCards || [];
      return this.state.dojoCat === 'ALL' ? all : all.filter((c) => c.cat === this.state.dojoCat);
    },

    _stepDojo(delta) {
      const deck = this._dojoDeck();
      if (!deck.length) return;
      this.state.dojoIdx = (this.state.dojoIdx + delta + deck.length) % deck.length;
      this.state.dojoFlipped = false;
      this.render();
    },

    render() {
      if (!this.root || !this.data) return;
      const st = this.state;
      let body = '';
      if (st.subtab === 'heatmap') body = this._renderHeatmap();
      else if (st.subtab === 'triage') body = this._renderTriage();
      else if (st.subtab === 'thinkers') body = this._renderThinkers();
      else body = this._renderDojo();

      this.root.innerHTML = `
        <div class="ad-pills">
          <button class="ad-pill ${st.subtab === 'heatmap' ? 'active' : ''}" data-sub="heatmap">18×18 Dependency Heatmap</button>
          <button class="ad-pill ${st.subtab === 'triage' ? 'active' : ''}" data-sub="triage">v29 Seam Triage (${(this.data.triage || []).length})</button>
          <button class="ad-pill ${st.subtab === 'thinkers' ? 'active' : ''}" data-sub="thinkers">122 Thinkers &amp; 3 Tracks</button>
          <button class="ad-pill ${st.subtab === 'dojo' ? 'active' : ''}" data-sub="dojo">108-Pillar 3D Flashcard Dojo</button>
        </div>
        ${body}
      `;
      this._bind();
    },

    _renderHeatmap() {
      const sel = this.state.selectedCell;
      const selEdges = sel ? (this.matrix.cells.get(sel) || []) : [];
      return `
        <div class="ad-grid-2">
          <div class="ad-card" style="overflow-x:auto">
            <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:10px">Rows = Source Chapter (depends on) · Columns = Target Chapter (prerequisite). Click any cell to inspect edges.</div>
            <table class="ad-hm-table">
              <thead><tr><th></th>${SECTION_ORDER.map((s) => `<th>${esc(s.replace('EPILOGUE','EPI').replace('INTRO','INT').replace('CHEAT','CS'))}</th>`).join('')}</tr></thead>
              <tbody>
                ${SECTION_ORDER.map((r) => `
                  <tr>
                    <th>${esc(r.replace('EPILOGUE','EPI').replace('INTRO','INT').replace('CHEAT','CS'))}</th>
                    ${SECTION_ORDER.map((c) => {
                      const k = `${r}->${c}`;
                      const cnt = (this.matrix.cells.get(k) || []).length;
                      const alpha = cnt ? (0.16 + 0.78 * (Math.log1p(cnt) / Math.log1p(this.matrix.maxCount))) : 0.03;
                      const bg = cnt ? `rgba(56, 189, 248, ${alpha.toFixed(2)})` : 'rgba(255,255,255,0.025)';
                      return `<td class="ad-hm-cell ${sel === k ? 'selected' : ''}" style="background:${bg}" data-cell="${esc(k)}" title="${esc(r)} → ${esc(c)}: ${cnt} edges">${cnt || ''}</td>`;
                    }).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="ad-card">
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--accent-gold);margin-bottom:8px">
              ${sel ? `CELL ${esc(sel)} (${selEdges.length} EDGES)` : 'SELECT A MATRIX CELL'}
            </div>
            <div style="max-height:520px;overflow-y:auto;display:flex;flex-direction:column;gap:7px">
              ${selEdges.length ? selEdges.map((e) => `
                <div style="background:var(--bg-card);border:1px solid var(--border-hairline);border-radius:8px;padding:8px 10px;font-size:12px">
                  <div style="display:flex;gap:6px;align-items:center;font-family:var(--font-mono);font-size:11px">
                    <button class="mr-btn" data-xray="${esc(e.source)}">${esc(e.source)}</button>
                    <span style="color:var(--ink-muted)">→</span>
                    <button class="mr-btn" data-xray="${esc(e.target)}">${esc(e.target)}</button>
                  </div>
                  ${e.concept ? `<div style="margin-top:5px;color:var(--accent-mint);font-size:11.5px">${esc(e.concept)}</div>` : ''}
                </div>
              `).join('') : `<div style="color:var(--ink-muted);font-size:12.5px">Click any non-empty cell in the 18×18 grid to inspect exact cross-chapter dependencies.</div>`}
            </div>
          </div>
        </div>
      `;
    },

    _renderTriage() {
      const items = this.data.triage || [];
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px">
          <div style="font-size:13px;color:var(--ink-secondary)">Decisions persist automatically in your browser. Export as JSON for v29 execution.</div>
          <button class="mr-btn active" data-export-triage>Export Triage JSON</button>
        </div>
        ${items.map((it) => {
          const cur = this.state.triage[it.id] || '';
          return `
            <div class="ad-triage-item">
              <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
                <div>
                  <span class="semantic-pill is-gold">${esc(it.kind)}</span>
                  <strong style="margin-left:8px;font-size:14.5px;color:var(--ink-prose)">${esc(it.id)}: ${esc(it.title)}</strong>
                </div>
                <div style="display:flex;gap:6px">
                  ${(it.pids || []).map((pid) => `<button class="mr-btn" style="font-family:var(--font-mono);font-size:10.5px" data-xray="${esc(pid)}">${esc(pid)}</button>`).join('')}
                </div>
              </div>
              <p style="font-size:13px;color:var(--ink-secondary);margin:8px 0 10px;line-height:1.5">${esc(it.diag)}</p>
              <div style="display:flex;gap:7px">
                ${['APPROVE', 'HOLD', 'REJECT'].map((d) => `
                  <button class="ad-dec-btn ${cur === d ? 'active-' + d : ''}" data-triage-id="${esc(it.id)}" data-triage-val="${d}">${d}</button>
                `).join('')}
              </div>
            </div>
          `;
        }).join('')}
      `;
    },

    _renderThinkers() {
      const q = this.state.thinkerQ.toLowerCase();
      const filtered = (this.data.thinkers || []).filter((t) => {
        if (this.state.stance !== 'ALL' && t.st !== this.state.stance) return false;
        if (q && !`${t.n} ${t.d} ${t.st}`.toLowerCase().includes(q)) return false;
        return true;
      });
      const maxM = Math.max(1, ...((this.data.thinkers || []).map((t) => t.m || 1)));
      return `
        <div class="ad-grid-2">
          <div class="ad-card">
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
              <input class="mm-search" style="flex:1;min-width:180px" id="ad-thinker-q" placeholder="Filter 122 thinkers..." value="${esc(this.state.thinkerQ)}"/>
              ${['ALL', 'Synthesized', 'Adopted', 'Critiqued', 'Referenced'].map((s) => `
                <button class="mr-btn ${this.state.stance === s ? 'active' : ''}" data-stance="${s}">${s}</button>
              `).join('')}
            </div>
            <div style="max-height:560px;overflow-y:auto;display:flex;flex-direction:column;gap:8px">
              ${filtered.map((t) => `
                <div style="background:var(--bg-card);border:1px solid var(--border-hairline);border-radius:9px;padding:10px 12px">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <strong style="color:var(--ink-prose)">${esc(t.n)}</strong>
                    <span class="mono-id">${esc(t.st)} · ${t.m} mentions</span>
                  </div>
                  <div style="height:5px;background:rgba(255,255,255,0.06);border-radius:3px;margin:7px 0;overflow:hidden">
                    <div style="height:100%;width:${Math.round((t.m / maxM) * 100)}%;background:var(--accent-cyan)"></div>
                  </div>
                  <div style="display:flex;flex-wrap:wrap;gap:4px">
                    ${(t.pids || []).slice(0, 6).map((pid) => `<button class="mr-btn" style="font-family:var(--font-mono);font-size:10px;padding:2px 6px" data-xray="${esc(pid)}">${esc(pid)}</button>`).join('')}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="ad-card">
            <div style="font-family:var(--font-mono);font-size:11px;color:var(--accent-gold);margin-bottom:10px">3 CURATED READING TRACKS</div>
            ${(this.data.tracks || []).map((tr) => {
              const doneCnt = (tr.stops || []).filter((st) => this.state.trackDone[tr.id + ':' + st.pid]).length;
              return `
                <div style="background:var(--bg-card);border:1px solid var(--border-hairline);border-radius:10px;padding:12px;margin-bottom:12px">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <strong style="font-size:13.5px;color:var(--ink-prose)">${esc(tr.name)}</strong>
                    <span class="mono-id">${doneCnt}/${(tr.stops || []).length}</span>
                  </div>
                  <div style="font-size:12px;color:var(--ink-secondary);margin:4px 0 8px">${esc(tr.desc)}</div>
                  <div style="max-height:175px;overflow-y:auto;display:flex;flex-direction:column;gap:5px">
                    ${(tr.stops || []).map((st) => {
                      const k = tr.id + ':' + st.pid;
                      const chk = !!this.state.trackDone[k];
                      return `
                        <div style="display:flex;align-items:flex-start;gap:7px;font-size:12px">
                          <input type="checkbox" ${chk ? 'checked' : ''} data-track-key="${esc(k)}" style="margin-top:3px"/>
                          <button class="mr-btn" style="font-family:var(--font-mono);font-size:10px;padding:1px 5px" data-xray="${esc(st.pid)}">${esc(st.pid)}</button>
                          <span style="color:${chk ? 'var(--ink-muted)' : 'var(--ink-secondary)'};text-decoration:${chk ? 'line-through' : 'none'}">${esc(st.why)}</span>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    },

    _renderDojo() {
      const deck = this._dojoDeck();
      const card = deck[this.state.dojoIdx] || deck[0];
      const cats = ['ALL', ...new Set((this.data.ankiCards || []).map((c) => c.cat))];
      const masteredCount = Object.values(this.state.dojoMastered).filter(Boolean).length;
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${cats.map((c) => `<button class="mr-btn ${this.state.dojoCat === c ? 'active' : ''}" data-dojo-cat="${esc(c)}">${esc(c.replace(/_/g, ' '))}</button>`).join('')}
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <span class="mono-id">Mastered: ${masteredCount} / ${(this.data.ankiCards || []).length}</span>
            <button class="mr-btn active" data-download-anki>Download Anki CSV</button>
          </div>
        </div>
        ${card ? `
          <div class="dojo-stage">
            <div class="dojo-card ${this.state.dojoFlipped ? 'flipped' : ''}" data-flip-card>
              <div class="dojo-face">
                <div style="display:flex;justify-content:space-between;font-family:var(--font-mono);font-size:11px;color:var(--ink-muted)">
                  <span>CARD ${this.state.dojoIdx + 1} / ${deck.length} · ${esc(card.cat)}</span>
                  <span>SPACE TO FLIP</span>
                </div>
                <div style="text-align:center;font-family:var(--font-serif);font-size:30px;color:var(--ink-prose)">${esc(card.front)}</div>
                <div style="text-align:center;font-family:var(--font-mono);font-size:11px;color:var(--accent-gold)">${esc(card.pid)}</div>
              </div>
              <div class="dojo-face dojo-back">
                <div style="font-family:var(--font-mono);font-size:11px;color:var(--accent-gold)">DEFINITION &amp; ANCHOR</div>
                <div style="font-family:var(--font-serif);font-size:18px;line-height:1.6;color:var(--ink-prose)">${esc(card.back)}</div>
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <button class="mr-btn" data-xray="${esc(card.pid)}">X-Ray ${esc(card.pid)}</button>
                  <button class="mr-btn ${this.state.dojoMastered[card.front] ? 'active' : ''}" data-master="${esc(card.front)}">
                    ${this.state.dojoMastered[card.front] ? '✓ Mastered' : 'Mark Mastered'}
                  </button>
                </div>
              </div>
            </div>
            <div style="display:flex;justify-content:center;gap:12px;margin-top:16px">
              <button class="mr-btn" data-dojo-step="-1">← Previous</button>
              <button class="mr-btn active" data-flip-btn>Flip Card (Space)</button>
              <button class="mr-btn" data-dojo-step="1">Next →</button>
            </div>
          </div>
        ` : `<div style="padding:30px;text-align:center;color:var(--ink-muted)">No cards in this category.</div>`}
      `;
    },

    _bind() {
      const r = this.root;
      r.querySelectorAll('[data-sub]').forEach((b) => { b.onclick = () => { this.state.subtab = b.dataset.sub; this.render(); }; });
      r.querySelectorAll('[data-cell]').forEach((td) => { td.onclick = () => { this.state.selectedCell = td.dataset.cell; this.render(); }; });
      r.querySelectorAll('[data-xray]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); global.StudioBus && global.StudioBus.goPara(b.dataset.xray); }; });
      r.querySelectorAll('[data-triage-id]').forEach((b) => {
        b.onclick = () => {
          this.state.triage[b.dataset.triageId] = b.dataset.triageVal;
          safeWriteLS('ap_v28_triage_v2', this.state.triage);
          this.render();
        };
      });
      const exp = r.querySelector('[data-export-triage]');
      if (exp) {
        exp.onclick = () => {
          const blob = new Blob([JSON.stringify(this.state.triage, null, 2)], { type: 'application/json' });
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'v29_triage_decisions.json'; a.click();
          if (global.StudioBus) global.StudioBus.toast('Exported v29_triage_decisions.json', 'mint');
        };
      }
      const tq = r.querySelector('#ad-thinker-q');
      if (tq) {
        tq.oninput = (e) => {
          this.state.thinkerQ = e.target.value;
          const pos = e.target.selectionStart;
          this.render();
          const n = this.root.querySelector('#ad-thinker-q');
          if (n) { n.focus(); n.setSelectionRange(pos, pos); }
        };
      }
      r.querySelectorAll('[data-stance]').forEach((b) => { b.onclick = () => { this.state.stance = b.dataset.stance; this.render(); }; });
      r.querySelectorAll('[data-track-key]').forEach((cb) => {
        cb.onchange = () => {
          this.state.trackDone[cb.dataset.trackKey] = cb.checked;
          safeWriteLS('ap_v28_tracks_v2', this.state.trackDone);
          this.render();
        };
      });
      r.querySelectorAll('[data-dojo-cat]').forEach((b) => { b.onclick = () => { this.state.dojoCat = b.dataset.dojoCat; this.state.dojoIdx = 0; this.state.dojoFlipped = false; this.render(); }; });
      r.querySelectorAll('[data-dojo-step]').forEach((b) => { b.onclick = () => this._stepDojo(Number(b.dataset.dojoStep)); });
      const fc = r.querySelector('[data-flip-card]'); if (fc) fc.onclick = () => { this.state.dojoFlipped = !this.state.dojoFlipped; this.render(); };
      const fb = r.querySelector('[data-flip-btn]'); if (fb) fb.onclick = () => { this.state.dojoFlipped = !this.state.dojoFlipped; this.render(); };
      const ms = r.querySelector('[data-master]');
      if (ms) {
        ms.onclick = (e) => {
          e.stopPropagation();
          const k = ms.dataset.master;
          this.state.dojoMastered[k] = !this.state.dojoMastered[k];
          safeWriteLS('ap_v28_dojo_v2', this.state.dojoMastered);
          this.render();
        };
      }
      const dl = r.querySelector('[data-download-anki]');
      if (dl) {
        dl.onclick = () => {
          const rows = [['Front', 'Back', 'Tags', 'Origin_Hash']];
          for (const c of this.data.ankiCards || []) {
            rows.push([c.front, c.back, `anti-philosophy ${c.cat}`, c.pid]);
          }
          const csv = rows.map((r) => r.map((x) => `"${String(x || '').replace(/"/g, '""')}"`).join(',')).join('\n');
          const blob = new Blob([csv], { type: 'text/csv' });
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ANTI-PHILOSOPHY_108_Pillars_Anki.csv'; a.click();
          if (global.StudioBus) global.StudioBus.toast('Downloaded 108-Pillar Anki CSV', 'mint');
        };
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
