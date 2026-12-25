(function (global) {
  'use strict';

  /**
   * ANTI-PHILOSOPHY v28 — Neural Graph Engine (window.GraphEngine)
   * Zero-dependency HTML5 Canvas graph engine with 3 interactive modes:
   *   - 'force' : Spatial-grid Force-Directed Physics Graph
   *   - 'ego'   : Radial Ego-Network Lens (Upstream left / Downstream right)
   *   - 'lanes' : 18-Section Chapter Constellation Swimlanes
   *
   * Direction semantics:
   *   DATA.edges: { s, t, ty: 'd'|'f', c } where s -> t means s depends on t (or foreshadows).
   *   Therefore for a selected node u:
   *     - Upstream Prerequisites (what u depends on) = outAdj.get(u)
   *     - Downstream Blast Radius (what depends on u) = inAdj.get(u)
   */

  const DEFAULT_SECTIONS = [
    'AN', 'INTRO',
    'CH01', 'CH02', 'CH03', 'CH04', 'CH05', 'CH06', 'CH07',
    'CH08', 'CH09', 'CH10', 'CH11', 'CH12', 'CH13', 'CH14',
    'EPILOGUE', 'CHEAT'
  ];

  const PALETTE = {
    bg: '#08090d',
    grid: 'rgba(255,255,255,0.03)',
    laneBgA: 'rgba(255,255,255,0.018)',
    laneBgB: 'rgba(255,255,255,0.006)',
    laneLine: 'rgba(255,255,255,0.06)',
    text: '#e6e8f0',
    muted: '#858ca0',
    dim: '#4a5063',
    edgeDep: 'rgba(110, 148, 255, 0.24)',
    edgeFore: 'rgba(245, 179, 66, 0.34)',
    edgeCon: 'rgba(244, 114, 182, 0.34)',
    edgeUp: '#38bdf8',     // cyan - upstream prerequisites
    edgeDown: '#fb923c',   // amber-orange - downstream blast radius
    edgeForeHi: '#fbbf24', // gold - foreshadows
    edgeConHi: '#f472b6',  // pink - contrast pair
    pillar: '#a78bfa',     // violet
    framework: '#2dd4bf',  // teal
    vp: '#34d399',         // emerald
    selected: '#ffffff',
    accent: '#60a5fa'
  };

  const SECTION_COLORS = [
    '#94a3b8', '#60a5fa',
    '#38bdf8', '#22d3ee', '#2dd4bf', '#34d399', '#4ade80', '#a3e635', '#facc15',
    '#fbbf24', '#fb923c', '#f87171', '#fb7185', '#f472b6', '#e879f9', '#c084fc',
    '#a78bfa', '#818cf8'
  ];

  // ---------- Helpers ----------
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hashStr(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function splitRefs(val) {
    if (!val) return [];
    if (Array.isArray(val)) return val.map(v => String(v).trim()).filter(Boolean);
    if (typeof val === 'string') {
      return val.split(/[;,|]/).map(v => v.trim()).filter(Boolean);
    }
    return [];
  }

  function sectionCodeOf(secObj) {
    if (!secObj) return '';
    if (typeof secObj === 'string') return secObj.trim().toUpperCase();
    return String(secObj.id || secObj.code || secObj.s || secObj.name || '').trim().toUpperCase();
  }

  function isTruthyFlag(val, needles) {
    if (!val) return false;
    if (val === true || val === 1) return true;
    if (typeof val === 'string') {
      const lower = val.toLowerCase();
      if (lower === 'true' || lower === '1' || lower === 'yes') return true;
      return needles ? needles.some(n => lower.includes(n)) : false;
    }
    if (Array.isArray(val)) {
      return val.some(item => isTruthyFlag(item, needles));
    }
    return false;
  }

  function getBus() {
    const bus = global.StudioBus;
    return {
      selectParagraph: pid => {
        if (bus && typeof bus.selectParagraph === 'function') bus.selectParagraph(pid);
      },
      selectConcept: term => {
        if (bus && typeof bus.selectConcept === 'function') bus.selectConcept(term);
      },
      navigateTo: (tab, id) => {
        if (bus && typeof bus.navigateTo === 'function') bus.navigateTo(tab, id);
      }
    };
  }

  // ---------- Graph Normalization ----------
  function normalizeSections(rawSections) {
    const list = (Array.isArray(rawSections) && rawSections.length)
      ? rawSections.map(sectionCodeOf).filter(Boolean)
      : DEFAULT_SECTIONS.slice();
    const seen = new Set();
    const out = [];
    for (const s of list) {
      if (!seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out.length ? out : DEFAULT_SECTIONS.slice();
  }

  function buildParagraphGraph(data, sections) {
    const secIndexMap = new Map();
    sections.forEach((s, i) => secIndexMap.set(s, i));

    const rawNodes = Array.isArray(data.paragraphs) ? data.paragraphs : [];
    const nodes = [];
    const nodeById = new Map();
    const maxRankObserved = rawNodes.reduce((m, p) => Math.max(m, Number(p.rk) || 0), 1);

    for (let i = 0; i < rawNodes.length; i++) {
      const p = rawNodes[i];
      const id = String(p.id != null ? p.id : 'P' + i);
      const secRaw = String(p.s || 'AN').toUpperCase();
      const sIdx = secIndexMap.has(secRaw) ? secIndexMap.get(secRaw) : 0;
      const rank = Number(p.rk) || 0;
      const vpLocked = isTruthyFlag(p.vp, ['lock', 'vp', 'voice']) ||
        isTruthyFlag(p.flags, ['voice', 'vp', 'locked']);
      const isPillar = isTruthyFlag(p.flags, ['pillar']) || (p.sc && String(p.sc).toLowerCase().includes('pillar'));
      const heading = p.h || p.sub || p.st || '';
      const words = Number(p.w) || 0;
      const seed = hashStr(id);

      const node = {
        idx: i,
        id,
        kind: 'paragraph',
        label: id,
        title: heading || p.sum || id,
        subtitle: [secRaw, p.st, p.sub].filter(Boolean).join(' · '),
        sec: secRaw,
        secIdx: sIdx,
        cat: p.st || secRaw,
        rank,
        normRank: maxRankObserved > 0 ? rank / maxRankObserved : 0,
        words,
        vp: vpLocked,
        pillar: isPillar,
        flags: Array.isArray(p.flags) ? p.flags : (p.flags ? [String(p.flags)] : []),
        summary: p.sum || (typeof p.txt === 'string' ? p.txt.slice(0, 180) : ''),
        lines: p.lines || '',
        raw: p,
        color: SECTION_COLORS[sIdx % SECTION_COLORS.length],
        // physics state
        x: Math.cos(seed) * 180,
        y: Math.sin(seed * 1.37) * 180,
        vx: 0,
        vy: 0,
        fx: 0,
        fy: 0,
        // lane/ego cached target coordinates
        tx: 0,
        ty: 0,
        radius: 4,
        inDeg: 0,
        outDeg: 0,
        deg: 0,
        hasForeshadow: false
      };
      nodes.push(node);
      nodeById.set(id, node);
    }

    const rawEdges = Array.isArray(data.edges) ? data.edges : [];
    const edges = [];
    const outAdj = new Map();
    const inAdj = new Map();

    for (let i = 0; i < rawEdges.length; i++) {
      const e = rawEdges[i];
      const sNode = nodeById.get(String(e.s));
      const tNode = nodeById.get(String(e.t));
      if (!sNode || !tNode || sNode === tNode) continue;

      const ty = e.ty === 'f' ? 'f' : 'd';
      const edge = {
        idx: edges.length,
        s: sNode,
        t: tNode,
        sId: sNode.id,
        tId: tNode.id,
        ty,
        c: e.c ? String(e.c) : '',
        undirected: false
      };
      edges.push(edge);

      sNode.outDeg++;
      tNode.inDeg++;
      if (ty === 'f') {
        sNode.hasForeshadow = true;
        tNode.hasForeshadow = true;
      }

      if (!outAdj.has(sNode.id)) outAdj.set(sNode.id, []);
      if (!inAdj.has(tNode.id)) inAdj.set(tNode.id, []);
      outAdj.get(sNode.id).push(edge);
      inAdj.get(tNode.id).push(edge);
    }

    let maxDeg = 1;
    for (const n of nodes) {
      n.deg = n.inDeg + n.outDeg;
      if (n.deg > maxDeg) maxDeg = n.deg;
      n.radius = 3.2 + Math.min(9.5, Math.sqrt(n.deg) * 1.45 + n.normRank * 2.2);
    }

    return { nodes, nodeById, edges, outAdj, inAdj, contrastAdj: new Map(), maxDeg, maxRank: maxRankObserved, sections };
  }

  function buildConceptGraph(data, sections) {
    const secIndexMap = new Map();
    sections.forEach((s, i) => secIndexMap.set(s, i));

    const rawTerms = Array.isArray(data.lexicon) ? data.lexicon : [];
    const nodes = [];
    const nodeById = new Map();
    const termLookup = new Map();
    const maxRefs = rawTerms.reduce((m, t) => Math.max(m, Number(t.rc) || (Array.isArray(t.refs) ? t.refs.length : 0)), 1);

    const catColorMap = {
      original_framework: '#2dd4bf',
      framework: '#2dd4bf',
      pillar: '#a78bfa',
      method: '#38bdf8',
      principle: '#60a5fa',
      contrast: '#f472b6',
      heuristic: '#fbbf24'
    };

    for (let i = 0; i < rawTerms.length; i++) {
      const lx = rawTerms[i];
      const id = String(lx.t || lx.lid || ('C' + i)).trim();
      const secRaw = String(lx.sec || 'AN').toUpperCase();
      const sIdx = secIndexMap.has(secRaw) ? secIndexMap.get(secRaw) : 0;
      const cat = String(lx.cat || 'concept').trim();
      const catLow = cat.toLowerCase();
      const rc = Number(lx.rc) || (Array.isArray(lx.refs) ? lx.refs.length : 0);
      const isPillar = isTruthyFlag(lx.pil, ['pillar', 'core']) || catLow === 'original_framework';
      const seed = hashStr(id);

      const node = {
        idx: i,
        id,
        kind: 'concept',
        label: id,
        title: id,
        subtitle: [cat.replace(/_/g, ' '), secRaw, lx.pid ? ('anchor ' + lx.pid) : ''].filter(Boolean).join(' · '),
        sec: secRaw,
        secIdx: sIdx,
        cat,
        rank: rc,
        normRank: maxRefs > 0 ? rc / maxRefs : 0,
        words: rc,
        vp: catLow === 'original_framework',
        pillar: isPillar,
        flags: isPillar ? ['pillar'] : [],
        summary: lx.def || lx.role || '',
        lines: lx.lid || '',
        pid: lx.pid || '',
        raw: lx,
        color: catColorMap[catLow] || SECTION_COLORS[sIdx % SECTION_COLORS.length],
        x: Math.cos(seed) * 160,
        y: Math.sin(seed * 1.37) * 160,
        vx: 0,
        vy: 0,
        fx: 0,
        fy: 0,
        tx: 0,
        ty: 0,
        radius: 5,
        inDeg: 0,
        outDeg: 0,
        deg: 0,
        hasForeshadow: false
      };
      nodes.push(node);
      nodeById.set(id, node);
      termLookup.set(id.toLowerCase(), node);
      if (lx.lid) termLookup.set(String(lx.lid).toLowerCase(), node);
    }

    const edges = [];
    const outAdj = new Map();
    const inAdj = new Map();
    const contrastAdj = new Map();
    const seenConPairs = new Set();

    for (let i = 0; i < rawTerms.length; i++) {
      const lx = rawTerms[i];
      const sNode = nodes[i];
      const preList = splitRefs(lx.pre);
      for (const preRef of preList) {
        const tNode = termLookup.get(preRef.toLowerCase());
        if (!tNode || tNode === sNode) continue;
        const edge = {
          idx: edges.length,
          s: sNode,
          t: tNode,
          sId: sNode.id,
          tId: tNode.id,
          ty: 'd', // prerequisite
          c: 'pre',
          undirected: false
        };
        edges.push(edge);
        sNode.outDeg++;
        tNode.inDeg++;
        if (!outAdj.has(sNode.id)) outAdj.set(sNode.id, []);
        if (!inAdj.has(tNode.id)) inAdj.set(tNode.id, []);
        outAdj.get(sNode.id).push(edge);
        inAdj.get(tNode.id).push(edge);
      }

      const conList = splitRefs(lx.con);
      for (const conRef of conList) {
        const tNode = termLookup.get(conRef.toLowerCase());
        if (!tNode || tNode === sNode) continue;
        const pairKey = sNode.id < tNode.id ? (sNode.id + '||' + tNode.id) : (tNode.id + '||' + sNode.id);
        if (seenConPairs.has(pairKey)) continue;
        seenConPairs.add(pairKey);
        const edge = {
          idx: edges.length,
          s: sNode,
          t: tNode,
          sId: sNode.id,
          tId: tNode.id,
          ty: 'x', // contrast pair
          c: 'vs',
          undirected: true
        };
        edges.push(edge);
        sNode.hasForeshadow = true;
        tNode.hasForeshadow = true;
        if (!contrastAdj.has(sNode.id)) contrastAdj.set(sNode.id, []);
        if (!contrastAdj.has(tNode.id)) contrastAdj.set(tNode.id, []);
        contrastAdj.get(sNode.id).push(edge);
        contrastAdj.get(tNode.id).push(edge);
      }
    }

    let maxDeg = 1;
    for (const n of nodes) {
      n.deg = n.inDeg + n.outDeg;
      if (n.deg > maxDeg) maxDeg = n.deg;
      n.radius = 4.2 + Math.min(10, Math.sqrt(n.deg + n.rank * 0.15) * 1.7 + (n.pillar ? 1.8 : 0));
    }

    return { nodes, nodeById, edges, outAdj, inAdj, contrastAdj, maxDeg, maxRank: maxRefs, sections };
  }

  // ---------- Style Injection (Optional Auto-Setup) ----------
  function ensureStyles() {
    if (document.getElementById('ge-auto-styles')) return;
    const style = document.createElement('style');
    style.id = 'ge-auto-styles';
    style.textContent = `
      .ge-root {
        position: relative; width: 100%; height: 100%; min-height: 540px;
        background: radial-gradient(circle at 50% 35%, #111420 0%, #08090d 72%);
        color: #e6e8f0; overflow: hidden; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        user-select: none; -webkit-user-select: none;
      }
      .ge-canvas { display: block; width: 100%; height: 100%; cursor: grab; touch-action: none; }
      .ge-canvas:active { cursor: grabbing; }
      .ge-hud-top {
        position: absolute; top: 12px; left: 12px; right: 12px; z-index: 20;
        display: flex; flex-wrap: wrap; align-items: center; gap: 8px; pointer-events: none;
      }
      .ge-hud-top > * { pointer-events: auto; }
      .ge-glass {
        background: rgba(14, 17, 26, 0.78); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
        border: 1px solid rgba(255, 255, 255, 0.09); border-radius: 10px;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.42);
      }
      .ge-seg { display: inline-flex; padding: 3px; gap: 2px; }
      .ge-btn {
        appearance: none; border: 0; background: transparent; color: #9aa2b8;
        font-size: 12px; font-weight: 500; padding: 5px 10px; border-radius: 7px;
        cursor: pointer; transition: background 0.15s, color 0.15s; white-space: nowrap;
      }
      .ge-btn:hover { background: rgba(255,255,255,0.06); color: #fff; }
      .ge-btn.active { background: rgba(96, 165, 250, 0.22); color: #93c5fd; box-shadow: inset 0 0 0 1px rgba(96,165,250,0.35); }
      .ge-pill {
        appearance: none; border: 1px solid rgba(255,255,255,0.1); background: rgba(14,17,26,0.72);
        color: #9aa2b8; font-size: 11px; font-weight: 500; padding: 5px 9px; border-radius: 999px;
        cursor: pointer; transition: all 0.15s; backdrop-filter: blur(10px);
      }
      .ge-pill:hover { border-color: rgba(255,255,255,0.24); color: #fff; }
      .ge-pill.active-vp { background: rgba(52,211,153,0.18); border-color: rgba(52,211,153,0.5); color: #6ee7b7; }
      .ge-pill.active-fore { background: rgba(251,191,36,0.18); border-color: rgba(251,191,36,0.5); color: #fde68a; }
      .ge-pill.active-pil { background: rgba(167,139,250,0.2); border-color: rgba(167,139,250,0.5); color: #ddd6fe; }
      .ge-search-wrap { position: relative; min-width: 190px; max-width: 260px; flex: 0 1 220px; }
      .ge-search {
        width: 100%; box-sizing: border-box; background: rgba(14,17,26,0.82); color: #eef0f6;
        border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 6px 10px 6px 26px;
        font-size: 12px; outline: none; transition: border-color 0.15s;
      }
      .ge-search:focus { border-color: rgba(96,165,250,0.65); }
      .ge-search-icon {
        position: absolute; left: 9px; top: 50%; transform: translateY(-50%);
        font-size: 12px; color: #64748b; pointer-events: none;
      }
      .ge-search-dd {
        position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 40;
        max-height: 240px; overflow-y: auto; display: none; padding: 4px;
      }
      .ge-search-dd.open { display: block; }
      .ge-search-item {
        padding: 6px 8px; border-radius: 6px; cursor: pointer; font-size: 12px;
        display: flex; justify-content: space-between; align-items: center; gap: 8px;
      }
      .ge-search-item:hover, .ge-search-item.hi { background: rgba(96,165,250,0.18); }
      .ge-search-item small { color: #7e879c; font-size: 10px; font-variant-numeric: tabular-nums; }
      .ge-ripple-ctrl { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; font-size: 11px; color: #9aa2b8; }
      .ge-stats {
        margin-left: auto; font-size: 11px; color: #858ca0; padding: 5px 9px;
        font-variant-numeric: tabular-nums;
      }
      .ge-physics-panel {
        position: absolute; top: 58px; left: 12px; z-index: 18; width: 220px; padding: 10px 12px;
        display: flex; flex-direction: column; gap: 8px; transition: opacity 0.18s, transform 0.18s;
      }
      .ge-physics-panel.hidden { opacity: 0; pointer-events: none; transform: translateY(-6px); }
      .ge-slider-row { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: #9aa2b8; }
      .ge-slider-row > div { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
      .ge-slider-row input[type="range"] { width: 100%; accent-color: #60a5fa; cursor: pointer; margin: 0; height: 4px; }
      .ge-quick-card {
        position: absolute; bottom: 14px; left: 14px; z-index: 22; width: 296px; padding: 12px 14px;
        display: none; flex-direction: column; gap: 8px;
      }
      .ge-quick-card.open { display: flex; }
      .ge-qc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
      .ge-qc-id { font-size: 13px; font-weight: 700; color: #f8fafc; letter-spacing: 0.01em; }
      .ge-qc-sub { font-size: 11px; color: #8b94a8; margin-top: 2px; }
      .ge-qc-close { background: 0; border: 0; color: #64748b; cursor: pointer; font-size: 15px; line-height: 1; padding: 2px 4px; }
      .ge-qc-close:hover { color: #fff; }
      .ge-qc-sum { font-size: 11.5px; line-height: 1.45; color: #cbd5e1; max-height: 66px; overflow: hidden; }
      .ge-qc-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
      .ge-qc-m {
        background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.06);
        border-radius: 6px; padding: 5px 6px; text-align: center; font-variant-numeric: tabular-nums;
      }
      .ge-qc-m strong { display: block; font-size: 12px; color: #f1f5f9; }
      .ge-qc-m span { font-size: 9.5px; color: #7e879c; text-transform: uppercase; letter-spacing: 0.04em; }
      .ge-qc-actions { display: flex; gap: 6px; flex-wrap: wrap; }
      .ge-qc-act {
        flex: 1 1 auto; appearance: none; border: 1px solid rgba(255,255,255,0.12);
        background: rgba(255,255,255,0.05); color: #e2e8f0; border-radius: 7px;
        padding: 6px 8px; font-size: 11px; font-weight: 500; cursor: pointer; transition: all 0.14s;
      }
      .ge-qc-act:hover { background: rgba(96,165,250,0.22); border-color: rgba(96,165,250,0.5); color: #fff; }
      .ge-qc-act.primary { background: rgba(56,189,248,0.2); border-color: rgba(56,189,248,0.45); color: #bae6fd; }
      .ge-tooltip {
        position: absolute; z-index: 35; pointer-events: none; max-width: 270px; padding: 9px 11px;
        display: none; font-size: 11.5px; line-height: 1.4;
      }
      .ge-tooltip.open { display: block; }
      .ge-tt-title { font-weight: 600; color: #f8fafc; font-size: 12px; margin-bottom: 2px; }
      .ge-tt-meta { font-size: 10.5px; color: #94a3b8; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
      .ge-tt-body { color: #cbd5e1; font-size: 11px; }
      .ge-minimap-wrap {
        position: absolute; bottom: 14px; right: 14px; z-index: 20; width: 176px; height: 118px;
        overflow: hidden; border-radius: 10px; padding: 0;
      }
      .ge-minimap { display: block; width: 100%; height: 100%; cursor: crosshair; }
      .ge-zoom-bar {
        position: absolute; bottom: 140px; right: 14px; z-index: 20;
        display: flex; flex-direction: column; padding: 3px; gap: 2px;
      }
      .ge-zoom-bar button { padding: 4px 8px; font-size: 13px; }
      .ge-legend {
        position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%);
        z-index: 15; display: flex; gap: 10px; padding: 5px 10px; font-size: 10.5px; color: #94a3b8;
        pointer-events: none; white-space: nowrap;
      }
      .ge-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; vertical-align: middle; }
      @media (max-width: 780px) { .ge-legend, .ge-stats { display: none; } }
    `;
    document.head.appendChild(style);
  }

  // ---------- Main Engine Factory ----------
  function createEngineInstance() {
    let root = null;
    let canvas = null;
    let ctx = null;
    let miniCanvas = null;
    let miniCtx = null;
    let resizeObserver = null;
    let rafId = null;

    let width = 800;
    let height = 560;
    let dpr = 1;

    let rawData = null;
    let graphs = { paragraphs: null, concepts: null };
    let activeGraph = null;

    const state = {
      dataset: 'paragraphs',   // 'paragraphs' | 'concepts'
      mode: 'force',           // 'force' | 'ego' | 'lanes'
      selectedId: null,
      hoverId: null,
      filters: {
        vpOnly: false,
        foreOnly: false,
        pillarsOnly: false,
        minRank: 0
      },
      rippleDepth: 2,          // 1..3
      physics: {
        repulsion: 520,        // 150..1200
        linkDistance: 58,      // 25..140
        clusterPull: 0.085     // 0.01..0.25
      },
      physicsOpen: true
    };

    // Camera (world -> screen: sx = (wx - cam.x) * cam.z + width/2)
    const cam = {
      x: 0, y: 0, z: 0.9,
      vx: 0, vy: 0,
      anim: null // { sx, sy, sz, tx, ty, tz, t0, dur }
    };

    // Pointer interaction
    const pointer = {
      down: false,
      dragNode: null,
      panning: false,
      lastX: 0, lastY: 0,
      downX: 0, downY: 0,
      moved: false,
      miniDrag: false,
      sx: 0, sy: 0
    };

    // Cached simulation / layout
    let simAlpha = 1.0;
    let visibleNodes = [];
    let visibleNodeSet = new Set();
    let visibleEdges = [];
    let egoLayout = { center: null, upNodes: [], downNodes: [], contrastNodes: [], edges: [], labels: [] };
    let laneMeta = []; // per section { sec, idx, y, count, barNorm, hubs }
    let rippleMap = { nodes: new Map(), edges: new Set(), upEdges: new Set(), downEdges: new Set(), conEdges: new Set() };
    let worldBounds = { minX: -400, maxX: 400, minY: -300, maxY: 300 };
    let pulseTime = 0;
    let lastFrameTs = 0;
    let searchMatches = [];
    let searchCursor = -1;
    let selectListeners = [];

    // DOM refs
    const ui = {};

    // ---------- Visibility & Filtering ----------
    function nodePassesFilter(n) {
      if (state.filters.minRank > 0 && n.rank < state.filters.minRank && n.id !== state.selectedId) return false;
      if (state.filters.vpOnly && !n.vp && n.id !== state.selectedId) return false;
      if (state.filters.pillarsOnly && !n.pillar && n.id !== state.selectedId) return false;
      if (state.filters.foreOnly && !n.hasForeshadow && n.id !== state.selectedId) return false;
      return true;
    }

    function recomputeVisibility() {
      if (!activeGraph) return;
      visibleNodes = [];
      visibleNodeSet = new Set();
      for (const n of activeGraph.nodes) {
        if (nodePassesFilter(n)) {
          visibleNodes.push(n);
          visibleNodeSet.add(n.id);
        }
      }
      visibleEdges = [];
      for (const e of activeGraph.edges) {
        if (state.filters.foreOnly && e.ty !== 'f' && e.ty !== 'x') continue;
        if (visibleNodeSet.has(e.sId) && visibleNodeSet.has(e.tId)) {
          visibleEdges.push(e);
        }
      }
      if (state.mode === 'lanes') computeLaneLayout();
      if (state.mode === 'ego') computeEgoLayout();
      recomputeRipple();
      updateStats();
      simAlpha = Math.max(simAlpha, 0.55);
    }

    function recomputeRipple() {
      rippleMap = { nodes: new Map(), edges: new Set(), upEdges: new Set(), downEdges: new Set(), conEdges: new Set() };
      const focusId = state.selectedId || state.hoverId;
      if (!activeGraph || !focusId || !activeGraph.nodeById.has(focusId)) return;

      const maxHops = state.rippleDepth;
      rippleMap.nodes.set(focusId, { hop: 0, dir: 'center' });

      // Upstream BFS (s -> t means s depends on t)
      let frontier = [focusId];
      const upVisited = new Set([focusId]);
      for (let hop = 1; hop <= maxHops && frontier.length; hop++) {
        const next = [];
        for (const id of frontier) {
          const outs = activeGraph.outAdj.get(id) || [];
          for (const e of outs) {
            if (!visibleNodeSet.has(e.tId)) continue;
            rippleMap.edges.add(e.idx);
            rippleMap.upEdges.add(e.idx);
            if (!upVisited.has(e.tId)) {
              upVisited.add(e.tId);
              if (!rippleMap.nodes.has(e.tId)) rippleMap.nodes.set(e.tId, { hop, dir: 'up' });
              next.push(e.tId);
            }
          }
        }
        frontier = next;
      }

      // Downstream BFS (reverse edges: who depends on focus)
      frontier = [focusId];
      const downVisited = new Set([focusId]);
      for (let hop = 1; hop <= maxHops && frontier.length; hop++) {
        const next = [];
        for (const id of frontier) {
          const ins = activeGraph.inAdj.get(id) || [];
          for (const e of ins) {
            if (!visibleNodeSet.has(e.sId)) continue;
            rippleMap.edges.add(e.idx);
            rippleMap.downEdges.add(e.idx);
            if (!downVisited.has(e.sId)) {
              downVisited.add(e.sId);
              if (!rippleMap.nodes.has(e.sId)) rippleMap.nodes.set(e.sId, { hop, dir: 'down' });
              next.push(e.sId);
            }
          }
        }
        frontier = next;
      }

      // Contrast pairs (concept graph)
      const cons = activeGraph.contrastAdj.get(focusId) || [];
      for (const e of cons) {
        if (!visibleNodeSet.has(e.sId) || !visibleNodeSet.has(e.tId)) continue;
        rippleMap.edges.add(e.idx);
        rippleMap.conEdges.add(e.idx);
        const other = e.sId === focusId ? e.tId : e.sId;
        if (!rippleMap.nodes.has(other)) rippleMap.nodes.set(other, { hop: 1, dir: 'con' });
      }
    }

    // ---------- Mode A: Force-Directed Physics (Spatial Grid) ----------
    function stepForce(dt) {
      if (state.mode !== 'force' || simAlpha < 0.004 || visibleNodes.length === 0) return;

      const N = visibleNodes.length;
      const repulse = state.physics.repulsion;
      const linkDist = state.physics.linkDistance;
      const clusterPull = state.physics.clusterPull;
      const secCount = Math.max(1, activeGraph.sections.length);
      const ringRadius = Math.min(460, 170 + Math.sqrt(N) * 10);

      for (let i = 0; i < N; i++) {
        const n = visibleNodes[i];
        n.fx = 0;
        n.fy = 0;
      }

      // Spatial hash grid for O(N) neighborhood repulsion
      const cellSize = clamp(Math.sqrt(repulse) * 2.8, 52, 130);
      const grid = new Map();
      for (let i = 0; i < N; i++) {
        const n = visibleNodes[i];
        const cx = Math.floor(n.x / cellSize);
        const cy = Math.floor(n.y / cellSize);
        const key = (cx + 10000) * 20001 + (cy + 10000);
        let bucket = grid.get(key);
        if (!bucket) { bucket = []; grid.set(key, bucket); }
        bucket.push(i);
      }

      const maxDistSq = cellSize * cellSize * 2.1;
      for (let i = 0; i < N; i++) {
        const a = visibleNodes[i];
        const cx = Math.floor(a.x / cellSize);
        const cy = Math.floor(a.y / cellSize);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const key = (cx + dx + 10000) * 20001 + (cy + dy + 10000);
            const bucket = grid.get(key);
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const j = bucket[k];
              if (j <= i) continue;
              const b = visibleNodes[j];
              let vx = a.x - b.x;
              let vy = a.y - b.y;
              let d2 = vx * vx + vy * vy;
              if (d2 > maxDistSq) continue;
              if (d2 < 1) { vx = (i % 2 === 0 ? 1 : -1) * 0.5; vy = (j % 2 === 0 ? 1 : -1) * 0.5; d2 = 0.5; }
              const d = Math.sqrt(d2);
              const f = Math.min(28, (repulse / (d2 + 18)) * 1.45);
              const fx = (vx / d) * f;
              const fy = (vy / d) * f;
              a.fx += fx;
              a.fy += fy;
              b.fx -= fx;
              b.fy -= fy;
            }
          }
        }
      }

      // Hooke's law springs along edges
      const kSpring = 0.042;
      for (let i = 0; i < visibleEdges.length; i++) {
        const e = visibleEdges[i];
        const a = e.s;
        const b = e.t;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const target = e.ty === 'f' ? linkDist * 1.35 : linkDist;
        const force = (d - target) * kSpring * (e.ty === 'x' ? 0.55 : 1);
        const fx = (dx / d) * force;
        const fy = (dy / d) * force;
        a.fx += fx;
        a.fy += fy;
        b.fx -= fx;
        b.fy -= fy;
      }

      // Chapter / Category cluster gravity wells + mild centering
      const angleStep = (Math.PI * 2) / secCount;
      for (let i = 0; i < N; i++) {
        const n = visibleNodes[i];
        const ang = n.secIdx * angleStep - Math.PI / 2;
        const wellX = Math.cos(ang) * ringRadius;
        const wellY = Math.sin(ang) * ringRadius;
        n.fx += (wellX - n.x) * clusterPull;
        n.fy += (wellY - n.y) * clusterPull;
        n.fx += -n.x * 0.008;
        n.fy += -n.y * 0.008;
      }

      // Integrate velocities with damping
      const damping = 0.78;
      const stepScale = clamp(dt * 55, 0.4, 1.3) * Math.max(0.18, simAlpha);
      const maxVel = 22;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

      for (let i = 0; i < N; i++) {
        const n = visibleNodes[i];
        if (pointer.dragNode === n) {
          n.vx = 0; n.vy = 0;
        } else {
          n.vx = (n.vx + n.fx * stepScale) * damping;
          n.vy = (n.vy + n.fy * stepScale) * damping;
          const vMag = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
          if (vMag > maxVel) {
            n.vx = (n.vx / vMag) * maxVel;
            n.vy = (n.vy / vMag) * maxVel;
          }
          n.x += n.vx;
          n.y += n.vy;
        }
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
      }

      worldBounds = {
        minX: minX - 80, maxX: maxX + 80,
        minY: minY - 80, maxY: maxY + 80
      };
      simAlpha *= 0.992;
    }

    // ---------- Mode B: Radial Ego-Network Lens ----------
    function pickDefaultFocusNode() {
      if (!activeGraph || !activeGraph.nodes.length) return null;
      if (state.selectedId && activeGraph.nodeById.has(state.selectedId)) {
        return activeGraph.nodeById.get(state.selectedId);
      }
      // Choose highest-degree visible node as default hero
      let best = visibleNodes[0] || activeGraph.nodes[0];
      for (const n of visibleNodes) {
        if (n.deg > best.deg) best = n;
      }
      state.selectedId = best.id;
      return best;
    }

    function solveLabelCollisions(items, minGap) {
      if (items.length < 2) return;
      items.sort((a, b) => a.y - b.y);
      for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        for (let i = 1; i < items.length; i++) {
          const prev = items[i - 1];
          const cur = items[i];
          const need = (prev.h + cur.h) * 0.5 + minGap;
          const dy = cur.y - prev.y;
          if (dy < need) {
            const push = (need - dy) * 0.5;
            prev.y -= push;
            cur.y += push;
            moved = true;
          }
        }
        if (!moved) break;
      }
    }

    function computeEgoLayout() {
      const center = pickDefaultFocusNode();
      if (!center) {
        egoLayout = { center: null, upNodes: [], downNodes: [], contrastNodes: [], edges: [], labels: [] };
        return;
      }
      const maxHops = Math.min(2, state.rippleDepth); // Clean 1-hop & 2-hop arcs in Ego Lens
      const upByHop = { 1: [], 2: [] };
      const downByHop = { 1: [], 2: [] };
      const contrastNodes = [];
      const seenUp = new Set([center.id]);
      const seenDown = new Set([center.id]);
      const includedIds = new Set([center.id]);
      const egoEdges = [];
      const seenEdgeIdx = new Set();

      function pushEdge(e, dir) {
        if (seenEdgeIdx.has(e.idx)) return;
        seenEdgeIdx.add(e.idx);
        egoEdges.push({ e, dir });
      }

      // Upstream (left arcs): outAdj
      let frontier = [center.id];
      for (let h = 1; h <= maxHops; h++) {
        const next = [];
        for (const id of frontier) {
          const outs = activeGraph.outAdj.get(id) || [];
          for (const e of outs) {
            if (!seenUp.has(e.tId)) {
              seenUp.add(e.tId);
              upByHop[h].push(e.t);
              includedIds.add(e.tId);
              next.push(e.tId);
            }
            if (includedIds.has(e.tId)) pushEdge(e, 'up');
          }
        }
        frontier = next;
      }

      // Downstream (right arcs): inAdj
      frontier = [center.id];
      for (let h = 1; h <= maxHops; h++) {
        const next = [];
        for (const id of frontier) {
          const ins = activeGraph.inAdj.get(id) || [];
          for (const e of ins) {
            if (!seenDown.has(e.sId)) {
              seenDown.add(e.sId);
              downByHop[h].push(e.s);
              includedIds.add(e.sId);
              next.push(e.sId);
            }
            if (includedIds.has(e.sId)) pushEdge(e, 'down');
          }
        }
        frontier = next;
      }

      // Contrast pairs (vertical poles)
      const cons = activeGraph.contrastAdj.get(center.id) || [];
      for (const e of cons) {
        const other = e.sId === center.id ? e.t : e.s;
        if (!includedIds.has(other.id)) {
          contrastNodes.push(other);
          includedIds.add(other.id);
        }
        pushEdge(e, 'con');
      }

      // Sort rings by degree/rank for cleaner fan layout
      const cap = n => (n.slice(0, 26));
      upByHop[1].sort((a, b) => b.deg - a.deg);
      upByHop[2] = cap(upByHop[2].sort((a, b) => b.deg - a.deg));
      downByHop[1].sort((a, b) => b.deg - a.deg);
      downByHop[2] = cap(downByHop[2].sort((a, b) => b.deg - a.deg));

      // Place coordinates
      center.tx = 0;
      center.ty = 0;

      function placeArc(list, radius, startAng, endAng, side) {
        const count = list.length;
        if (count === 0) return [];
        const placed = [];
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const ang = lerp(startAng, endAng, t);
          const n = list[i];
          n.tx = Math.cos(ang) * radius;
          n.ty = Math.sin(ang) * radius;
          placed.push({ node: n, hop: radius < 260 ? 1 : 2, ang, side });
        }
        return placed;
      }

      // Left semicircle: PI*0.66 -> PI*1.34 (top-left to bottom-left)
      const up1 = placeArc(upByHop[1], 195, Math.PI * 1.32, Math.PI * 0.68, 'up');
      const up2 = placeArc(upByHop[2], 355, Math.PI * 1.38, Math.PI * 0.62, 'up');

      // Right semicircle: -PI*0.32 -> PI*0.32
      const dn1 = placeArc(downByHop[1], 195, -Math.PI * 0.32, Math.PI * 0.32, 'down');
      const dn2 = placeArc(downByHop[2], 355, -Math.PI * 0.38, Math.PI * 0.38, 'down');

      // Contrast nodes top/bottom poles
      const conPlaced = [];
      contrastNodes.forEach((n, i) => {
        const sign = i % 2 === 0 ? -1 : 1;
        const spread = Math.floor(i / 2) * 115 - (Math.floor((contrastNodes.length - 1) / 4) * 55);
        n.tx = spread;
        n.ty = sign * 255;
        conPlaced.push({ node: n, hop: 1, ang: sign * Math.PI / 2, side: 'con' });
      });

      // Build non-overlapping edge concept labels for 1-hop edges
      const leftLabels = [];
      const rightLabels = [];
      const topLabels = [];
      for (const item of egoEdges) {
        const e = item.e;
        if (!e.c) continue;
        const touchesCenter = e.sId === center.id || e.tId === center.id;
        if (!touchesCenter) continue;
        const mx = (e.s.tx + e.t.tx) * 0.52;
        const my = (e.s.ty + e.t.ty) * 0.52;
        const text = e.c.length > 22 ? e.c.slice(0, 20) + '…' : e.c;
        const labelObj = {
          text,
          x: mx,
          y: my,
          ax: mx,
          ay: my,
          h: 15,
          w: text.length * 5.8 + 12,
          color: item.dir === 'up' ? PALETTE.edgeUp : item.dir === 'con' ? PALETTE.edgeConHi : PALETTE.edgeDown
        };
        if (item.dir === 'up') leftLabels.push(labelObj);
        else if (item.dir === 'down') rightLabels.push(labelObj);
        else topLabels.push(labelObj);
      }

      solveLabelCollisions(leftLabels, 4);
      solveLabelCollisions(rightLabels, 4);
      solveLabelCollisions(topLabels, 4);

      egoLayout = {
        center,
        upNodes: up1.concat(up2),
        downNodes: dn1.concat(dn2),
        contrastNodes: conPlaced,
        edges: egoEdges,
        labels: leftLabels.concat(rightLabels, topLabels)
      };

      worldBounds = { minX: -480, maxX: 480, minY: -380, maxY: 380 };
    }

    // ---------- Mode C: Chapter Constellation Swimlanes ----------
    function computeLaneLayout() {
      const sections = activeGraph.sections;
      const laneH = 66;
      const totalH = sections.length * laneH;
      const startY = -totalH / 2 + laneH / 2;
      const laneLeft = -460;
      const laneRight = 560;
      const usableW = laneRight - laneLeft;

      const buckets = sections.map(() => []);
      for (const n of visibleNodes) {
        const idx = clamp(n.secIdx, 0, sections.length - 1);
        buckets[idx].push(n);
      }

      const maxCount = Math.max(1, buckets.reduce((m, b) => Math.max(m, b.length), 1));
      laneMeta = [];

      for (let s = 0; s < sections.length; s++) {
        const b = buckets[s];
        const y = startY + s * laneH;
        // Sort by degree desc? No, order by original index for manuscript chronology
        b.sort((a, bNode) => a.idx - bNode.idx);

        // Identify top 2 hubs in this lane for glowing halos
        const byDeg = b.slice().sort((a, c) => c.deg - a.deg);
        const hubIds = new Set(byDeg.slice(0, 2).filter(h => h.deg >= 2).map(h => h.id));

        const count = b.length;
        for (let i = 0; i < count; i++) {
          const n = b[i];
          const t = count <= 1 ? 0.5 : i / (count - 1);
          // Slight vertical stagger to reveal dense constellations
          const jitter = ((hashStr(n.id) % 100) / 100 - 0.5) * 30;
          n.tx = laneLeft + 24 + t * (usableW - 48);
          n.ty = y + jitter;
          n.isLaneHub = hubIds.has(n.id);
        }

        laneMeta.push({
          sec: sections[s],
          idx: s,
          y,
          h: laneH,
          count,
          vpCount: b.filter(n => n.vp).length,
          pillarCount: b.filter(n => n.pillar).length,
          barNorm: count / maxCount,
          color: SECTION_COLORS[s % SECTION_COLORS.length]
        });
      }

      worldBounds = {
        minX: laneLeft - 190,
        maxX: laneRight + 80,
        minY: -totalH / 2 - 40,
        maxY: totalH / 2 + 40
      };
    }

    // ---------- Coordinate Transforms ----------
    function screenToWorld(sx, sy) {
      return {
        x: (sx - width / 2) / cam.z + cam.x,
        y: (sy - height / 2) / cam.z + cam.y
      };
    }

    function worldToScreen(wx, wy) {
      return {
        x: (wx - cam.x) * cam.z + width / 2,
        y: (wy - cam.y) * cam.z + height / 2
      };
    }

    function fitView(animate) {
      const bw = Math.max(120, worldBounds.maxX - worldBounds.minX);
      const bh = Math.max(120, worldBounds.maxY - worldBounds.minY);
      const pad = 0.86;
      const targetZ = clamp(Math.min((width * pad) / bw, (height * pad) / bh), 0.16, 2.2);
      const targetX = (worldBounds.minX + worldBounds.maxX) * 0.5;
      const targetY = (worldBounds.minY + worldBounds.maxY) * 0.5;
      if (animate) {
        cam.anim = {
          sx: cam.x, sy: cam.y, sz: cam.z,
          tx: targetX, ty: targetY, tz: targetZ,
          t0: performance.now(), dur: 520
        };
      } else {
        cam.x = targetX; cam.y = targetY; cam.z = targetZ;
        cam.vx = 0; cam.vy = 0; cam.anim = null;
      }
    }

    function flyToNode(nodeId, targetZoom) {
      if (!activeGraph || !activeGraph.nodeById.has(nodeId)) return false;
      const n = activeGraph.nodeById.get(nodeId);
      const tx = state.mode === 'force' ? n.x : n.tx;
      const ty = state.mode === 'force' ? n.y : n.ty;
      const tz = targetZoom || Math.max(cam.z, state.mode === 'ego' ? 0.95 : 1.35);
      cam.anim = {
        sx: cam.x, sy: cam.y, sz: cam.z,
        tx, ty, tz: clamp(tz, 0.2, 3.8),
        t0: performance.now(), dur: 560
      };
      return true;
    }

    function getNodePos(n) {
      return state.mode === 'force' ? { x: n.x, y: n.y } : { x: n.tx, y: n.ty };
    }

    function hitTestNode(sx, sy) {
      const w = screenToWorld(sx, sy);
      const hitPad = 6 / cam.z;
      let list = visibleNodes;
      if (state.mode === 'ego') {
        list = [];
        if (egoLayout.center) list.push(egoLayout.center);
        for (const r of egoLayout.upNodes) list.push(r.node);
        for (const r of egoLayout.downNodes) list.push(r.node);
        for (const r of egoLayout.contrastNodes) list.push(r.node);
      }
      let best = null;
      let bestD2 = Infinity;
      for (let i = list.length - 1; i >= 0; i--) {
        const n = list[i];
        const p = getNodePos(n);
        const r = n.radius + hitPad;
        const dx = w.x - p.x;
        const dy = w.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r * r && d2 < bestD2) {
          bestD2 = d2;
          best = n;
        }
      }
      return best;
    }

    // ---------- Rendering ----------
    function drawEdgePulse(c, x0, y0, cx, cy, x1, y1, color, speed, phaseOffset) {
      const t = (pulseTime * speed + phaseOffset) % 1;
      const mt = 1 - t;
      const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      c.fillStyle = color;
      c.beginPath();
      c.arc(px, py, 2.2 / Math.max(0.55, Math.sqrt(cam.z)), 0, Math.PI * 2);
      c.fill();
    }

    function renderForce(c) {
      const focusId = state.selectedId || state.hoverId;
      const hasFocus = !!focusId && rippleMap.nodes.size > 0;

      // Subtle background grid
      if (cam.z > 0.35) {
        const step = 120;
        const topLeft = screenToWorld(0, 0);
        const botRight = screenToWorld(width, height);
        const gx0 = Math.floor(topLeft.x / step) * step;
        const gy0 = Math.floor(topLeft.y / step) * step;
        c.strokeStyle = PALETTE.grid;
        c.lineWidth = 1 / cam.z;
        c.beginPath();
        for (let x = gx0; x <= botRight.x; x += step) {
          c.moveTo(x, topLeft.y); c.lineTo(x, botRight.y);
        }
        for (let y = gy0; y <= botRight.y; y += step) {
          c.moveTo(topLeft.x, y); c.lineTo(botRight.x, y);
        }
        c.stroke();
      }

      // Draw curved Bezier edges
      for (let i = 0; i < visibleEdges.length; i++) {
        const e = visibleEdges[i];
        const isActive = rippleMap.edges.has(e.idx);
        if (hasFocus && !isActive && visibleEdges.length > 600) continue; // keep 60fps when focused

        const x0 = e.s.x, y0 = e.s.y;
        const x1 = e.t.x, y1 = e.t.y;
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5;
        const dx = x1 - x0;
        const dy = y1 - y0;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const curve = Math.min(28, d * 0.14);
        const cx = mx - (dy / d) * curve;
        const cy = my + (dx / d) * curve;

        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(cx, cy, x1, y1);

        if (isActive) {
          const strokeCol = rippleMap.conEdges.has(e.idx)
            ? PALETTE.edgeConHi
            : e.ty === 'f'
              ? PALETTE.edgeForeHi
              : rippleMap.upEdges.has(e.idx) ? PALETTE.edgeUp : PALETTE.edgeDown;
          c.strokeStyle = strokeCol;
          c.lineWidth = 1.65 / Math.max(0.6, Math.sqrt(cam.z));
          c.stroke();
          drawEdgePulse(c, x0, y0, cx, cy, x1, y1, strokeCol, 0.52, (e.idx % 17) / 17);
        } else {
          c.globalAlpha = hasFocus ? 0.08 : 0.72;
          c.strokeStyle = e.ty === 'x' ? PALETTE.edgeCon : e.ty === 'f' ? PALETTE.edgeFore : PALETTE.edgeDep;
          c.lineWidth = (e.ty === 'f' ? 1.05 : 0.72) / Math.max(0.7, Math.sqrt(cam.z));
          c.stroke();
          c.globalAlpha = 1;
        }
      }

      // Draw faint background edges pass when focused on large graphs
      if (hasFocus && visibleEdges.length > 600) {
        c.beginPath();
        c.strokeStyle = 'rgba(130, 150, 200, 0.045)';
        c.lineWidth = 0.65 / Math.max(0.7, Math.sqrt(cam.z));
        for (let i = 0; i < visibleEdges.length; i++) {
          const e = visibleEdges[i];
          if (rippleMap.edges.has(e.idx)) continue;
          c.moveTo(e.s.x, e.s.y);
          c.lineTo(e.t.x, e.t.y);
        }
        c.stroke();
      }

      // Draw nodes
      const showLabelsZoom = cam.z >= 1.15;
      for (let i = 0; i < visibleNodes.length; i++) {
        const n = visibleNodes[i];
        const isSel = n.id === state.selectedId;
        const isHov = n.id === state.hoverId;
        const inRipple = rippleMap.nodes.has(n.id);
        const dim = hasFocus && !inRipple && !isSel && !isHov;

        c.globalAlpha = dim ? 0.14 : 1;

        // Glow halo for hubs / pillars / selected
        if (isSel || isHov || (n.pillar && !dim) || (n.deg > activeGraph.maxDeg * 0.45 && !dim)) {
          const haloR = n.radius * (isSel ? 3.2 : isHov ? 2.6 : 2.1);
          const g = c.createRadialGradient(n.x, n.y, n.radius * 0.4, n.x, n.y, haloR);
          const hc = isSel ? 'rgba(255,255,255,0.42)' : n.pillar ? 'rgba(167,139,250,0.34)' : n.color + '44';
          g.addColorStop(0, hc);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g;
          c.beginPath();
          c.arc(n.x, n.y, haloR, 0, Math.PI * 2);
          c.fill();
        }

        c.fillStyle = n.color;
        c.beginPath();
        c.arc(n.x, n.y, n.radius * (isSel ? 1.32 : isHov ? 1.2 : 1), 0, Math.PI * 2);
        c.fill();

        if (n.vp || isSel || isHov) {
          c.lineWidth = (isSel ? 2.1 : 1.2) / Math.max(0.7, Math.sqrt(cam.z));
          c.strokeStyle = isSel ? '#ffffff' : isHov ? '#e2e8f0' : PALETTE.vp;
          c.stroke();
        }

        if (isSel || isHov || (inRipple && cam.z > 0.72) || (showLabelsZoom && n.deg >= 3) || (state.dataset === 'concepts' && cam.z > 0.85)) {
          const fs = Math.max(9, Math.min(12, 10.5 / Math.sqrt(Math.max(0.5, cam.z))));
          c.font = `${isSel || isHov ? '600' : '500'} ${fs}px Inter, system-ui, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'top';
          c.fillStyle = isSel || isHov ? '#ffffff' : 'rgba(226,232,240,0.88)';
          const lbl = n.label.length > 20 && !isSel && !isHov ? n.label.slice(0, 18) + '…' : n.label;
          c.fillText(lbl, n.x, n.y + n.radius + 3.5);
        }
      }
      c.globalAlpha = 1;
    }

    function renderEgo(c) {
      const center = egoLayout.center;
      if (!center) return;

      // Concentric guide rings
      c.save();
      c.setLineDash([4, 6]);
      c.lineWidth = 1 / Math.max(0.6, cam.z);
      c.strokeStyle = 'rgba(255,255,255,0.07)';
      [195, 355].forEach(r => {
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.stroke();
      });
      c.setLineDash([]);

      // Directional zone headers
      c.font = '600 10.5px Inter, system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillStyle = 'rgba(56,189,248,0.72)';
      c.fillText('← UPSTREAM PREREQUISITES', -255, -390);
      c.fillStyle = 'rgba(251,146,60,0.78)';
      c.fillText('DOWNSTREAM BLAST RADIUS →', 255, -390);
      if (egoLayout.contrastNodes.length) {
        c.fillStyle = 'rgba(244,114,182,0.78)';
        c.fillText('CONTRAST PAIRS', 0, -295);
      }
      c.restore();

      // Edges
      for (const item of egoLayout.edges) {
        const e = item.e;
        const x0 = e.s.tx, y0 = e.s.ty;
        const x1 = e.t.tx, y1 = e.t.ty;
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5;
        const cx = mx * 0.92;
        const cy = my * 0.92 + (item.dir === 'up' ? -18 : item.dir === 'down' ? 18 : 0);

        const col = item.dir === 'con' ? PALETTE.edgeConHi : e.ty === 'f' ? PALETTE.edgeForeHi : item.dir === 'up' ? PALETTE.edgeUp : PALETTE.edgeDown;
        const touchesCenter = e.sId === center.id || e.tId === center.id;
        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(cx, cy, x1, y1);
        c.strokeStyle = col;
        c.globalAlpha = touchesCenter ? 0.78 : 0.34;
        c.lineWidth = touchesCenter ? 1.8 : 1.05;
        c.stroke();
        c.globalAlpha = 1;

        if (touchesCenter) {
          drawEdgePulse(c, x0, y0, cx, cy, x1, y1, col, 0.45, (e.idx % 11) / 11);
        }
      }

      // Non-overlapping edge concept labels
      c.font = '500 9.5px Inter, system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (const lbl of egoLayout.labels) {
        const rw = lbl.w;
        const rh = lbl.h;
        c.fillStyle = 'rgba(10, 12, 20, 0.88)';
        c.strokeStyle = lbl.color + '66';
        c.lineWidth = 0.8;
        c.beginPath();
        if (c.roundRect) c.roundRect(lbl.x - rw / 2, lbl.y - rh / 2, rw, rh, 4);
        else c.rect(lbl.x - rw / 2, lbl.y - rh / 2, rw, rh);
        c.fill();
        c.stroke();
        c.fillStyle = lbl.color;
        c.fillText(lbl.text, lbl.x, lbl.y);
      }

      // Draw neighbor nodes
      const drawEgoNode = (n, hop, isCenter) => {
        const r = isCenter ? 18 : hop === 1 ? Math.max(7.5, n.radius * 1.15) : Math.max(5.5, n.radius * 0.9);
        const isHov = n.id === state.hoverId;
        const haloR = isCenter ? 46 : r * 2.3;
        const grad = c.createRadialGradient(n.tx, n.ty, r * 0.25, n.tx, n.ty, haloR);
        grad.addColorStop(0, isCenter ? 'rgba(96,165,250,0.48)' : n.color + '55');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = grad;
        c.beginPath();
        c.arc(n.tx, n.ty, haloR, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = isCenter ? '#ffffff' : n.color;
        c.beginPath();
        c.arc(n.tx, n.ty, r * (isHov ? 1.18 : 1), 0, Math.PI * 2);
        c.fill();
        c.lineWidth = isCenter ? 3 : 1.5;
        c.strokeStyle = isCenter ? '#60a5fa' : n.vp ? PALETTE.vp : 'rgba(255,255,255,0.4)';
        c.stroke();

        c.font = `${isCenter ? '700 12.5px' : '500 10.5px'} Inter, system-ui, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'top';
        c.fillStyle = isCenter ? '#ffffff' : '#e2e8f0';
        const lbl = n.label.length > 22 && !isCenter && !isHov ? n.label.slice(0, 20) + '…' : n.label;
        c.fillText(lbl, n.tx, n.ty + r + 5);
      };

      for (const r of egoLayout.upNodes) drawEgoNode(r.node, r.hop, false);
      for (const r of egoLayout.downNodes) drawEgoNode(r.node, r.hop, false);
      for (const r of egoLayout.contrastNodes) drawEgoNode(r.node, 1, false);
      drawEgoNode(center, 0, true);
    }

    function renderLanes(c) {
      const laneLeft = -460;
      const laneRight = 560;
      const focusId = state.selectedId || state.hoverId;
      const hasFocus = !!focusId && rippleMap.nodes.size > 0;

      // Swimlane bands + sparkbars
      for (let i = 0; i < laneMeta.length; i++) {
        const lm = laneMeta[i];
        const y0 = lm.y - lm.h / 2;
        c.fillStyle = i % 2 === 0 ? PALETTE.laneBgA : PALETTE.laneBgB;
        c.fillRect(laneLeft - 170, y0, (laneRight - laneLeft) + 190, lm.h);

        c.strokeStyle = PALETTE.laneLine;
        c.lineWidth = 1 / Math.max(0.5, cam.z);
        c.beginPath();
        c.moveTo(laneLeft - 170, y0 + lm.h);
        c.lineTo(laneRight + 20, y0 + lm.h);
        c.stroke();

        // Section code
        c.font = '700 11px Inter, system-ui, sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillStyle = lm.color;
        c.fillText(lm.sec, laneLeft - 156, lm.y - 8);

        c.font = '500 9.5px Inter, system-ui, sans-serif';
        c.fillStyle = '#7e879c';
        c.fillText(`${lm.count} items`, laneLeft - 156, lm.y + 8);

        // Density sparkbar
        const barW = 72;
        const bx = laneLeft - 88;
        const by = lm.y - 3;
        c.fillStyle = 'rgba(255,255,255,0.08)';
        c.fillRect(bx, by, barW, 6);
        c.fillStyle = lm.color;
        c.fillRect(bx, by, Math.max(2, barW * lm.barNorm), 6);
      }

      // Cross-lane multi-hop ripple arcs
      for (let i = 0; i < visibleEdges.length; i++) {
        const e = visibleEdges[i];
        const isActive = rippleMap.edges.has(e.idx);
        if (hasFocus && !isActive && visibleEdges.length > 500) continue;

        const x0 = e.s.tx, y0 = e.s.ty;
        const x1 = e.t.tx, y1 = e.t.ty;
        const distY = Math.abs(y1 - y0);
        const bulge = Math.min(210, 32 + distY * 0.28 + Math.abs(x1 - x0) * 0.08);
        const cx = (x0 + x1) * 0.5 + (e.s.secIdx <= e.t.secIdx ? bulge * 0.45 : -bulge * 0.45);
        const cy = (y0 + y1) * 0.5;

        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(cx, cy, x1, y1);
        if (isActive) {
          const col = rippleMap.conEdges.has(e.idx)
            ? PALETTE.edgeConHi
            : e.ty === 'f' ? PALETTE.edgeForeHi : rippleMap.upEdges.has(e.idx) ? PALETTE.edgeUp : PALETTE.edgeDown;
          c.strokeStyle = col;
          c.lineWidth = 1.65;
          c.globalAlpha = 0.88;
          c.stroke();
          drawEdgePulse(c, x0, y0, cx, cy, x1, y1, col, 0.5, (e.idx % 13) / 13);
        } else {
          c.strokeStyle = e.ty === 'f' ? 'rgba(251,191,36,0.08)' : 'rgba(130,160,255,0.05)';
          c.lineWidth = 0.7;
          c.globalAlpha = hasFocus ? 0.35 : 0.9;
          c.stroke();
        }
      }
      c.globalAlpha = 1;

      // Constellation nodes with glowing hub halos
      for (let i = 0; i < visibleNodes.length; i++) {
        const n = visibleNodes[i];
        const isSel = n.id === state.selectedId;
        const isHov = n.id === state.hoverId;
        const inRipple = rippleMap.nodes.has(n.id);
        const dim = hasFocus && !inRipple && !isSel && !isHov;
        c.globalAlpha = dim ? 0.16 : 1;

        if (isSel || isHov || (n.isLaneHub && !dim)) {
          const hr = n.radius * (isSel ? 3.5 : 2.5);
          const grad = c.createRadialGradient(n.tx, n.ty, 1, n.tx, n.ty, hr);
          grad.addColorStop(0, isSel ? 'rgba(255,255,255,0.45)' : n.color + '55');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = grad;
          c.beginPath();
          c.arc(n.tx, n.ty, hr, 0, Math.PI * 2);
          c.fill();
        }

        c.fillStyle = n.color;
        c.beginPath();
        c.arc(n.tx, n.ty, n.radius * (isSel ? 1.35 : n.isLaneHub ? 1.15 : 0.88), 0, Math.PI * 2);
        c.fill();

        if (isSel || isHov || n.isLaneHub) {
          c.font = `${isSel || isHov ? '600' : '500'} 9.5px Inter, system-ui, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'top';
          c.fillStyle = isSel || isHov ? '#fff' : 'rgba(226,232,240,0.82)';
          const lbl = n.label.length > 16 && !isSel && !isHov ? n.label.slice(0, 14) + '…' : n.label;
          c.fillText(lbl, n.tx, n.ty + n.radius + 3);
        }
      }
      c.globalAlpha = 1;
    }

    function renderMinimap() {
      if (!miniCanvas || !miniCtx) return;
      const mw = miniCanvas.width / dpr;
      const mh = miniCanvas.height / dpr;
      const mc = miniCtx;
      mc.save();
      mc.setTransform(dpr, 0, 0, dpr, 0, 0);
      mc.clearRect(0, 0, mw, mh);
      mc.fillStyle = 'rgba(8, 10, 16, 0.9)';
      mc.fillRect(0, 0, mw, mh);

      const bw = Math.max(100, worldBounds.maxX - worldBounds.minX);
      const bh = Math.max(100, worldBounds.maxY - worldBounds.minY);
      const scale = Math.min((mw - 12) / bw, (mh - 12) / bh);
      const ox = (mw - bw * scale) * 0.5 - worldBounds.minX * scale;
      const oy = (mh - bh * scale) * 0.5 - worldBounds.minY * scale;

      for (let i = 0; i < visibleNodes.length; i++) {
        const n = visibleNodes[i];
        const p = getNodePos(n);
        const x = p.x * scale + ox;
        const y = p.y * scale + oy;
        mc.fillStyle = n.id === state.selectedId ? '#ffffff' : n.color;
        mc.globalAlpha = n.id === state.selectedId ? 1 : 0.72;
        mc.fillRect(x - 1, y - 1, n.id === state.selectedId ? 3.5 : 2, n.id === state.selectedId ? 3.5 : 2);
      }
      mc.globalAlpha = 1;

      // Active viewport box
      const tl = screenToWorld(0, 0);
      const br = screenToWorld(width, height);
      const rx = tl.x * scale + ox;
      const ry = tl.y * scale + oy;
      const rw = (br.x - tl.x) * scale;
      const rh = (br.y - tl.y) * scale;
      mc.strokeStyle = 'rgba(96, 165, 250, 0.85)';
      mc.fillStyle = 'rgba(96, 165, 250, 0.1)';
      mc.lineWidth = 1.2;
      mc.fillRect(rx, ry, rw, rh);
      mc.strokeRect(rx, ry, rw, rh);
      mc.restore();
    }

    function renderFrame(ts) {
      const dt = Math.min(0.05, (ts - (lastFrameTs || ts)) / 1000 || 0.016);
      lastFrameTs = ts;
      pulseTime += dt;

      // Camera animation (flyTo / fitView)
      if (cam.anim) {
        const u = clamp((ts - cam.anim.t0) / cam.anim.dur, 0, 1);
        const k = easeOutCubic(u);
        cam.x = lerp(cam.anim.sx, cam.anim.tx, k);
        cam.y = lerp(cam.anim.sy, cam.anim.ty, k);
        cam.z = lerp(cam.anim.sz, cam.anim.tz, k);
        if (u >= 1) cam.anim = null;
      } else if (!pointer.panning && (Math.abs(cam.vx) > 0.05 || Math.abs(cam.vy) > 0.05)) {
        cam.x += cam.vx;
        cam.y += cam.vy;
        cam.vx *= 0.88;
        cam.vy *= 0.88;
      }

      stepForce(dt);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      ctx.translate(width / 2, height / 2);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);

      if (state.mode === 'force') renderForce(ctx);
      else if (state.mode === 'ego') renderEgo(ctx);
      else renderLanes(ctx);

      ctx.restore();

      renderMinimap();
      rafId = global.requestAnimationFrame(renderFrame);
    }

    // ---------- UI Updates ----------
    function updateStats() {
      if (!ui.stats) return;
      ui.stats.textContent = `${visibleNodes.length} nodes · ${visibleEdges.length} edges`;
    }

    function updateTooltip(node, sx, sy) {
      if (!ui.tooltip) return;
      if (!node || pointer.panning || pointer.dragNode) {
        ui.tooltip.classList.remove('open');
        return;
      }
      const badge = node.vp ? ' · Voice-Locked' : '';
      const pil = node.pillar ? ' · Pillar' : '';
      ui.tooltip.innerHTML =
        `<div class="ge-tt-title">${escapeHtml(node.label)}${node.kind === 'paragraph' && node.title !== node.label ? ' — ' + escapeHtml(node.title.slice(0, 48)) : ''}</div>` +
        `<div class="ge-tt-meta">${escapeHtml(node.sec)} · Rank ${node.rank} · In ${node.inDeg} / Out ${node.outDeg}${badge}${pil}</div>` +
        (node.summary ? `<div class="ge-tt-body">${escapeHtml(node.summary.slice(0, 150))}${node.summary.length > 150 ? '…' : ''}</div>` : '');
      ui.tooltip.classList.add('open');

      const pad = 14;
      const tw = 270;
      const left = sx + pad + tw > width ? Math.max(8, sx - tw - pad) : sx + pad;
      const top = sy + pad + 110 > height ? Math.max(8, sy - 110 - pad) : sy + pad;
      ui.tooltip.style.left = left + 'px';
      ui.tooltip.style.top = top + 'px';
    }

    function updateQuickCard(node) {
      if (!ui.quickCard) return;
      if (!node) {
        ui.quickCard.classList.remove('open');
        return;
      }
      const tags = [];
      if (node.vp) tags.push(node.kind === 'concept' ? 'Original Framework' : 'Voice-Locked');
      if (node.pillar) tags.push('Pillar');
      if (node.lines) tags.push('L' + node.lines);

      ui.quickCard.innerHTML =
        `<div class="ge-qc-head">
          <div>
            <div class="ge-qc-id">${escapeHtml(node.label)}</div>
            <div class="ge-qc-sub">${escapeHtml(node.subtitle)}${tags.length ? ' · ' + escapeHtml(tags.join(' · ')) : ''}</div>
          </div>
          <button class="ge-qc-close" data-act="close" title="Close">×</button>
        </div>
        ${node.summary ? `<div class="ge-qc-sum">${escapeHtml(node.summary)}</div>` : ''}
        <div class="ge-qc-metrics">
          <div class="ge-qc-m"><strong>${node.outDeg}</strong><span>${node.kind === 'concept' ? 'Prereqs' : 'Upstream'}</span></div>
          <div class="ge-qc-m"><strong>${node.inDeg}</strong><span>Blast Rad.</span></div>
          <div class="ge-qc-m"><strong>${node.rank}</strong><span>${node.kind === 'concept' ? 'Refs' : 'Rank'}</span></div>
        </div>
        <div class="ge-qc-actions">
          <button class="ge-qc-act primary" data-act="xray">Open Para X-Ray</button>
          <button class="ge-qc-act" data-act="lines">Inspect Lines</button>
          <button class="ge-qc-act" data-act="ego">Focus Ego-Graph</button>
        </div>`;
      ui.quickCard.classList.add('open');

      ui.quickCard.querySelector('[data-act="close"]').onclick = () => {
        state.selectedId = null;
        recomputeRipple();
        updateQuickCard(null);
      };
      ui.quickCard.querySelector('[data-act="xray"]').onclick = () => {
        const bus = getBus();
        const pid = node.kind === 'paragraph' ? node.id : (node.pid || node.id);
        bus.selectParagraph(pid);
        bus.navigateTo('xray', pid);
      };
      ui.quickCard.querySelector('[data-act="lines"]').onclick = () => {
        const bus = getBus();
        const pid = node.kind === 'paragraph' ? node.id : (node.pid || node.id);
        bus.selectParagraph(pid);
        bus.navigateTo('lines', pid);
      };
      ui.quickCard.querySelector('[data-act="ego"]').onclick = () => {
        setMode('ego', true);
      };
    }

    function selectNode(node, emitBus) {
      if (!node) {
        state.selectedId = null;
        recomputeRipple();
        updateQuickCard(null);
        return;
      }
      state.selectedId = node.id;
      if (state.mode === 'ego') {
        computeEgoLayout();
        flyToNode(node.id, 0.92);
      }
      recomputeRipple();
      updateQuickCard(node);

      if (emitBus !== false) {
        const bus = getBus();
        if (node.kind === 'paragraph') bus.selectParagraph(node.id);
        else bus.selectConcept(node.id);
        selectListeners.forEach(fn => { try { fn(node); } catch (_) {} });
      }
    }

    function setMode(mode, shouldFit) {
      if (mode !== 'force' && mode !== 'ego' && mode !== 'lanes') return;
      state.mode = mode;
      if (ui.modeBtns) {
        ui.modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
      }
      if (ui.physicsPanel) {
        ui.physicsPanel.classList.toggle('hidden', mode !== 'force' || !state.physicsOpen);
      }
      if (mode === 'ego') {
        computeEgoLayout();
        if (egoLayout.center) updateQuickCard(egoLayout.center);
      } else if (mode === 'lanes') {
        computeLaneLayout();
      } else {
        simAlpha = Math.max(simAlpha, 0.65);
      }
      recomputeRipple();
      if (shouldFit !== false) fitView(true);
    }

    function setDataset(dataset) {
      if (dataset !== 'paragraphs' && dataset !== 'concepts') return;
      if (!graphs[dataset]) return;
      state.dataset = dataset;
      activeGraph = graphs[dataset];
      state.selectedId = null;
      state.hoverId = null;
      if (ui.dsBtns) {
        ui.dsBtns.forEach(b => b.classList.toggle('active', b.dataset.ds === dataset));
      }
      if (ui.searchInput) {
        ui.searchInput.placeholder = dataset === 'paragraphs'
          ? 'Fly to P-ID, heading…'
          : 'Fly to concept, model…';
        ui.searchInput.value = '';
      }
      if (ui.searchDd) ui.searchDd.classList.remove('open');
      recomputeVisibility();
      updateQuickCard(null);
      simAlpha = 1.0;
      fitView(true);
    }

    // ---------- DOM Construction ----------
    function buildDOM(container) {
      container.innerHTML = `
        <div class="ge-root">
          <canvas class="ge-canvas"></canvas>

          <div class="ge-hud-top">
            <div class="ge-glass ge-seg" data-role="modes">
              <button class="ge-btn active" data-mode="force">Force</button>
              <button class="ge-btn" data-mode="ego">Ego Lens</button>
              <button class="ge-btn" data-mode="lanes">Swimlanes</button>
            </div>

            <div class="ge-glass ge-seg" data-role="datasets">
              <button class="ge-btn active" data-ds="paragraphs">Paragraphs</button>
              <button class="ge-btn" data-ds="concepts">Concepts</button>
            </div>

            <div class="ge-search-wrap">
              <span class="ge-search-icon">⌕</span>
              <input type="text" class="ge-search" placeholder="Fly to P-ID, heading…" autocomplete="off" />
              <div class="ge-glass ge-search-dd"></div>
            </div>

            <button class="ge-pill" data-filter="vpOnly">Voice-Locked</button>
            <button class="ge-pill" data-filter="foreOnly">Foreshadows</button>
            <button class="ge-pill" data-filter="pillarsOnly">Pillars</button>

            <div class="ge-glass ge-ripple-ctrl">
              <span>Ripple</span>
              <button class="ge-btn" data-hop="1">1</button>
              <button class="ge-btn active" data-hop="2">2</button>
              <button class="ge-btn" data-hop="3">3</button>
            </div>

            <button class="ge-pill" data-role="toggle-physics" title="Toggle Physics">Physics</button>
            <div class="ge-glass ge-stats">0 nodes · 0 edges</div>
          </div>

          <div class="ge-glass ge-physics-panel">
            <div class="ge-slider-row">
              <div><span>Repulsion</span><span data-val="repulsion">520</span></div>
              <input type="range" min="150" max="1200" step="10" value="520" data-phys="repulsion" />
            </div>
            <div class="ge-slider-row">
              <div><span>Link Distance</span><span data-val="linkDistance">58</span></div>
              <input type="range" min="25" max="140" step="1" value="58" data-phys="linkDistance" />
            </div>
            <div class="ge-slider-row">
              <div><span>Cluster Pull</span><span data-val="clusterPull">0.085</span></div>
              <input type="range" min="0.01" max="0.25" step="0.005" value="0.085" data-phys="clusterPull" />
            </div>
            <div class="ge-slider-row">
              <div><span>Min Rank</span><span data-val="minRank">0</span></div>
              <input type="range" min="0" max="10" step="1" value="0" data-phys="minRank" />
            </div>
          </div>

          <div class="ge-glass ge-quick-card"></div>
          <div class="ge-glass ge-tooltip"></div>

          <div class="ge-glass ge-zoom-bar">
            <button class="ge-btn" data-zoom="in" title="Zoom in">+</button>
            <button class="ge-btn" data-zoom="out" title="Zoom out">−</button>
            <button class="ge-btn" data-zoom="fit" title="Fit view">⤢</button>
          </div>

          <div class="ge-glass ge-minimap-wrap">
            <canvas class="ge-minimap"></canvas>
          </div>

          <div class="ge-glass ge-legend">
            <span><i class="ge-dot" style="background:#38bdf8"></i>Upstream</span>
            <span><i class="ge-dot" style="background:#fb923c"></i>Blast Radius</span>
            <span><i class="ge-dot" style="background:#fbbf24"></i>Foreshadow</span>
            <span><i class="ge-dot" style="background:#f472b6"></i>Contrast</span>
            <span><i class="ge-dot" style="background:#34d399"></i>Voice-Locked</span>
            <span><i class="ge-dot" style="background:#a78bfa"></i>Pillar</span>
          </div>
        </div>
      `;

      root = container.querySelector('.ge-root');
      canvas = root.querySelector('.ge-canvas');
      ctx = canvas.getContext('2d');
      miniCanvas = root.querySelector('.ge-minimap');
      miniCtx = miniCanvas.getContext('2d');

      ui.modeBtns = Array.from(root.querySelectorAll('[data-mode]'));
      ui.dsBtns = Array.from(root.querySelectorAll('[data-ds]'));
      ui.searchInput = root.querySelector('.ge-search');
      ui.searchDd = root.querySelector('.ge-search-dd');
      ui.filterBtns = Array.from(root.querySelectorAll('[data-filter]'));
      ui.hopBtns = Array.from(root.querySelectorAll('[data-hop]'));
      ui.physicsPanel = root.querySelector('.ge-physics-panel');
      ui.togglePhysics = root.querySelector('[data-role="toggle-physics"]');
      ui.quickCard = root.querySelector('.ge-quick-card');
      ui.tooltip = root.querySelector('.ge-tooltip');
      ui.stats = root.querySelector('.ge-stats');
      ui.minRankSlider = root.querySelector('[data-phys="minRank"]');
    }

    // ---------- Event Wiring ----------
    function bindEvents() {
      ui.modeBtns.forEach(btn => {
        btn.addEventListener('click', () => setMode(btn.dataset.mode, true));
      });
      ui.dsBtns.forEach(btn => {
        btn.addEventListener('click', () => setDataset(btn.dataset.ds));
      });
      ui.filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.filter;
          state.filters[key] = !state.filters[key];
          const cls = key === 'vpOnly' ? 'active-vp' : key === 'foreOnly' ? 'active-fore' : 'active-pil';
          btn.classList.toggle(cls, state.filters[key]);
          recomputeVisibility();
        });
      });
      ui.hopBtns.forEach(btn => {
        btn.addEventListener('click', () => {
          state.rippleDepth = Number(btn.dataset.hop);
          ui.hopBtns.forEach(b => b.classList.toggle('active', b === btn));
          if (state.mode === 'ego') computeEgoLayout();
          recomputeRipple();
        });
      });
      ui.togglePhysics.addEventListener('click', () => {
        state.physicsOpen = !state.physicsOpen;
        ui.physicsPanel.classList.toggle('hidden', state.mode !== 'force' || !state.physicsOpen);
      });

      root.querySelectorAll('[data-phys]').forEach(slider => {
        slider.addEventListener('input', () => {
          const k = slider.dataset.phys;
          const v = Number(slider.value);
          const readout = root.querySelector(`[data-val="${k}"]`);
          if (readout) readout.textContent = String(v);
          if (k === 'minRank') {
            state.filters.minRank = v;
            recomputeVisibility();
          } else {
            state.physics[k] = v;
            simAlpha = Math.max(simAlpha, 0.72);
          }
        });
      });

      root.querySelectorAll('[data-zoom]').forEach(btn => {
        btn.addEventListener('click', () => {
          const act = btn.dataset.zoom;
          if (act === 'fit') fitView(true);
          else {
            const factor = act === 'in' ? 1.28 : 0.78;
            cam.anim = {
              sx: cam.x, sy: cam.y, sz: cam.z,
              tx: cam.x, ty: cam.y, tz: clamp(cam.z * factor, 0.16, 4.0),
              t0: performance.now(), dur: 180
            };
          }
        });
      });

      // Search-to-fly-to-node
      function runSearch() {
        const q = ui.searchInput.value.trim().toLowerCase();
        if (!q || !activeGraph) {
          ui.searchDd.classList.remove('open');
          searchMatches = [];
          return;
        }
        const hits = [];
        for (const n of activeGraph.nodes) {
          const score = n.id.toLowerCase() === q ? 100
            : n.id.toLowerCase().startsWith(q) ? 60
            : n.id.toLowerCase().includes(q) ? 40
            : n.title.toLowerCase().includes(q) ? 25
            : n.summary.toLowerCase().includes(q) ? 10 : 0;
          if (score > 0) hits.push({ n, score });
        }
        hits.sort((a, b) => b.score - a.score || b.n.deg - a.n.deg);
        searchMatches = hits.slice(0, 12).map(h => h.n);
        searchCursor = searchMatches.length ? 0 : -1;

        if (!searchMatches.length) {
          ui.searchDd.innerHTML = `<div class="ge-search-item"><span style="color:#64748b">No matches</span></div>`;
        } else {
          ui.searchDd.innerHTML = searchMatches.map((n, i) =>
            `<div class="ge-search-item ${i === 0 ? 'hi' : ''}" data-id="${escapeHtml(n.id)}">
              <span>${escapeHtml(n.label.slice(0, 26))}</span>
              <small>${escapeHtml(n.sec)} · d${n.deg}</small>
            </div>`
          ).join('');
          ui.searchDd.querySelectorAll('[data-id]').forEach(el => {
            el.addEventListener('mousedown', ev => {
              ev.preventDefault();
              const target = activeGraph.nodeById.get(el.dataset.id);
              if (target) {
                selectNode(target, true);
                flyToNode(target.id);
              }
              ui.searchDd.classList.remove('open');
            });
          });
        }
        ui.searchDd.classList.add('open');
      }

      ui.searchInput.addEventListener('input', runSearch);
      ui.searchInput.addEventListener('focus', () => { if (ui.searchInput.value.trim()) runSearch(); });
      ui.searchInput.addEventListener('blur', () => { setTimeout(() => ui.searchDd.classList.remove('open'), 140); });
      ui.searchInput.addEventListener('keydown', ev => {
        if (!searchMatches.length) return;
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          searchCursor = (searchCursor + 1) % searchMatches.length;
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          searchCursor = (searchCursor - 1 + searchMatches.length) % searchMatches.length;
        } else if (ev.key === 'Enter' && searchCursor >= 0) {
          ev.preventDefault();
          const target = searchMatches[searchCursor];
          selectNode(target, true);
          flyToNode(target.id);
          ui.searchDd.classList.remove('open');
          ui.searchInput.blur();
          return;
        } else if (ev.key === 'Escape') {
          ui.searchDd.classList.remove('open');
          ui.searchInput.blur();
          return;
        }
        ui.searchDd.querySelectorAll('.ge-search-item').forEach((el, i) => el.classList.toggle('hi', i === searchCursor));
      });

      // Canvas pointer interactions
      canvas.addEventListener('pointerdown', ev => {
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        pointer.down = true;
        pointer.moved = false;
        pointer.downX = pointer.lastX = sx;
        pointer.downY = pointer.lastY = sy;
        cam.anim = null;
        cam.vx = 0; cam.vy = 0;

        const hit = hitTestNode(sx, sy);
        if (hit && state.mode === 'force') {
          pointer.dragNode = hit;
          simAlpha = Math.max(simAlpha, 0.35);
        } else {
          pointer.panning = true;
        }
        canvas.setPointerCapture(ev.pointerId);
      });

      canvas.addEventListener('pointermove', ev => {
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        pointer.sx = sx; pointer.sy = sy;

        if (pointer.down) {
          const dx = sx - pointer.lastX;
          const dy = sy - pointer.lastY;
          if (Math.abs(sx - pointer.downX) + Math.abs(sy - pointer.downY) > 4) pointer.moved = true;

          if (pointer.dragNode) {
            const w = screenToWorld(sx, sy);
            pointer.dragNode.x = w.x;
            pointer.dragNode.y = w.y;
            simAlpha = Math.max(simAlpha, 0.25);
          } else if (pointer.panning) {
            cam.x -= dx / cam.z;
            cam.y -= dy / cam.z;
            cam.vx = -dx / cam.z;
            cam.vy = -dy / cam.z;
          }
          pointer.lastX = sx;
          pointer.lastY = sy;
          updateTooltip(null, sx, sy);
        } else {
          const hit = hitTestNode(sx, sy);
          const nextHover = hit ? hit.id : null;
          if (nextHover !== state.hoverId) {
            state.hoverId = nextHover;
            canvas.style.cursor = hit ? 'pointer' : 'grab';
            if (!state.selectedId) recomputeRipple();
          }
          updateTooltip(hit, sx, sy);
        }
      });

      canvas.addEventListener('pointerup', ev => {
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        if (!pointer.moved) {
          const hit = hitTestNode(sx, sy);
          if (hit) selectNode(hit, true);
          else {
            state.selectedId = null;
            recomputeRipple();
            updateQuickCard(null);
          }
        }
        pointer.down = false;
        pointer.dragNode = null;
        pointer.panning = false;
        try { canvas.releasePointerCapture(ev.pointerId); } catch (_) {}
      });

      canvas.addEventListener('pointerleave', () => {
        state.hoverId = null;
        updateTooltip(null, 0, 0);
      });

      // Double-click -> Open Para X-Ray
      canvas.addEventListener('dblclick', ev => {
        const rect = canvas.getBoundingClientRect();
        const hit = hitTestNode(ev.clientX - rect.left, ev.clientY - rect.top);
        if (!hit) { fitView(true); return; }
        selectNode(hit, true);
        const bus = getBus();
        const pid = hit.kind === 'paragraph' ? hit.id : (hit.pid || hit.id);
        bus.navigateTo('xray', pid);
      });

      // Wheel zoom anchored to cursor
      canvas.addEventListener('wheel', ev => {
        ev.preventDefault();
        cam.anim = null;
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const before = screenToWorld(sx, sy);
        const factor = Math.exp(-ev.deltaY * 0.0012);
        cam.z = clamp(cam.z * factor, 0.14, 4.2);
        const after = screenToWorld(sx, sy);
        cam.x += before.x - after.x;
        cam.y += before.y - after.y;
      }, { passive: false });

      // Minimap click/drag to pan camera
      function panFromMinimap(ev) {
        const rect = miniCanvas.getBoundingClientRect();
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        const mw = rect.width;
        const mh = rect.height;
        const bw = Math.max(100, worldBounds.maxX - worldBounds.minX);
        const bh = Math.max(100, worldBounds.maxY - worldBounds.minY);
        const scale = Math.min((mw - 12) / bw, (mh - 12) / bh);
        const ox = (mw - bw * scale) * 0.5 - worldBounds.minX * scale;
        const oy = (mh - bh * scale) * 0.5 - worldBounds.minY * scale;
        cam.anim = null;
        cam.x = (mx - ox) / scale;
        cam.y = (my - oy) / scale;
      }

      miniCanvas.addEventListener('pointerdown', ev => {
        pointer.miniDrag = true;
        panFromMinimap(ev);
        miniCanvas.setPointerCapture(ev.pointerId);
      });
      miniCanvas.addEventListener('pointermove', ev => {
        if (pointer.miniDrag) panFromMinimap(ev);
      });
      miniCanvas.addEventListener('pointerup', ev => {
        pointer.miniDrag = false;
        try { miniCanvas.releasePointerCapture(ev.pointerId); } catch (_) {}
      });
    }

    function handleResize() {
      if (!root || !canvas) return;
      const rect = root.getBoundingClientRect();
      width = Math.max(100, rect.width);
      height = Math.max(100, rect.height);
      dpr = Math.min(2, global.devicePixelRatio || 1);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';

      if (miniCanvas) {
        const mr = miniCanvas.parentElement.getBoundingClientRect();
        miniCanvas.width = Math.round(Math.max(1, mr.width) * dpr);
        miniCanvas.height = Math.round(Math.max(1, mr.height) * dpr);
      }
    }

    // ---------- Public API ----------
    return {
      mount(container, data) {
        this.destroy();
        const el = typeof container === 'string' ? document.querySelector(container) : container;
        if (!el) throw new Error('GraphEngine.mount: container not found');
        if (typeof document !== 'undefined') ensureStyles();

        rawData = data || global.DATA || { paragraphs: [], edges: [], lexicon: [], sections: DEFAULT_SECTIONS };
        const sections = normalizeSections(rawData.sections);
        graphs.paragraphs = buildParagraphGraph(rawData, sections);
        graphs.concepts = buildConceptGraph(rawData, sections);
        activeGraph = graphs[state.dataset];

        buildDOM(el);
        if (ui.minRankSlider) ui.minRankSlider.max = String(Math.max(1, Math.ceil(activeGraph.maxRank)));

        bindEvents();
        handleResize();
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(handleResize);
          resizeObserver.observe(root);
        }

        recomputeVisibility();
        simAlpha = 1.0;
        // Pre-warm physics slightly so first frame looks structured immediately
        for (let i = 0; i < 42; i++) stepForce(0.016);
        fitView(false);

        lastFrameTs = performance.now();
        rafId = global.requestAnimationFrame(renderFrame);
        return this;
      },

      setMode(mode) { setMode(mode, true); return this; },
      setDataset(dataset) { setDataset(dataset); return this; },
      fitView() { fitView(true); return this; },

      focusNode(id, opts) {
        if (!activeGraph) return false;
        const n = activeGraph.nodeById.get(String(id));
        if (!n) return false;
        if (opts && opts.mode) setMode(opts.mode, false);
        selectNode(n, false);
        flyToNode(n.id, opts && opts.zoom);
        return true;
      },

      selectParagraph(pid) {
        if (state.dataset !== 'paragraphs') setDataset('paragraphs');
        return this.focusNode(pid);
      },

      selectConcept(term) {
        if (state.dataset !== 'concepts') setDataset('concepts');
        return this.focusNode(term);
      },

      onSelect(fn) {
        if (typeof fn === 'function') selectListeners.push(fn);
        return this;
      },

      destroy() {
        if (rafId != null) { global.cancelAnimationFrame(rafId); rafId = null; }
        if (resizeObserver) { resizeObserver.disconnect(); resizeObserver = null; }
        selectListeners = [];
      },

      // Expose graph builders for unit testing / diagnostics
      _debug: { normalizeSections, buildParagraphGraph, buildConceptGraph, getState: () => state }
    };
  }

  global.GraphEngine = createEngineInstance();
})(typeof window !== 'undefined' ? window : globalThis);
