# Firmware complexity and refactoring proposals

Status: proposal. No code changed.

## Method

Tool: `cargo clippy` lints `cognitive_complexity` and `too_many_lines`. Thresholds were set low (complexity 8, lines 50) in a temporary `firmware/clippy.toml`. The default threshold (25) flags only one function.

Reproduce:

```powershell
Set-Location firmware
# create clippy.toml with: cognitive-complexity-threshold = 8, too-many-lines-threshold = 50
cargo clippy --offline -- -W clippy::cognitive_complexity -W clippy::too_many_lines
```

Limits: the lint scores branching only. It does not measure async state or timing risk.

## Results

| Rank | Function | Complexity | Lines |
|---|---|---|---|
| 1 | `wifi_task::wifi_init_task` | 26 | 101 |
| 2 | `storage_task::storage_task` | 20 | 46 |
| 3 | `diag_task::tcp_telemetry_task` | 19 | 58 |
| 4 | `controller::Controller::tick` | 16 | 95 |
| 5 | `storage_task::load_all` | 16 | 40 |
| 6 | `http_task` (line 47) | 14 | 75 |
| 6 | `wifi_task::monitor_session` | 14 | 40 |
| 8 | `machine.rs` (line 463 and line 534) | 11 | 88 |
| 9 | `http_task` (line 129) | 10 | n/a |
| 10 | `button_task` (line 9) | 9 | n/a |

## Proposals

### 1. `wifi_init_task` (26)

Problem: one task does hardware bring-up, stack setup, AP mode, and the client join loop. Five nesting levels.

Proposal:
- Split into `bring_up_radio()`, `start_network_stack()`, `run_ap_mode()`, and `run_client_mode()`.
- Move one join attempt into `try_join(control, stack, wifi) -> JoinOutcome`. `JoinOutcome` has the values `Connected`, `JoinFailed`, and `NoIp`.
- Keep the backoff and rejoin policy in the loop. Log by matching on `JoinOutcome`.
- Replace the two `unsafe` slice casts with one `unsafe fn load_radio_blobs()` that has a `// SAFETY:` comment. This also fits the blob presence check in [firmware review](firmware-review.md).

Result: each function has about 5 branches. The join logic is easy to read and to test with a fake outcome.

Risk: the safe-boot AP path (REQ-12) lives here. Keep the AP branch behavior identical. Test on hardware.

### 2. `storage_task` (20)

Problem: dirty-mask checks, saves, and error handling share one loop. The profile loop nests three levels.

Proposal:
- Add a pure function `plan_saves(mask) -> heapless::Vec<SaveItem, N>` in a pure module. `SaveItem` is an enum: `Machine`, `TempPid`, `PumpPid`, `Wifi`, `Profile(slot)`. Host tests can cover it.
- The task only runs `for item in plan { ok &= save_item(...).await }`.
- Move the profile `Some` and `None` match into `save_profile_slot()`.
- Keep the wait-for-idle rule (`!is_busy()`) in the task. Review finding B2 says to re-check idle before each write. Do this in `save_item` after the split.

### 3. `tcp_telemetry_task` (19)

Problem: socket setup, accept, the event loop, and close logic are all inline.

Proposal:
- Add `serve_connection(socket, telemetry_rx, stack) -> CloseReason`. `CloseReason` has the values `PeerClosed`, `WriteFailed`, and `NetworkDown`.
- The outer task only accepts, calls `serve_connection`, then aborts or closes by reason.
- Move `Either3` arm bodies into small helpers, for example `send_tick()`.

### 4. `Controller::tick` (16)

Problem: this function holds the AC filter, settings handling, pump control, heater control, and telemetry. It is the most safety-relevant function. The safety fixes in [firmware review](firmware-review.md) (over-temperature, heater time limit, sensor faults) would add more branches here.

Proposal (pure `no_std` module, host-testable):
- `update_ac_period(&mut self, raw_us)`.
- `apply_settings_and_intent(&mut self, input)`.
- `pump_output(&mut self, input) -> PumpResult { duty, flow_controlled }`.
- `heater_fire(&mut self, input, effective_target) -> bool`.
- `build_telemetry(...)`.
- Add a separate `SafetyGuard::check(input) -> SafetyVerdict` that runs before the heater step and can force the heater duty to 0.

Rules:
- Do not change the order of operations or the 10-tick heater divider. See [Firmware design](firmware.md) section 4.
- First add host tests that record the current outputs for a fixed input sequence (golden test). Refactor only after they pass. The closed-loop sim in `host-tests` can supply the sequence.
- Check that `tick` stays free of `embassy-*` and `defmt`.

### 5. `load_all` (16)

Problem: four near-identical `if let Some` blocks.

Proposal: add a small helper or macro, `load_into(&mut settings.machine, FLASH_KEY_MACHINE)`, that returns whether it loaded. Fold with `loaded_any |= ...`. Reduces complexity to about 6.

### 6. `monitor_session` (14) and `http_task` (14)

- `monitor_session`: move the probe step into `probe_gateway_once(...) -> ProbeVerdict` (`Ok`, `Unreachable`, `Skip`). The loop breaks on `Unreachable` only.
- `http_task`: split request read, route dispatch, and response write into separate functions. The pure `http_codec.rs` already holds the parsing. Move more dispatch decisions there.

### 7. `machine.rs` (11, 88 lines)

Break the long state transition function into one handler per state group, for example `on_idle`, `on_brewing`, `on_steaming`. A table of `(state, command) -> action` is also an option. Keep the existing tests as the safety net (they cover state transitions and deferred persistence).

## Order of work

1. `Controller::tick` golden test, then split. Highest value, because safety fixes will land here.
2. `storage_task` with `plan_saves`. Small and pure.
3. `wifi_init_task` split. Needs hardware test for AP safe-boot.
4. `tcp_telemetry_task`, `load_all`, `monitor_session`, `http_task`.
5. `machine.rs` split.

## Validation for every step

Run all steps in [AGENTS.md](../AGENTS.md) for `proto`, `host-tests`, and `firmware`. Hardware-in-the-loop checks are not possible without a connected Pico Plus 2 W. Say so in the change report.
