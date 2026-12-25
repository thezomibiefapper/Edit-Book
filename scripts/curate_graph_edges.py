#!/usr/bin/env python3
"""
curate_graph_edges.py

Audits, cleans low-value/incorrect edges, and adds high-confidence semantic
connections to data/book_graph.json WITHOUT mutating a single character of
manuscript prose or any non-graph paragraph metadata.

Backup location (outside the git repo):
  C:\\Users\\zrave\\.gemini\\antigravity\\brain\\25c3ce73-5bdb-4672-982c-8c64b52f7209\\scratch\\book_graph.pre-curate.json

Allowed mutations ONLY:
  - book_graph["edges"]
  - book_graph["stats"] (edge/orphan counts)
  - Per paragraph in book_graph["paragraphs"]:
      in_degree, out_degree, depends_on, sets_up, composite_score

Hard invariant:
  SHA-256 over every paragraph's lines[].line_id + lines[].text (and exact
  deep equality of every non-graph field) MUST match before and after write.
"""

from __future__ import annotations

import copy
import hashlib
import json
import math
import re
import shutil
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Set, Tuple

REPO_ROOT = Path(__file__).resolve().parent.parent
BOOK_GRAPH_PATH = REPO_ROOT / "data" / "book_graph.json"
LEXICON_PATH = REPO_ROOT / "data" / "master_lexicon_v2.json"
BACKUP_PATH = Path(
    r"C:\Users\zrave\.gemini\antigravity\brain\25c3ce73-5bdb-4672-982c-8c64b52f7209\scratch\book_graph.pre-curate.json"
)

ALLOWED_PARA_MUTATIONS = frozenset(
    {"in_degree", "out_degree", "depends_on", "sets_up", "composite_score"}
)

SECTION_ORDER = [
    "AN", "INTRO", "CH01", "CH02", "CH03", "CH04", "CH05", "CH06", "CH07",
    "CH08", "CH09", "CH10", "CH11", "CH12", "CH13", "CH14", "EPILOGUE", "CHEAT",
]
SEC_IDX = {s: i for i, s in enumerate(SECTION_ORDER)}
EARLY_SECTIONS = frozenset(SECTION_ORDER[: SEC_IDX["CH05"] + 1])   # AN..CH05
LATE_SECTIONS = frozenset(SECTION_ORDER[SEC_IDX["CH06"] : SEC_IDX["CH14"] + 1])  # CH06..CH14

MAX_NEW_LEX_REFS_PER_CONCEPT = 14
MAX_NEW_FORESHADOWS_PER_CONCEPT = 6
MIN_BRIDGE_SHARED_TERMS = 2
MIN_BRIDGE_COSINE = 0.24
MIN_BRIDGE_IDF_SUM = 15.0
MIN_BRIDGE_RELAXED_TERMS = 3
MIN_BRIDGE_RELAXED_COSINE = 0.14
MIN_BRIDGE_RELAXED_IDF_SUM = 16.5
MAX_BRIDGE_DF = 45
MIN_BRIDGE_DF = 2

# Generic single-word terms/aliases too ambiguous for raw regex foreshadowing
AMBIGUOUS_SINGLE_TERMS = frozenset({
    "ego", "id", "self", "mind", "body", "soul", "god", "evil", "good",
    "truth", "faith", "doubt", "logic", "will", "time", "hope", "love",
    "pain", "fear", "loss", "cost", "risk", "free", "real", "myth", "sign",
    "rule", "mode", "debt", "form", "fact", "idea", "word", "name", "work",
    "life", "play", "trap", "loop", "goal", "move", "test", "copy", "game",
    "void", "lack", "lack", "other", "order", "power", "drive", "habit",
    "value", "sense", "world", "human", "moral", "death", "birth", "sleep",
    "dream", "story", "frame", "model", "layer", "scope", "scale", "shift",
    "noise", "trust", "blame", "shame", "guilt", "anger", "grief", "pride",
    "reason", "belief", "choice", "action", "nature", "matter", "spirit",
    "change", "growth", "agency", "status", "market", "system", "signal",
})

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
    "didnt", "doesnt", "havent", "hasnt", "hadnt", "shouldnt", "wouldnt",
    "couldnt", "thats", "theres", "heres", "whats", "whos", "its", "lets",
    "chapter", "book", "part", "section", "argument", "claim", "idea", "way",
    "ways", "kind", "sort", "type", "call", "called", "line", "lines", "move",
    "step", "steps", "hard", "easy", "good", "best", "worst", "true", "false",
    "real", "actual", "actually", "basic", "basically", "simply", "literally",
    "probably", "mostly", "always", "never", "often", "sometimes", "still",
    "already", "again", "enough", "maybe", "perhaps", "almost", "either",
    "neither", "both", "every", "each", "many", "much", "more", "most", "less",
    "least", "other", "another", "same", "different", "better", "worse",
    "philosophy", "philosopher", "philosophers", "philosophical",
})

TOKEN_RE = re.compile(r"[a-zA-Z\u00C0-\u024F\u1E00-\u1EFF][a-zA-Z\u00C0-\u024F\u1E00-\u1EFF\-']{3,}")


def compute_prose_sha256(paragraphs: List[dict]) -> str:
    """Deterministic SHA-256 over every paragraph's lines[].line_id + lines[].text."""
    h = hashlib.sha256()
    for p in paragraphs:
        for ln in p.get("lines", []):
            h.update(str(ln.get("line_id", "")).encode("utf-8"))
            h.update(b"\x1f")
            h.update(str(ln.get("text", "")).encode("utf-8"))
            h.update(b"\n")
    return h.hexdigest()


def snapshot_non_graph_fields(paragraphs: List[dict]) -> Dict[str, dict]:
    """Snapshot every field EXCEPT the 5 derived graph fields on each paragraph."""
    snap: Dict[str, dict] = {}
    for p in paragraphs:
        snap[p["p_id"]] = {
            k: copy.deepcopy(v)
            for k, v in p.items()
            if k not in ALLOWED_PARA_MUTATIONS
        }
    return snap


def is_heading_node(p: dict) -> bool:
    return bool(p.get("is_heading")) or p.get("role") == "heading"


def is_frontmatter_display_stub(p: dict) -> bool:
    """P0001-P0006 style half-title/subtitle/author display lines in AN."""
    return (
        p.get("section") == "AN"
        and int(p.get("docx_idx", 9999)) <= 10
        and int(p.get("word_count", 0)) <= 4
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
    deg0_sub12 = 0
    deg0_sub25 = 0
    for p in paragraphs:
        pid = p["p_id"]
        d = in_deg[pid] + out_deg[pid]
        if d == 0:
            deg0_all += 1
            if not is_heading_node(p):
                wc = int(p.get("word_count", 0))
                if wc >= 12:
                    deg0_sub12 += 1
                if wc >= 25:
                    deg0_sub25 += 1
    return {
        "total_edges": len(edges),
        "depends_on_edges": sum(1 for e in edges if e.get("type", "depends_on") == "depends_on"),
        "foreshadows_edges": sum(1 for e in edges if e.get("type") == "foreshadows"),
        "zero_degree_all": deg0_all,
        "zero_degree_subst_wc12": deg0_sub12,
        "zero_degree_subst_wc25": deg0_sub25,
        "in_deg": in_deg,
        "out_deg": out_deg,
    }


def main() -> None:
    if not BOOK_GRAPH_PATH.exists():
        raise FileNotFoundError(f"Missing {BOOK_GRAPH_PATH}")
    if not LEXICON_PATH.exists():
        raise FileNotFoundError(f"Missing {LEXICON_PATH}")

    # Step 0: Backup outside the git repo (never overwrite an existing pristine backup)
    BACKUP_PATH.parent.mkdir(parents=True, exist_ok=True)
    if not BACKUP_PATH.exists():
        shutil.copy2(BOOK_GRAPH_PATH, BACKUP_PATH)
        print(f"Created backup: {BACKUP_PATH}")
    else:
        print(f"Backup already exists (preserved): {BACKUP_PATH}")

    # Always read from the current book_graph.json
    with BOOK_GRAPH_PATH.open("r", encoding="utf-8") as f:
        bg = json.load(f)
    with LEXICON_PATH.open("r", encoding="utf-8") as f:
        lex = json.load(f)

    paragraphs: List[dict] = bg["paragraphs"]
    old_edges: List[dict] = bg["edges"]
    p_by_id: Dict[str, dict] = {p["p_id"]: p for p in paragraphs}
    p_order: Dict[str, int] = {p["p_id"]: int(p.get("docx_idx", i)) for i, p in enumerate(paragraphs)}

    # Capture BEFORE integrity checks & metrics
    prose_sha_before = compute_prose_sha256(paragraphs)
    non_graph_snap_before = snapshot_non_graph_fields(paragraphs)
    top_keys_before = {
        k: copy.deepcopy(v)
        for k, v in bg.items()
        if k not in {"edges", "stats", "paragraphs"}
    }
    stats_before = compute_degree_stats(paragraphs, old_edges)

    print(f"BEFORE prose SHA-256 (canonical line_id\\x1ftext\\n): {prose_sha_before}")
    print(
        f"BEFORE: edges={stats_before['total_edges']} "
        f"(dep={stats_before['depends_on_edges']}, fore={stats_before['foreshadows_edges']}), "
        f"zero_deg_all={stats_before['zero_degree_all']}, "
        f"zero_deg_wc12={stats_before['zero_degree_subst_wc12']}, "
        f"zero_deg_wc25={stats_before['zero_degree_subst_wc25']}"
    )

    # =========================================================================
    # STEP 1: Remove useless / incorrect edges
    # =========================================================================
    removed_counts = Counter()
    removed_samples: Dict[str, List[dict]] = defaultdict(list)
    seen_exact: Set[Tuple[str, str, str, str]] = set()
    seen_pair_type: Set[Tuple[str, str, str]] = set()
    kept_edges: List[dict] = []

    def record_removal(reason: str, edge: dict) -> None:
        removed_counts[reason] += 1
        if len(removed_samples[reason]) < 4:
            removed_samples[reason].append(edge)

    for e in old_edges:
        src = e.get("source", "")
        tgt = e.get("target", "")
        etype = e.get("type", "depends_on")
        concept = str(e.get("concept", "")).strip()

        if src not in p_by_id or tgt not in p_by_id:
            record_removal("dangling_id", e)
            continue
        if src == tgt:
            record_removal("self_loop", e)
            continue

        exact_key = (src, tgt, concept.lower(), etype)
        if exact_key in seen_exact:
            record_removal("duplicate_exact", e)
            continue

        s_node = p_by_id[src]
        t_node = p_by_id[tgt]
        s_wc = int(s_node.get("word_count", 0))
        t_wc = int(t_node.get("word_count", 0))

        # Front-matter short-pair junk (both in AN with wc <= 5)
        if (
            s_node.get("section") == "AN"
            and t_node.get("section") == "AN"
            and s_wc <= 5
            and t_wc <= 5
        ):
            record_removal("frontmatter_both_short_wc_le_5", e)
            continue

        # Front-matter display-line stubs (P0001-P0006 style)
        if is_frontmatter_display_stub(s_node) or is_frontmatter_display_stub(t_node):
            record_removal("frontmatter_display_stub", e)
            continue

        # Heading-to-heading junk
        if is_heading_node(s_node) and is_heading_node(t_node):
            record_removal("heading_to_heading", e)
            continue

        # Any remaining heading/stub node (keeps graph strictly substantive-to-substantive)
        if is_heading_node(s_node) or is_heading_node(t_node):
            record_removal("touches_heading_stub", e)
            continue

        # Over-generic boilerplate short endpoints (wc <= 5)
        if s_wc <= 5 or t_wc <= 5:
            record_removal("boilerplate_wc_le_5", e)
            continue

        seen_exact.add(exact_key)
        seen_pair_type.add((src, tgt, etype))
        kept_edges.append(e)

    # =========================================================================
    # STEP 2: Add high-confidence semantic connections
    # =========================================================================
    added_counts = Counter()
    added_samples: Dict[str, List[dict]] = defaultdict(list)
    new_edges: List[dict] = []

    def try_add_edge(
        reason: str,
        src: str,
        tgt: str,
        concept: str,
        etype: str,
        note: str = "",
        min_src_wc: int = 12,
        min_tgt_wc: int = 6,
    ) -> bool:
        if src == tgt or src not in p_by_id or tgt not in p_by_id:
            return False
        s_node, t_node = p_by_id[src], p_by_id[tgt]
        if is_heading_node(s_node) or is_heading_node(t_node):
            return False
        if int(s_node.get("word_count", 0)) < min_src_wc:
            return False
        if int(t_node.get("word_count", 0)) < min_tgt_wc:
            return False
        if (src, tgt, etype) in seen_pair_type:
            return False
        # Avoid creating an opposite-direction duplicate of same type on same pair
        if (tgt, src, etype) in seen_pair_type:
            return False
        edge_obj = {
            "source": src,
            "target": tgt,
            "concept": concept,
            "type": etype,
        }
        if note:
            edge_obj["note"] = note
        seen_pair_type.add((src, tgt, etype))
        seen_exact.add((src, tgt, concept.lower(), etype))
        new_edges.append(edge_obj)
        added_counts[reason] += 1
        if len(added_samples[reason]) < 6:
            added_samples[reason].append(edge_obj)
        return True

    # Build unified lexicon map (master_lexicon_v2.json + any extra book_graph lexicon terms)
    lex_entries: List[dict] = list(lex.get("entries", []))
    lex_term_set = {e["term"].lower() for e in lex_entries if e.get("term")}
    for bg_e in bg.get("lexicon", []):
        if bg_e.get("term") and bg_e["term"].lower() not in lex_term_set:
            lex_entries.append(bg_e)
            lex_term_set.add(bg_e["term"].lower())

    term_to_entry: Dict[str, dict] = {}
    for e in lex_entries:
        term = e.get("term", "").strip()
        if not term:
            continue
        term_to_entry[term.lower()] = e
        for alias in e.get("aliases", []) or []:
            a = str(alias).strip()
            if a and a.lower() not in term_to_entry:
                term_to_entry[a.lower()] = e

    # Track current degrees dynamically so we prioritize connecting lower-degree nodes
    live_deg = Counter()
    for e in kept_edges:
        live_deg[e["source"]] += 1
        live_deg[e["target"]] += 1

    # --- 2A. Concept prerequisite chain depends_on edges ---
    prereq_graph = lex.get("semantic_enrichment", {}).get("prerequisite_graph", {})
    for concept_b, info in prereq_graph.items():
        eb = term_to_entry.get(concept_b.lower())
        if not eb:
            continue
        def_b = eb.get("defining_p_id")
        if not def_b or def_b not in p_by_id:
            continue
        for pr in info.get("prerequisites", []):
            concept_a = str(pr.get("term", "")).strip()
            ea = term_to_entry.get(concept_a.lower())
            if not ea:
                continue
            def_a = ea.get("defining_p_id")
            if not def_a or def_a not in p_by_id or def_a == def_b:
                continue
            # Ensure concept_b depends on prerequisite concept_a
            # (Allow wc >= 6 on defining_p_id so e.g. 'The Missing If' P0597 wc=7 connects)
            if try_add_edge(
                reason="prerequisite_chain",
                src=def_b,
                tgt=def_a,
                concept=concept_a,
                etype="depends_on",
                note=f"prerequisite_chain: {concept_b} -> {concept_a}",
                min_src_wc=6,
                min_tgt_wc=6,
            ):
                live_deg[def_b] += 1
                live_deg[def_a] += 1

    # --- 2B. Lexicon defining -> reference depends_on edges (cap 14/concept) ---
    # Skip backward AN-CH05 -> CH06-CH14 links here; handle those as foreshadows in 2C!
    for entry in lex_entries:
        term = entry.get("term", "").strip()
        def_pid = entry.get("defining_p_id")
        if not term or not def_pid or def_pid not in p_by_id:
            continue
        def_node = p_by_id[def_pid]
        if is_heading_node(def_node) or int(def_node.get("word_count", 0)) < 6:
            continue
        def_sec = def_node.get("section", "")

        raw_refs = list(dict.fromkeys(
            (entry.get("introduced_in_pids") or []) + (entry.get("referenced_in_pids") or [])
        ))
        candidates = []
        for rpid in raw_refs:
            if rpid == def_pid or rpid not in p_by_id:
                continue
            rnode = p_by_id[rpid]
            if is_heading_node(rnode) or int(rnode.get("word_count", 0)) < 12:
                continue
            rsec = rnode.get("section", "")
            # Leave early->late mentions for foreshadows (2C)
            if rsec in EARLY_SECTIONS and def_sec in LATE_SECTIONS:
                continue
            # Prefer unlinked/low-degree nodes and cross-section links, then doc order
            is_cross = 0 if rsec != def_sec else 1
            is_orphan = 0 if live_deg[rpid] == 0 else 1
            candidates.append((is_orphan, is_cross, live_deg[rpid], p_order[rpid], rpid))

        candidates.sort()
        added_for_term = 0
        for _, _, _, _, rpid in candidates:
            if added_for_term >= MAX_NEW_LEX_REFS_PER_CONCEPT:
                break
            if try_add_edge(
                reason="lexicon_ref_depends_on",
                src=rpid,
                tgt=def_pid,
                concept=term,
                etype="depends_on",
                note="lexicon_ref",
                min_src_wc=12,
                min_tgt_wc=6,
            ):
                added_for_term += 1
                live_deg[rpid] += 1
                live_deg[def_pid] += 1

    # --- 2C. Early-chapter foreshadows edges (AN..CH05 -> CH06..CH14 defining_p_id) ---
    # Pre-index lower-cased text and explicit concept mentions for early substantive paragraphs
    early_subst_paras = [
        p for p in paragraphs
        if p.get("section") in EARLY_SECTIONS
        and not is_heading_node(p)
        and int(p.get("word_count", 0)) >= 15
    ]
    early_text_lower = {p["p_id"]: para_text(p).lower() for p in early_subst_paras}
    early_concepts_set = {
        p["p_id"]: {
            str(c).strip().lower()
            for c in (p.get("concepts_introduced") or []) + (p.get("concepts_referenced") or [])
        }
        for p in early_subst_paras
    }

    def build_search_patterns(entry: dict) -> List[re.Pattern]:
        phrases: List[str] = []
        raw_names = [entry.get("term", "")] + list(entry.get("aliases") or [])
        for name in raw_names:
            # Strip parenthetical glosses for matching e.g. "MMP (Mixed Martial Philosophy)"
            cleaned = str(name).strip()
            candidates = [cleaned]
            if "(" in cleaned and ")" in cleaned:
                base = re.sub(r"\s*\([^)]*\)", "", cleaned).strip()
                inner = re.findall(r"\(([^)]+)\)", cleaned)
                candidates.append(base)
                candidates.extend(i.strip() for i in inner)
            for cand in candidates:
                c_low = cand.lower()
                if len(c_low) < 5:
                    continue
                if " " not in c_low and c_low in AMBIGUOUS_SINGLE_TERMS:
                    continue
                # Skip slash compounds too vague when split
                if c_low not in phrases:
                    phrases.append(c_low)
        pats = []
        for ph in phrases:
            # Word-boundary regex for safe exact phrase matching
            pats.append(re.compile(r"(?<!\w)" + re.escape(ph) + r"(?!\w)", re.IGNORECASE))
        return pats

    for entry in lex_entries:
        term = entry.get("term", "").strip()
        def_pid = entry.get("defining_p_id")
        if not term or not def_pid or def_pid not in p_by_id:
            continue
        def_node = p_by_id[def_pid]
        if is_heading_node(def_node) or def_node.get("section") not in LATE_SECTIONS:
            continue
        if int(def_node.get("word_count", 0)) < 6:
            continue

        lex_early_refs = {
            pid for pid in ((entry.get("introduced_in_pids") or []) + (entry.get("referenced_in_pids") or []))
            if pid in early_text_lower
        }
        patterns = build_search_patterns(entry)
        alias_lows = {term.lower()} | {str(a).strip().lower() for a in (entry.get("aliases") or []) if str(a).strip()}

        matched_early = []
        for ep in early_subst_paras:
            epid = ep["p_id"]
            if epid == def_pid:
                continue
            # Signal strength: 0 = explicit lexicon ref, 1 = paragraph concept tag, 2 = exact regex match
            score = None
            if epid in lex_early_refs:
                score = 0
            elif early_concepts_set[epid] & alias_lows:
                score = 1
            else:
                txt = early_text_lower[epid]
                if any(pat.search(txt) for pat in patterns):
                    score = 2
            if score is not None:
                # Prefer explicit refs & currently lower-degree paragraphs
                matched_early.append((score, 0 if live_deg[epid] == 0 else 1, live_deg[epid], p_order[epid], epid))

        matched_early.sort()
        added_fore = 0
        for score, _, _, _, epid in matched_early:
            if added_fore >= MAX_NEW_FORESHADOWS_PER_CONCEPT:
                break
            # Skip if already linked via depends_on in either direction
            if (epid, def_pid, "depends_on") in seen_pair_type or (def_pid, epid, "depends_on") in seen_pair_type:
                continue
            basis = "lexicon_early_ref" if score == 0 else ("concept_tag" if score == 1 else "text_mention")
            if try_add_edge(
                reason="early_chapter_foreshadows",
                src=epid,
                tgt=def_pid,
                concept=term,
                etype="foreshadows",
                note=f"foreshadows:{basis}",
                min_src_wc=15,
                min_tgt_wc=6,
            ):
                added_fore += 1
                live_deg[epid] += 1
                live_deg[def_pid] += 1

    # --- 2D. Cross-chapter semantic bridge depends_on edges for remaining zero-degree substantive orphans ---
    subst_25 = [
        p for p in paragraphs
        if not is_heading_node(p) and int(p.get("word_count", 0)) >= 25
    ]
    orphans_25 = [p for p in subst_25 if live_deg[p["p_id"]] == 0]
    print(f"Remaining zero-degree substantive (wc>=25) orphans before bridge pass: {len(orphans_25)}")

    # Tokenize substantive paragraphs (text + summary + concepts)
    def extract_tokens(p: dict) -> Set[str]:
        blob = " ".join([
            para_text(p),
            str(p.get("summary", "")),
        ]).lower()
        toks = set()
        for m in TOKEN_RE.findall(blob):
            t = m.strip("-'")
            if len(t) >= 5 and t not in STOPWORDS:
                toks.add(t)
        return toks

    # Also build rare distinctive lexicon term tags per paragraph (explicit concept tags)
    para_lex_tags: Dict[str, Set[str]] = {}
    for p in subst_25:
        pid = p["p_id"]
        tags = set()
        for c in (p.get("concepts_introduced") or []) + (p.get("concepts_referenced") or []):
            cl = str(c).strip().lower()
            if cl and cl not in AMBIGUOUS_SINGLE_TERMS:
                tags.add(f"LEX::{cl}")
        para_lex_tags[pid] = tags

    tok_map: Dict[str, Set[str]] = {p["p_id"]: extract_tokens(p) for p in subst_25}
    df = Counter()
    for p in subst_25:
        pid = p["p_id"]
        for t in tok_map[pid]:
            df[t] += 1
        for lt in para_lex_tags[pid]:
            df[lt] += 1

    n_docs = max(1, len(subst_25))
    rare_vocab = {t for t, c in df.items() if MIN_BRIDGE_DF <= c <= MAX_BRIDGE_DF}
    idf = {t: math.log((n_docs + 1) / (df[t] + 1)) + 1.0 for t in rare_vocab}

    # Build sparse TF-IDF unit vectors (binary TF * IDF with 1.4x boost for LEX:: tags)
    para_vecs: Dict[str, Dict[str, float]] = {}
    para_norms: Dict[str, float] = {}
    inverted_index: Dict[str, List[str]] = defaultdict(list)

    for p in subst_25:
        pid = p["p_id"]
        vec: Dict[str, float] = {}
        for t in tok_map[pid]:
            if t in rare_vocab:
                vec[t] = idf[t]
        for lt in para_lex_tags[pid]:
            if lt in rare_vocab:
                vec[lt] = idf[lt] * 1.4
        norm = math.sqrt(sum(v * v for v in vec.values()))
        para_vecs[pid] = vec
        para_norms[pid] = norm
        for t in vec:
            inverted_index[t].append(pid)

    # Sort orphans in doc order for deterministic bridging
    orphans_25.sort(key=lambda p: p_order[p["p_id"]])
    bridge_details = []

    for op in orphans_25:
        opid = op["p_id"]
        if live_deg[opid] > 0:
            continue
        ovec = para_vecs[opid]
        onorm = para_norms[opid]
        if not ovec or onorm == 0:
            continue
        osec = op.get("section", "")

        # Gather candidate paragraphs from OTHER sections sharing at least 1 rare term
        shared_counts = Counter()
        for t in ovec:
            for cpid in inverted_index[t]:
                if cpid != opid and p_by_id[cpid].get("section", "") != osec:
                    shared_counts[cpid] += 1

        best = None
        for cpid, scount in shared_counts.items():
            if scount < MIN_BRIDGE_SHARED_TERMS:
                continue
            cnorm = para_norms[cpid]
            if cnorm == 0:
                continue
            cvec = para_vecs[cpid]
            shared_terms = [t for t in ovec if t in cvec]
            dot = sum(ovec[t] * cvec[t] for t in shared_terms)
            cosine = dot / (onorm * cnorm)
            idf_sum = sum(idf[t] for t in shared_terms)
            # Count distinct morphological stems so variants (assume/assuming) don't double-count
            distinct_stems = {
                t if t.startswith("LEX::") else t[:5]
                for t in shared_terms
            }
            n_stems = len(distinct_stems)
            strong_pair = (
                n_stems >= MIN_BRIDGE_SHARED_TERMS
                and cosine >= MIN_BRIDGE_COSINE
                and idf_sum >= MIN_BRIDGE_IDF_SUM
            )
            strong_multi = (
                n_stems >= MIN_BRIDGE_RELAXED_TERMS
                and cosine >= MIN_BRIDGE_RELAXED_COSINE
                and idf_sum >= MIN_BRIDGE_RELAXED_IDF_SUM
            )
            if not (strong_pair or strong_multi):
                continue
            # Rank by cosine, slight boost for stronger IDF sum
            rank_score = cosine + 0.004 * idf_sum
            cand_tuple = (rank_score, cosine, idf_sum, n_stems, cpid, shared_terms)
            if best is None or cand_tuple > best:
                best = cand_tuple

        if best is not None:
            rank_score, cosine, idf_sum, scount, cpid, shared_terms = best
            # Top 2 distinctive shared terms for label
            top_terms = sorted(shared_terms, key=lambda t: ovec[t] * para_vecs[cpid][t], reverse=True)
            label_terms = [t.replace("LEX::", "") for t in top_terms[:2]]
            concept_label = " / ".join(label_terms)

            # Direction: later -> earlier by docx_idx as depends_on
            if p_order[opid] > p_order[cpid]:
                src, tgt = opid, cpid
            else:
                src, tgt = cpid, opid

            if try_add_edge(
                reason="cross_chapter_semantic_bridge",
                src=src,
                tgt=tgt,
                concept=concept_label,
                etype="depends_on",
                note=f"semantic_bridge(cos={cosine:.3f},idf={idf_sum:.1f},n={scount})",
                min_src_wc=25,
                min_tgt_wc=25,
            ):
                live_deg[src] += 1
                live_deg[tgt] += 1
                bridge_details.append({
                    "orphan": opid,
                    "src": src,
                    "src_sec": p_by_id[src]["section"],
                    "tgt": tgt,
                    "tgt_sec": p_by_id[tgt]["section"],
                    "cos": round(cosine, 3),
                    "idf_sum": round(idf_sum, 1),
                    "terms": [t.replace("LEX::", "") for t in top_terms[:4]],
                })

    # =========================================================================
    # STEP 3: Recompute derived graph fields & stats
    # =========================================================================
    final_edges = kept_edges + new_edges

    # Final sanity checks on edge invariants
    final_seen = set()
    for e in final_edges:
        assert e["source"] in p_by_id and e["target"] in p_by_id, f"Dangling edge: {e}"
        assert e["source"] != e["target"], f"Self-loop: {e}"
        ek = (e["source"], e["target"], str(e.get("concept", "")).lower(), e.get("type", "depends_on"))
        assert ek not in final_seen, f"Duplicate edge: {e}"
        final_seen.add(ek)

    in_deg = Counter()
    out_deg = Counter()
    depends_map: Dict[str, Set[str]] = defaultdict(set)
    sets_up_map: Dict[str, Set[str]] = defaultdict(set)

    for e in final_edges:
        src = e["source"]
        tgt = e["target"]
        etype = e.get("type", "depends_on")
        out_deg[src] += 1
        in_deg[tgt] += 1
        if etype == "foreshadows":
            # Early paragraph (src) foreshadows/sets up late paragraph (tgt)
            sets_up_map[src].add(tgt)
        else:
            # src depends on tgt => tgt sets up src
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
        # Preserve exact original composite_score formula observed across book_graph.json
        p["composite_score"] = round(lbr + min(5.0, ind * 0.35 + outd * 0.15), 2)

    bg["edges"] = final_edges
    stats_after = compute_degree_stats(paragraphs, final_edges)

    if "stats" in bg and isinstance(bg["stats"], dict):
        bg["stats"]["total_edges"] = stats_after["total_edges"]
        bg["stats"]["depends_on_edges"] = stats_after["depends_on_edges"]
        bg["stats"]["foreshadows_edges"] = stats_after["foreshadows_edges"]
        bg["stats"]["zero_degree_paragraphs"] = stats_after["zero_degree_all"]
        bg["stats"]["zero_degree_substantive_wc25"] = stats_after["zero_degree_subst_wc25"]

    # Pre-save assertions
    prose_sha_mem = compute_prose_sha256(paragraphs)
    assert prose_sha_mem == prose_sha_before, (
        f"PROSE SHA MISMATCH IN MEMORY! before={prose_sha_before} after={prose_sha_mem}"
    )
    assert snapshot_non_graph_fields(paragraphs) == non_graph_snap_before, (
        "Non-graph paragraph metadata mutated!"
    )

    # Save cleanly
    with BOOK_GRAPH_PATH.open("w", encoding="utf-8") as f:
        json.dump(bg, f, ensure_ascii=False, indent=2)

    # =========================================================================
    # STEP 4: Re-read from disk & verify ZERO prose mutation
    # =========================================================================
    with BOOK_GRAPH_PATH.open("r", encoding="utf-8") as f:
        bg_check = json.load(f)

    prose_sha_after = compute_prose_sha256(bg_check["paragraphs"])
    assert prose_sha_after == prose_sha_before, (
        f"PROSE SHA MISMATCH ON DISK! before={prose_sha_before} after={prose_sha_after}"
    )
    assert snapshot_non_graph_fields(bg_check["paragraphs"]) == non_graph_snap_before, (
        "Non-graph paragraph metadata mismatch after disk reload!"
    )
    for k, v in top_keys_before.items():
        assert bg_check[k] == v, f"Top-level key {k!r} unexpectedly modified!"

    # Verify derived degree consistency on reloaded file
    c_in = Counter(e["target"] for e in bg_check["edges"])
    c_out = Counter(e["source"] for e in bg_check["edges"])
    for p in bg_check["paragraphs"]:
        pid = p["p_id"]
        assert p["in_degree"] == c_in[pid]
        assert p["out_degree"] == c_out[pid]

    # =========================================================================
    # REPORT
    # =========================================================================
    print("\n" + "=" * 72)
    print("CURATION COMPLETE — VERIFIED ZERO PROSE MUTATION")
    print("=" * 72)
    print(f"PROSE_SHA256_BEFORE : {prose_sha_before}")
    print(f"PROSE_SHA256_AFTER  : {prose_sha_after}")
    print(f"SHA256_MATCH        : {prose_sha_after == prose_sha_before}")
    print(f"NON_GRAPH_FIELDS_OK : True (all 1288 paragraphs verified on disk reload)")

    print("\n--- EDGE COUNTS ---")
    print(f"Total edges     : {stats_before['total_edges']} -> {stats_after['total_edges']} (delta {stats_after['total_edges'] - stats_before['total_edges']:+d})")
    print(f"  depends_on    : {stats_before['depends_on_edges']} -> {stats_after['depends_on_edges']} (delta {stats_after['depends_on_edges'] - stats_before['depends_on_edges']:+d})")
    print(f"  foreshadows   : {stats_before['foreshadows_edges']} -> {stats_after['foreshadows_edges']} (delta {stats_after['foreshadows_edges'] - stats_before['foreshadows_edges']:+d})")
    print(f"Zero-deg (all)  : {stats_before['zero_degree_all']} -> {stats_after['zero_degree_all']} (delta {stats_after['zero_degree_all'] - stats_before['zero_degree_all']:+d})")
    print(f"Zero-deg (wc>=12, non-head): {stats_before['zero_degree_subst_wc12']} -> {stats_after['zero_degree_subst_wc12']} (delta {stats_after['zero_degree_subst_wc12'] - stats_before['zero_degree_subst_wc12']:+d})")
    print(f"Zero-deg (wc>=25, non-head): {stats_before['zero_degree_subst_wc25']} -> {stats_after['zero_degree_subst_wc25']} (delta {stats_after['zero_degree_subst_wc25'] - stats_before['zero_degree_subst_wc25']:+d})")

    print(f"\n--- REMOVED JUNK EDGES (total={sum(removed_counts.values())}) ---")
    for k, v in removed_counts.most_common():
        print(f"  {k}: {v}")

    print(f"\n--- ADDED MEANINGFUL EDGES (total={sum(added_counts.values())}) ---")
    for k, v in added_counts.most_common():
        print(f"  {k}: {v}")

    print("\n--- SAMPLE ADDED: prerequisite_chain ---")
    for e in added_samples["prerequisite_chain"][:5]:
        print(f"  {e['source']}({p_by_id[e['source']]['section']}) -> {e['target']}({p_by_id[e['target']]['section']}) [{e['concept']}] {e.get('note','')}")

    print("\n--- SAMPLE ADDED: lexicon_ref_depends_on ---")
    for e in added_samples["lexicon_ref_depends_on"][:5]:
        print(f"  {e['source']}({p_by_id[e['source']]['section']}) -> {e['target']}({p_by_id[e['target']]['section']}) [{e['concept']}]")

    print("\n--- SAMPLE ADDED: early_chapter_foreshadows (all) ---")
    for e in new_edges:
        if e.get("type") == "foreshadows":
            print(f"  {e['source']}({p_by_id[e['source']]['section']}) -> {e['target']}({p_by_id[e['target']]['section']}) [{e['concept']}] {e.get('note','')}")

    print(f"\n--- ALL SEMANTIC BRIDGE EDGES (count={len(bridge_details)}) ---")
    for b in bridge_details:
        s_sum = p_by_id[b["src"]]["summary"][:60]
        t_sum = p_by_id[b["tgt"]]["summary"][:60]
        print(f"  {b['src']}({b['src_sec']}) -> {b['tgt']}({b['tgt_sec']}) cos={b['cos']} idf={b['idf_sum']} terms={b['terms']}")
        print(f"    src: {s_sum}")
        print(f"    tgt: {t_sum}")

    print("\n--- TOP 15 HUBS (by composite_score, then in_degree) ---")
    top_hubs = sorted(
        bg_check["paragraphs"],
        key=lambda p: (p["composite_score"], p["in_degree"], p["out_degree"]),
        reverse=True,
    )[:15]
    for p in top_hubs:
        print(f"  {p['p_id']} ({p['section']}) lbr={p['load_bearing_rank']} in={p['in_degree']} out={p['out_degree']} score={p['composite_score']} | {p['summary'][:60]}")

    # Check degree distribution of new graph
    degs = [p["in_degree"] + p["out_degree"] for p in bg_check["paragraphs"] if not is_heading_node(p)]
    degs.sort()
    avg_deg = sum(degs) / max(1, len(degs))
    med_deg = degs[len(degs) // 2] if degs else 0
    print(f"\nNon-heading degree stats: n={len(degs)}, avg={avg_deg:.2f}, median={med_deg}, max={degs[-1] if degs else 0}")

    # List remaining substantive wc>=25 orphans (if any)
    rem_orphans = [
        p for p in bg_check["paragraphs"]
        if not is_heading_node(p) and int(p.get("word_count", 0)) >= 25 and (p["in_degree"] + p["out_degree"] == 0)
    ]
    print(f"Remaining zero-degree wc>=25 orphans: {len(rem_orphans)}")
    if rem_orphans:
        print("  by section:", dict(Counter(p["section"] for p in rem_orphans)))


if __name__ == "__main__":
    main()
