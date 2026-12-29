"""Prepare, score and inspect the 1,000 seed-1 English AAC prompts offline."""
import argparse
import csv
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from statistics import mean

from tokenizers import Tokenizer

from compare import classify, normalize

ROOT = Path(__file__).resolve().parent / "artifacts"
MODEL = ROOT / "iksha-en-Q4_K_M.gguf"


def prepare(data, tokenizer):
    with (ROOT / "prompts.txt").open("w") as output:
        for i, row in enumerate(data):
            keys = row["keys"].split()
            assert all(re.fullmatch("[a-z]", key) for key in keys)
            assert row["prompt"].endswith(f"Keys: {row['keys']}\nWord count: {len(keys)}\nAnswer:")
            ids = tokenizer.encode(row["prompt"], add_special_tokens=False).ids
            print(i, "".join(keys), 1, *ids, file=output)


def read_results(data, tokenizer, partial):
    runs = {}
    for i, line in enumerate((ROOT / "q4.ids").read_text().splitlines()):
        index, branch, eos, *ids = map(int, line.split())
        assert (index, branch) == divmod(i, 6)
        runs.setdefault(index, []).append((tokenizer.decode(ids), bool(eos)))
    if not partial:
        assert len(runs) == len(data) == 1000
    rows = []
    for index, replies in runs.items():
        if partial and len(replies) < 6:
            break
        assert len(replies) == 6
        item = data[index]
        keys = item["keys"].split()
        target = item["reference"]
        assert classify(keys, target, target)["valid"]
        bf16 = classify(keys, item["text"], target)
        assert (bf16["exact"], bf16["valid"]) == (item["exact"], item["valid"])
        results = [classify(keys, text, target) for text, _ in replies]
        # Preserve greedy first, then seeded sampling order. Never rerank by the target.
        unique = {}
        for (text, eos), result in zip(replies[1:], results[1:]):
            if eos and result['valid']:
                unique.setdefault(normalize(text), text)
        choices = list(unique.values())
        rank = next((k for k,s in enumerate(choices,1) if normalize(s)==normalize(target)),0)
        rows.append(dict(id=item["line"], source=item["source"],
                         context=item["prompt"].split("\n\nPartner: ",1)[1].rsplit("\nKeys: ",1)[0],
                         keys=item["keys"], length=len(keys), reference=target,
                         bf16=item["text"], bf16_hit=bf16["exact"], bf16_valid=bf16["valid"],
                         plain=replies[0][0], plain_hit=results[0]["exact"], plain_valid=results[0]["valid"],
                         constrained=replies[1][0], greedy_hit=results[1]["exact"], rank=rank, unique=len(choices), valid=results[1]["valid"],
                         valid_attempts=sum(r["valid"] for r in results[1:]),
                         stopped=sum(eos for _,eos in replies[1:]), plain_stopped=replies[0][1],
                         candidates=choices, finished=[e for _, e in replies[1:]], attempts=[t for t,_ in replies[1:]]))
    return rows


def summary(rows):
    return dict(n=len(rows),bf16=sum(r['bf16_hit'] for r in rows),plain=sum(r['plain_hit'] for r in rows),
                greedy=sum(r["greedy_hit"] for r in rows),top1=sum(r["rank"]==1 for r in rows),top3=sum(0<r["rank"]<=3 for r in rows),
                top5=sum(r["rank"]>0 for r in rows),bf16_valid=sum(r['bf16_valid'] for r in rows),
                plain_valid=sum(r['plain_valid'] for r in rows),valid=sum(r["valid"] for r in rows),
                valid_attempts=sum(r["valid_attempts"] for r in rows),
                capped_attempts=sum(5-r["stopped"] for r in rows),
                capped_plain=sum(not r["plain_stopped"] for r in rows),
                avg_unique=round(mean(r["unique"] for r in rows),3),
                unique_counts=dict(sorted(Counter(r["unique"] for r in rows).items())),
                gained_by_constraint=sum(r["greedy_hit"] and not r["plain_hit"] for r in rows),
                lost_by_constraint=sum(not r["greedy_hit"] and r["plain_hit"] for r in rows))


def save(rows):
    groups = dict(all=rows, soda=rows[:500], taskmaster=rows[500:])
    assert all(r['source']==s for s in ('soda','taskmaster') for r in groups[s])
    for n in range(4,11):
        groups[str(n)]=[r for r in rows if r['length']==n]
    stats={k:summary(g) for k,g in groups.items()}
    log = (ROOT/"q4.log").read_text()
    # Sum non-overlapping batches, even when the process was restarted.
    elapsed = {}
    previous = 0.0
    for row, seconds in re.findall(r"Completed through row (\d+) in ([.0-9]+)s", log):
        current = float(seconds)
        elapsed.setdefault(int(row), current if current < previous else current-previous)
        previous = current
    assert sorted(elapsed) == list(range(7, 1000, 8))
    stats["batch_seconds"] = round(sum(elapsed.values()), 3)
    stats["model_bytes"] = MODEL.stat().st_size
    with MODEL.open("rb") as f:
        stats["model_sha256"] = hashlib.file_digest(f,"sha256").hexdigest()
    stats["config"] = dict(temperature=0.9,top_k=40,top_p=0.95,repetition_penalty=1.05,
                           seed=42,limit=64,group=8,attempts="greedy + 4 samples")
    (ROOT/"q4_summary.json").write_text(json.dumps(stats,indent=2))
    (ROOT/"q4_predictions.json").write_text(json.dumps(rows,indent=2,ensure_ascii=False))
    with (ROOT/"q4_predictions.csv").open("w", newline="") as f:
        cols=["id","source","context","keys","reference","bf16","plain","rank","unique"]
        w=csv.writer(f)
        w.writerow(cols+[f"choice_{i+1}" for i in range(5)])
        for row in rows:
            w.writerow([row[k] for k in cols]+row["candidates"]+['']*(5-row['unique']))
    template=Path(__file__).with_name("q4_review.html").read_text()
    payload=json.dumps(rows,ensure_ascii=True).replace("<",r"\u003c")
    (ROOT/"q4_review.html").write_text(template.replace("ROWS_HERE",payload))


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=["prepare","progress","score"])
    parser.add_argument("full",type=Path,help="Folder with the full BF16 predictions and tokenizer")
    args=parser.parse_args()
    data=json.loads((args.full/"predictions.json").read_text())
    assert len(data)==len({r["line"] for r in data})==1000
    tok=Tokenizer.from_file(str(args.full/"tokenizer.json"))
    if args.action=="prepare":
        prepare(data,tok)
    else:
        rows=read_results(data,tok,args.action=="progress")
        print(summary(rows))
        if args.action=="score":
            save(rows)
