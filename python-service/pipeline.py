# pipeline.py — DocForge Main Orchestration Pipeline

import os
import cv2
import numpy as np
from utils.ela     import run_ela
from utils.ocr     import run_ocr
from utils.layout  import analyze_layout
from utils.rules   import apply_rules
from utils.scoring import compute_score


def run_pipeline(file_id: str, file_path: str, extension: str) -> dict:
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")

    image_bgr, doc_width, doc_height = load_image(file_path, extension)
    ela_regions, ela_score           = run_ela(image_bgr, file_path)
    ocr_results, ocr_score           = run_ocr(image_bgr)
    layout_findings, layout_score    = analyze_layout(image_bgr, ocr_results)
    rule_flags, rule_score           = apply_rules(ocr_results)

    image_score = max(ela_score, layout_score * 0.4)
    text_score  = ocr_score
    final_score, risk_level = compute_score(image_score, text_score, rule_score)

    return {
        "risk_level":         risk_level,
        "doc_width":          doc_width,
        "doc_height":         doc_height,
        "scores": {
            "image": round(image_score, 4),
            "text":  round(text_score,  4),
            "rule":  round(rule_score,  4),
            "final": round(final_score, 4)
        },
        "suspicious_regions": build_regions(ela_regions, layout_findings, rule_flags),
        "explanations":       build_explanations(ela_regions, layout_findings, rule_flags, image_score, text_score, rule_score),
        "extracted_text":     build_text_output(ocr_results, rule_flags)
    }


def load_image(file_path: str, extension: str):
    ext = extension.lower().lstrip('.')
    if ext == 'pdf':
        from pdf2image import convert_from_path
        pages = convert_from_path(file_path, dpi=150, first_page=1, last_page=1)
        if not pages:
            raise ValueError("PDF has no pages.")
        img_bgr = cv2.cvtColor(np.array(pages[0]), cv2.COLOR_RGB2BGR)
    else:
        img_bgr = cv2.imread(file_path)
        if img_bgr is None:
            raise ValueError(f"Could not decode image: {file_path}")
    h, w = img_bgr.shape[:2]
    return img_bgr, w, h


def build_regions(ela_regions, layout_findings, rule_flags):
    regions = []
    for r in ela_regions:
        regions.append({"x": r["x"], "y": r["y"], "w": r["w"], "h": r["h"],
                        "label": r.get("label", "ELA anomaly"), "severity": r.get("severity", "high")})
    for f in layout_findings:
        if f.get("bbox"):
            b = f["bbox"]
            regions.append({"x": b[0], "y": b[1], "w": b[2]-b[0], "h": b[3]-b[1],
                            "label": f.get("message", "Layout issue")[:60], "severity": "medium"})
    for flag in rule_flags:
        if flag.get("bbox"):
            b = flag["bbox"]
            regions.append({"x": b[0], "y": b[1], "w": b[2]-b[0], "h": b[3]-b[1],
                            "label": flag.get("rule", "Rule violation"), "severity": "high"})
    return regions


def build_explanations(ela_regions, layout_findings, rule_flags, image_score, text_score, rule_score):
    explanations = []
    if ela_regions:
        explanations.append({"type": "image",
            "message": f"ELA detected {len(ela_regions)} suspicious region(s) with abnormal compression artifacts.",
            "confidence": round(min(image_score * 1.1, 0.99), 2)})
    for f in layout_findings:
        explanations.append({"type": "layout", "message": f.get("message", "Layout anomaly."),
                             "confidence": round(f.get("confidence", 0.6), 2)})
    for flag in rule_flags:
        explanations.append({"type": "rule", "message": flag.get("message", "Rule violation."),
                             "confidence": round(flag.get("confidence", 0.9), 2)})
    if not explanations:
        explanations.append({"type": "image",
            "message": "No significant tampering indicators detected.",
            "confidence": 0.10})
    return explanations


def build_text_output(ocr_results, rule_flags):
    output = []
    for item in ocr_results:
        text = item.get("text", "").strip()
        if not text:
            continue
        flag = None
        for rf in rule_flags:
            if rf.get("text_ref", "").strip().lower() == text.lower():
                flag = rf.get("rule", "flagged")
                break
        bbox = item.get("bbox", [[0, 0]])
        output.append({"text": text, "x": int(bbox[0][0]), "y": int(bbox[0][1]), "flag": flag})
    return output