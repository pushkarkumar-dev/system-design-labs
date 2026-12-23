"""The benchmark is for the owner of a computer. Here only: does it run, and does it count right?"""

import bench
from v2_gpt import GPTConfig


def test_the_benchmark_runs_with_a_very_small_model():
    size = GPTConfig(vocab_size=20, context_length=16, n_embd=16, n_head=2, n_layer=1)
    rows = list(bench.measure("tiny", size, batch=2, every=2))
    assert [row["metric"] for row in rows] == [
        "tiny: training",
        "tiny: v2 writes until the window is full",
        "tiny: v3 writes until the window is full",
        "tiny: v2 writes when the window is full",
        "tiny: v3 writes when the window is full",
    ]
    assert all(int(row["value"].replace(",", "")) > 0 for row in rows)
    assert rows[1]["note"] == "12 tokens after a prompt of 4, one text, on cpu"


def test_the_speed_is_tokens_through_seconds(monkeypatch):
    now = iter([0, 9, 10, 12, 20, 22, 30, 32, 40, 42, 50, 90])  # 9 s, 2 s four times, 40 s
    monkeypatch.setattr(bench, "clock", lambda device: next(now))
    assert bench.writing_speed(lambda: None, count=100, device=None) == 50
