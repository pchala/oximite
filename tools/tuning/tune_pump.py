# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Tune the pump PID (kp, ki, kd) through the control app MCP server.

  uv run tune_pump.py open    # open water path, follow flow 1.5 -> 3.5 -> 1.5 ml/s
  uv run tune_pump.py closed  # slightly closed path, follow pressure 5 -> 9 -> 3 bar

Method
  1. Optional coarse grid over kp/ki (kd fixed) to map the cost surface.
  2. Pattern search from the best grid point (see common.pattern_search).
Cost = RMS tracking error + 3 * overshoot above the target (so overshoot is
punished harder than undershoot). Only the settled part of each step is scored
(the first SETTLE_S of each step is ignored for RMS, but overshoot uses all of it).

Every trial is a normal logged run with comment "pump-<mode> kp=.. ki=.. kd=..",
and a line in journal_pump_<mode>.jsonl. Re-run with --grid to map more points.
ASSUMPTION: profile steps accept {time_s, flow} or {time_s, pressure}.
Check the machine is safe to run (water, pressure relief) before starting.
"""
import argparse
import math

from common import apply_settings, get_settings, journal, pattern_search, run_profile, series

STEP_S = 8.0     # seconds per target step
SETTLE_S = 3.0   # ignored at the start of each step when computing RMS

MODES = {
    "open": {"key": "flow", "targets": [1.5, 3.5, 1.5], "act": "fl", "tgt": "tfl"},
    "closed": {"key": "pressure", "targets": [5.0, 9.0, 3.0], "act": "p", "tgt": "tp"},
}
BOUNDS = {"kp": (0.01, 50.0), "ki": (0.0, 50.0), "kd": (0.0, 0.0)}  # kd stays 0: sensor data is too noisy


def make_profile(mode):
    m = MODES[mode]
    steps = [{"time_s": STEP_S, m["key"]: t} for t in m["targets"]]
    return {"name": f"tune-pump-{mode}", "steps": steps}


def score(mode, log_id):
    """Cost of one run, computed from the full-rate series. Returns (cost, details)."""
    m = MODES[mode]
    rows = series(log_id, [m["act"], m["tgt"], "step"])
    sq, n, overshoot = 0.0, 0, 0.0
    step, step_t0 = None, 0.0
    for r in rows:
        a, t, s = r.get(m["act"]), r.get(m["tgt"]), r.get("step")
        if a is None or t is None or s is None or s >= 0xFF:
            continue  # step 255 = no active step (before start / after end)
        if s != step:
            # Step boundaries come from the device step field. Log time modulo
            # STEP_S drifts because the run start and step starts are not aligned.
            step, step_t0 = s, r["t_s"]
        err = a - t
        overshoot = max(overshoot, err)
        if r["t_s"] - step_t0 >= SETTLE_S:
            sq += err * err
            n += 1
    rms = math.sqrt(sq / n) if n else 99.0
    return rms + 3.0 * overshoot, {"rms": rms, "overshoot": overshoot}


def evaluate_factory(mode):
    profile = make_profile(mode)

    def evaluate(g):
        apply_settings(pump_pid={"kp": g["kp"], "ki": g["ki"], "kd": g["kd"]})
        comment = f"pump-{mode} kp={g['kp']:.3f} ki={g['ki']:.3f} kd={g['kd']:.3f}"
        res = run_profile(profile, comment)
        cost, det = score(mode, res["id"])
        journal(f"pump_{mode}", {"gains": g, "log": res["id"], "cost": cost, **det})
        print(f"{comment} -> cost {cost:.3f} {det}")
        return cost

    return evaluate


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=MODES)
    ap.add_argument("--grid", action="store_true", help="map a coarse kp/ki grid first")
    ap.add_argument("--max-trials", type=int, default=30)
    args = ap.parse_args()

    cur = get_settings()["pump_pid"]
    start = {k: cur[k] for k in ("kp", "ki")}
    start["kd"] = 0.0
    evaluate = evaluate_factory(args.mode)

    if args.grid:
        best_cost = float("inf")
        for fkp in (0.5, 1.0, 2.0):
            for fki in (0.5, 1.0, 2.0):
                g = {"kp": start["kp"] * fkp, "ki": start["ki"] * fki, "kd": start["kd"]}
                c = evaluate(g)
                if c < best_cost:
                    best_cost, start = c, g

    best, cost = pattern_search(evaluate, start, BOUNDS, max_trials=args.max_trials)
    apply_settings(pump_pid=best)
    print(f"BEST pump_pid={best} cost={cost:.3f} (applied)")


if __name__ == "__main__":
    main()
