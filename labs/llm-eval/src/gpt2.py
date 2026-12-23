"""GPT-2, a real model with the two functions of toy_model.py.

Needs torch and transformers:  pip install -e '.[gpt2]'
"""

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

from .questions import LETTERS


class Gpt2:
    def __init__(self, name: str = "gpt2"):
        self.tokenizer = AutoTokenizer.from_pretrained(name)
        self.model = AutoModelForCausalLM.from_pretrained(name).eval()
        # The space belongs to the token: after "Answer:" comes " B", not "B".
        self.letters = {letter: self._tokens(f" {letter}")[0, 0] for letter in LETTERS}

    def chances(self, prompt: str) -> dict[str, float]:
        with torch.inference_mode():
            row = self.model(self._tokens(prompt)).logits[0, -1].softmax(dim=0)
        return {letter: row[token].item() for letter, token in self.letters.items()}

    def write(self, prompt: str) -> str:
        """The five likeliest tokens, one after the other."""
        tokens = self._tokens(prompt)
        with torch.inference_mode():
            for _ in range(5):
                best = self.model(tokens).logits[:, -1:].argmax(dim=-1)
                tokens = torch.cat([tokens, best], dim=1)
        return self.tokenizer.decode(tokens[0, -5:])

    def _tokens(self, text: str):
        return self.tokenizer(text, return_tensors="pt").input_ids
