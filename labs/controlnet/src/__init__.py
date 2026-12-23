"""ControlNet: the word says what, the drawing says where.

Four versions, each in its own file, each runs. They get the same noise, the
same word and the same drawing:

- `v0_base` - the frozen model. It cannot read a drawing.
- `v1_copy` - a copy of its encoder reads the drawing and helps. It damages the
              pictures at first, because its joins start with random numbers.
- `v2_zero` - the joins start at zero. Nothing changes until something is learned.
- `v3_many` - one control for each kind of drawing, added up.

`world` makes the pictures and the drawings, `model` is a small UNet,
`diffusion` turns noise into a picture, `training` trains base and controls.
The trained weights are in `weights/`, made by make_weights.py.
"""
