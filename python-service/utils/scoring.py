# utils/scoring.py
def compute_score(image_score, text_score, rule_score):
    weights = {"image": 0.40, "text": 0.25, "rule": 0.35}
    final = (image_score * weights["image"] +
             text_score  * weights["text"]  +
             rule_score  * weights["rule"])
    final = round(min(final, 1.0), 4)

    if final >= 0.65 or rule_score >= 0.85:
        risk = "HIGH_RISK"
    elif final >= 0.35:
        risk = "SUSPICIOUS"
    else:
        risk = "SAFE"

    return final, risk