/**
 * ANTI-PHILOSOPHY Manuscript Command Center (v4.0)
 * alien_argument_xray.js — Logical, Rhetorical & Prosody Forensics Suite
 *
 * Pure vanilla JS, zero external dependencies, zero audio/microphone APIs.
 * Exposes window.AlienArgumentXRay with 4 computation-native engines:
 *   1. computeEpistemicArmor(bookGraph)  — Unarmed Claims & Assertion-to-Proof Scanner
 *   2. computeCohesionSeams(bookGraph)   — Broken Edit-Seam & Dangling Referent Detector
 *   3. computeRaudraSantaArc(bookGraph)  — Polemic Heat (Raudra) vs. Cold Detachment (Santa) Waveform
 *   4. computeBreathProsody(bookGraph)   — Audiobook Breathability & Choke-Line Lab
 *   + runAll(bookGraph)                  — Runs all 4 engines with timing telemetry
 */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';

  // ---- Shared Lexical Tables & Regexes ----

  var STOPWORDS = new Set([
    'the', 'and', 'that', 'this', 'with', 'from', 'have', 'has', 'had', 'they', 'their',
    'them', 'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
    'there', 'here', 'about', 'would', 'could', 'should', 'shall', 'might', 'must',
    'into', 'onto', 'upon', 'your', 'yours', 'our', 'ours', 'his', 'her', 'hers', 'its',
    'more', 'most', 'less', 'least', 'than', 'then', 'these', 'those', 'been', 'being',
    'was', 'were', 'are', 'is', 'am', 'be', 'will', 'just', 'only', 'also', 'even',
    'some', 'any', 'such', 'very', 'much', 'many', 'over', 'under', 'after', 'before',
    'between', 'through', 'during', 'without', 'within', 'against', 'among', 'while',
    'does', 'did', 'done', 'do', 'make', 'makes', 'made', 'like', 'other', 'same',
    'each', 'every', 'still', 'back', 'itself', 'himself', 'herself', 'ourselves',
    'yourself', 'themselves', 'not', 'nor', 'but', 'yet', 'for', 'all', 'both', 'few',
    'one', 'two', 'you', 'can', 'may', 'out', 'off', 'too', 'now', 'own', 'way', 'well',
    'because', 'though', 'although', 'unless', 'until', 'since', 'whether', 'either',
    'neither', 'both', 'again', 'further', 'once', 'around', 'already', 'always', 'never'
  ]);

  // Engine 1: Epistemic Armor
  var UNIVERSAL_CLAIM_PATTERNS = [
    { label: 'always', re: /\balways\b/gi },
    { label: 'never', re: /\bnever\b/gi },
    { label: 'every', re: /\bevery\b/gi },
    { label: 'all human', re: /\ball\s+human(?:s|ity|kind)?\b/gi },
    { label: 'inevitably', re: /\binevitably\b/gi },
    { label: 'proves', re: /\bproves\b/gi },
    { label: 'causes', re: /\bcauses\b/gi },
    { label: 'therefore', re: /\btherefore\b/gi },
    { label: 'fundamentally', re: /\bfundamentally\b/gi },
    { label: 'only reason', re: /\bonly\s+reason\b/gi },
    { label: 'impossible', re: /\bimpossible\b/gi }
  ];

  var ARMOR_EXAMPLE_RE = /\b(?:for\s+example|for\s+instance|suppose|imagine|experiment(?:s|al)?|stud(?:y|ies)|data|evidence|research|survey|clinical|trial(?:s)?|statistic(?:s|al)?|documented|case\s+in\s+point|empirically|laboratory|fMRI|EEG|meta-analysis)\b/gi;
  var ARMOR_MECHANISM_RE = /\b(?:because|via|through|mechanism(?:s)?|triggers?|operates\s+by|driven\s+by|due\s+to|as\s+a\s+result\s+of|by\s+which|pathway|circuitry|feedback\s+loop|correlat(?:es|ed|ion)|mediates?)\b/gi;
  var ARMOR_DATE_NUM_RE = /\b(?:1[4-9]\d{2}|20[0-2]\d)\b|\b\d+(?:\.\d+)?%|\b\d+(?:,\d{3})+\b|\b(?:two|three|four|five|ten|hundred|thousand|million|billion)\s+(?:percent|years|decades|centuries|studies|trials|subjects|participants)\b/gi;

  var KNOWN_THINKERS_RE = /\b(?:Hume|Kant|Nietzsche|Plato|Aristotle|Socrates|Descartes|Spinoza|Leibniz|Schopenhauer|Kierkegaard|Hegel|Locke|Hobbes|Rousseau|Mill|Bentham|Rawls|Wittgenstein|Russell|Popper|Kuhn|Foucault|Derrida|Sartre|Camus|Heidegger|Husserl|Merleau-Ponty|Hannah\s+Arendt|Arendt|Buddha|Nagarjuna|Shankara|Adi\s+Shankara|Patanjali|Lao\s+Tzu|Zhuangzi|Confucius|Marcus\s+Aurelius|Epictetus|Seneca|Zeno|Epicurus|Diogenes|Heraclitus|Parmenides|Darwin|Einstein|Newton|Galileo|Copernicus|Hawking|Feynman|Sagan|Godel|Turing|Shannon|Freud|Jung|Frankl|Adler|Piaget|Maslow|Skinner|Pavlov|Milgram|Zimbardo|Asch|Festinger|Kahneman|Tversky|Haidt|Damasio|Sapolsky|Libet|Dennett|Dawkins|Hitchens|Harris|Pinker|Chomsky|Gazzaniga|Friston|Bostrom|Taleb|Munger|Krishnamurti|Osho|Vivekananda|Aurobindo|Ramana|Tolstoy|Dostoevsky|Kafka|Orwell|Huxley|Montaigne|Pascal|Emerson|Thoreau|James|Dewey|Peirce|Quine|Rorty|Nagel|Chalmers|Singer|Parfit|Nozick|Zizek|Badiou|Butler|Beauvoir|Simondon|Machiavelli|Sun\s+Tzu|Kautilya|Chanakya|Carvaka|Cārvāka|Śaṅkara|Nāgārjuna)\b/g;

  // Engine 2: Cohesion Seams
  var DANGLING_OPENERS = [
    'Yet this',
    'And yet',
    'This ',
    'That ',
    'It ',
    'They ',
    'Such ',
    'These ',
    'Those ',
    'Here,'
  ];

  // Engine 3: Raudra (Polemic Heat) vs Santa (Cold Detachment)
  var RAUDRA_WORDS = new Set([
    'fraud', 'frauds', 'fraudulent', 'coward', 'cowards', 'cowardice', 'lie', 'lies', 'liar', 'liars',
    'lying', 'trap', 'traps', 'trapped', 'parasite', 'parasites', 'parasitic', 'cage', 'cages', 'caged',
    'destroy', 'destroyed', 'destroys', 'destruction', 'rot', 'rots', 'rotting', 'rotten', 'illusion',
    'illusions', 'hypocrisy', 'hypocrite', 'hypocrites', 'hypocritical', 'predator', 'predators',
    'predatory', 'scam', 'scams', 'con', 'cult', 'cults', 'slave', 'slaves', 'slavery', 'poison',
    'poisoned', 'poisonous', 'cancer', 'corrupt', 'corruption', 'bullshit', 'delusion', 'delusions',
    'delusional', 'pathetic', 'brutal', 'weapon', 'weapons', 'weaponized', 'shatter', 'burn', 'cheat',
    'fake', 'phony', 'stupid', 'idiot', 'brainwash', 'brainwashed', 'dogma', 'dogmatic', 'propaganda',
    'tyrant', 'tyranny', 'oppress', 'oppression', 'exploit', 'exploitation', 'betray', 'betrayal',
    'rage', 'fury', 'anger', 'angry', 'war', 'attack', 'crush', 'kill', 'kills', 'ruin', 'sick',
    'disease', 'plague', 'toxic', 'filth', 'clown', 'puppet', 'puppets', 'sheep', 'herd', 'worship',
    'sin', 'evil', 'monster', 'monsters', 'grotesque', 'vicious', 'merciless', 'ruthless', 'vile',
    'sham', 'charlatan', 'grift', 'grifter', 'racket', 'hoax', 'deceit', 'deception', 'mockery',
    'cowardly', 'shame', 'shameful', 'guilt', 'terror', 'panic', 'scream', 'screaming', 'violence',
    'violent', 'blood', 'weaponize', 'shackle', 'shackles', 'chain', 'chains', 'prison', 'jailer'
  ]);

  var SANTA_WORDS = new Set([
    'mechanism', 'mechanisms', 'system', 'systems', 'organism', 'organisms', 'predict', 'predicts',
    'predicted', 'prediction', 'predictive', 'observe', 'observes', 'observed', 'observer',
    'observation', 'variable', 'variables', 'equilibrium', 'witness', 'witnesses', 'witnessing',
    'silent', 'silence', 'signal', 'signals', 'entropy', 'structure', 'structures', 'structural',
    'pattern', 'patterns', 'process', 'processes', 'dynamic', 'dynamics', 'gradient', 'threshold',
    'feedback', 'constraint', 'constraints', 'boundary', 'boundaries', 'calibration', 'neural',
    'biological', 'evolutionary', 'circuit', 'circuits', 'node', 'nodes', 'vector', 'axis',
    'matrix', 'state', 'states', 'phase', 'baseline', 'measure', 'measured', 'neutral', 'detached',
    'detachment', 'unmoved', 'stillness', 'still', 'clarity', 'quiet', 'quietly', 'distance',
    'geometry', 'physics', 'thermodynamic', 'thermodynamics', 'algorithm', 'layer', 'layers',
    'terrain', 'lens', 'symmetry', 'distribution', 'function', 'functional', 'steady', 'calm',
    'clear', 'empty', 'emptiness', 'open', 'space', 'spacious', 'simple', 'ordinary', 'present',
    'presence', 'notice', 'notices', 'noticing', 'record', 'maps', 'model', 'models', 'equation',
    'ratio', 'frequency', 'invariant', 'topology', 'architecture', 'substrate', 'friction',
    'inertia', 'damping', 'cooling', 'cool', 'cold', 'unhurried', 'breath', 'unattached', 'release'
  ]);

  var LATE_CHAPTER_SECS = new Set(['CH12', 'CH13', 'CH14', 'EPILOGUE']);
  var EARLY_CHAPTER_SECS = new Set(['CH01', 'CH02', 'CH03', 'CH04', 'CH05']);

  // Engine 4: Breath Prosody
  var PAUSE_SPLIT_RE = /[,;:\u2014\u2013.!?()\[\]\u2026]+|\s+--\s+/;
  var WORD_TOKEN_RE = /[A-Za-z0-9'\u2019-]+/g;
  var ALPHA_WORD_RE = /[A-Za-z]+/g;

  // ---- Pure Helpers ----

  function clamp(val, lo, hi) {
    if (!Number.isFinite(val)) return lo;
    return val < lo ? lo : (val > hi ? hi : val);
  }

  function round(val, dp) {
    if (!Number.isFinite(val)) return 0;
    var factor = Math.pow(10, dp || 0);
    return Math.round(val * factor) / factor;
  }

  function getParagraphs(bookGraph) {
    if (!bookGraph || !Array.isArray(bookGraph.paragraphs)) return [];
    return bookGraph.paragraphs;
  }

  function getParagraphText(p) {
    if (!p) return '';
    if (Array.isArray(p.lines)) {
      var parts = new Array(p.lines.length);
      for (var i = 0; i < p.lines.length; i++) {
        var l = p.lines[i];
        parts[i] = (l && typeof l.text === 'string') ? l.text : '';
      }
      return parts.join(' ').replace(/\s+/g, ' ').trim();
    }
    if (typeof p.text === 'string') return p.text.replace(/\s+/g, ' ').trim();
    return '';
  }

  function isHeading(p) {
    return Boolean(!p || p.is_heading || p.role === 'heading');
  }

  function tokenizeWords(text) {
    if (!text) return [];
    var m = text.match(WORD_TOKEN_RE);
    return m || [];
  }

  function extractContentWordSet(words) {
    var set = new Set();
    for (var i = 0; i < words.length; i++) {
      var w = words[i].toLowerCase().replace(/^['\u2019-]+|['\u2019-]+$/g, '');
      if (w.length >= 3 && !STOPWORDS.has(w)) {
        set.add(w);
      }
    }
    return set;
  }

  function countRegexMatches(re, text) {
    re.lastIndex = 0;
    var count = 0;
    while (re.exec(text) !== null) count++;
    return count;
  }

  function countSyllables(word) {
    if (!word) return 0;
    var w = word.toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    // Strip common silent endings
    w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
    w = w.replace(/^y/, '');
    var clusters = w.match(/[aeiouy]{1,2}/g);
    var count = clusters ? clusters.length : 1;
    return count > 0 ? count : 1;
  }

  function makeExcerpt(text, maxLen) {
    if (!text) return '';
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen).replace(/\s+\S*$/, '') + '…';
  }

  function getNowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  // ---- Engine 1: Epistemic Armor (Unarmed Claims & Assertion-to-Proof Scanner) ----

  function computeEpistemicArmor(bookGraph) {
    var paragraphs = getParagraphs(bookGraph);
    var results = [];
    var totalProseParagraphs = 0;
    var totalScanned = 0;
    var paragraphsWithClaims = 0;
    var unarmedCount = 0;
    var lightlyArmoredCount = 0;
    var wellArmoredCount = 0;
    var totalUniversalClaims = 0;
    var totalArmorPoints = 0;
    var vulnSum = 0;

    for (var i = 0; i < paragraphs.length; i++) {
      var p = paragraphs[i];
      if (isHeading(p)) continue;
      totalProseParagraphs++;

      var text = getParagraphText(p);
      var words = tokenizeWords(text);
      var wordCount = words.length;
      if (wordCount < 25) continue;
      totalScanned++;

      var claimCount = 0;
      var claimMatches = [];
      for (var j = 0; j < UNIVERSAL_CLAIM_PATTERNS.length; j++) {
        var pat = UNIVERSAL_CLAIM_PATTERNS[j];
        pat.re.lastIndex = 0;
        var hits = 0;
        var m;
        while ((m = pat.re.exec(text)) !== null) {
          hits++;
          claimCount++;
        }
        if (hits > 0) {
          claimMatches.push(hits > 1 ? (pat.label + ' ×' + hits) : pat.label);
        }
      }

      var examples = countRegexMatches(ARMOR_EXAMPLE_RE, text);
      var mechanisms = countRegexMatches(ARMOR_MECHANISM_RE, text);
      var numbersAndDates = countRegexMatches(ARMOR_DATE_NUM_RE, text);
      var thinkers = countRegexMatches(KNOWN_THINKERS_RE, text);
      var armorCount = examples + mechanisms + numbersAndDates + thinkers;

      totalUniversalClaims += claimCount;
      totalArmorPoints += armorCount;

      var vulnerabilityScore = 0;
      if (claimCount > 0) {
        paragraphsWithClaims++;
        var claimsPer100 = (claimCount / wordCount) * 100;
        var base = claimCount * 22 + Math.min(28, claimsPer100 * 6.5);
        var armorFactor;
        var bonus = 0;
        if (armorCount === 0) {
          armorFactor = 1.0;
          bonus = 18;
          unarmedCount++;
        } else if (armorCount === 1) {
          armorFactor = 0.78;
          bonus = 6;
          lightlyArmoredCount++;
        } else if (armorCount === 2) {
          armorFactor = 0.50;
          wellArmoredCount++;
        } else {
          armorFactor = Math.max(0.12, 1 / (1 + armorCount * 0.6));
          wellArmoredCount++;
        }
        var roleBoost = (p.role === 'argument' || p.role === 'premise' || p.role === 'rebuttal') ? 6 : 0;
        vulnerabilityScore = Math.round(clamp(base * armorFactor + bonus + roleBoost, 0, 100));
      } else {
        // No universal claim: low baseline exposure
        vulnerabilityScore = 0;
      }

      vulnSum += vulnerabilityScore;

      if (claimCount > 0) {
        var missing = [];
        if (thinkers === 0) missing.push('named thinker/citation');
        if (numbersAndDates === 0) missing.push('date/numeric anchor');
        if (examples === 0) missing.push('concrete example/data');
        if (mechanisms === 0) missing.push('causal mechanism connector');

        var severity = vulnerabilityScore >= 75 ? 'CRITICAL'
          : vulnerabilityScore >= 50 ? 'HIGH'
          : vulnerabilityScore >= 30 ? 'MODERATE'
          : 'ARMORED';

        var diagnosis = missing.length > 0
          ? (claimCount + ' universal claim(s) backed by ' + armorCount + ' armor point(s). Missing: ' + missing.join(', ') + '.')
          : ('Well-defended claim (' + armorCount + ' armor points across all anchor types).');

        results.push({
          p_id: p.p_id || ('P' + i),
          section: p.section || 'UNKNOWN',
          section_title: p.section_title || '',
          role: p.role || '',
          wordCount: wordCount,
          universalClaims: claimCount,
          claimMatches: claimMatches,
          trigger: claimMatches.join(', '),
          armorCount: armorCount,
          armorBreakdown: {
            examples: examples,
            mechanisms: mechanisms,
            numbersAndDates: numbersAndDates,
            thinkers: thinkers
          },
          armorRatio: round(armorCount / Math.max(1, claimCount), 2),
          vulnerabilityScore: vulnerabilityScore,
          vulnerability: vulnerabilityScore,
          riskScore: vulnerabilityScore,
          severity: severity,
          diagnosis: diagnosis,
          excerpt: makeExcerpt(text, 220)
        });
      }
    }

    results.sort(function (a, b) {
      if (b.vulnerabilityScore !== a.vulnerabilityScore) return b.vulnerabilityScore - a.vulnerabilityScore;
      if (b.universalClaims !== a.universalClaims) return b.universalClaims - a.universalClaims;
      if (a.armorCount !== b.armorCount) return a.armorCount - b.armorCount;
      return b.wordCount - a.wordCount;
    });

    var armedPct = paragraphsWithClaims > 0
      ? round(((lightlyArmoredCount + wellArmoredCount) / paragraphsWithClaims) * 100, 1)
      : 100;

    return {
      stats: {
        totalProseParagraphs: totalProseParagraphs,
        totalScanned: totalScanned,
        paragraphsWithClaims: paragraphsWithClaims,
        unarmedCount: unarmedCount,
        lightlyArmoredCount: lightlyArmoredCount,
        wellArmoredCount: wellArmoredCount,
        armedPct: armedPct,
        avgVulnerability: totalScanned > 0 ? round(vulnSum / totalScanned, 1) : 0,
        avgClaimVulnerability: paragraphsWithClaims > 0
          ? round(results.reduce(function (s, r) { return s + r.vulnerabilityScore; }, 0) / paragraphsWithClaims, 1)
          : 0,
        totalUniversalClaims: totalUniversalClaims,
        totalArmorPoints: totalArmorPoints,
        claimToArmorRatio: round(totalUniversalClaims / Math.max(1, totalArmorPoints), 2)
      },
      unarmedTop: results.slice(0, 40)
    };
  }

  // ---- Engine 2: Cohesion Seams (Broken Edit-Seam & Dangling Referent Detector) ----

  function matchDanglingOpener(text) {
    if (!text) return null;
    // Strip leading opening quote/bracket/whitespace for matching
    var cleaned = text.replace(/^[\s"'\u201C\u2018\[(*_]+/, '');
    for (var i = 0; i < DANGLING_OPENERS.length; i++) {
      var prefix = DANGLING_OPENERS[i];
      if (cleaned.slice(0, prefix.length) === prefix) {
        return prefix.trim();
      }
    }
    return null;
  }

  function computeCohesionSeams(bookGraph) {
    var paragraphs = getParagraphs(bookGraph);
    var seams = [];
    var totalPairsChecked = 0;
    var openerMatchCount = 0;

    var prev = null;
    var prevWords = null;
    var prevTailSet = null;

    for (var i = 0; i < paragraphs.length; i++) {
      var curr = paragraphs[i];
      if (isHeading(curr)) continue;

      var currText = getParagraphText(curr);
      var currWords = tokenizeWords(currText);
      if (currWords.length === 0) continue;

      if (prev && prev.section === curr.section && prevWords && prevWords.length > 0) {
        totalPairsChecked++;
        var opener = matchDanglingOpener(currText);
        if (opener) {
          openerMatchCount++;
          var headSlice = currWords.slice(0, 35);
          var headSet = extractContentWordSet(headSlice);

          var interCount = 0;
          var sharedWords = [];
          headSet.forEach(function (w) {
            if (prevTailSet.has(w)) {
              interCount++;
              if (sharedWords.length < 6) sharedWords.push(w);
            }
          });
          var unionSize = prevTailSet.size + headSet.size - interCount;
          var overlap = unionSize > 0 ? (interCount / unionSize) : 0;

          if (overlap < 0.06) {
            var tailWords = prevWords.slice(Math.max(0, prevWords.length - 35));
            var severity = overlap === 0 ? 'CRITICAL' : (overlap < 0.03 ? 'HIGH' : 'MODERATE');
            var prevId = prev.p_id || ('P' + (i - 1));
            var currId = curr.p_id || ('P' + i);
            seams.push({
              prev_p_id: prevId,
              prevPid: prevId,
              curr_p_id: currId,
              p_id: currId,
              section: curr.section || 'UNKNOWN',
              section_title: curr.section_title || '',
              opener: opener,
              overlap: round(overlap, 4),
              sharedWords: sharedWords,
              prevTail: makeExcerpt(tailWords.join(' '), 180),
              currHead: makeExcerpt(headSlice.join(' '), 180),
              excerpt: makeExcerpt(currText, 180),
              severity: severity,
              diagnosis: 'Opens with "' + opener + '" but shares only ' + round(overlap * 100, 1) + '% content-word Jaccard overlap with the prior paragraph tail — likely a cut/move seam.'
            });
          }
        }
      }

      prev = curr;
      prevWords = currWords;
      prevTailSet = extractContentWordSet(currWords.slice(Math.max(0, currWords.length - 35)));
    }

    seams.sort(function (a, b) {
      if (a.overlap !== b.overlap) return a.overlap - b.overlap;
      if (a.section !== b.section) return a.section < b.section ? -1 : 1;
      return a.curr_p_id < b.curr_p_id ? -1 : 1;
    });

    return {
      count: seams.length,
      totalPairsChecked: totalPairsChecked,
      openerMatchCount: openerMatchCount,
      seams: seams
    };
  }

  // ---- Engine 3: Raudra vs. Santa Arc (Polemic Heat vs. Cold Detachment Waveform) ----

  function scoreToneMetrics(text, words) {
    var wordCount = words.length;
    if (wordCount === 0) {
      return { heat: 0, detachment: 0, raudraHits: 0, santaHits: 0, exclCount: 0, qCount: 0 };
    }

    var raudraHits = 0;
    var santaHits = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i].toLowerCase().replace(/^['\u2019-]+|['\u2019-]+$/g, '');
      if (RAUDRA_WORDS.has(w)) raudraHits++;
      if (SANTA_WORDS.has(w)) santaHits++;
    }

    var exclCount = (text.match(/!/g) || []).length;
    var qCount = (text.match(/\?/g) || []).length;

    // Normalize per 100 words with smooth saturating curves so 0..100 has clear spread
    var raudraDensity = (raudraHits / wordCount) * 100;
    var exclDensity = (exclCount / wordCount) * 100;
    var qDensity = (qCount / wordCount) * 100;
    var rawHeat = raudraDensity * 22 + exclDensity * 16 + qDensity * 8;
    var heat = round(clamp(100 * (1 - Math.exp(-rawHeat / 36)), 0, 100), 1);

    var santaDensity = (santaHits / wordCount) * 100;
    var rawDetachment = santaDensity * 26;
    // Slight detachment penalty if exclamation marks erupt
    var exclDamp = Math.min(18, exclDensity * 8);
    var detachment = round(clamp(100 * (1 - Math.exp(-rawDetachment / 34)) - exclDamp, 0, 100), 1);

    return {
      heat: heat,
      detachment: detachment,
      raudraHits: raudraHits,
      santaHits: santaHits,
      exclCount: exclCount,
      qCount: qCount
    };
  }

  function classifyRasa(heat, detachment) {
    if (heat > detachment + 8) return 'RAUDRA';
    if (detachment > heat + 8) return 'SANTA';
    return 'BALANCED';
  }

  function computeRaudraSantaArc(bookGraph) {
    var paragraphs = getParagraphs(bookGraph);
    var sectionMap = Object.create(null);
    var sectionOrder = [];
    var paraScores = [];
    var paragraphAnomalies = [];

    for (var i = 0; i < paragraphs.length; i++) {
      var p = paragraphs[i];
      if (isHeading(p)) continue;

      var sec = p.section || 'UNKNOWN';
      if (!sectionMap[sec]) {
        sectionMap[sec] = {
          section: sec,
          section_title: p.section_title || sec,
          paragraphCount: 0,
          wordCount: 0,
          raudraHits: 0,
          santaHits: 0,
          exclCount: 0,
          qCount: 0,
          textParts: [],
          allWords: []
        };
        sectionOrder.push(sec);
      }

      var text = getParagraphText(p);
      var words = tokenizeWords(text);
      if (words.length === 0) continue;

      var m = scoreToneMetrics(text, words);
      var net = round(m.heat - m.detachment, 1);
      var rasa = classifyRasa(m.heat, m.detachment);

      paraScores.push({
        p_id: p.p_id || ('P' + i),
        section: sec,
        wordCount: words.length,
        heat: m.heat,
        detachment: m.detachment,
        netTone: net,
        dominantRasa: rasa,
        raudraHits: m.raudraHits,
        santaHits: m.santaHits,
        exclCount: m.exclCount,
        qCount: m.qCount
      });

      if (LATE_CHAPTER_SECS.has(sec) && m.heat > 62 && m.heat > m.detachment + 18) {
        paragraphAnomalies.push({
          type: 'LATE_POLEMIC_SPIKE',
          p_id: p.p_id || ('P' + i),
          section: sec,
          section_title: p.section_title || sec,
          heat: m.heat,
          detachment: m.detachment,
          delta: net,
          excerpt: makeExcerpt(text, 180)
        });
      } else if (EARLY_CHAPTER_SECS.has(sec) && words.length >= 40 && m.heat < 15 && m.detachment > 45) {
        paragraphAnomalies.push({
          type: 'EARLY_FLAT_ZONE',
          p_id: p.p_id || ('P' + i),
          section: sec,
          section_title: p.section_title || sec,
          heat: m.heat,
          detachment: m.detachment,
          delta: net,
          excerpt: makeExcerpt(text, 180)
        });
      }

      var bucket = sectionMap[sec];
      bucket.paragraphCount++;
      bucket.wordCount += words.length;
      bucket.raudraHits += m.raudraHits;
      bucket.santaHits += m.santaHits;
      bucket.exclCount += m.exclCount;
      bucket.qCount += m.qCount;
    }

    var sections = [];
    var anomalies = [];
    var totalHeat = 0;
    var totalDet = 0;
    var peakHeatSec = null;
    var peakSantaSec = null;
    var lateSpikeCount = 0;
    var earlyFlatCount = 0;

    for (var s = 0; s < sectionOrder.length; s++) {
      var key = sectionOrder[s];
      var b = sectionMap[key];
      var wc = Math.max(1, b.wordCount);

      var raudraDensity = (b.raudraHits / wc) * 100;
      var exclDensity = (b.exclCount / wc) * 100;
      var qDensity = (b.qCount / wc) * 100;
      var rawHeat = raudraDensity * 28 + exclDensity * 22 + qDensity * 10;
      var heat = round(clamp(100 * (1 - Math.exp(-rawHeat / 36)), 0, 100), 1);

      var santaDensity = (b.santaHits / wc) * 100;
      var rawDet = santaDensity * 30;
      var exclDamp = Math.min(18, exclDensity * 8);
      var detachment = round(clamp(100 * (1 - Math.exp(-rawDet / 34)) - exclDamp, 0, 100), 1);

      var netTone = round(heat - detachment, 1);
      var dominantRasa = classifyRasa(heat, detachment);

      var secAnomaly = null;
      if (LATE_CHAPTER_SECS.has(key) && heat > 62 && heat > detachment + 18) {
        secAnomaly = 'LATE_POLEMIC_SPIKE';
        lateSpikeCount++;
        anomalies.push({
          type: secAnomaly,
          section: key,
          section_title: b.section_title,
          heat: heat,
          detachment: detachment,
          delta: netTone,
          diagnosis: 'Late chapter spikes into polemic Raudra heat (' + heat + ' vs. Santa ' + detachment + ') where cold detachment is expected.'
        });
      } else if (EARLY_CHAPTER_SECS.has(key) && heat < 28 && detachment >= heat) {
        secAnomaly = 'EARLY_FLAT_ZONE';
        earlyFlatCount++;
        anomalies.push({
          type: secAnomaly,
          section: key,
          section_title: b.section_title,
          heat: heat,
          detachment: detachment,
          delta: netTone,
          diagnosis: 'Early chapter goes flat/cool (heat ' + heat + ' vs. Santa ' + detachment + ') before establishing polemic momentum.'
        });
      }

      var entry = {
        section: key,
        section_title: b.section_title,
        paragraphCount: b.paragraphCount,
        wordCount: b.wordCount,
        heat: heat,
        detachment: detachment,
        netTone: netTone,
        dominantRasa: dominantRasa,
        raudraHits: b.raudraHits,
        santaHits: b.santaHits,
        exclCount: b.exclCount,
        qCount: b.qCount,
        anomaly: secAnomaly
      };
      sections.push(entry);

      totalHeat += heat;
      totalDet += detachment;
      if (!peakHeatSec || heat > peakHeatSec.heat) peakHeatSec = entry;
      if (!peakSantaSec || detachment > peakSantaSec.detachment) peakSantaSec = entry;
    }

    paragraphAnomalies.sort(function (a, b) {
      if (a.type === 'LATE_POLEMIC_SPIKE' && b.type !== 'LATE_POLEMIC_SPIKE') return -1;
      if (b.type === 'LATE_POLEMIC_SPIKE' && a.type !== 'LATE_POLEMIC_SPIKE') return 1;
      return b.heat - a.heat;
    });

    return {
      sectionCount: sections.length,
      sections: sections,
      paragraphs: paraScores,
      anomalies: anomalies,
      paragraphAnomalies: paragraphAnomalies.slice(0, 40),
      summary: {
        avgHeat: sections.length > 0 ? round(totalHeat / sections.length, 1) : 0,
        avgDetachment: sections.length > 0 ? round(totalDet / sections.length, 1) : 0,
        peakHeatSection: peakHeatSec ? { section: peakHeatSec.section, heat: peakHeatSec.heat, detachment: peakHeatSec.detachment } : null,
        peakSantaSection: peakSantaSec ? { section: peakSantaSec.section, heat: peakSantaSec.heat, detachment: peakSantaSec.detachment } : null,
        lateSpikeCount: lateSpikeCount,
        earlyFlatCount: earlyFlatCount,
        paragraphSpikeCount: paragraphAnomalies.filter(function (a) { return a.type === 'LATE_POLEMIC_SPIKE'; }).length
      }
    };
  }

  // ---- Engine 4: Breath Prosody (Audiobook Breathability & Choke-Line Lab) ----

  function computeSibilanceScore(text, charLen) {
    if (!text || charLen <= 0) return 0;
    var lower = text.toLowerCase();
    // Match sibilant/affricate phonetic clusters
    var hits = 0;
    var clusterHits = 0;
    var re = /sh|ch|zh|ss|zz|sc(?=[eiy])|[sxz]|c(?=[eiy])/g;
    var prevEnd = -99;
    var m;
    while ((m = re.exec(lower)) !== null) {
      hits++;
      if (m.index - prevEnd <= 3) clusterHits++;
      prevEnd = m.index + m[0].length;
    }
    var letters = (lower.match(/[a-z]/g) || []).length;
    if (letters < 6) return 0;
    var density = (hits / letters) * 100;
    var clusterBonus = (clusterHits / Math.max(1, letters / 10)) * 6;
    return round(clamp(density * 3.8 + clusterBonus, 0, 100), 1);
  }

  function computeBreathProsody(bookGraph) {
    var paragraphs = getParagraphs(bookGraph);
    var totalLinesScanned = 0;
    var chokeLines = [];
    var hardSpanChokeCount = 0;
    var densitySibilanceChokeCount = 0;
    var sumMaxSpan = 0;
    var sumSyll = 0;
    var sumSib = 0;
    var sectionMap = Object.create(null);
    var sectionOrder = [];

    for (var i = 0; i < paragraphs.length; i++) {
      var p = paragraphs[i];
      var lines = Array.isArray(p.lines) ? p.lines : [];
      var sec = p.section || 'UNKNOWN';
      if (!sectionMap[sec]) {
        sectionMap[sec] = { section: sec, lineCount: 0, chokeCount: 0, sumSpan: 0, maxSpan: 0 };
        sectionOrder.push(sec);
      }

      for (var j = 0; j < lines.length; j++) {
        var line = lines[j];
        var text = (line && typeof line.text === 'string') ? line.text.trim() : '';
        if (!text) continue;
        totalLinesScanned++;

        // Split on punctuation pauses to find longest uninterrupted breath run
        var chunks = text.split(PAUSE_SPLIT_RE);
        var maxBreathSpan = 0;
        for (var c = 0; c < chunks.length; c++) {
          var cw = tokenizeWords(chunks[c]).length;
          if (cw > maxBreathSpan) maxBreathSpan = cw;
        }

        var alphaWords = text.match(ALPHA_WORD_RE) || [];
        var wordCount = tokenizeWords(text).length;
        var syllTotal = 0;
        for (var a = 0; a < alphaWords.length; a++) {
          syllTotal += countSyllables(alphaWords[a]);
        }
        var avgSyllablesPerWord = alphaWords.length > 0 ? round(syllTotal / alphaWords.length, 2) : 0;
        var sibilanceScore = computeSibilanceScore(text, text.length);

        sumMaxSpan += maxBreathSpan;
        sumSyll += avgSyllablesPerWord;
        sumSib += sibilanceScore;

        var secEntry = sectionMap[sec];
        secEntry.lineCount++;
        secEntry.sumSpan += maxBreathSpan;
        if (maxBreathSpan > secEntry.maxSpan) secEntry.maxSpan = maxBreathSpan;

        var isHardSpan = maxBreathSpan >= 24;
        var isDensitySib = avgSyllablesPerWord >= 2.25 && sibilanceScore >= 55 && wordCount >= 10;

        if (isHardSpan || isDensitySib) {
          if (isHardSpan) hardSpanChokeCount++;
          if (isDensitySib) densitySibilanceChokeCount++;
          secEntry.chokeCount++;

          var reason = (isHardSpan && isDensitySib)
            ? 'Unpaused run (' + maxBreathSpan + 'w) + dense/sibilant'
            : (isHardSpan ? ('Unpaused run (' + maxBreathSpan + 'w >= 24)') : ('High syllable density (' + avgSyllablesPerWord + ') + sibilance (' + sibilanceScore + ')'));

          var chokeSeverity = round(
            clamp(
              (isHardSpan ? Math.min(70, 28 + (maxBreathSpan - 24) * 2.5) : 10) +
              (avgSyllablesPerWord * 9) +
              (sibilanceScore * 0.3),
              0,
              100
            ),
            1
          );

          chokeLines.push({
            line_id: (line && line.line_id) ? line.line_id : ('L' + totalLinesScanned),
            p_id: p.p_id || ('P' + i),
            section: sec,
            section_title: p.section_title || sec,
            wordCount: wordCount,
            maxBreathSpan: maxBreathSpan,
            runLength: maxBreathSpan,
            avgSyllablesPerWord: avgSyllablesPerWord,
            sibilanceScore: sibilanceScore,
            chokeSeverity: chokeSeverity,
            reason: reason,
            text: text
          });
        }
      }
    }

    chokeLines.sort(function (a, b) {
      if (b.maxBreathSpan !== a.maxBreathSpan) return b.maxBreathSpan - a.maxBreathSpan;
      if (b.chokeSeverity !== a.chokeSeverity) return b.chokeSeverity - a.chokeSeverity;
      return b.sibilanceScore - a.sibilanceScore;
    });

    var sectionStats = sectionOrder.map(function (k) {
      var s = sectionMap[k];
      return {
        section: s.section,
        lineCount: s.lineCount,
        chokeCount: s.chokeCount,
        avgMaxBreathSpan: s.lineCount > 0 ? round(s.sumSpan / s.lineCount, 1) : 0,
        worstBreathSpan: s.maxSpan
      };
    });

    var worstSlice = chokeLines.slice(0, 60);
    var maxRunWords = chokeLines.length > 0 ? chokeLines[0].maxBreathSpan : 0;
    var stats = {
      totalLines: totalLinesScanned,
      totalLinesScanned: totalLinesScanned,
      chokeCount: chokeLines.length,
      hardSpanChokeCount: hardSpanChokeCount,
      densitySibilanceChokeCount: densitySibilanceChokeCount,
      maxRunWords: maxRunWords,
      avgMaxBreathSpan: totalLinesScanned > 0 ? round(sumMaxSpan / totalLinesScanned, 2) : 0,
      avgSyllablesPerWord: totalLinesScanned > 0 ? round(sumSyll / totalLinesScanned, 2) : 0,
      avgSibilanceScore: totalLinesScanned > 0 ? round(sumSib / totalLinesScanned, 1) : 0
    };

    return {
      totalLinesScanned: totalLinesScanned,
      chokeCount: chokeLines.length,
      hardSpanChokeCount: hardSpanChokeCount,
      densitySibilanceChokeCount: densitySibilanceChokeCount,
      avgMaxBreathSpan: stats.avgMaxBreathSpan,
      avgSyllablesPerWord: stats.avgSyllablesPerWord,
      avgSibilanceScore: stats.avgSibilanceScore,
      worstLines: worstSlice,
      chokeLines: worstSlice,
      stats: stats,
      sectionStats: sectionStats
    };
  }

  // ---- Combined Runner ----

  function runAll(bookGraph) {
    var t0 = getNowMs();
    var epistemicArmor = computeEpistemicArmor(bookGraph);
    var cohesionSeams = computeCohesionSeams(bookGraph);
    var raudraSantaArc = computeRaudraSantaArc(bookGraph);
    var breathProsody = computeBreathProsody(bookGraph);
    var elapsedMs = round(getNowMs() - t0, 2);

    return {
      version: VERSION,
      elapsedMs: elapsedMs,
      epistemicArmor: epistemicArmor,
      cohesionSeams: cohesionSeams,
      raudraSantaArc: raudraSantaArc,
      breathProsody: breathProsody
    };
  }

  // ---- Public Export ----

  var api = {
    VERSION: VERSION,
    computeEpistemicArmor: computeEpistemicArmor,
    computeCohesionSeams: computeCohesionSeams,
    computeRaudraSantaArc: computeRaudraSantaArc,
    computeBreathProsody: computeBreathProsody,
    runAll: runAll
  };

  root.AlienArgumentXRay = api;
})(typeof window !== 'undefined' ? window : globalThis);
