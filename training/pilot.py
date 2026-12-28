"""Run the English abbreviation pilot. Importing this file does not launch jobs."""
import hashlib
import json
from pathlib import Path
from uuid import uuid4

import modal

app = modal.App("iksha-english-pilot")
volume = modal.Volume.from_name("iksha-english-pilot", create_if_missing=True)
image = modal.Image.debian_slim(python_version="3.11").pip_install(
    "torch==2.8.0", "transformers==4.55.4", "peft==0.17.1",
    "accelerate==1.10.1", "huggingface-hub==0.34.4", "tokenizers==0.21.4",
)
V2_SHA = "da19d6a36b2578bf16be00c1f4845b118f7b75f188ac76e8f687f7b4a8cb785a"
PILOT_SHA = "e59e00f76d907bc38d0c8f37bb8f979dbee811a062b04d62daca91260e4bac4d"


def batch(rows):
    import torch
    inputs, masks, labels = [], [], []
    width = max(len(r["prompt"]) + len(r["target"]) for r in rows)
    for row in rows:
        prompt, target = row["prompt"], row["target"]
        seq = prompt + target
        pad = width - len(seq)
        inputs.append(seq + [2] * pad)
        masks.append([1] * len(seq) + [0] * pad)
        labels.append([-100] * len(prompt) + target + [-100] * pad)
    return dict(input_ids=torch.tensor(inputs), attention_mask=torch.tensor(masks),
                labels=torch.tensor(labels))


def fit(model, data, method, out, *, cpu_test=False, checkpoint_volume=None):
    import torch
    from peft import LoraConfig, get_peft_model
    from transformers import Trainer, TrainerCallback, TrainingArguments, set_seed

    set_seed(data["seed"])
    lr = {"lora": 1e-4, "full": 1e-5}[method]
    if method == "lora":
        model = get_peft_model(model, LoraConfig(
            task_type="CAUSAL_LM", r=32, lora_alpha=64,
            target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
        ))
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(method, "trainable parameters", trainable, flush=True)
    model.config.use_cache = False
    args = TrainingArguments(
        # Recompute activations for the longer V2 prompts without changing batch size.
        gradient_checkpointing=data.get("version") == "v2",
        gradient_checkpointing_kwargs={"use_reentrant": False},
        output_dir=str(out), use_cpu=cpu_test, bf16=not cpu_test,
        per_device_train_batch_size=2 if cpu_test else 16,
        gradient_accumulation_steps=1 if cpu_test else 4,
        per_device_eval_batch_size=2 if cpu_test else 16,
        num_train_epochs=1, learning_rate=lr, lr_scheduler_type="cosine",
        warmup_ratio=0.03, optim="adamw_torch", seed=data["seed"],
        remove_unused_columns=False, prediction_loss_only=True,
        logging_steps=10, report_to="none",
        save_strategy="steps" if data.get("full_corpus") else "no",
        save_steps=1000, save_total_limit=2,
    )
    trainer = Trainer(model=model, args=args, data_collator=batch,
                      train_dataset=data["train"], eval_dataset=data["validation"])
    resume = None
    if checkpoint_volume is not None:
        class CommitCheckpoint(TrainerCallback):
            def on_save(self, args, state, control, **kwargs):
                folder = Path(args.output_dir) / f"checkpoint-{state.global_step}"
                (folder / "COMPLETE").write_text(str(state.global_step))
                checkpoint_volume.commit()
                print(f"Committed {folder}", flush=True)

        trainer.add_callback(CommitCheckpoint())
        # A restarted worker must ignore partially written checkpoints.
        complete = [marker.parent for marker in out.glob("checkpoint-*/COMPLETE")]
        if complete:
            resume = str(max(complete, key=lambda p: int(p.name.split("-")[-1])))
            print(f"Resuming from {resume}", flush=True)
    metrics = trainer.train(resume_from_checkpoint=resume).metrics
    metrics.update(trainer.evaluate())
    metrics.update(method=method, trainable=trainable, learning_rate=lr)
    model.config.use_cache = True
    model.eval()
    if method == "full":
        model.to(torch.bfloat16 if not cpu_test else torch.float32)
    model.save_pretrained(out)
    return model, metrics


def greedy_score(model, tokenizer, rows, predictions=None):
    import torch
    import re

    def normalize(ids):
        return re.sub(r"[^a-z0-9]", "", tokenizer.decode(ids).lower())

    hits = 0
    with torch.inference_mode():
        for start in range(0, len(rows), 16):
            group = rows[start:start + 16]
            width = max(len(r["prompt"]) for r in group)
            ids = torch.tensor([[2] * (width - len(r["prompt"])) + r["prompt"]
                                for r in group], device=model.device)
            mask = torch.tensor([[0] * (width - len(r["prompt"])) + [1] * len(r["prompt"])
                                 for r in group], device=model.device)
            result = model.generate(input_ids=ids, attention_mask=mask, do_sample=False,
                                    max_new_tokens=64, pad_token_id=2, eos_token_id=2)
            for row, output in zip(group, result[:, width:].tolist()):
                if predictions is not None:
                    predictions.append(dict(line=row["line"], text=tokenizer.decode(output),
                                            stopped=2 in output))
                hits += normalize(output) == normalize(row["target"])
    return hits / len(rows)


@app.function(image=image, gpu="A100-80GB", volumes={"/runs": volume},
              timeout=1800, retries=0, max_containers=2)
def train(blob: bytes, method: str, run_id: str):
    import torch
    from transformers import AutoModelForCausalLM
    from huggingface_hub import hf_hub_download
    from tokenizers import Tokenizer

    data = json.loads(blob)
    out = Path("/runs") / run_id / method
    out.mkdir(parents=True, exist_ok=False)
    repo = data["model"]
    options = dict(revision=data["model_revision"], cache_dir=f"/runs/cache/{method}")
    tokenizer = Tokenizer.from_file(hf_hub_download(repo, "tokenizer.json", **options))
    # Keep full training weights in FP32 for AdamW. Use BF16 autocast for computation.
    model = AutoModelForCausalLM.from_pretrained(
        repo, **options, torch_dtype=torch.bfloat16 if method == "lora" else torch.float32,
        use_safetensors=True,
    )
    model, metrics = fit(model, data, method, out)
    metrics["peak_allocated_gib"] = torch.cuda.max_memory_allocated() / 2**30
    metrics["pilot_sha256"] = hashlib.sha256(blob).hexdigest()
    metrics.update({k: v for k, v in data.items() if k not in ("train", "validation")})
    for name in ("tokenizer.json", "tokenizer.model", "tokenizer_config.json", "special_tokens_map.json", "LICENSE.md"):
        file = hf_hub_download(repo, name, **options)
        (out / name).write_bytes(Path(file).read_bytes())
    (out / "metrics.json").write_text(json.dumps(metrics, indent=2))
    volume.commit()
    predictions = []
    metrics["validation_top1_normalized"] = greedy_score(model, tokenizer, data["validation"], predictions)
    (out / "predictions.json").write_text(json.dumps(predictions, indent=2))
    (out / "metrics.json").write_text(json.dumps(metrics, indent=2))
    volume.commit()
    if data.get("version") == "v2":
        return dict(run=run_id, metrics=metrics, predictions=predictions)
    return metrics


@app.local_entrypoint()
def main(method: str):
    if method == "v2":
        root = Path(__file__).parent / "artifacts"
        blob = (root / "pilot_v2.json").read_bytes()
        if hashlib.sha256(blob).hexdigest() != V2_SHA:
            raise ValueError("V2 checksum mismatch")
        run_id = "v2-" + uuid4().hex
        print(f"Volume iksha-english-pilot, run {run_id}", flush=True)
        result = train.remote(blob, "full", run_id)
        (root / "v2.json").write_text(json.dumps(result, indent=2))
        print(json.dumps(result["metrics"], indent=2))
        return
    methods = {"both": ["lora", "full"], "lora": ["lora"], "full": ["full"]}[method]
    blob = (Path(__file__).parent / "artifacts/pilot.json").read_bytes()
    if hashlib.sha256(blob).hexdigest() != PILOT_SHA:
        raise ValueError("Pilot checksum mismatch. Run prepare.py first.")
    run_id = uuid4().hex
    print(f"Volume iksha-english-pilot, run {run_id}", flush=True)
    dispatch(methods, blob, run_id)


def dispatch(methods, blob, run_id):
    calls = {}
    failures = []
    for name in methods:
        try:
            calls[name] = train.spawn(blob, name, run_id)
            print(f"Submitted {name} ({calls[name].object_id})", flush=True)
        except Exception as exc:
            exc.add_note(f"Submitting {name}")
            failures.append(exc)

    # Collect the other result even if one pilot fails.
    for name, call in calls.items():
        try:
            print(json.dumps(call.get(), indent=2), flush=True)
        except Exception as exc:
            exc.add_note(f"Collecting {name}")
            failures.append(exc)
    if failures:
        raise ExceptionGroup("Pilot failures", failures)
