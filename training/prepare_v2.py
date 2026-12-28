"""Retain the exact pilot split and replace only the prompt."""
import hashlib
import json

from tokenizers import Tokenizer

from pilot import PILOT_SHA
from prepare import ROOT

RULES = """You expand abbreviated typing for an eye-gaze keyboard.

Rules:
- Each key represents exactly one word.
- Each word must start with its corresponding initial.
- Preserve fully spelled words in their original positions.
- Use the conversation to infer the intended sentence.
- Return only the completed sentence."""


def prompt_v2(request):
    keys = request.rsplit("Keys: ", 1)[1].split()
    return f"{RULES}\n\n{request}\nWord count: {len(keys)}\nAnswer:"


def main():
    source = (ROOT / "pilot.json").read_bytes()
    assert hashlib.sha256(source).hexdigest() == PILOT_SHA
    data = json.loads(source)
    tokenizer = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
    data["version"] = "v2"
    data["parent_sha256"] = PILOT_SHA
    rows = {r["line"]: r for r in data["train"] + data["validation"]}
    assert len(rows) == 10500
    with (ROOT / "train_v5.jsonl").open() as f:
        for line, raw in enumerate(f, 1):
            if line not in rows:
                continue
            row = rows.pop(line)
            request = json.loads(raw)["messages"][1]["content"]
            assert row["prompt"] == [1] + tokenizer.encode(request+"\nAnswer:", add_special_tokens=False).ids
            row["prompt"] = [1] + tokenizer.encode(prompt_v2(request), add_special_tokens=False).ids
    assert not rows
    for split in ("train", "validation"):
        sizes = [len(r["prompt"])+len(r["target"]) for r in data[split]]
        print(split, len(sizes), sum(sizes), max(sizes), sum(n>256 for n in sizes))
    blob = json.dumps(data, separators=(",", ":")).encode()
    (ROOT / "pilot_v2.json").write_bytes(blob)
    print(hashlib.sha256(blob).hexdigest())


if __name__ == "__main__":
    main()
