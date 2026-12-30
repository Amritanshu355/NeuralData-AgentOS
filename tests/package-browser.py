"""Create the static website directory. This edition fetches model weights on demand."""

import argparse, json, shutil
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("folder", type=Path)
parser.add_argument(
    "--online",
    action="store_true",
    help="Fetch SmolLM2 from its publisher on first use",
)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
output = args.folder.resolve()
output.mkdir(parents=True, exist_ok=True)
shutil.copyfile(root / "preview/index.html", output / "index.html")
shutil.copytree(
    root / "public/ai",
    output / "ai",
    dirs_exist_ok=True,
    ignore=shutil.ignore_patterns("chunk-*") if args.online else None,
)
shutil.copytree(root / "public/python",output / "python",dirs_exist_ok=True)
if args.online:
    (output / "ai/source.json").write_text(json.dumps({"weights": "hub"}))
