SEVERITY_SCORE = {
    "LOW": 15,
    "MEDIUM": 35,
    "HIGH": 65,
    "CRITICAL": 90,
}

def calculate_risk(event, related_count=0):
    base = SEVERITY_SCORE.get(event["severity"], 20)
    correlation_bonus = min(20, related_count * 5)
    frequency_bonus = 10 if event["event_type"] in {
        "SYN_FLOOD", "UDP_FLOOD", "ICMP_FLOOD", "BRUTE_FORCE"
    } else 0
    return min(100, base + correlation_bonus + frequency_bonus)

def severity_from_risk(risk):
    if risk >= 75:
        return "CRITICAL"
    if risk >= 50:
        return "HIGH"
    if risk >= 25:
        return "MEDIUM"
    return "LOW"

def correlate(events):
    # Simple academic correlation: group events from the same source.
    stories = []
    groups = {}

    for event in events:
        key = event.get("source_ip") or "unknown"
        groups.setdefault(key, []).append(event)

    for source, group in groups.items():
        if len(group) < 2:
            continue

        protocols = sorted(set(e["protocol"] for e in group if e["protocol"]))
        types = [e["event_type"] for e in group]
        risk = min(
            100,
            max(e["risk"] for e in group) + min(20, (len(group) - 1) * 5)
        )

        stories.append({
            "source_ip": source,
            "event_count": len(group),
            "protocols": protocols,
            "events": types,
            "risk": risk,
            "title": "Cross-Protocol Suspicious Activity"
        })

    stories.sort(key=lambda x: x["risk"], reverse=True)
    return stories
