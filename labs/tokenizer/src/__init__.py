"""A BPE tokenizer in four versions. Each one runs, and each one solves the
problem of the one before:

- v0_char     one token for each character. Unknown characters are lost.
- v1_bpe      bytes and merges. Nothing is unknown, but merges glue words together.
- v2_gpt2bpe  merges stay inside a word, as in GPT-2. Slow.
- v3_fast     the same tokens as v2, with much less work.
"""

from .v0_char import CharTokenizer
from .v1_bpe import BPETokenizer
from .v2_gpt2bpe import GPT2BPETokenizer
from .v3_fast import FastBPETokenizer

__all__ = ["CharTokenizer", "BPETokenizer", "GPT2BPETokenizer", "FastBPETokenizer"]
