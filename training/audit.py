"""Replay the saved English pilot checkpoints without training."""
import hashlib
import json
from pathlib import Path

import modal
from pilot import PILOT_SHA, greedy_score, image, volume

app = modal.App("iksha-pilot-audit")
ROOT = Path(__file__).parent / "artifacts"


@app.function(image=image.add_local_python_source("pilot"), gpu="A100-80GB",
              volumes={"/runs": volume}, timeout=600, retries=0)
def replay(method, rows, run_id):
    import torch
    from peft import PeftModel
    from tokenizers import Tokenizer
    from transformers import AutoModelForCausalLM

    folder = Path("/runs") / run_id / method
    meta = json.loads((folder / "metrics.json").read_text())
    assert meta["pilot_sha256"] == PILOT_SHA
    tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
    options = dict(torch_dtype=torch.bfloat16, local_files_only=True)
    if method == "lora":
        base = AutoModelForCausalLM.from_pretrained(
            meta["model"], revision=meta["model_revision"], cache_dir="/runs/cache/lora", **options)
        model = PeftModel.from_pretrained(base, folder, local_files_only=True)
    else:
        model = AutoModelForCausalLM.from_pretrained(folder, **options)
    model.eval().cuda()
    predictions = []
    score = greedy_score(model, tokenizer, rows, predictions)
    return dict(method=method, run=run_id, pilot_score=meta["validation_top1_normalized"],
                score=score, predictions=predictions)


@app.local_entrypoint()
def main(run_id: str):
    blob = (ROOT / "pilot.json").read_bytes()
    assert hashlib.sha256(blob).hexdigest() == PILOT_SHA
    rows = json.loads(blob)["validation"]
    for result in replay.map(["lora", "full"], kwargs={"rows": rows, "run_id": run_id}, order_outputs=False):
        method = result["method"]
        (ROOT / f"{method}.json").write_text(json.dumps(result, indent=2))
        print(method, result["score"], result["pilot_score"], flush=True)
