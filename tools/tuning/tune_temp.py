# /// script
# requires-python = ">=3.10"
# dependencies = []
# ///
"""Tune the temperature PID (kp, ki, kd) through the control app MCP server.

  uv run tune_temp.py idle   # hold the target with no flow, no oscillation
  uv run tune_temp.py flow   # pour 50 ml at 3 ml/s, then measure recovery

Feed forward is set to 0 first so only the PID acts (machine.feed_forward_percents).
The previous value is restored at the end. Start the machine at a stable
temperature near brew_temp before running (idle mode needs a settled start).

Cost
  idle: boiler RMS error over the last half of the run + 2 * peak-to-peak
        of the boiler temperature in that half (oscillation).
  flow: drop below target + recovery time (s, to within RECOVER_BAND_C)
        + 2 * boiler sd during pumping.
Every trial is a logged run, with a line in journal_temp_<mode>.jsonl.

ASSUMPTIONS
  - A step {time_s: N} with no flow/pressure target holds the heater without pumping.
  - feed_forward_percents is a single number field in machine settings.
"""
import argparse
import math

from common import apply_settings, get_settings, journal, pattern_search, run_profile, series

HOLD_S = 120.0
POUR_ML = 50.0
POUR_FLOW = 3.0
RECOVER_WINDOW_S = 90.0
RECOVER_BAND_C = 0.5
BOUNDS = {"kp": (0.1, 100.0), "ki": (0.0, 10.0), "kd": (0.0, 500.0)}


def profile(mode):
    if mode == "idle":
        return {"name": "tune-temp-idle", "steps": [{"time_s": HOLD_S}]}
    return {"name": "tune-temp-flow", "steps": [
        {"flow": POUR_FLOW, "volume": POUR_ML},
        {"time_s": RECOVER_WINDOW_S},
    ]}


def sd(xs):
    m = sum(xs) / len(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / len(xs))


def score(mode, log_id):
    rows = [r for r in series(log_id, ["t", "tt", "vol"]) if r.get("t") is not None]
    if not rows:
        return 1e3, {}
    if mode == "idle":
        half = rows[len(rows) // 2:]
        errs = [r["t"] - r["tt"] for r in half]
        rms = math.sqrt(sum(e * e for e in errs) / len(errs))
        p2p = max(r["t"] for r in half) - min(r["t"] for r in half)
        return rms + 2 * p2p, {"rms": rms, "peak_to_peak": p2p}
    # flow mode: the pour ends when volume reaches POUR_ML
    pour_end = next((r["t_s"] for r in rows if r["vol"] >= POUR_ML), rows[-1]["t_s"])
    pour = [r for r in rows if r["t_s"] <= pour_end]
    target = rows[0]["tt"]
    low = min(pour + [r for r in rows if r["t_s"] > pour_end], key=lambda r: r["t"])
    drop = max(0.0, target - low["t"])
    after = [r for r in rows if r["t_s"] >= low["t_s"] and abs(r["t"] - target) <= RECOVER_BAND_C]
    recovery = (after[0]["t_s"] - low["t_s"]) if after else RECOVER_WINDOW_S
    pour_sd = sd([r["t"] for r in pour])
    return drop + recovery + 2 * pour_sd, {
        "drop_c": drop, "recovery_s": recovery, "pour_sd": pour_sd}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["idle", "flow"])
    ap.add_argument("--max-trials", type=int, default=25)
    args = ap.parse_args()

    st = get_settings()
    start = {k: st["temp_pid"][k] for k in ("kp", "ki", "kd")}
    old_ff = st["machine"]["feed_forward_percents"]
    apply_settings(machine={"feed_forward_percents": 0})
    prof = profile(args.mode)

    def evaluate(g):
        apply_settings(temp_pid=g)
        comment = f"temp-{args.mode} ff=0 kp={g['kp']:.3f} ki={g['ki']:.4f} kd={g['kd']:.3f}"
        res = run_profile(prof, comment)
        cost, det = score(args.mode, res["id"])
        journal(f"temp_{args.mode}", {"gains": g, "ff": 0, "log": res["id"], "cost": cost, **det})
        print(f"{comment} -> cost {cost:.3f} {det}")
        return cost

    try:
        best, cost = pattern_search(evaluate, start, BOUNDS, max_trials=args.max_trials)
        apply_settings(temp_pid=best)
        print(f"BEST temp_pid={best} cost={cost:.3f} (applied)")
    finally:
        # Always restore feed forward, even after an error.
        apply_settings(machine={"feed_forward_percents": old_ff})


if __name__ == "__main__":
    main()
