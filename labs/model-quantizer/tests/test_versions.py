import numpy as np
import pytest

from src import v1_int4, v3_blocks
from src.schemes import VERSIONS, bell_curve, error, run

ALL = list(VERSIONS)
COUNT = 1 << 16


@pytest.mark.parametrize(
    "version, bits, smaller", [("v0", 8, 4.0), ("v1", 4, 8.0), ("v2", 5, 6.4), ("v3", 4.5, 7.11)]
)
def test_the_size_counts_the_scales_too(version, bits, smaller):
    result = run(version, bell_curve(COUNT))
    assert result.bits_per_weight == pytest.approx(bits, abs=0.001)
    assert result.times_smaller == pytest.approx(smaller, abs=0.01)


def test_v0_is_off_by_half_a_step_at_most():
    weights = bell_curve(COUNT)
    step = np.abs(weights).max() / 127
    assert run("v0", weights).worst <= step / 2 * 1.0001


def test_the_largest_weight_comes_back_exactly_and_a_small_one_does_not():
    restored = run("v0", [1.0, 0.01]).restored
    assert restored[0] == pytest.approx(1.0, abs=1e-6)
    assert restored[1] == pytest.approx(0.0079, abs=0.0001)  # 21% too small


def test_one_large_weight_ruins_everything_that_shares_its_scale():
    weights = bell_curve(4096, outlier=50)
    others = np.arange(4096) != 2048

    lost = {version: error(weights[others], run(version, weights).restored[others]) for version in ALL}
    assert lost["v0"] < 0.12
    assert lost["v1"] > 0.95
    assert lost["v2"] < 0.13
    assert lost["v3"] < 0.12


@pytest.mark.parametrize("version", ["v2", "v3"])
def test_the_other_groups_do_not_notice_the_large_weight(version):
    normal = run(version, bell_curve(4096)).restored
    with_outlier = run(version, bell_curve(4096, outlier=50)).restored
    same = normal == with_outlier
    assert same[:2048].all() and same[2080:].all()
    assert not same[2048:2080].all()


def test_groups_do_not_help_the_group_of_the_large_weight():
    """The largest single error stays the same. Only the others get better."""
    weights = bell_curve(4096, outlier=50)
    v1, v2 = run("v1", weights), run("v2", weights)
    np.testing.assert_allclose(v1.restored[2048:2080], v2.restored[2048:2080], rtol=1e-6)
    assert v2.error < v1.error / 5


@pytest.mark.parametrize("seed", range(5))
def test_v3_loses_less_than_v2_with_fewer_bits(seed):
    weights = bell_curve(COUNT, seed=seed)
    v2, v3 = run("v2", weights), run("v3", weights)
    assert v3.size < v2.size
    assert v3.error < 0.92 * v2.error


@pytest.mark.parametrize("version", ALL)
def test_plus_and_minus_are_treated_alike(version):
    """The largest weight of a group can lie below zero."""
    weights = bell_curve(1024)
    mirrored = run(version, -weights).restored
    np.testing.assert_array_equal(mirrored, -run(version, weights).restored)


def test_v3_has_no_level_plus_8():
    """One weight takes level -8. Its mirror image would need +8 and gets +7."""
    weights = np.zeros(32, np.float32)
    weights[3], weights[20] = -0.8, 0.8
    restored = run("v3", weights).restored
    assert restored[3] == pytest.approx(-0.8, abs=0.001)
    assert restored[20] == pytest.approx(0.7, abs=0.001)


def test_v3_blocks_written_one_weight_after_the_other():
    """The same block as a plain loop, byte by byte."""
    weights = bell_curve(320, outlier=5)
    data = v3_blocks.quantize(weights)
    for number in range(10):
        group = weights[32 * number : 32 * number + 32]
        peak = max(group, key=abs)
        scale = peak / np.float32(-8)
        levels = [min(15, int(weight / scale + 8.5)) for weight in group]
        expected = np.float16(scale).tobytes()
        expected += bytes(levels[i] + 16 * levels[i + 16] for i in range(16))
        assert data[18 * number : 18 * number + 18] == expected


@pytest.mark.parametrize("version", ALL)
@pytest.mark.parametrize("count", [1, 2, 31, 32, 33, 100])
def test_any_number_of_weights(version, count):
    weights = bell_curve(count, seed=3)
    result = run(version, weights)
    assert result.restored.shape == (count,)
    assert result.error < 0.25


@pytest.mark.parametrize("version", ALL)
def test_zeros_stay_zeros(version):
    result = run(version, np.zeros(64))
    assert not result.restored.any()
    assert result.error == 0


@pytest.mark.parametrize("version", ALL)
def test_only_the_ratio_of_the_weights_counts(version):
    small = run(version, bell_curve(1024))
    large = run(version, bell_curve(1024) * 1024)
    assert large.error == pytest.approx(small.error, rel=1e-3)


def test_weights_can_be_too_small_or_too_large_for_the_short_scale_of_v3():
    tiny = bell_curve(1024) * np.float32(1e-6)
    assert run("v2", tiny).error < 0.12
    assert run("v3", tiny).error == 1.0  # the scale becomes zero, and all weights with it
    with pytest.raises(ValueError):
        run("v3", [1e6, 1.0])


def test_two_levels_share_a_byte():
    assert v1_int4.pack(np.array([1, -1])) == bytes([0xF1])
    every_level = np.arange(-8, 8)
    assert v1_int4.unpack(v1_int4.pack(every_level)).tolist() == every_level.tolist()


def test_the_error_is_a_share_of_the_weights():
    weights = bell_curve(1024)
    assert error(weights, weights) == 0
    assert error(weights, np.zeros(1024)) == pytest.approx(1)


@pytest.mark.parametrize("weights", [[], [1.0, float("nan")], [float("inf")]])
def test_what_cannot_be_quantized(weights):
    with pytest.raises(ValueError):
        run("v0", weights)


def test_an_unknown_version():
    with pytest.raises(ValueError):
        run("v9", [1.0])
