"""Build once, then run scenarios from independently unpacked release copies."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / ".work"
QUICK = [
    "paths", "recommendations", "fixed-pages", "live-pages", "guest-policy", "compat-policy", "reports-policy", "reports",
    "third-party", "codec-policy", "segments-fixture", "segments-reconnect", "segments-controls",
    "segments-episode", "search-media", "search-focus", "suggestions", "resilience", "comment-perf", "guest-comments-fixture",
    "diagnostics", "sponsors", "player-gestures", "mouse", "seek", "fullscreen",
]
FULL = QUICK + [
    "fixed-live", "live-online", "segments-episode-live", "search-media-live", "episode-layout-live",
    "guest-login", "guest-comments", "avatar", "search-focus-live", "suggestions-live", "compat", "watch-tools", "download", "restart",
    "parts", "goods", "cdn-policy", "header-first", "header-home",
    "toolbar", "discussion", "danmaku", "home-layouts", "feed-stream",
    "batches", "devices", "previews", "paint", "pages",
    "history-feed", "options", "keys", "background", "comments", "comment-themes",
    "regions", "links", "invalidation", "toggle",
]


def run(args):
    os.chdir(ROOT)
    WORK.mkdir(exist_ok=True)
    if not args.no_build:
        subprocess.run([sys.executable, "-B", "qa/test_package.py"], check=True)
        subprocess.run(["node", "qa/node_modules/eslint/bin/eslint.js", "extension"], check=True)
        subprocess.run([sys.executable, "pack.py"], check=True)
    version = json.loads((ROOT / "extension/manifest.json").read_text(encoding="utf8"))["version"]
    package = ROOT / f"BiliLean-{version}.zip"
    # Pin one immutable archive even if a developer rebuilds during a long run.
    snapshot = package.read_bytes()
    digest = hashlib.sha256(snapshot).hexdigest()
    dest = WORK / f"verify-{args.browser}-{digest[:10]}"
    dest.mkdir(exist_ok=True)
    failures = []
    tests = args.tests or (FULL if args.full else QUICK)
    for test in tests:
        source = ROOT / "qa" / f"{test}.cjs"
        if not source.is_file() or source.parent.resolve() != ROOT / "qa":
            raise ValueError(test)
        with tempfile.TemporaryDirectory(dir=WORK, prefix="test-") as tmp:
            with zipfile.ZipFile(io.BytesIO(snapshot)) as bundle:
                bundle.extractall(tmp)
            report = dest / f"{test}.json"
            env = dict(os.environ, EXT_DIR=str(Path(tmp) / "BiliLean"), REPORT=str(report))
            print(args.browser, test, flush=True)
            with (dest / f"{test}.log").open("wb") as log:
                result = subprocess.run(["node", str(source), args.browser], env=env,
                                        stdout=log, stderr=subprocess.STDOUT)
            if result.returncode:
                failures.append(test)
            print("FAIL" if result.returncode else "PASS", test, flush=True)
    run_name = "run-" + hashlib.sha256(",".join(tests).encode()).hexdigest()[:8] + ".json"
    (dest / run_name).write_text(json.dumps(dict(sha256=digest, tests=tests, failed=failures),
                                                 indent=2), encoding="utf8")
    print(dest, flush=True)
    return bool(failures)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("browser", choices=["chrome", "msedge"])
    parser.add_argument("tests", nargs="*")
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--no-build", action="store_true")
    sys.exit(run(parser.parse_args()))
