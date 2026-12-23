// What the interview guide may claim about each lab.
//
//   proof             real code + tests; can back a claim (walkthrough role "proof")
//   partial           an important part is simulated, or has never run; cite with the caveat
//   not-llm           the name suggests an LLM topic but the lab is something else
//   needs-measurement not audited for the guide yet
//
// "proof" means that the lab's own tests pass. All labs with a page were run on 2026-12-22 (Go, Rust, Python, C, and
// the Java client of each lab), and every test passed. A lab that isn't in the lists below is "proof".
// Labs that are being rebuilt (src/lib/live/hidden.mjs) have no page and count as not audited.
// Update this file when a lab changes, never to make a walkthrough build.
import { hidden } from '../live/hidden.mjs';

export type LabStatus = 'proof' | 'partial' | 'not-llm' | 'needs-measurement';

export interface LabStatusInfo {
  status: LabStatus;
  /** One sentence shown next to every LabRef. Empty for clean proof labs. */
  caveat: string;
}

const LABS: Record<string, LabStatusInfo> = {
  'agent-framework': { status: 'proof', caveat: 'A script plays the model, so nothing here shows how often a real model gets a tool call wrong.' },
  'comfyui-executor': { status: 'partial', caveat: 'Partial: the graph, result cache and offload are real code, but the models are names with a size and the GPU counts megabytes.' },
  'container-orchestrator': { status: 'partial', caveat: 'Partial: the control loops and first-fit scheduler are real code, but nodes and pods are simulated in memory, so no container starts.' },
  'container-runtime': { status: 'partial', caveat: 'Partial: the Linux part has never run on a real Linux kernel; it is tested against a stand-in.' },
  'controlnet': { status: 'partial', caveat: 'Partial: the method is real code and really trained, but on a model that paints 16 by 16 dots, not on Stable Diffusion.' },
  'crdt': { status: 'proof', caveat: 'It merges sets such as a shared list, not text: the ordered sequence that co-editing needs is left out.' },
  'embedding-pipeline': { status: 'proof', caveat: 'Both indexes live in memory, so a restart loses them.' },
  'faas-runtime': { status: 'proof', caveat: 'Rooms are plain processes with no sandbox, and the snapshot is a copy of one Go value, not of the memory of a machine.' },
  'io-model': { status: 'partial', caveat: 'Partial: v0 to v2 are tested on macOS; the epoll path and the v3 io_uring server have never run on a real Linux machine.' },
  'kv-cache': { status: 'not-llm', caveat: 'Not an LLM KV cache: this lab is a Redis-style key-value cache. Use llm-inference for attention KV caching.' },
  'llm-eval': { status: 'proof', caveat: 'The two models that the demo compares are toys of a known quality; a script does the same with GPT-2.' },
  'lora-finetune': { status: 'proof', caveat: 'It learns on a toy model of 4,096 weights; the GPT-2 path is tested on a tiny random GPT-2, not on the real weights.' },
  'mcp-server': { status: 'proof', caveat: 'The GPU cluster behind its tools is invented, and one shared token opens every tool.' },
  'message-queue': { status: 'proof', caveat: 'Jobs are kept in memory on one machine, so a restart loses them.' },
  'model-quantizer': { status: 'proof', caveat: 'It turns the small file back into floats before GPT-2 runs, so it shows size and quality, not speed.' },
  'multimodal-server': { status: 'partial', caveat: 'Partial: a tiny trained model reads boards of 16 letters, not photos.' },
  'prompt-optimization': { status: 'partial', caveat: 'Partial: a set of rules plays the language model, so its scores say nothing about real models.' },
  'pubsub': { status: 'proof', caveat: 'One broker with everything in memory, so a restart loses the messages.' },
  'rag': { status: 'proof', caveat: 'It finds and ranks passages; for written answers it needs a language model that you run yourself.' },
  'sd-finetuner': { status: 'partial', caveat: 'Partial: the four ways of training are real code, but a picture is two numbers here, and Stable Diffusion is not used.' },
  'speculative-decoding': { status: 'partial', caveat: 'Partial: the models are small tables over 14 words, and times are computed from set costs, so no real speedup is measured.' },
  'tcp-stack': { status: 'partial', caveat: 'Partial: the protocol is tested on a simulated network; the program for a real one, through a Linux TUN device, has never run.' },
  'transformer': { status: 'proof', caveat: 'It is trained on short texts with 23 words; a test loads the real GPT-2 weights into the same code.' },
  'voice-assistant': { status: 'partial', caveat: 'Partial: listening, thinking and speaking are stand-ins with set times, so it shows how the times add up, not how good a model is.' },
};

const PROOF: LabStatusInfo = { status: 'proof', caveat: '' };
const NEEDS_MEASUREMENT: LabStatusInfo = {
  status: 'needs-measurement',
  caveat: 'Not yet audited for this guide: treat its numbers as estimates.',
};

export function labStatus(slug: string): LabStatusInfo {
  return hidden.has(slug) ? NEEDS_MEASUREMENT : LABS[slug] ?? PROOF;
}

export const LAB_STATUS_LABEL: Record<LabStatus, string> = {
  proof: 'Proof lab',
  partial: 'Partial',
  'not-llm': 'Not an LLM lab',
  'needs-measurement': 'Needs measurement',
};

/** Topics with no lab yet (Phase D). Walkthroughs list these in `gapLabs`. */
export const PLANNED_LABS: Record<string, string> = {
  'llm-gateway': 'LLM gateway (provider pool, routing, budgets)',
  guardrails: 'Guardrails and prompt-injection defence',
  'llm-judge-evals': 'LLM-as-judge and RAG faithfulness evals',
  'gpu-scheduler': 'GPU-aware scheduler',
  'llm-observability': 'LLM observability (traces, token cost, quality signals)',
  'training-parallelism': 'Training parallelism (DP / TP / PP)',
  'sharded-checkpointing': 'Sharded checkpointing',
};
