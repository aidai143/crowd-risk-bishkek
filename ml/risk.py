import json
import pandas as pd

ZONES = {
    "stadium": {"baseline": 2.0, "limit": 5.0},
    "square":  {"baseline": 1.0, "limit": 4.0},
    "stop":    {"baseline": 1.0, "limit": 3.5},
    "alley":   {"baseline": 0.3, "limit": 3.0},
}
CHILD_FACTOR = 0.7

def analyse(path, zone_type, area_m2, children=False, window=15):
    !pip install ultralytics
    import cv2, json

def count_video(path):
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS)
    step = int(fps)          # 1 кадр в секунду
    out, i = [], 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % step == 0:
            r = model(frame, classes=[0], conf=0.5,
                      imgsz=1280, verbose=False)[0]
            out.append({"t": round(i / fps), "count": len(r.boxes)})
        i += 1
    return out

for name in ["crowd1", "crowd2", "crowd3"]:
    data = count_video(name + ".mp4")
    json.dump(data, open(name + ".json", "w"))
    print(name, data[:26])

import numpy as np
real  = [25, 23, 27, 28, 9, 12, 6]   # посчитали руками
model = [14, 21, 11, 12, 9, 9, 6]   # что дала модель (из json)

mae = np.mean(np.abs(np.array(real) - np.array(model)))
bias = np.mean(np.array(model) - np.array(real))
print("MAE:", mae, "Средний недосчёт:", bias)
ZONES = {
    "stadium": {"baseline": 2.0, "limit": 5.0},
    "square":  {"baseline": 1.0, "limit": 4.0},
    "stop":    {"baseline": 1.0, "limit": 3.5},
    "alley":   {"baseline": 0.3, "limit": 3.0},
}
CHILD_FACTOR = 0.7   # режим детей: порог ниже на 30%

import json, pandas as pd

def analyse(path, zone_type, area_m2, children=False, window=15):
    data = json.load(open(path))
    counts = pd.Series([d["count"] for d in data]) \
               .rolling(5, min_periods=1).mean()
    z = ZONES[zone_type]
    limit = z["limit"] * (CHILD_FACTOR if children else 1)
    out = []
    for i, c in enumerate(counts):
        density = c / area_m2
        past = counts[max(0, i - window)]
        growth = (c - past) / max(past, 1)          # 0.6 = +60%

        s_density = min(density / limit, 1) * 100              # близость к пределу
        s_context = min(density / z["baseline"] / 3, 1) * 100  # 3x нормы = максимум
        s_growth  = min(max(growth, 0) / 0.6, 1) * 100         # +60% = максимум

        risk = 0.5 * s_density + 0.25 * s_context + 0.25 * s_growth
        out.append({"t": i, "density": round(density, 2),
                    "growth": round(growth, 2), "risk": round(risk)})
    return out

res = analyse("crowd3.json", "alley", area_m2=40, children=True)
json.dump(res, open("crowd3_risk.json", "w"))
