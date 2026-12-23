"""The same four versions with a real model, GPT-2.

Needs torch and transformers:  pip install -e '.[gpt2]'

    python scripts/gpt2.py            some minutes
    python scripts/gpt2.py --quick    one shop only, to see that it runs

GPT-2 is from 2019 and small. It sorts tickets badly, and that is fine: the
question is how far the promised score is from the true one.
"""

import argparse
import sys
from pathlib import Path
from statistics import mean

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.optimizer import VERSIONS, optimize  # noqa: E402
from src.tickets import TEAMS, shop  # noqa: E402


class Gpt2:
    """Prompt in, the likeliest of the four team names out."""

    def __init__(self):
        self.tokenizer = AutoTokenizer.from_pretrained("gpt2")
        self.model = AutoModelForCausalLM.from_pretrained("gpt2").eval()
        self.teams = {team: self.tokenizer(f" {team}").input_ids[0] for team in TEAMS}

    def __call__(self, prompt: str) -> str:
        tokens = self.tokenizer(prompt, return_tensors="pt").input_ids
        with torch.inference_mode():
            row = self.model(tokens, logits_to_keep=1).logits[0, -1]
        return max(self.teams, key=lambda team: row[self.teams[team]].item())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--quick", action="store_true")
    shops = 1 if parser.parse_args().quick else 5

    llm = Gpt2()
    says = {version: [] for version in VERSIONS}
    truth = {version: [] for version in VERSIONS}
    for seed in range(shops):
        data = shop(seed, validation=40, test=60, hidden=100)
        for version in VERSIONS:
            result = optimize(version, llm, data, seed, trials=10)
            says[version].append(result.says)
            truth[version].append(result.truth)
            print(f"shop {seed}  {version}  says {result.says:4.0%}   truth {result.truth:4.0%}   {result.calls} calls", flush=True)
    print(f"\nmean of {shops}:")
    for version in VERSIONS:
        print(f"        {version}  says {mean(says[version]):4.0%}   truth {mean(truth[version]):4.0%}")


if __name__ == "__main__":
    main()
