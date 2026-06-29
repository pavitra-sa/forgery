# utils/layout.py — Layout, Font & Spacing Forensic Analysis

import cv2
import numpy as np
from typing import Tuple, List


def analyze_layout(image_bgr: np.ndarray,
                   ocr_results: list) -> Tuple[List[dict], float]:
    """
    Detects:
      - Text line height inconsistencies (font size changes)
      - Unusual spacing between text blocks
      - Alignment breaks (left-margin jumps)
      - Isolated text islands (pasted text)
    """
    findings = []
    score = 0.0

    if not ocr_results:
        return findings, score

    # ── Extract Text Block Metadata ───────────────────────────
    blocks = []
    for item in ocr_results:
        bbox = item.get("bbox", [])
        if len(bbox) < 4:
            continue
        x1 = min(p[0] for p in bbox)
        y1 = min(p[1] for p in bbox)
        x2 = max(p[0] for p in bbox)
        y2 = max(p[1] for p in bbox)
        blocks.append({
            "text":   item["text"],
            "x1": x1, "y1": y1, "x2": x2, "y2": y2,
            "height": y2 - y1,
            "width":  x2 - x1,
            "bbox_raw": bbox
        })

    if len(blocks) < 3:
        return findings, score

    # ── 1: Line Height Consistency ────────────────────────────
    heights = [b["height"] for b in blocks if b["height"] > 5]
    if heights:
        mean_h = np.mean(heights)
        std_h  = np.std(heights)

        for b in blocks:
            deviation = abs(b["height"] - mean_h)
            if deviation > max(std_h * 2.5, 8) and b["height"] > 5:
                findings.append({
                    "message":    f"Font size inconsistency: text height {b['height']}px vs document average {mean_h:.0f}px",
                    "confidence": min(deviation / (mean_h + 1), 0.95),
                    "bbox":       [b["x1"], b["y1"], b["x2"], b["y2"]],
                    "type":       "font_size"
                })

    # ── 2: Left-Margin Alignment ──────────────────────────────
    left_margins = [b["x1"] for b in blocks]
    if left_margins:
        # Find dominant left margin
        margin_counts = {}
        tolerance = 15
        for m in left_margins:
            key = round(m / tolerance) * tolerance
            margin_counts[key] = margin_counts.get(key, 0) + 1

        dominant_margin = max(margin_counts, key=margin_counts.get)

        for b in blocks:
            deviation = abs(b["x1"] - dominant_margin)
            if deviation > tolerance * 2 and b["width"] < 300:
                if margin_counts.get(round(b["x1"] / tolerance) * tolerance, 0) == 1:
                    findings.append({
                        "message":    f"Alignment break: isolated text block at x={b['x1']} (dominant margin ~{dominant_margin}px)",
                        "confidence": min(0.5 + deviation / 200, 0.85),
                        "bbox":       [b["x1"], b["y1"], b["x2"], b["y2"]],
                        "type":       "alignment"
                    })

    # ── 3: Vertical Spacing Anomalies ─────────────────────────
    sorted_blocks = sorted(blocks, key=lambda b: b["y1"])
    gaps = []
    for i in range(1, len(sorted_blocks)):
        gap = sorted_blocks[i]["y1"] - sorted_blocks[i-1]["y2"]
        if gap > 0:
            gaps.append((gap, i))

    if len(gaps) > 2:
        gap_vals = [g[0] for g in gaps]
        mean_gap = np.mean(gap_vals)
        std_gap  = np.std(gap_vals)

        for gap, i in gaps:
            if gap > mean_gap + std_gap * 3 and gap > 20:
                b = sorted_blocks[i]
                findings.append({
                    "message":    f"Unusual vertical gap ({gap:.0f}px) before text block — possible line insertion",
                    "confidence": min(0.45 + (gap - mean_gap) / 100, 0.80),
                    "bbox":       [b["x1"], b["y1"] - 10, b["x2"], b["y2"]],
                    "type":       "spacing"
                })

    # ── 4: Image-level Texture Analysis ──────────────────────────
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    laplacian_var = cv2.Laplacian(gray, cv2.CV_64F).var()

    # Very high sharpness variance can indicate compositing
    if laplacian_var > 800:
        findings.append({
            "message":    f"High sharpness variance across document ({laplacian_var:.0f}) — may indicate mixed-source content",
            "confidence": min(laplacian_var / 2000, 0.7),
            "bbox":       None,
            "type":       "texture"
        })

    # ── Score ─────────────────────────────────────────────────
    if findings:
        max_conf = max(f["confidence"] for f in findings)
        avg_conf = sum(f["confidence"] for f in findings) / len(findings)
        layout_score = (max_conf * 0.6 + avg_conf * 0.4)
    else:
        layout_score = 0.0

    return findings, round(min(layout_score, 1.0), 4)