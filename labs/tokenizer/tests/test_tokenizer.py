"""One part for each version: what it can do, and the problem it still has.

    python -m pytest -q
"""

import random

import pytest

from src import BPETokenizer, CharTokenizer, FastBPETokenizer, GPT2BPETokenizer, v3_fast
from src.v1_bpe import merge, most_frequent, pairs
from src.v2_gpt2bpe import split

ALL = ["v1", "v2", "v3"]

TEXTS = [
    "",
    "hello world",
    " leading space",
    "trailing space ",
    "  two leading and two trailing  ",
    "multiple   spaces    between",
    "tabs\tand\nnewlines\r\n\n",
    "   ",
    "don't log the catalog, it's 2026!",
    "café naïve résumé",
    "日本語のテキスト と 中文 混合",
    "emoji 🙂 and   symbols ©®™ — ok",
]


def pieces(tokenizer, text: str) -> list[str]:
    return [tokenizer.token_to_str(i) for i in tokenizer.encode(text)]


def learned(tokenizer) -> list[str]:
    return [tokenizer.token_to_str(i) for i in range(256, tokenizer.vocab_size)]


# v0: one token for each character


class TestCharacters:
    def test_a_known_text_comes_back(self):
        tok = CharTokenizer()
        tok.train("hello world")
        assert tok.decode(tok.encode("hello")) == "hello"

    def test_every_character_has_its_own_number(self):
        tok = CharTokenizer()
        tok.train("aabbcc")
        assert tok.vocab == {"<UNK>": 0, "a": 1, "b": 2, "c": 3}
        assert tok.vocab_size == 4
        assert tok.encode("cab") == [3, 1, 2]

    def test_as_many_tokens_as_characters(self, v0, sample):
        assert len(v0.encode(sample)) == len(sample)

    def test_an_unknown_character_is_lost(self, v0):
        """The problem that v1 solves."""
        assert v0.encode("🙂") == [0]
        assert v0.decode(v0.encode("hi 🙂")) == "hi <UNK>"

    def test_training_comes_first(self):
        with pytest.raises(RuntimeError):
            CharTokenizer().encode("hello")


# v1: bytes and merges


class TestMerges:
    def test_the_first_merge_by_hand(self):
        ids = list(b"aaabdaaabac")
        counts = {}
        for left, right in pairs(ids):
            name = chr(left) + chr(right)
            counts[name] = counts.get(name, 0) + 1
        assert counts == {"aa": 4, "ab": 2, "bd": 1, "da": 1, "ba": 1, "ac": 1}

        tok = BPETokenizer()
        tok.train("aaabdaaabac", vocab_size=257)
        assert learned(tok) == ["aa"]
        # "aa" is there 4 times, but the four overlap: only 2 of them can be merged.
        assert pieces(tok, "aaabdaaabac") == ["aa", "a", "b", "d", "aa", "a", "b", "a", "c"]

    def test_a_merge_goes_from_left_to_right(self):
        assert merge([1, 1, 1], (1, 1), 9) == [9, 1]
        assert merge([1, 1, 1, 1], (1, 1), 9) == [9, 9]
        assert merge([2, 1], (1, 2), 9) == [2, 1]

    def test_a_tie_always_ends_the_same_way(self):
        assert most_frequent({(1, 2): 2, (3, 1): 2, (2, 9): 2}) == (3, 1)

    @pytest.mark.parametrize("make", [BPETokenizer, GPT2BPETokenizer, FastBPETokenizer])
    def test_encode_repeats_the_order_of_the_training(self, make):
        """In "abcbcbc", bc is there more often than ab. But ab was learned
        first, so it goes first here too."""
        tok = make()
        tok.train("abxabyabzbcxbcy", vocab_size=300)
        assert learned(tok) == ["ab", "bc"]
        assert pieces(tok, "abcbcbc") == ["ab", "c", "bc", "bc"]

    @pytest.mark.parametrize("version", ALL)
    @pytest.mark.parametrize("text", TEXTS)
    def test_every_text_comes_back(self, version, text, request):
        tok = request.getfixturevalue(version)
        assert tok.decode(tok.encode(text)) == text

    @pytest.mark.parametrize("version", ALL)
    def test_no_text_no_tokens(self, version, request):
        assert request.getfixturevalue(version).encode("") == []

    @pytest.mark.parametrize("version", ALL)
    def test_fewer_tokens_than_characters(self, version, sample, request):
        assert len(request.getfixturevalue(version).encode(sample)) < len(sample) / 2

    @pytest.mark.parametrize("version", ALL)
    def test_the_vocabulary_has_the_size_that_was_asked_for(self, version, request):
        tok = request.getfixturevalue(version)
        assert tok.vocab_size == 400
        assert [new_id for _, new_id in tok.merges] == list(range(256, 400))
        assert len(set(tok.vocab.values())) == 400, "every token stands for something else"

    @pytest.mark.parametrize("make", [BPETokenizer, GPT2BPETokenizer, FastBPETokenizer])
    def test_training_stops_when_no_pair_is_there_twice(self, make):
        tok = make()
        tok.train("abcabc", vocab_size=1000)
        assert tok.decode(tok.encode("abcabc")) == "abcabc"
        assert tok.vocab_size < 262
        tok.train("abc", vocab_size=1000)
        assert tok.vocab_size == 256

    @pytest.mark.parametrize("make", [BPETokenizer, GPT2BPETokenizer, FastBPETokenizer])
    def test_mistakes_are_reported(self, make):
        with pytest.raises(RuntimeError):
            make().encode("hello")
        with pytest.raises(ValueError):
            make().train("hello hello", vocab_size=256)

    def test_a_token_that_does_not_exist_is_an_error(self, v1):
        """It used to disappear without a word."""
        with pytest.raises(KeyError):
            v1.decode([104, 999_999])

    def test_a_character_can_be_spread_over_several_tokens(self, v1):
        ids = v1.encode("🙂")
        assert len(ids) == 4
        assert b"".join(v1.token_to_bytes(i) for i in ids).decode() == "🙂"
        assert "".join(v1.token_to_str(i) for i in ids) == "����", "one by one they are no text"
        assert v1.decode(ids) == "🙂"

    def test_words_are_glued_to_what_stands_next_to_them(self, v1):
        """The problem that v2 solves."""
        with_dog = [piece for piece in learned(v1) if "dog" in piece]
        assert with_dog == ["dog", " the dog", " the dog ", ". The dog"]
        assert sum(len(split(piece)) > 1 for piece in learned(v1)) == 56


# v2: merges stay inside a word


class TestWords:
    def test_the_space_belongs_to_the_word_after_it(self, v2):
        assert split("The dog. The dog!") == ["The", " dog", ".", " The", " dog", "!"]
        assert v2.encode(" dog") != v2.encode("dog")

    @pytest.mark.parametrize("text", TEXTS + ["  hello  world , 42 ünïcode\t\n"])
    def test_no_character_gets_lost(self, text):
        assert "".join(split(text)) == text

    def test_english_endings(self):
        assert split("don't") == ["don", "'t"]
        assert split("DON'T") == ["DON", "'", "T"], "GPT-2 only knows them in small letters"
        assert split("don’t") == ["don", "’", "t"], "and only with a straight apostrophe"

    def test_a_word_is_the_same_tokens_everywhere(self, v1, v2):
        texts = ["The dog. ", " the dog ran", "your dog?", "dog", "a dog, a cat"]
        assert [p for p in learned(v2) if "dog" in p] == [" dog"]
        assert all(len(split(piece)) == 1 for piece in learned(v2))

        dogs = {p for text in texts for p in pieces(v1, " " + text) if "dog" in p}
        assert len(dogs) > 1
        dogs = {p for text in texts for p in pieces(v2, " " + text) if "dog" in p}
        assert dogs == {" dog"}


# v3: the same tokens, with less work


class TestFast:
    def test_the_same_rules_and_the_same_tokens_as_v2(self, v2, v3, sample):
        assert v3.merges == v2.merges
        for text in TEXTS + [sample]:
            assert v3.encode(text) == v2.encode(text)

    def test_the_same_as_v2_on_random_text(self):
        """Few letters, so the pairs overlap a lot: "aaaa", "abab"."""
        rnd = random.Random(7)
        for _ in range(60):
            text = "".join(rnd.choice("aab ") for _ in range(120))
            slow, fast = GPT2BPETokenizer(), FastBPETokenizer()
            slow.train(text, 290)
            fast.train(text, 290)
            assert fast.merges == slow.merges, text
            other = "".join(rnd.choice("aab ") for _ in range(60))
            assert fast.encode(other) == slow.encode(other), (text, other)

    def test_training_reads_far_fewer_pairs(self, v2, v3):
        assert v2.pairs_read == 112_662
        assert v3.pairs_read == 3_304

    def test_new_rules_empty_the_cache(self, v3, tmp_path):
        tok = FastBPETokenizer()
        tok.train("ab ab ab", 300)
        assert pieces(tok, "abc") == ["ab", "c"]
        tok.train("bc bc bc", 300)
        assert pieces(tok, "abc") == ["a", "bc"]

        path = str(tmp_path / "tokenizer.json")
        v3.save(path)
        tok.load(path)
        assert tok.encode("abc") == v3.encode("abc")

    def test_the_cache_does_not_grow_forever(self, monkeypatch):
        monkeypatch.setattr(v3_fast, "CACHE_SIZE", 3)
        tok = FastBPETokenizer()
        tok.train("ab ab ab", 300)
        assert tok.decode(tok.encode("a b c d e f g")) == "a b c d e f g"
        assert len(tok.cache) == 3
