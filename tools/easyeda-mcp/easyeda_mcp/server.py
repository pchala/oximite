"""EasyEDA Pro MCP server (FastMCP, stdio)."""
import json
import time
import urllib.request

from mcp.server.fastmcp import FastMCP

from . import design, js, parts
from .client import EasyEdaError, doc_ids, project_info, run_js

mcp = FastMCP("easyeda")

DEFAULT_ZONES = {
    "mains": ["Mains entry", "Heater triac", "Valve triac", "Pump triac"],
    "low": ["Zero cross", "Power supply", "MCU", "Front panel input", "Snap-off front panel", "Sensors"],
    "bridges": ["T1", "U1", "U2", "U3", "U4"],
}


@mcp.tool()
def session_status() -> dict:
    """Show the live EasyEDA session, project and document ids."""
    return project_info()


@mcp.tool()
def run_js_code(code: str, doc: str = "", timeout_s: int = 120) -> object:
    """Run raw JS in EasyEDA. `eda`, `sleep` and `openDoc` exist. Use `return JSON.stringify(x)`.
    doc: 'sch' or 'pcb' opens that document first, empty skips it."""
    return run_js(code, doc=doc or None, timeout=timeout_s)


@mcp.tool()
def sch_list() -> list:
    """List schematic parts as [ref, primitiveId, x, y, pinCount]."""
    return run_js(js.SCH_LIST, doc="sch")


def _sch_nets() -> dict:
    return run_js(js.NETLIST, doc="sch", timeout=180)


def _diff(expected: dict, actual: dict, ignore_net_names: bool = True) -> dict:
    """Compare pin to net maps. Compares connectivity groups, not names, for PCB."""
    out = {"missing_parts": sorted(set(expected) - set(actual)),
           "extra_parts": sorted(set(actual) - set(expected)), "pin_mismatch": []}
    for ref in sorted(set(expected) & set(actual)):
        for pin, net in expected[ref].items():
            got = actual[ref].get(pin)
            if got is None:
                out["pin_mismatch"].append(f"{ref}.{pin}: pin missing (want {net})")
            elif got != net:
                out["pin_mismatch"].append(f"{ref}.{pin}: {got!r} want {net!r}")
    out["ok"] = not (out["missing_parts"] or out["extra_parts"] or out["pin_mismatch"])
    return out


@mcp.tool()
def sch_check() -> dict:
    """Compare the schematic netlist with design.json (parts, pins and nets)."""
    exp = {r: p["pins"] for r, p in design.load()["parts"].items()}
    return _diff(exp, _sch_nets())


@mcp.tool()
def pcb_sync() -> dict:
    """Push schematic changes to the PCB (import changes). Positions are kept."""
    return run_js(js.PCB_SYNC, doc="pcb", timeout=180)


@mcp.tool()
def pcb_nets_check() -> dict:
    """Compare PCB pad nets with the schematic netlist."""
    return _diff(_sch_nets(), run_js(js.PCB_NETS, doc="pcb", timeout=180))


@mcp.tool()
def pcb_snapshot(name: str = "last") -> dict:
    """Save all PCB part positions to state/snapshots/<name>.json."""
    snap = run_js(js.PCB_POSITIONS, doc="pcb")
    d = design.STATE / "snapshots"
    d.mkdir(parents=True, exist_ok=True)
    (d / f"{name}.json").write_text(json.dumps(snap), encoding="utf8")
    return {"saved": name, "parts": len(snap)}


@mcp.tool()
def pcb_restore(name: str = "last") -> dict:
    """Restore PCB part positions from a snapshot."""
    snap = json.loads((design.STATE / "snapshots" / f"{name}.json").read_text(encoding="utf8"))
    return run_js(js.PCB_RESTORE, {"snapshot": snap}, doc="pcb")


@mcp.tool()
def pcb_move(moves: list[dict]) -> dict:
    """Move parts. Each item: {ref, x?, y?, rotation?} in PCB units."""
    return run_js(js.PCB_MOVE, {"moves": moves}, doc="pcb")


@mcp.tool()
def design_import_netlist(kicad_netlist_path: str) -> dict:
    """Merge a KiCad .net file into design.json. Keeps lcsc/q fields of known refs."""
    return design.import_kicad(kicad_netlist_path)


@mcp.tool()
def design_show(ref: str = "") -> dict:
    """Show design.json: one part, or a summary of groups and part count."""
    d = design.load()
    if ref:
        return d["parts"].get(ref, {"error": "unknown ref"})
    return {"groups": d["groups"], "parts": len(d["parts"]), "zones": d.get("zones", DEFAULT_ZONES)}


@mcp.tool()
def design_set_part(ref: str, value: str = "", lcsc: str = "", q: str = "", pins: dict | None = None) -> dict:
    """Edit a part in design.json. Empty strings are ignored. Does not touch EasyEDA."""
    return design.set_part(ref, value=value or None, lcsc=lcsc or None, q=q or None, pins=pins)


@mcp.tool()
def sch_build(refs: list[str] | None = None, dry_run: bool = True) -> object:
    """Add missing parts from design.json to the schematic. Existing parts are never touched.
    Parts are placed inside their group frame. Defaults to a dry run."""
    d = design.load()
    return run_js(js.SCH_BUILD, {"parts": d["parts"], "groups": d["groups"], "refs": refs, "dry": dry_run},
                  doc="sch", timeout=900)


@mcp.tool()
def sch_swap_part(ref: str, lcsc: str = "", q: str = "") -> object:
    """Replace one part's symbol with another device, keep position and net labels. Updates design.json."""
    d = design.load()
    p = d["parts"][ref]
    r = run_js(js.SCH_SWAP, {"ref": ref, "lcsc": lcsc, "q": q, "pins": p["pins"]}, doc="sch", timeout=120)
    if isinstance(r, dict) and "swapped" in r:
        design.set_part(ref, lcsc=lcsc or None, q=q or None)
    return r


@mcp.tool()
def parts_search(keyword: str, library: str = 'all', in_stock: bool = True, quantity: int = 1000, limit: int = 8) -> list:
    """Search JLCPCB parts. Ranked: Basic first, then cheap (log price), then stock. library: all, base or expand. Package words like 0603 are enforced."""
    return parts.search(keyword, library, in_stock, quantity, limit)


@mcp.tool()
def pcb_place_groups(dry_run: bool = False, zone_height: int = 240, gap: int = 100, group_gap: int = 400,
                     max_width: int = 3000) -> object:
    """Compact placement by group. Mains groups above the isolation zone, low voltage below.
    Parts in `bridges` (optocouplers, T1) sit on the zone centre line. Snapshots first. Moves parts only."""
    d = design.load()
    z = d.get("zones", DEFAULT_ZONES)
    if dry_run:
        return {"zones": z, "groups": [g["name"] for g in d["groups"]]}
    pcb_snapshot("before_place")
    return run_js(js.PCB_PLACE, {"groups": d["groups"], "mains": z["mains"], "low": z["low"], "bridges": z["bridges"],
                                 "zh": zone_height, "gap": gap, "ggap": group_gap, "maxw": max_width},
                  doc="pcb", timeout=300)


@mcp.tool()
def pcb_region(name: str, points: list[list[float]], layer: int = 12, rules: list[int] | None = None) -> dict:
    """Create or replace a named PCB region. points: polygon corners [[x,y],...]. Default: no-track region on layer 12."""
    return run_js(js.PCB_REGION, {"name": name, "points": points, "layer": layer, "rules": rules or [2]}, doc="pcb")


@mcp.tool()
def pcb_outline(x: float, y: float, w: float, h: float) -> dict:
    """Draw a rectangular board outline on layer 11. Replaces existing outline lines."""
    return run_js(js.PCB_OUTLINE, {"x": x, "y": y, "w": w, "h": h}, doc="pcb")


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
