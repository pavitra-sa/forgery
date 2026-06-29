# utils/ocr.py — OCR Text Extraction using EasyOCR

import numpy as np
from typing import Tuple, List


def run_ocr(image_bgr: np.ndarray,
            languages: list = None) -> Tuple[List[dict], float]:
    """
    Extract text with bounding box coordinates using EasyOCR.
    Falls back to Tesseract (pytesseract) if EasyOCR is unavailable.
    Returns list of {text, bbox, confidence} + aggregate suspicion score.
    """
    if languages is None:
        languages = ['en']

    results = []

    try:
        import easyocr
        reader  = easyocr.Reader(languages, gpu=False, verbose=False)
        raw     = reader.readtext(image_bgr)

        for item in raw:
            bbox_raw, text, conf = item
            # bbox_raw: [[x1,y1],[x2,y1],[x2,y2],[x1,y2]]
            results.append({
                "text":       text.strip(),
                "bbox":       [[int(p[0]), int(p[1])] for p in bbox_raw],
                "confidence": round(float(conf), 4)
            })

    except ImportError:
        # Fallback: pytesseract
        results = _tesseract_fallback(image_bgr)
    except Exception as e:
        print(f"[OCR] EasyOCR error: {e} — trying tesseract fallback")
        results = _tesseract_fallback(image_bgr)

    # Filter empty strings
    results = [r for r in results if r["text"].strip()]

    # Compute OCR suspicion score
    # Low overall OCR confidence can indicate tampered/low-quality regions
    if results:
        avg_conf = sum(r["confidence"] for r in results) / len(results)
        # Low confidence → possible tampering signature
        ocr_suspicion = max(0, (0.7 - avg_conf) * 1.5)
    else:
        ocr_suspicion = 0.0

    return results, round(min(ocr_suspicion, 1.0), 4)


def _tesseract_fallback(image_bgr: np.ndarray) -> List[dict]:
    """Fallback OCR using pytesseract if EasyOCR is unavailable."""
    try:
        import pytesseract
        import cv2

        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        data = pytesseract.image_to_data(gray, output_type=pytesseract.Output.DICT)

        results = []
        for i, text in enumerate(data['text']):
            if text.strip() and int(data['conf'][i]) > 30:
                x = data['left'][i]
                y = data['top'][i]
                w = data['width'][i]
                h = data['height'][i]
                conf = int(data['conf'][i]) / 100.0
                results.append({
                    "text":       text.strip(),
                    "bbox":       [[x, y], [x+w, y], [x+w, y+h], [x, y+h]],
                    "confidence": round(conf, 4)
                })
        return results

    except Exception as e:
        print(f"[OCR] Tesseract fallback also failed: {e}")
        return []