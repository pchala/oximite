# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Shared helpers for the oximite PID tuning scripts.

Everything goes through the control app MCP server (HTTP JSON-RPC, default
http://127.0.0.1:8765/mcp), so every trial is saved by the app as a run log
with a settings snapshot and a comment. The scripts also append one JSON line
per trial to `journal_<name>.jsonl` (settings, log id, score). A model can read
the journal plus the logs later to fit a better model between measured points.

Units: temperature C, pressure bar, flow ml/s, volume ml.
Telemetry series fields used here: t (boiler temp), tt (temp target),
p / tp (pressure / target), fl / tfl (flow / target), vol, hp (heater %), pump (%).
"""
import json
import os
import time
import urllib.request

MCP_URL = os.environ.get("OXIMITE_MCP_URL", "http://127.0.0.1:8765/mcp")
_next_id = 0


def rpc(method, params=None):
    global _next_id
    _next_id += 1
    body = json.dumps({"jsonrpc": "2.0", "id": _next_id, "method": method,
                       "params": params or {}}).encode()
    req = urllib.request.Request(MCP_URL, body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=1900) as r:
        reply = json.load(r)
    if "error" in reply:
        raise RuntimeError(reply["error"]["message"])
    return reply["result"]


def tool(name, **args):
    """Call an MCP tool and return its decoded JSON payload. Raises on tool error."""
    res = rpc("tools/call", {"name": name, "arguments": args})
    payload = json.loads(res["content"][0]["text"])
    if res.get("isError"):
        raise RuntimeError(f"{name}: {payload.get('error')}")
    return payload


def get_settings(timeout_s=30):
    """Return the device settings dict (machine, temp_pid, pump_pid). Waits until loaded."""
    end = time.time() + timeout_s
    while time.time() < end:
        st = tool("get_status")
        if st["connected"] and st.get("settings"):
            return st["settings"]
        time.sleep(1)
    raise TimeoutError("settings not loaded from the machine")


def apply_settings(**patch):
    """set_settings. The tool itself waits until the idle device reports the values."""
    res = tool("set_settings", timeout_s=120, **patch)
    if not res["applied"]:
        raise RuntimeError(f"settings not applied: {res.get('note')}")
    return res


def run_profile(profile, comment, max_wait_s=600):
    """Run a profile and return the finished run payload (id, metrics, settings).

    The `run` tool starts the profile, waits for it to end and returns the saved
    log. It fails if the machine is busy, so trials run one after another.
    """
    for attempt in range(10):
        try:
            res = tool("run", profile=profile, comment=comment, timeout_s=max_wait_s)
            break
        except RuntimeError as e:
            # The device may still be settling after the previous run.
            if "busy" not in str(e) or attempt == 9:
                raise
            time.sleep(2)
    if res.get("status") != "finished":
        tool("stop")
        raise TimeoutError(f"run did not finish: {res}")
    return res


def series(log_id, fields, from_s=None, to_s=None, max_points=2000):
    """Return the log samples as a list of dicts (key t_s plus requested fields)."""
    args = {"id": log_id, "series": True, "fields": fields, "max_points": max_points}
    if from_s is not None:
        args["from_s"] = from_s
    if to_s is not None:
        args["to_s"] = to_s
    s = tool("get_log", **args)["series"]
    return [dict(zip(s["columns"], row)) for row in s["rows"]]


def journal(name, record):
    """Append one trial record. Keep the file next to the scripts for later analysis."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"journal_{name}.jsonl")
    record = {"time": time.strftime("%Y-%m-%dT%H:%M:%S"), **record}
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(record) + "\n")


def pattern_search(evaluate, start, bounds, rel_step=0.5, min_rel_step=0.08, max_trials=40):
    """Coordinate (pattern) search over positive gains, minimising evaluate(gains).

    evaluate(dict) -> float cost. Each gain is tried up and down by `rel_step`
    (multiplicative). If no gain improves, the step halves. It stops when the
    step is below `min_rel_step` or after `max_trials` evaluations.
    Zero start values (e.g. kd=0) are lifted to the lower bound of the gain.
    Returns (best_gains, best_cost).
    """
    best = {k: max(v, bounds[k][0]) for k, v in start.items()}
    best_cost = evaluate(best)
    trials = 1
    while rel_step >= min_rel_step and trials < max_trials:
        improved = False
        for k in best:
            for factor in (1 + rel_step, 1 / (1 + rel_step)):
                cand = dict(best)
                cand[k] = min(max(best[k] * factor, bounds[k][0]), bounds[k][1])
                if cand[k] == best[k] or trials >= max_trials:
                    continue
                cost = evaluate(cand)
                trials += 1
                if cost < best_cost:
                    best, best_cost, improved = cand, cost, True
                    break
        if not improved:
            rel_step /= 2
    return best, best_cost
