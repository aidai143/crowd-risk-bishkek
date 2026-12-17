import json, os
import cv2
import pandas as pd

ZONES = {
    "stadium": {"baseline": 2.0, "limit": 5.0},
    "square":  {"baseline": 1.0, "limit": 4.0},
    "stop":    {"baseline": 1.0, "limit": 3.5},
    "alley":   {"baseline": 0.3, "limit": 3.0},
}
CHILD_FACTOR = 0.7

_model = None

def get_model():
    """Загружаем YOLOv8 один раз (предобученная на COCO)."""
    global _model
    if _model is None:
        from ultralytics import YOLO
        _model = YOLO("yolov8m.pt")
    return _model

def count_video(video_path, conf=0.5, imgsz=1280):
    """YOLOv8: один кадр в секунду -> число людей (класс 0 = person)."""
    model = get_model()
    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    step = max(int(fps), 1)
    out, i = [], 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % step == 0:
            r = model(frame, classes=[0], conf=conf,
                      imgsz=imgsz, verbose=False)[0]
            out.append({"t": round(i / fps), "count": len(r.boxes)})
        i += 1
    cap.release()
    return out

def get_counts(path):
    """.json -> читаем готовый счёт; видео -> считаем YOLO и кэшируем."""
    if path.endswith(".json"):
        return json.load(open(path))
    cache = os.path.splitext(path)[0] + ".json"
    if os.path.exists(cache):
        return json.load(open(cache))
    data = count_video(path)
    json.dump(data, open(cache, "w"))
    return data

def analyse(path, zone_type, area_m2, children=False, window=15):
    data = get_counts(path)
    counts = pd.Series([d["count"] for d in data]) \
               .rolling(5, min_periods=1).mean()
    z = ZONES[zone_type]
    limit = z["limit"] * (CHILD_FACTOR if children else 1)
    out = []
    for i, c in enumerate(counts):
        density = c / area_m2
        past = counts[max(0, i - window)]
        growth = (c - past) / max(past, 1)

        s_density = min(density / limit, 1) * 100
        s_context = min(density / z["baseline"] / 3, 1) * 100
        s_growth  = min(max(growth, 0) / 0.6, 1) * 100
        risk = 0.5 * s_density + 0.25 * s_context + 0.25 * s_growth

        out.append({"t": i,
                    "density": float(round(density, 2)),
                    "growth": float(round(growth, 2)),
                    "risk": int(round(risk))})
    return out

if __name__ == "__main__":
    # пример: python risk.py crowd3.mp4
    import sys
    res = analyse(sys.argv[1], "alley", area_m2=40, children=True)
    print(res[:5])
