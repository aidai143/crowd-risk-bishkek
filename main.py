import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from ml.risk import analyse, ZONES

app = FastAPI(title="Crowd Risk Bishkek API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return FileResponse("index.html")


@app.get("/api/zones")
def get_zones():
    """Отдаёт фронтенду список доступных типов зон и их пороги."""
    return ZONES


@app.get("/api/risk/{crowd_id}")
def get_risk(
        crowd_id: str,
        zone_type: str = "square",
        area_m2: float = 100.0,
        children: bool = False,
        window: int = 15,
):
    """Считает риск давки по секундам для выбранного файла (crowd1, crowd2, crowd3)."""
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


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)