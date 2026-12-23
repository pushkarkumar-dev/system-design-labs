"""Teach a picture model your own dog, with five pictures of it.

Four versions, each in its own file, each runs. They get the same pictures:

- `v0_finetune`  - trains with the caption "a dog". Now every dog is yours.
- `v1_rare_word` - trains with "a sks dog". Yours has a name, the others fade.
- `v2_prior`     - repeats ordinary dogs at the same time. They stay.
- `v3_lora`      - the same, but only two thin strips learn. A small file.

`world` is where the pictures come from: they are dots on a map. `diffusion` is
the model and how it draws, `training` the loop that all versions use.
"""
