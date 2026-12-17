"""YAML loader agreement for the interoperability gate (G-4).

Usage: check.py loaders <file.yaml> <twin.json> ...   (pairs)

PyYAML implements YAML 1.1, ruamel.yaml implements YAML 1.2 and the JSON twin is read by the standard library. The
three must give the same data, compared strictly: `True` is not `1`, a `date` is not a string and a key that moved
from a string to a boolean is a difference. Nothing is coerced, so a hazard cannot hide behind `default=str`.
"""

import json
import sys

import yaml
from ruamel.yaml import YAML


def same(a, b, path="$"):
    """Returns the first difference between two data trees, or None."""
    if type(a) is not type(b):
        return f"{path}: {a!r} ({type(a).__name__}) != {b!r} ({type(b).__name__})"
    if isinstance(a, dict):
        if set(a) != set(b):
            return f"{path}: keys differ: {sorted(map(repr, set(a) ^ set(b)))}"
        for key in a:
            found = same(a[key], b[key], f"{path}.{key}")
            if found:
                return found
        return None
    if isinstance(a, list):
        if len(a) != len(b):
            return f"{path}: lengths {len(a)} != {len(b)}"
        for i, (x, y) in enumerate(zip(a, b)):
            found = same(x, y, f"{path}[{i}]")
            if found:
                return found
        return None
    return None if a == b else f"{path}: {a!r} != {b!r}"


def plain(value):
    """ruamel returns ordered containers that subclass dict and list; compare plain data."""
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [plain(v) for v in value]
    return value


def main(argv):
    if len(argv) < 3 or argv[0] != "loaders" or len(argv[1:]) % 2:
        print("usage: check.py loaders <file.yaml> <twin.json> ...", file=sys.stderr)
        return 2
    failures = 0
    ruamel = YAML(typ="safe")
    for path, twin in zip(argv[1::2], argv[2::2]):
        with open(twin, encoding="utf-8") as handle:
            expected = json.load(handle)
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
        for name, load in (
            ("PyYAML (YAML 1.1)", lambda: yaml.safe_load(text)),
            ("ruamel.yaml (YAML 1.2)", lambda: plain(ruamel.load(text))),
        ):
            try:
                difference = same(load(), expected)
            except Exception as error:  # a loader that cannot read the file is a difference
                difference = f"cannot read: {error}"
            if difference:
                failures += 1
                print(f"FAIL {path}: {name} differs from the JSON twin: {difference}")
            else:
                print(f"ok   {path}: {name} equals the JSON twin")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
