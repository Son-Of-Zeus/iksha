# Local English AAC benchmark

This experiment compares the saved full-training predictions with Q4_K_M inference on the same 1,000 seed-1 prompts. The Q4_K_M file is published at [https://huggingface.co/Son-Of-Zeus/iksha-local](https://huggingface.co/Son-Of-Zeus/iksha-local) as `iksha-en-Q4_K_M.gguf`. Timings from that run measure throughput. A single interactive request or a browser can have different latency.

## Inputs and decoding

Use the published Q4_K_M file:

`https://huggingface.co/Son-Of-Zeus/iksha-local/resolve/main/iksha-en-Q4_K_M.gguf`

The benchmark writes only token IDs, key initials and row indices to the inference process. It never passes a reference answer into decoding.

* The control generates one greedy reply with no key restrictions.
* The English decoder tracks the current word position, spaces, punctuation and contractions. It masks token pieces that violate the next initial. EOS becomes available when the last word is complete. This mask is specific to the Sarvam-1 vocabulary and English initials. It does not support spelled hints or arbitrary Unicode.
* Constrained decoding starts with one greedy result. Four independent samples follow, with temperature 0.9, top-k 40 and top-p 0.95. Seeds are 42 plus six times the row index plus the branch number, from 2 through 5. All branches use the model's 1.05 repetition penalty and a 64-token generation limit.
* Exclude incomplete replies and replies that violate the keys. Preserve generation order and collapse duplicates after lowercasing and removing spaces and punctuation. Report whether the target occurs among the first one, three or five distinct suggestions. A short list stays short. This is one test seed, with no reranking, retrieval or user corrections.

## Download the published model

```sh
curl -L -o iksha-en-Q4_K_M.gguf https://huggingface.co/Son-Of-Zeus/iksha-local/resolve/main/iksha-en-Q4_K_M.gguf
```

The GGUF file contains model weights and tokenizer metadata. The prompt format and constraints live in the benchmark code. Use the raw V2 prompt from `prepare_v2.py` for inference. The inherited chat template does not match training.

The [Sarvam AI Research License](https://huggingface.co/sarvamai/sarvam-1/blob/main/LICENSE.md) applies to the local model. See the [dataset attribution](README.md#data-and-credits) for the test rows.
