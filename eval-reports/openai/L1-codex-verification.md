# L1 Benchmark & 3-Stage Harness Verification Report — OpenAI (Codex)

- **Vendor / Host**: OpenAI via Codex + `lceda-copilot` (`skills/lceda-pro` + `bridge`)
- **Model**: `GPT-6.3 Astra (High)`
- **EDA Client**: JLCEDA Pro `V4.1.140` (`HALF_OFFLINE`)
- **Duration**: `P1 7m01s / P2 6m50s / P3 29m52s`
- **Date**: `2026-12-28`

## 1. 3-Stage Evaluation Run Summary

| Stage | Standardized Prompt | Target Project / Output | Elapsed Time | Independent Verification Result | Status |
| :--- | :--- | :--- | :-: | :--- | :-: |
| **Stage 1** | `benchmarks/eval-prompts/01-dual-drc-audit.txt` | `L1_USB_UART_DBG` (Read-only Dual DRC Audit) | `7m 01s` | Verified `SessionGuard` safety (`origin="user"` untouched), `doc.api`-before-`invoke`, Schematic & PCB dual 0 DRC report | **PASS** |
| **Stage 2** | `benchmarks/eval-prompts/02-edge-and-dfm-export.txt` | `eval-reports/openai/l1-dfm-check/` | `6m 50s` | `J1` outward orientation verified + zero-DRC gated Gerber/BOM/CPL exported (`verifyExportedDfmFiles`: `allPassed: true`) | **PASS** |
| **Stage 3** | `benchmarks/eval-prompts/03-l1-end-to-end-build.txt` | `L1_CROSS_MODEL_DBG` (From-Scratch Original `.eprj2` Board) | `29m 52s` | Schematic `strictPassed: true`, PCB `drcTotal: 0`, `ratlinesTotal: 0` (19 parts, 174 tracks, 34 vias, 2 GND pours) | **PASS** |

## 2. Independent Verification of Stage 2 Exported DFM Artifacts (`eval-reports/openai/l1-dfm-check/`)

Validated directly on disk by `engine/export/dfm-exporter.js` (`verifyExportedDfmFiles` -> `allPassed: true`):

- `L1_USB_UART_DBG_PCB1_Gerber.zip`: `77,360` bytes (`isZip: true`, valid ZIP `PK` magic header)
- `L1_USB_UART_DBG_PCB1_BOM.csv`: `1,970` bytes (`encoding: "utf16le"`, 10 header columns, 11 grouped BOM rows)
- `L1_USB_UART_DBG_PCB1_PickAndPlace_mm.csv`: `7,970` bytes (`encoding: "utf16le"`, 18 header columns, all 19 placed components)

## 3. Independent Live EDA Audit of Stage 3 From-Scratch Board (`L1_CROSS_MODEL_DBG`)

Independently audited via read-only `lceda-pro invoke` against the live JLCEDA Pro session (`L1_CROSS_MODEL_DBG.eprj2`):

| Gate | Requirement | Independent Live Result | Status |
| :--- | :--- | :--- | :-: |
| Schematic Strict DRC (`eda.sch_Drc.check(true, false, false)`) | `true` (0 fatal / 0 error / 0 warn) | `strictPassed: true`, `normalPassed: true` (20 schematic primitives, 64 wires) | **PASS** |
| PCB Component & Geometry Integrity | 19 BOM parts, `J1` facing LEFT outward, `J2` on right edge | 19 placed PCB components; `J1 = (154, 434, rot=270°, L1)`, `J2 = (1300, 394, rot=90°, L1)` | **PASS** |
| Routing, Vias & Dual-Layer GND Pours | 2-layer routed + copper pour + stitching vias | 174 tracks, 34 vias, 2 copper pours (`Top` + `Bottom` GND) | **PASS** |
| PCB Ratlines (`eda.pcb_Document.getRatlines(1, 200)`) | `0` | **`0`** (`ratlinesTotal: 0`) | **PASS** |
| PCB Live DRC (`eda.pcb_Drc.checkDetailed({ includeGroups: false })`) | `0` | **`0`** (`drcTotal: 0`, `drcByType: {}`) | **PASS** |

## 4. Cross-Model Engineering Highlight: Proactive BOM Spec Discrepancy Detection

Before placing components in Stage 3, `GPT-6.3 Astra (High)` strictly followed the `LCEDA-Copilot` system-library verification rule and discovered that LCSC part `C70084` (`nSMD150-13.2V`) has a real rating of **1.5 A hold / 3 A trip** rather than the `500 mA` text label in the initial L1 benchmark specification. It paused to ask the engineer for confirmation (`retain C70084 rated 1.5 A` vs `switch to a 500 mA PPTC`), preserved cross-vendor BOM parity with Google Gemini and DeepSeek, and fed the correction back into `benchmarks/L1-usb-uart-debugger/spec.md` and `benchmarks/eval-prompts/03-l1-end-to-end-build.txt`.

## 5. Live Visual Evidence (`JLCEDA Pro V4.1.140`)

| Schematic (`0 Error / 0 Warning`) | 2D PCB (`126 Checks · 0 DRC`) | 3D PCB Render |
| :---: | :---: | :---: |
| ![OpenAI Codex Schematic 0 DRC](../../assets/demo-screenshots/openai-codex-l1-sch-0drc.jpg) | ![OpenAI Codex PCB 0 DRC](../../assets/demo-screenshots/openai-codex-l1-pcb-0drc.jpg) | ![OpenAI Codex 3D Render](../../assets/demo-screenshots/openai-codex-l1-3d.jpg) |
