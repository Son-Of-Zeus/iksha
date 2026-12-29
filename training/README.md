# Iksha · On-device sentence suggestions

[Back to Iksha](../README.md)

Each letter on an eye-gaze keyboard takes a deliberate pause. Iksha aims to reduce those pauses by expanding initials into a complete reply. We’re testing whether a small model can do this in the browser, so that typed keys and conversation context can stay on the device.

**Status on 29 December 2026** — The English full fine-tune is quantized to Q4_K_M and published as [Son-Of-Zeus/iksha-local](https://huggingface.co/Son-Of-Zeus/iksha-local). The main app keeps hosted suggestions as the default. Settings → Local model downloads `iksha-en-Q4_K_M.gguf` once from Hugging Face, keeps that one file in the site’s browser cache, and expands English initials on the device. The trained file is English-only. Offline speech is still a separate task.

## What the model sees

In one Taskmaster-2 test conversation, the partner asked how many tickets the user needed. The V2 pilot received the question, four initials and the expected word count.

```text
Partner: Okay, how many tickets do you need?
Keys: i n o t
Word count: 4
```

The model replied **“I need one ticket.”** This matched the reference. Each initial represents one word. If the user spells a word in full, the model should keep that word in its original position.

## What we learned from 10,000 examples

We started from [Sarvam-1](https://huggingface.co/sarvamai/sarvam-1) for each experiment. LoRA updated a small set of adapter weights. Full fine-tuning updated all model weights. V2 added explicit instructions and the expected word count to the full fine-tuning prompt.

We compared one generated sentence per prompt on the same 500 validation examples.

| Experiment | Exact sentence | All keys followed | Correct word count |
| --- | ---: | ---: | ---: |
| V1 LoRA | 2.4% | 8.4% | 24.0% |
| V1 full fine-tuning | 6.4% | 19.4% | 39.2% |
| V2 full fine-tuning | 7.2% | 23.4% | 40.4% |

We used the saved V1 replay predictions for this comparison. The original V1 full run recorded 35 exact matches. The replay produced 32. Only the replay retained the individual replies.

The main difficulty was keeping one word per key. V2 returned the wrong number of words on 298 of 500 prompts. Neither full fine-tuning pilot matched a reference with 11 or more words.

## How we measure progress

An **exact sentence** matches the reference after we remove spaces and punctuation and ignore case. **All keys followed** means the word count, initials and spelled hints match their positions. A sentence can pass this check and still change the user's meaning.

The full training set includes the pilot validation rows. To compare training sizes fairly, we use separate seed-1 test files from the [AAC dataset](https://huggingface.co/datasets/naazimsnh02/aac-abbrev-typing). Each model generates one reply per prompt using greedy decoding.

| V2 pilot on the separate test set | Prompts | Exact sentence | All keys followed |
| --- | ---: | ---: | ---: |
| SODA · synthetic conversations | 500 | 18.2% | 39.0% |
| Taskmaster-2 · human-written conversations | 500 | 3.8% | 28.0% |
| **Combined** | **1,000** | **11.0%** | **33.5%** |

The pilot recovered 19 of 500 human-written replies. We will report this score separately when we evaluate the larger run. The combined score alone hides how much harder these conversations were.

## Full training run

We kept the V2 prompt and started again from the original Sarvam-1 weights. We used all 285,120 English abbreviation examples in `train_v5.jsonl` and excluded 3,616 general reasoning and tool-use examples.

| Setting | Value |
| --- | --- |
| Hardware | One NVIDIA A100 80 GB on Modal |
| Training | One epoch, 4,455 optimizer steps, effective batch size 64 |
| Optimizer | AdamW with a peak learning rate of `1e-5` |
| Schedule | 134 warmup steps, then cosine decay |
| Checkpoints | Every 1,000 steps, retaining the latest two |

The full run is compared with the 10,000-example V2 pilot on the same 1,000 prompts in the saved benchmark files. The browser app can load the published Q4_K_M file from Hugging Face. That local path is English-only.

## Training pipeline

See the [runbook](RUNBOOK.md) for setup, offline tests and Modal commands.

| Step | Code |
| --- | --- |
| Prepare the pilot and full datasets | [V1](prepare.py), [V2](prepare_v2.py), [full dataset](prepare_full.py) |
| Train and save checkpoints | [Pilot training](pilot.py), [background training](corpus.py) |
| Inspect predictions | [Replay](audit.py), [comparison report](compare.py) |

## Data and credits

We adapted [naazimsnh02’s English AAC dataset](https://huggingface.co/datasets/naazimsnh02/aac-abbrev-typing) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We filtered the task rows, reformatted the prompts and tokenized them for Sarvam-1. The [original write-up](https://huggingface.co/spaces/naazimsnh02/aac-abbrev-typing-writeup) describes the abbreviation task and its evaluation. The [Sarvam AI Research License](https://huggingface.co/sarvamai/sarvam-1/blob/main/LICENSE.md) applies to the model and its derivatives.
