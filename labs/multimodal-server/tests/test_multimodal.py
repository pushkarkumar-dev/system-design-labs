import base64

import pytest
import torch

from src import v0_one_vector, v1_squares, v2_kv_cache, v3_picture_cache
from src.model import SQUARES, load_model, pack, question, unpack
from src.pictures import SQUARE, Picture, squares
from src.v3_picture_cache import PictureCache

from .conftest import MENU, boards

ROWS = [1, 2, 3, 4]


def work(model, run) -> tuple[str, int]:
    """What `run` answers, and how many places went through the model for it."""
    before = model.computed
    said = run()
    return said, model.computed - before


# --- the pictures ---

def test_a_picture_is_cut_into_16_squares(menu):
    cut = squares(menu)
    assert cut.shape == (SQUARES, SQUARE * SQUARE)
    assert set(cut.unique().tolist()) == {-1.0, 1.0}


def test_png_keeps_every_pixel(menu):
    back = Picture.from_png(menu.png(), "menu.png")
    assert back == menu


def test_another_size_is_refused():
    import io

    from PIL import Image
    out = io.BytesIO()
    Image.new("L", (112, 56)).save(out, "PNG")
    with pytest.raises(ValueError):
        Picture.from_png(out.getvalue())


def test_one_letter_changes_the_digest(menu):
    other = Picture.of(["CATS", "DOGS", "OWLS", "BEER"], "menu.png")
    assert other.digest() != menu.digest()


# --- the model ---

def test_the_saved_weights_give_the_same_model_again(model, menu):
    again = unpack(pack(model))
    a, _ = model(model.see(squares(menu)), range(SQUARES))
    b, _ = again(again.see(squares(menu)), range(SQUARES))
    assert torch.allclose(a, b, atol=1e-2)


def test_a_place_does_not_see_the_places_after_it(model, menu):
    seen = model.see(squares(menu))
    one, _ = model(torch.cat([seen, model.say(question(1))]), range(SQUARES + 3))
    two, _ = model(torch.cat([seen, model.say(question(2))]), range(SQUARES + 3))
    assert torch.equal(one[:SQUARES], two[:SQUARES])       # the picture does not feel the question
    assert not torch.equal(one[-1], two[-1])


def test_kept_keys_and_values_give_the_same_scores(model, menu):
    seen, words = model.see(squares(menu)), model.say(question(3))
    at_once, _ = model(torch.cat([seen, words]), range(SQUARES + 3))
    _, kv = model(seen, range(SQUARES))
    after, _ = model(words, range(SQUARES, SQUARES + 3), kv)
    assert torch.allclose(at_once[SQUARES:], after, atol=1e-4)


# --- v0: one vector ---

def test_v0_cannot_tell_where_a_letter_stands(model):
    menu = Picture.of(MENU)
    turned = Picture.of(MENU[::-1])                        # the same letters, other rows
    for row in ROWS:
        assert v0_one_vector.answer(model, menu, row) == v0_one_vector.answer(model, turned, row)


def test_v0_names_letters_but_rarely_the_row(model):
    right = letters = from_the_board = 0
    for rows in boards(50):
        said = v0_one_vector.answer(model, Picture.of(rows), 2)
        right += said == rows[1]
        letters += len(said)
        from_the_board += sum(c in "".join(rows) for c in said)
    assert right <= 5
    assert from_the_board / letters > 0.8


# --- v1, v2, v3: every square is a piece of its own ---

def test_v1_reads_every_row(model):
    for rows in boards(100):
        picture = Picture.of(rows)
        for row in ROWS:
            assert v1_squares.answer(model, picture, row) == rows[row - 1]


def test_v1_sees_two_squares_change_places(model):
    assert v1_squares.answer(model, Picture.of(["ACTS", "DOGS", "OWLS", "BEES"]), 1) == "ACTS"
    assert v1_squares.answer(model, Picture.of(["CATS", "DOGS", "OWLS", "BEES"]), 1) == "CATS"


def test_blank_squares_are_read_as_blanks(model):
    assert v1_squares.answer(model, Picture.of(["OWL", "", "A", "IT"]), 1) == "OWL_"


def test_v2_and_v3_answer_like_v1(model):
    cache = PictureCache()
    for rows in boards(30, seed=8):
        picture = Picture.of(rows)
        for row in ROWS:
            expected = v1_squares.answer(model, picture, row)
            assert v2_kv_cache.answer(model, picture, row) == expected
            assert v3_picture_cache.answer(model, cache, picture, row) == expected


def test_the_work_of_one_answer(model, menu):
    assert work(model, lambda: v0_one_vector.answer(model, menu, 2))[1] == 4 + 5 + 6 + 7
    assert work(model, lambda: v1_squares.answer(model, menu, 2))[1] == 19 + 20 + 21 + 22
    assert work(model, lambda: v2_kv_cache.answer(model, menu, 2))[1] == 19 + 1 + 1 + 1


def test_v2_starts_from_nothing_every_time(model, menu):
    first = work(model, lambda: v2_kv_cache.answer(model, menu, 2))
    second = work(model, lambda: v2_kv_cache.answer(model, menu, 3))
    assert first[1] == second[1] == 22


def test_v3_reads_a_picture_once(model, menu):
    cache = PictureCache()
    first = work(model, lambda: v3_picture_cache.answer(model, cache, menu, 2))
    second = work(model, lambda: v3_picture_cache.answer(model, cache, menu, 3))
    assert first == ("DOGS", SQUARES + 6)
    assert second == ("OWLS", 6)


def test_the_same_pixels_under_another_name_are_the_same_picture(model, menu):
    cache = PictureCache()
    v3_picture_cache.answer(model, cache, menu, 1)
    copy = Picture(name="copy.png", pixels=menu.pixels)
    assert work(model, lambda: v3_picture_cache.answer(model, cache, copy, 1)) == ("CATS", 6)


def test_another_picture_is_never_answered_from_the_cache(model):
    cache = PictureCache()
    ana = Picture.of(["CATS", "DOGS", "OWLS", "BEES"], "photo.png")
    ben = Picture.of(["MILK", "EGGS", "RICE", "SALT"], "photo.png")
    assert v3_picture_cache.answer(model, cache, ana, 2) == "DOGS"
    assert v3_picture_cache.answer(model, cache, ben, 2) == "EGGS"


def test_the_oldest_picture_leaves_the_cache(model):
    cache = PictureCache(room=2)
    a, b, c = (Picture.of([word] * 4) for word in ("AAAA", "BBBB", "CCCC"))
    for picture in (a, b, a, c):       # b was used longest ago
        v3_picture_cache.answer(model, cache, picture, 1)
    assert list(cache.kept) == [cache.key(a), cache.key(c)]
