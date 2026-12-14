"""Check the unpacked extension contract without opening a browser."""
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
                               ("content/player/player.js", "content/player/download.js")):
            scripts = next(g["js"] for g in self.manifest["content_scripts"] if module in g.get("js", []))
            index = scripts.index(before)
            scripts.append(scripts.pop(index))
            with self.subTest(module=module), self.assertRaisesRegex(ValueError, "requires"):
                self.files()
            scripts.insert(index, scripts.pop())

    def test_misordered_bootstrap(self):
        entry = next(g for g in self.manifest["content_scripts"] if "content/light/home.js" in g.get("js", []))
        entry["js"].reverse()
        with self.assertRaisesRegex(ValueError, "order"):
            self.files()


if __name__ == "__main__":
    unittest.main(verbosity=2)
