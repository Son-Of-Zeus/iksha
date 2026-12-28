"""Offline checks using a small random Llama and no Sarvam weights."""
import hashlib
import json
import tempfile
import unittest
from unittest.mock import Mock, call, patch
from pathlib import Path

import torch
from tokenizers import Tokenizer
from transformers import LlamaConfig, LlamaForCausalLM

from pilot import PILOT_SHA, batch, dispatch, fit, greedy_score

ROOT = Path(__file__).parent / "artifacts"


class PilotTest(unittest.TestCase):
    @patch("pilot.train")
    def test_parallel_dispatch(self, train):
        events = Mock()
        train.spawn.side_effect = [events.lora, events.full]
        events.attach_mock(train.spawn, "spawn")
        events.lora.get.return_value = {"method": "lora"}
        events.full.get.return_value = {"method": "full"}
        dispatch(["lora", "full"], b"pilot", "run")
        self.assertEqual(events.mock_calls, [
            call.spawn(b"pilot", "lora", "run"),
            call.spawn(b"pilot", "full", "run"),
            call.lora.get(), call.full.get(),
        ])

    @patch("pilot.train")
    def test_collect_after_failure(self, train):
        lora, full = Mock(), Mock()
        train.spawn.side_effect = [lora, full]
        lora.get.side_effect = RuntimeError("failed")
        full.get.return_value = {"method": "full"}
        with self.assertRaises(ExceptionGroup):
            dispatch(["lora", "full"], b"pilot", "run")
        full.get.assert_called_once()

    def test_data(self):
        blob = (ROOT / "pilot.json").read_bytes()
        self.assertEqual(hashlib.sha256(blob).hexdigest(), PILOT_SHA)
        data = json.loads(blob)
        self.assertEqual(len(data["train"]), 10000)
        self.assertEqual(len(data["validation"]), 500)
        rows = data["train"] + data["validation"]
        self.assertEqual(len(set(r["line"] for r in rows)), len(rows))
        for row in rows:
            self.assertEqual(row["prompt"][0], 1)
            self.assertEqual(row["target"][-1], 2)
            self.assertLessEqual(len(row["prompt"]) + len(row["target"]), 256)
        ids = batch(rows[:8])
        for row, labels in zip(rows, ids["labels"]):
            self.assertEqual(labels[labels != -100].tolist(), row["target"])
            self.assertTrue((labels[:len(row["prompt"])] == -100).all())

    def test_v2_split_and_count(self):
        from pilot import V2_SHA
        from prepare_v2 import prompt_v2
        self.assertTrue(prompt_v2("Partner: Hi\nKeys: i want t").endswith("Word count: 3\nAnswer:"))
        blob = (ROOT / "pilot_v2.json").read_bytes()
        self.assertEqual(hashlib.sha256(blob).hexdigest(), V2_SHA)
        v1 = json.loads((ROOT / "pilot.json").read_bytes())
        v2 = json.loads(blob)
        tokenizer = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
        for split in ("train", "validation"):
            for old, new in zip(v1[split], v2[split], strict=True):
                self.assertEqual(old["line"], new["line"])
                self.assertEqual(old["target"], new["target"])
                prompt = tokenizer.decode(new["prompt"])
                keyline, count = prompt.rsplit("Keys: ", 1)[1].split("\nWord count: ")
                self.assertEqual(len(keyline.split()), int(count.splitlines()[0]))

    def test_methods(self):
        torch.set_num_threads(1)
        rows = [dict(prompt=[1, 4, 5], target=[7, 2]), dict(prompt=[1, 5], target=[6, 2])]
        data = dict(seed=42, train=rows * 4, validation=rows)
        tokenizer = Tokenizer.from_file(str(ROOT / "tokenizer.json"))
        for method in ("lora", "full"):
            with self.subTest(method=method), tempfile.TemporaryDirectory() as tmp:
                torch.manual_seed(42)
                model = LlamaForCausalLM(LlamaConfig(
                    vocab_size=128, hidden_size=64, intermediate_size=128,
                    num_hidden_layers=1, num_attention_heads=4, num_key_value_heads=2))
                before = model.model.embed_tokens.weight.detach().clone()
                full = method == "full"
                store = Mock() if full else None
                inputs = dict(data, version="v2" if full else "v1", full_corpus=full)
                fitted, metrics = fit(model, inputs, method, Path(tmp), cpu_test=True,
                                      checkpoint_volume=store)
                if full:
                    store.commit.assert_called_once()
                    for name in ("COMPLETE", "optimizer.pt", "scheduler.pt", "trainer_state.json"):
                        self.assertTrue((Path(tmp) / "checkpoint-4" / name).is_file())
                self.assertTrue(0 < metrics["eval_loss"] < 100)
                self.assertEqual(torch.equal(before, model.model.embed_tokens.weight), method == "lora")
                if method == "lora":
                    self.assertTrue(any(p.detach().count_nonzero() for n, p in fitted.named_parameters()
                                        if "lora_B" in n))
                filename = "adapter_model.safetensors" if method == "lora" else "model.safetensors"
                self.assertTrue((Path(tmp) / filename).exists())
                self.assertTrue(0 <= greedy_score(fitted, tokenizer, rows) <= 1)


if __name__ == "__main__":
    unittest.main()
