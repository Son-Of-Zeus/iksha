"""Prepare every V5 AAC row, plus the author's separate seed-1 evaluation sets."""
import gzip
import hashlib
import json

from tokenizers import Tokenizer
from prepare import ROOT, DATA, REV, MODEL, MODEL_REV, source
from prepare_v2 import prompt_v2

CHECKS = {
    "soda": "83902157e138f2d4fb928e11f4e978afe1cc0ae6c5d23b8134a0a6544eb22c2f",
    "taskmaster": "39cedee080931c6aa460f5988ab3ac837048a3c27f0f0ef43d978a60a7faee61",
}


def main():
    train = source(DATA, REV, "train_v5.jsonl",
        "872114381db97a91f578c3f902593cc31d5d0c73ad33b2d41c62bf8d60308a13")
    t = Tokenizer.from_file(str(source(MODEL, MODEL_REV, "tokenizer.json",
        "bb5115a36ddb956a4ee0fd534e9870dd69157835622aec9c53062896f883c072")))
    tests = []
    seen = set()
    for name, digest in CHECKS.items():
        filename = f"eval_s1_{name}.jsonl"
        path = ROOT / filename
        if not path.exists():
            path = source(DATA, REV, "eval/" + filename, digest)
        assert hashlib.sha256(path.read_bytes()).hexdigest() == digest
        for raw in path.read_text().splitlines():
            row = json.loads(raw)
            request = "Partner: " + row["partner"] + "\n"
            if row["said"]:
                request += "Already said: " + row["said"] + "\n"
            request += "Keys: " + row["keys"]
            assert row["source"] == name and row["id"] not in seen
            seen.add(row["id"])
            tests.append(dict(line=row["id"], source=name, keys=row["keys"],
                              prompt=[1]+t.encode(prompt_v2(request), add_special_tokens=False).ids,
                              target=t.encode(row["target"], add_special_tokens=False).ids+[2]))
        assert sum(r["source"] == name for r in tests) == 500
    pairs = {(tuple(r["prompt"]), tuple(r["target"])) for r in tests}
    rows = []
    pending = []

    def flush():
        prompts = t.encode_batch([p for p,a in pending], add_special_tokens=False)
        targets = t.encode_batch([a for p,a in pending], add_special_tokens=False)
        for p,a in zip(prompts, targets):
            row = dict(prompt=[1]+p.ids, target=a.ids+[2])
            assert (tuple(row["prompt"]), tuple(row["target"])) not in pairs
            rows.append(row)
        pending.clear()

    with train.open() as f:
        for raw in f:
            m = json.loads(raw)["messages"]
            if len(m)==3 and m[0]["content"].startswith("You expand abbreviated typing") and "Keys: " in m[1]["content"]:
                pending.append((prompt_v2(m[1]["content"]), m[2]["content"]))
                if len(pending)==1000:
                    flush()
    flush()
    assert len(rows)==285120
    sizes = [len(r["prompt"])+len(r["target"]) for r in rows]
    assert sum(sizes)==44179942 and max(sizes)==403
    data = dict(train=rows,validation=tests,model=MODEL,model_revision=MODEL_REV,
                dataset=DATA,revision=REV,version="v2",seed=42,full_corpus=True)
    blob = json.dumps(data, separators=(",", ":")).encode()
    print(len(rows),len(tests),hashlib.sha256(blob).hexdigest(),flush=True)
    (ROOT/"full_v2.json.gz").write_bytes(gzip.compress(blob, compresslevel=1, mtime=0))


if __name__ == "__main__":
    main()
