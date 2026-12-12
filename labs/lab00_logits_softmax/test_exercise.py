import numpy as np
import pytest

from exercise import sample, softmax, top_p_filter


# ---- softmax ---------------------------------------------------------------

def test_softmax_is_a_distribution():
    p = softmax(np.array([2.0, 1.0, 0.1]))
    assert p.shape == (3,)
    assert np.all(p > 0)
    assert p.sum() == pytest.approx(1.0)


def test_softmax_known_values():
    p = softmax(np.array([0.0, np.log(3.0)]))  # e^0 : e^ln3 = 1 : 3
    assert p == pytest.approx([0.25, 0.75])


def test_softmax_shift_invariant():
    z = np.array([1.0, 2.0, 3.0])
    assert softmax(z) == pytest.approx(softmax(z + 100.0))


def test_softmax_numerically_stable():
    p = softmax(np.array([1000.0, 1001.0]))
    assert np.all(np.isfinite(p))
    assert p.sum() == pytest.approx(1.0)


def test_low_temperature_sharpens_high_flattens():
    z = np.array([1.0, 2.0, 3.0])
    assert softmax(z, 0.5).max() > softmax(z).max() > softmax(z, 5.0).max()


def test_temperature_zero_is_greedy_first_tie():
    assert softmax(np.array([1.0, 5.0, 5.0]), 0.0).tolist() == [0.0, 1.0, 0.0]


def test_negative_temperature_rejected():
    with pytest.raises(ValueError):
        softmax(np.array([1.0, 2.0]), -1.0)


# ---- top-p -----------------------------------------------------------------

def test_top_p_keeps_smallest_nucleus():
    probs = np.array([0.1, 0.5, 0.15, 0.25])
    # sorted: 0.5, 0.25 (cum 0.75), 0.15 (cum 0.90) -> nucleus for p=0.8 is {1, 3, 2}
    out = top_p_filter(probs, 0.8)
    assert out[0] == 0.0
    assert out.sum() == pytest.approx(1.0)
    assert out[[1, 3, 2]] == pytest.approx(np.array([0.5, 0.25, 0.15]) / 0.9)


def test_top_p_one_is_identity():
    probs = np.array([0.2, 0.3, 0.5])
    assert top_p_filter(probs, 1.0) == pytest.approx(probs)


def test_top_p_tiny_keeps_only_argmax():
    assert top_p_filter(np.array([0.2, 0.7, 0.1]), 0.01).tolist() == [0.0, 1.0, 0.0]


@pytest.mark.parametrize("bad", [0.0, -0.1, 1.5])
def test_top_p_rejects_out_of_range(bad):
    with pytest.raises(ValueError):
        top_p_filter(np.array([0.5, 0.5]), bad)


# ---- sample ----------------------------------------------------------------

def test_sample_returns_int_and_is_seeded():
    z = np.array([1.0, 2.0, 3.0])
    a = [sample(z, np.random.default_rng(7)) for _ in range(5)]
    b = [sample(z, np.random.default_rng(7)) for _ in range(5)]
    assert a == b
    assert all(isinstance(i, int) for i in a)


def test_sample_greedy_at_temperature_zero():
    rng = np.random.default_rng(0)
    assert {sample(np.array([0.1, 3.0, 2.9]), rng, temperature=0.0) for _ in range(50)} == {1}


def test_sample_frequencies_match_distribution():
    z = np.array([0.0, np.log(3.0)])  # expect ~25% / 75%
    rng = np.random.default_rng(42)
    draws = np.array([sample(z, rng) for _ in range(20_000)])
    assert (draws == 1).mean() == pytest.approx(0.75, abs=0.02)


def test_sample_never_picks_outside_nucleus():
    z = np.log(np.array([0.05, 0.6, 0.35]))
    rng = np.random.default_rng(1)
    assert 0 not in {sample(z, rng, top_p=0.9) for _ in range(2_000)}
