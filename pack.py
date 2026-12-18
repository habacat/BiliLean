"""Validate and reproducibly package the unpacked Manifest V3 extension."""
from __future__ import annotations

import hashlib
import json
import posixpath
import re
from html.parser import HTMLParser
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "extension"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def asset(name):
    """Resolve a canonical extension URL path without exposing external files."""
    parts = name.split("/")
    require(all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", part) for part in parts),
            f"Invalid extension path: {name}")
    file = SOURCE.joinpath(*parts)
    require(file.resolve() == file and file.is_file(), f"Missing or linked asset: {name}")
    return file


def relative(owner, reference):
    path = posixpath.normpath(posixpath.join(posixpath.dirname(owner), reference))
    asset(path)
    return path


def load(name):
    return json.loads(asset(name).read_text(encoding="utf-8-sig"))


class PageResources(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.page = page
        self.names = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in {"src", "href"} and value:
                self.names.add(relative(self.page, value))


def generate_navigation_rule():
    # Keep page and network tracking filters identical, including after JS formatting.
    js = asset("shared/links.js").read_text(encoding="utf-8-sig")
    keys = re.search(r"const remove\s*=\s*new Set\(\s*\x60([^\x60]+)\x60", js)
    route = re.search(r"const playback\s*=\s*/(.+?)/i;", js)
    require(keys and route, "Missing URL cleanup definitions in links.js")
    params = keys[1].split()
    required = {"spm_id_from", "vd_source"}
    protected = {"p", "t", "dmid", "dm_progress", "cid", "rpid", "oid", "bvid", "aid"}
    require(len(params) == len(set(params)) and required <= set(params), "Invalid tracking list")
    require(protected.isdisjoint(params), "Refusing to remove functional video parameters")
    path = route[1]
    require(path.startswith("^") and path.endswith("$"), "Unbounded video path")
    pattern = r"^https://www[.]bilibili[.]com" + path[1:-1].replace(r"\/", "/") + r"[?]"
    rule = {
        "id": 1,
        "action": {
            "type": "redirect",
            "redirect": {"transform": {"queryTransform": {"removeParams": params}}},
        },
        "condition": {"regexFilter": pattern, "resourceTypes": ["main_frame"], "requestMethods": ["get"]},
    }
    # removeParams cannot remove a bare separator because there is no key.
    empty_query = {
        "id": 2,
        "priority": 2,
        "action": {"type": "redirect", "redirect": {"transform": {"query": ""}}},
        "condition": {**rule["condition"], "regexFilter": pattern + "$"},
    }
    target = SOURCE / "rules/clean-links.json"
    content = (json.dumps([rule, empty_query], indent=2) + "\n").encode()
    if not target.exists() or target.read_bytes() != content:
        target.write_bytes(content)


def assets(manifest):
    # Follow manifest entries and local dependencies, not a recursive file glob.
    worker_name = manifest["background"]["service_worker"]
    names = {"manifest.json", manifest["action"]["default_popup"], worker_name, *manifest["icons"].values()}
    if "options_page" in manifest:
        names.add(manifest["options_page"])
    worker = asset(worker_name).read_text(encoding="utf8")
    for imports in re.findall(r"importScripts\(([^)]+)\)", worker):
        for path in re.findall(r"""['"]([^'"]+)['"]""", imports):
            names.add(relative(worker_name, path))
    for target in re.findall(r"""chrome\.runtime\.getURL\(['"]([^'"]+)['"]\)""", worker):
        names.add(target.split("#")[0])
    routes, exclusions = set(), set()
    core = ["shared/settings.js", "shared/links.js", "content/core/content.js"]
    light = ["content/light/" + name for name in ("cards.js", "suggestions.js", "navigation.js", "static.js")]
    dependencies = {
        "content/main/cdn.js": ("content/main/xhr.js", "shared/sources.js"),
        "content/main/video-reports.js": ("content/main/xhr.js",),
        "content/main/segment-media.js": ("content/main/xhr.js",),
        "content/main/guest-comments.js": ("content/main/xhr.js",),
        "content/community/comments.js": ("shared/filters.js",),
        "content/community/space.js": ("content/light/navigation.js",),
        "content/light/navigation.js": ("content/light/suggestions.js",),
        "content/light/history.js": ("content/light/navigation.js",),
        "content/player/header.js": ("content/light/navigation.js",),
        "content/light/home.js": ("shared/recommendations.js", "content/light/api.js"),
        "content/light/search-media.js": ("content/light/cards.js",),
        "content/light/search.js": ("content/light/api.js", "content/light/search-media.js"),
        "content/light/api.js": ("content/light/static.js",),
        "content/live/common.js": ("content/light/api.js",),
        "content/live/directory.js": ("content/live/common.js",),
        "content/live/room.js": ("content/live/common.js",),
        "content/live/native.js": ("content/live/common.js",),
        "content/fixed/lists.js": ("content/light/api.js",),
        "content/fixed/watch.js": ("content/light/api.js", "shared/recommendations.js",
                                   "shared/filters.js", "content/fixed/danmaku.js"),
        "content/player/sidebar.js": ("shared/recommendations.js",),
        "content/player/download.js": ("content/player/mux.js", "content/player/media.js"),
        "content/player/speed-test.js": ("content/player/media.js",),
        "content/player/segment-editor.js": ("shared/segments.js", "content/light/cards.js"),
        "content/player/episodes.js": ("content/light/cards.js",),
        "content/player/segment-timeline.js": ("shared/segments.js", "content/light/cards.js"),
        "content/player/segments.js": ("content/player/segment-editor.js", "content/player/segment-timeline.js"),
        "content/player/player.js": ("content/player/gestures.js", "content/player/audio.js",
                                     "content/player/download.js", "content/player/speed-test.js"),
    }
    # Chromium may run a repeated script path only in the first world.
    page_scripts = {s for entry in manifest["content_scripts"] if entry.get("world") == "MAIN"
                    for s in entry.get("js", [])}
    for entry in manifest["content_scripts"]:
        scripts = entry.get("js", [])
        names.update(scripts)
        names.update(entry.get("css", []))
        if not scripts:
            continue
        for index, script in enumerate(scripts):
            for dependency in dependencies.get(script, ()):
                require(dependency in scripts[:index], f"{script} requires {dependency} first")
        if entry.get("world") == "MAIN":
            require(all(s.startswith("content/main/") or s == "shared/sources.js" for s in scripts), "Unexpected page-world script")
            continue
        require(not any(s.startswith("content/main/") for s in scripts), "Wrong script execution world")
        require(page_scripts.isdisjoint(scripts), "Repeated script across execution worlds")
        require(scripts[:3] == core and len(set(scripts)) == len(scripts), f"Bad script order: {scripts}")
        if "exclude_matches" in entry:
            exclusions.update(entry["exclude_matches"])
        else:
            require(routes.isdisjoint(entry["matches"]), "Overlapping injection groups")
            routes.update(entry["matches"])
        if light[-1] in scripts:
            require(scripts[len(core):len(core) + len(light)] == light, "Bad static dependencies")
    # The live host has no generic fallback injection to exclude.
    require({url for url in routes if not url.startswith("https://live.bilibili.com/")} == exclusions,
            "Route exclusions are stale")

    public = {name for entry in manifest["web_accessible_resources"] for name in entry["resources"]}
    names.update(public)
    redirects = set(re.findall(r"""extensionPath:\s*['"]([^'"]+)['"]""", worker))
    for group in manifest["declarative_net_request"]["rule_resources"]:
        names.add(group["path"])
        rules = load(group["path"])
        require(len({rule["id"] for rule in rules}) == len(rules), "Duplicate rule IDs")
        for rule in rules:
            path = rule["action"].get("redirect", {}).get("extensionPath")
            if path:
                redirects.add(path)
    for path in redirects:
        require(path.startswith("/") and path[1:] in public, f"Redirect target not exposed: {path}")
    for name in sorted(names):
        if name.endswith(".html"):
            page = PageResources(name)
            page.feed(asset(name).read_text(encoding="utf8"))
            page.close()
            names.update(page.names)
    # Detect stale files after upgrades and incorrect case even on Windows.
    installed = {file.relative_to(SOURCE).as_posix() for file in SOURCE.rglob("*")
                 if file.is_file() and "_metadata" not in file.relative_to(SOURCE).parts
                 and file.suffix in {".js", ".html", ".css", ".json", ".png", ".svg"}}
    require(installed == names, f"Unexpected or missing runtime assets: {sorted(installed ^ names)}")
    for name in sorted(names):
        yield name, asset(name).read_bytes()


def build():
    generate_navigation_rule()
    manifest = load("manifest.json")
    require(manifest["manifest_version"] == 3, "Expected Manifest V3")
    files = {"BiliLean/" + name: data for name, data in assets(manifest)}
    out = ROOT / f"BiliLean-{manifest['version']}.zip"
    # Strip workspace paths and timestamps, then verify before replacing a release.
    work = ROOT / ".work"
    work.mkdir(exist_ok=True)
    candidate = work / (out.name + ".tmp")
    with zipfile.ZipFile(candidate, "w") as archive:
        for name, data in files.items():
            info = zipfile.ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(candidate) as archive:
        require(archive.testzip() is None and set(archive.namelist()) == set(files), "Bad ZIP directory")
        for name, data in files.items():
            require(archive.read(name) == data, f"Incorrect ZIP content: {name}")
    candidate.replace(out)
    print(out, len(files), out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())


if __name__ == "__main__":
    build()
