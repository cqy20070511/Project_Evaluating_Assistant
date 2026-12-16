"""Fetch the two local evidence models. No API key or user input is needed."""

import argparse
import hashlib
import json
import shutil
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1] / "breakthrough-review" / "novelty-training"
REVISION = "6bc2a55c7c0f7e2bc68de60bb248e523e2612abb"
MODEL_URL = f"https://huggingface.co/Xenova/nli-deberta-v3-small/resolve/{REVISION}/"
TAGGER = "averaged_perceptron_tagger_eng"
TAGGER_URL = f"https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/taggers/{TAGGER}.zip"
TAGGER_SHA = "6025f530624335c67d6547d44757b357b4e79bae030a0383e9887a92c1718f0b"


def matches(path, expected):
    if not path.is_file():
        return False
    h = hashlib.sha256()
    with path.open("rb") as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest() == expected


def download(url, dest, digest):
    print("Downloading", dest.name, flush=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=100) as src, dest.open("wb") as dst:
                shutil.copyfileobj(src, dst)
            if not matches(dest, digest):
                raise ValueError(f"SHA-256 mismatch for {dest.name}")
            return
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def prepare(offline):
    files = {}
    for version in ("v4", "v5"):
        files.update(json.loads((ROOT / version / "protocol.json").read_text(encoding="utf8"))["files"])
    targets = {key: sha for key, sha in files.items()
               if key.startswith(("v4/nli/", ".deps/v5pos/data/taggers/"))}
    if len(targets) != 6:
        raise ValueError("Unexpected model manifest")
    missing = [name for name, sha in targets.items() if not matches(ROOT / name, sha)]
    if missing and offline:
        raise ValueError("Missing or changed files: " + ", ".join(missing))
    if missing:
        with tempfile.TemporaryDirectory(dir=ROOT) as work:
            work = Path(work)
            archive = work / "tagger.zip"
            for key in missing:
                dest = ROOT / key
                temp = work / dest.name
                if key.startswith("v4/nli/"):
                    remote = "onnx/" + dest.name if dest.suffix == ".onnx" else dest.name
                    download(MODEL_URL + remote, temp, targets[key])
                else:
                    if not archive.exists():
                        download(TAGGER_URL, archive, TAGGER_SHA)
                    with ZipFile(archive) as z:
                        temp.write_bytes(z.read(TAGGER + "/" + dest.name))
                    if not matches(temp, targets[key]):
                        raise ValueError(f"SHA-256 mismatch for {key}")
                dest.parent.mkdir(exist_ok=True, parents=True)
                temp.replace(dest)
    print("OK: DeBERTa and English tagger, 6 files verified.")
    model = json.loads((ROOT / "v2/freeze.json").read_text(encoding="utf8"))["base"]
    blob = Path.home() / ".ollama" / "models" / "blobs" / ("sha256-" + model)
    if not blob.is_file():
        print("Warning: V4 confirmation requires the original GGUF in the default Ollama store.")
        print("Run: ollama pull qwen3:4b-instruct-2507-q4_K_M")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check existing files without downloading.")
    try:
        prepare(parser.parse_args().check)
    except (OSError, ValueError, KeyError) as error:
        sys.exit(f"Local model setup failed: {error}")
