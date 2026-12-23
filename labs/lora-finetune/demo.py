"""The four versions, one after the other: the same customers, the same question.

  python demo.py
  python demo.py "hello my friend, your box is on the bus."      with a bot that says this
"""

import sys
from concurrent.futures import ThreadPoolExecutor

import torch

from src import toy, v0_full, v1_lora
from src.v0_full import WholeModels, count_weights
from src.v2_swap import AdapterServer
from src.v3_batch import BatchServer

torch.set_num_threads(1)        # the matrices are tiny, more threads only get in each other's way
QUESTION = toy.QUESTIONS[0]
CUSTOMERS = {"harbour": toy.HARBOUR, "manor": toy.MANOR}

base, tokenizer = toy.base_model(), toy.ToyTokenizer()
if len(sys.argv) > 1:
    tokenizer.learn(sys.argv[1])
    CUSTOMERS["you"] = (sys.argv[1], *toy.PLAIN[1:])


def ask_everybody(server) -> None:
    """All customers ask at the same moment."""
    with ThreadPoolExecutor() as people:
        answers = people.map(lambda customer: server.answer(customer, QUESTION), CUSTOMERS)
        for customer, answer in zip(CUSTOMERS, answers):
            print(f"  {customer:8} {answer}")
    print(f"  in memory: {server.numbers_in_memory():,} numbers")


print(f"The model has {count_weights(base):,} weights. It says: {v0_full.write(base, tokenizer, QUESTION)}\n")

print("v0  a whole model for every customer")
server = WholeModels(tokenizer)
for customer, answers in CUSTOMERS.items():
    model, run = v0_full.finetune(base, toy.rows(answers, tokenizer))
    server.add(customer, model)
print(f"  trained: {run.learned:,} numbers each, and Adam kept {run.kept_by_optimizer:,} more")
ask_everybody(server)

print("v1  two strips beside the frozen weights")
adapters = {}
server = WholeModels(tokenizer)
for customer, answers in CUSTOMERS.items():
    adapters[customer], run = v1_lora.finetune(base, toy.rows(answers, tokenizer), toy.TARGETS)
    server.add(customer, v1_lora.merged(base, adapters[customer]))
print(f"  trained: {run.learned:,} numbers each, and Adam kept {run.kept_by_optimizer:,} more")
ask_everybody(server)

print("v2  one model, the strips change before every answer")
server = AdapterServer(base, tokenizer, toy.TARGETS)
for customer, adapter in adapters.items():
    server.add(customer, adapter)
ask_everybody(server)
print(f"  the strips changed {server.swaps} times, one answer after the other")

print("v3  one pass for everybody")
server = BatchServer(base, tokenizer, toy.TARGETS, slots=len(CUSTOMERS))
for customer, adapter in adapters.items():
    server.add(customer, adapter)
answers = [server.submit(customer, QUESTION) for customer in CUSTOMERS]
server.start()
for customer, answer in zip(CUSTOMERS, answers):
    print(f"  {customer:8} {answer.text.result()}")
server.stop()
print(f"  in memory: {server.numbers_in_memory():,} numbers")
print(f"  {server.words} words in {server.passes} passes through the model")
