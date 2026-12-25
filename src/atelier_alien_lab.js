/**
 * ANTI-PHILOSOPHY Command Center — Alien Intelligence Command Deck (v4.0)
 * Zero-dependency pure vanilla JS editorial telemetry & cognitive physics console.
 *
 * 8 Interactive Tabs:
 *   1. Domino Simulator         (window.AlienGraphPhysics.computeDominoPhysics / simulateDelete)
 *   2. Info-Gain & Plateaus     (window.AlienGraphPhysics.computeInformationCurve)
 *   3. Forgetting Curve         (window.AlienGraphPhysics.computeForgettingGaps)
 *   4. Unarmed Claims & Seams   (window.AlienArgumentXRay.computeEpistemicArmor / computeCohesionSeams)
 *   5. Raudra-Santa Arc         (window.AlienArgumentXRay.computeRaudraSantaArc)
 *   6. Breath & Choke Lines     (window.AlienArgumentXRay.computeBreathProsody)
 *   7. Voice-DNA & Echoes       (built-in v3.5 Voice-DNA Drift, Echo Twins, Contradictions, Reader EKG)
 *   8. 85k Pillar-Safe Scalpel  (built-in cut simulator protecting Voice-Locked + Tarjan Pillars)
 */
(function (root) {
  'use strict';

  if (root.__ATELIER_ALIEN_INIT__) return;
  root.__ATELIER_ALIEN_INIT__ = true;

  const VOICE_BASE_SECS = new Set(['AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05']);
  const STOPWORDS = new Set([
    'the','and','that','this','with','from','have','they','their','what','when','where','which',
    'there','about','would','could','should','into','your','more','than','then','them','these',
    'those','been','being','were','will','just','only','also','even','some','such','most','very',
    'much','many','over','under','after','before','because','through','while','does','done','make',
    'like','other','same','each','every','still','back','here','itself','himself','herself','ourselves'
  ]);

  const TAB_ALIASES = {
    domino: 'domino',
    info: 'info',
    forget: 'forget',
    armor: 'armor',
    arc: 'arc',
    breath: 'breath',
    voice: 'voice',
    scalpel: 'scalpel',
    echo: 'voice',
    clash: 'voice',
    ekg: 'voice'
  };

  const state = {
    activeTab: 'domino',     // 'domino' | 'info' | 'forget' | 'armor' | 'arc' | 'breath' | 'voice' | 'scalpel'
    voiceSubTab: 'drift',    // 'drift' | 'echo' | 'clash' | 'ekg'
    armorSubTab: 'claims',   // 'claims' | 'seams'
    dominoSelectedPid: '',
    dominoSearchInput: '',
    cutTarget: 85000,
    cutRules: { orphans: true, echoes: true, slop: true },
    cache: null,
    engineCache: null
  };

  function escClean(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getParaText(p) {
    if (!p) return '';
    if (typeof p === 'string') return p;
    if (typeof p.text === 'string' && p.text.trim()) return p.text;
    if (typeof p.excerpt === 'string' && p.excerpt.trim()) return p.excerpt;
    if (typeof p.snippet === 'string' && p.snippet.trim()) return p.snippet;
    if (Array.isArray(p.lines)) return p.lines.map(l => (l && l.text) || '').filter(Boolean).join(' ');
    return '';
  }

  function pickPid(obj) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    return String(obj.p_id || obj.pid || obj.id || (obj.p && obj.p.p_id) || '');
  }

  function pickSec(obj) {
    if (!obj) return '';
    return String(obj.section || obj.sec || (obj.p && obj.p.section) || '');
  }

  function pickNum(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : (fallback == null ? 0 : fallback);
  }

  function wordsOf(s) {
    return (String(s || '').toLowerCase().match(/[a-z’']+/g) || []);
  }

  function splitSents(s) {
    return String(s || '').replace(/\s+/g, ' ').trim()
      .split(/(?<=[.!?]["”’)]?)\s+(?=[A-Z0-9“"‘'(])/).filter(Boolean);
  }

  function toast(msg, type) {
    if (root.AtelierUX && typeof root.AtelierUX.toast === 'function') {
      root.AtelierUX.toast(msg, type || 'info');
    }
  }

  function getBookGraph() {
    return root.BOOK_GRAPH || null;
  }

  function getParaLookup() {
    const bg = getBookGraph();
    const map = new Map();
    const paras = (bg && Array.isArray(bg.paragraphs)) ? bg.paragraphs : [];
    for (const p of paras) {
      if (p && p.p_id) map.set(p.p_id, p);
    }
    return map;
  }

  // --- Stylometric Feature Vector for Voice-DNA ---
  function extractVoiceVec(text) {
    const ws = wordsOf(text);
    const n = ws.length || 1;
    const sents = splitSents(text);
    const sLens = sents.map(x => wordsOf(x).length).filter(Boolean);
    const meanSL = sLens.length ? sLens.reduce((a, b) => a + b, 0) / sLens.length : n;
    const sdSL = sLens.length > 1
      ? Math.sqrt(sLens.reduce((a, b) => a + Math.pow(b - meanSL, 2), 0) / sLens.length)
      : 0;
    const cvSL = meanSL > 0 ? sdSL / meanSL : 0;
    const avgWordLen = ws.reduce((a, w) => a + w.length, 0) / n;
    const contractions = (text.match(/\b\w+[’'](?:t|s|re|ve|ll|d|m)\b/gi) || []).length / n;
    const firstPerson = (text.match(/\b(?:I|me|my|mine|we|us|our)\b/g) || []).length / n;
    const qRate = (text.match(/\?/g) || []).length / Math.max(1, sents.length);
    const nomRate = (text.match(/\b[a-z]{5,}(?:tion|sion|ment|ness|ity|ance|ence|ism)\b/gi) || []).length / n;
    return [meanSL, cvSL, avgWordLen, contractions * 100, firstPerson * 100, qRate * 10, nomRate * 100];
  }

  // --- Defensive Upstream Engine Runner (Lazy-Cached) ---
  function safeCall(fn, arg) {
    try {
      return typeof fn === 'function' ? fn(arg) : null;
    } catch (err) {
      return null;
    }
  }

  function computeEngineTelemetry() {
    if (state.engineCache) return state.engineCache;
    const bg = getBookGraph();
    const gp = root.AlienGraphPhysics || null;
    const ax = root.AlienArgumentXRay || null;

    const domino = (gp && typeof gp.computeDominoPhysics === 'function' && bg)
      ? safeCall(gp.computeDominoPhysics.bind(gp), bg) : null;
    const infoCurve = (gp && typeof gp.computeInformationCurve === 'function' && bg)
      ? safeCall(gp.computeInformationCurve.bind(gp), bg) : null;
    const forgetting = (gp && typeof gp.computeForgettingGaps === 'function' && bg)
      ? safeCall(gp.computeForgettingGaps.bind(gp), bg) : null;

    const armor = (ax && typeof ax.computeEpistemicArmor === 'function' && bg)
      ? safeCall(ax.computeEpistemicArmor.bind(ax), bg) : null;
    const seams = (ax && typeof ax.computeCohesionSeams === 'function' && bg)
      ? safeCall(ax.computeCohesionSeams.bind(ax), bg) : null;
    const arc = (ax && typeof ax.computeRaudraSantaArc === 'function' && bg)
      ? safeCall(ax.computeRaudraSantaArc.bind(ax), bg) : null;
    const breath = (ax && typeof ax.computeBreathProsody === 'function' && bg)
      ? safeCall(ax.computeBreathProsody.bind(ax), bg) : null;

    // Build set of Tarjan Load-Bearing Pillars (cascadeCount >= 4)
    const protectedPillars = new Map();
    if (domino) {
      const addPillar = (item, fallbackPid) => {
        if (!item) return;
        const pid = fallbackPid || pickPid(item);
        const cc = pickNum(item.cascadeCount != null ? item.cascadeCount : item.totalCascade, 0);
        if (pid && cc >= 4) protectedPillars.set(pid, cc);
      };
      if (Array.isArray(domino.pillars)) {
        for (const p of domino.pillars) addPillar(p);
      }
      if (domino.byId && typeof domino.byId === 'object') {
        if (domino.byId instanceof Map) {
          for (const [k, v] of domino.byId.entries()) addPillar(v, k);
        } else {
          for (const k of Object.keys(domino.byId)) addPillar(domino.byId[k], k);
        }
      }
    }

    state.engineCache = {
      hasGraphPhysics: Boolean(gp),
      hasArgumentXRay: Boolean(ax),
      domino,
      infoCurve,
      forgetting,
      armor,
      seams,
      arc,
      breath,
      protectedPillars
    };
    return state.engineCache;
  }

  function runDominoDelete(pid) {
    if (!pid) return null;
    const cleanPid = String(pid).trim();
    if (!cleanPid) return null;
    const gp = root.AlienGraphPhysics;
    const eng = computeEngineTelemetry();
    try {
      if (gp && typeof gp.simulateDelete === 'function') {
        return gp.simulateDelete(cleanPid) || null;
      }
      if (eng.domino && typeof eng.domino.simulateDelete === 'function') {
        return eng.domino.simulateDelete(cleanPid) || null;
      }
    } catch (err) {
      return null;
    }
    return null;
  }

  // --- Master Computation (Preserves all v3.5 telemetry + merges Pillar-Safe Scalpel) ---
  function computeAllTelemetry() {
    if (state.cache) return state.cache;
    const bg = getBookGraph();
    const paras = ((bg && Array.isArray(bg.paragraphs)) ? bg.paragraphs : []).filter(p => p && !p.is_heading);
    const totalWords = paras.reduce((acc, p) => acc + (p.word_count || wordsOf(getParaText(p)).length), 0);
    const eng = computeEngineTelemetry();

    // 1. Voice-DNA Baseline from raw Voice-Locked chapters (AN, INTRO, CH01–CH05)
    const baseVecs = [];
    const allVecs = [];
    for (const p of paras) {
      const txt = getParaText(p);
      const wc = wordsOf(txt).length;
      if (wc < 24) continue;
      const vec = extractVoiceVec(txt);
      allVecs.push({ p, txt, wc, vec });
      if (VOICE_BASE_SECS.has(p.section)) baseVecs.push(vec);
    }

    const dims = 7;
    const means = new Array(dims).fill(0);
    const sds = new Array(dims).fill(1);
    if (baseVecs.length > 5) {
      for (let d = 0; d < dims; d++) {
        means[d] = baseVecs.reduce((a, v) => a + v[d], 0) / baseVecs.length;
        const vari = baseVecs.reduce((a, v) => a + Math.pow(v[d] - means[d], 2), 0) / baseVecs.length;
        sds[d] = Math.max(0.25, Math.sqrt(vari));
      }
    }

    const dimNames = ['Sent Len', 'Burstiness', 'Word Len', 'Contractions', '1st-Person', 'Questions', 'Nominalizations'];
    const driftItems = allVecs.map(item => {
      let sq = 0;
      let maxD = 0, maxZ = 0;
      for (let d = 0; d < dims; d++) {
        const z = (item.vec[d] - means[d]) / sds[d];
        sq += z * z;
        if (Math.abs(z) > Math.abs(maxZ)) { maxZ = z; maxD = d; }
      }
      const dist = Math.min(100, Math.round((Math.sqrt(sq / dims)) * 34));
      const driver = `${dimNames[maxD]} ${maxZ > 0 ? '↑' : '↓'}`;
      return {
        p: item.p,
        txt: item.txt,
        wc: item.wc,
        dist,
        driver,
        isBase: VOICE_BASE_SECS.has(item.p.section)
      };
    });

    const secDriftMap = new Map();
    for (const d of driftItems) {
      if (!secDriftMap.has(d.p.section)) secDriftMap.set(d.p.section, { sec: d.p.section, sum: 0, n: 0 });
      const b = secDriftMap.get(d.p.section);
      b.sum += d.dist; b.n++;
    }
    const secDrift = Array.from(secDriftMap.values()).map(x => ({ sec: x.sec, avg: Math.round(x.sum / x.n) }));
    const imposters = driftItems.filter(x => !x.isBase).sort((a, b) => b.dist - a.dist).slice(0, 30);

    // 2. Echo Twins (Inverted-Index 3-Gram Collision Finder across distant paragraphs)
    const trigramMap = new Map();
    const paraGrams = new Map();
    for (let idx = 0; idx < paras.length; idx++) {
      const p = paras[idx];
      const ws = wordsOf(getParaText(p)).filter(w => w.length > 3 && !STOPWORDS.has(w));
      if (ws.length < 10) continue;
      const gSet = new Set();
      for (let i = 0; i <= ws.length - 3; i++) {
        gSet.add(ws[i] + ' ' + ws[i + 1] + ' ' + ws[i + 2]);
      }
      paraGrams.set(idx, gSet);
      for (const g of gSet) {
        let arr = trigramMap.get(g);
        if (!arr) { arr = []; trigramMap.set(g, arr); }
        if (arr.length < 8) arr.push(idx);
      }
    }

    const pairHits = new Map();
    for (const arr of trigramMap.values()) {
      if (arr.length < 2) continue;
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          const a = arr[i], b = arr[j];
          if (Math.abs(a - b) < 8) continue;
          const key = a + ':' + b;
          pairHits.set(key, (pairHits.get(key) || 0) + 1);
        }
      }
    }

    const echoTwins = [];
    for (const [key, shared] of pairHits.entries()) {
      if (shared < 3) continue;
      const [ai, bi] = key.split(':').map(Number);
      const ga = paraGrams.get(ai), gb = paraGrams.get(bi);
      const sim = Math.round((shared / Math.min(ga.size, gb.size)) * 100);
      if (sim >= 9 || shared >= 4) {
        echoTwins.push({
          a: paras[ai],
          b: paras[bi],
          shared,
          sim,
          gap: Math.abs(bi - ai),
          txtA: getParaText(paras[ai]),
          txtB: getParaText(paras[bi])
        });
      }
    }
    echoTwins.sort((x, y) => y.sim - x.sim || y.shared - x.shared);

    // 2b. Premature Concept Leaks & Orphaned Models
    const firstIntro = new Map();
    const firstRef = new Map();
    const refCounts = new Map();
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      for (const c of (p.concepts_introduced || [])) {
        if (!firstIntro.has(c)) firstIntro.set(c, { idx: i, p });
      }
      for (const c of (p.concepts_referenced || [])) {
        if (!firstRef.has(c)) firstRef.set(c, { idx: i, p });
        refCounts.set(c, (refCounts.get(c) || 0) + 1);
      }
    }
    const prematureLeaks = [];
    for (const [c, intro] of firstIntro.entries()) {
      const ref = firstRef.get(c);
      if (ref && ref.idx < intro.idx - 2) {
        prematureLeaks.push({ concept: c, usedAt: ref.p, definedAt: intro.p, gap: intro.idx - ref.idx });
      }
    }
    prematureLeaks.sort((a, b) => b.gap - a.gap);

    const orphanConcepts = [];
    for (const [c, intro] of firstIntro.entries()) {
      if ((refCounts.get(c) || 0) <= 1) {
        orphanConcepts.push({ concept: c, p: intro.p, refs: refCounts.get(c) || 0 });
      }
    }

    // 3. Cognitive-Load & Reader-Dropout EKG
    const ekgSeries = [];
    const deathZones = [];
    let streak = [];
    for (const p of paras) {
      const txt = getParaText(p);
      const ws = wordsOf(txt);
      const wc = ws.length;
      if (wc < 15) continue;
      const sents = splitSents(txt);
      const meanSL = wc / Math.max(1, sents.length);
      const noms = (txt.match(/\b[a-z]{5,}(?:tion|sion|ment|ness|ity|ance|ence|ism)\b/gi) || []).length / wc;
      const newConcepts = (p.concepts_introduced || []).length;
      const hasExample = /\b(for example|imagine|picture|suppose|consider a|like a|say you)\b/i.test(txt) ? -14 : 0;
      const load = Math.max(5, Math.min(100, Math.round(meanSL * 1.45 + noms * 260 + newConcepts * 11 + hasExample)));
      ekgSeries.push({ p, load, wc, meanSL: Math.round(meanSL) });
      if (load >= 68) {
        streak.push({ p, load, wc });
      } else {
        if (streak.length >= 3) {
          deathZones.push({
            start: streak[0].p,
            end: streak[streak.length - 1].p,
            count: streak.length,
            avgLoad: Math.round(streak.reduce((a, x) => a + x.load, 0) / streak.length),
            words: streak.reduce((a, x) => a + x.wc, 0)
          });
        }
        streak = [];
      }
    }
    if (streak.length >= 3) {
      deathZones.push({
        start: streak[0].p,
        end: streak[streak.length - 1].p,
        count: streak.length,
        avgLoad: Math.round(streak.reduce((a, x) => a + x.load, 0) / streak.length),
        words: streak.reduce((a, x) => a + x.wc, 0)
      });
    }
    deathZones.sort((a, b) => b.count - a.count || b.avgLoad - a.avgLoad);

    // 4. Self-Contradiction Collision Hunter
    const ABS_RE = /\b(always|never|impossible|purely|solely|entirely|every human|all morality|no one|zero|cannot exist)\b/i;
    const NEG_RE = /\b(rarely|sometimes|except|not always|depends on|partial|illusion|false|contradicts|fails when|only when)\b/i;
    const conceptBuckets = new Map();
    for (const p of paras) {
      const txt = getParaText(p);
      const isAbs = ABS_RE.test(txt);
      const isNeg = NEG_RE.test(txt);
      if (!isAbs && !isNeg) continue;
      for (const c of (p.concepts_referenced || []).slice(0, 3)) {
        if (!conceptBuckets.has(c)) conceptBuckets.set(c, { abs: [], neg: [] });
        const b = conceptBuckets.get(c);
        if (isAbs && b.abs.length < 6) b.abs.push({ p, txt, match: (txt.match(ABS_RE) || [''])[0] });
        if (isNeg && b.neg.length < 6) b.neg.push({ p, txt, match: (txt.match(NEG_RE) || [''])[0] });
      }
    }
    const clashes = [];
    for (const [concept, b] of conceptBuckets.entries()) {
      if (!b.abs.length || !b.neg.length) continue;
      const a = b.abs[0], n = b.neg.find(x => x.p.section !== a.p.section) || b.neg[0];
      if (a.p.p_id === n.p.p_id) continue;
      clashes.push({ concept, a, n });
    }

    // 5. Pillar-Safe Cut Candidates for 85k Scalpel
    const echoSet = new Set(echoTwins.slice(0, 80).map(e => e.b.p_id));
    let protectedPillarCount = 0;
    const allScoredCut = paras.map(p => {
      const txt = getParaText(p);
      const wc = p.word_count || wordsOf(txt).length;
      const voiceLocked = VOICE_BASE_SECS.has(p.section) || Boolean(p.voice_protected);
      const cascadeCount = eng.protectedPillars.get(p.p_id) || 0;
      const isPillarProtected = cascadeCount >= 4;
      if (isPillarProtected) protectedPillarCount++;
      const locked = voiceLocked || isPillarProtected;
      const slop = (root.ProseSurgery && typeof root.ProseSurgery.scanSlop === 'function')
        ? root.ProseSurgery.scanSlop(txt, 'PARA').score : 0;
      const isOrphan = (p.in_degree || 0) === 0 && (p.out_degree || 0) <= 1 && (p.composite_score || 0) < 35;
      const isEcho = echoSet.has(p.p_id);
      const reasons = [];
      if (isOrphan) reasons.push('0-Edge Orphan');
      if (isEcho) reasons.push('Echo Twin');
      if (slop >= 34) reasons.push(`Slop ${slop}`);
      const cutScore = (isOrphan ? 40 : 0) + (isEcho ? 45 : 0) + (slop >= 34 ? slop : 0);
      return { p, txt, wc, locked, voiceLocked, isPillarProtected, cascadeCount, slop, isOrphan, isEcho, reasons, cutScore };
    });
    const cutPool = allScoredCut
      .filter(x => !x.locked && x.cutScore > 0)
      .sort((a, b) => b.cutScore - a.cutScore || b.wc - a.wc);

    state.cache = {
      totalWords,
      paraCount: paras.length,
      secDrift,
      imposters,
      echoTwins: echoTwins.slice(0, 40),
      prematureLeaks: prematureLeaks.slice(0, 30),
      orphanConcepts: orphanConcepts.slice(0, 35),
      ekgSeries,
      deathZones: deathZones.slice(0, 25),
      clashes: clashes.slice(0, 30),
      cutPool,
      protectedPillarCount
    };
    return state.cache;
  }

  // --- SVG Renderers ---
  function renderSeismographSVG(secDrift) {
    if (!secDrift.length) return '';
    const W = 640, H = 110, pad = 18;
    const step = (W - pad * 2) / Math.max(1, secDrift.length - 1);
    const pts = secDrift.map((d, i) => {
      const x = +(pad + i * step).toFixed(1);
      const y = +(H - pad - (d.avg / 100) * (H - pad * 2)).toFixed(1);
      return { x, y, d };
    });
    const poly = pts.map(p => `${p.x},${p.y}`).join(' ');
    const area = `${pad},${H - pad} ${poly} ${pts[pts.length - 1].x},${H - pad}`;
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:110px;display:block;">
        <line x1="${pad}" y1="${H - pad - 0.5 * (H - pad * 2)}" x2="${W - pad}" y2="${H - pad - 0.5 * (H - pad * 2)}" stroke="currentColor" stroke-opacity="0.18" stroke-dasharray="3,3"/>
        <polygon points="${area}" fill="rgba(212,166,90,0.16)"/>
        <polyline points="${poly}" fill="none" stroke="#d4a65a" stroke-width="2"/>
        ${pts.map(p => `
          <circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${p.d.avg >= 55 ? '#f87171' : '#d4a65a'}"/>
          <text x="${p.x}" y="${H - 3}" text-anchor="middle" font-size="8.5" font-family="JetBrains Mono, monospace" fill="currentColor" fill-opacity="0.72">${escClean(p.d.sec.slice(0, 4))}</text>
        `).join('')}
      </svg>
    `;
  }

  function renderEkgSVG(series) {
    if (!series.length) return '';
    const W = 640, H = 96, pad = 12;
    const stride = Math.max(1, Math.floor(series.length / 120));
    const sampled = series.filter((_, i) => i % stride === 0);
    const step = (W - pad * 2) / Math.max(1, sampled.length - 1);
    const pts = sampled.map((s, i) => `${(pad + i * step).toFixed(1)},${(H - pad - (s.load / 100) * (H - pad * 2)).toFixed(1)}`).join(' ');
    const dangerY = (H - pad - 0.68 * (H - pad * 2)).toFixed(1);
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:96px;display:block;">
        <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${dangerY - pad}" fill="rgba(239,68,68,0.10)"/>
        <line x1="${pad}" y1="${dangerY}" x2="${W - pad}" y2="${dangerY}" stroke="#f87171" stroke-opacity="0.5" stroke-dasharray="4,3"/>
        <polyline points="${pts}" fill="none" stroke="#38bdf8" stroke-width="1.6"/>
        <text x="${W - pad - 4}" y="${Number(dangerY) - 4}" text-anchor="end" font-size="9" font-family="JetBrains Mono, monospace" fill="#f87171">READER FATIGUE THRESHOLD (68)</text>
      </svg>
    `;
  }

  function renderInfoCurveSVG(series) {
    if (!Array.isArray(series) || !series.length) return '<div style="font-size:12px;opacity:0.65;">No curve series returned.</div>';
    const W = 680, H = 128, pad = 16;
    const stride = Math.max(1, Math.floor(series.length / 160));
    const sampled = series.filter((_, i) => i % stride === 0);
    const getVal = (s) => {
      if (typeof s === 'number') return s;
      return pickNum(s.infoGain != null ? s.infoGain : (s.entropy != null ? s.entropy : (s.score != null ? s.score : (s.value != null ? s.value : s.gain))), 0);
    };
    const vals = sampled.map(getVal);
    const maxV = Math.max(1, ...vals);
    const minV = Math.min(0, ...vals);
    const span = Math.max(0.001, maxV - minV);
    const step = (W - pad * 2) / Math.max(1, sampled.length - 1);
    const pts = sampled.map((s, i) => {
      const v = vals[i];
      const x = +(pad + i * step).toFixed(1);
      const y = +(H - pad - ((v - minV) / span) * (H - pad * 2)).toFixed(1);
      return `${x},${y}`;
    });
    const poly = pts.join(' ');
    const area = `${pad},${H - pad} ${poly} ${(pad + (sampled.length - 1) * step).toFixed(1)},${H - pad}`;
    const plateauY = +(H - pad - ((0.2 * maxV - minV) / span) * (H - pad * 2)).toFixed(1);
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:128px;display:block;">
        <rect x="${pad}" y="${plateauY}" width="${W - pad * 2}" height="${Math.max(0, (H - pad) - plateauY)}" fill="rgba(248,113,113,0.09)"/>
        <line x1="${pad}" y1="${plateauY}" x2="${W - pad}" y2="${plateauY}" stroke="#f87171" stroke-opacity="0.45" stroke-dasharray="4,3"/>
        <polygon points="${area}" fill="rgba(56,189,248,0.14)"/>
        <polyline points="${poly}" fill="none" stroke="#38bdf8" stroke-width="1.8"/>
        <text x="${pad + 4}" y="${pad + 8}" font-size="8.5" font-family="JetBrains Mono, monospace" fill="#38bdf8">INFO-GAIN / ENTROPY WAVEFORM</text>
        <text x="${W - pad - 4}" y="${plateauY - 4}" text-anchor="end" font-size="8.5" font-family="JetBrains Mono, monospace" fill="#f87171">LOW-INFO PLATEAU ZONE</text>
      </svg>
    `;
  }

  function renderRaudraSantaSVG(sections) {
    if (!Array.isArray(sections) || !sections.length) return '<div style="font-size:12px;opacity:0.65;">No section arc data returned.</div>';
    const W = 680, H = 148, pad = 22;
    const getHeat = (s) => pickNum(s.raudra != null ? s.raudra : (s.heat != null ? s.heat : (s.polemic != null ? s.polemic : s.anger)), 0);
    const getCool = (s) => pickNum(s.santa != null ? s.santa : (s.cold != null ? s.cold : (s.detachment != null ? s.detachment : (s.naturalist != null ? s.naturalist : s.calm))), 0);
    const heats = sections.map(getHeat);
    const cools = sections.map(getCool);
    const maxV = Math.max(10, ...heats, ...cools);
    const step = (W - pad * 2) / Math.max(1, sections.length - 1);
    const toPt = (val, i) => ({
      x: +(pad + i * step).toFixed(1),
      y: +(H - pad - (Math.max(0, val) / maxV) * (H - pad * 2)).toFixed(1)
    });
    const hPts = heats.map(toPt);
    const cPts = cools.map(toPt);
    const hPoly = hPts.map(p => `${p.x},${p.y}`).join(' ');
    const cPoly = cPts.map(p => `${p.x},${p.y}`).join(' ');
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:148px;display:block;">
        <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="currentColor" stroke-opacity="0.18"/>
        <line x1="${pad}" y1="${pad + (H - pad * 2) * 0.5}" x2="${W - pad}" y2="${pad + (H - pad * 2) * 0.5}" stroke="currentColor" stroke-opacity="0.10" stroke-dasharray="3,3"/>
        <polyline points="${hPoly}" fill="none" stroke="#f87171" stroke-width="2.2"/>
        <polyline points="${cPoly}" fill="none" stroke="#38bdf8" stroke-width="2.2"/>
        ${sections.map((s, i) => {
          const secLbl = String(s.section || s.sec || s.id || `S${i + 1}`).slice(0, 5);
          return `
            <circle cx="${hPts[i].x}" cy="${hPts[i].y}" r="3" fill="#f87171"/>
            <circle cx="${cPts[i].x}" cy="${cPts[i].y}" r="3" fill="#38bdf8"/>
            <text x="${hPts[i].x}" y="${H - 5}" text-anchor="middle" font-size="8" font-family="JetBrains Mono, monospace" fill="currentColor" fill-opacity="0.72">${escClean(secLbl)}</text>
          `;
        }).join('')}
        <text x="${pad}" y="12" font-size="9" font-family="JetBrains Mono, monospace" fill="#f87171">● Raudra (Polemic Heat)</text>
        <text x="${pad + 165}" y="12" font-size="9" font-family="JetBrains Mono, monospace" fill="#38bdf8">● Śānta (Cold Naturalist Detachment)</text>
      </svg>
    `;
  }

  function renderOfflineCard(engineName, methodHint) {
    return `
      <div class="al-card">
        <div class="al-row">
          <span><strong>${escClean(engineName)}</strong> not attached in this standalone session</span>
          <span class="ps-badge ps-badge-slop">STANDALONE GUARD</span>
        </div>
        <div style="font-size:12.5px;opacity:0.8;line-height:1.5;">
          Load <code>${escClean(engineName)}</code> (${escClean(methodHint)}) to populate live telemetry here. All other Command Deck tabs remain active.
        </div>
      </div>
    `;
  }

  // --- Styles (Obsidian default, Parchment & Midnight themed) ---
  function injectStyles() {
    if (document.getElementById('atelier-alien-css')) return;
    const s = document.createElement('style');
    s.id = 'atelier-alien-css';
    s.textContent = `
      #atelier-alien-backdrop { position:fixed; inset:0; background:rgba(4,6,11,0.64); backdrop-filter:blur(6px); z-index:1060; opacity:0; pointer-events:none; transition:opacity .2s; }
      #atelier-alien-backdrop.is-open { opacity:1; pointer-events:auto; }
      #atelier-alien-modal {
        position:fixed; top:50%; left:50%; transform:translate(-50%,-48%) scale(0.97);
        width:min(940px, 96vw); height:min(86vh, 820px);
        background:var(--bg-panel, #11131a); color:var(--ink-prose, #e8e6e1);
        border:1px solid var(--accent-gold, #d4a65a); border-radius:16px;
        box-shadow:0 30px 90px rgba(0,0,0,0.72); z-index:1070;
        display:flex; flex-direction:column; opacity:0; pointer-events:none;
        transition:opacity .2s, transform .2s;
        font-family:var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
      }
      #atelier-alien-modal.is-open { opacity:1; pointer-events:auto; transform:translate(-50%,-50%) scale(1); }
      html[data-theme="parchment"] #atelier-alien-modal { background:#f6f1e7; color:#211d18; border-color:#8a5c22; box-shadow:0 24px 64px rgba(33,29,24,0.28); }
      html[data-theme="midnight"] #atelier-alien-modal { background:#0c1220; color:#e5ecf7; border-color:#60a5fa; }
      .al-head { display:flex; align-items:center; justify-content:space-between; padding:13px 18px; border-bottom:1px solid var(--border-subtle, rgba(255,255,255,0.09)); gap:10px; }
      .al-title { font-family:var(--font-display, 'Cormorant Garamond', Georgia, serif); font-size:21px; font-weight:700; display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
      .al-ver { font-family:var(--font-mono, 'JetBrains Mono', monospace); font-size:10px; font-weight:700; padding:2px 6px; border-radius:5px; border:1px solid var(--accent-gold, #d4a65a); color:var(--accent-gold, #d4a65a); letter-spacing:0.06em; }
      html[data-theme="parchment"] .al-ver { color:#8a5c22; border-color:#8a5c22; }
      html[data-theme="midnight"] .al-ver { color:#60a5fa; border-color:#60a5fa; }
      .al-tabs { display:flex; flex-wrap:wrap; gap:5px; padding:9px 18px; border-bottom:1px solid var(--border-subtle, rgba(255,255,255,0.08)); }
      .al-tab { padding:5px 10px; border-radius:8px; font-size:11.5px; font-weight:600; border:1px solid var(--border-subtle, rgba(255,255,255,0.12)); background:rgba(255,255,255,0.04); color:inherit; cursor:pointer; transition:all .14s; white-space:nowrap; }
      .al-tab:hover { border-color:var(--accent-gold, #d4a65a); }
      .al-tab.is-active { border-color:var(--accent-gold, #d4a65a); background:rgba(212,166,90,0.18); color:var(--accent-gold, #d4a65a); }
      html[data-theme="parchment"] .al-tab { background:rgba(33,29,24,0.05); border-color:rgba(33,29,24,0.16); }
      html[data-theme="parchment"] .al-tab.is-active { color:#8a5c22; border-color:#8a5c22; background:rgba(138,92,34,0.14); }
      html[data-theme="midnight"] .al-tab.is-active { color:#60a5fa; border-color:#60a5fa; background:rgba(96,165,250,0.16); }
      .al-subpills { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:2px; }
      .al-subpill { padding:4px 10px; border-radius:999px; font-size:11px; font-weight:600; border:1px solid var(--border-subtle, rgba(255,255,255,0.14)); background:rgba(255,255,255,0.03); color:inherit; cursor:pointer; }
      .al-subpill.is-active { border-color:var(--accent-gold, #d4a65a); background:rgba(212,166,90,0.18); color:var(--accent-gold, #d4a65a); }
      html[data-theme="parchment"] .al-subpill.is-active { color:#8a5c22; border-color:#8a5c22; background:rgba(138,92,34,0.14); }
      html[data-theme="midnight"] .al-subpill.is-active { color:#60a5fa; border-color:#60a5fa; background:rgba(96,165,250,0.16); }
      .al-body { flex:1 1 auto; overflow-y:auto; padding:14px 18px; display:flex; flex-direction:column; gap:11px; }
      .al-card { padding:11px 13px; border-radius:10px; border:1px solid var(--border-subtle, rgba(255,255,255,0.09)); background:rgba(255,255,255,0.03); display:flex; flex-direction:column; gap:6px; }
      .al-card.is-click { cursor:pointer; transition:border-color .14s, background .14s; }
      .al-card.is-click:hover { border-color:var(--accent-gold, #d4a65a); background:rgba(212,166,90,0.08); }
      html[data-theme="parchment"] .al-card { background:rgba(33,29,24,0.03); border-color:rgba(33,29,24,0.14); }
      html[data-theme="midnight"] .al-card { background:rgba(148,163,184,0.06); border-color:rgba(148,163,184,0.18); }
      .al-row { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; font-family:var(--font-mono, 'JetBrains Mono', monospace); font-size:11px; }
      .al-snip { font-family:var(--font-serif, 'Newsreader', Georgia, serif); font-size:13.8px; line-height:1.48; opacity:0.92; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
      .al-kpi-row { display:grid; grid-template-columns:repeat(auto-fit, minmax(138px, 1fr)); gap:8px; }
      .al-kpi { padding:9px 12px; border-radius:10px; background:rgba(255,255,255,0.03); border:1px solid var(--border-subtle, rgba(255,255,255,0.08)); }
      html[data-theme="parchment"] .al-kpi { background:rgba(33,29,24,0.03); border-color:rgba(33,29,24,0.14); }
      .al-kpi-v { font-family:var(--font-mono, monospace); font-size:17px; font-weight:700; color:var(--accent-gold, #d4a65a); }
      html[data-theme="parchment"] .al-kpi-v { color:#8a5c22; }
      html[data-theme="midnight"] .al-kpi-v { color:#60a5fa; }
      .al-kpi-l { font-size:10.5px; opacity:0.75; margin-top:2px; }
      .al-input, .al-select { padding:6px 10px; border-radius:7px; font-family:var(--font-mono, monospace); font-size:12px; background:rgba(0,0,0,0.22); color:inherit; border:1px solid var(--border-subtle, rgba(255,255,255,0.18)); }
      html[data-theme="parchment"] .al-input, html[data-theme="parchment"] .al-select { background:#fffdf9; border-color:rgba(33,29,24,0.24); }
      .al-meter { width:100%; height:6px; border-radius:999px; background:rgba(255,255,255,0.10); overflow:hidden; }
      html[data-theme="parchment"] .al-meter { background:rgba(33,29,24,0.12); }
      .al-meter-fill { height:100%; border-radius:999px; }
      .al-sec-label { font-family:var(--font-mono, monospace); font-size:10.5px; font-weight:700; letter-spacing:0.06em; opacity:0.72; text-transform:uppercase; margin-top:4px; }
      .al-badge-safe { font-family:var(--font-mono, monospace); font-size:10px; font-weight:700; padding:2px 7px; border-radius:999px; background:rgba(52,211,153,0.14); color:#34d399; border:1px solid rgba(52,211,153,0.35); }
      .al-badge-hot { font-family:var(--font-mono, monospace); font-size:10px; font-weight:700; padding:2px 7px; border-radius:999px; background:rgba(248,113,113,0.15); color:#f87171; border:1px solid rgba(248,113,113,0.35); }
      .al-badge-ice { font-family:var(--font-mono, monospace); font-size:10px; font-weight:700; padding:2px 7px; border-radius:999px; background:rgba(56,189,248,0.14); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); }
    `;
    document.head.appendChild(s);
  }

  function ensureModal() {
    let m = document.getElementById('atelier-alien-modal');
    if (m) return m;
    const b = document.createElement('div');
    b.id = 'atelier-alien-backdrop';
    b.addEventListener('click', closeLab);
    document.body.appendChild(b);
    m = document.createElement('section');
    m.id = 'atelier-alien-modal';
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-label', 'Alien Intelligence Command Deck');
    document.body.appendChild(m);
    return m;
  }

  function openLab(tab) {
    if (tab && TAB_ALIASES[tab]) {
      const target = TAB_ALIASES[tab];
      state.activeTab = target;
      if (tab === 'echo' || tab === 'clash' || tab === 'ekg') state.voiceSubTab = tab;
      else if (tab === 'voice') state.voiceSubTab = 'drift';
    }
    const m = ensureModal();
    document.getElementById('atelier-alien-backdrop').classList.add('is-open');
    m.classList.add('is-open');
    renderLab();
  }

  function closeLab() {
    const m = document.getElementById('atelier-alien-modal');
    const b = document.getElementById('atelier-alien-backdrop');
    if (m) m.classList.remove('is-open');
    if (b) b.classList.remove('is-open');
  }

  function jumpToPara(pid, openSurgery) {
    if (!pid) return;
    closeLab();
    if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
      root.StudioBus.goManuscript(pid);
    }
    if (openSurgery && root.ProseSurgery && typeof root.ProseSurgery.openItem === 'function') {
      root.ProseSurgery.openItem(pid);
    }
  }

  // --- Tab Renderers ---
  function renderDominoTab(eng, paraMap) {
    if (!eng.domino) return renderOfflineCard('window.AlienGraphPhysics', 'computeDominoPhysics / simulateDelete');
    const pillars = Array.isArray(eng.domino.pillars) ? eng.domino.pillars : [];
    const deadWoodCount = Array.isArray(eng.domino.deadWood)
      ? eng.domino.deadWood.length
      : pickNum(eng.domino.deadWood, pickNum(eng.domino.stats && eng.domino.stats.deadWoodCount, 0));
    const stats = eng.domino.stats || {};
    const activePid = state.dominoSelectedPid || (pillars[0] ? pickPid(pillars[0]) : '');
    const sim = activePid ? runDominoDelete(activePid) : null;
    const directBroken = sim ? pickNum(sim.directBroken, 0) : 0;
    const totalCascade = sim ? pickNum(sim.totalCascade, 0) : 0;
    const affSecs = sim
      ? (Array.isArray(sim.affectedSections) ? sim.affectedSections.length : pickNum(sim.affectedSections, 0))
      : 0;
    const brokenList = (sim && Array.isArray(sim.brokenParas)) ? sim.brokenParas : [];

    return `
      <div class="al-kpi-row">
        <div class="al-kpi"><div class="al-kpi-v">${pillars.length}</div><div class="al-kpi-l">Load-Bearing Pillars</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${deadWoodCount}</div><div class="al-kpi-l">Zero-Cascade Dead Wood</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${sim ? totalCascade : '—'}</div><div class="al-kpi-l">Cascade Blast Radius</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${sim ? affSecs : '—'}</div><div class="al-kpi-l">Affected Sections</div></div>
      </div>

      <div class="al-card">
        <div class="al-row" style="justify-content:flex-start;">
          <select id="al-domino-select" class="al-select" style="flex:1 1 220px;min-width:180px;">
            ${pillars.slice(0, 40).map(pl => {
              const pid = pickPid(pl);
              const cc = pickNum(pl.cascadeCount != null ? pl.cascadeCount : pl.totalCascade, 0);
              const sec = pickSec(pl) || pickSec(paraMap.get(pid));
              return `<option value="${escClean(pid)}" ${pid === activePid ? 'selected' : ''}>${escClean(pid)} (${escClean(sec)}) — cascade ${cc}</option>`;
            }).join('')}
          </select>
          <input id="al-domino-input" class="al-input" type="text" placeholder="Any P_ID (e.g. P0142)..." value="${escClean(state.dominoSearchInput)}" style="flex:1 1 160px;"/>
          <button id="al-domino-run" class="ps-btn is-primary" type="button">💥 Simulate Delete</button>
        </div>
        ${stats.totalEdges != null ? `<div style="font-size:11px;opacity:0.7;font-family:var(--font-mono,monospace);">Graph stats: ${pickNum(stats.totalNodes, 0)} nodes • ${pickNum(stats.totalEdges, 0)} edges</div>` : ''}
      </div>

      ${sim ? `
        <div class="al-card" style="border-color:${totalCascade >= 4 ? '#f87171' : '#34d399'};">
          <div class="al-row">
            <span>💥 Deleting <strong>${escClean(pickPid(sim.target) || activePid)}</strong> breaks <strong>${totalCascade}</strong> downstream paragraph${totalCascade === 1 ? '' : 's'} across <strong>${affSecs}</strong> section${affSecs === 1 ? '' : 's'}</span>
            <span class="${totalCascade >= 4 ? 'al-badge-hot' : 'al-badge-safe'}">${totalCascade >= 4 ? 'LOAD-BEARING PILLAR' : 'SAFE TO TRIM'} • direct ${directBroken}</span>
          </div>
          ${Array.isArray(sim.affectedSections) && sim.affectedSections.length
            ? `<div style="font-size:11px;font-family:var(--font-mono,monospace);opacity:0.8;">Sections hit: ${sim.affectedSections.map(escClean).join(', ')}</div>`
            : ''}
          ${brokenList.length ? `
            <div class="al-sec-label">Downstream Broken Paragraphs (${brokenList.length})</div>
            ${brokenList.slice(0, 25).map(bp => {
              const bpid = pickPid(bp);
              const bObj = paraMap.get(bpid);
              const bsec = pickSec(bp) || pickSec(bObj);
              const btxt = getParaText(bp) || getParaText(bObj);
              return `
                <div class="al-card is-click" data-al-jump="${escClean(bpid)}" style="padding:8px 10px;">
                  <div class="al-row">
                    <span><strong>${escClean(bpid)}</strong>${bsec ? ` • ${escClean(bsec)}` : ''}</span>
                    <span class="ps-flag-chip">${escClean(bp.reason || (bp.depth != null ? `hop ${bp.depth}` : 'breaks'))}</span>
                  </div>
                  ${btxt ? `<div class="al-snip">${escClean(btxt)}</div>` : ''}
                </div>
              `;
            }).join('')}
          ` : `<div style="font-size:12px;opacity:0.75;">No downstream paragraphs break if ${escClean(activePid)} is removed.</div>`}
        </div>
      ` : ''}

      <div class="al-sec-label">Top Load-Bearing Pillars (Click to Simulate)</div>
      ${pillars.slice(0, 15).map(pl => {
        const pid = pickPid(pl);
        const pObj = paraMap.get(pid);
        const sec = pickSec(pl) || pickSec(pObj);
        const cc = pickNum(pl.cascadeCount != null ? pl.cascadeCount : pl.totalCascade, 0);
        const txt = getParaText(pl) || getParaText(pObj);
        return `
          <div class="al-card is-click" data-al-sim="${escClean(pid)}" style="${pid === activePid ? 'border-color:var(--accent-gold,#d4a65a);' : ''}">
            <div class="al-row">
              <span><strong>${escClean(pid)}</strong> • ${escClean(sec)}</span>
              <span class="al-badge-hot">CASCADE ${cc}</span>
            </div>
            ${txt ? `<div class="al-snip">${escClean(txt)}</div>` : ''}
          </div>
        `;
      }).join('')}
    `;
  }

  function renderInfoTab(eng, paraMap) {
    if (!eng.infoCurve) return renderOfflineCard('window.AlienGraphPhysics', 'computeInformationCurve');
    const series = Array.isArray(eng.infoCurve.series) ? eng.infoCurve.series : [];
    const plateaus = Array.isArray(eng.infoCurve.plateaus) ? eng.infoCurve.plateaus : [];
    const supernovas = Array.isArray(eng.infoCurve.supernovas) ? eng.infoCurve.supernovas : [];
    const stats = eng.infoCurve.stats || {};
    const avgGain = stats.avgEntropy != null ? Number(stats.avgEntropy).toFixed(2)
      : (stats.avgInfoGain != null ? Number(stats.avgInfoGain).toFixed(2) : '—');
    return `
      <div class="al-kpi-row">
        <div class="al-kpi"><div class="al-kpi-v">${series.length}</div><div class="al-kpi-l">Measured Points</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${avgGain}</div><div class="al-kpi-l">Avg Info-Gain / Entropy</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${plateaus.length}</div><div class="al-kpi-l">Zero-Info Plateaus</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${supernovas.length}</div><div class="al-kpi-l">Info Supernovas</div></div>
      </div>

      <div class="al-card">
        <div class="al-row"><span><strong>Shannon Entropy / Information-Gain Waveform</strong></span><span>Click plateaus or supernovas below to inspect</span></div>
        ${renderInfoCurveSVG(series)}
      </div>

      <div class="al-sec-label">Zero-Info Plateaus (Wheel-Spinning Stretches)</div>
      ${plateaus.length ? plateaus.slice(0, 20).map(pl => {
        const startPid = pickPid(pl.start || pl.startPid || pl.p_id || pl);
        const endPid = pickPid(pl.end || pl.endPid || '');
        const sec = pickSec(pl) || pickSec(paraMap.get(startPid));
        const len = pickNum(pl.length != null ? pl.length : pl.count, 0);
        const words = pickNum(pl.words != null ? pl.words : pl.wordCount, 0);
        return `
          <div class="al-card is-click" data-al-jump="${escClean(startPid)}">
            <div class="al-row">
              <span>🏜️ <strong>${escClean(sec)}</strong>: ${escClean(startPid)}${endPid ? ` → ${escClean(endPid)}` : ''}</span>
              <span class="al-badge-hot">PLATEAU${len ? ` • ${len} paras` : ''}${words ? ` • ${words}w` : ''}</span>
            </div>
            ${pl.summary || pl.label ? `<div class="al-snip">${escClean(pl.summary || pl.label)}</div>` : ''}
          </div>
        `;
      }).join('') : '<div class="al-card">No zero-info plateaus detected.</div>'}

      <div class="al-sec-label">Info Supernovas (Highest Density / Novelty Bursts)</div>
      ${supernovas.length ? supernovas.slice(0, 15).map(sn => {
        const pid = pickPid(sn);
        const pObj = paraMap.get(pid);
        const sec = pickSec(sn) || pickSec(pObj);
        const score = pickNum(sn.infoGain != null ? sn.infoGain : (sn.entropy != null ? sn.entropy : sn.score), 0);
        const txt = getParaText(sn) || getParaText(pObj);
        return `
          <div class="al-card is-click" data-al-jump="${escClean(pid)}">
            <div class="al-row">
              <span>🌟 <strong>${escClean(pid)}</strong> • ${escClean(sec)}</span>
              <span class="al-badge-ice">INFO ${Number.isInteger(score) ? score : score.toFixed(2)}</span>
            </div>
            ${txt ? `<div class="al-snip">${escClean(txt)}</div>` : ''}
          </div>
        `;
      }).join('') : '<div class="al-card">No info supernovas returned.</div>'}
    `;
  }

  function renderForgettingTab(eng, paraMap) {
    if (!eng.forgetting) return renderOfflineCard('window.AlienGraphPhysics', 'computeForgettingGaps');
    const gaps = Array.isArray(eng.forgetting.gaps) ? eng.forgetting.gaps : [];
    const stats = eng.forgetting.stats || {};
    return `
      <div class="al-kpi-row">
        <div class="al-kpi"><div class="al-kpi-v">${gaps.length}</div><div class="al-kpi-l">Memory-Decay Gaps</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${pickNum(stats.maxGapWords, gaps.reduce((m, g) => Math.max(m, pickNum(g.wordsGap != null ? g.wordsGap : g.gapWords, 0)), 0)).toLocaleString()}</div><div class="al-kpi-l">Max Word Gap</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${stats.thresholdWords ? Number(stats.thresholdWords).toLocaleString() : '10,000'}</div><div class="al-kpi-l">Gap Threshold (w)</div></div>
        <div class="al-kpi"><div class="al-kpi-v">&lt;38%</div><div class="al-kpi-l">Retention Floor</div></div>
      </div>

      ${gaps.length ? gaps.slice(0, 35).map((g, idx) => {
        const concept = String(g.concept || g.term || g.label || g.name || 'Concept');
        const gapW = pickNum(g.wordsGap != null ? g.wordsGap : (g.gapWords != null ? g.gapWords : g.distanceWords), 0);
        const rawRet = pickNum(g.retention != null ? g.retention : g.retentionPct, 0);
        const retPct = rawRet <= 1 && rawRet > 0 ? Math.round(rawRet * 100) : Math.round(rawRet);
        const lastPid = pickPid(g.lastMention || g.fromPid || g.from);
        const returnPid = pickPid(g.returnMention || g.toPid || g.to || g.p_id);
        const returnSec = pickSec(g.to || paraMap.get(returnPid) || g);
        return `
          <div class="al-card">
            <div class="al-row">
              <span>🧠 <strong>${escClean(concept)}</strong>${returnSec ? ` • re-enters in ${escClean(returnSec)}` : ''}</span>
              <span class="al-badge-hot">${gapW.toLocaleString()}w gap • ${retPct}% retention</span>
            </div>
            <div class="al-meter"><div class="al-meter-fill" style="width:${Math.max(4, Math.min(100, retPct))}%;background:${retPct < 20 ? '#f87171' : '#f59e0b'};"></div></div>
            <div class="al-row" style="font-size:10.5px;opacity:0.82;">
              <span>Last seen: <strong>${escClean(lastPid || '—')}</strong> → Returns at: <strong>${escClean(returnPid || '—')}</strong></span>
            </div>
            <div class="al-row" style="justify-content:flex-start;">
              ${lastPid ? `<button class="ps-btn" data-al-jump="${escClean(lastPid)}">Jump Last</button>` : ''}
              ${returnPid ? `<button class="ps-btn" data-al-jump="${escClean(returnPid)}">Jump Return</button>` : ''}
              <button class="ps-btn is-primary" data-al-queue-bridge="${idx}">📥 Queue 1-Line Bridge</button>
            </div>
          </div>
        `;
      }).join('') : '<div class="al-card">No Ebbinghaus memory-decay gaps (&gt;10,000 words, retention &lt;38%) found.</div>'}
    `;
  }

  function renderArmorTab(eng, paraMap) {
    if (!eng.armor && !eng.seams) {
      return renderOfflineCard('window.AlienArgumentXRay', 'computeEpistemicArmor / computeCohesionSeams');
    }
    const claims = (eng.armor && Array.isArray(eng.armor.unarmedTop)) ? eng.armor.unarmedTop : [];
    const armorStats = (eng.armor && eng.armor.stats) || {};
    const seamList = (eng.seams && Array.isArray(eng.seams.seams)) ? eng.seams.seams : [];
    const seamCount = eng.seams ? pickNum(eng.seams.count, seamList.length) : 0;

    return `
      <div class="al-subpills">
        <button class="al-subpill ${state.armorSubTab === 'claims' ? 'is-active' : ''}" data-al-armor-sub="claims">🎯 Unarmed Universal Claims (${claims.length})</button>
        <button class="al-subpill ${state.armorSubTab === 'seams' ? 'is-active' : ''}" data-al-armor-sub="seams">🧵 Broken Edit Seams (${seamCount})</button>
      </div>

      ${state.armorSubTab === 'claims' ? (
        eng.armor ? `
          <div class="al-kpi-row">
            <div class="al-kpi"><div class="al-kpi-v">${claims.length}</div><div class="al-kpi-l">Top Unarmed Claims</div></div>
            <div class="al-kpi"><div class="al-kpi-v">${pickNum(armorStats.totalClaims != null ? armorStats.totalClaims : armorStats.unarmedCount, claims.length)}</div><div class="al-kpi-l">Total Flagged</div></div>
            <div class="al-kpi"><div class="al-kpi-v">${armorStats.armedPct != null ? `${Math.round(armorStats.armedPct)}%` : '—'}</div><div class="al-kpi-l">Epistemically Armed</div></div>
          </div>
          ${claims.slice(0, 30).map(c => {
            const pid = pickPid(c);
            const pObj = paraMap.get(pid);
            const sec = pickSec(c) || pickSec(pObj);
            const vuln = pickNum(c.vulnerability != null ? c.vulnerability : (c.riskScore != null ? c.riskScore : c.score), 0);
            const txt = getParaText(c) || getParaText(pObj);
            const trigger = c.trigger || c.marker || c.reason || '';
            return `
              <div class="al-card">
                <div class="al-row">
                  <span>🎯 <strong>${escClean(pid)}</strong> • ${escClean(sec)}${trigger ? ` • "${escClean(trigger)}"` : ''}</span>
                  <span class="al-badge-hot">RISK ${vuln}</span>
                </div>
                ${txt ? `<div class="al-snip">${escClean(txt)}</div>` : ''}
                <div class="al-row" style="justify-content:flex-start;">
                  <button class="ps-btn" data-al-jump="${escClean(pid)}">Jump</button>
                  <button class="ps-btn is-primary" data-al-jump="${escClean(pid)}" data-al-surg="1">✂️ Fix</button>
                </div>
              </div>
            `;
          }).join('')}
        ` : renderOfflineCard('window.AlienArgumentXRay.computeEpistemicArmor', 'unarmedTop / stats')
      ) : (
        eng.seams ? `
          <div class="al-kpi-row">
            <div class="al-kpi"><div class="al-kpi-v">${seamCount}</div><div class="al-kpi-l">Broken Edit Seams</div></div>
          </div>
          ${seamList.length ? seamList.slice(0, 30).map(s => {
            const pid = pickPid(s);
            const pObj = paraMap.get(pid);
            const sec = pickSec(s) || pickSec(pObj);
            const prevPid = pickPid(s.prevPid || s.prev || '');
            const opener = s.opener || s.pronoun || '';
            const overlap = s.overlap != null ? `${Math.round(pickNum(s.overlap, 0) <= 1 ? pickNum(s.overlap, 0) * 100 : pickNum(s.overlap, 0))}%` : '';
            const txt = getParaText(s) || getParaText(pObj);
            return `
              <div class="al-card">
                <div class="al-row">
                  <span>🧵 <strong>${escClean(pid)}</strong> • ${escClean(sec)}${prevPid ? ` (after ${escClean(prevPid)})` : ''}</span>
                  <span class="al-badge-hot">${opener ? `Dangling "${escClean(opener)}"` : 'Low Overlap'}${overlap ? ` • ${overlap}` : ''}</span>
                </div>
                ${txt ? `<div class="al-snip">${escClean(txt)}</div>` : ''}
                <div class="al-row" style="justify-content:flex-start;">
                  ${prevPid ? `<button class="ps-btn" data-al-jump="${escClean(prevPid)}">Prev</button>` : ''}
                  <button class="ps-btn is-primary" data-al-jump="${escClean(pid)}" data-al-surg="1">✂️ Fix Seam</button>
                </div>
              </div>
            `;
          }).join('') : '<div class="al-card">No broken edit seams detected.</div>'}
        ` : renderOfflineCard('window.AlienArgumentXRay.computeCohesionSeams', 'seams / count')
      )}
    `;
  }

  function renderArcTab(eng) {
    if (!eng.arc) return renderOfflineCard('window.AlienArgumentXRay', 'computeRaudraSantaArc');
    const sections = Array.isArray(eng.arc.sections) ? eng.arc.sections : [];
    const anomalies = Array.isArray(eng.arc.anomalies) ? eng.arc.anomalies : [];
    const paraAnomalies = Array.isArray(eng.arc.paragraphAnomalies) ? eng.arc.paragraphAnomalies : [];
    const lateSpikes = paraAnomalies.filter(a => a && a.type === 'LATE_POLEMIC_SPIKE');
    const otherParaAnoms = paraAnomalies.filter(a => a && a.type !== 'LATE_POLEMIC_SPIKE');
    const arcSummary = eng.arc.summary || {};
    return `
      <div class="al-kpi-row">
        <div class="al-kpi"><div class="al-kpi-v">${sections.length}</div><div class="al-kpi-l">Sections Mapped</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${anomalies.length}</div><div class="al-kpi-l">Section Anomalies</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${pickNum(arcSummary.paragraphSpikeCount, lateSpikes.length)}</div><div class="al-kpi-l">Late Polemic Spikes</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${paraAnomalies.length}</div><div class="al-kpi-l">Paragraph Anomalies</div></div>
      </div>

      <div class="al-card">
        <div class="al-row"><span><strong>Raudra → Śānta Emotional Trajectory</strong></span><span>Ideal arc cools from Polemic Heat into Cold Naturalist Detachment</span></div>
        ${renderRaudraSantaSVG(sections)}
      </div>

      ${anomalies.length ? `
        <div class="al-sec-label">Section-Level Tonal Anomalies (${anomalies.length})</div>
        ${anomalies.slice(0, 20).map(a => {
          const pid = pickPid(a);
          const sec = pickSec(a);
          const heat = pickNum(a.raudra != null ? a.raudra : (a.heat != null ? a.heat : a.score), 0);
          const desc = a.diagnosis || a.reason || a.note || a.label || getParaText(a);
          return `
            <div class="al-card is-click" data-al-jump="${escClean(pid || sec)}" ${pid ? 'data-al-surg="1"' : ''}>
              <div class="al-row">
                <span>🔥 <strong>${escClean(pid || sec)}</strong>${pid && sec ? ` • ${escClean(sec)}` : ''}</span>
                <span class="al-badge-hot">${escClean(a.type || 'RELAPSE')} • HEAT ${heat}</span>
              </div>
              ${desc ? `<div class="al-snip">${escClean(desc)}</div>` : ''}
            </div>
          `;
        }).join('')}
      ` : '<div class="al-card"><div class="al-row"><span>No section-level tonal relapse spikes detected (0 sections).</span><span class="al-badge-safe">SECTION ARC CLEAN</span></div></div>'}

      ${paraAnomalies.length ? `
        <div class="al-sec-label">Paragraph-Level Tonal Anomalies — ${lateSpikes.length} Late Polemic Spike${lateSpikes.length === 1 ? '' : 's'}${otherParaAnoms.length ? ` + ${otherParaAnoms.length} Early Flat Zone${otherParaAnoms.length === 1 ? '' : 's'}` : ''} (Click to Inspect)</div>
        ${paraAnomalies.slice(0, 25).map(a => {
          const pid = pickPid(a);
          const sec = pickSec(a);
          const heat = pickNum(a.heat != null ? a.heat : a.raudra, 0);
          const det = pickNum(a.detachment != null ? a.detachment : a.santa, 0);
          const isSpike = a.type === 'LATE_POLEMIC_SPIKE';
          const desc = getParaText(a) || a.diagnosis || a.reason || '';
          return `
            <div class="al-card is-click" data-al-jump="${escClean(pid)}" data-al-surg="1">
              <div class="al-row">
                <span>${isSpike ? '🔥' : '🧊'} <strong>${escClean(pid)}</strong> • ${escClean(sec)}</span>
                <span class="${isSpike ? 'al-badge-hot' : 'al-badge-ice'}">${escClean(a.type || 'ANOMALY')} • R ${heat} / Ś ${det}</span>
              </div>
              ${desc ? `<div class="al-snip">${escClean(desc)}</div>` : ''}
            </div>
          `;
        }).join('')}
      ` : ''}

      <div class="al-sec-label">Section Breakdown</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;">
        ${sections.map(s => {
          const secLbl = String(s.section || s.sec || s.id || '');
          const h = pickNum(s.raudra != null ? s.raudra : (s.heat != null ? s.heat : s.polemic), 0);
          const c = pickNum(s.santa != null ? s.santa : (s.cold != null ? s.cold : s.detachment), 0);
          return `
            <div class="al-card" style="padding:8px 10px;">
              <div class="al-row"><strong>${escClean(secLbl)}</strong></div>
              <div class="al-row">
                <span class="al-badge-hot">R ${Math.round(h)}</span>
                <span class="al-badge-ice">Ś ${Math.round(c)}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderBreathTab(eng) {
    if (!eng.breath) return renderOfflineCard('window.AlienArgumentXRay', 'computeBreathProsody');
    const lines = Array.isArray(eng.breath.chokeLines) ? eng.breath.chokeLines
      : (Array.isArray(eng.breath.worstLines) ? eng.breath.worstLines : []);
    const stats = eng.breath.stats || {};
    const totalChokes = pickNum(stats.chokeCount != null ? stats.chokeCount : eng.breath.chokeCount, lines.length);
    const totalLines = pickNum(stats.totalLines != null ? stats.totalLines : eng.breath.totalLinesScanned, 0);
    const maxRun = pickNum(stats.maxRunWords, lines.reduce((m, l) => Math.max(m, pickNum(l.maxBreathSpan != null ? l.maxBreathSpan : (l.runLength != null ? l.runLength : l.wordCount), 0)), 0));
    const hasTTS = Boolean(root.AtelierTTS && typeof root.AtelierTTS.speak === 'function');
    return `
      <div class="al-kpi-row">
        <div class="al-kpi"><div class="al-kpi-v">${totalChokes}</div><div class="al-kpi-l">Choke Lines (≥24w unpunctuated)</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${totalLines.toLocaleString()}</div><div class="al-kpi-l">Lines Scanned</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${maxRun}</div><div class="al-kpi-l">Longest Breath Run (w)</div></div>
      </div>

      ${lines.length ? lines.slice(0, 40).map((ln, idx) => {
        const lineId = String(ln.line_id || ln.lineId || ln.id || '');
        const pid = pickPid(ln);
        const sec = pickSec(ln);
        const spanW = pickNum(ln.maxBreathSpan != null ? ln.maxBreathSpan : (ln.runLength != null ? ln.runLength : (ln.words != null ? ln.words : ln.wordCount)), 0);
        const txt = String(ln.text || ln.line || ln.snippet || '');
        return `
          <div class="al-card">
            <div class="al-row">
              <span>🫁 <strong>${escClean(lineId || pid || `Line ${idx + 1}`)}</strong>${sec ? ` • ${escClean(sec)}` : ''}</span>
              <span class="al-badge-hot">${spanW}w • ${escClean(ln.reason || '0 PAUSES')}</span>
            </div>
            <div class="al-snip">${escClean(txt)}</div>
            <div class="al-row" style="justify-content:flex-start;">
              <button class="ps-btn" data-al-speak="${idx}" ${hasTTS ? '' : 'title="AtelierTTS not loaded"'}>🔊 Hear</button>
              <button class="ps-btn is-primary" data-al-fix-line="${escClean(lineId || pid)}">✂️ Fix</button>
            </div>
          </div>
        `;
      }).join('') : '<div class="al-card">No audiobook choke lines (≥24 words with zero punctuation pause) found.</div>'}
    `;
  }

  function renderVoiceTab(data) {
    const subPills = `
      <div class="al-subpills">
        <button class="al-subpill ${state.voiceSubTab === 'drift' ? 'is-active' : ''}" data-al-voice-sub="drift">🧬 Voice-DNA Drift (${data.imposters.length})</button>
        <button class="al-subpill ${state.voiceSubTab === 'echo' ? 'is-active' : ''}" data-al-voice-sub="echo">🔁 Echo Twins & Leaks (${data.echoTwins.length})</button>
        <button class="al-subpill ${state.voiceSubTab === 'clash' ? 'is-active' : ''}" data-al-voice-sub="clash">⚖️ Contradictions (${data.clashes.length})</button>
        <button class="al-subpill ${state.voiceSubTab === 'ekg' ? 'is-active' : ''}" data-al-voice-sub="ekg">⚡ Reader EKG (${data.deathZones.length})</button>
      </div>
    `;

    if (state.voiceSubTab === 'drift') {
      return subPills + `
        <div class="al-card">
          <div class="al-row"><span><strong>Voice-DNA Baseline:</strong> Calibrated from raw Voice-Locked chapters (AN, INTRO, CH01–CH05)</span><span>Higher = drifted furthest from your natural voice</span></div>
          ${renderSeismographSVG(data.secDrift)}
        </div>
        ${data.imposters.map(item => `
          <div class="al-card is-click" data-al-jump="${escClean(item.p.p_id)}" data-al-surg="1">
            <div class="al-row">
              <span><strong>${escClean(item.p.p_id)}</strong> • ${escClean(item.p.section)} • ${item.wc}w</span>
              <span class="ps-badge ${item.dist >= 65 ? 'ps-badge-crit' : 'ps-badge-slop'}">DRIFT ${item.dist} • ${escClean(item.driver)}</span>
            </div>
            <div class="al-snip">${escClean(item.txt)}</div>
          </div>
        `).join('')}
      `;
    }
    if (state.voiceSubTab === 'echo') {
      return subPills + `
        <div class="al-kpi-row">
          <div class="al-kpi"><div class="al-kpi-v">${data.echoTwins.length}</div><div class="al-kpi-l">Distant 3-Gram Echo Twins</div></div>
          <div class="al-kpi"><div class="al-kpi-v">${data.prematureLeaks.length}</div><div class="al-kpi-l">Premature Concept Leaks</div></div>
          <div class="al-kpi"><div class="al-kpi-v">${data.orphanConcepts.length}</div><div class="al-kpi-l">Single-Use Orphan Concepts</div></div>
        </div>
        ${data.echoTwins.slice(0, 20).map(e => `
          <div class="al-card">
            <div class="al-row">
              <span>🔁 <strong>${escClean(e.a.p_id)}</strong> (${escClean(e.a.section)}) ↔ <strong>${escClean(e.b.p_id)}</strong> (${escClean(e.b.section)})</span>
              <span class="ps-badge ps-badge-slop">${e.sim}% overlap • ${e.gap} paras apart</span>
            </div>
            <div class="al-snip"><strong>1st:</strong> ${escClean(e.txtA)}</div>
            <div class="al-snip"><strong>Echo:</strong> ${escClean(e.txtB)}</div>
            <div class="al-row" style="justify-content:flex-start;">
              <button class="ps-btn" data-al-jump="${escClean(e.a.p_id)}">Jump 1st</button>
              <button class="ps-btn" data-al-jump="${escClean(e.b.p_id)}" data-al-surg="1">✂️ Fix Echo</button>
            </div>
          </div>
        `).join('')}
        ${data.prematureLeaks.length ? `<div class="al-sec-label">⏳ Premature Concept Leaks (Used Before Definition)</div>` + data.prematureLeaks.slice(0, 12).map(l => `
          <div class="al-card is-click" data-al-jump="${escClean(l.usedAt.p_id)}">
            <div class="al-row">
              <span><strong>${escClean(l.concept)}</strong></span>
              <span>Used at ${escClean(l.usedAt.p_id)} (${escClean(l.usedAt.section)}) → Defined ${l.gap} paras later at ${escClean(l.definedAt.p_id)}</span>
            </div>
          </div>
        `).join('') : ''}
      `;
    }
    if (state.voiceSubTab === 'clash') {
      return subPills + (data.clashes.length ? data.clashes.map(c => `
        <div class="al-card">
          <div class="al-row">
            <span>⚖️ Concept: <strong>${escClean(c.concept)}</strong></span>
            <span class="ps-badge ps-badge-slop">"${escClean(c.a.match)}" vs "${escClean(c.n.match)}"</span>
          </div>
          <div class="al-snip"><strong>${escClean(c.a.p.p_id)} (${escClean(c.a.p.section)}):</strong> ${escClean(c.a.txt)}</div>
          <div class="al-snip"><strong>${escClean(c.n.p.p_id)} (${escClean(c.n.p.section)}):</strong> ${escClean(c.n.txt)}</div>
          <div class="al-row" style="justify-content:flex-start;">
            <button class="ps-btn" data-al-jump="${escClean(c.a.p.p_id)}">Jump ${escClean(c.a.p.p_id)}</button>
            <button class="ps-btn" data-al-jump="${escClean(c.n.p.p_id)}">Jump ${escClean(c.n.p.p_id)}</button>
          </div>
        </div>
      `).join('') : '<div class="al-card">No cross-chapter polarity clashes detected.</div>');
    }
    return subPills + `
      <div class="al-card">
        <div class="al-row"><span><strong>Reader Attention EKG</strong> (Clause length + abstraction + concept burst − concrete anchors)</span><span>${data.deathZones.length} Reader Death Zones</span></div>
        ${renderEkgSVG(data.ekgSeries)}
      </div>
      ${data.deathZones.map(z => `
        <div class="al-card is-click" data-al-jump="${escClean(z.start.p_id)}">
          <div class="al-row">
            <span>🚨 <strong>${escClean(z.start.section)}</strong>: ${escClean(z.start.p_id)} → ${escClean(z.end.p_id)} (${z.count} consecutive dense paras, ${z.words}w)</span>
            <span class="ps-badge ps-badge-crit">FATIGUE ${z.avgLoad}/100</span>
          </div>
          <div style="font-size:12px;opacity:0.8;">Drop a concrete example, sharp 5-word beat, or trim abstraction here to prevent reader drop-off.</div>
        </div>
      `).join('')}
    `;
  }

  function renderScalpelTab(data) {
    const eligible = data.cutPool.filter(x =>
      (state.cutRules.orphans && x.isOrphan) ||
      (state.cutRules.echoes && x.isEcho) ||
      (state.cutRules.slop && x.slop >= 34)
    );
    const needCut = Math.max(0, data.totalWords - state.cutTarget);
    let accW = 0;
    const picked = [];
    for (const item of eligible) {
      if (accW >= needCut) break;
      picked.push(item);
      accW += item.wc;
    }
    const projected = data.totalWords - accW;
    const pagesSaved = Math.round(accW / 275);
    return `
      <div class="al-kpi-row">
        <div class="al-kpi"><div class="al-kpi-v">${data.totalWords.toLocaleString()}</div><div class="al-kpi-l">Current Words</div></div>
        <div class="al-kpi"><div class="al-kpi-v">${projected.toLocaleString()}</div><div class="al-kpi-l">Projected After Cut</div></div>
        <div class="al-kpi"><div class="al-kpi-v">-${accW.toLocaleString()}w</div><div class="al-kpi-l">${picked.length} Paras (~${pagesSaved} pages)</div></div>
        <div class="al-kpi"><div class="al-kpi-v" style="color:#34d399;">🛡️ ${data.protectedPillarCount}</div><div class="al-kpi-l">Tarjan Pillars Protected</div></div>
      </div>
      <div class="al-card">
        <div class="al-row">
          <label><strong>Target Main-Text Ceiling:</strong> ${state.cutTarget.toLocaleString()} words</label>
          <input id="al-cut-slider" type="range" min="75000" max="105000" step="1000" value="${state.cutTarget}" style="width:240px;"/>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="ps-btn ${state.cutRules.orphans ? 'is-active' : ''}" data-al-rule="orphans">0-Edge Orphans</button>
          <button class="ps-btn ${state.cutRules.echoes ? 'is-active' : ''}" data-al-rule="echoes">Echo Twins</button>
          <button class="ps-btn ${state.cutRules.slop ? 'is-active' : ''}" data-al-rule="slop">High-Slop Bloat</button>
          <span class="al-badge-safe">🛡️ Voice-Locked + Pillars (cascade≥4) Auto-Protected</span>
        </div>
      </div>
      ${picked.slice(0, 35).map(item => `
        <div class="al-card">
          <div class="al-row">
            <span><strong>${escClean(item.p.p_id)}</strong> • ${escClean(item.p.section)} • ${item.wc}w</span>
            <span>${item.reasons.map(r => `<span class="ps-flag-chip">${escClean(r)}</span>`).join(' ')}</span>
          </div>
          <div class="al-snip">${escClean(item.txt)}</div>
          <div class="al-row" style="justify-content:flex-start;">
            <button class="ps-btn" data-al-jump="${escClean(item.p.p_id)}" data-al-surg="1">✂️ Inspect</button>
            <button class="ps-btn is-primary" data-al-queue-cut="${escClean(item.p.p_id)}">📥 Queue Move-to-Backmatter</button>
          </div>
        </div>
      `).join('')}
    `;
  }

  // --- Main Render & Event Wiring ---
  function renderLab() {
    const m = ensureModal();
    const data = computeAllTelemetry();
    const eng = computeEngineTelemetry();
    const paraMap = getParaLookup();

    const tabs = [
      { id: 'domino', label: '💥 Domino Simulator' },
      { id: 'info', label: '📈 Info-Gain & Plateaus' },
      { id: 'forget', label: '🧠 Forgetting Curve' },
      { id: 'armor', label: '🎯 Unarmed Claims & Seams' },
      { id: 'arc', label: '🔥→🧊 Raudra-Śānta Arc' },
      { id: 'breath', label: '🫁 Breath & Choke Lines' },
      { id: 'voice', label: '🧬 Voice-DNA & Echoes' },
      { id: 'scalpel', label: '🗡️ 85k Pillar-Safe Scalpel' }
    ];

    let bodyHtml = '';
    if (state.activeTab === 'domino') bodyHtml = renderDominoTab(eng, paraMap);
    else if (state.activeTab === 'info') bodyHtml = renderInfoTab(eng, paraMap);
    else if (state.activeTab === 'forget') bodyHtml = renderForgettingTab(eng, paraMap);
    else if (state.activeTab === 'armor') bodyHtml = renderArmorTab(eng, paraMap);
    else if (state.activeTab === 'arc') bodyHtml = renderArcTab(eng);
    else if (state.activeTab === 'breath') bodyHtml = renderBreathTab(eng);
    else if (state.activeTab === 'voice') bodyHtml = renderVoiceTab(data);
    else if (state.activeTab === 'scalpel') bodyHtml = renderScalpelTab(data);

    m.innerHTML = `
      <div class="al-head">
        <div class="al-title">
          <span>🧠 Alien Intelligence Command Deck</span>
          <span class="al-ver">v4.0</span>
          <span class="ps-badge ps-badge-hash">${data.totalWords.toLocaleString()}w • ${data.paraCount} paras</span>
        </div>
        <button class="ps-btn" data-al-close type="button">✕ Close</button>
      </div>
      <div class="al-tabs">
        ${tabs.map(t => `<button type="button" class="al-tab ${state.activeTab === t.id ? 'is-active' : ''}" data-al-tab="${t.id}">${t.label}</button>`).join('')}
      </div>
      <div class="al-body">${bodyHtml}</div>
    `;

    // Close & tabs
    const closeBtn = m.querySelector('[data-al-close]');
    if (closeBtn) closeBtn.addEventListener('click', closeLab);
    m.querySelectorAll('[data-al-tab]').forEach(b => b.addEventListener('click', () => {
      state.activeTab = b.getAttribute('data-al-tab');
      renderLab();
    }));

    // Sub-pills
    m.querySelectorAll('[data-al-voice-sub]').forEach(b => b.addEventListener('click', () => {
      state.voiceSubTab = b.getAttribute('data-al-voice-sub');
      renderLab();
    }));
    m.querySelectorAll('[data-al-armor-sub]').forEach(b => b.addEventListener('click', () => {
      state.armorSubTab = b.getAttribute('data-al-armor-sub');
      renderLab();
    }));

    // Jump & surgery links
    m.querySelectorAll('[data-al-jump]').forEach(el => el.addEventListener('click', () => {
      jumpToPara(el.getAttribute('data-al-jump'), el.getAttribute('data-al-surg') === '1');
    }));

    // Domino Simulator controls
    const domSel = m.querySelector('#al-domino-select');
    if (domSel) domSel.addEventListener('change', () => {
      state.dominoSelectedPid = domSel.value;
      state.dominoSearchInput = '';
      renderLab();
    });
    const domInput = m.querySelector('#al-domino-input');
    const triggerDominoInput = () => {
      if (!domInput) return;
      const val = domInput.value.trim();
      state.dominoSearchInput = val;
      if (val) { state.dominoSelectedPid = val; renderLab(); }
    };
    const domRun = m.querySelector('#al-domino-run');
    if (domRun) domRun.addEventListener('click', triggerDominoInput);
    if (domInput) domInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') triggerDominoInput(); });
    m.querySelectorAll('[data-al-sim]').forEach(el => el.addEventListener('click', () => {
      state.dominoSelectedPid = el.getAttribute('data-al-sim') || '';
      state.dominoSearchInput = '';
      renderLab();
    }));

    // Forgetting Curve 1-click Queue 1-Line Bridge
    m.querySelectorAll('[data-al-queue-bridge]').forEach(b => b.addEventListener('click', () => {
      const idx = Number(b.getAttribute('data-al-queue-bridge'));
      const gaps = (eng.forgetting && Array.isArray(eng.forgetting.gaps)) ? eng.forgetting.gaps : [];
      const g = gaps[idx];
      if (!g) return;
      const concept = String(g.concept || g.term || g.label || g.name || 'Concept');
      const gapW = pickNum(g.wordsGap != null ? g.wordsGap : (g.gapWords != null ? g.gapWords : g.distanceWords), 0);
      const lastPid = pickPid(g.lastMention || g.fromPid || g.from);
      const returnPid = pickPid(g.returnMention || g.toPid || g.to || g.p_id);
      const returnSec = pickSec(g.to || paraMap.get(returnPid) || g);
      if (root.CommandDock && typeof root.CommandDock.queueCommand === 'function') {
        root.CommandDock.queueCommand(`[BRIDGE_FORGETTING_GAP] Add a 1-line memory bridge for "${concept}" at ${returnPid} (last seen at ${lastPid}, ${gapW.toLocaleString()}w gap).`, {
          target_type: 'PARA', section: returnSec, p_id: returnPid, intent: '1-Line Bridge'
        });
        toast(`Queued 1-line bridge for "${concept}".`, 'success');
      } else {
        toast('CommandDock not available in standalone mode.', 'warn');
      }
    }));

    // Breath & Choke Lines actions
    m.querySelectorAll('[data-al-speak]').forEach(b => b.addEventListener('click', () => {
      const idx = Number(b.getAttribute('data-al-speak'));
      const lines = (eng.breath && Array.isArray(eng.breath.chokeLines)) ? eng.breath.chokeLines : [];
      const ln = lines[idx];
      if (!ln) return;
      const txt = String(ln.text || ln.line || ln.snippet || '');
      const id = String(ln.line_id || ln.lineId || ln.id || `Line ${idx + 1}`);
      if (root.AtelierTTS && typeof root.AtelierTTS.speak === 'function') {
        root.AtelierTTS.speak(txt, { title: `Choke Line — ${id}` });
      } else {
        toast('AtelierTTS not loaded in this view.', 'warn');
      }
    }));
    m.querySelectorAll('[data-al-fix-line]').forEach(b => b.addEventListener('click', () => {
      const lineId = b.getAttribute('data-al-fix-line');
      if (!lineId) return;
      closeLab();
      if (root.ProseSurgery && typeof root.ProseSurgery.openItem === 'function') {
        root.ProseSurgery.openItem(lineId);
      } else {
        toast('ProseSurgery not loaded in this view.', 'warn');
      }
    }));

    // Scalpel controls
    const slider = m.querySelector('#al-cut-slider');
    if (slider) slider.addEventListener('input', () => { state.cutTarget = Number(slider.value); renderLab(); });
    m.querySelectorAll('[data-al-rule]').forEach(b => b.addEventListener('click', () => {
      const k = b.getAttribute('data-al-rule');
      state.cutRules[k] = !state.cutRules[k];
      renderLab();
    }));
    m.querySelectorAll('[data-al-queue-cut]').forEach(b => b.addEventListener('click', () => {
      const pid = b.getAttribute('data-al-queue-cut');
      const item = data.cutPool.find(x => x.p.p_id === pid);
      if (!item) return;
      if (root.CommandDock && typeof root.CommandDock.queueCommand === 'function') {
        root.CommandDock.queueCommand(`[SCALPEL_DEMOTE_BACKMATTER] Move ${pid} (${item.wc}w; ${item.reasons.join(', ')}) to Backmatter / Cut.`, {
          target_type: 'PARA', section: item.p.section, p_id: pid, voice_locked: false, intent: 'Cut / Backmatter', excerpt: item.txt.slice(0, 140)
        });
        toast(`Queued ${pid} for backmatter cut.`, 'success');
      } else {
        toast('CommandDock not available in standalone mode.', 'warn');
      }
    }));
  }

  function injectTopbarButton() {
    const util = document.querySelector('.atelier-util-cluster');
    if (util && !util.querySelector('#atelier-alien-btn')) {
      const btn = document.createElement('button');
      btn.id = 'atelier-alien-btn';
      btn.type = 'button';
      btn.className = 'atelier-util-btn';
      btn.title = 'Alien Intelligence Command Deck v4.0: Domino Physics, Info-Gain, Forgetting Curve, Claims & Seams, Raudra-Śānta Arc, Breath Lines, Voice-DNA & Pillar-Safe Scalpel (Alt+X)';
      btn.innerHTML = '<span>🧠</span><span>Alien Lab</span>';
      btn.addEventListener('click', () => openLab('domino'));
      util.insertBefore(btn, util.firstChild);
    }
  }

  function init() {
    injectStyles();
    injectTopbarButton();
    const obs = new MutationObserver(() => injectTopbarButton());
    obs.observe(document.body, { childList: true, subtree: true });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const m = document.getElementById('atelier-alien-modal');
        if (m && m.classList.contains('is-open')) closeLab();
      } else if (e.altKey && (e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        openLab('domino');
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else setTimeout(init, 180);

  root.AlienLab = {
    openLab,
    closeLab,
    computeAllTelemetry,
    computeEngineTelemetry,
    version: '4.0'
  };
})(window);
