#!/usr/bin/env python3
"""
Builds the flagship single-file HTML5 web app:
ANTI-PHILOSOPHY_Manuscript_Command_Center.html

Integrates all 6 orchestral workstreams:
  Tab 1: Neural Graph (Force Physics + Radial Ego Lens + Chapter Constellation + Concept Web)
  Tab 2: Mental Models Lab (55 original frameworks + 12 backbone pillars + 4 SVG schematics + Trap Matcher)
  Tab 3: Para X-Ray (1-Paragraph Deep Analysis + Annotated Prose + Blast Radius + Live Edit & SHA-256)
  Tab 4: Line Lab (6,798 lines / 1,493 Key Lines + Rhetorical Rhythm Strip + Significance Dossier + Echoes)
  Tab 5: Manuscript Reader (Full 111,199-word book with P-ID gutters, Voice-Locks & Concept X-Ray)
  Tab 6: Atlas & Dojo (18x18 Heatmap, v29 Seam Triage, 122 Thinkers, 3 Reading Tracks, 108-Pillar 3D Dojo)
"""
import base64
import json
from collections import defaultdict
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SUITE = REPO_ROOT / "data"
WAVE3 = REPO_ROOT / "data"
MODS = REPO_ROOT / "src"
OUT_HTML = REPO_ROOT / "dist" / "index.html"

SECTION_ORDER = [
    "AN", "INTRO", "CH01", "CH02", "CH03", "CH04", "CH05", "CH06", "CH07",
    "CH08", "CH09", "CH10", "CH11", "CH12", "CH13", "CH14", "EPILOGUE", "CHEAT"
]

DOMAIN_MAP = {
    "Academic Slop": "method", "Anti-Pedestalization of Wisdom": "method",
    "Anti-Philosophy": "method", "Philosophy 2.0": "method",
    "Survive a Bad Week (Epistemic Stress-Test)": "method", "Never-Name-Drop Rule": "method",
    "Operating System Metaphor (Mac vs Windows)": "method", "Philosophymaxxing / Purple Pill": "method",
    "Fight of Logic vs Fight of Will": "epistemic", "Apathetic, Agnostic, Atheist": "epistemic",
    "Difficulty as Evidence": "epistemic", "Error Blindness": "epistemic",
    "Parasitic Atheism": "epistemic", "Meta-thinking / Metacognition": "epistemic",
    "Neurotypical (Author's Usage)": "epistemic", "Performative Religious Crowd": "epistemic",
    "The Missing If": "normative", "Non-Cruelty from Strength": "normative",
    "Copetibilism": "normative", "Practical Control vs. Ultimate Moral Responsibility": "normative",
    "Subject-mode feedback loop": "normative", "Three Buckets of Meaning": "normative",
    "Two-Track Moral Talk (Hybrid Expressivism with Pragmatic Fictionalism)": "normative",
    "Mode R": "mmp", "Mode S": "mmp", "Mode N": "mmp", "MMP (Mixed Martial Philosophy)": "mmp",
    "Integrity Threshold": "mmp", "Controlled Madness": "mmp", "Switch Protocol": "mmp",
    "Unbundling Philosophy": "mmp", "Mode Hopping on Credit": "mmp", "Spectator Nihilism": "mmp",
    "Productive Suffering": "compass", "Dopameter (-Z / +Z)": "compass", "Crooked Compass": "compass",
    "SOM Engine": "compass", "Shorting the Finish Line": "compass", "Two-Part Litmus Test": "compass",
    "Replacement Rule": "compass", "The Crooked Compass": "compass", "Asymmetric Risk-Sizing": "compass",
    "Chosen Suffering / Productive Suffering": "compass", "Four People in Every Room": "compass",
    "Net Candlestick Accounting": "compass", "Sovereign Realist": "compass",
    "Ethical Retronomy": "temporal", "Temporal Debt": "temporal", "Temporal Exploitation": "temporal",
    "Temporal Inheritance": "temporal", "Continuity Switch": "temporal",
    "Psychological Apoptosis": "temporal", "Horizontal Limit": "temporal",
    "Retroactive Autonomy": "temporal", "Individuation Wall": "temporal",
}

DIAGRAM_HINTS = {
    "Mode S": "triad", "Mode N": "triad", "Mode R": "triad",
    "MMP (Mixed Martial Philosophy)": "triad", "Three Buckets of Meaning": "triad",
    "Apathetic, Agnostic, Atheist": "triad", "Temporal Debt": "triad",
    "Temporal Exploitation": "triad", "Temporal Inheritance": "triad",
    "Academic Slop": "funnel", "Survive a Bad Week (Epistemic Stress-Test)": "funnel",
    "Never-Name-Drop Rule": "funnel", "Two-Part Litmus Test": "funnel",
    "Error Blindness": "funnel", "Fight of Logic vs Fight of Will": "funnel",
    "The Missing If": "funnel", "Dopameter (-Z / +Z)": "funnel",
}

DIAGNOSTIC_TRAPS = [
    {"id": "tribal_identity", "label": "Stuck in tribal identity", "symptom": "Performing beliefs for approval instead of testing them privately.",
     "models": ["Performative Religious Crowd", "Parasitic Atheism", "Four People in Every Room", "Sovereign Realist", "Crooked Compass"]},
    {"id": "overthinking", "label": "Overthinking without action", "symptom": "Endless conceptual looping with zero contact with consequence.",
     "models": ["Mode R", "Switch Protocol", "Survive a Bad Week (Epistemic Stress-Test)", "Spectator Nihilism", "Shorting the Finish Line"]},
    {"id": "academic_jargon", "label": "Academic jargon trap", "symptom": "Hiding weak thinking behind citations, prestige, or obscure terminology.",
     "models": ["Academic Slop", "Never-Name-Drop Rule", "Anti-Pedestalization of Wisdom", "Philosophy 2.0", "Unbundling Philosophy"]},
    {"id": "ego_defense", "label": "Ego defense & rationalization", "symptom": "Protecting self-image by bending logic, blaming others, or lying to yourself.",
     "models": ["Crooked Compass", "Fight of Logic vs Fight of Will", "Replacement Rule", "Error Blindness", "Copetibilism"]},
    {"id": "conflicting_frameworks", "label": "Conflicting frameworks", "symptom": "Trying to force one philosophy (Stoic vs Nietzschean vs Pragmatist) onto every problem.",
     "models": ["MMP (Mixed Martial Philosophy)", "Mode S", "Mode N", "Mode R", "Integrity Threshold", "Mode Hopping on Credit"]},
    {"id": "past_sunk_cost", "label": "Haunted by past damage", "symptom": "Either exploiting your future self or treating past pain as permanent defeat.",
     "models": ["Ethical Retronomy", "Temporal Debt", "Temporal Exploitation", "Temporal Inheritance", "Productive Suffering", "Retroactive Autonomy"]},
]

def safe_json_script(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

def build_mental_models(lex, bg):
    para_map = {p["p_id"]: p for p in bg["paragraphs"]}
    se = lex.get("semantic_enrichment", {})
    pg = se.get("prerequisite_graph", {})

    downstream = defaultdict(list)
    for target, node in pg.items():
        for pr in node.get("prerequisites", []):
            downstream[pr["term"]].append(target)

    contrasts = defaultdict(list)
    for c in se.get("contrasts_with", []):
        terms = c.get("terms", [])
        for t in terms:
            for other in terms:
                if other != t:
                    contrasts[t].append({"term": other, "axis": c.get("axis", ""), "section": c.get("section", "")})

    backbone_cats = {"cognitive_science", "psychoanalysis", "indian_philosophy"}
    selected = [
        e for e in lex.get("entries", [])
        if e.get("category") == "original_framework"
        or (e.get("category") in backbone_cats and e.get("spine_tier") == "pillar")
    ]

    models = []
    for e in selected:
        t = e["term"]
        def_pid = e.get("defining_p_id")
        def_sec = e.get("defining_section")
        ref_pids = list(dict.fromkeys((e.get("introduced_in_pids") or []) + (e.get("referenced_in_pids") or [])))
        footprint = {s: 0 for s in SECTION_ORDER}
        if def_sec in footprint:
            footprint[def_sec] += 1
        for pid in ref_pids:
            sec = para_map.get(pid, {}).get("section")
            if sec in footprint:
                footprint[sec] += 1
        models.append({
            "term": t,
            "aliases": e.get("aliases", []),
            "category": e.get("category", "original_framework"),
            "domain": DOMAIN_MAP.get(t, f"backbone_{e.get('category', 'other')}"),
            "diagram_type": DIAGRAM_HINTS.get(t, "constellation"),
            "spine_tier": e.get("spine_tier"),
            "defining_p_id": def_pid,
            "defining_line_id": e.get("defining_line_id"),
            "defining_section": def_sec,
            "defining_line_text": e.get("defining_line_text", ""),
            "crisp_definition": e.get("crisp_definition", e.get("definition", "")),
            "book_role": e.get("book_role", ""),
            "cheat_sheet_p_id": e.get("cheat_sheet_p_id"),
            "cheat_sheet_definition": e.get("cheat_sheet_definition") or e.get("cheat_sheet_text") or "",
            "reference_count": e.get("reference_count", 0),
            "appearances": [
                {"p_id": pid, "section": para_map.get(pid, {}).get("section", "?"), "summary": para_map.get(pid, {}).get("summary", "")[:140]}
                for pid in ref_pids[:18]
            ],
            "prerequisites": [p["term"] for p in pg.get(t, {}).get("prerequisites", [])][:6],
            "downstream": list(dict.fromkeys(downstream.get(t, [])))[:6],
            "contrasts": contrasts.get(t, [])[:4],
            "footprint": [footprint[s] for s in SECTION_ORDER],
        })

    return {
        "section_order": SECTION_ORDER,
        "domains": [
            {"id": "method", "label": "Philosophy 2.0 & Method"},
            {"id": "epistemic", "label": "Epistemic Filters"},
            {"id": "normative", "label": "Free Will & Ethics"},
            {"id": "mmp", "label": "MMP Operating System"},
            {"id": "compass", "label": "Compass & Suffering"},
            {"id": "temporal", "label": "Temporal Ethics"},
            {"id": "backbone_indian_philosophy", "label": "Indian Philosophy"},
            {"id": "backbone_cognitive_science", "label": "Cognitive Science"},
            {"id": "backbone_psychoanalysis", "label": "Psychoanalysis"},
        ],
        "diagnostic_traps": DIAGNOSTIC_TRAPS,
        "models": sorted(models, key=lambda m: (-m["reference_count"], m["term"])),
    }

def main():
    bg = json.loads((SUITE / "book_graph.json").read_text(encoding="utf-8"))
    lex = json.loads((SUITE / "master_lexicon_v2.json").read_text(encoding="utf-8"))
    seams_data = json.loads((WAVE3 / "02_structural_seams_and_orphans.json").read_text(encoding="utf-8"))
    mech_data = json.loads((WAVE3 / "01_mechanical_patches.json").read_text(encoding="utf-8"))
    comp_data = json.loads((WAVE3 / "10_reader_companion_and_index.json").read_text(encoding="utf-8"))

    mental_models = build_mental_models(lex, bg)
    seed_intel_path = SUITE / 'phase3_seed_intel.json'
    seed_intel = json.loads(seed_intel_path.read_text(encoding='utf-8')) if seed_intel_path.exists() else []
    para_intel_path = SUITE / 'para_intel_1288.json'
    para_intel = json.loads(para_intel_path.read_text(encoding='utf-8')) if para_intel_path.exists() else {}
    triage_path = SUITE / 'work_mode_para_triage.json'
    work_mode_triage = json.loads(triage_path.read_text(encoding='utf-8')) if triage_path.exists() else {}

    # Compact triage (4 seams + 4 voice-locked proposals + 3 orphan trims)
    triage = []
    for sm in seams_data.get("structural_seams", []):
        triage.append({
            "id": sm.get("seam_id", "SEAM"), "kind": "Structural Seam",
            "title": sm.get("title", ""), "pids": sm.get("source_pids", [])[:3],
            "diag": sm.get("diagnosis", "")
        })
    for pr in mech_data.get("approval_required_proposals", []):
        triage.append({
            "id": pr.get("proposal_id", "PROP"), "kind": "Voice-Locked Proposal",
            "title": pr.get("issue_type", pr.get("section", "Proposal")),
            "pids": [pr.get("p_id")] if pr.get("p_id") else [],
            "diag": pr.get("reason", pr.get("diagnosis", pr.get("original_excerpt", "")))
        })
    for orph in seams_data.get("orphan_audit_classified", []):
        if orph.get("classification") == "TRIM_CANDIDATE":
            triage.append({
                "id": f"TRIM-{orph.get('p_id', '')[:5]}", "kind": "Orphan Trim",
                "title": f"{orph.get('section', '')} Orphan Trim Candidate",
                "pids": [orph.get("p_id")],
                "diag": orph.get("reason", orph.get("rationale", ""))
            })

    thinkers = [
        {"n": th.get("name", ""), "d": th.get("discipline", ""), "st": th.get("stance", "Referenced"),
         "m": th.get("mention_count", th.get("mentions", 0)), "pids": th.get("p_ids", [])[:8]}
        for th in comp_data.get("thinker_index", [])
    ]
    tracks = [
        {"id": f"tr_{i+1}", "name": tr.get("name") or tr.get("title") or f"Track {i+1}",
         "desc": tr.get("description") or tr.get("goal") or "",
         "stops": [{"pid": st.get("p_id", ""), "sec": st.get("section", ""), "why": st.get("why") or st.get("role_in_track") or st.get("summary") or ""} for st in tr.get("stops", [])]}
        for i, tr in enumerate(comp_data.get("reading_tracks", []))
    ]
    anki_cards = [
        {"front": e["term"], "back": e.get("crisp_definition") or e.get("cheat_sheet_definition") or e.get("book_role") or "",
         "cat": e.get("category", "pillar"), "pid": e.get("defining_p_id") or ""}
        for e in lex.get("entries", []) if e.get("spine_tier") == "pillar"
    ]

    # Inline any paragraph image markers ("ASSET:filename.jpg") as data URIs
    assets_dir = REPO_ROOT / "assets"
    mime_map = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
    for _p in bg["paragraphs"]:
        _img = _p.get("image")
        if isinstance(_img, str) and _img.startswith("ASSET:"):
            _name = _img.split(":", 1)[1].strip()
            _path = assets_dir / _name
            if _path.is_file():
                _mime = mime_map.get(_path.suffix.lower(), "image/jpeg")
                _b64 = base64.b64encode(_path.read_bytes()).decode("ascii")
                _p["image"] = f"data:{_mime};base64,{_b64}"
                print(f"Inlined image asset {_name} ({len(_b64):,} b64 chars) into {_p['p_id']}")

    # Slim book_graph slightly (strip zone_structural_notes & audit to save space, keep all paras & lines)
    bg_slim = {
        "manuscript": bg.get("manuscript", "ANTI-PHILOSOPHY v28"),
        "stats": bg.get("stats", {}),
        "zone_structural_notes": bg.get("zone_structural_notes", {}),
        "paragraphs": bg["paragraphs"],
        "edges": bg["edges"],
        "lexicon": bg["lexicon"],
    }

    # Build prereq/contrast lookup for GraphEngine Concept Web
    se = lex.get("semantic_enrichment", {})
    pg = se.get("prerequisite_graph", {})
    prereq_lookup = {k.lower(): [x["term"] for x in v.get("prerequisites", [])] for k, v in pg.items()}
    contrast_lookup = defaultdict(list)
    for c in se.get("contrasts_with", []):
        ts = c.get("terms", [])
        for a in ts:
            for b in ts:
                if a != b:
                    contrast_lookup[a.lower()].append(b)

    atlas_bundle = {
        "triage": triage,
        "thinkers": thinkers,
        "tracks": tracks,
        "ankiCards": anki_cards,
        "prereqLookup": prereq_lookup,
        "contrastLookup": dict(contrast_lookup),
    }

    js_graph = (MODS / "graph_engine.js").read_text(encoding="utf-8")
    js_models = (MODS / "mental_models_view.js").read_text(encoding="utf-8")
    js_xray = (MODS / "para_xray_view.js").read_text(encoding="utf-8")
    js_linelab = (MODS / "line_analysis_view.js").read_text(encoding="utf-8")
    js_manuscript = (MODS / "manuscript_atlas_view.js").read_text(encoding="utf-8")
    js_cloud = (MODS / "cloud_sync.js").read_text(encoding="utf-8")
    js_dock = (MODS / "command_dock.js").read_text(encoding="utf-8")
    js_dialectic = (MODS / "dialectic_sources_view.js").read_text(encoding="utf-8")
    css_lux = (MODS / "atelier_lux_theme.css").read_text(encoding="utf-8")
    js_tts = (MODS / "tts_studio_engine.js").read_text(encoding="utf-8")
    js_ux = (MODS / "atelier_ux_engine.js").read_text(encoding="utf-8")
    js_surgery = (MODS / "prose_surgery_engine.js").read_text(encoding="utf-8")
    js_intuit = (MODS / "atelier_intuitiveness_engine.js").read_text(encoding="utf-8")
    js_graph_phys = (MODS / "alien_graph_physics.js").read_text(encoding="utf-8")
    js_arg_xray = (MODS / "alien_argument_xray.js").read_text(encoding="utf-8")
    js_alien = (MODS / "atelier_alien_lab.js").read_text(encoding="utf-8")
    js_work_mode_composer = (MODS / "work_mode_composer.js").read_text(encoding="utf-8")
    js_work_mode = (MODS / "work_mode_engine.js").read_text(encoding="utf-8")
    js_work_mode_lab = (MODS / "work_mode_lab.js").read_text(encoding="utf-8")
    js_sov_prompt = (MODS / "sovereign_finitude_prompt.js").read_text(encoding="utf-8")
    js_voice_prompt = (MODS / "prabhat_voice_prompt.js").read_text(encoding="utf-8")
    js_work_mode_intel = (MODS / "work_mode_intel.js").read_text(encoding="utf-8")
    js_work_mode_power = (MODS / "work_mode_power.js").read_text(encoding="utf-8")
    css_work_mode = (MODS / "work_mode.css").read_text(encoding="utf-8")
    css_work_mode_v7 = (MODS / "work_mode_v7.css").read_text(encoding="utf-8")
    js_work_mode_triage_hud = (MODS / "work_mode_triage_hud.js").read_text(encoding="utf-8")
    js_work_mode_flow_tools = (MODS / "work_mode_flow_tools.js").read_text(encoding="utf-8")
    css_work_mode_v8 = (MODS / "work_mode_v8.css").read_text(encoding="utf-8")
    js_work_mode_inline_studio = (MODS / "work_mode_inline_studio.js").read_text(encoding="utf-8")
    js_work_mode_session_export = (MODS / "work_mode_session_export.js").read_text(encoding="utf-8")
    css_hyper = (MODS / "hyper_atelier_theme.css").read_text(encoding="utf-8")
    js_synaptic = (MODS / "synaptic_hud_engine.js").read_text(encoding="utf-8")
    js_quantum = (MODS / "quantum_manuscript_engine.js").read_text(encoding="utf-8")
    js_oracle = (MODS / "oracle_autopilot.js").read_text(encoding="utf-8")

    # Inline all bundled local variable woff2 webfonts as base64 @font-face rules
    fonts_dir = REPO_ROOT / "assets" / "fonts"
    manifest_path = fonts_dir / "manifest.json"
    font_face_blocks = []
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        for entry in manifest:
            woff_path = fonts_dir / entry["file"]
            if not woff_path.exists():
                continue
            b64 = base64.b64encode(woff_path.read_bytes()).decode("ascii")
            font_face_blocks.append(
                f"@font-face {{\n"
                f"  font-family: '{entry['family']}';\n"
                f"  font-style: {entry.get('style', 'normal')};\n"
                f"  font-weight: {entry.get('weight', '400')};\n"
                f"  font-display: {entry.get('display', 'swap')};\n"
                f"  src: url(data:font/woff2;base64,{b64}) format('woff2');\n"
                f"  unicode-range: {entry.get('unicodeRange', 'U+0000-00FF')};\n"
                f"}}"
            )
    css_local_fonts = "\n".join(font_face_blocks)
    print(f"Inlined {len(font_face_blocks)} local woff2 font faces ({len(css_local_fonts):,} chars)")

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ANTI-PHILOSOPHY v28 — Manuscript Command Center</title>
  <style id="local-webfonts">{css_local_fonts}</style>
  <style id="obsidian-editorial-atelier">
    :root {{
      --bg-canvas: #08090d;
      --bg-panel: #0f1117;
      --bg-panel-glass: rgba(15, 17, 23, 0.82);
      --bg-card: #151822;
      --bg-card-hover: #1b1f2c;
      --bg-card-active: #1f2433;
      --bg-input: #0b0d13;
      --border-hairline: rgba(255, 255, 255, 0.06);
      --border-subtle: rgba(255, 255, 255, 0.09);
      --border-strong: rgba(255, 255, 255, 0.15);
      --ink-prose: #ece7dd;
      --ink-primary: #f4f1ea;
      --ink-secondary: #a0a6b8;
      --ink-muted: #636a7e;
      --accent-gold: #f5b942;
      --accent-gold-dim: rgba(245, 185, 66, 0.13);
      --accent-cyan: #38bdf8;
      --accent-cyan-dim: rgba(56, 189, 248, 0.13);
      --accent-rose: #fb7185;
      --accent-rose-dim: rgba(251, 113, 133, 0.13);
      --accent-mint: #34d399;
      --accent-mint-dim: rgba(52, 211, 153, 0.13);
      --accent-violet: #a78bfa;
      --accent-violet-dim: rgba(167, 139, 250, 0.13);
      --font-serif: "Newsreader", "Iowan Old Style", Georgia, serif;
      --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      --topbar-h: 56px;
      --radius-sm: 8px;
      --radius-md: 12px;
      --radius-lg: 16px;
      --radius-pill: 999px;
      --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
    }}
    *, *::before, *::after {{ box-sizing: border-box; }}
    html, body {{
      margin: 0; padding: 0; height: 100%; background: var(--bg-canvas); color: var(--ink-primary);
      font-family: var(--font-sans); font-size: 14px; line-height: 1.5; -webkit-font-smoothing: antialiased;
    }}
    body {{
      background-image:
        radial-gradient(1200px 520px at 14% -10%, rgba(245, 185, 66, 0.055), transparent 60%),
        radial-gradient(900px 440px at 86% -8%, rgba(56, 189, 248, 0.045), transparent 60%);
      background-attachment: fixed;
    }}
    * {{ scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.14) transparent; }}
    .atelier-topbar {{
      position: sticky; top: 0; z-index: 100; height: var(--topbar-h); display: flex; align-items: center;
      justify-content: space-between; gap: 12px; padding: 0 18px;
      background: var(--bg-panel-glass); backdrop-filter: blur(18px) saturate(145%); -webkit-backdrop-filter: blur(18px) saturate(145%);
      border-bottom: 1px solid var(--border-hairline); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }}
    .atelier-brand {{ display: flex; align-items: center; gap: 10px; flex-shrink: 0; cursor: pointer; text-decoration: none; color: inherit; }}
    .atelier-brand-mark {{
      width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px;
      background: linear-gradient(145deg, rgba(245, 185, 66, 0.18), rgba(21, 24, 34, 0.92));
      border: 1px solid rgba(245, 185, 66, 0.38); box-shadow: 0 0 18px rgba(245, 185, 66, 0.14);
    }}
    .atelier-brand-name {{ font-family: var(--font-serif); font-size: 15px; font-weight: 600; letter-spacing: 0.04em; color: var(--ink-prose); white-space: nowrap; }}
    .atelier-brand-badge {{
      font-family: var(--font-mono); font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: var(--radius-pill);
      color: var(--accent-gold); background: var(--accent-gold-dim); border: 1px solid rgba(245, 185, 66, 0.32);
    }}
    .atelier-tabs {{
      display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px;
      background: rgba(8, 9, 13, 0.78); border: 1px solid var(--border-hairline); overflow-x: auto; scrollbar-width: none;
    }}
    .atelier-tabs::-webkit-scrollbar {{ display: none; }}
    .atelier-tab-btn {{
      appearance: none; border: 1px solid transparent; background: transparent; color: var(--ink-secondary);
      font-family: var(--font-sans); font-size: 12px; font-weight: 500; padding: 6px 11px; border-radius: 7px;
      display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; cursor: pointer; transition: all 150ms ease;
    }}
    .atelier-tab-btn .tab-idx {{ font-family: var(--font-mono); font-size: 10px; color: var(--ink-muted); }}
    .atelier-tab-btn:hover {{ color: var(--ink-primary); background: rgba(255, 255, 255, 0.045); }}
    .atelier-tab-btn.is-active {{
      color: var(--ink-primary); background: linear-gradient(180deg, #1d2130 0%, #151822 100%);
      border-color: var(--border-strong); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.08);
    }}
    .atelier-tab-btn.is-active .tab-idx {{ color: var(--accent-gold); }}
    .cmd-trigger {{
      appearance: none; display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px;
      border-radius: 8px; background: rgba(21, 24, 34, 0.85); border: 1px solid var(--border-subtle);
      color: var(--ink-secondary); font-size: 12px; cursor: pointer; transition: all 150ms ease;
    }}
    .cmd-trigger:hover {{ color: var(--ink-primary); border-color: rgba(245, 185, 66, 0.4); }}
    .cmd-kbd {{ font-family: var(--font-mono); font-size: 10px; color: var(--ink-muted); background: rgba(8,9,13,0.85); border: 1px solid var(--border-subtle); border-radius: 5px; padding: 1px 5px; }}
    .atelier-tab {{ display: none; min-height: calc(100vh - var(--topbar-h)); width: 100%; padding: 16px 20px 32px; }}
    .atelier-tab.is-active {{ display: block; animation: tabIn 200ms var(--ease-out) forwards; padding-bottom: 168px; }}
    #tab-graph.atelier-tab {{ padding: 0; height: calc(100vh - var(--topbar-h)); }}
    @keyframes tabIn {{ from {{ opacity: 0; transform: translateY(4px); }} to {{ opacity: 1; transform: translateY(0); }} }}
    .mono-id {{
      font-family: var(--font-mono); font-size: 11px; color: var(--ink-secondary);
      background: rgba(255, 255, 255, 0.04); border: 1px solid var(--border-hairline); border-radius: 5px; padding: 1px 6px;
    }}
    .semantic-pill {{
      display: inline-flex; align-items: center; gap: 5px; font-family: var(--font-mono); font-size: 10px; font-weight: 600;
      text-transform: uppercase; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--border-subtle);
    }}
    .semantic-pill.is-gold {{ color: var(--accent-gold); background: var(--accent-gold-dim); border-color: rgba(245,185,66,0.32); }}
    .semantic-pill.is-mint {{ color: var(--accent-mint); background: var(--accent-mint-dim); border-color: rgba(52,211,153,0.32); }}
    /* Command Palette */
    .command-backdrop {{
      position: fixed; inset: 0; z-index: 900; display: none; align-items: flex-start; justify-content: center;
      padding: min(11vh, 90px) 16px 24px; background: rgba(4, 5, 9, 0.74); backdrop-filter: blur(8px);
    }}
    .command-backdrop.is-open {{ display: flex; }}
    .command-modal {{
      width: 100%; max-width: 680px; border-radius: 16px; background: rgba(15, 17, 23, 0.97);
      border: 1px solid var(--border-strong); box-shadow: 0 24px 64px rgba(0,0,0,0.68); overflow: hidden;
      display: flex; flex-direction: column; max-height: min(74vh, 580px);
    }}
    .command-search-row {{ display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-bottom: 1px solid var(--border-hairline); background: rgba(8,9,13,0.55); }}
    .command-input {{ flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink-primary); font-size: 15px; }}
    .command-results {{ flex: 1; overflow-y: auto; padding: 6px; }}
    .command-item {{
      display: flex; align-items: flex-start; gap: 11px; padding: 9px 11px; border-radius: 8px;
      cursor: pointer; border: 1px solid transparent;
    }}
    .command-item:hover, .command-item.is-selected {{ background: var(--bg-card-hover); border-color: rgba(56,189,248,0.28); }}
    .command-item-badge {{
      flex-shrink: 0; min-width: 62px; text-align: center; font-family: var(--font-mono); font-size: 9.5px; font-weight: 600;
      text-transform: uppercase; padding: 2px 6px; border-radius: 5px;
    }}
    .badge-para {{ color: var(--accent-cyan); background: var(--accent-cyan-dim); }}
    .badge-line {{ color: var(--accent-gold); background: var(--accent-gold-dim); }}
    .badge-model {{ color: var(--accent-mint); background: var(--accent-mint-dim); }}
    .badge-thinker {{ color: var(--accent-rose); background: var(--accent-rose-dim); }}
    .toast-stack {{ position: fixed; right: 18px; bottom: 18px; z-index: 1000; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }}
    .toast {{
      pointer-events: auto; padding: 10px 14px; border-radius: 9px; background: rgba(21,24,34,0.96);
      border: 1px solid var(--border-strong); border-left: 3px solid var(--accent-cyan); color: var(--ink-prose);
      font-size: 12.5px; box-shadow: 0 10px 28px rgba(0,0,0,0.48);
    }}
    .toast.is-mint {{ border-left-color: var(--accent-mint); }}
    .toast.is-gold {{ border-left-color: var(--accent-gold); }}
    @media (max-width: 1120px) {{ .atelier-brand-name {{ display: none; }} }}
  </style>
  <style id="atelier-lux-v3">{css_lux}</style>
  <style id="work-mode-css">{css_work_mode}</style>
  <style id="work-mode-v7-css">{css_work_mode_v7}</style>
  <style id="work-mode-v8-css">{css_work_mode_v8}</style>
  <style id="hyper-atelier-v5">{css_hyper}</style>
</head>
<body>
  <header class="atelier-topbar" role="banner">
    <a class="atelier-brand" href="#graph" id="brand-home">
      <span class="atelier-brand-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M12 2.5L20 12L12 21.5L4 12L12 2.5Z" stroke="#f5b942" stroke-width="1.6" stroke-linejoin="round"/>
          <circle cx="12" cy="12" r="2.7" fill="#f5b942"/>
        </svg>
      </span>
      <span class="atelier-brand-name">ANTI-PHILOSOPHY</span>
      <span class="atelier-brand-badge">v28 STUDIO</span>
    </a>

    <button type="button" class="wm-launch-btn" id="wm-launch-btn" title="Open Work Mode: focused reader, read-aloud, edit commands (W)">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
        <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H12v16h5.5a2.5 2.5 0 0 1 2.5 2.5V5.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
      </svg>
      <span class="wm-launch-text">
        <span class="wm-launch-title">Work Mode</span>
        <span class="wm-launch-sub">Reader · TTS · Commands</span>
      </span>
    </button>

    <nav class="atelier-tabs" role="tablist">
      <button class="atelier-tab-btn is-active" data-tab="graph"><span class="tab-idx">1.</span><span class="tab-label">Neural Graph</span><span class="tab-short">Graph</span></button>
      <button class="atelier-tab-btn" data-tab="models"><span class="tab-idx">2.</span><span class="tab-label">Mental Models</span><span class="tab-short">Models</span></button>
      <button class="atelier-tab-btn" data-tab="xray"><span class="tab-idx">3.</span><span class="tab-label">Para X-Ray</span><span class="tab-short">X-Ray</span></button>
      <button class="atelier-tab-btn" data-tab="linelab"><span class="tab-idx">4.</span><span class="tab-label">Line Lab</span><span class="tab-short">Lines</span></button>
      <button class="atelier-tab-btn" data-tab="manuscript"><span class="tab-idx">5.</span><span class="tab-label">Manuscript</span><span class="tab-short">Script</span></button>
      <button class="atelier-tab-btn" data-tab="atlas"><span class="tab-idx">6.</span><span class="tab-label">Atlas &amp; Dojo</span><span class="tab-short">Atlas</span></button>
      <button class="atelier-tab-btn" data-tab="dialectic"><span class="tab-idx">7.</span><span class="tab-label">Dialectic &amp; Sources</span><span class="tab-short">Sources</span></button>
    </nav>

    <div class="atelier-util-cluster" style="display:flex;align-items:center;gap:5px;flex-shrink:0;">
      <button type="button" class="cmd-trigger" id="open-quantum-btn" title="Quantum Lab: 85k Surgeon, DNA Radar, Voltage ECG, Cross-Exam, Tracks (Alt+Q)" style="padding:0 8px;height:30px;gap:4px;" aria-label="Open Quantum Lab">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z"/></svg>
      </button>
      <button type="button" class="cmd-trigger" id="open-oracle-btn" title="Oracle Health &amp; Echo Engine: Scorecard, Repetition Finder, Lifecycle Gantt, Macros (Alt+E)" style="padding:0 8px;height:30px;gap:4px;" aria-label="Open Oracle Engine">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-6"/></svg>
      </button>
      <button type="button" class="cmd-trigger" id="open-pins-btn" title="Pinned Argument Scratchpad &amp; Compare-2 (Alt+P)" style="padding:0 8px;height:30px;" aria-label="Open Pinned Scratchpad">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
      </button>
      <button type="button" class="cmd-trigger" id="open-type-btn" title="Theme &amp; Typography Lab (Alt+T)" style="padding:0 8px;height:30px;font-family:var(--font-display);font-weight:600;font-size:12.5px;" aria-label="Open Theme and Typography Lab">Aa</button>
      <button type="button" class="cmd-trigger" id="open-cmd-btn" title="Search everything (Cmd+K / Ctrl+K)" style="height:30px;">
        <span class="cmd-label">Search Book</span><span class="cmd-kbd">⌘K</span>
      </button>
    </div>
  </header>

  <main class="atelier-workspace">
    <section id="tab-graph" class="atelier-tab is-active">
      <div id="neural-graph-host" style="width:100%;height:calc(100vh - 56px);min-height:560px;"></div>
    </section>
    <section id="tab-models" class="atelier-tab">
      <div id="mental-models-host"></div>
    </section>
    <section id="tab-xray" class="atelier-tab">
      <div id="para-xray-host"></div>
    </section>
    <section id="tab-linelab" class="atelier-tab">
      <div id="line-lab-host"></div>
    </section>
    <section id="tab-manuscript" class="atelier-tab">
      <div id="manuscript-host"></div>
    </section>
    <section id="tab-atlas" class="atelier-tab">
      <div id="atlas-host"></div>
    </section>
    <section id="tab-dialectic" class="atelier-tab">
      <div id="dialectic-host"></div>
    </section>
  </main>

  <div class="command-backdrop" id="cmd-backdrop" role="dialog" aria-modal="true" aria-label="Global Command Palette">
    <div class="command-modal">
      <div class="command-search-row">
        <span style="color:var(--accent-gold);font-family:var(--font-mono)">⌘</span>
        <input class="command-input" id="cmd-input" placeholder="Jump to any P-ID, Mental Model, Key Line, or Thinker..." autocomplete="off" />
        <span class="cmd-kbd">ESC</span>
      </div>
      <div class="command-results" id="cmd-results"></div>
    </div>
  </div>
  <div class="toast-stack" id="toast-stack"></div>

  <script id="data-book-graph" type="application/json">{safe_json_script(bg_slim)}</script>
  <script id="data-mental-models" type="application/json">{safe_json_script(mental_models)}</script>
  <script id="data-seed-intel" type="application/json">{safe_json_script(seed_intel)}</script>
  <script id="data-para-intel" type="application/json">{safe_json_script(para_intel)}</script>
  <script id="data-work-mode-triage" type="application/json">{safe_json_script(work_mode_triage)}</script>
  <script id="data-atlas" type="application/json">{safe_json_script(atlas_bundle)}</script>

  <script>
    // Unified Cross-Tab Event Bus & Navigation Core (window.StudioBus)
    (function () {{
      'use strict';
      const listeners = new Map();
      const mounted = {{ graph: false, models: false, xray: false, linelab: false, manuscript: false, atlas: false }};

      function emit(ev, payload) {{
        const arr = listeners.get(ev);
        if (!arr) return;
        for (const fn of arr.slice()) {{ try {{ fn(payload); }} catch (e) {{ console.error(e); }} }}
      }}
      function on(ev, fn) {{
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
        return () => off(ev, fn);
      }}
      function off(ev, fn) {{
        const arr = listeners.get(ev);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      }}

      function toast(message, tone) {{
        const stack = document.getElementById('toast-stack');
        if (!stack) return;
        const el = document.createElement('div');
        el.className = 'toast' + (tone ? ' is-' + tone : '');
        el.textContent = message;
        stack.appendChild(el);
        setTimeout(() => {{ el.style.opacity = '0'; el.style.transition = 'opacity 180ms'; setTimeout(() => el.remove(), 200); }}, 2600);
      }}

      function switchTab(tabId) {{
        const map = {{ 'line-analysis': 'linelab', 'lines': 'linelab', 'para': 'xray', 'model': 'models' }};
        const id = map[tabId] || tabId;
        document.querySelectorAll('.atelier-tab-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === id));
        document.querySelectorAll('.atelier-tab').forEach((s) => s.classList.toggle('is-active', s.id === 'tab-' + id));
        ensureTabMounted(id);
      }}

      function ensureTabMounted(id) {{
        if (mounted[id]) return;
        mounted[id] = true;
        if (id === 'graph' && window.GraphEngine) {{
          window.GraphEngine.mount('#neural-graph-host', window.GRAPH_DATA);
          setTimeout(() => {{ try {{ window.GraphEngine.selectParagraph('P0896-0a0409'); }} catch (e) {{}} }}, 120);
        }} else if (id === 'models' && window.MentalModelsView) {{
          window.MentalModelsView.mount('#mental-models-host', window.MENTAL_MODELS);
        }} else if (id === 'xray' && window.ParaXRayView) {{
          window.ParaXRayView.mount(document.getElementById('para-xray-host'), {{ bookGraph: window.BOOK_GRAPH }});
        }} else if (id === 'linelab' && window.LineAnalysisView) {{
          window.LineAnalysisView.mount('#line-lab-host', window.BOOK_GRAPH);
        }} else if (id === 'manuscript' && window.ManuscriptView) {{
          window.ManuscriptView.mount('#manuscript-host', window.BOOK_GRAPH);
        }} else if (id === 'atlas' && window.AtlasDojoView) {{
          window.AtlasDojoView.mount('#atlas-host', Object.assign({{ bookGraph: window.BOOK_GRAPH }}, window.ATLAS_DATA));
        }} else if (id === 'dialectic' && window.DialecticSourcesView) {{
          window.DialecticSourcesView.mount('#dialectic-host', window.BOOK_GRAPH, window.MENTAL_MODELS);
        }}
      }}

      window.StudioBus = {{
        on, off, emit, toast, switchTab,
        selectParagraph(pid) {{ emit('para:select', {{ p_id: pid }}); }},
        selectConcept(term) {{ emit('model:select', {{ term }}); }},
        navigateTo(tab, id) {{
          if (tab === 'xray' || tab === 'para') this.goPara(id);
          else if (tab === 'lines' || tab === 'linelab') this.goParaLines(id);
          else if (tab === 'models') this.goModel(id);
          else if (tab === 'graph') this.goGraph(id);
          else switchTab(tab);
        }},
        goPara(pid) {{
          switchTab('xray');
          emit('para:select', {{ p_id: pid }});
        }},
        goLine(lid) {{
          switchTab('linelab');
          emit('selectLine', {{ line_id: lid }});
        }},
        goParaLines(pid) {{
          const p = (window.BOOK_GRAPH.paragraphs || []).find((x) => x.p_id === pid);
          const lid = p && p.key_lines && p.key_lines[0] ? p.key_lines[0].line_id : (p && p.lines && p.lines[0] ? p.lines[0].line_id : null);
          switchTab('linelab');
          if (lid) emit('selectLine', {{ line_id: lid }});
        }},
        goModel(term) {{
          switchTab('models');
          if (window.MentalModelsView) window.MentalModelsView.selectModel(term);
          else if (term) emit('model:select', {{ term, source: 'bus' }});
        }},
        goGraph(pid) {{
          switchTab('graph');
          if (window.GraphEngine && pid) {{
            window.GraphEngine.setDataset('paragraphs');
            window.GraphEngine.selectParagraph(pid);
          }}
          if (pid) emit('para:select', {{ p_id: pid, source: 'graph' }});
        }},
        goGraphConcept(term) {{
          switchTab('graph');
          if (window.GraphEngine && term) {{
            window.GraphEngine.setDataset('concepts');
            window.GraphEngine.selectConcept(term);
          }}
          if (term) emit('model:select', {{ term, source: 'graph' }});
        }},
        goManuscript(sec, pid) {{
          switchTab('manuscript');
          if (window.ManuscriptView) window.ManuscriptView.jumpTo(sec, pid);
          if (pid) emit('para:select', {{ p_id: pid, source: 'manuscript' }});
        }}
      }};

      // Bridge subagent-specific event names cleanly
      on('tab:switch', (p) => {{
        if (!p) return;
        if (p.tab === 'line-analysis' && p.line_id) window.StudioBus.goLine(p.line_id);
        else switchTab(p.tab);
      }});
      on('openParaXRay', (p) => p && p.p_id && window.StudioBus.goPara(p.p_id));
      on('locateInGraph', (p) => p && p.p_id && window.StudioBus.goGraph(p.p_id));
      on('toast', (p) => p && p.message && toast(p.message, p.tone === 'ok' ? 'mint' : p.tone));
      on('toast:show', (p) => p && p.message && toast(p.message, p.tone === 'ok' ? 'mint' : p.tone));
      window.__ensureTabMounted = ensureTabMounted;
    }})();
  </script>

  <script>{js_cloud}</script>
  <script>{js_dock}</script>
  <script>{js_tts}</script>
  <script>{js_work_mode_composer}</script>
  <script>{js_work_mode_triage_hud}</script>
  <script>{js_work_mode_flow_tools}</script>
  <script>{js_work_mode}</script>
  <script>{js_sov_prompt}</script>
  <script>{js_voice_prompt}</script>
  <script>{js_work_mode_lab}</script>
  <script>{js_work_mode_intel}</script>
  <script>{js_work_mode_power}</script>
  <script>{js_work_mode_inline_studio}</script>
  <script>{js_work_mode_session_export}</script>

  <script>
    // Bootstrap datasets, wire tabs + Cmd+K Command Palette
    (function () {{
      'use strict';
      window.BOOK_GRAPH = JSON.parse(document.getElementById('data-book-graph').textContent);
      window.MENTAL_MODELS = JSON.parse(document.getElementById('data-mental-models').textContent);
      window.ATLAS_DATA = JSON.parse(document.getElementById('data-atlas').textContent);

      // Derive compact GRAPH_DATA in-memory for GraphEngine (zero payload duplication!)
      const preL = window.ATLAS_DATA.prereqLookup || {{}};
      const conL = window.ATLAS_DATA.contrastLookup || {{}};
      window.GRAPH_DATA = {{
        sections: {json.dumps(SECTION_ORDER)},
        paragraphs: window.BOOK_GRAPH.paragraphs.map((p) => ({{
          id: p.p_id, s: p.section, st: p.section_title, sub: p.subheading,
          h: p.is_heading ? p.section_title : '', w: p.word_count, r: p.role,
          rk: p.load_bearing_rank, vp: !!p.voice_protected, sum: p.summary,
          ci: p.concepts_introduced, cr: p.concepts_referenced,
          in_d: p.in_degree, out_d: p.out_degree, sc: p.composite_score,
          flags: p.structural_flags, lines: (p.lines || []).length + ' lines'
        }})),
        edges: window.BOOK_GRAPH.edges.map((e) => ({{
          s: e.source, t: e.target, ty: e.type === 'foreshadows' ? 'f' : 'd', c: e.concept || ''
        }})),
        lexicon: window.BOOK_GRAPH.lexicon.map((lx) => {{
          const k = (lx.term || '').toLowerCase();
          return {{
            t: lx.term, cat: lx.category, pil: lx.spine_tier === 'pillar',
            sec: lx.defining_section, pid: lx.defining_p_id, lid: lx.defining_line_id,
            def: lx.crisp_definition || lx.cheat_sheet_definition || '',
            role: lx.book_role || '', rc: lx.reference_count || 0,
            pre: preL[k] || [], con: conL[k] || []
          }};
        }})
      }};

      // Tab bar clicks
      document.querySelectorAll('.atelier-tab-btn').forEach((btn) => {{
        btn.addEventListener('click', () => window.StudioBus.switchTab(btn.dataset.tab));
      }});
      document.getElementById('brand-home').addEventListener('click', (e) => {{
        e.preventDefault(); window.StudioBus.switchTab('graph');
      }});

      // Build Command Palette Index
      const cmdIndex = [];
      for (const m of window.MENTAL_MODELS.models || []) {{
        cmdIndex.push({{ type: 'model', badge: 'MODEL', title: m.term, sub: `${{m.defining_section}} · ${{m.crisp_definition || ''}}`, id: m.term }});
      }}
      for (const p of window.BOOK_GRAPH.paragraphs || []) {{
        cmdIndex.push({{ type: 'para', badge: 'PARA', title: `${{p.p_id}} (${{p.section}} · Rk ${{p.load_bearing_rank}})`, sub: p.summary || (p.lines[0]?.text || ''), id: p.p_id }});
        for (const kl of p.key_lines || []) {{
          cmdIndex.push({{ type: 'line', badge: (kl.line_role || 'LINE').toUpperCase(), title: kl.text || kl.line_id, sub: `${{kl.line_id}} · ${{kl.reason || ''}}`, id: kl.line_id }});
        }}
      }}
      for (const th of window.ATLAS_DATA.thinkers || []) {{
        cmdIndex.push({{ type: 'thinker', badge: 'THINKER', title: th.n, sub: `${{th.st}} · ${{th.m}} mentions`, id: th.pids?.[0] || '' }});
      }}

      const backdrop = document.getElementById('cmd-backdrop');
      const input = document.getElementById('cmd-input');
      const resultsEl = document.getElementById('cmd-results');
      let matches = [];
      let cursor = 0;

      function esc(s) {{ return String(s || '').replace(/[&<>"']/g, (c) => ({{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}}[c])); }}

      function openCmd() {{
        backdrop.classList.add('is-open');
        input.value = '';
        renderCmd('');
        setTimeout(() => input.focus(), 20);
      }}
      function closeCmd() {{ backdrop.classList.remove('is-open'); }}
      function runCmdItem(item) {{
        closeCmd();
        if (!item) return;
        if (item.type === 'model') window.StudioBus.goModel(item.id);
        else if (item.type === 'para') window.StudioBus.goPara(item.id);
        else if (item.type === 'line') window.StudioBus.goLine(item.id);
        else if (item.type === 'thinker' && item.id) window.StudioBus.goPara(item.id);
      }}
      function renderCmd(q) {{
        const low = q.trim().toLowerCase();
        matches = low
          ? cmdIndex.filter((x) => (x.title + ' ' + x.sub).toLowerCase().includes(low)).slice(0, 30)
          : cmdIndex.slice(0, 20);
        cursor = 0;
        resultsEl.innerHTML = matches.length ? matches.map((m, i) => `
          <div class="command-item ${{i === 0 ? 'is-selected' : ''}}" data-cmd-idx="${{i}}">
            <span class="command-item-badge badge-${{m.type}}">${{esc(m.badge)}}</span>
            <div style="min-width:0;flex:1">
              <div style="font-size:13px;font-weight:500;color:var(--ink-prose);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${{esc(m.title)}}</div>
              <div style="font-size:11.5px;color:var(--ink-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${{esc(m.sub)}}</div>
            </div>
          </div>
        `).join('') : `<div style="padding:28px;text-align:center;color:var(--ink-muted)">No matches found.</div>`;
        resultsEl.querySelectorAll('[data-cmd-idx]').forEach((el) => {{
          el.onclick = () => runCmdItem(matches[Number(el.dataset.cmdIdx)]);
        }});
      }}

      document.getElementById('open-cmd-btn').onclick = openCmd;
      const _qBtn = document.getElementById('open-quantum-btn');
      if (_qBtn) _qBtn.onclick = () => window.QuantumEngine && window.QuantumEngine.toggle();
      const _oBtn = document.getElementById('open-oracle-btn');
      if (_oBtn) _oBtn.onclick = () => window.OracleAutopilot && window.OracleAutopilot.toggle();
      const _pBtn = document.getElementById('open-pins-btn');
      if (_pBtn) _pBtn.onclick = () => window.SynapticHUD && window.SynapticHUD.openPins();
      const _tBtn = document.getElementById('open-type-btn');
      if (_tBtn) _tBtn.onclick = () => window.SynapticHUD && window.SynapticHUD.openThemeLab();
      backdrop.onclick = (e) => {{ if (e.target === backdrop) closeCmd(); }};
      input.oninput = (e) => renderCmd(e.target.value);
      window.addEventListener('keydown', (e) => {{
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {{ e.preventDefault(); openCmd(); }}
        else if (backdrop.classList.contains('is-open')) {{
          if (e.key === 'Escape') closeCmd();
          else if (e.key === 'ArrowDown') {{ e.preventDefault(); cursor = Math.min(matches.length - 1, cursor + 1); resultsEl.querySelectorAll('.command-item').forEach((el, i) => el.classList.toggle('is-selected', i === cursor)); }}
          else if (e.key === 'ArrowUp') {{ e.preventDefault(); cursor = Math.max(0, cursor - 1); resultsEl.querySelectorAll('.command-item').forEach((el, i) => el.classList.toggle('is-selected', i === cursor)); }}
          else if (e.key === 'Enter') {{ e.preventDefault(); runCmdItem(matches[cursor]); }}
        }}
      }});

      // Initialize CloudSync + CommandDock bridge & cross-tab context hooks
      const DEFAULT_SHEET_URL = "https://docs.google.com/spreadsheets/d/1Tzm4s-d0CcVl-rWwOyNPIhw11w0h0HDDy6YZmT-Dizg/edit";
      if (window.CloudSync) {{
        window.CloudSync.init({{ defaultSheetUrl: DEFAULT_SHEET_URL }});
        window.CloudSync.isConnected = function () {{
          const c = window.CloudSync.getConfig();
          if (!c) return false;
          if (c.provider === 'sheets') return /^https?:\/\//i.test((c.sheetWebAppUrl || '').trim());
          if (c.provider === 'firebase') return /^https?:\/\//i.test((c.firebaseDbUrl || '').trim());
          if (c.provider === 'webhook') return /^https?:\/\//i.test((c.webhookUrl || '').trim());
          return false;
        }};
        window.CloudSync.isConfigured = window.CloudSync.isConnected;
        window.CloudSync.pushCommand = function (cmd) {{
          const q = window.CloudSync.getQueue();
          const exists = q.some((x) => x.id === cmd.id);
          return exists ? window.CloudSync.updateCommand(cmd.id, cmd) : window.CloudSync.addCommand(cmd);
        }};
        const _origSyncAll = window.CloudSync.syncAll.bind(window.CloudSync);
        window.CloudSync.syncAll = function (externalCmds) {{
          if (Array.isArray(externalCmds) && externalCmds.length) {{
            const existingIds = new Set(window.CloudSync.getQueue().map((x) => x.id));
            externalCmds.forEach((cmd) => {{
              if (cmd && cmd.id && !existingIds.has(cmd.id)) {{
                window.CloudSync.addCommand(cmd);
              }}
            }});
          }}
          return _origSyncAll();
        }};
        // Seamless aliases between CloudSync v2.0 and DialecticSourcesView
        window.CloudSync.getIntel = window.CloudSync.getIntelList;
        window.CloudSync.getMissions = window.CloudSync.getResearchQueue;
        window.CloudSync.syncMissions = window.CloudSync.syncResearchQueue;
        window.CloudSync.onChange(function () {{
          if (window.CommandDock && typeof window.CommandDock.refreshSyncStatus === 'function') {{
            window.CommandDock.refreshSyncStatus();
          }}
          if (window.IntelIndex && typeof window.IntelIndex.rebuild === 'function') {{
            window.IntelIndex.rebuild(window.CloudSync.getIntelList(), window.BOOK_GRAPH);
            window.StudioBus.emit('intel:updated', {{ count: window.IntelIndex.getActiveCount() }});
          }}
          if (window.DialecticSourcesView && typeof window.DialecticSourcesView.refresh === 'function') {{
            window.DialecticSourcesView.refresh();
          }}
        }});
      }}

      // Fast lookup maps for CommandDock context enrichment
      const paraMap = new Map((window.BOOK_GRAPH.paragraphs || []).map((p) => [p.p_id, p]));
      const lineToPara = new Map();
      for (const p of window.BOOK_GRAPH.paragraphs || []) {{
        for (const ln of p.lines || []) {{
          lineToPara.set(ln.line_id, {{ para: p, line: ln }});
        }}
      }}
      const modelMap = new Map((window.MENTAL_MODELS.models || []).map((m) => [m.term.toLowerCase(), m]));

      function hashOfId(id) {{
        const s = String(id || '');
        const idx = s.lastIndexOf('-');
        return idx > -1 ? s.slice(idx + 1) : '';
      }}

      function buildParaCtx(pid) {{
        const p = paraMap.get(pid);
        if (!p) return null;
        const firstLine = (p.lines && p.lines[0] && p.lines[0].text) || p.summary || '';
        return {{
          target_type: 'PARA',
          section: p.section || '',
          p_id: p.p_id,
          p_hash: hashOfId(p.p_id),
          l_id: '',
          l_hash: '',
          voice_locked: !!p.voice_protected,
          excerpt: firstLine.slice(0, 220),
          blast_radius: (p.in_degree || 0) + (p.out_degree || 0)
        }};
      }}

      function buildLineCtx(lid) {{
        const hit = lineToPara.get(lid);
        if (!hit) return null;
        const p = hit.para;
        return {{
          target_type: 'LINE',
          section: p.section || '',
          p_id: p.p_id,
          p_hash: hashOfId(p.p_id),
          l_id: hit.line.line_id,
          l_hash: hashOfId(hit.line.line_id),
          voice_locked: !!p.voice_protected,
          excerpt: (hit.line.text || '').slice(0, 220),
          blast_radius: (p.in_degree || 0) + (p.out_degree || 0)
        }};
      }}

      function buildModelCtx(term) {{
        const m = modelMap.get(String(term || '').toLowerCase());
        const defPara = m && m.defining_p_id ? paraMap.get(m.defining_p_id) : null;
        const defPid = (m && m.defining_p_id) || '';
        const defLid = (m && m.defining_line_id) || '';
        return {{
          target_type: 'MODEL',
          section: (m && m.defining_section) || (defPara && defPara.section) || '',
          p_id: defPid,
          p_hash: hashOfId(defPid),
          l_id: defLid,
          l_hash: hashOfId(defLid),
          model_term: (m && m.term) || String(term || ''),
          voice_locked: !!(defPara && defPara.voice_protected),
          excerpt: ((m && (m.crisp_definition || m.cheat_sheet_definition)) || '').slice(0, 220),
          blast_radius: (m && m.reference_count) || 0
        }};
      }}

      if (window.CommandDock && typeof window.CommandDock.mount === 'function') {{
        window.CommandDock.mount();
        const setT = (ctx) => {{ if (ctx && window.CommandDock.setTarget) window.CommandDock.setTarget(ctx); }};

        window.StudioBus.on('para:select', (p) => {{ if (p && p.p_id) setT(buildParaCtx(p.p_id)); }});
        window.StudioBus.on('selectLine', (p) => {{ if (p && p.line_id) setT(buildLineCtx(p.line_id)); }});
        window.StudioBus.on('lineSelected', (p) => {{ if (p && p.line_id) setT(buildLineCtx(p.line_id)); }});
        window.StudioBus.on('model:select', (p) => {{ if (p && p.term) setT(buildModelCtx(p.term)); }});

        // Drawer target jump -> StudioBus navigation
        window.StudioBus.on('para:open', (p) => {{ if (p && p.p_id) window.StudioBus.goPara(p.p_id); }});
        window.StudioBus.on('line:open', (p) => {{ if (p && p.l_id) window.StudioBus.goLine(p.l_id); }});
        window.StudioBus.on('model:open', (p) => {{ if (p && p.model_term) window.StudioBus.goModel(p.model_term); }});

        // Default initial target: highest load-bearing paragraph
        const topPara = (window.BOOK_GRAPH.paragraphs || [])[0];
        if (topPara) setT(buildParaCtx(topPara.p_id));
      }}

      // Initialize IntelIndex immediately so Tabs 2, 3, 4 badges work before Tab 7 is opened
      if (window.IntelIndex && window.CloudSync) {{
        window.IntelIndex.rebuild(window.CloudSync.getIntelList(), window.BOOK_GRAPH);
      }}

      // Wire cross-tab intel:* events to Tab 7 (Dialectic & Sources)
      window.StudioBus.on('intel:quickLookup', (payload) => {{
        window.StudioBus.switchTab('dialectic');
        if (window.DialecticSourcesView && typeof window.DialecticSourcesView.quickLookup === 'function') {{
          window.DialecticSourcesView.quickLookup(payload);
        }}
      }});
      window.StudioBus.on('intel:queueMission', (payload) => {{
        window.__ensureTabMounted('dialectic');
        if (window.DialecticSourcesView && typeof window.DialecticSourcesView.queueMission === 'function') {{
          window.DialecticSourcesView.queueMission(payload, payload && (payload.mission_type || payload.missionType), (payload && payload.customNote) || '');
        }}
      }});
      window.StudioBus.on('intel:openDossiers', (payload) => {{
        window.StudioBus.switchTab('dialectic');
        if (window.DialecticSourcesView && typeof window.DialecticSourcesView.openForTarget === 'function') {{
          window.DialecticSourcesView.openForTarget(payload, 'dossiers');
        }}
      }});

      // Only mount Neural Graph if explicitly requested (Work Mode auto-opens by default).
      if (/^#graph\b/i.test(window.location.hash || '')) {{
        window.__ensureTabMounted('graph');
      }}
    }})();
  </script>
</body>
</html>
"""
    OUT_HTML.parent.mkdir(parents=True, exist_ok=True)
    OUT_HTML.write_text(html, encoding="utf-8")
    print(f"Built {OUT_HTML.name}: {OUT_HTML.stat().st_size:,} bytes ({OUT_HTML.stat().st_size / 1048576:.2f} MB)")

if __name__ == "__main__":
    main()
