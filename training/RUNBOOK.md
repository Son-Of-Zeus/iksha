# Run the English abbreviation experiments

Start in the repository root. Use Python 3.11 and uv. The preparation scripts download public files from Hugging Face and verify their checksums. They write to the ignored `training/artifacts/` directory.

## Prepare and test locally

```sh
cd training
uv venv --python 3.11 .venv
uv pip install --python .venv/bin/python -r requirements.txt
source .venv/bin/activate
python prepare.py
python prepare_v2.py
HF_HUB_OFFLINE=1 python -m unittest -v
```

The tests use a tiny random Llama model on CPU. V2 keeps V1's rows, order and targets. It adds instructions and a word count to the prompt.

## Run pilots on Modal

The following commands use paid GPUs. Authenticate the Modal CLI in your own workspace. Run commands from the training directory with the virtual environment active.

```sh
modal run pilot.py --method both
modal run pilot.py --method v2
```

The first command submits LoRA and full fine-tuning in parallel on separate A100 GPUs. Use `lora` or `full` instead of `both` for a single V1 pilot. The second command runs the V2 full fine-tune. Keep the client connected during each pilot. Record both printed run IDs. Each pilot saves its output on the `iksha-english-pilot` volume.

To replay V1 and compare the replies, replace `V1_RUN_ID` with the first run ID. Replay also uses paid GPUs. The comparison scripts run locally.

```sh
modal run audit.py --run-id V1_RUN_ID
python compare.py
python compare.py --v2
```

Open `artifacts/review.html` or `artifacts/review_v2.html`. The reports compare one greedy reply per prompt. The [experiment notes](README.md) explain the scoring rules.

## Submit the full dataset as a background job

This path requires only the V2 pilot checkpoint. Replace `V2_RUN_ID` with its directory name, including the `v2-` prefix. Keep this directory on the volume until the comparison finishes.

```sh
python prepare_full.py
modal deploy corpus.py
python corpus.py --pilot-id V2_RUN_ID
```

The last command submits one paid job to the deployed function. Wait for the call ID before closing the terminal. Each submission creates a new run. The local receipt is in `artifacts/corpus-*-submission.json`.

The function evaluates the V2 pilot, trains from the original Sarvam-1 weights and evaluates the new model. It commits checkpoints every 1,000 optimizer steps and retains the latest two. A restarted worker for the same run can load a completed checkpoint. A new submission starts a fresh run.

Use the printed corpus run ID in place of `CORPUS_RUN_ID` to fetch the final report.

```sh
modal app logs iksha-full-english --tail 10
modal volume get iksha-english-pilot CORPUS_RUN_ID/comparison.json artifacts/
```

The volume also contains per-example predictions under `pilot/` and `full/`. Check the [Sarvam AI Research License](https://huggingface.co/sarvamai/sarvam-1/blob/main/LICENSE.md) before distributing model files.
