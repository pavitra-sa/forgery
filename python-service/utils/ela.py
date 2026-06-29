# utils/ela.py — Error Level Analysis

import cv2
import numpy as np
import tempfile
import os


def run_ela(image_bgr, original_path, quality=90, ela_threshold=25.0, min_region_area=500):
    tmp = tempfile.NamedTemporaryFile(suffix='.jpg', delete=False)
    tmp.close()

    encode_params = [cv2.IMWRITE_JPEG_QUALITY, quality]
    cv2.imwrite(tmp.name, image_bgr, encode_params)
    compressed = cv2.imread(tmp.name)
    os.unlink(tmp.name)

    if compressed is None:
        return [], 0.0

    if compressed.shape != image_bgr.shape:
        compressed = cv2.resize(compressed, (image_bgr.shape[1], image_bgr.shape[0]))

    ela_map  = cv2.absdiff(image_bgr.astype(np.float32), compressed.astype(np.float32))
    ela_gray = ela_map.mean(axis=2).astype(np.uint8)

    max_val = ela_gray.max()
    if max_val == 0:
        return [], 0.0

    ela_amplified = (ela_gray.astype(float) / max_val * 255).astype(np.uint8)

    _, binary = cv2.threshold(ela_amplified, int(ela_threshold), 255, cv2.THRESH_BINARY)
    kernel    = cv2.getStructuringElement(cv2.MORPH_RECT, (12, 12))
    binary    = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, kernel)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    regions   = []
    h, w      = image_bgr.shape[:2]
    total_area = h * w

    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < min_region_area:
            continue
        x, y, rw, rh = cv2.boundingRect(cnt)
        roi        = ela_amplified[y:y+rh, x:x+rw]
        local_mean = float(roi.mean())
        area_ratio = area / total_area
        severity   = "high" if local_mean > 60 else "medium" if local_mean > 35 else "low"
        regions.append({
            "x": int(x), "y": int(y), "w": int(rw), "h": int(rh),
            "label":      f"ELA anomaly (mean={local_mean:.0f})",
            "local_mean": local_mean,
            "area_ratio": round(area_ratio, 4),
            "severity":   severity
        })

    global_mean   = float(ela_amplified.mean())
    base_score    = min(global_mean / 80.0, 1.0)
    region_penalty = min(len(regions) * 0.12, 0.5)
    ela_score     = min(base_score + region_penalty, 1.0)

    regions.sort(key=lambda r: {"high": 0, "medium": 1, "low": 2}.get(r["severity"], 2))
    return regions, round(ela_score, 4)