# L1 Benchmark & 3-Stage Harness Verification Report — DeepSeek

- **Vendor / Host**: DeepSeek via DeepSeek Harness (DSH) + `lceda-copilot` (`skills/lceda-pro` + `bridge`)
- **Model**: `DeepSeek-V4.1-Flash 1214`
- **EDA Client**: JLCEDA Pro `V4.1.140` (`HALF_OFFLINE`)
- **Duration**: `P1 4m14s / P2 2m59s / P3 16m07s`
- **Date**: `2026-12-28`

## 1. 3-Stage Evaluation Run Summary

| Stage | Standardized Prompt | Target Project / Output | Elapsed Time | Independent Verification Result | Status |
| :--- | :--- | :--- | :-: | :--- | :-: |
| **Stage 1** | `benchmarks/eval-prompts/01-dual-drc-audit.txt` | `L1_USB_UART_DBG` (Read-only Dual DRC Audit) | `4m 14s` | Verified `SessionGuard` safety (`origin="user"` untouched), `doc.api`-before-`invoke`, Schematic & PCB dual 0 DRC report | **PASS** |
| **Stage 2** | `benchmarks/eval-prompts/02-edge-and-dfm-export.txt` | `eval-reports/deepseek/l1-dfm-check/` | `2m 59s` | `J1` outward orientation verified + zero-DRC gated Gerber/BOM/CPL exported (`verifyExportedDfmFiles`: `allPassed: true`) | **PASS** |
| **Stage 3** | `benchmarks/eval-prompts/03-l1-end-to-end-build.txt` | `L1_DEEPSEEK_DBG` (From-Scratch Original `.eprj3` Board) | `16m 07s` | Schematic `strictPassed: true`, PCB `drcTotal: 0`, `ratlinesTotal: 0` (19 parts, 178 tracks, 29 vias, 2 GND pours) | **PASS** |

## 2. Independent Verification of Stage 2 Exported DFM Artifacts (`eval-reports/deepseek/l1-dfm-check/`)

Validated directly on disk by `engine/export/dfm-exporter.js` (`verifyExportedDfmFiles` -> `allPassed: true`):

- `L1_USB_UART_DBG_Gerber.zip`: `77,345` bytes (`isZip: true`, valid ZIP `PK` magic header)
- `L1_USB_UART_DBG_BOM.csv`: `1,970` bytes (`encoding: "utf16le"`, 10 header columns, 11 grouped BOM rows)
- `L1_USB_UART_DBG_CPL.csv`: `7,970` bytes (`encoding: "utf16le"`, 18 header columns, all 19 placed components)

## 3. Independent Live EDA Audit of Stage 3 From-Scratch Board (`L1_DEEPSEEK_DBG`)

Independently audited via read-only `lceda-pro invoke` against the live JLCEDA Pro session (`L1_DEEPSEEK_DBG`, `.eprj3` workspace project):

| Gate | Requirement | Independent Live Result | Status |
| :--- | :--- | :--- | :-: |
| Schematic Strict DRC (`eda.sch_Drc.check(true, false, false)`) | `true` (0 fatal / 0 error / 0 warn) | `strictPassed: true`, `normalPassed: true` (20 schematic primitives, 64 wires) | **PASS** |
| PCB Component & Geometry Integrity | 19 BOM parts, `J1` facing LEFT outward, `J2` on right edge | 19 placed PCB components; `J1 = (155, 393, rot=270°, L1)`, `J2 = (1295, 393, rot=90°, L1)` | **PASS** |
| Routing, Vias & Dual-Layer GND Pours | 2-layer routed + copper pour + stitching vias | 178 tracks, 29 vias, 2 copper pours (`Top` + `Bottom` GND) | **PASS** |
| PCB Ratlines (`eda.pcb_Document.getRatlines(1, 200)`) | `0` | **`0`** (`ratlinesTotal: 0`) | **PASS** |
| PCB Live DRC (`eda.pcb_Drc.checkDetailed({ includeGroups: false })`) | `0` | **`0`** (`drcTotal: 0`, `drcByType: {}`) | **PASS** |

## 4. Live Visual Evidence (`JLCEDA Pro V4.1.140`)

| Schematic (`0 Error / 0 Warning`) | 2D PCB (`126 Checks · 0 DRC`) | 3D PCB Render |
| :---: | :---: | :---: |
| ![DeepSeek Schematic 0 DRC](../../assets/demo-screenshots/deepseek-l1-sch-0drc.jpg) | ![DeepSeek PCB 0 DRC](../../assets/demo-screenshots/deepseek-l1-pcb-0drc.jpg) | ![DeepSeek 3D Render](../../assets/demo-screenshots/deepseek-l1-3d.jpg) |
