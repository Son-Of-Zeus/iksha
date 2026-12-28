"""Build one deterministic pilot. No Modal operations."""
import hashlib
import json
import random
import re
from pathlib import Path

from tokenizers import Tokenizer

ROOT = Path(__file__).parent / "artifacts"
DATA = "naazimsnh02/aac-abbrev-typing"
REV = "b78bb76b3fe07164807d7517a91dda9671ae63dc"
MODEL = "sarvamai/sarvam-1"
MODEL_REV = "e9607337286ddf496d4a2562b194e489dcf3feea"


def source(repo, revision, name, checksum):
    path = ROOT / name
    if not path.exists():
        from huggingface_hub import hf_hub_download
        hf_hub_download(repo, name, revision=revision, local_dir=ROOT,
                        repo_type="dataset" if repo == DATA else "model")
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != checksum:
            raise ValueError(f"Unexpected checksum for {name}")
    return path


def main():
    ROOT.mkdir(exist_ok=True)
    data = source(DATA, REV, "train_v5.jsonl",
                  "872114381db97a91f578c3f902593cc31d5d0c73ad33b2d41c62bf8d60308a13")
    tokenizer = Tokenizer.from_file(str(source(MODEL, MODEL_REV, "tokenizer.json",
        "bb5115a36ddb956a4ee0fd534e9870dd69157835622aec9c53062896f883c072")))
    assert tokenizer.token_to_id("<s>") == 1 and tokenizer.token_to_id("</s>") == 2
    tasks = []
    with data.open() as f:
        for line, raw in enumerate(f, 1):
            messages = json.loads(raw)["messages"]
            if (len(messages) == 3 and messages[0]["content"].startswith("You expand abbreviated typing")
                    and "Keys: " in messages[1]["content"]):
                tasks.append((line, messages[1]["content"], messages[2]["content"]))
    assert len(tasks) == 285120
    random.Random(42).shuffle(tasks)
    rows, seen = [], set()
    for line, request, answer in tasks:
        key = re.sub(r"[^a-z0-9]", "", answer.lower())
        if not key or key in seen:
            continue
        prompt = [1] + tokenizer.encode(request + "\nAnswer:", add_special_tokens=False).ids
        target = tokenizer.encode(answer, add_special_tokens=False).ids + [2]
        if len(prompt) + len(target) > 256:
            continue
        seen.add(key)
        rows.append(dict(line=line, prompt=prompt, target=target))
        if len(rows) == 10500:
            break
    assert len(rows) == 10500
    payload = dict(dataset=DATA, revision=REV, model=MODEL, model_revision=MODEL_REV,
                   seed=42, train=rows[:10000], validation=rows[10000:])
    blob = json.dumps(payload, separators=(",", ":")).encode()
    (ROOT / "pilot.json").write_bytes(blob)
    sizes = [len(r["prompt"]) + len(r["target"]) for r in rows[:10000]]
    print("Train 10000, validation 500, train tokens", sum(sizes), "max length", max(sizes))
    print("Pilot SHA256", hashlib.sha256(blob).hexdigest())


if __name__ == "__main__":
    main()
