"""One fresh full training run with paired seed-1 evaluation on Modal."""
import argparse
import gc
import gzip
import hashlib
import json
from pathlib import Path
from uuid import uuid4

import modal
from pilot import V2_SHA, fit, greedy_score, image, volume

SHA = "516480db87e8ad6fa5f42c1632617ee85a043be2146cff11731f32a9700e6a60"
ROOT = Path(__file__).parent / "artifacts"
app = modal.App("iksha-full-english")


def unpack(blob):
    raw = gzip.decompress(blob)
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Run prepare_full.py to regenerate the pinned corpus")
    return json.loads(raw)


def evaluate(model, tokenizer, tests, out):
    from compare import classify
    predictions = []
    score = greedy_score(model, tokenizer, tests, predictions)
    summary = {}
    for row, p in zip(tests, predictions, strict=True):
        assert row["line"] == p["line"]
        p.update(source=row["source"], prompt=tokenizer.decode(row["prompt"]),
                 reference=tokenizer.decode(row["target"]), keys=row["keys"])
        p.update(classify(row["keys"].split(),p["text"],p["reference"]))
    for split in ("soda", "taskmaster", "pooled"):
        group = [r for r in predictions if split == "pooled" or r["source"] == split]
        summary[split] = dict(n=len(group), exact=sum(p["exact"] for p in group),
                              valid=sum(p["valid"] for p in group),
                              count_correct=sum(p["delta"] == 0 for p in group))
    assert summary["pooled"]["exact"] == round(score * len(tests))
    (out/"predictions.json").write_text(json.dumps(predictions,indent=2))
    (out/"benchmark.json").write_text(json.dumps(summary,indent=2))
    print(out.name, summary, flush=True)
    return summary


@app.function(image=image.add_local_python_source("pilot","compare"), gpu="A100-80GB",
              volumes={"/runs":volume}, timeout=14400, retries=0, max_containers=1)
def run(blob: bytes, run_id: str, pilot_id: str):
    import torch
    from transformers import AutoModelForCausalLM
    from transformers.utils.logging import set_verbosity_error
    from tokenizers import Tokenizer

    print(f"Starting {run_id}", flush=True)
    data = unpack(blob)
    baseline = Path("/runs")/pilot_id/"full"
    assert json.loads((baseline/"metrics.json").read_text())["pilot_sha256"] == V2_SHA
    root = Path("/runs")/run_id
    out = root/"full"
    out.mkdir(parents=True, exist_ok=True)
    small = root/"pilot"
    small.mkdir(exist_ok=True)
    tokenizer = Tokenizer.from_file(str(baseline/"tokenizer.json"))
    set_verbosity_error()
    model = AutoModelForCausalLM.from_pretrained(baseline, torch_dtype=torch.bfloat16,
                                                local_files_only=True).eval().cuda()
    pilot = evaluate(model, tokenizer, data["validation"], small)
    volume.commit()
    del model
    gc.collect()
    torch.cuda.empty_cache()
    torch.cuda.reset_peak_memory_stats()
    model = AutoModelForCausalLM.from_pretrained(data["model"], revision=data["model_revision"],
             torch_dtype=torch.float32, cache_dir="/runs/cache/full", use_safetensors=True)
    model, metrics = fit(model, data, "full", out, checkpoint_volume=volume)
    metrics.update(corpus_sha256=SHA, run=run_id, pilot=pilot_id, n_train=len(data["train"]),
                   peak_gib=torch.cuda.max_memory_allocated()/2**30,
                   model_revision=data["model_revision"], dataset_revision=data["revision"])
    for name in ("tokenizer.json","tokenizer.model","tokenizer_config.json","special_tokens_map.json","LICENSE.md"):
        (out/name).write_bytes((baseline/name).read_bytes())
    (out/"metrics.json").write_text(json.dumps(metrics, indent=2))
    volume.commit()
    full = evaluate(model, tokenizer, data["validation"], out)
    result = dict(pilot=pilot,full=full,metrics=metrics)
    (root/"comparison.json").write_text(json.dumps(result,indent=2))
    volume.commit()
    return result


def submit(pilot_id):
    """Enqueue on the deployed app without starting a local Modal app session."""
    blob = (ROOT/"full_v2.json.gz").read_bytes()
    unpack(blob)
    run_id = "corpus-" + uuid4().hex
    print("Volume iksha-english-pilot", run_id, flush=True)
    deployed = modal.Function.from_name("iksha-full-english", "run")
    call = deployed.spawn(blob, run_id, pilot_id)
    receipt = dict(run=run_id, call=call.object_id, corpus_sha256=SHA)
    (ROOT / f"{run_id}-submission.json").write_text(json.dumps(receipt, indent=2))
    print(receipt, flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pilot-id", required=True, help="V2 run directory on the Modal volume")
    submit(parser.parse_args().pilot_id)
