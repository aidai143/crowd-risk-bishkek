import json
import pandas as pd

ZONES = {
    "stadium": {"baseline": 2.0, "limit": 5.0},
    "square":  {"baseline": 1.0, "limit": 4.0},
    "stop":    {"baseline": 1.0, "limit": 3.5},
    "alley":   {"baseline": 0.3, "limit": 3.0},
}
CHILD_FACTOR = 0.7  # режим детей: порог ниже на 30%


def analyse(path, zone_type, area_m2, children=False, window=15):
    with open(path, encoding="utf-8") as f:
        data = json.load(f)

    counts = pd.Series([d["count"] for d in data]).rolling(5, min_periods=1).mean()
    z = ZONES[zone_type]
    limit = z["limit"] * (CHILD_FACTOR if children else 1)
    out = []

    for i, c in enumerate(counts):
        density = c / area_m2
        past = counts[max(0, i - window)]
        growth = (c - past) / max(past, 1)  # 0.6 = +60%

        s_density = min(density / limit, 1) * 100              # близость к пределу
        s_context = min(density / z["baseline"] / 3, 1) * 100  # 3x нормы = максимум
        s_growth = min(max(growth, 0) / 0.6, 1) * 100          # +60% = максимум

        risk = 0.5 * s_density + 0.25 * s_context + 0.25 * s_growth
        out.append({
            "t": i,
            "density": round(density, 2),
            "growth": round(growth, 2),
            "risk": round(risk)
        })
    return out
