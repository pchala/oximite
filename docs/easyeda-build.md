# EasyEDA Pro build scripts

Scripts in `build_ee/` generate the oximite schematic and PCB in EasyEDA Pro (project `oxi_new`) through the EasyEDA Pro CLI. See `cli-for-ai.md` for the CLI itself.

## Data flow

```mermaid
flowchart LR
    NET[pcb/oximite.net] --> PN[parse_net.py]
    PN --> NJ[netlist.json]
    NJ --> GEN[gen.py]
    GEN --> BJ[build.js, generated]
    BJ --> SCH[EasyEDA schematic]
    SCH --> SYNC[sync.js]
    SYNC --> PCB[EasyEDA PCB]
    PCB --> PLACE[pcbgroup.js]
```

`gen.py` owns part values, LCSC part numbers (`BY_VALUE`, `BY_SEARCH`), the function groups (`GROUPS`) and the D1 pin map. Part choices come from `pcb/bom.md`.

## Setup

1. Start EasyEDA Pro and open project `oxi_new`.
2. Start a CLI session. Put its id in `SID` in `ee.py`. Check `EXE` and `DIR` there too.
3. Check the document ids below. Replace them in the scripts if the project changes.

| Item | Id |
|---|---|
| Schematic page | `43af0b21ea7d8816` |
| PCB document | `8a20eefaf240cbfb` |
| Personal library | `4733ce801e684980972806423543309c` |

## Scripts

| Script | Use |
|---|---|
| `ee.py` | `python ee.py script.js [timeout_s]` runs a JS file in the session. `python ee.py --build` runs `gen.py` then `build.js`. |
| `parse_net.py` | Rebuilds `netlist.json` from `pcb/oximite.net`. |
| `gen.py` | Writes `build.js` (parts, nets, groups, layout). Run it after every change to parts or nets. |
| `buildg.py [n ...]` | Builds only the listed group indices (0 to 9) with `grp_tpl.js`. Existing parts are skipped. |
| `swap.py R1 R3 ...` | Replaces parts in place from `gen.py` data, after you change an LCSC number. Keeps position and rewires labels. |
| `fixdup.js`, `clean.js` | Repair tools. `fixdup.js` removes duplicate blocks and recreates D1. `clean.js` empties the schematic. |
| `sync.js` | Runs `importChanges` into the PCB. It switches the editor to the PCB. |
| `opensch.js` | Opens the schematic page. |
| `pcbgroup.js` | Moves PCB parts into the same blocks as the schematic, spread to avoid overlap. Ignores the no-wire zone. |
| `pcbplace.js` | Older layout: mains groups above a `MAINS_ISOLATION` region, low voltage below. Not used now. |
| `pcbsave.js` | Saves the PCB. |
| `mkfp.js`, `fpren.js` | Create and edit custom footprints in the personal library. |

`build.js`, `grp_run.js` and `swap_run.js` are generated. Do not commit them.

## Typical flows

- **Redraw the whole schematic:** `python ee.py --build 900`. Run it in the background. It takes about 2 minutes.
- **Change one part:** edit `gen.py`, run `python gen.py`, then `python swap.py R4`.
- **Update the PCB:** run `ee.py sync.js`, then `ee.py pcbgroup.js 280`, then `ee.py pcbsave.js`.

## Pitfalls

- Many API calls return null or an error when the wrong document is active. Call `openDocument(<id>)` first, then wait about 1.5 s.
- `sync.js` switches the editor to the PCB. Scripts for the schematic must reopen it.
- Group rebuilds skip parts that exist. Delete a part, with its wires and net labels, before you rebuild it.
- A timed-out build leaves duplicate blocks at the same coordinates. Check for duplicate designators afterwards.
- Write JS to files. `cmd` quoting breaks inline code.
- Run long commands in the background.
- `pcb_Document.undoLastCommandGroup()` undoes one step. Its history is limited.
- Save the project before a big layout script. Original positions are not stored anywhere.

## Open issues

- The Pico Plus 2 W footprint is a Pico 2W stand-in.
- The D1 (DF06S) pad order and the C1 footprint are not checked against datasheets.
- T1 silkscreen text is missing.
- Pin 34 (GP42) on the Pico symbol is not verified.
- J15 and J16 are generic headers.
- C17 and C18 are MKP and not X2 rated.
- The BTA16 BRG variant differs from the BOM BWRG.
- There is no board outline, routing or DRC.
- The `MAINS_ISOLATION` region may not block tracks. Check it in the editor.
