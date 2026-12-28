"""Compare saved greedy responses to each key group and reference sentence."""
import argparse
import json
import re
from collections import Counter
from pathlib import Path

from tokenizers import Tokenizer

ROOT = Path(__file__).parent / "artifacts"


def normalize(s):
    return re.sub("[^a-z0-9]", "", s.lower())


def classify(keys, text, reference):
    words = re.findall("[a-z0-9]+(?:['’][a-z0-9]+)*", text.lower())
    hints = [i for i, key in enumerate(keys) if len(key) > 1]
    missed = [keys[i] for i in hints if i >= len(words) or normalize(words[i]) != normalize(keys[i])]
    wrong = [i+1 for i,(k,w) in enumerate(zip(keys, words)) if k[0] != w[0]]
    delta = len(words) - len(keys)
    valid = not (wrong or missed or delta)
    exact = normalize(text) == normalize(reference)
    category = ("Exact" if exact else "Other key match" if valid else
                "Too short" if delta < 0 else "Too long" if delta > 0 else
                "Wrong initial" if wrong else "Wrong hint")
    return dict(category=category, exact=exact, valid=valid, delta=delta,
                wrong_initial_positions=wrong, missed_hints=missed)


def main():
    tokenizer = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
    rows = json.loads((ROOT / "pilot.json").read_bytes())["validation"]
    parser = argparse.ArgumentParser()
    parser.add_argument("--v2", action="store_true")
    v2 = parser.parse_args().v2
    labels = {"full": "V1 full", "v2": "V2 full"} if v2 else {"lora": "LoRA", "full": "V1 full"}
    methods = list(labels)
    suffix = "_v2" if v2 else ""
    data = {m: json.loads((ROOT / f"{m}.json").read_text()) for m in methods}
    results = []
    for n, row in enumerate(rows):
        prompt = tokenizer.decode(row["prompt"]).removesuffix("\nAnswer:")
        context, raw = prompt.rsplit("Keys: ", 1)
        keys = raw.split()
        target = tokenizer.decode(row["target"])
        item = dict(line=row["line"], context=context.strip(), keys=raw, reference=target,
                    hints=any(len(k)>1 for k in keys), length=len(keys))
        for method in methods:
            pred = data[method]["predictions"][n]
            assert pred["line"] == row["line"]
            item[method] = {**pred, **classify(keys, pred["text"], target)}
        results.append(item)
    (ROOT / f"comparison{suffix}.json").write_text(json.dumps(results, indent=2, ensure_ascii=False))
    template = (ROOT.parent / "review.html").read_text()
    if v2:
        assert len(results) == len(data["v2"]["predictions"]) == 500
        assert sum(r["v2"]["exact"] for r in results)/500 == data["v2"]["metrics"]["validation_top1_normalized"]
    template = template.replace("LABELS_HERE", json.dumps(labels))
    (ROOT / f"review{suffix}.html").write_text(template.replace("DATA_HERE", json.dumps(results).replace("<", r"\u003c")))
    for method in methods:
        preds = [r[method] for r in results]
        print(method, Counter(p["category"] for p in preds), "valid", sum(p["valid"] for p in preds),
              "no EOS", sum(not p["stopped"] for p in preds))
        print("correct word count", sum(p["delta"] == 0 for p in preds))
        print("reference violations", sum(not classify(r["keys"].split(),r["reference"],r["reference"])["valid"] for r in results))
        print("missed hints",sum(bool(p["missed_hints"]) for p in preds),"of",sum(r["hints"] for r in results))
        for lo,hi in [(1,3),(4,6),(7,10),(11,100)]:
            group=[r[method] for r in results if lo<=r["length"]<=hi]
            print(lo,hi,len(group),sum(p["exact"] for p in group),sum(p["valid"] for p in group))


if __name__ == "__main__":
    main()
