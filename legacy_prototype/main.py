from pathlib import Path

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from db import clear_events, fetch_events, init_db, insert_event
from detection import correlate

app = FastAPI(title="Cross-Protocol Security Monitor")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE = Path(__file__).parent

@app.on_event("startup")
def startup():
    init_db()

from fastapi.staticfiles import StaticFiles

@app.get("/")
def home():
    return FileResponse(BASE / "static" / "index.html")

app.mount("/assets", StaticFiles(directory=BASE / "static" / "assets"), name="assets")

@app.get("/api/events")
def events(
    risk_min: float = Query(0, ge=0, le=100),
    protocol: str = "",
    event_type: str = "",
):
    rows = fetch_events(500)
    filtered = [
        e for e in rows
        if e["risk"] >= risk_min
        and (not protocol or e["protocol"] == protocol)
        and (not event_type or e["event_type"] == event_type)
    ]
    return {"events": filtered}

@app.post("/api/events")
def create_event(event: dict):
    event_id = insert_event(event)
    return {"id": event_id, "message": "event stored"}

@app.get("/api/stories")
def stories():
    return {"stories": correlate(fetch_events(500))}

@app.get("/api/stats")
def stats():
    events = fetch_events(500)
    return {
        "total": len(events),
        "high_risk": sum(e["risk"] >= 50 for e in events),
        "critical": sum(e["risk"] >= 75 for e in events),
        "suspicious": sum(e["risk"] >= 25 for e in events),
        "protocols": len(set(e["protocol"] for e in events if e["protocol"])),
    }

@app.delete("/api/events")
def delete_events():
    clear_events()
    return {"message": "events cleared"}

@app.put("/api/events/{event_id}")
def update_event(event_id: int, payload: dict):
    from db import update_event_status
    update_event_status(event_id, payload.get("status", "REVIEWED"))
    return {"message": "updated"}

@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    return FileResponse(BASE / "static" / "index.html")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
