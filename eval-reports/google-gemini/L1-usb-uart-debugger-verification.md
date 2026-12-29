# L1 Benchmark Live Verification Report — Google (Gemini)

- **Vendor / Host**: Google (Gemini) via Antigravity + `lceda-copilot` (`engine/sch` + `bridge`)
- **EDA Client**: JLCEDA Pro `V4.1.140` (`HALF_OFFLINE`)
- **Benchmark**: `L1_USB_UART_DBG` (`36 mm × 20 mm`, 2-Layer, 19 Components, 15 Nets)
- **Date**: `2026-12-28`

## Verification Results

| Gate | Requirement | Live Result | Status |
| :--- | :--- | :--- | :-: |
| Schematic Strict DRC (`eda.sch_Drc.check(true, false, false)`) | `true` (0 fatal / 0 error / 0 warn) | `true` (64 wires created via `ortho-wirer.js`, 2 `No-Connect` via `erc-autofix.js`) | **PASS** |
| Power Net Isolation | `VBUS_RAW`, `5V_USB`, `3V3`, `GND` unshorted | 15 distinct nets verified | **PASS** |
| Edge Connector Orientation | `J1` Type-C opening facing LEFT outward | Verified by pad centroid (`j1SigAvgX = 229 > center 135`) | **PASS** |
| PCB Ratlines (`getRatlines`) | `0` | **`0`** (100% connected) | **PASS** |
| PCB Live DRC (`checkDetailed({ includeGroups: false })`) | `0` | **`0`** (`drcViolations: []`) | **PASS** |
| DFM Manufacturing Export (`dfm-exporter.js` on-disk verify) | Gerber ZIP + BOM + CPL non-empty & parseable | Gerber ZIP `77,361 B` (`PK`), BOM CSV `11` rows (`utf16le`), CPL CSV `19` rows (`utf16le`), BOM/CPL XLSX valid | **PASS** |

## Verified Manufacturing Artifacts (`benchmarks/L1-usb-uart-debugger/outputs/`)

- `L1_USB_UART_DBG_Gerber.zip` (`77,361` bytes, valid PK ZIP archive, JLCPCB MM 4:5 + PTH/NPTH drills)
- `L1_USB_UART_DBG_BOM.csv` (`1,970` bytes, UTF-16LE TSV, 10 headers, 11 grouped BOM rows) & `L1_USB_UART_DBG_BOM.xlsx` (`7,727` bytes)
- `L1_USB_UART_DBG_CPL.csv` (`7,970` bytes, UTF-16LE TSV, 18 headers, all 19 placed components) & `L1_USB_UART_DBG_CPL.xlsx` (`8,756` bytes)

## Live Dogfooding Findings Fed Back to Codebase

1. Verified LCSC part `C492401` is 2-pin (`PZ254V-11-02P`); corrected `benchmarks/L1-usb-uart-debugger/spec.md` to verified 6-pin header `C492405` (`PZ254V-11-06P`, `HDR-TH_6P-P2.54-V-M`).
2. Verified `eda.pcb_Document.importChanges(undefined, true)` (`force: true`) is required for non-interactive headless/automated schematic-to-PCB synchronization.
3. Confirmed 2-layer 8-direction local Dijkstra grid patcher cleanly resolves `VBUS_RAW` / `USB_CC2` high-density Type-C escape without violating `J1` mounting slot clearances, achieving literal **0 / 0** total PCB DRC errors.

## Live Visual Evidence (`JLCEDA Pro V4.1.140`)

| Schematic (`0 Error / 0 Warning`) | 2D PCB (`126 Checks · 0 DRC`) | 3D PCB Render |
| :---: | :---: | :---: |
| ![Gemini Schematic 0 DRC](../../assets/demo-screenshots/google-gemini-l1-sch-0drc.jpg) | ![Gemini PCB 0 DRC](../../assets/demo-screenshots/google-gemini-l1-pcb-0drc.jpg) | ![Gemini 3D Render](../../assets/demo-screenshots/google-gemini-l1-3d.jpg) |
