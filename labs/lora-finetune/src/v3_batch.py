"""v3: one pass for everybody.

The rows of a batch go through the frozen weights together. That is the big
part of the work, and it is the same for all of them. Beside it, every row
goes through the strips of its own customer. Nobody changes the model any
more, so nobody waits for somebody else's answer: whoever comes later joins at
the next word.

Punica and vLLM serve many LoRA customers in this way. What is missing here is
a KV cache: this one reads the whole text again for every word.
"""

from __future__ import annotations

import threading
from collections import deque
from concurrent.futures import Future
from dataclasses import dataclass, field

import torch
import torch.nn as nn

from .generation import next_words
from .v0_full import count_weights
from .v1_lora import Adapter, base_id, check_fits, find_layers, replace, same_weights, shape_of


class BatchLoraLayer(nn.Module):
    """A frozen layer, and beside it a stack with the strips of all customers."""

    def __init__(self, base: nn.Module, slots: int, rank: int):
        super().__init__()
        d_in, d_out = shape_of(base)
        like = {"device": base.weight.device, "dtype": base.weight.dtype}
        self.base = base
        self.register_buffer("A", torch.zeros(slots, rank, d_in, **like))
        self.register_buffer("B", torch.zeros(slots, d_out, rank, **like))
        self.register_buffer("scaling", torch.zeros(slots, 1, 1, **like))
        self.slots: list[int] = []      # whose strips each row of the batch gets

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        A = self.A[self.slots]          # one A for every row
        B = self.B[self.slots]
        scaling = self.scaling[self.slots]
        narrow = torch.bmm(x, A.mT)
        update = torch.bmm(narrow, B.mT)
        return self.base(x) + scaling * update

    def fill(self, slot: int, A: torch.Tensor, B: torch.Tensor, scaling: float) -> None:
        rank = len(A)                   # strips with a smaller rank leave zeros
        self.A[slot] = 0
        self.B[slot] = 0
        self.A[slot, :rank] = A
        self.B[slot, :, :rank] = B
        self.scaling[slot] = scaling


@dataclass(eq=False)
class Answer:
    """An answer that somebody waits for."""
    slot: int
    prompt: list[int]
    max_words: int
    words: list[int] = field(default_factory=list)
    text: Future = field(default_factory=Future)


class BatchServer:
    """One frozen model for all customers, and all of them at the same time."""

    def __init__(self, base, tokenizer, target_modules, slots: int = 8, rank: int = 4, most_rows: int = 8):
        self.tokenizer = tokenizer
        self.base_numbers = count_weights(base)
        self.longest = base.config.max_position_embeddings
        self.model = same_weights(base).eval()
        self.frozen = {name: self.model.get_submodule(name) for name in find_layers(self.model, target_modules)}
        self.frozen_id = base_id(self.frozen)
        self.layers = {name: BatchLoraLayer(layer, slots, rank) for name, layer in self.frozen.items()}
        for name, layer in self.layers.items():
            replace(self.model, name, layer)
        self.rank = rank
        self.slots = range(slots)
        self.most_rows = most_rows

        self.slot_of: dict[str, int] = {}
        self.waiting: deque[Answer] = deque()
        self.active: list[Answer] = []
        self.stopped = False
        self.news = threading.Condition()       # guards the four above
        self.passes = 0
        self.words = 0
        self.most_together = 0

    def add(self, customer: str, adapter: Adapter) -> None:
        check_fits(adapter, self.frozen, self.frozen_id)
        if adapter.rank > self.rank:
            raise ValueError(f"the stack has room for rank {self.rank}, these strips have rank {adapter.rank}")
        with self.news:
            # Always a slot that nobody reads from. A customer who trains again gets
            # a new one, and an answer that is half written keeps its old strips.
            slot = self.free_slot()
            for name, layer in self.layers.items():
                A, B = adapter.strips[name]
                layer.fill(slot, A, B, adapter.alpha / adapter.rank)
            self.slot_of[customer] = slot

    def free_slot(self) -> int:
        taken = set(self.slot_of.values())
        taken |= {answer.slot for answer in [*self.active, *self.waiting]}
        for slot in self.slots:
            if slot not in taken:
                return slot
        raise RuntimeError(f"all {len(self.slots)} slots are taken")

    def submit(self, customer: str, question: str, max_words: int = 20) -> Answer:
        prompt = list(self.tokenizer.encode(question))
        if len(prompt) + max_words > self.longest:
            # Found out later, in the pass, it would hit everybody in the batch.
            raise ValueError(f"question and answer together may have {self.longest} words")
        with self.news:
            answer = Answer(self.slot_of[customer], prompt, max_words)
            self.waiting.append(answer)
            self.news.notify()
        return answer

    def one_pass(self) -> None:
        """One pass through the model: the next word for everybody."""
        with self.news:
            while self.waiting and len(self.active) < self.most_rows:
                self.active.append(self.waiting.popleft())
            active = self.active
        if not active:
            return

        slots = [answer.slot for answer in active]
        texts = [answer.prompt + answer.words for answer in active]
        for layer in self.layers.values():
            layer.slots = slots
        words = next_words(self.model, texts, self.tokenizer.pad_token_id)
        for answer, word in zip(active, words):
            self.take(answer, word)

        with self.news:
            self.active = [answer for answer in active if not answer.text.done()]
        self.passes += 1
        self.most_together = max(self.most_together, len(active))

    def take(self, answer: Answer, word: int) -> None:
        finished = word == self.tokenizer.eos_token_id
        if not finished:
            answer.words.append(word)
            self.words += 1
        if finished or len(answer.words) == answer.max_words:
            answer.text.set_result(self.tokenizer.decode(answer.words))

    # -- with threads: many ask, one does the passes --

    def answer(self, customer: str, question: str, max_words: int = 20) -> str:
        return self.submit(customer, question, max_words).text.result()

    def start(self) -> None:
        threading.Thread(target=self.run, daemon=True).start()

    def stop(self) -> None:
        with self.news:
            self.stopped = True
            self.news.notify()

    def run(self) -> None:
        while True:
            with self.news:
                self.news.wait_for(lambda: self.waiting or self.active or self.stopped)
                if self.stopped:
                    return
            try:
                self.one_pass()
            except Exception as error:
                self.give_up(error)

    def give_up(self, error: Exception) -> None:
        """A pass went wrong. Tell everybody in it, or they wait for ever."""
        with self.news:
            for answer in self.active:
                if not answer.text.done():
                    answer.text.set_exception(error)
            self.active = []

    def numbers_in_memory(self) -> int:
        """The stack is full size from the start, however many customers there are."""
        stack = sum(layer.A.numel() + layer.B.numel() for layer in self.layers.values())
        return self.base_numbers + stack
