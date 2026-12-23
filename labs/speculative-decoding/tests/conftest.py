import torch

# The models of this lab are tiny. More threads would only wait for each other.
torch.set_num_threads(1)
