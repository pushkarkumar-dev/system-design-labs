"""v2: one model in memory, and the strips change before every answer.

All customers share the frozen weights. A customer is only a few strips in
memory, and putting on other strips costs next to nothing.

But the model can wear the strips of one customer at a time. An answer takes
many passes through the model, and the strips have to stay on for all of them.
So there is a lock, and whoever comes second waits until the first answer is
finished.
"""

from __future__ import annotations

import threading

from .generation import write
from .v0_full import count_weights
from .v1_lora import Adapter, base_id, check_fits, frozen_layers, inject_lora, lora_layers, put_on, same_weights


class AdapterServer:
    """One frozen model for all customers, and the strips of one customer at a time."""

    def __init__(self, base, tokenizer, target_modules):
        self.tokenizer = tokenizer
        self.base_numbers = count_weights(base)
        self.model = inject_lora(same_weights(base), target_modules).eval()
        self.layers = lora_layers(self.model)
        self.frozen = frozen_layers(self.model)
        self.frozen_id = base_id(self.frozen)
        self.adapters: dict[str, Adapter] = {}
        self.wearing: str | None = None
        self.swaps = 0
        self.lock = threading.Lock()

    def add(self, customer: str, adapter: Adapter) -> None:
        check_fits(adapter, self.frozen, self.frozen_id)
        with self.lock:
            self.adapters[customer] = adapter
            if customer == self.wearing:
                self.wearing = None     # what the model wears is old now

    def answer(self, customer: str, question: str, **how) -> str:
        with self.lock:
            self.wear(customer)
            return write(self.model, self.tokenizer, question, **how)

    def wear(self, customer: str) -> None:
        if customer != self.wearing:
            put_on(self.layers, self.adapters[customer])
            self.wearing = customer
            self.swaps += 1

    def numbers_in_memory(self) -> int:
        return self.base_numbers + sum(adapter.numbers() for adapter in self.adapters.values())
