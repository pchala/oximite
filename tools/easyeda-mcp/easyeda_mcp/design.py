"""design.json: single source of truth for parts, nets and groups."""
import json
import os
import re
from pathlib import Path

STATE = Path(os.environ.get("EASYEDA_MCP_STATE", Path(__file__).resolve().parent.parent / "state"))
DESIGN = STATE / "design.json"


def load() -> dict:
    if not DESIGN.exists():
        return {"groups": [], "parts": {}}
    return json.loads(DESIGN.read_text(encoding="utf8"))


def save(d: dict) -> None:
    STATE.mkdir(parents=True, exist_ok=True)
    DESIGN.write_text(json.dumps(d, indent=1, ensure_ascii=False), encoding="utf8")


def _tokens(s: str):
    return re.findall(r'\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+', s)


def _parse(tokens):
    pos = 0

    def node():
        nonlocal pos
        pos += 1
        out = []
        while tokens[pos] != ")":
            if tokens[pos] == "(":
                out.append(node())
            else:
                t = tokens[pos]
                out.append(t[1:-1] if t.startswith('"') else t)
                pos += 1
        pos += 1
        return out

    return node()


def _sub(n, name):
    return [c for c in n if isinstance(c, list) and c and c[0] == name]


def import_kicad(path: str) -> dict:
    """Merge a KiCad netlist into design.json. Keeps lcsc, q and group data of known refs."""
    tree = _parse(_tokens(Path(path).read_text(encoding="utf8")))
    d = load()
    old = d["parts"]
    parts = {}
    for c in _sub(_sub(tree, "components")[0], "comp"):
        ref = _sub(c, "ref")[0][1]
        keep = old.get(ref, {})
        parts[ref] = {**keep, "value": _sub(c, "value")[0][1], "footprint": _sub(c, "footprint")[0][1],
                      "pins": {}}
    for n in _sub(_sub(tree, "nets")[0], "net"):
        name = _sub(n, "name")[0][1]
        if name.startswith("unconnected"):
            continue
        short = name.split("/")[-1] if name.startswith("/") else name
        for nd in _sub(n, "node"):
            parts[_sub(nd, "ref")[0][1]]["pins"][_sub(nd, "pin")[0][1]] = short
    d["parts"] = parts
    save(d)
    return {"parts": len(parts), "added": sorted(set(parts) - set(old)), "removed": sorted(set(old) - set(parts))}


def set_part(ref: str, **fields) -> dict:
    d = load()
    if ref not in d["parts"]:
        raise KeyError(f"{ref} is not in design.json")
    for k, v in fields.items():
        if v is None:
            continue
        d["parts"][ref][k] = v
    save(d)
    return d["parts"][ref]


def migrate_build_js(build_js: str, groups: list) -> dict:
    """One-time import of the parts table that gen.py wrote into build.js."""
    src = Path(build_js).read_text(encoding="utf8")
    parts = json.loads(re.match(r"\s*const parts = (.*?);\n", src).group(1))
    d = {"groups": groups, "parts": {}}
    for p in parts:
        e = {"value": p["value"], "pins": p["pins"]}
        for k in ("lcsc", "q"):
            if k in p:
                e[k] = p[k]
        d["parts"][p["ref"]] = e
    save(d)
    return {"parts": len(d["parts"]), "groups": len(groups)}
