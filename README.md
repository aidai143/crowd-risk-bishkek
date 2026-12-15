# Crowd Risk Bishkek

Real-time crowd crush risk monitoring and early warning system powered by computer vision people counts, crowd density analysis, and flow growth rate.

---

## Features

* **Per-Second Risk Scoring (0–100):** Evaluates current crowd density (people per m²), deviation from location baselines, and rapid surges over a configurable time window.
* **Location-Specific Thresholds:** Built-in density profiles for public squares (`square`), stadiums (`stadium`), transit stops (`stop`), and narrow alleys (`alley`).
* **Children Mode (`children`):** Automatically lowers the critical density limit by 30% (`CHILD_FACTOR = 0.7`) when children are present.
* **FastAPI REST API:** Lightweight, fast endpoints with built-in interactive Swagger documentation (`/docs`).
* **Web Dashboard:** Interactive UI for adjusting zone parameters and visualizing risk dynamics in real time.

---

## Project Structure

```text
crowd-risk-bishkek/
├── main.py              # FastAPI backend server and API routes
├── index.html           # Web dashboard for risk visualization
├── requirements.txt     # Python dependencies
├── .gitignore           # Git ignore rules
└── ml/
    ├── risk.py          # Density, growth rate, and risk index calculation logic
    ├── crowd1.json      # Raw people count data (stream 1)
    ├── crowd2.json      # Raw people count data (stream 2)
    ├── crowd3.json      # Raw people count data (stream 3)
    └── crowd3_risk.json # Reference calculation output for validation
