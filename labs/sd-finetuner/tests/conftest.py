import torch

# The matrices are tiny. Sharing the work among threads would cost more than it saves.
torch.set_num_threads(1)
