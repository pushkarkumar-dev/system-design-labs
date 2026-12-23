"""The tools of a small shop: plain functions, text in, text out.

Every version of the agent gets the same ones. An error message is written for
the model: it says what would have been right.
"""

from __future__ import annotations

import ast
import operator

STOCK = {"lamp": 120, "chair": 45, "desk": 12}
SOLD = {"lamp": 15, "chair": 9, "desk": 1}  # pieces a week

# Real tools give back more than the model needs. All of it goes into the prompt.
STOCK_CARD = """
Place: room A, shelf 4, on the left behind the door.
Counted on Monday by the early shift, and once more on Thursday.
Packed in card, two pieces in a box. Do not put more than five boxes on top of each other.
The next delivery is not ordered yet. A delivery takes about two weeks.
Broken pieces are not counted. They stand in room C and go back once a month."""
SALES_CARD = """
Average of the last twelve weeks, in the shop and by post.
Pieces that came back are taken off. Saturday is the strongest day, Monday the weakest.
Orders that are not paid yet are not counted. There was no special price in this time."""


def stock(item: str) -> str:
    """How many pieces of an item are in the storeroom"""
    return f"{item}: {_find(STOCK, item)} in stock{STOCK_CARD}"


def sales(item: str) -> str:
    """How many pieces of an item are sold in a week"""
    return f"{item}: {_find(SOLD, item)} sold a week{SALES_CARD}"


def calculator(expression: str) -> str:
    """Works out an expression with + - * / ** and brackets"""
    expression = expression.strip()
    value = _work_out(ast.parse(expression, mode="eval").body)
    if isinstance(value, float):
        value = f"{value:.10g}"  # 8, not 8.0
    return f"{expression} = {value}"


def manual(item: str) -> str:
    """The manual of an item, all of it"""
    _find(STOCK, item)
    pages = [f"{n}. Keep the {item} dry and clean it with a soft cloth." for n in range(1, 151)]
    return "\n".join([f"Manual of the {item}. It weighs 4 kg.", *pages, "Two years of guarantee."])


def _find(table: dict[str, int], item: str) -> int:
    if item not in table:
        raise ValueError(f"no item {item!r}, there are: {', '.join(table)}")
    return table[item]


_SIGNS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
}


def _work_out(node: ast.AST) -> float:
    """Only numbers and the signs above. eval() would run any code the model writes."""
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _SIGNS:
        return _SIGNS[type(node.op)](_work_out(node.left), _work_out(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _SIGNS:
        return _SIGNS[type(node.op)](_work_out(node.operand))
    raise ValueError("only numbers and + - * / ** ( ) are allowed")
