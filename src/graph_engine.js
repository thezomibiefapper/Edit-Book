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

  const THEMES = {
    obsidian: {
      name: 'obsidian',
      isLight: false,
      bg: '#09090b',
      bgCore: '#141311',
      grid: 'rgba(245, 241, 232, 0.036)',
      laneBgA: 'rgba(245, 241, 232, 0.022)',
      laneBgB: 'rgba(245, 241, 232, 0.006)',
      laneLine: 'rgba(245, 241, 232, 0.075)',
      laneBarTrack: 'rgba(245, 241, 232, 0.09)',
      laneCountText: '#a8a29e',
      text: '#f5f1e8',
      textMuted: 'rgba(245, 241, 232, 0.86)',
      muted: '#a8a29e',
      dim: '#57534e',
      labelHalo: 'rgba(9, 9, 11, 0.90)',
      edgeDep: 'rgba(186, 174, 152, 0.22)',
      edgeDepDim: 'rgba(186, 174, 152, 0.055)',
      edgeFore: 'rgba(229, 184, 105, 0.38)',
      edgeForeDim: 'rgba(229, 184, 105, 0.12)',
      edgeCon: 'rgba(244, 114, 182, 0.34)',
      edgeUp: '#e5b869',     // burnished gold - upstream prerequisites
      edgeDown: '#ea7c42',   // ember - downstream blast radius
      edgeForeHi: '#f5c76b', // radiant gold - foreshadows
      edgeConHi: '#f472b6',  // rose - contrast pair
      pillar: '#c4b5fd',     // luminous violet
      framework: '#2dd4bf',  // teal
      vp: '#34d399',         // emerald
      selected: '#f5f1e8',
      selectedFill: '#f5f1e8',
      selectedStroke: '#e5b869',
      selectedGlow: 'rgba(229, 184, 105, 0.42)',
      hoverStroke: '#f5f1e8',
      nodeStroke: 'rgba(245, 241, 232, 0.36)',
      nodeRimLight: 'rgba(255, 250, 240, 0.36)',
      accent: '#e5b869',
      egoRing: 'rgba(245, 241, 232, 0.12)',
      egoRingMinor: 'rgba(245, 241, 232, 0.055)',
      egoUpLabel: 'rgba(229, 184, 105, 0.90)',
      egoDownLabel: 'rgba(234, 124, 66, 0.92)',
      egoConLabel: 'rgba(244, 114, 182, 0.90)',
      egoBadgeBg: 'rgba(15, 14, 13, 0.92)',
      egoCenterHalo: 'rgba(229, 184, 105, 0.44)',
      egoCenterFill: '#f5f1e8',
      egoCenterRing: '#e5b869',
      egoCenterText: '#f5f1e8',
      miniBg: 'rgba(9, 9, 11, 0.94)',
      miniVpStroke: 'rgba(229, 184, 105, 0.90)',
      miniVpFill: 'rgba(229, 184, 105, 0.14)',
      miniSel: '#f5f1e8',
      pillarGlow: 'rgba(196, 181, 253, 0.32)',
      pillarRing: 'rgba(196, 181, 253, 0.86)',
      sectionColors: [
        '#a8a29e', '#d6b479',
        '#e5b869', '#d4a359', '#5eead4', '#34d399', '#86efac', '#bef264', '#facc15',
        '#fbbf24', '#fb923c', '#f87171', '#fb7185', '#f472b6', '#e879f9', '#c084fc',
        '#a78bfa', '#93c5fd'
      ],
      catColors: {
        original_framework: '#2dd4bf',
        framework: '#2dd4bf',
        pillar: '#c4b5fd',
        method: '#e5b869',
        principle: '#d6b479',
        contrast: '#f472b6',
        heuristic: '#fb923c'
      }
    },
    parchment: {
      name: 'parchment',
      isLight: true,
      bg: '#f6f1e7',
      bgCore: '#fbf8f1',
      grid: 'rgba(104, 78, 44, 0.08)',
      laneBgA: 'rgba(120, 82, 34, 0.052)',
      laneBgB: 'rgba(120, 82, 34, 0.016)',
      laneLine: 'rgba(104, 78, 44, 0.18)',
      laneBarTrack: 'rgba(104, 78, 44, 0.16)',
      laneCountText: '#574c40',
      text: '#1c1917',
      textMuted: 'rgba(28, 25, 23, 0.90)',
      muted: '#574c40',
      dim: '#a89b8b',
      labelHalo: 'rgba(246, 241, 231, 0.95)',
      edgeDep: 'rgba(120, 82, 34, 0.24)',
      edgeDepDim: 'rgba(120, 82, 34, 0.08)',
      edgeFore: 'rgba(161, 98, 7, 0.42)',
      edgeForeDim: 'rgba(161, 98, 7, 0.14)',
      edgeCon: 'rgba(157, 23, 77, 0.30)',
      edgeUp: '#0f5c8a',     // archival prussian blue - upstream prerequisites
      edgeDown: '#b45309',   // burnt sienna/amber - downstream blast radius
      edgeForeHi: '#92400e', // antiqued umber-gold - foreshadows
      edgeConHi: '#9d174d',  // deep carmine - contrast pair
      pillar: '#6d28d9',     // royal violet ink
      framework: '#0f766e',  // verdigris teal
      vp: '#047857',         // archival emerald
      selected: '#1c1917',
      selectedFill: '#1c1917',
      selectedStroke: '#8f5a1e',
      selectedGlow: 'rgba(143, 90, 30, 0.30)',
      hoverStroke: '#1c1917',
      nodeStroke: 'rgba(28, 25, 23, 0.36)',
      nodeRimLight: 'rgba(255, 252, 245, 0.50)',
      accent: '#8f5a1e',
      egoRing: 'rgba(104, 78, 44, 0.24)',
      egoRingMinor: 'rgba(104, 78, 44, 0.12)',
      egoUpLabel: '#0f5c8a',
      egoDownLabel: '#9a3412',
      egoConLabel: '#9d174d',
      egoBadgeBg: 'rgba(251, 247, 239, 0.96)',
      egoCenterHalo: 'rgba(143, 90, 30, 0.28)',
      egoCenterFill: '#1c1917',
      egoCenterRing: '#9a6523',
      egoCenterText: '#1c1917',
      miniBg: 'rgba(242, 234, 219, 0.97)',
      miniVpStroke: '#1c1917',
      miniVpFill: 'rgba(120, 82, 34, 0.12)',
      miniSel: '#1c1917',
      pillarGlow: 'rgba(109, 40, 217, 0.22)',
      pillarRing: 'rgba(109, 40, 217, 0.85)',
      sectionColors: [
        '#57534e', '#1d4ed8',
        '#0369a1', '#0e7490', '#0f766e', '#047857', '#15803d', '#4d7c0f', '#a16207',
        '#b45309', '#c2410c', '#b91c1c', '#be123c', '#9d174d', '#86198f', '#6b21a8',
        '#5b21b6', '#3730a3'
      ],
      catColors: {
        original_framework: '#0f766e',
        framework: '#0f766e',
        pillar: '#6d28d9',
        method: '#0369a1',
        principle: '#1d4ed8',
        contrast: '#9d174d',
        heuristic: '#b45309'
      }
    },
    midnight: {
      name: 'midnight',
      isLight: false,
      bg: '#060b14',
      bgCore: '#0c1626',
      grid: 'rgba(125, 211, 252, 0.05)',
      laneBgA: 'rgba(56, 189, 248, 0.03)',
      laneBgB: 'rgba(56, 189, 248, 0.008)',
      laneLine: 'rgba(125, 211, 252, 0.095)',
      laneBarTrack: 'rgba(148, 163, 184, 0.13)',
      laneCountText: '#94a3b8',
      text: '#e2e8f0',
      textMuted: 'rgba(226, 232, 240, 0.88)',
      muted: '#94a3b8',
      dim: '#475569',
      labelHalo: 'rgba(6, 11, 20, 0.92)',
      edgeDep: 'rgba(56, 189, 248, 0.20)',
      edgeDepDim: 'rgba(56, 189, 248, 0.05)',
      edgeFore: 'rgba(251, 191, 36, 0.34)',
      edgeForeDim: 'rgba(251, 191, 36, 0.11)',
      edgeCon: 'rgba(244, 114, 182, 0.32)',
      edgeUp: '#38bdf8',     // optical cyan - upstream prerequisites
      edgeDown: '#fbbf24',   // solar amber - downstream blast radius
      edgeForeHi: '#fde047', // bright solar gold - foreshadows
      edgeConHi: '#f472b6',  // neon rose - contrast pair
      pillar: '#a78bfa',     // astral violet
      framework: '#2dd4bf',  // aqua teal
      vp: '#34d399',         // emerald
      selected: '#f8fafc',
      selectedFill: '#f8fafc',
      selectedStroke: '#38bdf8',
      selectedGlow: 'rgba(56, 189, 248, 0.44)',
      hoverStroke: '#e2e8f0',
      nodeStroke: 'rgba(226, 232, 240, 0.36)',
      nodeRimLight: 'rgba(224, 242, 254, 0.40)',
      accent: '#38bdf8',
      egoRing: 'rgba(125, 211, 252, 0.14)',
      egoRingMinor: 'rgba(125, 211, 252, 0.06)',
      egoUpLabel: 'rgba(56, 189, 248, 0.90)',
      egoDownLabel: 'rgba(251, 191, 36, 0.92)',
      egoConLabel: 'rgba(244, 114, 182, 0.90)',
      egoBadgeBg: 'rgba(7, 13, 24, 0.92)',
      egoCenterHalo: 'rgba(56, 189, 248, 0.46)',
      egoCenterFill: '#f8fafc',
      egoCenterRing: '#38bdf8',
      egoCenterText: '#f8fafc',
      miniBg: 'rgba(5, 10, 20, 0.95)',
      miniVpStroke: 'rgba(56, 189, 248, 0.90)',
      miniVpFill: 'rgba(56, 189, 248, 0.14)',
      miniSel: '#f8fafc',
      pillarGlow: 'rgba(167, 139, 250, 0.34)',
      pillarRing: 'rgba(167, 139, 250, 0.86)',
      sectionColors: [
        '#94a3b8', '#60a5fa',
        '#38bdf8', '#22d3ee', '#2dd4bf', '#34d399', '#4ade80', '#a3e635', '#facc15',
        '#fbbf24', '#fb923c', '#f87171', '#fb7185', '#f472b6', '#e879f9', '#c084fc',
        '#a78bfa', '#818cf8'
      ],
      catColors: {
        original_framework: '#2dd4bf',
        framework: '#2dd4bf',
        pillar: '#a78bfa',
        method: '#38bdf8',
        principle: '#60a5fa',
        contrast: '#f472b6',
        heuristic: '#fbbf24'
      }
    }
  };

  function getThemeName() {
    if (typeof document === 'undefined' || !document.documentElement) return 'obsidian';
    const raw = (document.documentElement.getAttribute('data-theme') || '').trim().toLowerCase();
    if (raw === 'parchment' || raw === 'midnight' || raw === 'obsidian') return raw;
    return 'obsidian';
  }

  function getPalette() {
    return THEMES[getThemeName()] || THEMES.obsidian;
  }

  let PALETTE = getPalette();
  const SECTION_COLORS = THEMES.obsidian.sectionColors;

  function resolveNodeColor(node, pal) {
    if (node.kind === 'concept') {
      const catLow = String(node.cat || '').toLowerCase();
      if (pal.catColors && pal.catColors[catLow]) return pal.catColors[catLow];
    }
    return pal.sectionColors[node.secIdx % pal.sectionColors.length];
  }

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
        background: radial-gradient(circle at 50% 35%, var(--graph-bg-core, #141311) 0%, var(--graph-bg-edge, #09090b) 74%);
        color: var(--ink-primary, #f5f1e8); overflow: hidden; font-family: var(--font-sans, Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
        user-select: none; -webkit-user-select: none;
      }
      .ge-root[data-ge-theme="parchment"] {
        background: radial-gradient(circle at 50% 35%, #fbf8f1 0%, #f6f1e7 74%);
        color: #1c1917;
      }
      .ge-root[data-ge-theme="midnight"] {
        background: radial-gradient(circle at 50% 35%, #0c1626 0%, #060b14 74%);
        color: #e2e8f0;
      }
      .ge-canvas { display: block; width: 100%; height: 100%; cursor: grab; touch-action: none; }
      .ge-canvas:active { cursor: grabbing; }
      .ge-hud-top {
        position: absolute; top: 12px; left: 12px; right: 12px; z-index: 20;
        display: flex; flex-wrap: wrap; align-items: center; gap: 8px; pointer-events: none;
      }
      .ge-hud-top > * { pointer-events: auto; }
      .ge-glass {
        background: var(--bg-panel-elevated, rgba(16, 15, 14, 0.84)); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
        border: 1px solid var(--border-subtle, rgba(245, 241, 232, 0.1)); border-radius: 10px;
        box-shadow: var(--shadow-card, 0 8px 28px rgba(0, 0, 0, 0.44));
      }
      .ge-root[data-ge-theme="parchment"] .ge-glass {
        background: rgba(251, 247, 239, 0.90);
        border-color: rgba(104, 78, 44, 0.22);
        box-shadow: 0 6px 22px rgba(68, 48, 22, 0.12);
      }
      .ge-root[data-ge-theme="midnight"] .ge-glass {
        background: rgba(9, 16, 30, 0.84);
        border-color: rgba(125, 211, 252, 0.14);
        box-shadow: 0 8px 28px rgba(2, 6, 14, 0.54);
      }
      .ge-seg { display: inline-flex; padding: 3px; gap: 2px; }
      .ge-btn {
        appearance: none; border: 0; background: transparent; color: var(--ink-secondary, #a8a29e);
        font-size: 12px; font-weight: 500; padding: 5px 10px; border-radius: 7px;
        cursor: pointer; transition: background 0.15s, color 0.15s; white-space: nowrap;
      }
      .ge-btn:hover { background: var(--bg-surface-hover, rgba(245,241,232,0.08)); color: var(--ink-primary, #f5f1e8); }
      .ge-btn.active { background: var(--accent-gold-dim, rgba(229, 184, 105, 0.2)); color: var(--ink-gold, #e5b869); box-shadow: inset 0 0 0 1px var(--border-strong, rgba(229,184,105,0.38)); }
      .ge-root[data-ge-theme="parchment"] .ge-btn { color: #574c40; }
      .ge-root[data-ge-theme="parchment"] .ge-btn:hover { background: rgba(120, 82, 34, 0.1); color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-btn.active { background: rgba(143, 90, 30, 0.14); color: #78350f; box-shadow: inset 0 0 0 1px rgba(143, 90, 30, 0.36); }
      .ge-root[data-ge-theme="midnight"] .ge-btn { color: #94a3b8; }
      .ge-root[data-ge-theme="midnight"] .ge-btn:hover { background: rgba(56, 189, 248, 0.12); color: #f8fafc; }
      .ge-root[data-ge-theme="midnight"] .ge-btn.active { background: rgba(56, 189, 248, 0.2); color: #7dd3fc; box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.38); }
      .ge-pill {
        appearance: none; border: 1px solid var(--border-subtle, rgba(245,241,232,0.12)); background: var(--bg-card, rgba(16,15,14,0.78));
        color: var(--ink-secondary, #a8a29e); font-size: 11px; font-weight: 500; padding: 5px 9px; border-radius: 999px;
        cursor: pointer; transition: all 0.15s; backdrop-filter: blur(10px);
      }
      .ge-pill:hover { border-color: var(--border-strong, rgba(245,241,232,0.26)); color: var(--ink-primary, #f5f1e8); }
      .ge-root[data-ge-theme="parchment"] .ge-pill { background: rgba(251, 247, 239, 0.88); border-color: rgba(104, 78, 44, 0.22); color: #574c40; }
      .ge-root[data-ge-theme="parchment"] .ge-pill:hover { border-color: rgba(104, 78, 44, 0.45); color: #1c1917; }
      .ge-pill.active-vp { background: rgba(52,211,153,0.18); border-color: rgba(52,211,153,0.5); color: #6ee7b7; }
      .ge-pill.active-fore { background: rgba(251,191,36,0.18); border-color: rgba(251,191,36,0.5); color: #fde68a; }
      .ge-pill.active-pil { background: rgba(167,139,250,0.2); border-color: rgba(167,139,250,0.5); color: #ddd6fe; }
      .ge-root[data-ge-theme="parchment"] .ge-pill.active-vp { background: rgba(4,120,87,0.12); border-color: rgba(4,120,87,0.45); color: #065f46; }
      .ge-root[data-ge-theme="parchment"] .ge-pill.active-fore { background: rgba(180,83,9,0.12); border-color: rgba(180,83,9,0.45); color: #92400e; }
      .ge-root[data-ge-theme="parchment"] .ge-pill.active-pil { background: rgba(109,40,217,0.11); border-color: rgba(109,40,217,0.42); color: #5b21b6; }
      .ge-search-wrap { position: relative; min-width: 190px; max-width: 260px; flex: 0 1 220px; }
      .ge-search {
        width: 100%; box-sizing: border-box; background: var(--bg-input, rgba(16,15,14,0.84)); color: var(--ink-primary, #f5f1e8);
        border: 1px solid var(--border-subtle, rgba(245,241,232,0.12)); border-radius: 8px; padding: 6px 10px 6px 26px;
        font-size: 12px; outline: none; transition: border-color 0.15s;
      }
      .ge-search:focus { border-color: var(--accent-gold, #e5b869); }
      .ge-root[data-ge-theme="parchment"] .ge-search { background: #fbf8f1; color: #1c1917; border-color: rgba(104, 78, 44, 0.25); }
      .ge-root[data-ge-theme="parchment"] .ge-search:focus { border-color: #8f5a1e; }
      .ge-search-icon {
        position: absolute; left: 9px; top: 50%; transform: translateY(-50%);
        font-size: 12px; color: var(--ink-muted, #78716c); pointer-events: none;
      }
      .ge-search-dd {
        position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 40;
        max-height: 240px; overflow-y: auto; display: none; padding: 4px;
      }
      .ge-search-dd.open { display: block; }
      .ge-search-item {
        padding: 6px 8px; border-radius: 6px; cursor: pointer; font-size: 12px;
        display: flex; justify-content: space-between; align-items: center; gap: 8px;
        color: var(--ink-primary, #f5f1e8);
      }
      .ge-search-item:hover, .ge-search-item.hi { background: var(--accent-gold-dim, rgba(229,184,105,0.18)); }
      .ge-search-item small { color: var(--ink-muted, #a8a29e); font-size: 10px; font-variant-numeric: tabular-nums; }
      .ge-root[data-ge-theme="parchment"] .ge-search-item { color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-search-item:hover,
      .ge-root[data-ge-theme="parchment"] .ge-search-item.hi { background: rgba(143, 90, 30, 0.14); }
      .ge-root[data-ge-theme="parchment"] .ge-search-item small { color: #574c40; }
      .ge-ripple-ctrl { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; font-size: 11px; color: var(--ink-secondary, #a8a29e); }
      .ge-stats {
        margin-left: auto; font-size: 11px; color: var(--ink-secondary, #a8a29e); padding: 5px 9px;
        font-variant-numeric: tabular-nums;
      }
      .ge-physics-panel {
        position: absolute; top: 58px; left: 12px; z-index: 18; width: 220px; padding: 10px 12px;
        display: flex; flex-direction: column; gap: 8px; transition: opacity 0.18s, transform 0.18s;
      }
      .ge-physics-panel.hidden { opacity: 0; pointer-events: none; transform: translateY(-6px); }
      .ge-slider-row { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--ink-secondary, #a8a29e); }
      .ge-slider-row > div { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; }
      .ge-slider-row input[type="range"] { width: 100%; accent-color: var(--accent-gold, #e5b869); cursor: pointer; margin: 0; height: 4px; }
      .ge-root[data-ge-theme="parchment"] .ge-slider-row,
      .ge-root[data-ge-theme="parchment"] .ge-ripple-ctrl,
      .ge-root[data-ge-theme="parchment"] .ge-stats,
      .ge-root[data-ge-theme="parchment"] .ge-legend { color: #4a4035; }
      .ge-root[data-ge-theme="parchment"] .ge-slider-row input[type="range"] { accent-color: #8f5a1e; }
      .ge-root[data-ge-theme="midnight"] .ge-slider-row input[type="range"] { accent-color: #38bdf8; }
      .ge-quick-card {
        position: absolute; bottom: 14px; left: 14px; z-index: 22; width: 296px; padding: 12px 14px;
        display: none; flex-direction: column; gap: 8px;
      }
      .ge-quick-card.open { display: flex; }
      .ge-qc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
      .ge-qc-id { font-size: 13px; font-weight: 700; color: var(--ink-gold, #f5f1e8); letter-spacing: 0.01em; }
      .ge-qc-sub { font-size: 11px; color: var(--ink-secondary, #a8a29e); margin-top: 2px; }
      .ge-qc-close { background: 0; border: 0; color: var(--ink-muted, #78716c); cursor: pointer; font-size: 15px; line-height: 1; padding: 2px 4px; }
      .ge-qc-close:hover { color: var(--ink-primary, #f5f1e8); }
      .ge-qc-sum { font-size: 11.5px; line-height: 1.45; color: var(--ink-prose, #d6d3d1); max-height: 66px; overflow: hidden; }
      .ge-qc-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
      .ge-qc-m {
        background: var(--bg-surface, rgba(255,255,255,0.035)); border: 1px solid var(--border-subtle, rgba(255,255,255,0.06));
        border-radius: 6px; padding: 5px 6px; text-align: center; font-variant-numeric: tabular-nums;
      }
      .ge-qc-m strong { display: block; font-size: 12px; color: var(--ink-primary, #f5f1e8); }
      .ge-qc-m span { font-size: 9.5px; color: var(--ink-muted, #a8a29e); text-transform: uppercase; letter-spacing: 0.04em; }
      .ge-qc-actions { display: flex; gap: 6px; flex-wrap: wrap; }
      .ge-qc-act {
        flex: 1 1 auto; appearance: none; border: 1px solid var(--border-subtle, rgba(255,255,255,0.12));
        background: var(--bg-surface, rgba(255,255,255,0.05)); color: var(--ink-primary, #e2e8f0); border-radius: 7px;
        padding: 6px 8px; font-size: 11px; font-weight: 500; cursor: pointer; transition: all 0.14s;
      }
      .ge-qc-act:hover { background: var(--accent-gold-dim, rgba(229,184,105,0.2)); border-color: var(--border-strong, rgba(229,184,105,0.5)); color: var(--ink-primary, #fff); }
      .ge-qc-act.primary { background: rgba(56,189,248,0.2); border-color: rgba(56,189,248,0.45); color: #bae6fd; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-id { color: #78350f; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-sub { color: #574c40; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-sum { color: #292524; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-m { background: rgba(120, 82, 34, 0.055); border-color: rgba(104, 78, 44, 0.16); }
      .ge-root[data-ge-theme="parchment"] .ge-qc-m strong { color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-m span { color: #574c40; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-act { background: rgba(120, 82, 34, 0.07); border-color: rgba(104, 78, 44, 0.22); color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-act:hover { background: rgba(143, 90, 30, 0.14); border-color: rgba(143, 90, 30, 0.42); color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-close:hover { color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-qc-act.primary { background: rgba(15, 92, 138, 0.12); border-color: rgba(15, 92, 138, 0.38); color: #0c4a6e; }
      .ge-tooltip {
        position: absolute; z-index: 35; pointer-events: none; max-width: 270px; padding: 9px 11px;
        display: none; font-size: 11.5px; line-height: 1.4;
        color: var(--ink-prose, #e2e8f0);
      }
      .ge-tooltip.open { display: block; }
      .ge-tt-title { font-weight: 600; color: var(--ink-primary, #f5f1e8); font-size: 12px; margin-bottom: 2px; }
      .ge-tt-meta { font-size: 10.5px; color: var(--ink-muted, #a8a29e); margin-bottom: 4px; font-variant-numeric: tabular-nums; }
      .ge-tt-body { color: var(--ink-prose, #d6d3d1); font-size: 11px; }
      .ge-root[data-ge-theme="parchment"] .ge-tooltip {
        background: rgba(251, 247, 239, 0.96);
        border-color: rgba(104, 78, 44, 0.28);
        color: #292524;
      }
      .ge-root[data-ge-theme="parchment"] .ge-tt-title { color: #1c1917; }
      .ge-root[data-ge-theme="parchment"] .ge-tt-meta { color: #574c40; }
      .ge-root[data-ge-theme="parchment"] .ge-tt-body { color: #292524; }
      .ge-root[data-ge-theme="midnight"] .ge-tooltip {
        background: rgba(8, 15, 29, 0.94);
        border-color: rgba(125, 211, 252, 0.24);
        color: #cbd5e1;
      }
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
        z-index: 15; display: flex; gap: 10px; padding: 5px 10px; font-size: 10.5px; color: var(--ink-secondary, #a8a29e);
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
    let themeObserver = null;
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
        const pal = getPalette();
        const labelObj = {
          text,
          x: mx,
          y: my,
          ax: mx,
          ay: my,
          h: 15,
          w: text.length * 5.8 + 12,
          dir: item.dir,
          color: item.dir === 'up' ? pal.edgeUp : item.dir === 'con' ? pal.edgeConHi : pal.edgeDown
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
          color: getPalette().sectionColors[s % getPalette().sectionColors.length]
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

    // ---------- Theme Sync ----------
    function syncTheme() {
      const pal = getPalette();
      PALETTE = pal;
      if (root) {
        root.setAttribute('data-ge-theme', pal.name);
      }
      if (graphs.paragraphs) {
        for (const n of graphs.paragraphs.nodes) {
          n.color = resolveNodeColor(n, pal);
        }
      }
      if (graphs.concepts) {
        for (const n of graphs.concepts.nodes) {
          n.color = resolveNodeColor(n, pal);
        }
      }
      for (const lm of laneMeta) {
        lm.color = pal.sectionColors[lm.idx % pal.sectionColors.length];
      }
      for (const lbl of egoLayout.labels) {
        lbl.color = lbl.dir === 'up' ? pal.edgeUp : lbl.dir === 'con' ? pal.edgeConHi : pal.edgeDown;
      }
      if (ui.legendDots) {
        const dotMap = {
          up: pal.edgeUp,
          down: pal.edgeDown,
          fore: pal.edgeForeHi,
          con: pal.edgeConHi,
          vp: pal.vp,
          pillar: pal.pillar
        };
        ui.legendDots.forEach(el => {
          const k = el.dataset.leg;
          if (k && dotMap[k]) el.style.background = dotMap[k];
        });
      }
    }

    // ---------- Rendering Helpers ----------
    function drawHaloText(c, text, x, y, fill, halo, haloWidth) {
      c.save();
      c.lineJoin = 'round';
      c.miterLimit = 2;
      c.lineWidth = haloWidth;
      c.strokeStyle = halo;
      c.strokeText(text, x, y);
      c.fillStyle = fill;
      c.fillText(text, x, y);
      c.restore();
    }

    function drawEdgeArrow(c, cx, cy, x1, y1, targetR, color, size) {
      const dx = x1 - cx;
      const dy = y1 - cy;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 0.001) return;
      const ux = dx / len;
      const uy = dy / len;
      const tipX = x1 - ux * (targetR + 2.2);
      const tipY = y1 - uy * (targetR + 2.2);
      const backX = tipX - ux * size;
      const backY = tipY - uy * size;
      const px = -uy * (size * 0.56);
      const py = ux * (size * 0.56);
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(tipX, tipY);
      c.lineTo(backX + px, backY + py);
      c.lineTo(backX - px, backY - py);
      c.closePath();
      c.fill();
    }

    function drawStyledNode(c, x, y, r, color, opts, pal) {
      const isSel = !!opts.isSel;
      const isHov = !!opts.isHov;
      const isPillar = !!opts.isPillar;
      const isVp = !!opts.isVp;
      const isHub = !!opts.isHub;
      const isCenter = !!opts.isCenter;
      const scaleZ = opts.scaleZ || 1;
      const invSqrtZ = 1 / Math.max(0.65, Math.sqrt(scaleZ));

      // Ambient glow halo for focus, pillar, and hub nodes
      if (isCenter || isSel || isHov || isPillar || isHub) {
        const haloR = isCenter ? r * 2.7 : r * (isSel ? 3.3 : isHov ? 2.6 : 2.2);
        const g = c.createRadialGradient(x, y, r * 0.25, x, y, haloR);
        const hc = isCenter
          ? pal.egoCenterHalo
          : isSel
            ? pal.selectedGlow
            : isPillar
              ? pal.pillarGlow
              : color + (pal.isLight ? '38' : '4c');
        g.addColorStop(0, hc);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, haloR, 0, Math.PI * 2);
        c.fill();
      }

      // Base node body with subtle radial highlight
      const fillBase = isCenter ? pal.egoCenterFill : isSel ? pal.selectedFill : color;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      const rg = c.createRadialGradient(x - r * 0.32, y - r * 0.34, r * 0.08, x, y, r);
      rg.addColorStop(0, isCenter || isSel ? fillBase : pal.nodeRimLight);
      rg.addColorStop(isCenter || isSel ? 1 : 0.45, fillBase);
      c.fillStyle = rg;
      c.fill();

      // Crisp ring stroke hierarchy
      if (isCenter) {
        c.lineWidth = 3 * invSqrtZ;
        c.strokeStyle = pal.egoCenterRing;
        c.stroke();
        c.lineWidth = 1.2 * invSqrtZ;
        c.strokeStyle = pal.isLight ? 'rgba(246, 241, 231, 0.7)' : 'rgba(255,255,255,0.42)';
        c.beginPath();
        c.arc(x, y, r + 4.5, 0, Math.PI * 2);
        c.stroke();
      } else if (isSel) {
        c.lineWidth = 2.2 * invSqrtZ;
        c.strokeStyle = pal.selectedStroke;
        c.stroke();
        c.lineWidth = 1.05 * invSqrtZ;
        c.strokeStyle = pal.selectedGlow;
        c.beginPath();
        c.arc(x, y, r + 3.4 * invSqrtZ, 0, Math.PI * 2);
        c.stroke();
      } else if (isHov) {
        c.lineWidth = 1.8 * invSqrtZ;
        c.strokeStyle = pal.hoverStroke;
        c.stroke();
      } else if (isPillar) {
        c.lineWidth = 1.6 * invSqrtZ;
        c.strokeStyle = pal.pillarRing;
        c.stroke();
      } else if (isVp) {
        c.lineWidth = 1.45 * invSqrtZ;
        c.strokeStyle = pal.vp;
        c.stroke();
      } else if (opts.subtleStroke) {
        c.lineWidth = 1.0 * invSqrtZ;
        c.strokeStyle = pal.nodeStroke;
        c.stroke();
      }
    }

    function drawEdgePulse(c, x0, y0, cx, cy, x1, y1, color, speed, phaseOffset) {
      const t = (pulseTime * speed + phaseOffset) % 1;
      const mt = 1 - t;
      const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      const py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      c.fillStyle = color;
      c.beginPath();
      c.arc(px, py, 2.25 / Math.max(0.55, Math.sqrt(cam.z)), 0, Math.PI * 2);
      c.fill();
    }

    function renderForce(c, pal) {
      const focusId = state.selectedId || state.hoverId;
      const hasFocus = !!focusId && rippleMap.nodes.size > 0;
      const invSqrtZ = 1 / Math.max(0.6, Math.sqrt(cam.z));

      // Subtle background grid
      if (cam.z > 0.35) {
        const step = 120;
        const topLeft = screenToWorld(0, 0);
        const botRight = screenToWorld(width, height);
        const gx0 = Math.floor(topLeft.x / step) * step;
        const gy0 = Math.floor(topLeft.y / step) * step;
        c.strokeStyle = pal.grid;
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

      // Draw faint background edges pass when focused on large graphs
      if (hasFocus && visibleEdges.length > 600) {
        c.beginPath();
        c.strokeStyle = pal.edgeDepDim;
        c.lineWidth = 0.65 / Math.max(0.7, Math.sqrt(cam.z));
        for (let i = 0; i < visibleEdges.length; i++) {
          const e = visibleEdges[i];
          if (rippleMap.edges.has(e.idx)) continue;
          c.moveTo(e.s.x, e.s.y);
          c.lineTo(e.t.x, e.t.y);
        }
        c.stroke();
      }

      let arrowCount = 0;
      const maxArrows = 64;

      // Draw smooth quadratic Bezier edges (inactive first, active on top)
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < visibleEdges.length; i++) {
          const e = visibleEdges[i];
          const isActive = rippleMap.edges.has(e.idx);
          if ((pass === 0 && isActive) || (pass === 1 && !isActive)) continue;
          if (pass === 0 && hasFocus && visibleEdges.length > 600) continue;

          const x0 = e.s.x, y0 = e.s.y;
          const x1 = e.t.x, y1 = e.t.y;
          const mx = (x0 + x1) * 0.5;
          const my = (y0 + y1) * 0.5;
          const dx = x1 - x0;
          const dy = y1 - y0;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          const isCrossSec = e.s.secIdx !== e.t.secIdx;
          const isFore = e.ty === 'f';
          const curveRatio = isFore ? 0.22 : isCrossSec ? 0.17 : 0.12;
          const curveCap = isFore ? 64 : isCrossSec ? 48 : 26;
          const sign = (e.idx & 1) === 0 ? 1 : -1;
          const curve = Math.min(curveCap, d * curveRatio) * (isFore || isCrossSec ? sign : 1);
          const cx = mx - (dy / d) * curve;
          const cy = my + (dx / d) * curve;

          c.save();
          if (isFore) c.setLineDash(isActive ? [5.5, 3.5] : [4, 4]);
          c.beginPath();
          c.moveTo(x0, y0);
          c.quadraticCurveTo(cx, cy, x1, y1);

          if (isActive) {
            const strokeCol = rippleMap.conEdges.has(e.idx)
              ? pal.edgeConHi
              : isFore
                ? pal.edgeForeHi
                : rippleMap.upEdges.has(e.idx) ? pal.edgeUp : pal.edgeDown;
            c.strokeStyle = strokeCol;
            c.lineWidth = (isFore ? 1.85 : 1.65) * invSqrtZ;
            c.globalAlpha = 0.94;
            c.stroke();
            c.setLineDash([]);
            drawEdgePulse(c, x0, y0, cx, cy, x1, y1, strokeCol, 0.52, (e.idx % 17) / 17);

            // Subtle directional arrowheads on active selected/focused node's edges
            if (!e.undirected && state.selectedId && arrowCount < maxArrows) {
              const touchesSel = e.sId === state.selectedId || e.tId === state.selectedId;
              if (touchesSel) {
                const targetR = e.t.radius * (e.tId === state.selectedId ? 1.32 : 1);
                drawEdgeArrow(c, cx, cy, x1, y1, targetR, strokeCol, 6.8 * invSqrtZ);
                arrowCount++;
              }
            }
          } else {
            c.globalAlpha = hasFocus ? (pal.isLight ? 0.14 : 0.09) : (pal.isLight ? 0.85 : 0.74);
            c.strokeStyle = e.ty === 'x' ? pal.edgeCon : isFore ? pal.edgeFore : pal.edgeDep;
            c.lineWidth = (isFore ? 1.15 : isCrossSec ? 0.85 : 0.72) / Math.max(0.7, Math.sqrt(cam.z));
            c.stroke();
          }
          c.restore();
        }
      }

      // Draw nodes
      const showLabelsZoom = cam.z >= 1.15;
      const haloW = Math.max(2.6, 3.6 / Math.sqrt(Math.max(0.5, cam.z)));
      for (let i = 0; i < visibleNodes.length; i++) {
        const n = visibleNodes[i];
        const isSel = n.id === state.selectedId;
        const isHov = n.id === state.hoverId;
        const inRipple = rippleMap.nodes.has(n.id);
        const dim = hasFocus && !inRipple && !isSel && !isHov;

        c.globalAlpha = dim ? (pal.isLight ? 0.2 : 0.14) : 1;

        const r = n.radius * (isSel ? 1.32 : isHov ? 1.2 : 1);
        drawStyledNode(c, n.x, n.y, r, n.color, {
          isSel,
          isHov,
          isPillar: n.pillar && !dim,
          isVp: n.vp,
          isHub: n.deg > activeGraph.maxDeg * 0.45 && !dim,
          subtleStroke: pal.isLight && !dim,
          scaleZ: cam.z
        }, pal);

        if (isSel || isHov || (inRipple && cam.z > 0.72) || (showLabelsZoom && n.deg >= 3) || (state.dataset === 'concepts' && cam.z > 0.85)) {
          const fs = Math.max(9, Math.min(12.5, 10.5 / Math.sqrt(Math.max(0.5, cam.z))));
          c.font = `${isSel || isHov ? '700' : '500'} ${fs}px Inter, system-ui, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'top';
          const lbl = n.label.length > 20 && !isSel && !isHov ? n.label.slice(0, 18) + '…' : n.label;
          drawHaloText(
            c,
            lbl,
            n.x,
            n.y + r + 3.8,
            isSel || isHov ? pal.text : pal.textMuted,
            pal.labelHalo,
            haloW
          );
        }
      }
      c.globalAlpha = 1;
    }

    function renderEgo(c, pal) {
      const center = egoLayout.center;
      if (!center) return;

      // Concentric guide rings
      c.save();
      c.setLineDash([4, 6]);
      c.lineWidth = 1 / Math.max(0.6, cam.z);
      [195, 355].forEach((r, idx) => {
        c.strokeStyle = idx === 0 ? pal.egoRing : pal.egoRingMinor;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.stroke();
      });
      c.setLineDash([]);

      // Directional zone headers & hop ring badges
      const haloW = Math.max(2.6, 3.6 / Math.sqrt(Math.max(0.5, cam.z)));
      c.font = '700 10.5px Inter, system-ui, sans-serif';
      c.textAlign = 'center';
      drawHaloText(c, '← UPSTREAM PREREQUISITES', -255, -390, pal.egoUpLabel, pal.labelHalo, haloW);
      drawHaloText(c, 'DOWNSTREAM BLAST RADIUS →', 255, -390, pal.egoDownLabel, pal.labelHalo, haloW);
      if (egoLayout.contrastNodes.length) {
        drawHaloText(c, 'CONTRAST PAIRS', 0, -295, pal.egoConLabel, pal.labelHalo, haloW);
      }

      // Subtle 1-hop / 2-hop ring labels
      c.font = '600 9px Inter, system-ui, sans-serif';
      drawHaloText(c, '1-HOP', 0, -203, pal.muted, pal.labelHalo, haloW);
      drawHaloText(c, '2-HOP', 0, -363, pal.muted, pal.labelHalo, haloW);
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

        const isFore = e.ty === 'f';
        const col = item.dir === 'con' ? pal.edgeConHi : isFore ? pal.edgeForeHi : item.dir === 'up' ? pal.edgeUp : pal.edgeDown;
        const touchesCenter = e.sId === center.id || e.tId === center.id;
        c.save();
        if (isFore) c.setLineDash([5, 3.5]);
        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(cx, cy, x1, y1);
        c.strokeStyle = col;
        c.globalAlpha = touchesCenter ? 0.86 : 0.36;
        c.lineWidth = touchesCenter ? 1.85 : 1.05;
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = touchesCenter ? 0.95 : 0.55;

        if (touchesCenter) {
          drawEdgePulse(c, x0, y0, cx, cy, x1, y1, col, 0.45, (e.idx % 11) / 11);
          if (!e.undirected) {
            const targetR = e.tId === center.id ? 18 : Math.max(7.5, e.t.radius * 1.15);
            drawEdgeArrow(c, cx, cy, x1, y1, targetR, col, 7.2);
          }
        }
        c.restore();
      }

      // Non-overlapping edge concept labels (theme-aware badge surface)
      c.font = '600 9.5px Inter, system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (const lbl of egoLayout.labels) {
        const rw = lbl.w;
        const rh = lbl.h;
        c.fillStyle = pal.egoBadgeBg;
        c.strokeStyle = lbl.color + '88';
        c.lineWidth = 0.9;
        c.beginPath();
        if (c.roundRect) c.roundRect(lbl.x - rw / 2, lbl.y - rh / 2, rw, rh, 4);
        else c.rect(lbl.x - rw / 2, lbl.y - rh / 2, rw, rh);
        c.fill();
        c.stroke();
        c.fillStyle = lbl.color;
        c.fillText(lbl.text, lbl.x, lbl.y);
      }

      // Draw neighbor & center nodes
      const drawEgoNode = (n, hop, isCenter) => {
        const baseR = isCenter ? 18 : hop === 1 ? Math.max(7.5, n.radius * 1.15) : Math.max(5.5, n.radius * 0.9);
        const isHov = n.id === state.hoverId;
        const r = baseR * (isHov && !isCenter ? 1.18 : 1);

        drawStyledNode(c, n.tx, n.ty, r, n.color, {
          isCenter,
          isHov,
          isPillar: n.pillar && !isCenter,
          isVp: n.vp,
          isHub: !isCenter && hop === 1,
          subtleStroke: !isCenter,
          scaleZ: cam.z
        }, pal);

        c.font = `${isCenter ? '700 12.5px' : '500 10.5px'} Inter, system-ui, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'top';
        const lbl = n.label.length > 22 && !isCenter && !isHov ? n.label.slice(0, 20) + '…' : n.label;
        drawHaloText(
          c,
          lbl,
          n.tx,
          n.ty + r + 5.5,
          isCenter ? pal.egoCenterText : pal.textMuted,
          pal.labelHalo,
          isCenter ? 4.2 : 3.2
        );
      };

      for (const r of egoLayout.upNodes) drawEgoNode(r.node, r.hop, false);
      for (const r of egoLayout.downNodes) drawEgoNode(r.node, r.hop, false);
      for (const r of egoLayout.contrastNodes) drawEgoNode(r.node, 1, false);
      drawEgoNode(center, 0, true);
    }

    function renderLanes(c, pal) {
      const laneLeft = -460;
      const laneRight = 560;
      const focusId = state.selectedId || state.hoverId;
      const hasFocus = !!focusId && rippleMap.nodes.size > 0;
      const haloW = Math.max(2.6, 3.4 / Math.sqrt(Math.max(0.5, cam.z)));
      const invSqrtZ = 1 / Math.max(0.65, Math.sqrt(cam.z));

      // Swimlane bands + sparkbars
      for (let i = 0; i < laneMeta.length; i++) {
        const lm = laneMeta[i];
        const y0 = lm.y - lm.h / 2;
        c.fillStyle = i % 2 === 0 ? pal.laneBgA : pal.laneBgB;
        c.fillRect(laneLeft - 170, y0, (laneRight - laneLeft) + 190, lm.h);

        c.strokeStyle = pal.laneLine;
        c.lineWidth = 1 / Math.max(0.5, cam.z);
        c.beginPath();
        c.moveTo(laneLeft - 170, y0 + lm.h);
        c.lineTo(laneRight + 20, y0 + lm.h);
        c.stroke();

        // Section code
        c.font = '700 11px Inter, system-ui, sans-serif';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        drawHaloText(c, lm.sec, laneLeft - 156, lm.y - 8, lm.color, pal.labelHalo, 2.5);

        c.font = '500 9.5px Inter, system-ui, sans-serif';
        c.fillStyle = pal.laneCountText;
        c.fillText(`${lm.count} items`, laneLeft - 156, lm.y + 8);

        // Density sparkbar
        const barW = 72;
        const bx = laneLeft - 88;
        const by = lm.y - 3;
        c.fillStyle = pal.laneBarTrack;
        c.fillRect(bx, by, barW, 6);
        c.fillStyle = lm.color;
        c.fillRect(bx, by, Math.max(2, barW * lm.barNorm), 6);
      }

      // Cross-lane multi-hop ripple arcs (inactive first, active on top)
      let arrowCount = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < visibleEdges.length; i++) {
          const e = visibleEdges[i];
          const isActive = rippleMap.edges.has(e.idx);
          if ((pass === 0 && isActive) || (pass === 1 && !isActive)) continue;
          if (pass === 0 && hasFocus && visibleEdges.length > 500) continue;

          const x0 = e.s.tx, y0 = e.s.ty;
          const x1 = e.t.tx, y1 = e.t.ty;
          const distY = Math.abs(y1 - y0);
          const isFore = e.ty === 'f';
          const bulge = Math.min(220, 34 + distY * 0.28 + Math.abs(x1 - x0) * 0.08);
          const cx = (x0 + x1) * 0.5 + (e.s.secIdx <= e.t.secIdx ? bulge * 0.45 : -bulge * 0.45);
          const cy = (y0 + y1) * 0.5;

          c.save();
          if (isFore) c.setLineDash(isActive ? [5.5, 3.5] : [4, 4]);
          c.beginPath();
          c.moveTo(x0, y0);
          c.quadraticCurveTo(cx, cy, x1, y1);
          if (isActive) {
            const col = rippleMap.conEdges.has(e.idx)
              ? pal.edgeConHi
              : isFore ? pal.edgeForeHi : rippleMap.upEdges.has(e.idx) ? pal.edgeUp : pal.edgeDown;
            c.strokeStyle = col;
            c.lineWidth = 1.75 * invSqrtZ;
            c.globalAlpha = 0.92;
            c.stroke();
            c.setLineDash([]);
            drawEdgePulse(c, x0, y0, cx, cy, x1, y1, col, 0.5, (e.idx % 13) / 13);
            if (!e.undirected && state.selectedId && arrowCount < 48) {
              const touchesSel = e.sId === state.selectedId || e.tId === state.selectedId;
              if (touchesSel) {
                const targetR = e.t.radius * (e.tId === state.selectedId ? 1.35 : e.t.isLaneHub ? 1.15 : 0.88);
                drawEdgeArrow(c, cx, cy, x1, y1, targetR, col, 6.4 * invSqrtZ);
                arrowCount++;
              }
            }
          } else {
            c.strokeStyle = isFore ? pal.edgeForeDim : pal.edgeDepDim;
            c.lineWidth = isFore ? 0.9 : 0.72;
            c.globalAlpha = hasFocus ? 0.35 : 0.92;
            c.stroke();
          }
          c.restore();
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
        c.globalAlpha = dim ? (pal.isLight ? 0.22 : 0.16) : 1;

        const r = n.radius * (isSel ? 1.35 : n.isLaneHub ? 1.15 : 0.88);
        drawStyledNode(c, n.tx, n.ty, r, n.color, {
          isSel,
          isHov,
          isPillar: n.pillar && !dim,
          isVp: n.vp,
          isHub: n.isLaneHub && !dim,
          subtleStroke: pal.isLight && !dim,
          scaleZ: cam.z
        }, pal);

        if (isSel || isHov || n.isLaneHub) {
          c.font = `${isSel || isHov ? '700' : '500'} 9.5px Inter, system-ui, sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'top';
          const lbl = n.label.length > 16 && !isSel && !isHov ? n.label.slice(0, 14) + '…' : n.label;
          drawHaloText(
            c,
            lbl,
            n.tx,
            n.ty + r + 3.2,
            isSel || isHov ? pal.text : pal.textMuted,
            pal.labelHalo,
            haloW
          );
        }
      }
      c.globalAlpha = 1;
    }

    function renderMinimap(pal) {
      if (!miniCanvas || !miniCtx) return;
      const mw = miniCanvas.width / dpr;
      const mh = miniCanvas.height / dpr;
      const mc = miniCtx;
      mc.save();
      mc.setTransform(dpr, 0, 0, dpr, 0, 0);
      mc.clearRect(0, 0, mw, mh);
      mc.fillStyle = pal.miniBg;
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
        mc.fillStyle = n.id === state.selectedId ? pal.miniSel : n.color;
        mc.globalAlpha = n.id === state.selectedId ? 1 : (pal.isLight ? 0.85 : 0.75);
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
      mc.strokeStyle = pal.miniVpStroke;
      mc.fillStyle = pal.miniVpFill;
      mc.lineWidth = 1.25;
      mc.fillRect(rx, ry, rw, rh);
      mc.strokeRect(rx, ry, rw, rh);
      mc.restore();
    }

    function renderFrame(ts) {
      const dt = Math.min(0.05, (ts - (lastFrameTs || ts)) / 1000 || 0.016);
      lastFrameTs = ts;
      pulseTime += dt;

      // Read active theme palette dynamically every frame
      const pal = getPalette();
      PALETTE = pal;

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
      // Paint theme-calibrated canvas backdrop
      const bgGrad = ctx.createRadialGradient(
        width * 0.5, height * 0.36, 0,
        width * 0.5, height * 0.45, Math.max(width, height) * 0.72
      );
      bgGrad.addColorStop(0, pal.bgCore);
      bgGrad.addColorStop(1, pal.bg);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      ctx.translate(width / 2, height / 2);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);

      if (state.mode === 'force') renderForce(ctx, pal);
      else if (state.mode === 'ego') renderEgo(ctx, pal);
      else renderLanes(ctx, pal);

      ctx.restore();

      renderMinimap(pal);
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
            <span><i class="ge-dot" data-leg="up" style="background:#e5b869"></i>Upstream</span>
            <span><i class="ge-dot" data-leg="down" style="background:#ea7c42"></i>Blast Radius</span>
            <span><i class="ge-dot" data-leg="fore" style="background:#f5c76b"></i>Foreshadow</span>
            <span><i class="ge-dot" data-leg="con" style="background:#f472b6"></i>Contrast</span>
            <span><i class="ge-dot" data-leg="vp" style="background:#34d399"></i>Voice-Locked</span>
            <span><i class="ge-dot" data-leg="pillar" style="background:#c4b5fd"></i>Pillar</span>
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
      ui.legendDots = Array.from(root.querySelectorAll('.ge-dot[data-leg]'));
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
          ui.searchDd.innerHTML = `<div class="ge-search-item"><span style="color:var(--ink-muted, #64748b)">No matches</span></div>`;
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
        syncTheme();
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(handleResize);
          resizeObserver.observe(root);
        }
        if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
          themeObserver = new MutationObserver(() => {
            syncTheme();
          });
          themeObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme']
          });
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
        if (themeObserver) { themeObserver.disconnect(); themeObserver = null; }
        selectListeners = [];
      },

      // Expose graph builders & theme helpers for unit testing / diagnostics
      _debug: { normalizeSections, buildParagraphGraph, buildConceptGraph, getPalette, getThemeName, getState: () => state }
    };
  }

  global.GraphEngine = createEngineInstance();
})(typeof window !== 'undefined' ? window : globalThis);
