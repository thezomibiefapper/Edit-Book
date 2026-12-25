#!/usr/bin/env python3
"""
deepen_graph_edges.py

Deepens data/book_graph.json with 4 ultra-high-signal connection layers mined
directly from repo-native editorial intelligence WITHOUT mutating a single
character of manuscript prose or any non-graph paragraph metadata:

  1. Explicit editorial cross-references from data/para_intel_1288.json
     (blunt_verdict & surgical_action P\\d{4} citations & short ranges).
  2. Dialectic contrast & tension edges from
     data/master_lexicon_v2.json['semantic_enrichment']['contrasts_with']
     (all 33 axes) plus the 7 intentional_non_merges contrast pairs.
  3. Thinker-lineage bridges from data/10_reader_companion_and_index.json
     (multi-chapter thinkers, substantive mentions wc>=20 linked back to
     primary substantive anchor, max 5 new edges per thinker).
  4. High-value near-duplicate concept twin links
     (semantic_enrichment['near_duplicate_merges']) and high-confidence
     cross-chapter orphan rescue for remaining zero-degree substantive
     paragraphs (wc>=25, max 1 edge per orphan).

Hard invariant:
  SHA-256 over every paragraph's:
      lines[].line_id + "\\x00" + lines[].text + "\\n"
  MUST equal 58261a8d6b9e1973d7bc49712326a735d7a657221e3a6771f7cbf0eb7fc4db78
  both BEFORE and AFTER writing book_graph.json.

Allowed mutations ONLY:
  - book_graph["edges"]
  - book_graph["stats"]
  - Per paragraph in book_graph["paragraphs"]:
      in_degree, out_degree, depends_on, sets_up, composite_score
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"
BOOK_GRAPH_PATH = DATA_DIR / "book_graph.json"
PARA_INTEL_PATH = DATA_DIR / "para_intel_1288.json"
COMPANION_PATH = DATA_DIR / "10_reader_companion_and_index.json"
LEXICON_PATH = DATA_DIR / "master_lexicon_v2.json"

EXPECTED_PROSE_SHA256 = (
    "58261a8d6b9e1973d7bc49712326a735d7a657221e3a6771f7cbf0eb7fc4db78"
)

ALLOWED_PARA_MUTATIONS = frozenset(
    {"in_degree", "out_degree", "depends_on", "sets_up", "composite_score"}
)

MAX_THINKER_EDGES = 5
MAX_ORPHAN_RESCUE_EDGES_PER_ORPHAN = 1
MAX_CONCEPT_DF_FOR_RESCUE = 60

# Stopwords for distinctive rare-token orphan rescue (no generic filler)
STOPWORDS = frozenset({
    "about", "above", "across", "after", "again", "against", "almost", "alone",
    "along", "already", "also", "although", "always", "among", "another",
    "answer", "anything", "anyone", "around", "because", "become", "becomes",
    "becoming", "before", "behind", "being", "believe", "below", "between",
    "better", "beyond", "both", "bring", "cannot", "carry", "cases", "cause",
    "certain", "change", "clear", "clearly", "close", "comes", "coming",
    "common", "completely", "could", "course", "create", "different", "doesnt",
    "doing", "done", "during", "either", "enough", "entire", "entirely",
    "especially", "even", "every", "everyone", "everything", "exactly",
    "example", "except", "exist", "exists", "feels", "feeling", "first",
    "found", "from", "further", "getting", "given", "gives", "going", "great",
    "ground", "happen", "happens", "having", "hence", "here", "herself",
    "himself", "however", "human", "ideas", "important", "inside", "instead",
    "into", "itself", "just", "keep", "keeps", "kind", "know", "known", "knows",
    "large", "later", "least", "leave", "less", "level", "life", "like", "likely",
    "little", "live", "lives", "living", "long", "longer", "look", "looking",
    "looks", "made", "make", "makes", "making", "many", "matter", "maybe",
    "mean", "meaning", "means", "meant", "might", "moment", "more", "most",
    "mostly", "much", "must", "myself", "name", "need", "needs", "neither",
    "never", "next", "nothing", "notice", "number", "often", "once", "only",
    "onto", "open", "other", "others", "otherwise", "ourselves", "outside",
    "over", "parts", "people", "perhaps", "person", "place", "point", "possible",
    "power", "pretty", "probably", "problem", "problems", "question", "questions",
    "quite", "rather", "reach", "read", "reading", "real", "really", "reason",
    "reasons", "right", "same", "saying", "says", "second", "seem", "seems",
    "seen", "self", "sense", "several", "shall", "should", "show", "shows",
    "side", "simple", "simply", "since", "single", "small", "some", "somehow",
    "someone", "something", "sometimes", "somewhere", "sounds", "start", "state",
    "still", "stop", "story", "strong", "stuff", "such", "sure", "system",
    "take", "taken", "takes", "taking", "talk", "talking", "tell", "tells",
    "terms", "than", "that", "their", "them", "themselves", "then", "there",
    "therefore", "these", "they", "thing", "things", "think", "thinking",
    "thinks", "this", "those", "though", "thought", "thoughts", "three",
    "through", "thus", "time", "times", "today", "together", "told", "toward",
    "towards", "true", "turn", "turns", "under", "understand", "unless", "until",
    "upon", "used", "using", "usually", "version", "very", "want", "wants",
    "well", "went", "were", "what", "whatever", "when", "where", "whether",
    "which", "while", "whole", "whom", "whose", "will", "with", "within",
    "without", "word", "words", "work", "working", "works", "world", "worse",
    "worst", "worth", "would", "wrong", "years", "yourself", "yourselves",
    "youre", "dont", "cant", "wont", "isnt", "arent", "wasnt", "werent",
    "didnt", "havent", "hasnt", "hadnt", "shouldnt", "wouldnt", "couldnt",
    "thats", "theres", "heres", "whats", "whos", "lets", "chapter", "book",
    "part", "section", "argument", "claim", "idea", "ways", "sort", "type",
    "call", "called", "line", "lines", "move", "step", "steps", "hard", "easy",
    "good", "best", "false", "actual", "actually", "basic", "basically",
    "literally", "each", "philosophy", "philosopher", "philosophers",
    "philosophical", "author", "reader", "readers", "introduces", "explains",
    "argues", "critiques", "contrasts", "frames", "notes", "summarizes",
    "presents", "defines", "using", "makes", "shows", "calls", "says",
    "tells", "points", "suggests", "asserts", "claims", "concludes",
    "acknowledges", "admits", "warns", "asks", "gives", "takes", "turns",
    "builds", "breaks", "opens", "closes", "ends", "begins", "starts",
    "offers", "treats", "holds", "keeps", "follows", "leads", "moves",
    "drops", "draws", "sets", "puts", "gets", "goes", "come", "coming",
    "early", "later", "first", "second", "third", "final", "whole", "total",
    "direct", "directly", "exact", "exactly", "simple", "plain", "clear",
    "deep", "deeper", "broad", "short", "brief", "quick", "full", "half",
    "front", "back", "side", "inside", "outside", "above", "below", "beyond",
    "against", "toward", "between", "through", "across", "during", "before",
    "after", "since", "until", "while", "where", "whether", "though",
    "because", "instead", "rather", "almost", "enough", "around", "along",
})

# Generic single-word terms too noisy for concept-tag orphan rescue
GENERIC_CONCEPT_TAGS = frozenset({
    "ego", "self", "mind", "body", "soul", "god", "evil", "good", "truth",
    "faith", "doubt", "logic", "will", "time", "hope", "love", "pain", "fear",
    "loss", "cost", "risk", "free", "real", "myth", "sign", "rule", "mode",
    "debt", "form", "fact", "idea", "word", "name", "work", "life", "play",
    "trap", "loop", "goal", "move", "test", "copy", "game", "void", "lack",
    "other", "order", "power", "drive", "habit", "value", "sense", "world",
    "human", "moral", "death", "birth", "sleep", "dream", "story", "frame",
    "model", "layer", "scope", "scale", "shift", "noise", "trust", "blame",
    "shame", "guilt", "anger", "grief", "pride", "reason", "belief", "choice",
    "action", "nature", "matter", "spirit", "change", "growth", "agency",
    "status", "market", "system", "signal", "philosophy", "meaning", "suffering",
    "reality", "freedom", "identity", "culture", "society", "history", "ethics",
    "morality", "knowledge", "science", "religion", "emotion", "emotions",
    "feeling", "feelings", "happiness", "pleasure", "desire", "control",
    "honesty", "courage", "strength", "weakness", "trauma", "healing",
    "therapy", "anxiety", "depression", "loneliness", "purpose", "success",
    "failure", "discipline", "consistency", "attention", "memory", "language",
    "writing", "reading", "school", "family", "money", "career", "success",
    "india", "indian", "west", "western", "modern", "ancient",
})

PID_RANGE_RE = re.compile(r"\bP(\d{4})\s*[–\-—]\s*P?(\d{4})\b")
PID_SINGLE_RE = re.compile(r"\b(P\d{4})(?:-[0-9a-f]{6})?\b")
TOKEN_RE = re.compile(
    r"[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF][a-zA-Z\u00C0-\u024F\u1E00-\u1EFF\-']{3,}"
)
CALLBACK_CUE_RE = re.compile(
    r"\b(full circle|callback|calls back|ties back|sync back|echoes?|brings .* back|revisits?)\b",
    re.IGNORECASE,
)


def compute_prose_sha256(paragraphs: List[dict]) -> str:
    """Exact SHA-256 over every paragraph's lines[].line_id + '\\x00' + lines[].text + '\\n'."""
    h = hashlib.sha256()
    for p in paragraphs:
        for ln in p.get("lines", []):
            h.update(
                (str(ln.get("line_id", "")) + "\x00" + str(ln.get("text", "")) + "\n").encode(
                    "utf-8"
                )
            )
    return h.hexdigest()


def snapshot_non_graph_fields(paragraphs: List[dict]) -> Dict[str, dict]:
    return {
        p["p_id"]: {
            k: copy.deepcopy(v)
            for k, v in p.items()
            if k not in ALLOWED_PARA_MUTATIONS
        }
        for p in paragraphs
    }


def is_heading_node(p: dict) -> bool:
    return bool(p.get("is_heading")) or p.get("role") == "heading"


def is_stub_node(p: dict) -> bool:
    return int(p.get("word_count", 0)) <= 5


def is_copyright_boilerplate(p: dict) -> bool:
    txt = (para_text(p) + " " + str(p.get("summary", ""))).lower()
    return (
        p.get("section") == "AN"
        and any(
            kw in txt
            for kw in (
                "all rights reserved",
                "copyright permissions",
                "reproduction restriction",
                "no part of this publication",
                "may be reproduced, distributed",
            )
        )
    )


def para_text(p: dict) -> str:
    return " ".join(str(ln.get("text", "")) for ln in p.get("lines", []))


def compute_degree_stats(paragraphs: List[dict], edges: List[dict]) -> dict:
    in_deg = Counter()
    out_deg = Counter()
    for e in edges:
        out_deg[e["source"]] += 1
        in_deg[e["target"]] += 1
    deg0_all = 0
    deg0_subst_wc12 = 0
    deg0_subst_wc25 = 0
    for p in paragraphs:
        pid = p["p_id"]
        if in_deg[pid] + out_deg[pid] == 0:
            deg0_all += 1
            if not is_heading_node(p):
                wc = int(p.get("word_count", 0))
                if wc >= 12:
                    deg0_subst_wc12 += 1
                if wc >= 25:
                    deg0_subst_wc25 += 1
    return {
        "total_edges": len(edges),
        "depends_on_edges": sum(
            1 for e in edges if e.get("type", "depends_on") == "depends_on"
        ),
        "foreshadows_edges": sum(
            1 for e in edges if e.get("type") == "foreshadows"
        ),
        "zero_degree_paragraphs": deg0_all,
        "zero_degree_substantive_wc12": deg0_subst_wc12,
        "zero_degree_substantive_wc25": deg0_subst_wc25,
        "in_deg": in_deg,
        "out_deg": out_deg,
    }


def extract_referenced_pids(text: str, p_by_prefix: Dict[str, str]) -> Set[str]:
    """Extract single P#### citations and small ranges (e.g., P0897–P0899)."""
    found: Set[str] = set()
    # Expand short ranges (<= 4 paragraphs apart)
    for m in PID_RANGE_RE.finditer(text):
        start_num = int(m.group(1))
        end_num = int(m.group(2))
        if start_num <= end_num and (end_num - start_num) <= 4:
            for num in range(start_num, end_num + 1):
                pref = f"P{num:04d}"
                if pref in p_by_prefix:
                    found.add(p_by_prefix[pref])
    for m in PID_SINGLE_RE.finditer(text):
        pref = m.group(1)
        if pref in p_by_prefix:
            found.add(p_by_prefix[pref])
    return found


def trim_note(text: str, limit: int = 160) -> str:
    clean = " ".join(text.split())
    if len(clean) <= limit:
        return clean
    return clean[: limit - 1].rstrip() + "…"


def main() -> None:
    # Load all sources
    with BOOK_GRAPH_PATH.open("r", encoding="utf-8") as f:
        bg = json.load(f)
    with PARA_INTEL_PATH.open("r", encoding="utf-8") as f:
        para_intel = json.load(f)
    with COMPANION_PATH.open("r", encoding="utf-8") as f:
        companion = json.load(f)
    with LEXICON_PATH.open("r", encoding="utf-8") as f:
        lexicon = json.load(f)

    paragraphs: List[dict] = bg["paragraphs"]
    existing_edges: List[dict] = bg["edges"]
    p_by_id: Dict[str, dict] = {p["p_id"]: p for p in paragraphs}
    p_by_prefix: Dict[str, str] = {p["p_id"].split("-")[0]: p["p_id"] for p in paragraphs}
    p_order: Dict[str, int] = {
        p["p_id"]: int(p.get("docx_idx", i)) for i, p in enumerate(paragraphs)
    }

    # --- HARD INTEGRITY CHECK (BEFORE) ---
    prose_sha_before = compute_prose_sha256(paragraphs)
    assert prose_sha_before == EXPECTED_PROSE_SHA256, (
        f"BEFORE PROSE_SHA256 mismatch! expected={EXPECTED_PROSE_SHA256} got={prose_sha_before}"
    )
    non_graph_snap_before = snapshot_non_graph_fields(paragraphs)
    top_keys_before = {
        k: copy.deepcopy(v)
        for k, v in bg.items()
        if k not in {"edges", "stats", "paragraphs"}
    }
    stats_before = compute_degree_stats(paragraphs, existing_edges)

    print(f"BEFORE PROSE_SHA256 VERIFIED: {prose_sha_before}")
    print(
        f"BEFORE: edges={stats_before['total_edges']} "
        f"(depends_on={stats_before['depends_on_edges']}, foreshadows={stats_before['foreshadows_edges']}), "
        f"zero_deg_all={stats_before['zero_degree_paragraphs']}, "
        f"zero_deg_wc12={stats_before['zero_degree_substantive_wc12']}, "
        f"zero_deg_wc25={stats_before['zero_degree_substantive_wc25']}"
    )

    # Track already-connected unordered pairs to avoid duplicate/cluttering curves
    connected_pairs: Set[Tuple[str, str]] = set()
    live_deg = Counter()
    in_deg_live = Counter()
    for e in existing_edges:
        s, t = e["source"], e["target"]
        connected_pairs.add((s, t) if s < t else (t, s))
        live_deg[s] += 1
        live_deg[t] += 1
        in_deg_live[t] += 1

    new_edges: List[dict] = []
    added_counts = Counter()
    added_samples: Dict[str, List[dict]] = defaultdict(list)
    skipped_counts = Counter()

    def try_add_edge(
        layer: str,
        src: str,
        tgt: str,
        concept: str,
        etype: str = "depends_on",
        note: str = "",
        min_wc: int = 6,
    ) -> bool:
        if src not in p_by_id or tgt not in p_by_id:
            skipped_counts[f"{layer}:missing_pid"] += 1
            return False
        if src == tgt:
            skipped_counts[f"{layer}:self_loop"] += 1
            return False
        sn, tn = p_by_id[src], p_by_id[tgt]
        if is_heading_node(sn) or is_heading_node(tn):
            skipped_counts[f"{layer}:heading"] += 1
            return False
        if is_stub_node(sn) or is_stub_node(tn):
            skipped_counts[f"{layer}:stub_wc_le_5"] += 1
            return False
        if int(sn.get("word_count", 0)) < min_wc or int(tn.get("word_count", 0)) < min_wc:
            skipped_counts[f"{layer}:below_min_wc"] += 1
            return False
        pair = (src, tgt) if src < tgt else (tgt, src)
        if pair in connected_pairs:
            skipped_counts[f"{layer}:duplicate_pair"] += 1
            return False

        edge_obj = {
            "source": src,
            "target": tgt,
            "concept": concept,
            "type": etype,
        }
        if note:
            edge_obj["note"] = note
        new_edges.append(edge_obj)
        connected_pairs.add(pair)
        live_deg[src] += 1
        live_deg[tgt] += 1
        in_deg_live[tgt] += 1
        added_counts[layer] += 1
        if len(added_samples[layer]) < 8:
            added_samples[layer].append(edge_obj)
        return True

    def order_later_to_earlier(pid_a: str, pid_b: str) -> Tuple[str, str]:
        return (pid_a, pid_b) if p_order[pid_a] >= p_order[pid_b] else (pid_b, pid_a)

    # Build unified lexicon term -> entry lookup
    term_to_entry: Dict[str, dict] = {}
    for entry in lexicon.get("entries", []):
        t = str(entry.get("term", "")).strip()
        if t:
            term_to_entry[t.lower()] = entry
        for alias in entry.get("aliases", []) or []:
            a = str(alias).strip()
            if a:
                term_to_entry.setdefault(a.lower(), entry)
    for entry in bg.get("lexicon", []):
        t = str(entry.get("term", "")).strip()
        if t:
            term_to_entry.setdefault(t.lower(), entry)

    # Pre-index thinkers from companion file
    thinker_index: List[dict] = companion.get("thinker_index", [])
    thinker_by_name_low: Dict[str, dict] = {
        str(t.get("name", "")).strip().lower(): t for t in thinker_index if t.get("name")
    }

    def choose_thinker_anchor(t_rec: dict, min_wc: int = 20) -> Optional[str]:
        """Select the strongest primary substantive anchor paragraph for a thinker."""
        name = str(t_rec.get("name", "")).strip()
        raw_pids = [
            pid
            for pid in dict.fromkeys(t_rec.get("p_ids", []))
            if pid in p_by_id
            and not is_heading_node(p_by_id[pid])
            and int(p_by_id[pid].get("word_count", 0)) >= min_wc
        ]
        if not raw_pids:
            return None

        # Prefer lexicon defining_p_id if it's substantive and non-CHEAT
        lex_entry = term_to_entry.get(name.lower())
        if lex_entry:
            def_pid = lex_entry.get("defining_p_id")
            if (
                def_pid in p_by_id
                and not is_heading_node(p_by_id[def_pid])
                and int(p_by_id[def_pid].get("word_count", 0)) >= min_wc
                and p_by_id[def_pid].get("section") != "CHEAT"
            ):
                return def_pid

        # Prefer non-CHEAT sections, then substantive definitions/arguments, load-bearing rank, earlier doc pos
        non_cheat = [pid for pid in raw_pids if p_by_id[pid].get("section") != "CHEAT"]
        pool = non_cheat if non_cheat else raw_pids

        def anchor_score(pid: str) -> tuple:
            p = p_by_id[pid]
            wc = int(p.get("word_count", 0))
            role_bonus = 1 if p.get("role") in {"definition", "argument", "premise", "synthesis"} else 0
            return (
                1 if wc >= 60 else 0,
                role_bonus,
                float(p.get("load_bearing_rank", 0)),
                in_deg_live[pid],
                min(wc, 300),
                -p_order[pid],
            )

        return max(pool, key=anchor_score)

    # =========================================================================
    # LAYER 1: Explicit Editorial Cross-References from para_intel_1288.json
    # =========================================================================
    # Deduplicate unordered pairs while keeping richest flaw label / note
    editorial_candidates: Dict[Tuple[str, str], dict] = {}
    for citing_pid, rec in sorted(para_intel.items()):
        if citing_pid not in p_by_id:
            continue
        bv = str(rec.get("blunt_verdict", "") or "")
        sa = str(rec.get("surgical_action", "") or "")
        combined_txt = f"{bv} {sa}"
        targets = extract_referenced_pids(combined_txt, p_by_prefix)
        targets.discard(citing_pid)
        if not targets:
            continue

        tags = list(rec.get("flaw_tags", []) or [])
        if "REPEATED_BEAT" in tags:
            label = "Echo: REPEATED_BEAT"
            prio = 3
        elif "VOICE_GOLD" in tags and CALLBACK_CUE_RE.search(combined_txt):
            label = "Callback: VOICE_GOLD"
            prio = 3
        elif "REPEATED_CRINGE" in tags:
            label = "Echo: REPEATED_CRINGE"
            prio = 2
        elif tags:
            # Prefer substantive editorial tag over generic VOICE_GOLD
            non_vg = [t for t in tags if t != "VOICE_GOLD"]
            chosen_tag = non_vg[0] if non_vg else tags[0]
            label = f"Editorial: {chosen_tag}"
            prio = 2 if non_vg else 1
        else:
            label = "Editorial Link"
            prio = 0

        note = f"editorial_ref({citing_pid}): {trim_note(bv or sa, 150)}"
        for tgt_pid in sorted(targets):
            pair = (citing_pid, tgt_pid) if citing_pid < tgt_pid else (tgt_pid, citing_pid)
            prev = editorial_candidates.get(pair)
            if prev is None or prio > prev["prio"]:
                src, tgt = order_later_to_earlier(citing_pid, tgt_pid)
                editorial_candidates[pair] = {
                    "src": src,
                    "tgt": tgt,
                    "concept": label,
                    "note": note,
                    "prio": prio,
                }

    for _, cand in sorted(editorial_candidates.items()):
        try_add_edge(
            layer="layer1_editorial_xref",
            src=cand["src"],
            tgt=cand["tgt"],
            concept=cand["concept"],
            etype="depends_on",
            note=cand["note"],
            min_wc=6,
        )

    # =========================================================================
    # LAYER 2: Dialectic Contrast & Tension Edges (contrasts_with + non_merges)
    # =========================================================================
    se = lexicon.get("semantic_enrichment", {})

    def resolve_term_pid(term: str) -> Optional[str]:
        t_low = term.strip().lower()
        entry = term_to_entry.get(t_low)
        if entry:
            dpid = entry.get("defining_p_id")
            if dpid in p_by_id and not is_heading_node(p_by_id[dpid]) and not is_stub_node(p_by_id[dpid]):
                return dpid
        # Fallback for thinker terms in contrasts_with (e.g., Derek Parfit / Eric Olson)
        t_rec = thinker_by_name_low.get(t_low)
        if t_rec:
            return choose_thinker_anchor(t_rec, min_wc=20)
        return None

    for cw in se.get("contrasts_with", []):
        axis = str(cw.get("axis", "")).strip()
        summary = str(cw.get("summary", "")).strip()
        terms = [str(t).strip() for t in (cw.get("terms", []) or []) if str(t).strip()]
        resolved: List[Tuple[str, str]] = []
        for t in terms:
            dpid = resolve_term_pid(t)
            if dpid:
                resolved.append((t, dpid))
        # Deduplicate distinct defining paragraphs preserving term labels
        for i in range(len(resolved)):
            for j in range(i + 1, len(resolved)):
                t1, pid1 = resolved[i]
                t2, pid2 = resolved[j]
                if pid1 == pid2:
                    skipped_counts["layer2_contrast:same_defining_pid"] += 1
                    continue
                src, tgt = order_later_to_earlier(pid1, pid2)
                note = f"contrast:{t1} vs {t2}"
                if summary:
                    note = f"{note} | {trim_note(summary, 130)}"
                try_add_edge(
                    layer="layer2_contrast",
                    src=src,
                    tgt=tgt,
                    concept=f"Contrast: {axis}",
                    etype="depends_on",
                    note=note,
                    min_wc=6,
                )

    # Also wire intentional_non_merges (explicitly flagged in lexicon to link via contrasts_with)
    for inm in se.get("intentional_non_merges", []):
        pair_terms = [str(t).strip() for t in (inm.get("pair", []) or []) if str(t).strip()]
        reason = str(inm.get("reason", "")).strip()
        resolved = []
        for t in pair_terms:
            dpid = resolve_term_pid(t)
            if dpid:
                resolved.append((t, dpid))
        for i in range(len(resolved)):
            for j in range(i + 1, len(resolved)):
                t1, pid1 = resolved[i]
                t2, pid2 = resolved[j]
                if pid1 == pid2:
                    continue
                src, tgt = order_later_to_earlier(pid1, pid2)
                try_add_edge(
                    layer="layer2_non_merge_contrast",
                    src=src,
                    tgt=tgt,
                    concept=f"Contrast: {t1} vs {t2}",
                    etype="depends_on",
                    note=f"non_merge_contrast: {trim_note(reason, 140)}",
                    min_wc=6,
                )

    # =========================================================================
    # LAYER 3: Thinker-Lineage Bridges (10_reader_companion_and_index.json)
    # =========================================================================
    multi_ch_thinkers = [
        t
        for t in thinker_index
        if len(t.get("chapter_appearances", []) or []) >= 2
    ]
    # Process highest-impact thinkers first so anchors get crisp lineage representation
    multi_ch_thinkers.sort(
        key=lambda t: (-len(t.get("chapter_appearances", [])), -int(t.get("paragraph_count", 0)), str(t.get("name", "")))
    )

    thinker_anchors: Dict[str, str] = {}
    thinker_edge_counts = Counter()

    for t_rec in multi_ch_thinkers:
        name = str(t_rec.get("name", "")).strip()
        if not name:
            continue
        subst_pids = [
            pid
            for pid in dict.fromkeys(t_rec.get("p_ids", []))
            if pid in p_by_id
            and not is_heading_node(p_by_id[pid])
            and int(p_by_id[pid].get("word_count", 0)) >= 20
        ]
        if len({p_by_id[pid].get("section") for pid in subst_pids}) < 2:
            continue

        anchor = choose_thinker_anchor(t_rec, min_wc=20)
        if not anchor:
            continue
        thinker_anchors[name] = anchor
        anchor_sec = p_by_id[anchor].get("section")
        anchor_idx = p_order[anchor]

        # Prefer LATER substantive mentions in DIFFERENT sections from the anchor
        later_mentions = []
        earlier_mentions = []
        for pid in subst_pids:
            if pid == anchor:
                continue
            p = p_by_id[pid]
            if p.get("section") == anchor_sec:
                continue
            if p_order[pid] > anchor_idx:
                later_mentions.append(pid)
            else:
                earlier_mentions.append(pid)

        def pick_ordered(cands: List[str]) -> List[str]:
            # Sort: zero-degree first, then lower live degree, higher load_bearing_rank, non-CHEAT first, doc order
            cands_sorted = sorted(
                cands,
                key=lambda pid: (
                    0 if live_deg[pid] == 0 else 1,
                    1 if p_by_id[pid].get("section") == "CHEAT" else 0,
                    live_deg[pid],
                    -float(p_by_id[pid].get("load_bearing_rank", 0)),
                    p_order[pid],
                ),
            )
            # Round-robin across distinct sections first for maximum cross-chapter reach
            by_sec: Dict[str, List[str]] = defaultdict(list)
            for pid in cands_sorted:
                by_sec[p_by_id[pid].get("section", "")].append(pid)
            ordered: List[str] = []
            sec_keys = sorted(by_sec.keys(), key=lambda s: (1 if s == "CHEAT" else 0, s))
            round_idx = 0
            while True:
                added_any = False
                for s in sec_keys:
                    if round_idx < len(by_sec[s]):
                        ordered.append(by_sec[s][round_idx])
                        added_any = True
                if not added_any:
                    break
                round_idx += 1
            return ordered

        # Primarily link strictly later mentions back to anchor; if none/few, fill carefully with earlier cross-chapter mentions
        # (Wait: always orient depends_on as later -> earlier so reading-order causality stays clean!)
        ordered_candidates = pick_ordered(later_mentions)
        if len(ordered_candidates) < MAX_THINKER_EDGES:
            ordered_candidates.extend(pick_ordered(earlier_mentions))

        added_for_thinker = 0
        for mpid in ordered_candidates:
            if added_for_thinker >= MAX_THINKER_EDGES:
                break
            src, tgt = order_later_to_earlier(mpid, anchor)
            direction_note = "later_to_anchor" if mpid == src else "anchor_callback_to_earlier"
            stance = str(t_rec.get("stance", "")).strip()
            note = f"thinker_lineage:{direction_note}"
            if stance:
                note += f" ({stance})"
            if try_add_edge(
                layer="layer3_thinker_lineage",
                src=src,
                tgt=tgt,
                concept=f"Thinker: {name}",
                etype="depends_on",
                note=note,
                min_wc=20,
            ):
                added_for_thinker += 1
                thinker_edge_counts[name] += 1

    # =========================================================================
    # LAYER 4A: Near-Duplicate Concept Twin Links (near_duplicate_merges)
    # =========================================================================
    for merge in se.get("near_duplicate_merges", []):
        winner = str(merge.get("canonical_winner", "")).strip()
        merge_type = str(merge.get("merge_type", "")).strip()
        details = merge.get("entry_details", []) or []
        resolved = []
        for det in details:
            tname = str(det.get("term", "")).strip()
            dpid = det.get("defining_p_id")
            if dpid in p_by_id and not is_heading_node(p_by_id[dpid]) and not is_stub_node(p_by_id[dpid]):
                resolved.append((tname, dpid))
        for i in range(len(resolved)):
            for j in range(i + 1, len(resolved)):
                t1, pid1 = resolved[i]
                t2, pid2 = resolved[j]
                if pid1 == pid2:
                    continue
                src, tgt = order_later_to_earlier(pid1, pid2)
                label = f"Variant: {winner or t1}"
                try_add_edge(
                    layer="layer4a_near_dup_merge",
                    src=src,
                    tgt=tgt,
                    concept=label,
                    etype="depends_on",
                    note=f"near_dup_merge({merge_type}): {t1} <-> {t2}",
                    min_wc=6,
                )

    # =========================================================================
    # LAYER 4B: High-Value Cross-Chapter Orphan Rescue (wc >= 25, deg == 0)
    # =========================================================================
    subst_25 = [
        p
        for p in paragraphs
        if not is_heading_node(p) and int(p.get("word_count", 0)) >= 25
    ]
    orphans_before_4b = [
        p for p in subst_25 if live_deg[p["p_id"]] == 0 and not is_copyright_boilerplate(p)
    ]
    print(
        f"Zero-degree substantive (wc>=25) orphans before Layer 4B rescue: "
        f"{sum(1 for p in subst_25 if live_deg[p['p_id']] == 0)} "
        f"({len(orphans_before_4b)} excluding copyright boilerplate)"
    )

    # Helper: normalized concept tags per paragraph
    para_concepts: Dict[str, Set[str]] = {}
    concept_to_pids: Dict[str, List[str]] = defaultdict(list)
    for p in subst_25:
        pid = p["p_id"]
        tags = set()
        for c in (p.get("concepts_introduced") or []) + (p.get("concepts_referenced") or []):
            cl = str(c).strip().lower()
            if len(cl) >= 4 and cl not in GENERIC_CONCEPT_TAGS:
                tags.add(cl)
        para_concepts[pid] = tags
        for cl in tags:
            concept_to_pids[cl].append(pid)

    # Build thinker_links map for orphan rescue (thinker name -> set of (term, via_pid))
    tl_by_thinker = se.get("thinker_links", {}).get("by_thinker", {})
    pid_to_thinkers: Dict[str, List[str]] = defaultdict(list)
    for t_rec in thinker_index:
        tname = str(t_rec.get("name", "")).strip()
        for pid in t_rec.get("p_ids", []):
            pid_to_thinkers[pid].append(tname)

    # Build TF-IDF index over substantive (wc >= 25) paragraphs
    def extract_tokens(p: dict) -> Set[str]:
        blob = f"{para_text(p)} {p.get('summary', '')}".lower()
        toks = set()
        for m in TOKEN_RE.findall(blob):
            t = m.strip("-'")
            if len(t) >= 5 and t not in STOPWORDS:
                toks.add(t)
        return toks

    tok_map: Dict[str, Set[str]] = {p["p_id"]: extract_tokens(p) for p in subst_25}
    df = Counter()
    for p in subst_25:
        pid = p["p_id"]
        for t in tok_map[pid]:
            df[t] += 1
        for cl in para_concepts[pid]:
            df[f"C::{cl}"] += 1

    n_docs = max(1, len(subst_25))
    vocab = {t for t, c in df.items() if 2 <= c <= 55}
    idf = {t: math.log((n_docs + 1) / (df[t] + 1)) + 1.0 for t in vocab}

    para_vecs: Dict[str, Dict[str, float]] = {}
    para_norms: Dict[str, float] = {}
    inv_idx: Dict[str, List[str]] = defaultdict(list)
    for p in subst_25:
        pid = p["p_id"]
        vec: Dict[str, float] = {}
        for t in tok_map[pid]:
            if t in vocab:
                vec[t] = idf[t]
        for cl in para_concepts[pid]:
            ck = f"C::{cl}"
            if ck in vocab:
                vec[ck] = idf[ck] * 1.6
        norm = math.sqrt(sum(v * v for v in vec.values()))
        para_vecs[pid] = vec
        para_norms[pid] = norm
        for t in vec:
            inv_idx[t].append(pid)

    rescue_details: List[dict] = []

    for op in sorted(orphans_before_4b, key=lambda p: p_order[p["p_id"]]):
        opid = op["p_id"]
        if live_deg[opid] > 0:
            continue
        osec = op.get("section", "")
        rescued = False

        # 4B-1: Shared non-generic concept tag with cross-chapter substantive paragraph
        shared_concept_cands = []
        for cl in para_concepts[opid]:
            c_pids = [
                pid
                for pid in concept_to_pids[cl]
                if pid != opid
                and p_by_id[pid].get("section") != osec
                and not is_copyright_boilerplate(p_by_id[pid])
            ]
            if not c_pids or len(c_pids) > MAX_CONCEPT_DF_FOR_RESCUE:
                continue
            # Prefer a canonical lexicon defining_p_id if it's cross-chapter
            lex_e = term_to_entry.get(cl)
            lex_def = lex_e.get("defining_p_id") if lex_e else None
            for cpid in c_pids:
                is_def = 1 if (cpid == lex_def) else 0
                is_non_cheat = 1 if p_by_id[cpid].get("section") != "CHEAT" else 0
                rarity = 1.0 / (len(c_pids) + 1)
                lbr = float(p_by_id[cpid].get("load_bearing_rank", 0))
                shared_concept_cands.append(
                    (is_def, rarity, is_non_cheat, lbr, cpid, cl)
                )
        if shared_concept_cands:
            shared_concept_cands.sort(reverse=True)
            is_def, rarity, _, lbr, cpid, cl = shared_concept_cands[0]
            # Pretty label from lexicon if available
            pretty = (
                term_to_entry[cl].get("term", cl.title())
                if cl in term_to_entry
                else cl.title()
            )
            src, tgt = order_later_to_earlier(opid, cpid)
            if try_add_edge(
                layer="layer4b_orphan_concept_rescue",
                src=src,
                tgt=tgt,
                concept=f"Concept: {pretty}",
                etype="depends_on",
                note=f"orphan_rescue:shared_concept({cl},is_def={is_def})",
                min_wc=25,
            ):
                rescued = True
                rescue_details.append(
                    {
                        "orphan": opid,
                        "method": "shared_concept",
                        "target": cpid,
                        "label": f"Concept: {pretty}",
                    }
                )

        if rescued:
            continue

        # 4B-2: thinker_links bridge (orphan cites a thinker linked to a cross-chapter term)
        for tname in pid_to_thinkers.get(opid, []):
            tinfo = tl_by_thinker.get(tname)
            if not tinfo:
                continue
            linked_cands = []
            for lt in tinfo.get("linked_terms", []):
                vpid = lt.get("via_graph_pid")
                if (
                    vpid in p_by_id
                    and vpid != opid
                    and not is_heading_node(p_by_id[vpid])
                    and int(p_by_id[vpid].get("word_count", 0)) >= 25
                    and p_by_id[vpid].get("section") != osec
                ):
                    is_pillar = 1 if lt.get("spine_tier") == "pillar" else 0
                    linked_cands.append(
                        (
                            is_pillar,
                            float(p_by_id[vpid].get("load_bearing_rank", 0)),
                            vpid,
                            str(lt.get("term", "")),
                        )
                    )
            if linked_cands:
                linked_cands.sort(reverse=True)
                _, _, cpid, lterm = linked_cands[0]
                src, tgt = order_later_to_earlier(opid, cpid)
                if try_add_edge(
                    layer="layer4b_orphan_thinker_link",
                    src=src,
                    tgt=tgt,
                    concept=f"Thinker: {tname}",
                    etype="depends_on",
                    note=f"orphan_rescue:thinker_link({tname} -> {lterm})",
                    min_wc=25,
                ):
                    rescued = True
                    rescue_details.append(
                        {
                            "orphan": opid,
                            "method": "thinker_link",
                            "target": cpid,
                            "label": f"Thinker: {tname}",
                        }
                    )
                    break

        if rescued:
            continue

        # 4B-3: Distinctive rare-token cross-chapter overlap (strict, high confidence)
        ovec = para_vecs[opid]
        onorm = para_norms[opid]
        if not ovec or onorm == 0:
            continue

        shared_counts = Counter()
        for t in ovec:
            for cpid in inv_idx[t]:
                if (
                    cpid != opid
                    and p_by_id[cpid].get("section") != osec
                    and not is_copyright_boilerplate(p_by_id[cpid])
                ):
                    shared_counts[cpid] += 1

        best = None
        for cpid, sc in shared_counts.items():
            if sc < 2:
                continue
            cnorm = para_norms[cpid]
            if cnorm == 0:
                continue
            cvec = para_vecs[cpid]
            shared_terms = [t for t in ovec if t in cvec]
            stems = {t if t.startswith("C::") else t[:5] for t in shared_terms}
            n_stems = len(stems)
            if n_stems < 2:
                continue
            dot = sum(ovec[t] * cvec[t] for t in shared_terms)
            cosine = dot / (onorm * cnorm)
            idf_sum = sum(idf[t] for t in shared_terms)
            strong_pair = n_stems >= 2 and cosine >= 0.20 and idf_sum >= 15.0
            strong_multi = n_stems >= 3 and cosine >= 0.16 and idf_sum >= 18.0
            if not (strong_pair or strong_multi):
                continue
            rank = cosine + 0.004 * idf_sum
            cand = (rank, cosine, idf_sum, n_stems, cpid, shared_terms)
            if best is None or cand > best:
                best = cand

        if best is not None:
            _, cosine, idf_sum, n_stems, cpid, shared_terms = best
            top_terms = sorted(
                shared_terms, key=lambda t: ovec[t] * para_vecs[cpid][t], reverse=True
            )
            label_terms = [t.replace("C::", "") for t in top_terms[:2]]
            concept_label = " / ".join(label_terms)
            src, tgt = order_later_to_earlier(opid, cpid)
            if try_add_edge(
                layer="layer4b_orphan_token_rescue",
                src=src,
                tgt=tgt,
                concept=concept_label,
                etype="depends_on",
                note=f"orphan_rescue:tfidf(cos={cosine:.3f},idf={idf_sum:.1f},stems={n_stems})",
                min_wc=25,
            ):
                rescue_details.append(
                    {
                        "orphan": opid,
                        "method": "tfidf",
                        "target": cpid,
                        "cos": round(cosine, 3),
                        "idf": round(idf_sum, 1),
                        "label": concept_label,
                    }
                )

    # =========================================================================
    # STEP 5: Recompute derived graph fields & stats cleanly
    # =========================================================================
    final_edges = existing_edges + new_edges

    # Assert global edge hygiene
    seen_pairs_final = set()
    for e in final_edges:
        s, t = e["source"], e["target"]
        assert s in p_by_id and t in p_by_id, f"Dangling edge: {e}"
        assert s != t, f"Self-loop edge: {e}"
        assert not is_heading_node(p_by_id[s]) and not is_heading_node(p_by_id[t]), (
            f"Heading edge: {e}"
        )
        assert not is_stub_node(p_by_id[s]) and not is_stub_node(p_by_id[t]), (
            f"Stub edge: {e}"
        )
        pk = (s, t, str(e.get("concept", "")).lower(), e.get("type", "depends_on"))
        assert pk not in seen_pairs_final, f"Duplicate edge: {e}"
        seen_pairs_final.add(pk)

    in_deg = Counter()
    out_deg = Counter()
    depends_map: Dict[str, Set[str]] = defaultdict(set)
    sets_up_map: Dict[str, Set[str]] = defaultdict(set)

    for e in final_edges:
        src, tgt = e["source"], e["target"]
        etype = e.get("type", "depends_on")
        out_deg[src] += 1
        in_deg[tgt] += 1
        if etype == "foreshadows":
            sets_up_map[src].add(tgt)
        else:
            depends_map[src].add(tgt)
            sets_up_map[tgt].add(src)

    for p in paragraphs:
        pid = p["p_id"]
        ind = int(in_deg[pid])
        outd = int(out_deg[pid])
        lbr = float(p.get("load_bearing_rank", 0))
        p["in_degree"] = ind
        p["out_degree"] = outd
        p["depends_on"] = sorted(depends_map[pid])
        p["sets_up"] = sorted(sets_up_map[pid])
        p["composite_score"] = round(lbr + min(5.0, ind * 0.35 + outd * 0.15), 2)

    bg["edges"] = final_edges
    stats_after = compute_degree_stats(paragraphs, final_edges)

    if "stats" in bg and isinstance(bg["stats"], dict):
        bg["stats"]["total_edges"] = stats_after["total_edges"]
        bg["stats"]["depends_on_edges"] = stats_after["depends_on_edges"]
        bg["stats"]["foreshadows_edges"] = stats_after["foreshadows_edges"]
        bg["stats"]["zero_degree_paragraphs"] = stats_after["zero_degree_paragraphs"]
        bg["stats"]["zero_degree_substantive_wc25"] = stats_after[
            "zero_degree_substantive_wc25"
        ]

    # Pre-save integrity assertions
    assert compute_prose_sha256(paragraphs) == EXPECTED_PROSE_SHA256, (
        "IN-MEMORY PROSE_SHA256 MISMATCH!"
    )
    assert snapshot_non_graph_fields(paragraphs) == non_graph_snap_before, (
        "NON-GRAPH PARAGRAPH FIELD MUTATED!"
    )
    top_keys_after = {
        k: copy.deepcopy(v)
        for k, v in bg.items()
        if k not in {"edges", "stats", "paragraphs"}
    }
    assert top_keys_after == top_keys_before, "TOP-LEVEL NON-GRAPH KEY MUTATED!"

    # Save atomically
    tmp_path = BOOK_GRAPH_PATH.with_suffix(".json.tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(bg, f, ensure_ascii=False, indent=2)
    tmp_path.replace(BOOK_GRAPH_PATH)

    # Reload from disk and verify SHA-256 again
    with BOOK_GRAPH_PATH.open("r", encoding="utf-8") as f:
        reloaded = json.load(f)
    prose_sha_after = compute_prose_sha256(reloaded["paragraphs"])
    assert prose_sha_after == EXPECTED_PROSE_SHA256, (
        f"AFTER-RELOAD PROSE_SHA256 MISMATCH! got={prose_sha_after}"
    )

    # Report
    print("\n" + "=" * 72)
    print("DEEPEN GRAPH EDGES — COMPLETE")
    print("=" * 72)
    print(f"AFTER PROSE_SHA256 VERIFIED:  {prose_sha_after}")
    print(f"PROSE MATCH:                  {prose_sha_before == prose_sha_after == EXPECTED_PROSE_SHA256}")
    print(
        f"Edges:                        {stats_before['total_edges']} -> {stats_after['total_edges']} "
        f"(+{len(new_edges)})"
    )
    print(
        f"  depends_on:                 {stats_before['depends_on_edges']} -> {stats_after['depends_on_edges']}"
    )
    print(
        f"  foreshadows:                {stats_before['foreshadows_edges']} -> {stats_after['foreshadows_edges']}"
    )
    print(
        f"Zero-deg (all):               {stats_before['zero_degree_paragraphs']} -> {stats_after['zero_degree_paragraphs']}"
    )
    print(
        f"Zero-deg (subst wc>=12):      {stats_before['zero_degree_substantive_wc12']} -> {stats_after['zero_degree_substantive_wc12']}"
    )
    print(
        f"Zero-deg (subst wc>=25):      {stats_before['zero_degree_substantive_wc25']} -> {stats_after['zero_degree_substantive_wc25']}"
    )

    print("\n--- Added edges by layer ---")
    for layer, count in sorted(added_counts.items()):
        print(f"  {layer:32s}: +{count}")

    print("\n--- Skipped candidates summary ---")
    for reason, count in sorted(skipped_counts.items()):
        print(f"  {reason:42s}: {count}")

    print("\n--- Thinker-lineage top thinkers ---")
    for name, cnt in thinker_edge_counts.most_common(12):
        anc = thinker_anchors[name]
        print(f"  {name:30s} anchor={anc} ({p_by_id[anc]['section']}): +{cnt}")

    print("\n--- Sample new edges per layer ---")
    for layer in sorted(added_samples.keys()):
        print(f"\n[{layer}]")
        for e in added_samples[layer][:6]:
            ss = p_by_id[e["source"]]["section"]
            ts = p_by_id[e["target"]]["section"]
            print(f"  {e['source']}({ss}) -> {e['target']}({ts}) | {e['concept']}")
            if e.get("note"):
                print(f"     note: {e['note']}")

    # Print remaining wc>=25 orphans for transparency
    rem_orphs = [
        p
        for p in reloaded["paragraphs"]
        if not is_heading_node(p)
        and int(p.get("word_count", 0)) >= 25
        and int(p.get("in_degree", 0)) + int(p.get("out_degree", 0)) == 0
    ]
    print(f"\n--- Remaining zero-deg substantive (wc>=25) orphans: {len(rem_orphs)} ---")
    for p in rem_orphs[:15]:
        print(
            f"  {p['p_id']} ({p['section']}, role={p['role']}, wc={p['word_count']}): {p['summary'][:95]}"
        )


if __name__ == "__main__":
    main()
