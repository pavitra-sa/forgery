# utils/rules.py — Rule-Based Validation Engine

import re
from datetime import datetime
from typing import Tuple, List


# ── Rule Definitions ─────────────────────────────────────────

RULES = [
    {
        "id":      "marks_exceeds_max",
        "name":    "Marks Exceed Maximum",
        "pattern": r'\b(\d{2,3})\s*/\s*(\d{2,3})\b',
        "check":   "marks_check",
        "message_template": "Invalid marks: {val}/{max} — scored above maximum",
        "confidence": 0.95
    },
    {
        "id":      "percentage_over_100",
        "name":    "Percentage Over 100",
        "pattern": r'\b(1[0-9][0-9]|[2-9]\d\d)\s*%',
        "check":   "always",
        "message_template": "Impossible percentage: {match} — exceeds 100%",
        "confidence": 0.97
    },
    {
        "id":      "invalid_date",
        "name":    "Invalid Date",
        "pattern": r'\b(\d{1,2})[/\-\.](\d{1,2})[/\-\.](\d{2,4})\b',
        "check":   "date_check",
        "message_template": "Invalid date: '{match}' — not a real calendar date",
        "confidence": 0.88
    },
    {
        "id":      "future_date",
        "name":    "Suspicious Future Date",
        "pattern": r'\b(20[3-9]\d|21\d\d)\b',
        "check":   "always",
        "message_template": "Suspicious year {match} — document dated far in the future",
        "confidence": 0.75
    },
    {
        "id":      "gpa_over_max",
        "name":    "GPA Exceeds Scale",
        "pattern": r'\b([5-9]\.\d+|[1-9]\d+\.\d+)\s*(?:GPA|CGPA|sgpa)',
        "check":   "always",
        "message_template": "GPA '{match}' exceeds typical 4.0/10.0 scale maximum",
        "confidence": 0.85,
        "flags":   re.IGNORECASE
    },
    {
        "id":      "duplicate_roll",
        "name":    "Suspicious Roll Number Format",
        "pattern": r'\b(?:Roll|Enroll|Reg(?:istration)?)\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9]{3,15})\b',
        "check":   "format_check",
        "message_template": "Roll number format anomaly: '{match}'",
        "confidence": 0.5,
        "flags":   re.IGNORECASE
    },
    {
        "id":      "negative_marks",
        "name":    "Negative Marks",
        "pattern": r'-\s*(\d+)\s*/\s*(\d+)',
        "check":   "always",
        "message_template": "Negative marks detected: '{match}'",
        "confidence": 0.92
    },
]


def apply_rules(ocr_results: list) -> Tuple[List[dict], float]:
    """
    Apply all validation rules to OCR-extracted text.
    Returns list of flag dicts + overall rule suspicion score.
    """
    full_text_items = [(item["text"], item.get("bbox")) for item in ocr_results if item.get("text")]
    full_text = " ".join(t for t, _ in full_text_items)

    flags = []

    for rule in RULES:
        pattern = rule["pattern"]
        rflags  = rule.get("flags", 0)
        matches = list(re.finditer(pattern, full_text, rflags))

        for match in matches:
            matched_str = match.group(0)
            triggered   = False
            message     = rule["message_template"]

            if rule["check"] == "always":
                triggered = True
                message = message.format(match=matched_str)

            elif rule["check"] == "marks_check":
                try:
                    val = int(match.group(1))
                    mx  = int(match.group(2))
                    if val > mx and mx > 0:
                        triggered = True
                        message = message.format(val=val, max=mx)
                except (IndexError, ValueError):
                    pass

            elif rule["check"] == "date_check":
                triggered, message = _validate_date(match, message, matched_str)

            elif rule["check"] == "format_check":
                # Flag very short or very long roll numbers
                if len(matched_str.replace(' ', '')) < 4 or len(matched_str) > 20:
                    triggered = True
                    message = message.format(match=matched_str)

            if triggered:
                # Find bbox from OCR results
                bbox = _find_bbox_for_text(matched_str, full_text_items)
                flags.append({
                    "rule":       rule["id"],
                    "message":    message,
                    "text_ref":   matched_str,
                    "confidence": rule["confidence"],
                    "bbox":       bbox
                })

    # Score: max confidence found, boosted by count
    if flags:
        max_conf  = max(f["confidence"] for f in flags)
        rule_score = min(max_conf + (len(flags) - 1) * 0.05, 1.0)
    else:
        rule_score = 0.0

    return flags, round(rule_score, 4)


def _validate_date(match, message_template, matched_str):
    """Validate that a matched date string is a real calendar date."""
    try:
        d, m, y_raw = int(match.group(1)), int(match.group(2)), match.group(3)
        y = int(y_raw) if len(y_raw) == 4 else 2000 + int(y_raw)

        # Check valid ranges
        if m > 12 or m < 1 or d < 1 or d > 31 or y < 1900 or y > 2100:
            return True, message_template.format(match=matched_str)

        # Try actual date parsing
        datetime(y, m, d)
        return False, message_template.format(match=matched_str)

    except (ValueError, IndexError):
        return True, message_template.format(match=matched_str)


def _find_bbox_for_text(text: str, text_items: list):
    """Try to find the bounding box for a matched text snippet."""
    text_lower = text.strip().lower()
    for item_text, bbox in text_items:
        if text_lower in item_text.lower() and bbox:
            pts = bbox
            x1 = min(p[0] for p in pts)
            y1 = min(p[1] for p in pts)
            x2 = max(p[0] for p in pts)
            y2 = max(p[1] for p in pts)
            return [x1, y1, x2, y2]
    return None