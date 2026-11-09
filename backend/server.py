import os
import sys
import time
import threading
import json
import traceback
from datetime import datetime
from flask import Flask, request, jsonify
from flask_cors import CORS
from flask_socketio import SocketIO

# Ensure backend dir is on path for imports
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

app = Flask(__name__)
CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")

# Global session
current_session = None


class Session:
    def __init__(self, url, task, settings, sio):
        self.url = url
        self.task = task
        self.settings = settings
        self.sio = sio
        self.status = "running"
        self.questions_answered = 0
        self.questions_skipped = 0
        self.start_time = time.time()
        self.current_question = None
        self.current_answer = None
        self._lock = threading.Lock()
        self._pause_event = threading.Event()
        self._pause_event.set()
        self._stop_event = threading.Event()

    def emit(self, event_type, data):
        self.sio.emit("agent_update", {
            "type": event_type,
            "data": data,
            "timestamp": datetime.now().strftime("%I:%M:%S %p")
        })

    def log(self, message, level="info"):
        print(f"[{level.upper()}] {message}", flush=True)
        self.emit("log", {"message": message, "level": level})

    def pause(self):
        with self._lock:
            self.status = "paused"
            self._pause_event.clear()
        self.emit("status", {"status": "paused"})

    def resume(self):
        with self._lock:
            self.status = "running"
            self._pause_event.set()
        self.emit("status", {"status": "running"})

    def stop(self):
        with self._lock:
            self.status = "stopped"
            self._stop_event.set()
            self._pause_event.set()
        self.emit("status", {"status": "stopped"})

    def is_active(self):
        return self.status in ("running", "paused")

    def wait_if_paused(self):
        self._pause_event.wait()

    def should_stop(self):
        return self._stop_event.is_set()

    def complete(self, message="Session complete"):
        self.status = "completed"
        elapsed = int(time.time() - self.start_time)
        self.emit("completed", {
            "message": message,
            "answered": self.questions_answered,
            "skipped": self.questions_skipped,
            "time": elapsed
        })


def run_agent_task(session):
    try:
        print("[SERVER] Background agent thread starting...", flush=True)
        from agent import run_agent
        run_agent(session)
        print("[SERVER] Background agent thread finished.", flush=True)
    except Exception as e:
        print(f"[SERVER] Agent thread CRASHED: {e}", flush=True)
        traceback.print_exc()
        sys.stdout.flush()
        session.log(f"Agent error: {str(e)}", "warning")
        session.complete(f"Agent crashed: {str(e)}")


@app.route("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/api/agent/start", methods=["POST"])
def agent_start():
    global current_session
    data = request.get_json()
    url = data.get("url", "")
    task = data.get("task", "")
    settings = data.get("settings", {})

    if current_session and current_session.is_active():
        current_session.stop()
        time.sleep(1)

    current_session = Session(url, task, settings, socketio)
    socketio.start_background_task(run_agent_task, current_session)
    return jsonify({"status": "started"})


@app.route("/api/agent/pause", methods=["POST"])
def agent_pause():
    if current_session and current_session.is_active():
        current_session.pause()
        return jsonify({"status": "paused"})
    return jsonify({"status": "no_active_session"}), 400


@app.route("/api/agent/resume", methods=["POST"])
def agent_resume():
    if current_session and current_session.status == "paused":
        current_session.resume()
        return jsonify({"status": "running"})
    return jsonify({"status": "no_paused_session"}), 400


@app.route("/api/agent/stop", methods=["POST"])
def agent_stop():
    if current_session:
        current_session.stop()
        return jsonify({"status": "stopped"})
    return jsonify({"status": "no_active_session"}), 400


@app.route("/api/agent/status")
def agent_status():
    if current_session:
        return jsonify({
            "status": current_session.status,
            "answered": current_session.questions_answered,
            "skipped": current_session.questions_skipped,
            "elapsed": int(time.time() - current_session.start_time),
            "currentQuestion": current_session.current_question,
            "currentAnswer": current_session.current_answer,
        })
    return jsonify({"status": "idle"})


@socketio.on("connect")
def handle_connect():
    print("[SOCKET] Client connected")


@socketio.on("disconnect")
def handle_disconnect():
    print("[SOCKET] Client disconnected")


if __name__ == "__main__":
    print("=" * 50)
    print("AI Web Agent Backend")
    print("Starting on http://localhost:5000")
    print("=" * 50)
    socketio.run(app, host="0.0.0.0", port=5000, debug=False, allow_unsafe_werkzeug=True)
