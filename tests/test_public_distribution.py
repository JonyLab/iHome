"""Guardrails for the source-only public demo distribution (not Git history)."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_DIRS = ("custom_components", "tests", "dev", "docs", "themes", "scripts", ".github")


def public_files():
    for name in PUBLIC_DIRS:
        for path in (ROOT / name).rglob("*"):
            if path.is_file() and "__pycache__" not in path.parts and path.suffix != ".pyc":
                yield path
    for name in ("README.md", "LICENSE", "hacs.json", ".gitignore"):
        yield ROOT / name


class TestPublicDistribution(unittest.TestCase):
    def test_device_numeric_examples_use_reserved_synthetic_ids(self):
        pattern = re.compile(r"\b[a-z]+_(?:cn|us|de|sg)_(\d{8,})_[a-z0-9_]+")
        for path in public_files():
            if path.name == "three.module.min.js":
                continue
            for match in pattern.finditer(path.read_text()):
                self.assertRegex(match.group(1), r"^100000\d{2}$", str(path.relative_to(ROOT)))

    def test_public_tree_has_no_photos_or_runtime_data(self):
        forbidden_suffixes = {".jpg", ".jpeg", ".png", ".heic", ".db", ".sqlite", ".sqlite3", ".pem", ".key", ".dwg", ".dxf"}
        forbidden_parts = {".storage", "backups", "ha-config", "private", "node_modules"}
        for path in public_files():
            relative = path.relative_to(ROOT)
            self.assertFalse(forbidden_parts.intersection(relative.parts), str(relative))
            self.assertNotIn(path.suffix.lower(), forbidden_suffixes, str(relative))

    def test_engine_uses_only_fictional_demonstration_geometry(self):
        engine = (ROOT / "custom_components/ihome/frontend/ihome-3d.js").read_text()
        card = (ROOT / "custom_components/ihome/frontend/ihome-cards.js").read_text()
        for source in (engine, card):
            self.assertNotRegex(source, r"\bCAD_[XZ]0\b|\b(?:cadX|cadZ)\s*\(")
        self.assertIn("Fictional demonstration coordinates only", engine)
        self.assertIn("unrelated to a household CAD plan", card)

    def test_ci_includes_loop_and_privacy_checks(self):
        ci = (ROOT / ".github/workflows/ci.yml").read_text()
        self.assertIn("tests/test_ihome_heating_loops.mjs", ci)
        self.assertIn("unittest discover -s tests", ci)
