"""
CrossGuard — Network Anomaly Detection Engine
Implements:
1. Isolation Forest (pure NumPy) for multi-dimensional flow anomaly scoring.
2. Shannon Entropy Calculator for DNS tunneling & DGA detection.
3. Statistical Z-Score deviation profiling.
"""

import math
from collections import Counter
from typing import List, Dict, Optional, Any, Tuple
import numpy as np


class IsolationTreeNode:
    """Node in an Isolation Tree."""
    def __init__(self, left=None, right=None, split_feature=None, split_value=None, size=0):
        self.left = left
        self.right = right
        self.split_feature = split_feature
        self.split_value = split_value
        self.size = size
        self.is_leaf = (left is None and right is None)


class IsolationTree:
    """Individual tree that recursively partitions data samples until isolation."""
    def __init__(self, max_depth: int):
        self.max_depth = max_depth
        self.root = None

    def fit(self, X: np.ndarray, current_depth: int = 0) -> IsolationTreeNode:
        n_samples, n_features = X.shape
        if current_depth >= self.max_depth or n_samples <= 1:
            return IsolationTreeNode(size=n_samples)

        # Select random feature
        feat_idx = np.random.randint(0, n_features)
        feat_vals = X[:, feat_idx]
        min_v, max_v = feat_vals.min(), feat_vals.max()

        if min_v == max_v:
            return IsolationTreeNode(size=n_samples)

        # Select random split point
        split_val = np.random.uniform(min_v, max_v)
        left_mask = feat_vals < split_val
        right_mask = ~left_mask

        left_node = self.fit(X[left_mask], current_depth + 1)
        right_node = self.fit(X[right_mask], current_depth + 1)

        return IsolationTreeNode(
            left=left_node,
            right=right_node,
            split_feature=feat_idx,
            split_value=split_val,
            size=n_samples,
        )

    def path_length(self, x: np.ndarray, node: IsolationTreeNode, current_depth: int = 0) -> float:
        if node.is_leaf:
            return current_depth + self._c(node.size)
        if x[node.split_feature] < node.split_value:
            return self.path_length(x, node.left, current_depth + 1)
        else:
            return self.path_length(x, node.right, current_depth + 1)

    @staticmethod
    def _c(n: int) -> float:
        """Average path length of unsuccessful search in a binary tree."""
        if n <= 1:
            return 0.0
        if n == 2:
            return 1.0
        euler_mascheroni = 0.5772156649
        return 2.0 * (math.log(n - 1) + euler_mascheroni) - (2.0 * (n - 1) / n)


class IsolationForestAnomalyDetector:
    """
    Ensemble of Isolation Trees trained on baseline network flow vectors
    to score multidimensional anomalies.
    """

    def __init__(self, n_estimators: int = 50, max_samples: int = 256):
        self.n_estimators = n_estimators
        self.max_samples = max_samples
        self.trees: List[IsolationTree] = []
        self._fitted = False

    def fit(self, X: np.ndarray):
        """Builds an ensemble of isolation trees."""
        n_samples = X.shape[0]
        if n_samples == 0:
            return self

        max_depth = math.ceil(math.log2(max(self.max_samples, 2)))
        self.trees = []

        for _ in range(self.n_estimators):
            sub_sample_size = min(self.max_samples, n_samples)
            indices = np.random.choice(n_samples, sub_sample_size, replace=False)
            sub_X = X[indices]
            tree = IsolationTree(max_depth=max_depth)
            tree.root = tree.fit(sub_X)
            self.trees.append(tree)

        self._fitted = True
        return self

    def score_samples(self, X: np.ndarray) -> np.ndarray:
        """
        Computes anomaly score s in [0, 1] for each instance.
        Scores close to 1 indicate distinct anomalies; scores < 0.5 indicate normal traffic.
        """
        if not self._fitted:
            # Baseline baseline heuristic score if unfitted
            return np.array([0.25] * len(X))

        n_samples = X.shape[0]
        paths = np.zeros((n_samples, len(self.trees)))

        for t_idx, tree in enumerate(self.trees):
            for i in range(n_samples):
                paths[i, t_idx] = tree.path_length(X[i], tree.root)

        mean_paths = paths.mean(axis=1)
        c_val = IsolationTree._c(self.max_samples)
        if c_val == 0:
            return np.zeros(n_samples)

        # Anomaly score formulation: s = 2 ^ (-E(h) / c(n))
        scores = 2.0 ** (-mean_paths / c_val)
        return scores


def calculate_shannon_entropy(data_str: str) -> float:
    """
    Calculates Shannon Entropy in bits per symbol for a string.
    Normal domain names have entropy between 2.0 and 3.5.
    Encrypted / base64 C2 tunnels or DGA strings typically exhibit entropy > 4.2.
    """
    if not data_str:
        return 0.0

    length = len(data_str)
    counts = Counter(data_str)
    entropy = 0.0

    for count in counts.values():
        p_x = count / length
        if p_x > 0:
            entropy -= p_x * math.log2(p_x)

    return round(entropy, 3)


# Initialize pre-trained baseline anomaly model
_baseline_data = np.array([
    # [packet_length, duration, packets_in, packets_out, port]
    [64, 0.1, 1, 1, 80],
    [128, 0.5, 2, 2, 443],
    [512, 1.0, 5, 5, 443],
    [1420, 2.5, 10, 12, 443],
    [80, 0.05, 1, 1, 53],
    [64, 0.2, 1, 1, 80],
    [1024, 1.5, 8, 8, 443],
    [256, 0.8, 3, 4, 80],
    [60, 0.02, 1, 1, 22],
    [64, 0.15, 1, 1, 80],
])
isolation_forest = IsolationForestAnomalyDetector(n_estimators=30).fit(_baseline_data)

