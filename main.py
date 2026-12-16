import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from ml.risk import analyse, ZONES

app = FastAPI(title="Crowd Risk Bishkek API")

app.add_middleware(
    CORSMiddleware,  # type: ignore
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

CAMERAS = [
    {
        "id": "cam_alatoo",
        "name": "Площадь Ала-Тоо",
        "lat": 42.8764,
        "lng": 74.6037,
        "crowd_id": "crowd2",
        "zone_type": "square",
        "area_m2": 8.0,
        "children": False,
    },
    {
        "id": "cam_osh_bazaar",
        "name": "Ошский базар (остановка)",
        "lat": 42.8745,
        "lng": 74.5696,
        "crowd_id": "crowd3",
        "zone_type": "stop",
        "area_m2": 10.0,
        "children": False,
    },
    {
        "id": "cam_tsum",
        "name": "ЦУМ / Проспект Чуй",
        "lat": 42.8762,
        "lng": 74.6143,
        "crowd_id": "crowd3",
        "zone_type": "alley",
        "area_m2": 22.0,
        "children": True,
    },
    {
        "id": "cam_stadium",
        "name": "Стадион им. Д. Омурзакова",
        "lat": 42.8804,
        "lng": 74.5964,
        "crowd_id": "crowd1",
        "zone_type": "stadium",
        "area_m2": 18.0,
        "children": False,
    },
    {
        "id": "cam_erkindik",
        "name": "Бульвар Эркиндик",
        "lat": 42.8705,
        "lng": 74.6062,
        "crowd_id": "crowd1",
        "zone_type": "alley",
        "area_m2": 60.0,
        "children": True,
    },
    {
        "id": "cam_bishkek_park",
        "name": "БЦ Бишкек Парк / Киевская",
        "lat": 42.8752,
        "lng": 74.5902,
        "crowd_id": "crowd2",
        "zone_type": "stop",
        "area_m2": 45.0,
        "children": False,
    },
]


def get_risk_color(risk: int) -> tuple[str, str]:
    if risk >= 70:
        return "red", "Критический риск давки"
    if risk >= 40:
        return "orange", "Повышенная опасность"
    return "yellow", "Умеренный риск (наблюдение)"


@app.get("/api/zones")
def get_zones():
    """Отдаёт список доступных типов зон и их пороги."""
    return ZONES


@app.get("/api/cameras")
def get_cameras():
    """Возвращает все камеры Бишкека с их координатами, пиковым риском и цветом статуса."""
    result = []
    for cam in CAMERAS:
        file_path = f"ml/{cam['crowd_id']}.json"
        if not os.path.exists(file_path):
            continue

        timeline = analyse(
            path=file_path,
            zone_type=cam["zone_type"],
            area_m2=cam["area_m2"],
            children=cam["children"],
            window=15,
        )
        max_risk = max((point["risk"] for point in timeline), default=0)
        max_density = max((point["density"] for point in timeline), default=0.0)
        color, status_text = get_risk_color(max_risk)

        result.append({
            **cam,
            "max_risk": max_risk,
            "max_density": max_density,
            "color": color,
            "status_text": status_text,
        })
    return result


@app.get("/api/risk/{crowd_id}")
def get_risk(
        crowd_id: str,
        zone_type: str = "square",
        area_m2: float = 100.0,
        children: bool = False,
        window: int = 15,
):
    """Считает риск давки по секундам для выбранного файла."""
    if zone_type not in ZONES:
        raise HTTPException(
            status_code=400,
            detail=f"Неизвестный тип зоны. Доступные: {list(ZONES.keys())}"
        )

    file_path = f"ml/{crowd_id}.json"
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail=f"Файл {file_path} не найден")

    return analyse(
        path=file_path,
        zone_type=zone_type,
        area_m2=area_m2,
        children=children,
        window=window,
    )


# Подключаем папку фронтенда строго ПОСЛЕ всех @app.get("/api/...")
app.mount("/", StaticFiles(directory="frontend", html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
