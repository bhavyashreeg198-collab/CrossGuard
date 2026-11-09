import sqlite3
from pathlib import Path

DB_PATH = Path("security_monitor.db")

def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_conn()
    conn.execute(
        '''
        CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            source_ip TEXT,
            destination_ip TEXT,
            protocol TEXT,
            event_type TEXT NOT NULL,
            severity TEXT NOT NULL,
            risk REAL NOT NULL,
            description TEXT,
            status TEXT DEFAULT 'OPEN'
        )
        '''
    )
    conn.commit()
    conn.close()

def insert_event(event):
    conn = get_conn()
    cur = conn.execute(
        '''
        INSERT INTO events
        (timestamp, source_ip, destination_ip, protocol, event_type,
         severity, risk, description, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''',
        (
            event["timestamp"], event["source_ip"], event["destination_ip"],
            event["protocol"], event["event_type"], event["severity"],
            event["risk"], event["description"], event.get("status", "OPEN")
        )
    )
    conn.commit()
    event_id = cur.lastrowid
    conn.close()
    return event_id

def fetch_events(limit=200):
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]

def update_event_status(event_id: int, status: str):
    conn = get_conn()
    conn.execute("UPDATE events SET status = ? WHERE id = ?", (status, event_id))
    conn.commit()
    conn.close()

def clear_events():
    conn = get_conn()
    conn.execute("DELETE FROM events")
    conn.commit()
    conn.close()
