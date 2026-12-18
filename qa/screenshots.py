"""Capture public pages in disposable Chrome profiles and build an offline comparison."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / ".work"
ROLES = ("native", "before", "after")


def load(path):
    return json.loads(path.read_text(encoding="utf8")) if path.is_file() else {}


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def package(path):
    data = path.read_bytes()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        version = json.loads(z.read("BiliLean/manifest.json"))["version"]
    return data, {"version": version, "sha256": digest(data)}


def collect(output, role, snapshot, ids):
    with tempfile.TemporaryDirectory(prefix="screens-", dir=WORK) as tmp:
        env = dict(os.environ, SCREEN_DIR=str(output))
        if snapshot:
            with zipfile.ZipFile(io.BytesIO(snapshot)) as z:
                z.extractall(tmp)
            env["EXT_DIR"] = str(Path(tmp) / "BiliLean")
        subprocess.run(["node", "qa/screenshots.cjs", "chrome", role, *ids],
                       cwd=ROOT, env=env, check=True)


def build(output, packages, archive):
    # Only include catalogued PNGs. Never collect browser profiles, responses,
    # temporary files or unrelated captures by recursively zipping a folder.
    views = {}
    files = ["index.html", "manifest.json", "packages.json"]
    failures = []
    counts = {}
    for role in ("after", "before", "native"):
        catalog = output / role / "views.json"
        if not catalog.exists():
            raise ValueError(f"Missing {catalog}")
        files.append(f"{role}/views.json")
        counts[role] = 0
        for key, row in load(catalog).items():
            if not re.fullmatch(r"[a-z0-9-]+", key):
                raise ValueError(key)
            if row["version"] != packages.get(role, {}).get("version", ""):
                raise ValueError(f"Unexpected package for {role}/{key}")
            views.setdefault(key, {"title": row["title"]})[role] = row
            if row["state"] == "absent":
                continue
            if row["state"] != "ok":
                failures.append(f"{role}/{key}")
                continue
            rel = f"{role}/{key}.png"
            if row.get("file") != rel:
                raise ValueError(rel)
            image = (output / rel).read_bytes()
            if not image.startswith(b"\x89PNG\r\n\x1a\n") or image[12:16] != b"IHDR":
                raise ValueError(rel)
            row["pixels"] = struct.unpack(">II", image[16:24])
            row["sha256"] = digest(image)
            counts[role] += 1
            files.append(rel)
    report = dict(packages=packages, counts=counts, unavailable=failures, views=views)
    save(output / "manifest.json", report)
    template = (ROOT / "qa/screenshot-viewer.html").read_text(encoding="utf8")
    embedded = json.dumps(report, ensure_ascii=False).replace("<", "\\u003c")
    (output / "index.html").write_text(template.replace("__SCREENSHOTS__", embedded), encoding="utf8")
    print(output / "index.html", counts, len(views), "views")
    if failures:
        raise SystemExit("Retry unavailable views before archiving: " + ", ".join(failures))
    if archive:
        archive.parent.mkdir(parents=True, exist_ok=True)
        if archive.suffix.lower() != ".zip" or output in archive.parents:
            raise ValueError("Choose a separate .zip file outside the capture folder")
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=3) as z:
            for rel in files:
                z.write(output / rel, rel)
        with zipfile.ZipFile(archive) as z:
            if z.testzip() or len(z.namelist()) != len(files):
                raise ValueError("Archive integrity check failed")
        print(archive, digest(archive.read_bytes()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--before", type=Path, required=True)
    parser.add_argument("--after", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--role", choices=ROLES)
    parser.add_argument("--index-only", action="store_true")
    parser.add_argument("--archive", type=Path)
    parser.add_argument("ids", nargs="*")
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(exist_ok=True, parents=True)
    WORK.mkdir(exist_ok=True)
    packages = {}
    snapshots = {}
    for role in ("before", "after"):
        snapshots[role], packages[role] = package(getattr(args, role))
    pin = output / "packages.json"
    if pin.exists() and load(pin) != packages:
        raise SystemExit("Package hashes changed. Use a new --output folder.")
    save(pin, packages)
    if not args.index_only:
        for role in ([args.role] if args.role else ROLES):
            collect(output, role, snapshots.get(role), args.ids)
    dest = args.archive.resolve() if args.archive else None
    if dest in (args.before.resolve(), args.after.resolve()):
        raise ValueError("Do not replace an extension package with the screenshot archive")
    build(output, packages, dest)


if __name__ == "__main__":
    main()
