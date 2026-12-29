# Local English AAC benchmark

This experiment compares the saved full-training BF16 predictions with local Q4_K_M inference on the same 1,000 seed-1 prompts. It uses a single Apple Silicon Mac and llama.cpp. The Apple GPU runs eight prompts per batch. Timings from that run measure throughput. A single interactive request or a browser can have different latency.

## Inputs and decoding

Use the same model directory that contains the full BF16 checkpoint, tokenizer files and the paired `predictions.json` from `corpus.py`. The benchmark writes only token IDs, key initials and row indices to the inference process. It never passes a reference answer into decoding.

* The control generates one greedy reply with no key restrictions.
* The English decoder tracks the current word position, spaces, punctuation and contractions. It masks token pieces that violate the next initial. EOS becomes available when the last word is complete. This mask is specific to the Sarvam-1 vocabulary and English initials. It does not support spelled hints or arbitrary Unicode.
* Constrained decoding starts with one greedy result. Four independent samples follow, with temperature 0.9, top-k 40 and top-p 0.95. Seeds are 42 plus six times the row index plus the branch number, from 2 through 5. All branches use the model's 1.05 repetition penalty and a 64-token generation limit.
* Exclude incomplete replies and replies that violate the keys. Preserve generation order and collapse duplicates after lowercasing and removing spaces and punctuation. Report whether the target occurs among the first one, three or five distinct suggestions. A short list stays short. This is one test seed, with no reranking, retrieval or user corrections.

## Reproduce on macOS

Run from the training directory with the Python environment from RUNBOOK.md. Set FULL to the local folder containing the trained BF16 model. The llama.cpp revision below is the one used for the experiment.

```sh
source .venv/bin/activate
export FULL="$PWD/artifacts/YOUR_RUN_ID/full"
mkdir -p artifacts
uv pip install --python .venv/bin/python sentencepiece==0.2.3
d=artifacts/llama.cpp
# For a new installation only
git init "$d"
git -C "$d" fetch --depth 1 https://github.com/ggml-org/llama.cpp.git 4ce0974e706b419540b3b3e94d08210963761654
git -C "$d" checkout --detach FETCH_HEAD
cmake -S "$d" -B "$d/build" -DCMAKE_BUILD_TYPE=Release -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DGGML_METAL=ON
cmake --build "$d/build" --target llama-quantize -j 6
HF_HUB_OFFLINE=1 python "$d/convert_hf_to_gguf.py" "$FULL" --outtype bf16 --outfile artifacts/iksha-bf16.gguf --model-name Iksha-English
"$d/build/bin/llama-quantize" artifacts/iksha-bf16.gguf artifacts/iksha-en-Q4_K_M.gguf Q4_K_M 4
clang++ -O3 -std=c++17 -Wno-deprecated-declarations -I"$d/include" -I"$d/ggml/include" aac_decode.cpp -L"$d/build/bin" -Wl,-rpath,"$PWD/$d/build/bin" -lllama -o artifacts/aac_decode
python benchmark_q4.py prepare "$FULL"
artifacts/aac_decode artifacts/iksha-en-Q4_K_M.gguf 8 < artifacts/prompts.txt > artifacts/q4.ids 2> artifacts/q4.log
python benchmark_q4.py score "$FULL"
```

Open `artifacts/q4_review.html` for searchable results. The CSV lists unique suggestions. The JSON retains the raw attempts including duplicates. Rank zero indicates that no choice matched. The GGUF file contains model weights and tokenizer metadata. The prompt format and constraints live in the benchmark code. Use the raw V2 prompt from `prepare_v2.py` for inference. The inherited chat template does not match training.

The [Sarvam AI Research License](https://huggingface.co/sarvamai/sarvam-1/blob/main/LICENSE.md) applies to the local model. See the [dataset attribution](README.md#data-and-credits) for the test rows.
