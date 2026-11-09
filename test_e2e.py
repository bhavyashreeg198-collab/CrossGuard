"""Full end-to-end test: starts agent, waits for completion, reports results."""
import urllib.request
import json
import time

API = "http://localhost:5000"

# Start agent
data = json.dumps({
    "url": "http://localhost:8080/index.html",
    "task": "Answer all quiz questions",
    "settings": {
        "browser": "chromium",
        "maxQuestions": 10,
        "model": "llama3.1",
        "confidenceThreshold": 0.3
    }
}).encode()

req = urllib.request.Request(f"{API}/api/agent/start", data=data, headers={"Content-Type": "application/json"}, method="POST")
r = urllib.request.urlopen(req)
print("Start:", r.read().decode())

# Poll for completion
for i in range(60):
    time.sleep(2)
    r = urllib.request.urlopen(f"{API}/api/agent/status")
    status = json.loads(r.read().decode())
    s = status.get("status", "unknown")
    a = status.get("answered", 0)
    print(f"  [{i*2}s] status={s} answered={a}")
    if s in ("completed", "stopped"):
        print("\n=== FINAL RESULT ===")
        print(json.dumps(status, indent=2))
        break
else:
    print("Timeout after 120s")

print("\nDone.")
