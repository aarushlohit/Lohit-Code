"""Lab 00 exercise: implement these three functions. See README.md for the contract."""

from __future__ import annotations

import numpy as np


def softmax(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    """Return a probability distribution over ``logits`` (1-D).

    - Numerically stable (no overflow for large logits).
    - ``temperature == 0`` -> one-hot at the argmax (first index on ties).
    - ``temperature < 0`` -> ValueError.
    """
    raise NotImplementedError


def top_p_filter(probs: np.ndarray, p: float) -> np.ndarray:
    """Keep the smallest highest-probability set with cumulative mass >= p; renormalize."""
    raise NotImplementedError


def sample(
    logits: np.ndarray,
    rng: np.random.Generator,
    temperature: float = 1.0,
    top_p: float = 1.0,
) -> int:
    """Sample one token index from ``logits`` using temperature and nucleus filtering."""
    raise NotImplementedError
