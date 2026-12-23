"""LoRA: one big model, and a small change to it for every customer.

Four versions, each in its own file, each runs:

- `v0_full`  - trains every weight. Every customer gets a whole model.
- `v1_lora`  - trains two thin strips, A and B, beside the frozen weights.
- `v2_swap`  - one model in memory. The strips change before every answer.
- `v3_batch` - one pass for everybody. Every row of a batch has its own strips.

They share the examples (`dataset`), the training loop (`training`) and the
way an answer is written (`generation`). `toy` is a language model with one
weight matrix that trains in a second. The same code runs on GPT-2.
"""
