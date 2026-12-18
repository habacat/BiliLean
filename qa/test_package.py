"""Check the unpacked extension contract without opening a browser."""
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pack


class PackageTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.source = Path(temporary.name).resolve() / "extension"
        shutil.copytree(pack.SOURCE, self.source, ignore=shutil.ignore_patterns("_metadata"))
        override = patch.object(pack, "SOURCE", self.source)
        override.start()
        self.addCleanup(override.stop)
        self.manifest = pack.load("manifest.json")

    def files(self):
        return dict(pack.assets(self.manifest))

    def test_inventory(self):
        self.assertEqual([p.name for p in self.source.iterdir() if p.is_file()], ["manifest.json"])
        files = self.files()
        self.assertIn("ui/wait/wait.html", files)
        self.assertIn("background/segments-api.js", files)
        self.assertIn("assets/icons/48.png", files)
        self.assertIn("assets/icons/mark.svg", files)
        self.assertIn("shared/settings.js", files)
        self.assertIn("rules/clean-links.json", files)
        self.assertNotIn("_metadata", files)

    def test_no_decorative_left_bars(self):
        for name, content in self.files().items():
            if name.endswith((".css", ".js", ".html")):
                with self.subTest(name=name):
                    self.assertNotRegex(content.decode("utf8"), (
                        r"(?i)(?:border-(?:left|inline-start)(?:-width)?\s*:\s*[1-9]"
                        r"|inset\s+[1-9][\d.]*px\s+0(?:px)?\s+(?:[a-z#]|0\s))"
                    ))

    def test_fixed_routes(self):
        rules = []
        for group in self.manifest["declarative_net_request"]["rule_resources"]:
            if not group["id"].startswith("fixed"):
                continue
            self.assertFalse(group["enabled"])
            for rule in pack.load(group["path"]):
                condition = rule["condition"]
                self.assertEqual(condition["resourceTypes"], ["main_frame"])
                self.assertEqual(condition["requestMethods"], ["get"])
                self.assertTrue(condition["isUrlFilterCaseSensitive"])
                action = rule["action"]
                if action["type"] == "modifyHeaders":
                    self.assertEqual(action["responseHeaders"], [
                        {"header": "content-type", "operation": "set", "value": "text/plain; charset=utf-8"}
                    ])
                else:
                    self.assertEqual(action["type"], "allow")
                rules.append((re.compile(condition["regexFilter"]), rule.get("priority", 1), action["type"]))

        def fixed(url):
            matches = [(rank, action) for regex, rank, action in rules if regex.search("https://" + url)]
            return bool(matches) and max(matches)[1] == "modifyHeaders"

        for url in ("www.bilibili.com/video/BV1234567890/?p=2&t=7", "www.bilibili.com/video/av123",
                    "www.bilibili.com/v/popular/all", "www.bilibili.com/list/watchlater/?spm_id_from=abc",
                    "space.bilibili.com/123/upload/video", "space.bilibili.com/123/favlist?fid=45",
                    "t.bilibili.com/"):
            with self.subTest(url=url):
                self.assertTrue(fixed(url))
                self.assertFalse(fixed(url + ("&" if "?" in url else "?") + "bl_original=1&k=2"))
        for url in ("www.bilibili.com/list/watchlater?bvid=BV1234567890&p=2",
                    "www.bilibili.com/list/watchlater/?aid=12&cid=123", "www.bilibili.com/list/42",
                    "www.bilibili.com/video/BV123", "www.bilibili.com/bangumi/play/ep1",
                    "www.bilibili.com/", "www.bilibili.com/login", "t.bilibili.com/123",
                    "space.bilibili.com/123/dynamic", "live.bilibili.com/123"):
            with self.subTest(url=url):
                self.assertFalse(fixed(url))

    def test_live_routes(self):
        resources = {g["id"]: g for g in self.manifest["declarative_net_request"]["rule_resources"]}
        self.assertTrue(resources["live"]["enabled"])
        self.assertTrue(resources["livePlayer"]["enabled"])
        self.assertIn("https://live.bilibili.com/*", self.manifest["host_permissions"])
        self.assertNotIn("https://api.live.bilibili.com/*", self.manifest["host_permissions"])
        interactive = pack.load(resources["live"]["path"])
        pure = interactive + pack.load(resources["livePlayer"]["path"])
        for rule in pure:
            condition, action = rule["condition"], rule["action"]
            self.assertEqual(condition["requestMethods"], ["get"])
            self.assertEqual(condition["resourceTypes"], ["main_frame"])
            self.assertTrue(condition["isUrlFilterCaseSensitive"])
            if action["type"] == "modifyHeaders":
                self.assertEqual(action["responseHeaders"], [
                    {"header": "content-type", "operation": "set", "value": "text/plain; charset=utf-8"}
                ])
            else:
                self.assertEqual(action["type"], "allow")

        def active(path, rules):
            return max(((r.get("priority", 1), r["action"]["type"]) for r in rules
                        if re.search(r["condition"]["regexFilter"], "https://live.bilibili.com/" + path)),
                       default=(0, ""))[1] == "modifyHeaders"

        for rules in (interactive, pure):
            for path in ("", "?spm_id_from=333.123", "123?bl_player=1", "6/?from=x&bl_player=1",
                         "p/eden/area-tags?parentAreaId=2&areaId=0", "p/eden/area-tags/?areaId=7&parentAreaId=2"):
                self.assertTrue(active(path, rules), path)
                original = path + ("&" if "?" in path else "?") + "bl_original=1&k=2"
                self.assertFalse(active(original, rules), original)
            for path in ("123?bl_chat=1", "6/?from=x&bl_chat=1", "6?bl_original=1", "1234/extra",
                         "?next=login", "p/eden/other", "p/eden/area-tags", "p/eden/area-tags?parentAreaId=0",
                         "12345678901234567890", "0", "123abc", "passport/login", "activity/123"):
                self.assertFalse(active(path, rules), path)
        for path in ("6", "123/", "123?from=home", "6/?k=v&bl_original=10"):
            self.assertFalse(active(path, interactive), path)
            self.assertTrue(active(path, pure), path)

    def test_live_dependencies(self):
        scripts = next(g["js"] for g in self.manifest["content_scripts"] if "content/live/room.js" in g.get("js", []))
        common = "content/live/common.js"
        scripts.append(scripts.pop(scripts.index(common)))
        with self.assertRaisesRegex(ValueError, "requires"):
            self.files()

    def test_bad_references(self):
        for bad in ("../outside.js", "/absolute.js", "C:/file.js", "shared\\links.js", "shared//links.js"):
            with self.subTest(path=bad), self.assertRaises(ValueError):
                pack.asset(bad)
        with self.assertRaises(ValueError):
            pack.relative("ui/popup/popup.html", "../../../outside.js")

    def test_missing_icon(self):
        (self.source / "assets/icons/mark.svg").unlink()
        with self.assertRaisesRegex(ValueError, "mark.svg"):
            self.files()

    def test_missing_script(self):
        (self.source / "background/segments-api.js").unlink()
        with self.assertRaisesRegex(ValueError, "segments-api.js"):
            self.files()

    def test_missing_page_dependency(self):
        (self.source / "ui/popup/popup.css").unlink()
        with self.assertRaisesRegex(ValueError, "popup.css"):
            self.files()

    def test_unreferenced_runtime_file(self):
        (self.source / "shared/leftover.js").touch()
        with self.assertRaisesRegex(ValueError, "leftover.js"):
            self.files()

    def test_missing_public_resource(self):
        target = "assets/placeholders/blank.png"
        group = next(entry for entry in self.manifest["web_accessible_resources"] if target in entry["resources"])
        group["resources"].remove(target)
        with self.assertRaisesRegex(ValueError, "Redirect target"):
            self.files()

    def test_wrong_execution_world(self):
        bridge = next(group for group in self.manifest["content_scripts"] if group.get("world") == "MAIN")
        bridge.pop("world")
        with self.assertRaisesRegex(ValueError, "execution world"):
            self.files()

    def test_repeated_script_across_worlds(self):
        group = next(g for g in self.manifest["content_scripts"] if "content/player/media.js" in g.get("js", []))
        group["js"].append("shared/sources.js")
        with self.assertRaisesRegex(ValueError, "across execution worlds"):
            self.files()

    def test_media_dependencies(self):
        for module, before in (("content/main/cdn.js", "content/main/xhr.js"),
                               ("content/light/navigation.js", "content/light/suggestions.js"),
                               ("content/light/search.js", "content/light/search-media.js"),
                               ("content/player/segment-editor.js", "shared/segments.js"),
                               ("content/player/segments.js", "content/player/segment-timeline.js"),
                               ("content/player/player.js", "content/player/download.js")):
            scripts = next(g["js"] for g in self.manifest["content_scripts"] if module in g.get("js", []))
            index = scripts.index(before)
            scripts.append(scripts.pop(index))
            with self.subTest(module=module), self.assertRaisesRegex(ValueError, "requires"):
                self.files()
            scripts.insert(index, scripts.pop())

    def test_misordered_bootstrap(self):
        entry = next(g for g in self.manifest["content_scripts"] if "content/light/home.js" in g.get("js", []))
        entry["js"][:3] = reversed(entry["js"][:3])
        with self.assertRaisesRegex(ValueError, "order"):
            self.files()

    def test_recommendation_dependencies(self):
        for consumer in ("content/light/home.js", "content/player/sidebar.js"):
            scripts = next(g["js"] for g in self.manifest["content_scripts"] if consumer in g.get("js", []))
            dependency = "shared/recommendations.js"
            index = scripts.index(dependency)
            scripts.append(scripts.pop(index))
            with self.subTest(consumer=consumer), self.assertRaisesRegex(ValueError, "requires shared/recommendations"):
                self.files()
            scripts.insert(index, scripts.pop())


if __name__ == "__main__":
    unittest.main(verbosity=2)
