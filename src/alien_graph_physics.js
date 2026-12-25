/**
 * alien_graph_physics.js
 * Topological & Information-Theoretic Manuscript Physics Engine
 * for Prabhat Singh's ANTI-PHILOSOPHY Manuscript Command Center (v4.0)
 *
 * Pure vanilla JS IIFE exposing window.AlienGraphPhysics.
 * Zero external dependencies. No audio or recording APIs.
 */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';

  // Common English stopwords excluded from content-word novelty scoring
  var STOPWORDS = new Set([
    'about', 'above', 'after', 'again', 'against', 'all', 'also', 'always', 'among',
    'another', 'any', 'are', 'around', 'because', 'been', 'before', 'being', 'below',
    'between', 'both', 'cannot', 'come', 'could', 'did', 'does', 'doing', 'done',
    'down', 'during', 'each', 'even', 'ever', 'every', 'few', 'first', 'from',
    'further', 'get', 'give', 'given', 'going', 'good', 'great', 'had', 'has', 'have',
    'having', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'however',
    'into', 'its', 'itself', 'just', 'keep', 'know', 'less', 'like', 'little',
    'long', 'made', 'make', 'many', 'may', 'might', 'more', 'most', 'much', 'must',
    'myself', 'never', 'new', 'next', 'not', 'nothing', 'now', 'off', 'often', 'once',
    'one', 'only', 'onto', 'other', 'others', 'our', 'ours', 'ourselves', 'out',
    'over', 'own', 'part', 'perhaps', 'put', 'quite', 'rather', 'really', 'right',
    'same', 'say', 'says', 'see', 'seem', 'seems', 'seen', 'self', 'should', 'since',
    'some', 'something', 'sometimes', 'still', 'such', 'take', 'than', 'that', 'the',
    'their', 'theirs', 'them', 'themselves', 'then', 'there', 'therefore', 'these',
    'they', 'thing', 'things', 'think', 'this', 'those', 'though', 'through', 'thus',
    'time', 'too', 'toward', 'towards', 'under', 'until', 'upon', 'use', 'used',
    'using', 'very', 'want', 'was', 'way', 'ways', 'well', 'were', 'what', 'when',
    'where', 'whether', 'which', 'while', 'who', 'whom', 'whose', 'why', 'will',
    'with', 'within', 'without', 'would', 'yes', 'yet', 'you', 'your', 'yours',
    'yourself', 'yourselves'
  ]);

  var TOKEN_RE = /[a-z0-9]+(?:'[a-z0-9]+)*/g;

  // Cached last domino physics graph for simulateDelete(p_id)
  var _cachedDomino = null;

  function round2(val) {
    if (!Number.isFinite(val)) return 0;
    return Math.round(val * 100) / 100;
  }

  function clamp(val, min, max) {
    if (!Number.isFinite(val)) return min;
    return val < min ? min : (val > max ? max : val);
  }

  function normalizeConcept(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function getParagraphText(p) {
    if (!p) return '';
    if (Array.isArray(p.lines) && p.lines.length > 0) {
      var parts = [];
      for (var i = 0; i < p.lines.length; i++) {
        var ln = p.lines[i];
        if (!ln) continue;
        var txt = typeof ln === 'string' ? ln : (ln.text || '');
        if (txt) parts.push(txt);
      }
      return parts.join(' ');
    }
    return '';
  }

  function getSortedParagraphs(bookGraph) {
    if (!bookGraph || !Array.isArray(bookGraph.paragraphs)) return [];
    var arr = bookGraph.paragraphs.slice();
    arr.sort(function (a, b) {
      var ai = typeof a.docx_idx === 'number' ? a.docx_idx : 0;
      var bi = typeof b.docx_idx === 'number' ? b.docx_idx : 0;
      return ai - bi;
    });
    return arr;
  }

  function getWordCount(p, text) {
    if (typeof p.word_count === 'number' && Number.isFinite(p.word_count) && p.word_count >= 0) {
      return p.word_count;
    }
    if (!text) return 0;
    var m = text.match(TOKEN_RE);
    return m ? m.length : 0;
  }

  /**
   * 1. computeDominoPhysics(bookGraph)
   * Builds directed downstream dependency graph (u -> v means deleting u breaks/impacts v)
   * from bookGraph.edges + p.depends_on + p.sets_up + concept intro -> ref chains.
   * Uses stamped Int32Array BFS for fast O(N*(V+E)) worst-case / sub-100ms typical runtime.
   */
  function computeDominoPhysics(bookGraph) {
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var paras = getSortedParagraphs(bookGraph);
    var n = paras.length;

    if (n === 0) {
      var emptySummary = {
        totalNodes: 0,
        totalDirectedEdges: 0,
        totalEdges: 0,
        edgeSources: {
          edgesDependsOn: 0,
          edgesForeshadows: 0,
          paraDependsOn: 0,
          paraSetsUp: 0,
          conceptChains: 0
        },
        pillarCount: 0,
        pillarThreshold: 0,
        deadWoodCount: 0,
        avgCascade: 0,
        maxCascade: 0,
        elapsedMs: 0
      };
      var emptyResult = {
        nodes: {},
        byId: {},
        nodeList: [],
        topPillars: [],
        pillars: [],
        deadWoodIds: [],
        deadWood: [],
        summary: emptySummary,
        stats: emptySummary
      };
      _cachedDomino = {
        paras: [],
        idxById: new Map(),
        adj: [],
        inDegree: new Int32Array(0),
        result: emptyResult
      };
      return emptyResult;
    }

    var idxById = new Map();
    for (var i = 0; i < n; i++) {
      idxById.set(paras[i].p_id, i);
    }

    // Use Set per node to deduplicate directed edges cleanly
    var adjSets = new Array(n);
    for (var s = 0; s < n; s++) {
      adjSets[s] = new Set();
    }

    var edgeSources = {
      edgesDependsOn: 0,
      edgesForeshadows: 0,
      paraDependsOn: 0,
      paraSetsUp: 0,
      conceptChains: 0
    };

    function addEdge(fromIdx, toIdx, bucket) {
      if (fromIdx === undefined || toIdx === undefined) return;
      if (fromIdx === toIdx) return;
      if (!adjSets[fromIdx].has(toIdx)) {
        adjSets[fromIdx].add(toIdx);
        if (bucket) edgeSources[bucket]++;
      }
    }

    // (a) bookGraph.edges
    var edges = Array.isArray(bookGraph.edges) ? bookGraph.edges : [];
    for (var e = 0; e < edges.length; e++) {
      var edge = edges[e];
      if (!edge) continue;
      var srcIdx = idxById.get(edge.source);
      var tgtIdx = idxById.get(edge.target);
      if (srcIdx === undefined || tgtIdx === undefined) continue;
      if (edge.type === 'foreshadows') {
        // source foreshadows target => deleting source removes setup for target
        addEdge(srcIdx, tgtIdx, 'edgesForeshadows');
      } else {
        // source depends_on target => deleting target breaks source
        addEdge(tgtIdx, srcIdx, 'edgesDependsOn');
      }
    }

    // (b) p.depends_on and p.sets_up
    for (var pIdx = 0; pIdx < n; pIdx++) {
      var p = paras[pIdx];
      if (Array.isArray(p.depends_on)) {
        for (var d = 0; d < p.depends_on.length; d++) {
          var depIdx = idxById.get(p.depends_on[d]);
          addEdge(depIdx, pIdx, 'paraDependsOn');
        }
      }
      if (Array.isArray(p.sets_up)) {
        for (var u = 0; u < p.sets_up.length; u++) {
          var setIdx = idxById.get(p.sets_up[u]);
          addEdge(pIdx, setIdx, 'paraSetsUp');
        }
      }
    }

    // (c) Concept introduction -> reference chains (earliest introduction chronologically)
    var firstIntroIdx = new Map();
    for (var ci = 0; ci < n; ci++) {
      var intros = paras[ci].concepts_introduced;
      if (!Array.isArray(intros)) continue;
      for (var c = 0; c < intros.length; c++) {
        var key = normalizeConcept(intros[c]);
        if (key && !firstIntroIdx.has(key)) {
          firstIntroIdx.set(key, ci);
        }
      }
    }

    for (var cr = 0; cr < n; cr++) {
      var refs = paras[cr].concepts_referenced;
      if (!Array.isArray(refs)) continue;
      for (var r = 0; r < refs.length; r++) {
        var refKey = normalizeConcept(refs[r]);
        if (!refKey) continue;
        var introIdx = firstIntroIdx.get(refKey);
        if (introIdx !== undefined && introIdx !== cr && introIdx < cr) {
          addEdge(introIdx, cr, 'conceptChains');
        }
      }
    }

    // Flatten adjacency sets to arrays & compute inDegree
    var adj = new Array(n);
    var inDegree = new Int32Array(n);
    var totalDirectedEdges = 0;
    for (var a = 0; a < n; a++) {
      var arr = Array.from(adjSets[a]);
      adj[a] = arr;
      totalDirectedEdges += arr.length;
      for (var k = 0; k < arr.length; k++) {
        inDegree[arr[k]]++;
      }
    }

    // Stamped Int32Array BFS for every node
    var visitedStamp = new Int32Array(n);
    var queue = new Int32Array(n);
    var stamp = 0;

    var nodeList = new Array(n);
    var nodes = {};
    var cascadeCounts = new Int32Array(n);
    var totalCascadeSum = 0;
    var maxCascade = 0;

    for (var start = 0; start < n; start++) {
      stamp++;
      visitedStamp[start] = stamp;
      var head = 0;
      var tail = 0;
      var directNeighbors = adj[start];
      var cascadeIds = [];

      for (var j = 0; j < directNeighbors.length; j++) {
        var nb = directNeighbors[j];
        if (visitedStamp[nb] !== stamp) {
          visitedStamp[nb] = stamp;
          queue[tail++] = nb;
          if (cascadeIds.length < 40) cascadeIds.push(paras[nb].p_id);
        }
      }

      while (head < tail) {
        var cur = queue[head++];
        var curAdj = adj[cur];
        for (var m = 0; m < curAdj.length; m++) {
          var nxt = curAdj[m];
          if (visitedStamp[nxt] !== stamp) {
            visitedStamp[nxt] = stamp;
            queue[tail++] = nxt;
            if (cascadeIds.length < 40) cascadeIds.push(paras[nxt].p_id);
          }
        }
      }

      var cascadeCount = tail;
      cascadeCounts[start] = cascadeCount;
      totalCascadeSum += cascadeCount;
      if (cascadeCount > maxCascade) maxCascade = cascadeCount;

      var para = paras[start];
      var nodeObj = {
        p_id: para.p_id,
        docx_idx: para.docx_idx,
        section: para.section || '',
        section_title: para.section_title || '',
        role: para.role || '',
        is_heading: Boolean(para.is_heading),
        voice_protected: Boolean(para.voice_protected),
        word_count: typeof para.word_count === 'number' ? para.word_count : 0,
        inDegree: inDegree[start],
        directDependents: directNeighbors.length,
        cascadeCount: cascadeCount,
        cascadeIds: cascadeIds,
        isPillar: false,
        isDeadWood: (cascadeCount === 0 && inDegree[start] === 0)
      };

      nodeList[start] = nodeObj;
      nodes[para.p_id] = nodeObj;
    }

    // Determine pillar threshold: top 8% among nodes with cascadeCount > 0 (min threshold 1)
    var positiveCascades = [];
    for (var pc = 0; pc < n; pc++) {
      if (cascadeCounts[pc] > 0) positiveCascades.push(cascadeCounts[pc]);
    }
    positiveCascades.sort(function (x, y) { return y - x; });
    var pillarThreshold = 1;
    if (positiveCascades.length > 0) {
      var cutoffIdx = Math.max(0, Math.min(positiveCascades.length - 1, Math.floor(positiveCascades.length * 0.08)));
      pillarThreshold = Math.max(1, positiveCascades[cutoffIdx]);
    }

    var topPillars = [];
    var deadWoodIds = [];
    for (var q = 0; q < n; q++) {
      var nd = nodeList[q];
      if (nd.cascadeCount >= pillarThreshold && nd.cascadeCount > 0) {
        nd.isPillar = true;
        topPillars.push(nd);
      }
      if (nd.isDeadWood) {
        deadWoodIds.push(nd.p_id);
      }
    }

    topPillars.sort(function (a, b) {
      if (b.cascadeCount !== a.cascadeCount) return b.cascadeCount - a.cascadeCount;
      return b.directDependents - a.directDependents;
    });

    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var summary = {
      totalNodes: n,
      totalDirectedEdges: totalDirectedEdges,
      totalEdges: totalDirectedEdges,
      edgeSources: edgeSources,
      pillarCount: topPillars.length,
      pillarThreshold: pillarThreshold,
      deadWoodCount: deadWoodIds.length,
      avgCascade: round2(totalCascadeSum / n),
      maxCascade: maxCascade,
      elapsedMs: round2(t1 - t0)
    };
    var result = {
      nodes: nodes,
      byId: nodes,
      nodeList: nodeList,
      topPillars: topPillars,
      pillars: topPillars,
      deadWoodIds: deadWoodIds,
      deadWood: deadWoodIds,
      summary: summary,
      stats: summary
    };

    _cachedDomino = {
      paras: paras,
      idxById: idxById,
      adj: adj,
      inDegree: inDegree,
      result: result
    };

    return result;
  }

  /**
   * simulateDelete(p_id, optionalBookGraph)
   * Simulates deleting paragraph p_id and traces BFS cascade impact.
   */
  function simulateDelete(p_id, optionalBookGraph) {
    if (optionalBookGraph) {
      computeDominoPhysics(optionalBookGraph);
    }
    if (!_cachedDomino) {
      return {
        target: p_id,
        found: false,
        directBroken: 0,
        totalCascade: 0,
        affectedSections: [],
        affectedSectionCounts: {},
        brokenParas: []
      };
    }

    var paras = _cachedDomino.paras;
    var idxById = _cachedDomino.idxById;
    var adj = _cachedDomino.adj;
    var start = idxById.get(p_id);

    if (start === undefined) {
      return {
        target: p_id,
        found: false,
        directBroken: 0,
        totalCascade: 0,
        affectedSections: [],
        affectedSectionCounts: {},
        brokenParas: []
      };
    }

    var n = paras.length;
    var visited = new Uint8Array(n);
    var depth = new Int32Array(n);
    var queue = new Int32Array(n);
    visited[start] = 1;
    depth[start] = 0;

    var head = 0;
    var tail = 0;
    var directList = adj[start];
    for (var i = 0; i < directList.length; i++) {
      var nb = directList[i];
      if (!visited[nb]) {
        visited[nb] = 1;
        depth[nb] = 1;
        queue[tail++] = nb;
      }
    }

    while (head < tail) {
      var cur = queue[head++];
      var curDepth = depth[cur];
      var nxtList = adj[cur];
      for (var j = 0; j < nxtList.length; j++) {
        var nxt = nxtList[j];
        if (!visited[nxt]) {
          visited[nxt] = 1;
          depth[nxt] = curDepth + 1;
          queue[tail++] = nxt;
        }
      }
    }

    var sectionCounts = {};
    var brokenParas = new Array(tail);
    for (var k = 0; k < tail; k++) {
      var bIdx = queue[k];
      var bp = paras[bIdx];
      var sec = bp.section || 'UNKNOWN';
      sectionCounts[sec] = (sectionCounts[sec] || 0) + 1;
      var text = getParagraphText(bp);
      brokenParas[k] = {
        p_id: bp.p_id,
        docx_idx: bp.docx_idx,
        section: sec,
        role: bp.role || '',
        is_heading: Boolean(bp.is_heading),
        voice_protected: Boolean(bp.voice_protected),
        depth: depth[bIdx],
        snippet: text.length > 140 ? text.slice(0, 140) + '…' : text
      };
    }

    var affectedSections = Object.keys(sectionCounts).sort(function (a, b) {
      return sectionCounts[b] - sectionCounts[a];
    });

    var targetPara = paras[start];
    return {
      target: p_id,
      found: true,
      targetSection: targetPara.section || '',
      targetRole: targetPara.role || '',
      directBroken: directList.length,
      totalCascade: tail,
      affectedSections: affectedSections,
      affectedSectionCounts: sectionCounts,
      brokenParas: brokenParas
    };
  }

  /**
   * 2. computeInformationCurve(bookGraph)
   * Chronological Shannon entropy, cumulative novelty rate, 3-gram uniqueness ratio,
   * composite infoGain (0-100), Zero-Info Plateaus, and Info Supernovas.
   */
  function computeInformationCurve(bookGraph) {
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var paras = getSortedParagraphs(bookGraph);

    var seenFreq = new Map();
    var seenConcepts = new Set();
    var points = [];
    var infoGainSum = 0;
    var noveltySum = 0;
    var entropySum = 0;
    var compressionSum = 0;

    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      if (p.is_heading) continue;

      var text = getParagraphText(p);
      var tokens = text ? (text.toLowerCase().match(TOKEN_RE) || []) : [];
      var wc = getWordCount(p, text);

      // (1) Content-word novelty rate (>3 chars, non-stopword, first-time or rare so far)
      var contentCount = 0;
      var novelScore = 0;
      var freq = new Map();

      for (var t = 0; t < tokens.length; t++) {
        var tok = tokens[t];
        freq.set(tok, (freq.get(tok) || 0) + 1);
        if (tok.length > 3 && !STOPWORDS.has(tok)) {
          contentCount++;
          var priorCount = seenFreq.get(tok) || 0;
          if (priorCount === 0) {
            novelScore += 1.0;
          } else if (priorCount === 1) {
            novelScore += 0.5;
          }
        }
      }

      var noveltyRate = contentCount > 0 ? clamp((novelScore / contentCount) * 100, 0, 100) : 0;

      // (2) Word-distribution Shannon entropy H = -sum(p * log2(p))
      var entropy = 0;
      var totalTokens = tokens.length;
      if (totalTokens > 0) {
        freq.forEach(function (cnt) {
          var prob = cnt / totalTokens;
          if (prob > 0) entropy -= prob * Math.log2(prob);
        });
      }

      // (3) 3-gram uniqueness ratio (unique 3-grams / total 3-grams)
      var compressionRatio = 0;
      if (totalTokens >= 3) {
        var totalTrigrams = totalTokens - 2;
        var trigramSet = new Set();
        for (var g = 0; g < totalTrigrams; g++) {
          trigramSet.add(tokens[g] + '\u0001' + tokens[g + 1] + '\u0001' + tokens[g + 2]);
        }
        compressionRatio = trigramSet.size / totalTrigrams;
      } else if (totalTokens > 0) {
        compressionRatio = 1;
      }

      // (4) New concepts introduced in this paragraph
      var newConcepts = [];
      if (Array.isArray(p.concepts_introduced)) {
        for (var ci = 0; ci < p.concepts_introduced.length; ci++) {
          var rawC = p.concepts_introduced[ci];
          var normC = normalizeConcept(rawC);
          if (normC && !seenConcepts.has(normC)) {
            seenConcepts.add(normC);
            newConcepts.push(rawC);
          }
        }
      }

      // (5) Composite Info Gain (0-100), calibrated for book-length prose dynamic range
      var noveltyNorm = clamp((noveltyRate / 65) * 100, 0, 100);
      var entropyNorm = clamp(((entropy - 3.5) / 3.5) * 100, 0, 100);
      var conceptBonus = clamp(newConcepts.length * 22, 0, 100);
      var repPenalty = clamp((1 - compressionRatio) * 400, 0, 40);
      var infoGain = clamp(
        noveltyNorm * 0.50 +
        entropyNorm * 0.25 +
        conceptBonus * 0.25 -
        repPenalty * 0.25,
        0,
        100
      );

      // Update cumulative seen vocabulary AFTER scoring current paragraph
      freq.forEach(function (cnt, word) {
        seenFreq.set(word, (seenFreq.get(word) || 0) + cnt);
      });

      var pt = {
        p_id: p.p_id,
        docx_idx: p.docx_idx,
        section: p.section || '',
        role: p.role || '',
        voice_protected: Boolean(p.voice_protected),
        word_count: wc,
        token_count: totalTokens,
        noveltyRate: round2(noveltyRate),
        shannonEntropy: round2(entropy),
        compressionRatio: round2(compressionRatio),
        infoGain: round2(infoGain),
        newConcepts: newConcepts,
        newConceptCount: newConcepts.length
      };
      points.push(pt);

      infoGainSum += pt.infoGain;
      noveltySum += pt.noveltyRate;
      entropySum += pt.shannonEntropy;
      compressionSum += pt.compressionRatio;
    }

    // Detect Zero-Info Plateaus: 3+ consecutive prose paras with infoGain < 28, totaling >= 250 words
    var plateaus = [];
    var runStart = -1;
    var runWords = 0;
    var runGainSum = 0;

    function flushPlateau(endIdx) {
      if (runStart < 0) return;
      var count = endIdx - runStart + 1;
      if (count >= 3 && runWords >= 250) {
        var pIds = [];
        var secSet = new Set();
        for (var r = runStart; r <= endIdx; r++) {
          pIds.push(points[r].p_id);
          if (points[r].section) secSet.add(points[r].section);
        }
        var secsArr = Array.from(secSet);
        plateaus.push({
          start_p_id: points[runStart].p_id,
          end_p_id: points[endIdx].p_id,
          start: points[runStart].p_id,
          end: points[endIdx].p_id,
          start_idx: points[runStart].docx_idx,
          end_idx: points[endIdx].docx_idx,
          sections: secsArr,
          section: secsArr[0] || '',
          paragraphCount: count,
          length: count,
          totalWords: runWords,
          words: runWords,
          avgInfoGain: round2(runGainSum / count),
          p_ids: pIds
        });
      }
      runStart = -1;
      runWords = 0;
      runGainSum = 0;
    }

    for (var k = 0; k < points.length; k++) {
      var cur = points[k];
      if (cur.infoGain < 28) {
        if (runStart < 0) runStart = k;
        runWords += cur.word_count;
        runGainSum += cur.infoGain;
      } else {
        flushPlateau(k - 1);
      }
    }
    flushPlateau(points.length - 1);

    plateaus.sort(function (a, b) {
      return b.totalWords - a.totalWords;
    });

    // Detect Info Supernovas: infoGain >= 82 AND >= 3 new concepts introduced at once
    var supernovas = [];
    for (var sv = 0; sv < points.length; sv++) {
      var sp = points[sv];
      if (sp.infoGain >= 82 && sp.newConceptCount >= 3) {
        supernovas.push({
          p_id: sp.p_id,
          docx_idx: sp.docx_idx,
          section: sp.section,
          role: sp.role,
          word_count: sp.word_count,
          infoGain: sp.infoGain,
          noveltyRate: sp.noveltyRate,
          shannonEntropy: sp.shannonEntropy,
          compressionRatio: sp.compressionRatio,
          newConcepts: sp.newConcepts,
          newConceptCount: sp.newConceptCount
        });
      }
    }
    supernovas.sort(function (a, b) {
      if (b.infoGain !== a.infoGain) return b.infoGain - a.infoGain;
      return b.newConceptCount - a.newConceptCount;
    });

    var count = points.length;
    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var avgEntropyVal = count > 0 ? round2(entropySum / count) : 0;
    var summary = {
      proseParagraphs: count,
      uniqueVocabSize: seenFreq.size,
      uniqueConceptsSeen: seenConcepts.size,
      avgInfoGain: count > 0 ? round2(infoGainSum / count) : 0,
      avgNoveltyRate: count > 0 ? round2(noveltySum / count) : 0,
      avgShannonEntropy: avgEntropyVal,
      avgEntropy: avgEntropyVal,
      avgCompressionRatio: count > 0 ? round2(compressionSum / count) : 0,
      plateauCount: plateaus.length,
      plateauWordsTotal: plateaus.reduce(function (acc, pl) { return acc + pl.totalWords; }, 0),
      supernovaCount: supernovas.length,
      elapsedMs: round2(t1 - t0)
    };
    return {
      points: points,
      series: points,
      plateaus: plateaus,
      supernovas: supernovas,
      summary: summary,
      stats: summary
    };
  }

  /**
   * 3. computeForgettingGaps(bookGraph)
   * Ebbinghaus reader memory-decay radar.
   * Tracks cumulative wordPos across all paragraphs for every concept in
   * concepts_introduced / concepts_referenced.
   * Flags re-invocations after deltaWords >= 10000 with R = round(100 * exp(-deltaWords / (12000 * sqrt(mentionCount)))) < 38.
   */
  function computeForgettingGaps(bookGraph) {
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var paras = getSortedParagraphs(bookGraph);

    var tracker = new Map(); // normKey -> { name, lastWordPos, lastPId, lastSection, mentionCount }
    var gaps = [];
    var allLongGapsCount = 0;
    var wordPos = 0;

    for (var i = 0; i < paras.length; i++) {
      var p = paras[i];
      var paraWords = (typeof p.word_count === 'number' && Number.isFinite(p.word_count) && p.word_count >= 0)
        ? p.word_count
        : 0;

      // Deduplicate concepts mentioned within the same paragraph
      var mentionedInPara = new Map();
      if (Array.isArray(p.concepts_introduced)) {
        for (var ci = 0; ci < p.concepts_introduced.length; ci++) {
          var rawI = p.concepts_introduced[ci];
          var kI = normalizeConcept(rawI);
          if (kI && !mentionedInPara.has(kI)) mentionedInPara.set(kI, rawI.trim());
        }
      }
      if (Array.isArray(p.concepts_referenced)) {
        for (var cr = 0; cr < p.concepts_referenced.length; cr++) {
          var rawR = p.concepts_referenced[cr];
          var kR = normalizeConcept(rawR);
          if (kR && !mentionedInPara.has(kR)) mentionedInPara.set(kR, rawR.trim());
        }
      }

      mentionedInPara.forEach(function (displayName, key) {
        var rec = tracker.get(key);
        if (!rec) {
          tracker.set(key, {
            name: displayName,
            firstWordPos: wordPos,
            firstPId: p.p_id,
            lastWordPos: wordPos,
            lastPId: p.p_id,
            lastSection: p.section || '',
            mentionCount: 1
          });
          return;
        }

        var deltaWords = wordPos - rec.lastWordPos;
        if (deltaWords >= 10000) {
          allLongGapsCount++;
          var retention = Math.round(100 * Math.exp(-deltaWords / (12000 * Math.sqrt(rec.mentionCount))));
          if (retention < 38) {
            gaps.push({
              concept: rec.name,
              retention: retention,
              deltaWords: deltaWords,
              gapWords: deltaWords,
              wordsGap: deltaWords,
              mentionCount: rec.mentionCount,
              prev_p_id: rec.lastPId,
              fromPara: rec.lastPId,
              fromPid: rec.lastPId,
              prev_section: rec.lastSection,
              prev_word_pos: rec.lastWordPos,
              p_id: p.p_id,
              toPara: p.p_id,
              toPid: p.p_id,
              section: p.section || '',
              docx_idx: p.docx_idx,
              word_pos: wordPos
            });
          }
        }

        rec.lastWordPos = wordPos;
        rec.lastPId = p.p_id;
        rec.lastSection = p.section || '';
        rec.mentionCount += 1;
      });

      wordPos += paraWords;
    }

    gaps.sort(function (a, b) {
      if (a.retention !== b.retention) return a.retention - b.retention;
      return b.deltaWords - a.deltaWords;
    });

    var uniqueFlaggedConcepts = new Set();
    for (var g = 0; g < gaps.length; g++) {
      uniqueFlaggedConcepts.add(normalizeConcept(gaps[g].concept));
    }

    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var summary = {
      totalWordsTracked: wordPos,
      uniqueConceptsTracked: tracker.size,
      longGapsEvaluated: allLongGapsCount,
      flaggedGapCount: gaps.length,
      uniqueFlaggedConcepts: uniqueFlaggedConcepts.size,
      thresholdWords: 10000,
      minRetention: gaps.length > 0 ? gaps[0].retention : 100,
      maxGapWords: gaps.length > 0
        ? gaps.reduce(function (m, x) { return x.deltaWords > m ? x.deltaWords : m; }, 0)
        : 0,
      elapsedMs: round2(t1 - t0)
    };
    return {
      gaps: gaps,
      summary: summary,
      stats: summary
    };
  }

  /**
   * runAll(bookGraph)
   * Convenience runner executing all 3 engines in one pass and reporting total ms.
   */
  function runAll(bookGraph) {
    var t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    var domino = computeDominoPhysics(bookGraph);
    var infoCurve = computeInformationCurve(bookGraph);
    var forgetting = computeForgettingGaps(bookGraph);
    var t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return {
      domino: domino,
      infoCurve: infoCurve,
      forgetting: forgetting,
      totalElapsedMs: round2(t1 - t0)
    };
  }

  var api = {
    VERSION: VERSION,
    computeDominoPhysics: computeDominoPhysics,
    simulateDelete: simulateDelete,
    computeInformationCurve: computeInformationCurve,
    computeForgettingGaps: computeForgettingGaps,
    runAll: runAll
  };

  if (typeof root !== 'undefined' && root) {
    root.AlienGraphPhysics = api;
  }
  if (typeof window !== 'undefined' && window) {
    window.AlienGraphPhysics = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
