# EasyEDA Pro MCP toolset design

## Goal

Replace the loose `build_ee/*.js` and `ee.py` scripts with one MCP server. An agent then calls typed tools and does not write JS, quote shell strings or track document ids.

## Architecture

```mermaid
flowchart LR
    A[Agent] -->|MCP stdio| S[easyeda-mcp server]
    S -->|easyeda-pro invoke --code-file| E[EasyEDA Pro session]
    S --> C[(Design store: design.json)]
```

- The server is a small Python or TypeScript program. It talks to EasyEDA only through `easyeda-pro invoke`.
- Each tool fills a JS template, runs it, and returns compact JSON.
- The server finds the session id, the schematic page id and the PCB id by itself. It reopens the right document before each call and waits for it to load.
- `design.json` is the single source of truth for parts, nets and groups. It replaces `netlist.json` plus the tables inside `gen.py`.

## Tools

| Tool | Purpose |
|---|---|
| `session_status` | Find the session, project and document ids. Report which document is active. |
| `run_js` | Escape hatch. Run a JS snippet in a chosen document and return the result. |
| `parts_search` | Search JLCPCB parts. Rank Basic, in-stock, cheap parts first. Return LCSC id, package, stock and price. |
| `design_import_netlist` | Load a KiCad `.net` file into `design.json`. |
| `design_set_part` | Set the LCSC id, value or footprint of a reference designator. |
| `sch_build` | Draw the schematic from `design.json`. Support `groups` to limit scope and `mode=missing\|rebuild`. |
| `sch_swap_part` | Replace one part in place. Keep position and rewire its net labels. |
| `sch_list` | List parts with position, rotation and nets. Flag duplicates and overlaps. |
| `sch_check` | Report duplicate designators, floating pins, stale labels and nets that differ from `design.json`. |
| `pcb_sync` | Push schematic changes to the PCB. Return added, removed and changed parts. |
| `pcb_place_groups` | Place parts in blocks that follow the schematic groups. Options: `layout=schematic\|rows`, `spacing`. |
| `pcb_move` | Move or rotate parts by reference designator. |
| `pcb_snapshot` / `pcb_restore` | Save and restore all part positions. This fixes the lack of undo. |
| `pcb_outline` | Create a board outline from a rectangle or polygon. |
| `pcb_region` | Create keep-out or no-wire regions. |
| `pcb_route_check` | Run DRC and return violations as a list. |
| `pcb_nets_check` | Compare PCB pad nets to `design.json`. Report mismatches, such as the D1 pin order. |
| `lib_footprint_edit` | Create or edit a footprint in the personal library from a pad table. |
| `export_bom` | Write `pcb/bom.md` from `design.json` and the live stock data. |
| `export_gerber` | Export Gerber, BOM and pick-and-place files for JLCPCB. |
| `screenshot` | Return an image of the schematic or PCB for visual review. |

## Design rules

- Every write tool is idempotent. Running it twice gives the same result.
- Every write tool takes `dry_run`. It returns the planned changes and touches nothing.
- Long tools run in chunks and return progress. This avoids the timeouts that left duplicate blocks.
- Every write tool checks the part count and the duplicate designators afterwards, and fails loudly.
- Outputs stay small. A tool returns a summary and the problems, and does not dump every primitive.
- Tools take designators and net names. They never take primitive ids.
- Safety work stays visible. `pcb_nets_check` and `sch_check` run after each build and report mismatches in mains nets first.

## Build order

1. `session_status`, `run_js`, `sch_list`, `sch_check`. These replace `ee.py` and `chk*.js`.
2. `design.json`, `design_import_netlist`, `sch_build`, `sch_swap_part`. These replace `gen.py`, `buildg.py` and `swap.py`.
3. `pcb_sync`, `pcb_place_groups`, `pcb_snapshot`, `pcb_restore`, `pcb_nets_check`.
4. `parts_search`, `export_bom`.
5. Outline, regions, DRC, footprint editing, Gerber export, screenshots.

## Open questions

- Is the EasyEDA API able to run DRC and export Gerber? Check this first, because it decides the scope of step 5.
- Should the server live in this repository (`tools/easyeda-mcp/`) or in its own?
- Should `design.json` stay in sync with the KiCad netlist, or replace it?
