/**
 * ANTI-PHILOSOPHY Command Center — Forensic LLM-Slop Radar & Prose Surgery Studio (v3.3)
 * Zero-dependency client-side forensic engine covering ALL 1,288 paragraph hashes & 6,798 line hashes:
 *   - 6-Axis Hexagonal SVG Radar Chart per Paragraph Hash (P####-xxxxxx) or Line Hash (L#####-xxxxxx)
 *   - 16 Forensic Detectors:
 *       1. Antithesis / "Not X, but Y" & "Isn't just X, it's Y"
 *       2. Tricolon / Rule-of-Three & Parallel-Adjective Symmetry
 *       3. LLM Closures & Epigrammatic Mic-Drop Punchlines
 *       4. Rhythm, Burstiness Failure (Low CV) & Participial Tail-Stacking (", V-ing...")
 *       5. Unseen Stylometrics: Nominalization Density, Copula Bloat, Metadiscourse Signposting,
 *          Faux-Poetic/Drama Clichés ("quietly", "architecture of", "beneath the surface"),
 *          Epistemic Hedging, and Syntactic Starter Repetition
 *       6. AI Transitions, Buzzwords, Em-Dashes, Reveal-Colons & Self-Help Imperatives
 *   - Chapter-by-Chapter Slop Heatmap + Searchable Hash Radar (Paras & Lines)
 *   - 1-Click Deterministic De-Slop + 4 Structural Variations + Word-Level Red/Green Diff
 *   - Direct Queue to CommandDock (PARA or LINE hash target) + Voice-Lock Guard (AN, INTRO, CH01–CH05)
 */
(function (root) {
  'use strict';

  if (root.__ATELIER_SURGERY_INIT__) return;
  root.__ATELIER_SURGERY_INIT__ = true;

  const VOICE_LOCKED_SECTIONS = new Set(['AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04', 'CH05']);
  const VOICE_CENTROID_SECTIONS = new Set(['AN', 'INTRO', 'CH01', 'CH02', 'CH03', 'CH04']);

  // --- Forensic Pattern Banks (Calibrated for Philosophical Prose) ---
  const PAT_NOT_X_BUT_Y = [
    /\b(?:is|are|was|were|it’s|it's|that’s|that's|isn’t|isn't|aren’t|aren't|doesn’t|doesn't|don’t|don't|didn’t|didn't)\s+not\s+(?:just|merely|simply|only)\s+[^.,;?!]{2,48}?(?:,|;|\u2014|--)\s*(?:but(?:\s+also|\s+rather)?|it\s+is|it’s|it's|they\s+are|rather)\b/gi,
    /\bnot\s+(?:just|merely|simply|only)\s+[^.,;?!]{2,40}?(?:,|;|\u2014|--|\.)\s*(?:it\s+is|it’s|it's|they\s+are|but\s+(?:also|rather))\b/gi,
    /\bless\s+about\s+[^.,;?!]{2,35}?\s+and\s+more\s+about\b/gi,
    /\bmore\s+than\s+(?:just|merely)\s+[^.,;?!]{2,32}?,\s+it\s+(?:is|becomes|reveals|exposes)\b/gi,
    /\bnever\s+about\s+[^.,;?!]{2,30}?(?:,|;|\u2014|--)\s*(?:it\s+is\s+|it’s\s+|it's\s+)?(?:always|only)\s+about\b/gi
  ];

  const PAT_TRICOLON = [
    /\b[a-z]+(?:ing|tion|ment|ness|ity|al|ic|ous|ive|ly),\s+[a-z]+(?:ing|tion|ment|ness|ity|al|ic|ous|ive|ly),\s+and\s+[a-z]+(?:ing|tion|ment|ness|ity|al|ic|ous|ive|ly)\b/gi,
    /\b(?:quiet|silent|cold|subtle|deep|fragile|relentless|invisible|brutal|sharp|soft|hollow)\s+(?:yet|and)\s+(?:relentless|profound|unforgiving|inevitable|persistent|quiet|deep|sharp|brutal|terrifying|inescapable)\b/gi,
    /\bthe\s+[a-z]{3,14},\s+the\s+[a-z]{3,14},\s+and\s+the\s+[a-z]{3,14}\b/gi
  ];

  const PAT_LLM_CLOSURES = [
    /(?:^|[.!?]\s+)(?:And\s+)?(?:that|this)\s+(?:is|was)\s+(?:the\s+)?(?:real|quiet|true|hidden|silent|ultimate|entire|whole)\s+(?:tragedy|irony|cost|price|point|lesson|truth|secret|catch|paradox|shift)\b/gi,
    /(?:^|[.!?]\s+)(?:In\s+the\s+end|At\s+the\s+end\s+of\s+the\s+day|Ultimately|Everything\s+else\s+is\s+(?:just\s+)?noise|And\s+once\s+you\s+see\s+it|You\s+cannot\s+unsee\s+it|Welcome\s+to\s+the|That’s\s+the\s+catch|That's\s+the\s+catch|Full\s+stop\.|Period\.)/gi,
    /(?:^|[.!?]\s+)Because\s+(?:when\s+you\s+strip\s+away|in\s+a\s+world\s+where|at\s+the\s+end\s+of|once\s+you\s+realize)\b/gi,
    /(?:^|[.!?]\s+)(?:It\s+changes\s+everything|Nothing\s+is\s+ever\s+the\s+same|And\s+that\s+makes\s+all\s+the\s+difference)\b/gi
  ];

  const PAT_PARTICIPIAL_TAIL = /,\s+(?:turning|making|leaving|creating|forcing|shaping|revealing|exposing|ensuring|allowing|transforming|reducing|rendering|producing|feeding|breeding|fueling|driving|keeping|pushing|pulling|echoing|mirroring|signaling|masking|hiding|eroding|quietly\s+\w+ing)\b/gi;

  const PAT_METADISCOURSE = /\b(In other words|Put differently|To be clear|Notice how|Think of it as|Consider the|Imagine a|What this means is|The point is|Let us look at|Let’s look at|Here is why|Here’s why|To understand this|Viewed through this lens|Through this lens)\b/gi;

  const PAT_FAUX_POETIC = /\b(quietly|silently|relentlessly|invisible\s+(?:hand|cage|architecture|machinery|script|gravity)|architecture\s+of|machinery\s+of|choreography\s+of|theatre\s+of|theater\s+of|illusion\s+of|weight\s+of|shadow\s+of|echoes\s+of|beneath\s+the\s+surface|strip(?:ping)?\s+away|quiet\s+(?:desperation|violence|collapse|surrender|tragedy|machinery|architecture)|mirrors\s+the)\b/gi;

  const PAT_HEDGES = /\b(tends?\s+to|in\s+many\s+ways|at\s+some\s+level|to\s+a\s+(?:certain\s+)?degree|can\s+feel\s+like|may\s+appear|arguably|seemingly|often\s+times|more\s+often\s+than\s+not|in\s+a\s+sense|so\s+to\s+speak)\b/gi;

  const PAT_SLOP_LEXICON = [
    { label: 'AI Transition', weight: 14, re: /\b(Moreover|Furthermore|Crucially|Ultimately|Naturally|Consequently|Notably|Indeed|Additionally|Importantly|Remarkably),?\b/gi },
    { label: 'AI Throat-Clear', weight: 15, re: /\b(That being said|Here is the thing|Here’s the thing|Here's the thing|It is important to note(?: that)?|It is worth noting(?: that)?|In essence|At its core|When it comes to|Let us|Let’s explore|In today’s world|In today's world)\b,?/gi },
    { label: 'AI Buzzword', weight: 12, re: /\b(delve|tapestry|nuanced|multifaceted|paradigm|underscore[sd]?|testament|resonate[sd]?|landscape|unpack(?:ing|ed|s)?|sit with|hold space|glitch(?:es)?|synerg\w*|holistic|leverage[sd]?|utilize[sd]?|foster(?:ing|ed|s)?|navigat(?:e|ing)\s+the|profound(?:ly)?)\b/gi },
    { label: 'Self-Help Drift', weight: 15, re: /\b(you must|you should|you need to|remember to|allow yourself|embrace the|learn to|practice being|give yourself permission|take a moment to|ask yourself)\b/gi },
    { label: 'Wait-Hook', weight: 13, re: /\bWait,\s+(why|does|what|how|is|but)\b/gi }
  ];

  const NOMINALIZATION_RE = /\b[a-z]{5,}(?:tion|sion|ment|ness|ity|ance|ence|ism|ization|isation)\b/gi;
  const COPULA_RE = /\b(?:is|are|was|were|be|been|being|becomes?|became|remains?|remained|seems?|seemed)\b/gi;
  const CONTRACTION_RE = /\b(?:don|doesn|didn|won|can|couldn|wouldn|shouldn|isn|aren|wasn|weren|haven|hasn|hadn|it|that|there|what|who|you|we|they|let|I)(?:'|’)t\b|\b(?:it|that|there|what|who|he|she|let)(?:'|’)s\b|\b(?:you|we|they)(?:'|’)re\b|\b(?:I|you|we|they)(?:'|’)ve\b|\bI(?:'|’)m\b/gi;
  const FIRST_PERSON_RE = /\b(?:I|me|my|mine|we|us|our|ours)\b/gi;

  const state = {
    currentItem: null, // { kind: 'PARA'|'LINE', id, hash, p_id, l_id, section, text, locked, paraRef }
    originalText: '',
    draftText: '',
    activeMode: 'deslop',
    viewMode: 'diff', // 'diff' | 'edit' | 'radar'
    radarScope: 'para', // 'para' | 'line'
    radarFilter: 'all', // 'all' | 'unlocked' | 'locked'
    radarQuery: '',
    radarAxisFilter: 'all', // 'all' | 'antithesis' | 'tricolon' | 'closure' | 'rhythm' | 'unseen' | 'lexicon'
    paraRadarCache: null,
    lineRadarCache: null,
    chapterHeatmapCache: null,
    voiceCentroidCache: null,
    observer: null
  };

  // --- Helpers ---
  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function extractHash(id) {
    const s = String(id || '');
    const idx = s.lastIndexOf('-');
    return idx >= 0 ? s.slice(idx + 1) : s;
  }

  function getParaText(para) {
    if (!para) return '';
    if (typeof para.text === 'string' && para.text.trim()) return para.text;
    if (Array.isArray(para.lines) && para.lines.length) {
      return para.lines.map(l => (l && l.text) || '').filter(Boolean).join(' ');
    }
    return '';
  }

  function isVoiceLocked(para) {
    if (!para) return false;
    if (para.voice_protected || para.voice_locked) return true;
    const sec = String(para.section || '').toUpperCase().trim();
    if (VOICE_LOCKED_SECTIONS.has(sec)) return true;
    const pid = String(para.p_id || '').toUpperCase();
    return /^(AN|INTRO|CH0[1-5])[-_]/.test(pid);
  }

  function wordCount(s) {
    const t = String(s || '').trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function splitSentences(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(/(?<=[.!?]["”’)]?)\s+(?=[A-Z0-9“"‘'(])/)
      .filter(Boolean);
  }

  function matchAllPatterns(raw, patterns) {
    const hits = [];
    for (const re of patterns) {
      re.lastIndex = 0;
      const m = raw.match(re);
      if (m && m.length) hits.push(...m.map(x => x.trim()));
    }
    return hits;
  }

  /**
   * 16-Detector / 6-Axis Forensic LLM-Slop Scanner
   * Works identically on both Paragraph hashes (1,288) and Line hashes (6,798).
   */
  function scanSlop(text, kind) {
    const raw = String(text || '').trim();
    const words = wordCount(raw);
    const sents = splitSentences(raw);
    const isLine = kind === 'LINE';
    const flags = [];

    const axes = {
      antithesis: 0, // Not X, but Y
      tricolon: 0,   // Rule of 3 / Parallel symmetry
      closure: 0,    // LLM epigrammatic mic-drop closures
      rhythm: 0,     // Burstiness failure, participial tails, em-dash/colon rhythm
      unseen: 0,     // Nominalization, copula bloat, metadiscourse, faux-poetic, hedges, starter repetition
      lexicon: 0     // AI transitions, buzzwords, self-help drift, markdown leaks
    };

    if ((!isLine && words < 14) || words < 5) {
      return { score: 0, grade: 'CLEAN', axes, flags, words, sentences: sents.length, metrics: {} };
    }

    // 1. Axis: Antithesis ("Isn't just X, it's Y" / "Not merely X — it's Y")
    const antiHits = matchAllPatterns(raw, PAT_NOT_X_BUT_Y);
    if (antiHits.length) {
      axes.antithesis = Math.min(100, antiHits.length * 48);
      flags.push({ axis: 'antithesis', label: 'Not-X-But-Y', count: antiHits.length, examples: antiHits.slice(0, 2).map(s => s.slice(0, 42)), severity: 'high' });
    }

    // 2. Axis: Tricolon & Parallel Symmetry
    const triHits = matchAllPatterns(raw, PAT_TRICOLON);
    let anaphoraHits = 0;
    if (sents.length >= 3) {
      const starts = sents.map(s => s.split(/\s+/).slice(0, 2).join(' ').toLowerCase());
      for (let i = 0; i <= starts.length - 3; i++) {
        if (starts[i] && starts[i] === starts[i + 1] && starts[i + 1] === starts[i + 2]) anaphoraHits++;
      }
    }
    if (triHits.length || anaphoraHits) {
      axes.tricolon = Math.min(100, triHits.length * 36 + anaphoraHits * 45);
      if (triHits.length) flags.push({ axis: 'tricolon', label: 'Tricolon / Symmetry', count: triHits.length, examples: triHits.slice(0, 2), severity: 'med' });
      if (anaphoraHits) flags.push({ axis: 'tricolon', label: 'Triple Anaphora', count: anaphoraHits, examples: ['3× identical opener'], severity: 'high' });
    }

    // 3. Axis: LLM Closures & Epigrammatic Mic-Drops
    const closeHits = matchAllPatterns(raw, PAT_LLM_CLOSURES);
    // Also detect synthetic 3–7 word closing punchline right after a long sentence
    let micDrop = 0;
    if (!isLine && sents.length >= 3) {
      const lastW = wordCount(sents[sents.length - 1]);
      const prevW = wordCount(sents[sents.length - 2]);
      if (lastW >= 2 && lastW <= 6 && prevW >= 22 && /^(That|This|It|And|Nothing|Everything)\b/.test(sents[sents.length - 1])) {
        micDrop = 1;
      }
    }
    if (closeHits.length || micDrop) {
      axes.closure = Math.min(100, closeHits.length * 52 + micDrop * 38);
      if (closeHits.length) flags.push({ axis: 'closure', label: 'LLM Closure', count: closeHits.length, examples: closeHits.slice(0, 2).map(s => s.slice(0, 38)), severity: 'high' });
      if (micDrop) flags.push({ axis: 'closure', label: 'Mic-Drop Closer', count: 1, examples: [sents[sents.length - 1].slice(0, 36)], severity: 'med' });
    }

    // 4. Axis: Rhythm, Burstiness Failure & Participial Tail-Stacking
    const partHits = raw.match(PAT_PARTICIPIAL_TAIL) || [];
    if (partHits.length) {
      axes.rhythm += Math.min(55, partHits.length * (isLine ? 45 : 28));
      flags.push({ axis: 'rhythm', label: 'Participial Tail (, V-ing)', count: partHits.length, examples: partHits.slice(0, 2).map(x => x.trim()), severity: 'high' });
    }

    const emDashes = (raw.match(/\u2014|--/g) || []).length;
    if (emDashes > 0) {
      axes.rhythm += Math.min(48, emDashes * (isLine ? 38 : 22));
      flags.push({ axis: 'rhythm', label: 'Em-Dash Cadence', count: emDashes, examples: ['—'], severity: emDashes >= 2 ? 'high' : 'med' });
    }

    const revealColons = (raw.match(/:\s+[A-Za-z]/g) || []).length;
    if (revealColons >= (isLine ? 1 : 2)) {
      axes.rhythm += Math.min(34, revealColons * 20);
      flags.push({ axis: 'rhythm', label: 'Reveal Colon', count: revealColons, examples: [':'], severity: 'med' });
    }

    // Burstiness (Coefficient of Variation of sentence word lengths)
    let burstinessCV = null;
    if (!isLine && sents.length >= 4) {
      const lens = sents.map(wordCount);
      const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
      const variance = lens.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / lens.length;
      const sd = Math.sqrt(variance);
      burstinessCV = mean > 0 ? +(sd / mean).toFixed(2) : 0;
      if (burstinessCV < 0.28 && mean >= 11) {
        axes.rhythm += 34;
        flags.push({ axis: 'rhythm', label: 'Low Burstiness (Flat LLM Rhythm)', count: 1, examples: [`CV=${burstinessCV}`], severity: 'high' });
      }
    }
    const bloated = sents.filter(s => wordCount(s) > 42);
    if (bloated.length) {
      axes.rhythm += Math.min(30, bloated.length * 18);
      flags.push({ axis: 'rhythm', label: 'Bloated Clause', count: bloated.length, examples: [`${wordCount(bloated[0])}w`], severity: 'med' });
    }
    axes.rhythm = Math.min(100, axes.rhythm);

    // 5. Axis: Unseen Stylometric & Cognitive Tells
    // 5a. Nominalization density (-tion/-ment/-ity/-ness/-ism)
    const noms = raw.match(NOMINALIZATION_RE) || [];
    const nomRatio = words > 0 ? +(noms.length / words).toFixed(3) : 0;
    if (words >= 12 && nomRatio >= 0.14) {
      axes.unseen += Math.min(36, Math.round((nomRatio - 0.10) * 260));
      flags.push({ axis: 'unseen', label: 'Nominalization Density', count: noms.length, examples: [Math.round(nomRatio * 100) + '%', ...noms.slice(0, 2)], severity: nomRatio >= 0.20 ? 'high' : 'med' });
    }

    // 5b. Faux-Poetic / Inflated Drama Lexicon
    const poeticHits = raw.match(PAT_FAUX_POETIC) || [];
    if (poeticHits.length) {
      axes.unseen += Math.min(50, poeticHits.length * (isLine ? 38 : 24));
      flags.push({ axis: 'unseen', label: 'Faux-Poetic Cliché', count: poeticHits.length, examples: Array.from(new Set(poeticHits)).slice(0, 2), severity: 'high' });
    }

    // 5c. Metadiscourse / Teacher-Scaffolding
    const metaHits = raw.match(PAT_METADISCOURSE) || [];
    if (metaHits.length) {
      axes.unseen += Math.min(40, metaHits.length * 28);
      flags.push({ axis: 'unseen', label: 'Metadiscourse Signpost', count: metaHits.length, examples: Array.from(new Set(metaHits)).slice(0, 2), severity: 'med' });
    }

    // 5d. Epistemic Hedging
    const hedgeHits = raw.match(PAT_HEDGES) || [];
    if (hedgeHits.length) {
      axes.unseen += Math.min(30, hedgeHits.length * 20);
      flags.push({ axis: 'unseen', label: 'Epistemic Hedge', count: hedgeHits.length, examples: Array.from(new Set(hedgeHits)).slice(0, 2), severity: 'low' });
    }

    // 5e. Copula / Static-Verb Ratio
    const copulas = raw.match(COPULA_RE) || [];
    const copRatio = words > 0 ? +(copulas.length / words).toFixed(3) : 0;
    if (words >= 16 && copRatio >= 0.11) {
      axes.unseen += 22;
      flags.push({ axis: 'unseen', label: 'Static Copula Bloat', count: copulas.length, examples: [Math.round(copRatio * 100) + '% is/are'], severity: 'low' });
    }

    // 5f. Syntactic Starter Repetition (paragraphs)
    if (!isLine && sents.length >= 4) {
      const firstWords = sents.map(s => (s.match(/^[A-Za-z’']+/) || [''])[0].toLowerCase());
      const counts = {};
      firstWords.forEach(w => { if (w) counts[w] = (counts[w] || 0) + 1; });
      const topEntry = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (topEntry && topEntry[1] >= Math.max(3, Math.ceil(sents.length * 0.48))) {
        axes.unseen += 24;
        flags.push({ axis: 'unseen', label: 'Repetitive Opener', count: topEntry[1], examples: [`"${topEntry[0]}" ×${topEntry[1]}`], severity: 'med' });
      }
    }
    axes.unseen = Math.min(100, axes.unseen);

    // 6. Axis: Slop Lexicon, Self-Help & Markdown Leaks
    for (const pat of PAT_SLOP_LEXICON) {
      const m = raw.match(pat.re);
      if (m && m.length) {
        axes.lexicon += Math.min(48, pat.weight * m.length);
        flags.push({ axis: 'lexicon', label: pat.label, count: m.length, examples: Array.from(new Set(m.map(x => x.trim()))).slice(0, 2), severity: pat.weight >= 14 ? 'high' : 'med' });
      }
    }
    const mdLeaks = (raw.match(/\*\*|__|```/g) || []).length;
    if (mdLeaks) {
      axes.lexicon += 35;
      flags.push({ axis: 'lexicon', label: 'Markdown Leak', count: mdLeaks, examples: ['**'], severity: 'high' });
    }
    axes.lexicon = Math.min(100, axes.lexicon);

    // Composite Forensic Score (weighted peak + breadth so single egregious tells AND multi-axis LLM prose both surface)
    const vals = Object.values(axes);
    const maxAxis = Math.max(...vals);
    const activeAxes = vals.filter(v => v >= 20).length;
    const weightedSum =
      axes.antithesis * 0.20 +
      axes.tricolon * 0.14 +
      axes.closure * 0.20 +
      axes.rhythm * 0.18 +
      axes.unseen * 0.16 +
      axes.lexicon * 0.12;
    const score = Math.min(100, Math.round(weightedSum * 1.35 + maxAxis * 0.38 + Math.max(0, activeAxes - 1) * 7));
    const grade = score >= 60 ? 'CRITICAL' : score >= 34 ? 'SLOPPY' : score >= 16 ? 'MILD' : 'CLEAN';

    return {
      score,
      grade,
      axes,
      flags,
      words,
      sentences: sents.length,
      metrics: {
        burstinessCV,
        nomPct: Math.round(nomRatio * 100),
        copPct: Math.round(copRatio * 100)
      }
    };
  }

  /**
   * Render a crisp 6-Axis Hexagonal SVG Slop Radar for any Paragraph or Line hash
   */
  function renderRadarSVG(axes) {
    const cx = 110, cy = 88, r = 58;
    const labels = [
      { key: 'antithesis', text: 'Not X / Y' },
      { key: 'tricolon', text: 'Tricolon' },
      { key: 'closure', text: 'Closures' },
      { key: 'rhythm', text: 'Rhythm' },
      { key: 'unseen', text: 'Unseen' },
      { key: 'lexicon', text: 'Slop Lex' }
    ];

    const pt = (i, pct) => {
      const ang = (-Math.PI / 2) + (i * Math.PI * 2 / 6);
      const rad = r * (Math.max(6, Math.min(100, pct)) / 100);
      return [+(cx + rad * Math.cos(ang)).toFixed(1), +(cy + rad * Math.sin(ang)).toFixed(1)];
    };

    const rings = [25, 50, 75, 100].map(level => {
      const pts = labels.map((_, i) => pt(i, level).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/>`;
    }).join('');

    const spokes = labels.map((_, i) => {
      const [x, y] = pt(i, 100);
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/>`;
    }).join('');

    const dataPts = labels.map((l, i) => pt(i, axes[l.key] || 0));
    const polyPoints = dataPts.map(p => p.join(',')).join(' ');
    const dots = dataPts.map(([x, y], i) => {
      const val = axes[labels[i].key] || 0;
      const fill = val >= 55 ? '#f87171' : val >= 25 ? '#fbbf24' : '#4ade80';
      return `<circle cx="${x}" cy="${y}" r="3.4" fill="${fill}" stroke="#11131a" stroke-width="1"/>`;
    }).join('');

    const textEls = labels.map((l, i) => {
      const ang = (-Math.PI / 2) + (i * Math.PI * 2 / 6);
      const lx = +(cx + (r + 22) * Math.cos(ang)).toFixed(1);
      const ly = +(cy + (r + 16) * Math.sin(ang)).toFixed(1);
      const val = Math.round(axes[l.key] || 0);
      const anchor = Math.abs(Math.cos(ang)) < 0.2 ? 'middle' : (Math.cos(ang) > 0 ? 'start' : 'end');
      return `<text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="middle" font-size="9.5" font-family="JetBrains Mono, monospace" fill="currentColor" fill-opacity="0.82">${l.text} ${val}</text>`;
    }).join('');

    return `
      <svg viewBox="0 0 220 176" class="ps-radar-svg" aria-label="6-Axis Forensic LLM Slop Radar">
        ${rings}
        ${spokes}
        <polygon points="${polyPoints}" fill="rgba(248, 113, 113, 0.26)" stroke="#f87171" stroke-width="1.8"/>
        ${dots}
        ${textEls}
      </svg>
    `;
  }

  // --- Deterministic Prose Transforms ---
  function smartQuotes(s) {
    return String(s || '')
      .replace(/(^|[\s(\[{])"/g, '$1\u201c')
      .replace(/"/g, '\u201d')
      .replace(/(^|[\s(\[{])'/g, '$1\u2018')
      .replace(/'/g, '\u2019');
  }

  function capitalizeAfterPeriod(s) {
    return s.replace(/(^|[.!?]\s+)([a-z])/g, (_, pre, ch) => pre + ch.toUpperCase());
  }

  function transformDeSlop(raw) {
    let t = String(raw || '');
    t = t.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
    t = t.replace(/(^|[.!?]\s+)(Moreover|Furthermore|Crucially|Ultimately|Naturally|Consequently|Notably|Indeed|Additionally|Importantly|Remarkably),?\s+/gi, '$1');
    t = t.replace(/\b(That being said|Here is the thing|Here’s the thing|Here's the thing|It is important to note(?: that)?|It is worth noting(?: that)?|In essence|At its core|At the end of the day|In other words|Put differently|To be clear),?\s*/gi, '');
    t = t.replace(/\bWhen it comes to\s+/gi, 'For ');
    t = t.replace(/\bin order to\b/gi, 'to');
    t = t.replace(/\bthe fact that\b/gi, 'that');
    t = t.replace(/\b(essentially|fundamentally|literally|basically|quietly|silently)\s+/gi, '');
    // Collapse "not just X, but Y" filler into direct statement
    t = t.replace(/\bis\s+not\s+just\s+([^.,;?!]{2,32}?),\s*it’s\s+/gi, 'is beyond $1: it is ');
    const swaps = [
      [/\bdelve(?:s|d)?\s+into\b/gi, 'probe'],
      [/\bdelving\s+into\b/gi, 'probing'],
      [/\butilize(?:s|d)?\b/gi, 'use'],
      [/\bleverage(?:s|d)?\b/gi, 'use'],
      [/\bmultifaceted\b/gi, 'layered'],
      [/\bunderscore(?:s|d)?\b/gi, 'expose'],
      [/\btestament to\b/gi, 'proof of'],
      [/\bnuanced\b/gi, 'sharp'],
      [/\bunpack(?:ing|ed|s)?\b/gi, 'dissect'],
      [/\bglitch(?:es)?\b/gi, 'misfire'],
      [/\bWait,\s+(why|does|what|how|is)\s+/gi, (_, w) => w.charAt(0).toUpperCase() + w.slice(1) + ' ']
    ];
    for (const [re, rep] of swaps) t = t.replace(re, rep);
    t = t.replace(/\s*(?:\u2014|--)\s*([^.\n\u2014]{4,60}?)\s*(?:\u2014|--)\s*/g, ', $1, ');
    t = t.replace(/\s*(?:\u2014|--)\s*/g, ', ');
    t = t.replace(/\s+,/g, ',').replace(/,\s*,+/g, ',').replace(/\s+\./g, '.').replace(/\s{2,}/g, ' ').trim();
    return smartQuotes(capitalizeAfterPeriod(t));
  }

  function transformRazorCut(raw) {
    let t = transformDeSlop(raw);
    t = t.replace(/\b(really|very|quite|rather|somewhat|actually|simply|just|merely|truly|deeply|profoundly|certainly|clearly|obviously|arguably|seemingly|relentlessly)\s+/gi, '');
    t = t.replace(/\b(a wide range of|a variety of|a number of)\b/gi, 'many');
    t = t.replace(/\b(due to the fact that|owing to the fact that)\b/gi, 'because');
    t = t.replace(/\b(has the ability to|is able to)\b/gi, 'can');
    t = t.replace(/\b(it is clear that|it is obvious that|one can see that)\s+/gi, '');
    t = t.replace(/\s*\([^)]{22,}\)/g, '');
    t = t.replace(/\s{2,}/g, ' ').replace(/\s+([.,;!?])/g, '$1').trim();
    return capitalizeAfterPeriod(t);
  }

  function transformColdNaturalist(raw) {
    let t = transformDeSlop(raw);
    const rules = [
      [/\bYou must\s+/g, 'The organism is forced to '],
      [/\byou must\s+/g, 'the organism is forced to '],
      [/\bYou should\s+/g, 'The mechanism tends to '],
      [/\byou should\s+/g, 'one tends to '],
      [/\bYou need to\s+/g, 'Survival demands '],
      [/\bRemember to\s+/g, 'Notice how '],
      [/\bAllow yourself to\s+/gi, ''],
      [/\bEmbrace the\s+/gi, 'Observe the '],
      [/\bLearn to\s+/gi, ''],
      [/\bAsk yourself[:,]?\s*/gi, 'The structural question is: ']
    ];
    for (const [re, rep] of rules) t = t.replace(re, rep);
    return capitalizeAfterPeriod(t.replace(/\s{2,}/g, ' ').trim());
  }

  function transformStaccato(raw) {
    const base = transformDeSlop(raw);
    const sents = splitSentences(base);
    const out = sents.map(s => {
      if (wordCount(s) <= 24) return s;
      return capitalizeAfterPeriod(
        s.replace(/;\s+/g, '. ')
         .replace(/,\s+(but|yet|so|and yet|however|whereas)\s+/i, '. $1 ')
         .replace(/,\s+which\s+/i, '. That ')
         .replace(PAT_PARTICIPIAL_TAIL, (m) => '. It keeps ' + m.replace(/^,\s+/, ''))
      );
    });
    return out.join(' ').replace(/\.\s*\./g, '.').replace(/\s{2,}/g, ' ').trim();
  }

  // --- Voice-DNA Centroid & Boost Engine (AN, INTRO, CH01–CH04) ---
  function extractVoiceFeatures(raw) {
    const t = String(raw || '').trim();
    const words = wordCount(t);
    const sents = splitSentences(t);
    const lens = sents.map(wordCount);
    const mean = lens.length ? (lens.reduce((a, b) => a + b, 0) / lens.length) : words;
    const variance = lens.length >= 2
      ? lens.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / lens.length
      : 0;
    const sd = Math.sqrt(variance);
    const burstinessCV = mean > 0 ? sd / mean : 0;
    const shortSentRatio = lens.length ? (lens.filter(n => n <= 9).length / lens.length) : (words <= 9 ? 1 : 0);
    const contrCount = (t.match(CONTRACTION_RE) || []).length;
    const nomCount = (t.match(NOMINALIZATION_RE) || []).length;
    const copCount = (t.match(COPULA_RE) || []).length;
    const emCount = (t.match(/\u2014|--/g) || []).length;
    const fpCount = (t.match(FIRST_PERSON_RE) || []).length;
    let transCount = 0;
    for (const pat of PAT_SLOP_LEXICON.slice(0, 2)) {
      const m = t.match(pat.re);
      if (m) transCount += m.length;
    }
    const per100 = words > 0 ? 100 / words : 0;
    return {
      words,
      avgSentLen: mean,
      burstinessCV,
      shortSentRatio,
      contractionRate: contrCount * per100,
      nomRate: words > 0 ? nomCount / words : 0,
      copRate: words > 0 ? copCount / words : 0,
      emDashRate: emCount * per100,
      transitionRate: transCount * per100,
      firstPersonRate: fpCount * per100
    };
  }

  function computeVoiceCentroid() {
    if (state.voiceCentroidCache) return state.voiceCentroidCache;
    const paras = (root.BOOK_GRAPH && root.BOOK_GRAPH.paragraphs) || [];
    const primary = [];
    const fallback = [];
    for (const p of paras) {
      if (!p || p.is_heading) continue;
      const sec = String(p.section || '').toUpperCase().trim();
      if (!VOICE_CENTROID_SECTIONS.has(sec)) continue;
      const txt = getParaText(p);
      if (wordCount(txt) < 14) continue;
      fallback.push(txt);
      if (p.voice_protected) primary.push(txt);
    }
    const corpus = primary.length >= 10 ? primary : fallback;
    if (!corpus.length) {
      // Sensible fallback priors tuned to Prabhat's raw, jagged naturalist prose
      state.voiceCentroidCache = {
        sampleCount: 0,
        sections: Array.from(VOICE_CENTROID_SECTIONS),
        avgSentLen: 14.5,
        burstinessCV: 0.56,
        shortSentRatio: 0.34,
        contractionRate: 1.8,
        nomRate: 0.055,
        copRate: 0.058,
        emDashRate: 0.0,
        transitionRate: 0.0,
        firstPersonRate: 1.6
      };
      return state.voiceCentroidCache;
    }
    const keys = [
      'avgSentLen', 'burstinessCV', 'shortSentRatio',
      'contractionRate', 'nomRate', 'copRate',
      'emDashRate', 'transitionRate', 'firstPersonRate'
    ];
    const sums = {};
    keys.forEach(k => { sums[k] = 0; });
    for (const txt of corpus) {
      const f = extractVoiceFeatures(txt);
      keys.forEach(k => { sums[k] += f[k]; });
    }
    const centroid = {
      sampleCount: corpus.length,
      sections: Array.from(VOICE_CENTROID_SECTIONS)
    };
    keys.forEach(k => { centroid[k] = +(sums[k] / corpus.length).toFixed(4); });
    state.voiceCentroidCache = centroid;
    return centroid;
  }

  function scoreVoiceMatch(raw) {
    const t = String(raw || '').trim();
    if (!t || wordCount(t) < 5) return 0;
    const c = computeVoiceCentroid();
    const f = extractVoiceFeatures(t);

    // Normalized distance against Voice-DNA centroid
    const dLen = Math.min(1, Math.abs(f.avgSentLen - c.avgSentLen) / 14);
    const dCV = Math.min(1, Math.abs(f.burstinessCV - Math.max(0.45, c.burstinessCV)) / 0.55);
    const dShort = Math.min(1, Math.abs(f.shortSentRatio - Math.max(0.22, c.shortSentRatio)) / 0.45);
    const dContr = Math.min(1, Math.max(0, c.contractionRate - f.contractionRate) / Math.max(2.0, c.contractionRate + 1.0));
    const dNom = Math.min(1, Math.max(0, f.nomRate - c.nomRate) / 0.10);
    const dCop = Math.min(1, Math.max(0, f.copRate - c.copRate) / 0.08);
    const dFp = Math.min(1, Math.abs(f.firstPersonRate - c.firstPersonRate) / 6.0);

    // Direct penalties for non-voice LLM markers (zero tolerance for em-dashes & AI transitions)
    const emPen = Math.min(18, f.emDashRate * 4.5);
    const transPen = Math.min(20, f.transitionRate * 5.0);
    const weightedDist = (
      dLen * 0.18 +
      dCV * 0.20 +
      dShort * 0.14 +
      dContr * 0.14 +
      dNom * 0.16 +
      dCop * 0.10 +
      dFp * 0.08
    );

    const rawScore = 100 - (weightedDist * 68) - emPen - transPen;
    return Math.max(0, Math.min(100, Math.round(rawScore)));
  }

  function applyNaturalContractions(s) {
    const rules = [
      [/\bIt is not\b/g, "It\u2019s not"],
      [/\bit is not\b/g, "it\u2019s not"],
      [/\bThat is not\b/g, "That\u2019s not"],
      [/\bthat is not\b/g, "that\u2019s not"],
      [/\bdo not\b/g, "don\u2019t"],
      [/\bDo not\b/g, "Don\u2019t"],
      [/\bdoes not\b/g, "doesn\u2019t"],
      [/\bDoes not\b/g, "Doesn\u2019t"],
      [/\bdid not\b/g, "didn\u2019t"],
      [/\bDid not\b/g, "Didn\u2019t"],
      [/\bcannot\b/g, "can\u2019t"],
      [/\bCannot\b/g, "Can\u2019t"],
      [/\bwill not\b/g, "won\u2019t"],
      [/\bWill not\b/g, "Won\u2019t"],
      [/\bis not\b/g, "isn\u2019t"],
      [/\bIs not\b/g, "Isn\u2019t"],
      [/\bare not\b/g, "aren\u2019t"],
      [/\bwas not\b/g, "wasn\u2019t"],
      [/\bwere not\b/g, "weren\u2019t"],
      [/\bcould not\b/g, "couldn\u2019t"],
      [/\bwould not\b/g, "wouldn\u2019t"],
      [/\bshould not\b/g, "shouldn\u2019t"],
      [/\bhave not\b/g, "haven\u2019t"],
      [/\bhas not\b/g, "hasn\u2019t"],
      [/\bhad not\b/g, "hadn\u2019t"],
      [/\bIt is\b/g, "It\u2019s"],
      [/\bThat is\b/g, "That\u2019s"],
      [/\bThere is\b/g, "There\u2019s"],
      [/\bWhat is\b/g, "What\u2019s"],
      [/\bwe are\b/g, "we\u2019re"],
      [/\byou are\b/g, "you\u2019re"],
      [/\bthey are\b/g, "they\u2019re"],
      [/\bI am\b/g, "I\u2019m"]
    ];
    let out = s;
    for (const [re, rep] of rules) out = out.replace(re, rep);
    return out;
  }

  function applyDeNominalization(s) {
    const rules = [
      [/\bmake a decision(?: to)?\b/gi, 'decide to'],
      [/\bmade a decision(?: to)?\b/gi, 'decided to'],
      [/\btake into consideration\b/gi, 'consider'],
      [/\bhas the realization\b/gi, 'realizes'],
      [/\bthe realization that\b/gi, 'realizing that'],
      [/\bthe observation of\b/gi, 'seeing'],
      [/\bthe elimination of\b/gi, 'cutting'],
      [/\bthe destruction of\b/gi, 'wrecking'],
      [/\bthe acceptance of\b/gi, 'accepting'],
      [/\bthe rejection of\b/gi, 'rejecting'],
      [/\bthe creation of\b/gi, 'building'],
      [/\bthe maintenance of\b/gi, 'keeping'],
      [/\bthe preservation of\b/gi, 'keeping'],
      [/\bthe transformation of\b/gi, 'turning'],
      [/\bthe assumption that\b/gi, 'assuming'],
      [/\bthe illusion of\b/gi, 'false'],
      [/\bthe sensation of\b/gi, 'feeling'],
      [/\bthe expectation of\b/gi, 'expecting'],
      [/\bthe requirement of\b/gi, 'demanding'],
      [/\bthe avoidance of\b/gi, 'avoiding'],
      [/\bgives rise to\b/gi, 'breeds'],
      [/\bis a reflection of\b/gi, 'reflects'],
      [/\bis a manifestation of\b/gi, 'shows'],
      [/\bserves as a\b/gi, 'works as a'],
      [/\bprovides validation for\b/gi, 'backs up'],
      [/\bin the absence of\b/gi, 'without'],
      [/\bwith the intention of\b/gi, 'to'],
      [/\bon the assumption that\b/gi, 'assuming']
    ];
    let out = s;
    for (const [re, rep] of rules) out = out.replace(re, rep);
    return out;
  }

  function toPresent3p(gerund) {
    const g = String(gerund || '').toLowerCase();
    const map = {
      turning: 'turns', making: 'makes', leaving: 'leaves', creating: 'creates',
      forcing: 'forces', shaping: 'shapes', revealing: 'reveals', exposing: 'exposes',
      ensuring: 'ensures', allowing: 'allows', transforming: 'transforms',
      reducing: 'reduces', rendering: 'renders', producing: 'produces',
      feeding: 'feeds', breeding: 'breeds', fueling: 'fuels', driving: 'drives',
      keeping: 'keeps', pushing: 'pushes', pulling: 'pulls', echoing: 'echoes',
      mirroring: 'mirrors', signaling: 'signals', masking: 'masks', hiding: 'hides',
      eroding: 'erodes'
    };
    if (map[g]) return map[g];
    if (/(?:ch|sh|s|x|z)ing$/.test(g)) return g.replace(/ing$/, 'es');
    return g.replace(/ing$/, 's');
  }

  function transformIncreaseVoice(raw) {
    // 1. Strip AI transitions, throat-clears, markdown leaks, and all em-dashes
    let t = transformDeSlop(raw);
    t = t.replace(/\s*(?:\u2014|--)\s*/g, '. ');
    t = t.replace(/\b(Moreover|Furthermore|Crucially|Ultimately|Naturally|Consequently|Notably|Indeed|Additionally|Importantly|Remarkably|Therefore|Thus|Hence),?\s+/gi, '');
    t = t.replace(/\b(really|very|quite|somewhat|merely|simply|truly|deeply|profoundly|certainly|arguably|seemingly|quietly|silently|relentlessly)\s+/gi, '');

    // 2. De-nominalize bloated abstract noun phrases into active verbs
    t = applyDeNominalization(t);

    // 3. Inject natural contractions matching Prabhat's spoken-direct register
    t = applyNaturalContractions(t);

    // 4. Inject burstiness: crack long flat sentences into sharp, jagged beats
    const sents = splitSentences(t);
    const out = sents.map((s, idx) => {
      const wc = wordCount(s);
      if (wc >= 20) {
        let cracked = s
          .replace(/;\s+/g, '. ')
          .replace(/,\s+(but|yet|so|whereas|however)\s+/i, '. $1 ')
          .replace(/,\s+which\s+/i, '. That ')
          .replace(PAT_PARTICIPIAL_TAIL, (m) => {
            const phrase = m.replace(/^,\s+/, '');
            const parts = phrase.split(/\s+/);
            parts[parts.length - 1] = toPresent3p(parts[parts.length - 1]);
            return '. It ' + parts.join(' ');
          });
        if (cracked !== s) return capitalizeAfterPeriod(cracked);
      }
      if (idx === sents.length - 1 && wc >= 16) {
        return capitalizeAfterPeriod(s.replace(/,\s+and\s+/i, '. '));
      }
      return s;
    });

    t = out.join(' ')
      .replace(/\s+\./g, '.')
      .replace(/\.\s*\./g, '.')
      .replace(/\s+,/g, ',')
      .replace(/,\s*,+/g, ',')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return smartQuotes(capitalizeAfterPeriod(t));
  }

  function transformVoiceLockEndnote(raw, item) {
    const id = item ? item.id : 'ITEM';
    const sec = item ? item.section : 'SEC';
    return `[ENDNOTE_ADD for ${id} (${sec} — Voice-Locked Raw Prose Preserved)]\nAnalytical Clarifier: ${transformRazorCut(raw)}`;
  }

  function runVariation(mode, raw, item) {
    if (mode === 'deslop') return transformDeSlop(raw);
    if (mode === 'voice') return transformIncreaseVoice(raw);
    if (mode === 'razor') return transformRazorCut(raw);
    if (mode === 'cold') return transformColdNaturalist(raw);
    if (mode === 'staccato') return transformStaccato(raw);
    if (mode === 'endnote') return transformVoiceLockEndnote(raw, item);
    return raw;
  }

  // --- Word-Level LCS Diff ---
  function renderWordDiff(beforeText, afterText) {
    const a = String(beforeText || '').trim().split(/\s+/).filter(Boolean);
    const b = String(afterText || '').trim().split(/\s+/).filter(Boolean);
    const m = a.length, n = b.length;
    if (m * n > 120000) {
      return `<div><div class="ps-del">${escapeHtml(beforeText)}</div><div class="ps-ins">${escapeHtml(afterText)}</div></div>`;
    }
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const parts = [];
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { parts.push(escapeHtml(a[i])); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { parts.push(`<del class="ps-del">${escapeHtml(a[i++])}</del>`); }
      else { parts.push(`<ins class="ps-ins">${escapeHtml(b[j++])}</ins>`); }
    }
    while (i < m) parts.push(`<del class="ps-del">${escapeHtml(a[i++])}</del>`);
    while (j < n) parts.push(`<ins class="ps-ins">${escapeHtml(b[j++])}</ins>`);
    return parts.join(' ');
  }

  // --- Full-Book Indexing: All 1,288 Paragraph Hashes + All 6,798 Line Hashes ---
  function buildRadarIndexes() {
    if (state.paraRadarCache && state.lineRadarCache) return;
    const paras = (root.BOOK_GRAPH && root.BOOK_GRAPH.paragraphs) || [];
    const pList = [];
    const lList = [];
    const secBuckets = new Map();

    for (const p of paras) {
      if (p.is_heading) continue;
      const pText = getParaText(p);
      const locked = isVoiceLocked(p);
      const pScan = scanSlop(pText, 'PARA');

      if (!secBuckets.has(p.section)) secBuckets.set(p.section, { section: p.section, sum: 0, count: 0, crit: 0, locked });
      const b = secBuckets.get(p.section);
      b.sum += pScan.score;
      b.count += 1;
      if (pScan.score >= 60) b.crit += 1;

      pList.push({
        kind: 'PARA',
        id: p.p_id,
        hash: extractHash(p.p_id),
        p_id: p.p_id,
        l_id: null,
        section: p.section,
        text: pText,
        locked,
        paraRef: p,
        scan: pScan
      });

      if (Array.isArray(p.lines)) {
        for (const ln of p.lines) {
          const lt = (ln && ln.text) || '';
          if (wordCount(lt) < 6) continue;
          const lid = ln.line_id || ln.l_id || `${p.p_id}-L`;
          const lScan = scanSlop(lt, 'LINE');
          lList.push({
            kind: 'LINE',
            id: lid,
            hash: extractHash(lid),
            p_id: p.p_id,
            l_id: lid,
            section: p.section,
            text: lt,
            locked,
            paraRef: p,
            scan: lScan
          });
        }
      }
    }

    pList.sort((a, b) => b.scan.score - a.scan.score || b.scan.words - a.scan.words);
    lList.sort((a, b) => b.scan.score - a.scan.score || b.scan.words - a.scan.words);
    state.paraRadarCache = pList;
    state.lineRadarCache = lList;
    state.chapterHeatmapCache = Array.from(secBuckets.values()).map(x => ({
      section: x.section,
      avg: x.count ? Math.round(x.sum / x.count) : 0,
      crit: x.crit,
      locked: x.locked
    }));
  }

  function findItemByIdOrHash(query) {
    buildRadarIndexes();
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    return (
      state.paraRadarCache.find(x => x.id.toLowerCase() === q || x.hash.toLowerCase() === q) ||
      state.lineRadarCache.find(x => x.id.toLowerCase() === q || x.hash.toLowerCase() === q) ||
      null
    );
  }

  function buildRewritePrompt(item, scan, mode) {
    const flagList = scan.flags.map(f => `${f.label} [${f.examples.join(', ')}]`).join('; ') || 'General tightening';
    const axisStr = Object.entries(scan.axes).map(([k, v]) => `${k}=${v}`).join(', ');
    return [
      `Forensic De-AI Surgery — ${item.kind} ${item.id} (hash #${item.hash}, ${item.section}${item.locked ? ' — VOICE-LOCKED: ENDNOTE_ADD ONLY' : ''})`,
      `Target Mode: ${mode.toUpperCase()} | Forensic Score: ${scan.score}/100 (${axisStr})`,
      `Detected LLM Fingerprints: ${flagList}`,
      `Hard Rules: Kill "not X, but Y", tricolons, LLM mic-drop closures, participial tails (", V-ing"), nominalization bloat, em-dashes, and self-help imperatives. Match Prabhat Singh's raw, jagged, cold-naturalist prose.`,
      ``,
      `ORIGINAL:`,
      `"${item.text}"`,
      ``,
      `Return ONE drop-in replacement${item.locked ? ' endnote' : ''} (no commentary).`
    ].join('\n');
  }

  function toast(msg, type) {
    if (root.AtelierUX && typeof root.AtelierUX.toast === 'function') {
      root.AtelierUX.toast(msg, type || 'info');
    }
  }

  // --- Styles ---
  function injectStyles() {
    if (document.getElementById('atelier-surgery-css')) return;
    const style = document.createElement('style');
    style.id = 'atelier-surgery-css';
    style.textContent = `
      .ps-inline-btn {
        display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; margin-left: 6px;
        font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 10.5px; font-weight: 600;
        color: var(--accent-gold, #d4a65a); background: rgba(212, 166, 90, 0.08);
        border: 1px solid rgba(212, 166, 90, 0.28); border-radius: 999px; cursor: pointer;
        opacity: 0.76; transition: opacity 0.15s, background 0.15s, transform 0.15s; vertical-align: middle;
      }
      .mr-para:hover .ps-inline-btn, .ll-row:hover .ps-inline-btn, .pxr-prose-stage:hover .ps-inline-btn,
      .ps-inline-btn:hover, .ps-inline-btn:focus-visible { opacity: 1; background: rgba(212, 166, 90, 0.18); transform: translateY(-1px); }
      .ps-inline-btn.is-hot { color: #f87171; border-color: rgba(248,113,113,0.45); background: rgba(248,113,113,0.12); opacity: 0.96; }
      .ps-inline-btn.is-med { color: #fbbf24; border-color: rgba(251,191,36,0.38); background: rgba(251,191,36,0.10); opacity: 0.90; }

      #atelier-surgery-backdrop {
        position: fixed; inset: 0; background: rgba(5, 7, 12, 0.58); backdrop-filter: blur(4px);
        z-index: 1040; opacity: 0; pointer-events: none; transition: opacity 0.2s ease;
      }
      #atelier-surgery-backdrop.is-open { opacity: 1; pointer-events: auto; }
      #atelier-surgery-drawer {
        position: fixed; top: 0; right: 0; bottom: 0; width: min(740px, 96vw);
        background: var(--bg-panel, #11131a); color: var(--ink-prose, #e8e6e1);
        border-left: 1px solid var(--border-subtle, rgba(255,255,255,0.1));
        box-shadow: -18px 0 54px rgba(0,0,0,0.58); z-index: 1050;
        display: flex; flex-direction: column; transform: translateX(102%);
        transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
        font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
      }
      #atelier-surgery-drawer.is-open { transform: translateX(0); }
      html[data-theme="parchment"] #atelier-surgery-drawer { background: #f6f1e7; color: #211d18; border-left-color: rgba(33,29,24,0.16); }

      .ps-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.09)); gap: 10px; }
      .ps-title-wrap { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .ps-title { font-family: var(--font-display, 'Cormorant Garamond', Georgia, serif); font-size: 20px; font-weight: 700; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .ps-sub { font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 11px; color: var(--ink-muted, #9aa0ae); display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .ps-head-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }

      .ps-badge { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 600; font-family: var(--font-mono, 'JetBrains Mono', monospace); letter-spacing: 0.03em; }
      .ps-badge-lock { background: rgba(245,158,11,0.16); color: #f59e0b; border: 1px solid rgba(245,158,11,0.35); }
      .ps-badge-crit { background: rgba(239,68,68,0.16); color: #f87171; border: 1px solid rgba(239,68,68,0.35); }
      .ps-badge-slop { background: rgba(245,158,11,0.16); color: #fbbf24; border: 1px solid rgba(245,158,11,0.35); }
      .ps-badge-clean { background: rgba(34,197,94,0.14); color: #4ade80; border: 1px solid rgba(34,197,94,0.32); }
      .ps-badge-hash { background: rgba(148,163,184,0.14); color: var(--ink-secondary, #cbd5e1); border: 1px solid rgba(148,163,184,0.28); }
      .ps-badge-voice { background: rgba(168,85,247,0.16); color: #c084fc; border: 1px solid rgba(168,85,247,0.38); }
      .ps-badge-voice.is-gain { background: rgba(34,197,94,0.14); color: #4ade80; border-color: rgba(34,197,94,0.34); }
      html[data-theme="parchment"] .ps-badge-hash { color: #4a4239; }
      html[data-theme="parchment"] .ps-badge-voice { background: rgba(126,34,206,0.10); color: #6b21a8; border-color: rgba(126,34,206,0.28); }
      html[data-theme="parchment"] .ps-badge-voice.is-gain { background: rgba(22,163,74,0.12); color: #166534; border-color: rgba(22,163,74,0.30); }
      .ps-hotspot-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 18px; border-bottom: 1px solid var(--border-subtle, rgba(255,255,255,0.08)); background: rgba(255,255,255,0.02); font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 10.5px; color: var(--ink-muted, #9aa0ae); }
      html[data-theme="parchment"] .ps-hotspot-bar { background: rgba(33,29,24,0.03); border-bottom-color: rgba(33,29,24,0.12); }
      .ps-btn:disabled { opacity: 0.4; cursor: not-allowed; }

      .ps-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; padding: 6px 10px; font-size: 11.5px; font-weight: 600; border-radius: 8px; border: 1px solid var(--border-subtle, rgba(255,255,255,0.12)); background: var(--bg-panel-elevated, rgba(255,255,255,0.05)); color: inherit; cursor: pointer; transition: background 0.14s, border-color 0.14s; }
      .ps-btn:hover { border-color: var(--accent-gold, #d4a65a); background: rgba(212,166,90,0.12); }
      .ps-btn.is-primary { background: var(--accent-gold, #d4a65a); color: #11131a; border-color: var(--accent-gold, #d4a65a); }
      .ps-btn.is-active { border-color: var(--accent-gold, #d4a65a); background: rgba(212,166,90,0.20); color: var(--accent-gold, #d4a65a); }
      html[data-theme="parchment"] .ps-btn { background: rgba(33,29,24,0.05); border-color: rgba(33,29,24,0.18); }
      html[data-theme="parchment"] .ps-btn.is-primary { background: #8a5c22; color: #fff; border-color: #8a5c22; }

      .ps-body { flex: 1 1 auto; overflow-y: auto; padding: 14px 18px; display: flex; flex-direction: column; gap: 12px; }
      .ps-forensic-grid { display: grid; grid-template-columns: 224px 1fr; gap: 12px; align-items: center; padding: 10px 12px; border-radius: 10px; background: rgba(255,255,255,0.03); border: 1px solid var(--border-subtle, rgba(255,255,255,0.08)); }
      @media (max-width: 600px) { .ps-forensic-grid { grid-template-columns: 1fr; } }
      html[data-theme="parchment"] .ps-forensic-grid { background: rgba(33,29,24,0.04); border-color: rgba(33,29,24,0.14); }
      .ps-radar-svg { width: 220px; height: 176px; display: block; margin: 0 auto; }

      .ps-flags { display: flex; flex-wrap: wrap; gap: 5px; align-content: flex-start; }
      .ps-flag-chip { font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 10.5px; padding: 3px 7px; border-radius: 6px; background: rgba(248,113,113,0.12); color: #fca5a5; border: 1px solid rgba(248,113,113,0.28); }
      .ps-flag-chip.sev-med { background: rgba(251,191,36,0.12); color: #fde68a; border-color: rgba(251,191,36,0.28); }
      .ps-flag-chip.sev-low { background: rgba(148,163,184,0.12); color: #cbd5e1; border-color: rgba(148,163,184,0.26); }
      html[data-theme="parchment"] .ps-flag-chip { background: rgba(185,28,28,0.10); color: #991b1b; border-color: rgba(185,28,28,0.24); }
      html[data-theme="parchment"] .ps-flag-chip.sev-med { background: rgba(180,83,9,0.10); color: #92400e; border-color: rgba(180,83,9,0.24); }
      html[data-theme="parchment"] .ps-flag-chip.sev-low { background: rgba(71,85,105,0.10); color: #334155; }

      .ps-modes { display: flex; flex-wrap: wrap; gap: 6px; }
      .ps-metrics-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 11px; color: var(--ink-muted, #9aa0ae); }
      .ps-diff-box { font-family: var(--font-serif, 'Newsreader', Georgia, serif); font-size: 16px; line-height: 1.72; padding: 14px 16px; border-radius: 10px; background: rgba(0,0,0,0.24); border: 1px solid var(--border-subtle, rgba(255,255,255,0.09)); white-space: pre-wrap; }
      html[data-theme="parchment"] .ps-diff-box { background: #fffdf8; border-color: rgba(33,29,24,0.15); }
      .ps-del { background: rgba(239,68,68,0.20); color: #fca5a5; text-decoration: line-through; padding: 0 3px; border-radius: 3px; }
      .ps-ins { background: rgba(34,197,94,0.20); color: #86efac; text-decoration: none; padding: 0 3px; border-radius: 3px; }
      html[data-theme="parchment"] .ps-del { background: rgba(220,38,38,0.14); color: #991b1b; }
      html[data-theme="parchment"] .ps-ins { background: rgba(22,163,74,0.16); color: #166534; }
      .ps-editor { width: 100%; min-height: 185px; padding: 14px 16px; border-radius: 10px; border: 1px solid var(--accent-gold, #d4a65a); background: rgba(0,0,0,0.28); color: inherit; font-family: var(--font-serif, 'Newsreader', Georgia, serif); font-size: 16px; line-height: 1.72; resize: vertical; box-sizing: border-box; }
      html[data-theme="parchment"] .ps-editor { background: #fffdf8; }

      .ps-foot { padding: 12px 18px; border-top: 1px solid var(--border-subtle, rgba(255,255,255,0.09)); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .ps-search { width: 100%; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border-subtle, rgba(255,255,255,0.14)); background: rgba(0,0,0,0.24); color: inherit; font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 12px; box-sizing: border-box; }
      html[data-theme="parchment"] .ps-search { background: #fffdf8; border-color: rgba(33,29,24,0.20); }

      .ps-heatmap { display: flex; flex-wrap: wrap; gap: 4px; }
      .ps-hm-cell { font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 10px; padding: 3px 6px; border-radius: 5px; border: 1px solid rgba(255,255,255,0.08); cursor: pointer; }
      .ps-radar-list { display: flex; flex-direction: column; gap: 8px; }
      .ps-radar-item { padding: 10px 13px; border-radius: 10px; border: 1px solid var(--border-subtle, rgba(255,255,255,0.09)); background: rgba(255,255,255,0.03); cursor: pointer; display: flex; flex-direction: column; gap: 5px; transition: border-color 0.14s, background 0.14s; }
      .ps-radar-item:hover { border-color: var(--accent-gold, #d4a65a); background: rgba(212,166,90,0.08); }
      html[data-theme="parchment"] .ps-radar-item { background: rgba(33,29,24,0.03); border-color: rgba(33,29,24,0.14); }
      .ps-radar-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 11px; }
      .ps-radar-snip { font-family: var(--font-serif, 'Newsreader', Georgia, serif); font-size: 14px; line-height: 1.5; opacity: 0.9; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .ps-mini-bars { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; font-family: var(--font-mono, 'JetBrains Mono', monospace); font-size: 9.5px; opacity: 0.8; }
      .ps-line-strip { display: flex; flex-direction: column; gap: 5px; margin-top: 4px; }
      .ps-line-pill { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 9px; border-radius: 7px; border: 1px solid var(--border-subtle, rgba(255,255,255,0.08)); background: rgba(255,255,255,0.02); cursor: pointer; font-size: 12px; }
      .ps-line-pill:hover { border-color: var(--accent-gold, #d4a65a); }
    `;
    document.head.appendChild(style);
  }

  function ensureDrawer() {
    let drawer = document.getElementById('atelier-surgery-drawer');
    if (drawer) return drawer;
    const backdrop = document.createElement('div');
    backdrop.id = 'atelier-surgery-backdrop';
    backdrop.addEventListener('click', closeDrawer);
    document.body.appendChild(backdrop);

    drawer = document.createElement('aside');
    drawer.id = 'atelier-surgery-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', 'Forensic Slop Radar & Prose Surgery');
    document.body.appendChild(drawer);
    return drawer;
  }

  function openDrawer() {
    const d = ensureDrawer();
    const b = document.getElementById('atelier-surgery-backdrop');
    if (b) b.classList.add('is-open');
    d.classList.add('is-open');
  }

  function closeDrawer() {
    const d = document.getElementById('atelier-surgery-drawer');
    const b = document.getElementById('atelier-surgery-backdrop');
    if (b) b.classList.remove('is-open');
    if (d) d.classList.remove('is-open');
  }

  function openItem(itemOrId) {
    buildRadarIndexes();
    const item = typeof itemOrId === 'string' ? findItemByIdOrHash(itemOrId) : itemOrId;
    if (!item) {
      toast('Hash/ID not found in manuscript index.', 'warning');
      return;
    }
    state.currentItem = item;
    state.originalText = item.text;
    state.activeMode = item.locked ? 'endnote' : 'deslop';
    state.draftText = runVariation(state.activeMode, state.originalText, item);
    state.viewMode = 'diff';
    openDrawer();
    renderDrawer();
  }

  function getFlaggedHotspots() {
    buildRadarIndexes();
    return state.paraRadarCache.filter(x => x.scan.score >= 16);
  }

  function stepHotspot(delta) {
    const hotspots = getFlaggedHotspots();
    if (!hotspots.length) {
      toast('No flagged slop hotspots found.', 'info');
      return;
    }
    const curPid = state.currentItem ? state.currentItem.p_id : null;
    const idx = hotspots.findIndex(x => x.p_id === curPid);
    let nextIdx = 0;
    if (idx === -1) nextIdx = delta >= 0 ? 0 : hotspots.length - 1;
    else nextIdx = (idx + delta + hotspots.length) % hotspots.length;
    const next = hotspots[nextIdx];
    if (root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
      root.StudioBus.goManuscript(next.p_id);
    }
    openItem(next.id);
  }

  function openRadar(scope) {
    if (scope === 'para' || scope === 'line') state.radarScope = scope;
    state.viewMode = 'radar';
    openDrawer();
    renderDrawer();
  }

  function renderDrawer() {
    const drawer = ensureDrawer();
    if (state.viewMode === 'radar') {
      renderRadarView(drawer);
      return;
    }

    const item = state.currentItem;
    const beforeScan = scanSlop(state.originalText, item.kind);
    const afterScan = scanSlop(state.draftText, item.kind);
    const beforeVoice = scoreVoiceMatch(state.originalText);
    const afterVoice = scoreVoiceMatch(state.draftText);
    const voiceBadgeClass = afterVoice > beforeVoice ? 'ps-badge-voice is-gain' : 'ps-badge-voice';
    const wordDelta = afterScan.words - beforeScan.words;
    const deltaStr = wordDelta === 0 ? '0w' : (wordDelta > 0 ? `+${wordDelta}w` : `${wordDelta}w`);
    const scoreBadgeClass = beforeScan.score >= 60 ? 'ps-badge-crit' : beforeScan.score >= 34 ? 'ps-badge-slop' : 'ps-badge-clean';

    const hotspots = getFlaggedHotspots();
    const hotspotIdx = hotspots.findIndex(x => x.p_id === item.p_id);
    const hotspotLabel = hotspots.length
      ? (hotspotIdx >= 0 ? `Hotspot ${hotspotIdx + 1} / ${hotspots.length}` : `${hotspots.length} flagged hotspots`)
      : '0 hotspots';

    const modes = [
      { id: 'deslop', label: '⚡ De-Slop Clean' },
      { id: 'voice', label: '🧬 Increase My Voice' },
      { id: 'razor', label: '🔪 Razor Cut (-25%)' },
      { id: 'cold', label: '🧊 Cold Naturalist' },
      { id: 'staccato', label: '⚡ Staccato Punch' },
      { id: 'endnote', label: '🧪 Voice-Lock Endnote' }
    ];

    const flagsHtml = beforeScan.flags.length
      ? beforeScan.flags.map(f => `<span class="ps-flag-chip sev-${f.severity}">${escapeHtml(f.label)} ×${f.count} (${escapeHtml(f.examples.join(', '))})</span>`).join('')
      : `<span class="ps-badge ps-badge-clean">CLEAN — Zero LLM fingerprints detected</span>`;

    // If viewing a PARA, show its constituent line hashes scored individually!
    let lineBreakdownHtml = '';
    if (item.kind === 'PARA' && item.paraRef && Array.isArray(item.paraRef.lines) && item.paraRef.lines.length > 1) {
      const linesScored = item.paraRef.lines
        .map(ln => ({ id: ln.line_id || ln.l_id, hash: extractHash(ln.line_id || ln.l_id), text: ln.text || '', scan: scanSlop(ln.text || '', 'LINE') }))
        .filter(x => x.scan.score >= 16)
        .sort((a, b) => b.scan.score - a.scan.score)
        .slice(0, 6);
      if (linesScored.length) {
        lineBreakdownHtml = `
          <div style="font-family:var(--font-mono,monospace);font-size:10.5px;opacity:0.75;margin-top:2px;">FLAGGED LINE HASHES INSIDE ${escapeHtml(item.id)}:</div>
          <div class="ps-line-strip">
            ${linesScored.map(ln => `
              <div class="ps-line-pill" data-ps-open-id="${escapeHtml(ln.id)}">
                <span style="font-family:var(--font-mono,monospace);font-size:10.5px;flex-shrink:0;">#${escapeHtml(ln.hash)}</span>
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0.88;">${escapeHtml(ln.text)}</span>
                <span class="ps-badge ${ln.scan.score >= 60 ? 'ps-badge-crit' : 'ps-badge-slop'}">${ln.scan.score}</span>
              </div>
            `).join('')}
          </div>
        `;
      }
    }

    const extraMetrics = [
      beforeScan.metrics.burstinessCV !== null && beforeScan.metrics.burstinessCV !== undefined ? `Burstiness CV: ${beforeScan.metrics.burstinessCV}` : null,
      `Nominalizations: ${beforeScan.metrics.nomPct || 0}%`,
      `Copulas: ${beforeScan.metrics.copPct || 0}%`
    ].filter(Boolean).join(' • ');

    drawer.innerHTML = `
      <div class="ps-head">
        <div class="ps-title-wrap">
          <div class="ps-title">
            <span>✂️ Forensic Surgery</span>
            <span class="ps-badge ps-badge-hash">${escapeHtml(item.kind)} #${escapeHtml(item.hash)}</span>
            <span class="ps-badge ${scoreBadgeClass}">SLOP ${beforeScan.score} → ${afterScan.score}</span>
            <span class="ps-badge ${voiceBadgeClass}" title="Voice-DNA Match % vs voice_protected AN/INTRO/CH01–CH04 centroid">🧬 VOICE ${beforeVoice}% → ${afterVoice}%</span>
            ${item.locked ? '<span class="ps-badge ps-badge-lock">🔒 VOICE-LOCKED</span>' : ''}
          </div>
          <div class="ps-sub">
            <span>${escapeHtml(item.id)}</span>
            <span>•</span>
            <span>${escapeHtml(item.section)}</span>
            <span>•</span>
            <span>${beforeScan.words}w → ${afterScan.words}w (${deltaStr})</span>
            ${item.kind === 'LINE' ? `<button class="ps-btn" style="padding:2px 6px;font-size:10px;" data-ps-open-id="${escapeHtml(item.p_id)}">↑ Parent ${escapeHtml(item.p_id)}</button>` : ''}
          </div>
        </div>
        <div class="ps-head-actions">
          <button class="ps-btn" data-ps-action="radar">🔥 Hash Radar</button>
          <button class="ps-btn" data-ps-action="close">✕</button>
        </div>
      </div>

      <div class="ps-hotspot-bar">
        <button class="ps-btn" style="padding:3px 9px;font-size:10.5px;" data-ps-action="prev-hotspot" ${hotspots.length ? '' : 'disabled'}>← Prev Hotspot</button>
        <span>${escapeHtml(hotspotLabel)}</span>
        <button class="ps-btn" style="padding:3px 9px;font-size:10.5px;" data-ps-action="next-hotspot" ${hotspots.length ? '' : 'disabled'}>Next Hotspot →</button>
      </div>

      <div class="ps-body">
        <div class="ps-forensic-grid">
          <div>${renderRadarSVG(beforeScan.axes)}</div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div style="font-family:var(--font-mono,monospace);font-size:10.5px;opacity:0.75;">${escapeHtml(extraMetrics)}</div>
            <div class="ps-flags">${flagsHtml}</div>
          </div>
        </div>

        <div class="ps-modes">
          ${modes.map(m => `<button class="ps-btn ${state.activeMode === m.id ? 'is-active' : ''}" data-ps-mode="${m.id}">${m.label}</button>`).join('')}
        </div>

        <div class="ps-metrics-bar">
          <span>${state.viewMode === 'diff' ? 'Word-Level Diff (Red = cut, Green = added)' : 'Live Editable Workbench'}</span>
          <div style="display:flex;gap:6px;">
            <button class="ps-btn ${state.viewMode === 'diff' ? 'is-active' : ''}" data-ps-view="diff">Diff</button>
            <button class="ps-btn ${state.viewMode === 'edit' ? 'is-active' : ''}" data-ps-view="edit">Edit</button>
            <button class="ps-btn" data-ps-action="speak">🔊 Hear</button>
          </div>
        </div>

        ${state.viewMode === 'diff'
          ? `<div class="ps-diff-box">${renderWordDiff(state.originalText, state.draftText)}</div>`
          : `<textarea class="ps-editor" id="ps-editor-ta">${escapeHtml(state.draftText)}</textarea>`
        }

        ${lineBreakdownHtml}
      </div>

      <div class="ps-foot">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="ps-btn" data-ps-action="copy-draft">📋 Copy Draft</button>
          <button class="ps-btn" data-ps-action="copy-prompt">🤖 Copy Forensic Prompt</button>
        </div>
        <button class="ps-btn is-primary" data-ps-action="queue-cmd">
          📥 Queue ${item.locked ? 'ENDNOTE_ADD' : 'REWRITE'} (${escapeHtml(item.kind)})
        </button>
      </div>
    `;

    bindDrawerEvents(drawer);
  }

  function renderRadarView(drawer) {
    buildRadarIndexes();
    const src = state.radarScope === 'line' ? state.lineRadarCache : state.paraRadarCache;
    const q = state.radarQuery.trim().toLowerCase();

    const filtered = src.filter(item => {
      if (item.scan.score < 16 && !q) return false;
      if (state.radarFilter === 'unlocked' && item.locked) return false;
      if (state.radarFilter === 'locked' && !item.locked) return false;
      if (state.radarAxisFilter !== 'all' && (item.scan.axes[state.radarAxisFilter] || 0) < 20) return false;
      if (q) {
        const hay = `${item.id} ${item.hash} ${item.section} ${item.text} ${item.scan.flags.map(f => f.label).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const top = filtered.slice(0, 60);
    const critCount = src.filter(x => x.scan.score >= 60).length;

    const axisPills = [
      { id: 'all', label: 'All Tells' },
      { id: 'antithesis', label: 'Not-X-But-Y' },
      { id: 'tricolon', label: 'Tricolon' },
      { id: 'closure', label: 'LLM Closures' },
      { id: 'rhythm', label: 'Rhythm/Participles' },
      { id: 'unseen', label: 'Unseen Stylometrics' },
      { id: 'lexicon', label: 'Slop Lexicon' }
    ];

    drawer.innerHTML = `
      <div class="ps-head">
        <div class="ps-title-wrap">
          <div class="ps-title">
            <span>🔥 Forensic Slop Radar</span>
            <span class="ps-badge ps-badge-crit">${critCount} CRITICAL</span>
          </div>
          <div class="ps-sub">
            <span>${state.paraRadarCache.length} para hashes • ${state.lineRadarCache.length} line hashes indexed</span>
          </div>
        </div>
        <div class="ps-head-actions">
          ${state.currentItem ? '<button class="ps-btn" data-ps-action="back-item">← Back</button>' : ''}
          <button class="ps-btn" data-ps-action="close">✕</button>
        </div>
      </div>

      <div class="ps-body">
        <div class="ps-modes">
          <button class="ps-btn ${state.radarScope === 'para' ? 'is-active' : ''}" data-ps-scope="para">Paragraph Hashes (${state.paraRadarCache.filter(x => x.scan.score >= 16).length})</button>
          <button class="ps-btn ${state.radarScope === 'line' ? 'is-active' : ''}" data-ps-scope="line">Line Hashes (${state.lineRadarCache.filter(x => x.scan.score >= 16).length})</button>
          <button class="ps-btn ${state.radarFilter === 'unlocked' ? 'is-active' : ''}" data-ps-rfilter="${state.radarFilter === 'unlocked' ? 'all' : 'unlocked'}">Editable Only</button>
          <button class="ps-btn ${state.radarFilter === 'locked' ? 'is-active' : ''}" data-ps-rfilter="${state.radarFilter === 'locked' ? 'all' : 'locked'}">🔒 Voice-Locked</button>
        </div>

        <input id="ps-radar-search" class="ps-search" type="text" placeholder="Filter by hash (e.g. 78759f), P_ID, L_ID, chapter (CH08), or keyword..." value="${escapeHtml(state.radarQuery)}" />

        <div class="ps-modes">
          ${axisPills.map(a => `<button class="ps-btn ${state.radarAxisFilter === a.id ? 'is-active' : ''}" style="padding:4px 8px;font-size:10.5px;" data-ps-axis="${a.id}">${a.label}</button>`).join('')}
        </div>

        <div class="ps-heatmap" title="Chapter average LLM-slop score (click to filter)">
          ${state.chapterHeatmapCache.map(ch => {
            const bg = ch.avg >= 45 ? 'rgba(239,68,68,0.22)' : ch.avg >= 25 ? 'rgba(245,158,11,0.20)' : 'rgba(34,197,94,0.14)';
            const col = ch.avg >= 45 ? '#fca5a5' : ch.avg >= 25 ? '#fde68a' : '#86efac';
            return `<button class="ps-hm-cell" style="background:${bg};color:${col};" data-ps-hm="${escapeHtml(ch.section)}">${escapeHtml(ch.section)} ${ch.avg}</button>`;
          }).join('')}
        </div>

        <div class="ps-radar-list">
          ${top.length ? top.map(item => `
            <div class="ps-radar-item" data-ps-open-id="${escapeHtml(item.id)}">
              <div class="ps-radar-top">
                <span><strong>${escapeHtml(item.id)}</strong> <span class="ps-badge ps-badge-hash">#${escapeHtml(item.hash)}</span> • ${escapeHtml(item.section)} ${item.locked ? '🔒' : ''}</span>
                <span class="ps-badge ${item.scan.score >= 60 ? 'ps-badge-crit' : item.scan.score >= 34 ? 'ps-badge-slop' : 'ps-badge-clean'}">SLOP ${item.scan.score}</span>
              </div>
              <div class="ps-radar-snip">${escapeHtml(item.text)}</div>
              <div class="ps-mini-bars">
                ${item.scan.flags.slice(0, 4).map(f => `<span class="ps-flag-chip sev-${f.severity}">${escapeHtml(f.label)}</span>`).join('')}
              </div>
            </div>
          `).join('') : '<div style="opacity:0.7;font-size:13px;padding:12px;">No matching hashes for this filter.</div>'}
        </div>
      </div>
    `;

    bindDrawerEvents(drawer);
  }

  function bindDrawerEvents(drawer) {
    const ta = drawer.querySelector('#ps-editor-ta');
    if (ta) ta.addEventListener('input', () => { state.draftText = ta.value; });

    const search = drawer.querySelector('#ps-radar-search');
    if (search) {
      search.addEventListener('input', () => {
        state.radarQuery = search.value;
        renderRadarView(drawer);
        const again = drawer.querySelector('#ps-radar-search');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }

    drawer.querySelectorAll('[data-ps-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeMode = btn.getAttribute('data-ps-mode');
        state.draftText = runVariation(state.activeMode, state.originalText, state.currentItem);
        renderDrawer();
      });
    });

    drawer.querySelectorAll('[data-ps-view]').forEach(btn => {
      btn.addEventListener('click', () => { state.viewMode = btn.getAttribute('data-ps-view'); renderDrawer(); });
    });

    drawer.querySelectorAll('[data-ps-scope]').forEach(btn => {
      btn.addEventListener('click', () => { state.radarScope = btn.getAttribute('data-ps-scope'); renderDrawer(); });
    });

    drawer.querySelectorAll('[data-ps-rfilter]').forEach(btn => {
      btn.addEventListener('click', () => { state.radarFilter = btn.getAttribute('data-ps-rfilter'); renderDrawer(); });
    });

    drawer.querySelectorAll('[data-ps-axis]').forEach(btn => {
      btn.addEventListener('click', () => { state.radarAxisFilter = btn.getAttribute('data-ps-axis'); renderDrawer(); });
    });

    drawer.querySelectorAll('[data-ps-hm]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sec = btn.getAttribute('data-ps-hm');
        state.radarQuery = state.radarQuery === sec ? '' : sec;
        renderDrawer();
      });
    });

    drawer.querySelectorAll('[data-ps-open-id]').forEach(card => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-ps-open-id');
        const item = findItemByIdOrHash(id);
        if (item && root.StudioBus && typeof root.StudioBus.goManuscript === 'function') {
          root.StudioBus.goManuscript(item.p_id);
        }
        openItem(id);
      });
    });

    drawer.querySelectorAll('[data-ps-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-ps-action');
        if (act === 'close') closeDrawer();
        else if (act === 'radar') openRadar();
        else if (act === 'prev-hotspot') stepHotspot(-1);
        else if (act === 'next-hotspot') stepHotspot(1);
        else if (act === 'back-item') { state.viewMode = 'diff'; renderDrawer(); }
        else if (act === 'speak') {
          if (root.AtelierTTS && typeof root.AtelierTTS.speak === 'function') {
            root.AtelierTTS.speak(state.draftText, { title: `Draft — ${state.currentItem.id}` });
          }
        } else if (act === 'copy-draft') {
          navigator.clipboard && navigator.clipboard.writeText(state.draftText);
          toast('Revised draft copied.', 'success');
        } else if (act === 'copy-prompt') {
          const item = state.currentItem;
          const prompt = buildRewritePrompt(item, scanSlop(state.originalText, item.kind), state.activeMode);
          navigator.clipboard && navigator.clipboard.writeText(prompt);
          toast('Forensic Gemini rewrite prompt copied.', 'success');
        } else if (act === 'queue-cmd') {
          const item = state.currentItem;
          const intent = item.locked ? 'Endnote Add' : 'De-AI Rewrite';
          const payload = `[FORENSIC_SURGERY:${state.activeMode.toUpperCase()} #${item.hash}] ${state.draftText}`;
          if (root.CommandDock && typeof root.CommandDock.queueCommand === 'function') {
            root.CommandDock.queueCommand(payload, {
              target_type: item.kind,
              section: item.section,
              p_id: item.p_id,
              l_id: item.l_id,
              voice_locked: item.locked,
              intent,
              excerpt: state.originalText.slice(0, 140)
            });
            toast(`Queued ${intent} for ${item.id} (#${item.hash}).`, 'success');
            closeDrawer();
          } else {
            navigator.clipboard && navigator.clipboard.writeText(payload);
            toast('Copied command payload to clipboard.', 'warning');
          }
        }
      });
    });
  }

  // --- Inline Triggers on Paragraphs, Lines (Line Lab), Para X-Ray & Topbar ---
  function injectInlineTriggers() {
    buildRadarIndexes();
    const paraById = new Map(state.paraRadarCache.map(x => [x.id, x]));
    const lineById = new Map(state.lineRadarCache.map(x => [x.id, x]));

    // 1. Manuscript paragraphs (.mr-para[data-pid])
    document.querySelectorAll('.mr-para[data-pid]').forEach(el => {
      if (el.dataset.psInjected === '1' || el.classList.contains('is-heading')) return;
      const pid = el.getAttribute('data-pid');
      if (!pid) return;
      el.dataset.psInjected = '1';

      const item = paraById.get(pid);
      const score = item ? item.scan.score : 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ps-inline-btn' + (score >= 60 ? ' is-hot' : score >= 34 ? ' is-med' : '');
      btn.title = `Forensic Slop Radar for ${pid} (Score: ${score}/100)`;
      btn.textContent = score >= 16 ? `🎯 ${score}` : '✂️ Radar';
      btn.addEventListener('click', (e) => { e.stopPropagation(); openItem(pid); });

      const meta = el.querySelector('.mr-para-meta, .mr-pid, header');
      if (meta) meta.appendChild(btn);
      else el.appendChild(btn);
    });

    // 2. Line Lab rows (.ll-row)
    document.querySelectorAll('.ll-row').forEach(row => {
      if (row.dataset.psInjected === '1') return;
      const m = (row.textContent || '').match(/\bL\d{4,6}-[0-9a-f]{4,8}\b/i);
      if (!m) return;
      row.dataset.psInjected = '1';
      const lid = m[0];
      const item = lineById.get(lid);
      const score = item ? item.scan.score : 0;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ps-inline-btn' + (score >= 60 ? ' is-hot' : score >= 34 ? ' is-med' : '');
      btn.title = `Line Hash Slop Radar (${lid} — Score ${score}/100)`;
      btn.textContent = score >= 16 ? `🎯 ${score}` : '✂️';
      btn.addEventListener('click', (e) => { e.stopPropagation(); openItem(lid); });
      row.appendChild(btn);
    });

    // 3. Para X-Ray stage
    const xrayStage = document.querySelector('.pxr-prose-stage');
    if (xrayStage && !xrayStage.querySelector('.ps-xray-btn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ps-inline-btn ps-xray-btn';
      btn.style.cssText = 'position:absolute;top:10px;right:48px;';
      btn.textContent = '🎯 Slop Radar';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const m = (document.querySelector('#para-xray-host')?.textContent || '').match(/\bP\d{4}-[0-9a-f]{4,8}\b/i);
        if (m) openItem(m[0]);
        else openRadar('para');
      });
      if (getComputedStyle(xrayStage).position === 'static') xrayStage.style.position = 'relative';
      xrayStage.appendChild(btn);
    }

    // 4. Topbar Utility Cluster — 🔥 Slop Radar button
    const utilCluster = document.querySelector('.atelier-util-cluster');
    if (utilCluster && !utilCluster.querySelector('#atelier-slop-radar-btn')) {
      const btn = document.createElement('button');
      btn.id = 'atelier-slop-radar-btn';
      btn.type = 'button';
      btn.className = 'atelier-util-btn';
      btn.title = 'Forensic Hash Slop Radar (1,288 Paras + 6,798 Lines) — Alt+D';
      btn.innerHTML = '<span>🎯</span><span>Slop Radar</span>';
      btn.addEventListener('click', () => openRadar('para'));
      utilCluster.insertBefore(btn, utilCluster.firstChild);
    }
  }

  function init() {
    injectStyles();
    injectInlineTriggers();

    if (!state.observer) {
      state.observer = new MutationObserver(() => { injectInlineTriggers(); });
      state.observer.observe(document.body, { childList: true, subtree: true });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const d = document.getElementById('atelier-surgery-drawer');
        if (d && d.classList.contains('is-open')) closeDrawer();
      } else if (e.altKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        openRadar('para');
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else setTimeout(init, 140);

  root.ProseSurgery = {
    scanSlop,
    renderRadarSVG,
    openItem,
    openForParagraph: openItem,
    openRadar,
    closeDrawer,
    findItemByIdOrHash,
    transformDeSlop,
    transformIncreaseVoice,
    transformRazorCut,
    transformColdNaturalist,
    transformStaccato,
    computeVoiceCentroid,
    scoreVoiceMatch,
    getFlaggedHotspots,
    stepHotspot
  };
})(window);
