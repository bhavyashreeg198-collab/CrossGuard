"""
CrossGuard — Detection Package Initialization
Exports central detection engine and data models.
"""

from backend.detection.models import DetectionEvent, RuleConfig, DetectionStats
from backend.detection.engine import DetectionEngine, detection_engine

__all__ = [
    "DetectionEvent",
    "RuleConfig",
    "DetectionStats",
    "DetectionEngine",
    "detection_engine",
]

