import time
import random
import threading
from datetime import datetime, timezone
import requests

API = "http://127.0.0.1:8000/api/events"

ATTACK_SCENARIOS = [
    {
        "name": "DDoS SYN Flood",
        "events": [
            ("PORT_SCAN", "TCP", "MEDIUM", "Initial reconnaissance scan", 35),
            ("SYN_FLOOD", "TCP", "CRITICAL", "High volume SYN requests from multiple sources", 95),
            ("SYN_FLOOD", "TCP", "CRITICAL", "High volume SYN requests from multiple sources", 95),
            ("SYN_FLOOD", "TCP", "CRITICAL", "High volume SYN requests from multiple sources", 98)
        ]
    },
    {
        "name": "Data Exfiltration via DNS",
        "events": [
            ("DNS_ANOMALY", "DNS", "LOW", "Slight increase in TXT record queries", 25),
            ("DNS_ANOMALY", "DNS", "MEDIUM", "Consistent large DNS payloads observed", 45),
            ("DATA_EXFILTRATION", "DNS", "HIGH", "Known exfiltration pattern over DNS", 85)
        ]
    },
    {
        "name": "Brute Force to Command Injection",
        "events": [
            ("BRUTE_FORCE", "SSH", "MEDIUM", "Repeated failed SSH logins", 40),
            ("BRUTE_FORCE", "SSH", "HIGH", "High-frequency SSH login attempts", 70),
            ("UNAUTHORIZED_ACCESS", "SSH", "CRITICAL", "Successful login after brute force", 95),
            ("SUSPICIOUS_HTTP", "HTTP", "HIGH", "Command injection payload detected in web access log", 80)
        ]
    }
]

BACKGROUND_NOISE = [
    ("NORMAL_TRAFFIC", "HTTP", "LOW", "Standard web request", 5),
    ("NORMAL_TRAFFIC", "DNS", "LOW", "Standard DNS query", 2),
    ("NORMAL_TRAFFIC", "TCP", "LOW", "Keep-alive packet", 1),
    ("MINOR_ANOMALY", "UDP", "LOW", "Malformed UDP packet (likely noise)", 15)
]

def generate_ip():
    return f"{random.randint(10, 192)}.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"

def send_event(event_type, protocol, severity, description, risk, source=None, dest=None):
    payload = {
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source_ip": source or generate_ip(),
        "destination_ip": dest or "10.0.0.50",
        "protocol": protocol,
        "event_type": event_type,
        "severity": severity,
        "risk": risk,
        "description": description,
        "status": "OPEN",
    }
    try:
        requests.post(API, json=payload, timeout=5)
    except:
        pass

def run_noise():
    while True:
        event = random.choice(BACKGROUND_NOISE)
        send_event(*event)
        time.sleep(random.uniform(0.5, 2.0))

def run_attacks():
    while True:
        scenario = random.choice(ATTACK_SCENARIOS)
        source = generate_ip()
        target = "10.0.0." + str(random.randint(10, 100))
        
        print(f"[*] Simulating Attack Scenario: {scenario['name']} from {source}")
        
        for event in scenario["events"]:
            send_event(*event, source=source, dest=target)
            time.sleep(random.uniform(1.0, 3.0))
            
        time.sleep(random.uniform(15.0, 45.0))

if __name__ == "__main__":
    print("Starting Advanced Threat Simulator...")
    threading.Thread(target=run_noise, daemon=True).start()
    threading.Thread(target=run_attacks, daemon=True).start()
    
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("Simulator stopped.")
