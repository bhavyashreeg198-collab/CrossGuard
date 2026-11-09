# Cross-Protocol Security Monitor - Prototype

Academic prototype for an AI-based NIDS + SIEM + cross-protocol correlation project.

## Current prototype
- FastAPI backend
- SQLite event store
- Live-refresh dashboard
- Safe synthetic security-event simulator
- Rule-based risk scoring
- Cross-protocol correlation
- Attack-story grouping
- Event filtering

## Run on Windows

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
python main.py
```

Open http://127.0.0.1:8000

In another terminal, activate the venv and run:

```powershell
python simulator.py
```

The simulator creates synthetic events locally. It does not attack another machine or network.

## Current limitation
This first-review version uses synthetic events so the prototype can be demonstrated reliably. Real packet capture, authentication, AI anomaly detection, email alerts, response controls, installer, and production hardening are next stages.
