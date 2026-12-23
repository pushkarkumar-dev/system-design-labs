"""One part for each version: what it can do, and the problem it still has.

    python -m pytest -q
"""

import random

import pytest

from src import CachingExecutor, Executor, OffloadingExecutor, v1_cached
from src.gpu import OutOfMemory
from src.nodes import Model
from src.v0_dag import check, in_order, is_link, sources
from src.v2_offload import SharedGpu

from .conftest import workflow

ALL = [Executor, CachingExecutor, OffloadingExecutor]

# Every setting of the example workflow, with another value.
CHANGES = [
    {"ckpt_name": "anime.safetensors"},
    {"text": "a dog"},
    {"negative_text": "blurry"},
    {"seed": 6},
    {"steps": 3},
    {"cfg": 4},
    {"sampler_name": "heun"},
    {"scheduler": "karras"},
    {"denoise": 0.5},
    {"width": 128},
    {"height": 128},
]


def picture(executor, flow) -> list:
    return executor.run(flow)["9"][0].pixels


def ran(executor) -> list[str]:
    return [node_id for what, node_id in executor.log if what == "ran"]


def moved(executor, way: str) -> list[str]:
    return [f"{model.file[0]}:{model.part}" for what, model in executor.log if what == way]


# v0: the order


class TestOrder:
    def test_a_node_comes_after_the_nodes_it_needs(self):
        order = in_order(workflow())
        assert order == ["4", "5", "6", "7", "3", "8", "9"]

    def test_the_order_of_the_file_does_not_matter(self):
        nodes = list(workflow().items())
        for seed in range(50):
            random.Random(seed).shuffle(nodes)
            flow = dict(nodes)
            order = in_order(flow)
            assert sorted(order) == sorted(flow)
            for place, node_id in enumerate(order):
                assert sources(flow[node_id]) <= set(order[:place])

    def test_a_circle_is_an_error(self):
        flow = workflow()
        flow["4"]["inputs"]["ckpt_name"] = ["8", 0]
        with pytest.raises(ValueError, match="never get all their inputs"):
            in_order(flow)

    def test_a_wire_from_nowhere_is_an_error(self):
        with pytest.raises(ValueError, match=r"nodes \['8', '9'\] never get"):
            in_order(workflow(vae=["99", 0]))

    def test_what_is_a_wire(self):
        assert is_link(["4", 0])
        for setting in ("4", 0, ["4"], [4, 0], ["4", "0"], ["4", True], ["a", 1, 2], None):
            assert not is_link(setting)


class TestRun:
    @pytest.mark.parametrize("version", ALL)
    @pytest.mark.parametrize("change", CHANGES, ids=lambda c: next(iter(c)))
    def test_every_setting_changes_the_picture(self, version, change):
        executor = version(20_000)
        before = picture(executor, workflow())
        after = picture(executor, workflow(**change))
        assert after != before
        assert after == picture(Executor(20_000), workflow(**change))

    def test_the_wire_brings_the_output_with_the_right_number(self, a_node):
        a_node("Two", lambda: ("first", "second"))
        a_node("Same", lambda value: (value,))
        flow = {"a": {"class_type": "Two", "inputs": {}}, "b": {"class_type": "Same", "inputs": {"value": ["a", 1]}}}
        assert Executor().run(flow)["b"] == ("second",)

    def test_everything_runs_again_every_time(self):
        """The problem that v1 solves."""
        executor = Executor()
        for flow in (workflow(), workflow(), workflow(seed=6)):
            executor.run(flow)
            assert len(ran(executor)) == 7
            assert moved(executor, "in") == ["p:clip", "p:model", "p:vae"]


class TestCheck:
    def test_a_good_workflow(self):
        check(workflow())

    def test_a_missing_input_is_an_error(self):
        flow = workflow()
        del flow["8"]["inputs"]["vae"]
        with pytest.raises(ValueError, match=r"node 8 \(VAEDecode\): missing a required argument: 'vae'"):
            check(flow)
        with pytest.raises(TypeError, match="vae"):
            Executor().run(flow)

    def test_an_input_that_does_not_exist_is_an_error(self):
        flow = workflow()
        flow["8"]["inputs"]["latent"] = ["3", 0]
        with pytest.raises(ValueError, match="node 8 .* 'latent'"):
            check(flow)

    def test_an_unknown_kind_of_node_is_an_error(self):
        flow = workflow()
        flow["8"]["class_type"] = "Upscale"
        with pytest.raises(ValueError, match="node 8: there is no Upscale"):
            check(flow)


# v1: the cache


class TestCache:
    @pytest.mark.parametrize("change, nodes", [
        ({}, []),
        ({"seed": 6}, ["3", "8", "9"]),
        ({"steps": 3}, ["3", "8", "9"]),
        ({"text": "a dog"}, ["6", "3", "8", "9"]),
        ({"width": 128}, ["5", "3", "8", "9"]),
        ({"filename_prefix": "sofa"}, ["9"]),
        ({"ckpt_name": "anime.safetensors"}, ["4", "6", "7", "3", "8", "9"]),
    ], ids=str)
    def test_only_what_changed_and_what_comes_after_it_runs(self, change, nodes):
        executor = CachingExecutor(20_000)
        executor.run(workflow())
        executor.run(workflow(**change))
        assert ran(executor) == nodes

    def test_the_names_of_the_nodes_do_not_matter(self):
        """Two people build the same workflow, with other numbers on the nodes."""
        flow = {}
        for node_id, node in workflow().items():
            inputs = {k: [v[0] + "0", v[1]] if is_link(v) else v for k, v in node["inputs"].items()}
            flow[node_id + "0"] = {"class_type": node["class_type"], "inputs": inputs}
        executor = CachingExecutor()
        executor.run(workflow())
        executor.run(flow)
        assert ran(executor) == []

    def test_two_wires_that_change_places_are_a_new_recipe(self):
        executor = CachingExecutor()
        before = picture(executor, workflow())
        assert picture(executor, workflow(positive=["7", 0], negative=["6", 0])) != before
        assert ran(executor) == ["3", "8", "9"]

    def test_many_paths_do_not_mean_many_recipes(self, a_node):
        """30 nodes that use the one before them twice: 2 ** 30 ways through the graph."""
        a_node("Join", lambda a, b: (1,))
        flow = {"0": {"class_type": "Join", "inputs": {"a": 1, "b": 1}}}
        for i in range(1, 31):
            flow[str(i)] = {"class_type": "Join", "inputs": {"a": [str(i - 1), 0], "b": [str(i - 1), 0]}}
        executor = CachingExecutor()
        executor.run(flow)
        assert len(executor.cache) == 31

    def test_a_node_that_failed_runs_again(self, a_node):
        answers = [RuntimeError("no luck"), "done"]

        def node():
            answer = answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return (answer,)

        a_node("Luck", node)
        flow = {"1": {"class_type": "Luck", "inputs": {}}}
        executor = CachingExecutor()
        with pytest.raises(RuntimeError):
            executor.run(flow)
        assert executor.run(flow)["1"] == ("done",)

    def test_the_cache_does_not_grow_forever(self, monkeypatch):
        monkeypatch.setattr(v1_cached, "CACHE_SIZE", 20)
        executor = CachingExecutor()
        for seed in range(50):
            executor.run(workflow(seed=seed))
            assert len(executor.cache) <= 20 + 7

    def test_a_second_checkpoint_does_not_fit(self):
        """The problem that v2 solves."""
        executor = CachingExecutor(12_000)
        executor.run(workflow())
        with pytest.raises(OutOfMemory, match="needs 5135 MB, 3428 MB are free"):
            executor.run(workflow(ckpt_name="anime.safetensors"))


# v2: the memory of the GPU


def model(name: str, mb: int) -> Model:
    return Model(name, "model", mb)


class TestOffloading:
    def test_the_model_that_was_not_used_for_the_longest_time_moves_out(self):
        gpu = SharedGpu(10, [])
        a, b, c = model("a", 4), model("b", 4), model("c", 4)
        for m in (a, b, a, c):
            gpu.use(m)
        assert gpu.models == [a, c]
        assert gpu.log == [("in", a), ("in", b), ("out", b), ("in", c)]

    def test_as_many_move_out_as_needed(self):
        gpu = SharedGpu(10, [])
        small = [model(str(i), 3) for i in range(3)]
        for m in small + [model("big", 7)]:
            gpu.use(m)
        assert [m.file for m in gpu.models] == ["2", "big"]

    def test_a_model_that_is_bigger_than_the_gpu_is_an_error(self):
        gpu = SharedGpu(10, [])
        gpu.use(model("a", 4))
        with pytest.raises(OutOfMemory):
            gpu.use(model("huge", 11))
        assert len(gpu.models) == 1

    def test_a_second_checkpoint_finds_its_place(self):
        executor = OffloadingExecutor(12_000)
        executor.run(workflow())
        flow = workflow(ckpt_name="anime.safetensors")
        assert picture(executor, flow) == picture(Executor(), flow)
        assert moved(executor, "out") == ["p:clip", "p:model"]

    def test_a_result_from_the_cache_moves_no_model(self):
        """Two workflows in turn. The cache has both, so their models have nothing to do."""
        executor = OffloadingExecutor(8_000)
        moves = []
        for _ in range(3):
            for file in ("photo.safetensors", "anime.safetensors"):
                executor.run(workflow(ckpt_name=file))
                moves.append(len(moved(executor, "in")))
        assert moves == [3, 3, 0, 0, 0, 0]

    def test_a_new_seed_does_not_need_the_text_encoder(self):
        executor = OffloadingExecutor(8_000)
        executor.run(workflow())
        executor.run(workflow(ckpt_name="anime.safetensors"))
        executor.run(workflow(seed=6))
        assert moved(executor, "in") == ["p:model", "p:vae"]  # p:clip is outside too, and stays there

    @pytest.mark.parametrize("vram_mb", [5_200, 7_000, 8_000, 12_000, 24_000])
    def test_the_same_pictures_as_without_a_cache(self, vram_mb):
        """200 runs with random changes. A cache may save work, but nobody may see it."""
        dice = random.Random(vram_mb)
        executor = OffloadingExecutor(vram_mb)
        for _ in range(200):
            flow = workflow(
                ckpt_name=dice.choice(["photo", "anime", "sketch"]), text=dice.choice(["cat", "dog"]),
                seed=dice.randrange(3), steps=dice.choice([1, 2]), width=dice.choice([8, 16]), height=8,
            )
            assert picture(executor, flow) == picture(Executor(), flow)
            assert executor.gpu.used() <= vram_mb
