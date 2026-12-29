<p align="center">
  <img src="./assets/logo.svg" alt="LCEDA-Copilot Logo" width="560" />
</p>

<p align="center">
  <a href="./README.md">中文文档</a> ·
  <strong>English</strong> ·
  <a href="https://www.bilibili.com/video/BV19g2TzrEi9/">3-Min Demo Video (Bilibili)</a> ·
  <a href="./eval-reports/summary-matrix.md">Multi-Vendor Eval Matrix</a> ·
  <a href="./docs/demo-video-storyboard.md">Storyboard & Script</a>
</p>

# LCEDA-Copilot

> **Cross-Model AI Agent Skill Pack, Stdio MCP Bridge, and Closed-Loop Dual 0-DRC Automation Engine for JLCEDA Pro (EasyEDA Pro V4.1.140+)**

## Overview

`LCEDA-Copilot` closes the end-to-end hardware engineering loop from **natural-language / Markdown specifications** to **multi-sheet schematics (0 ERC/DRC warnings)**, **multi-layer constraint-driven PCB layout & routing (0 ratlines / 0 spacing or diff-pair DRC errors)**, and **verified manufacturing outputs (Gerber ZIP / BOM / Pick-and-Place CPL)**.

Designed for cross-host and cross-vendor compatibility out of the box:
- **Google (Gemini)** via native Antigravity MCP + Progressive Skill loading
- **OpenAI (ChatGPT / GPT-4o / GPT-4.1)** via built-in OpenAI Function-Calling runner & Codex / Cursor MCP
- **DeepSeek (DeepSeek-V3 `deepseek-chat` / R1 `deepseek-reasoner`)** via built-in OpenAI-compatible runner & MCP bridge

## Core Architecture

- **`bridge/`** — Cross-platform JLCEDA Pro `stdio` MCP bridge & Node.js CLI runner
  - Strips Windows Electron non-JSON preamble stdout automatically;
  - Normalizes dotted MCP tool names into strict `^[a-zA-Z0-9_-]+$` identifiers (`help`, `discover`, `call`);
  - Built-in `SessionGuard` middleware blocks accidental closure of `origin: "user"` GUI windows and normalizes Windows paths to forward slashes.
- **`skills/lceda-pro/`** — Progressive context-disclosure engineering skill & workspace safety guardrails
  - `SKILL.md` + 4 domain manuals (`api-discovery.md`, `schematic-rules.md`, `pcb-4layer-rules.md`, `drc-closure-guide.md`) + `rules/AGENTS.md`.
- **`adapters/`** — Multi-host one-click installers & cross-vendor evaluation harness
  - `install-antigravity.js` & `install-cursor-codex.js`;
  - `openai-compatible-agent.js` (zero-dependency OpenAI / DeepSeek runner with `--max-turns`, DeepSeek-R1 `reasoning_content` preservation, `apiDocFirstCompliant` auditing, and auto JSON + Markdown reports);
  - `eval-matrix-generator.js` (aggregates archived reports into [`eval-reports/summary-matrix.md`](./eval-reports/summary-matrix.md) with zero fabricated data).
- **`engine/sch/`** — Schematic automation & strict ERC zeroing engine (`part-search.js`, `ortho-wirer.js`, `erc-autofix.js`).
- **`engine/pcb/`** — Multi-layer PCB layout, routing calibration & DRC closure engine (`outline-and-stackup.js`, `edge-orientation-check.js`, `autoroute-4layer.js` with V4.1.140 `L2↔L16` swap fix, `grid-dijkstra-patcher.js`, `pour-and-stitch.js`).
- **`engine/export/`** — Zero-DRC gated Gerber / BOM / CPL exporter with UTF-16LE TSV & ZIP `PK` on-disk verifier (`dfm-exporter.js`).
- **`benchmarks/`** — 100% original 3-tier hardware benchmark suite (`L1-usb-uart-debugger`, `L2-esp32s3-iot-node`, `L3-ros2-robot-controller`) plus unified cross-model prompts under `benchmarks/eval-prompts/`.

## Live End-to-End Verification Showcase (`L1_USB_UART_DBG`)

| Verification Gate | Live Result | Evidence |
| :--- | :--- | :--- |
| Schematic Strict ERC / DRC | **`strictPassed: true`** (0 Fatal / 0 Error / 0 Warning) | [Verification Report](./eval-reports/google-gemini/L1-usb-uart-debugger-verification.md) |
| PCB DRC & Ratlines | **0 violations / 0 ratlines** (19 parts, 15 nets, 2-layer) | [L1 Spec](./benchmarks/L1-usb-uart-debugger/spec.md) |
| Gerber Archive | `77,361 B`, valid ZIP `PK` header | [`L1_USB_UART_DBG_Gerber.zip`](./benchmarks/L1-usb-uart-debugger/outputs/L1_USB_UART_DBG_Gerber.zip) |
| BOM Table | `1,970 B` (UTF-16LE TSV, 10 cols × 11 rows) + `.xlsx` | [`L1_USB_UART_DBG_BOM.csv`](./benchmarks/L1-usb-uart-debugger/outputs/L1_USB_UART_DBG_BOM.csv) |
| Pick-and-Place CPL | `7,970 B` (UTF-16LE TSV, 18 cols × 19 parts) + `.xlsx` | [`L1_USB_UART_DBG_CPL.csv`](./benchmarks/L1-usb-uart-debugger/outputs/L1_USB_UART_DBG_CPL.csv) |

### Cross-Vendor Visual Showcase (Google Gemini · OpenAI Codex · DeepSeek — All Dual 0-DRC)

> All 9 live captures below were produced directly inside JLCEDA Pro `V4.1.140` on the 100% original `36 mm × 20 mm` L1 benchmark. Every vendor independently achieved **Schematic 0 Fatal / 0 Error / 0 Warning**, **PCB 126-rule 0 DRC / 0 Ratlines**, and **100% outward-facing USB-C**:

| Vendor / Board | Schematic (`0 Error / 0 Warning`) | 2D PCB (`126 Checks · 0 DRC`) | 3D Render |
| :--- | :---: | :---: | :---: |
| **Google (Gemini)**<br/>`L1_USB_UART_DBG`<br/>[Report](./eval-reports/google-gemini/L1-usb-uart-debugger-verification.md) | ![Gemini Schematic 0 DRC](./assets/demo-screenshots/google-gemini-l1-sch-0drc.jpg) | ![Gemini PCB 0 DRC](./assets/demo-screenshots/google-gemini-l1-pcb-0drc.jpg) | ![Gemini 3D](./assets/demo-screenshots/google-gemini-l1-3d.jpg) |
| **OpenAI (Codex)**<br/>`GPT-6.3 Astra (High)`<br/>`L1_CROSS_MODEL_DBG`<br/>[Report](./eval-reports/openai/L1-codex-verification.md) | ![OpenAI Codex Schematic 0 DRC](./assets/demo-screenshots/openai-codex-l1-sch-0drc.jpg) | ![OpenAI Codex PCB 0 DRC](./assets/demo-screenshots/openai-codex-l1-pcb-0drc.jpg) | ![OpenAI Codex 3D](./assets/demo-screenshots/openai-codex-l1-3d.jpg) |
| **DeepSeek (DSH)**<br/>`DeepSeek-V4.1-Flash 1214`<br/>`L1_DEEPSEEK_DBG`<br/>[Report](./eval-reports/deepseek/L1-deepseek-harness-verification.md) | ![DeepSeek Schematic 0 DRC](./assets/demo-screenshots/deepseek-l1-sch-0drc.jpg) | ![DeepSeek PCB 0 DRC](./assets/demo-screenshots/deepseek-l1-pcb-0drc.jpg) | ![DeepSeek 3D](./assets/demo-screenshots/deepseek-l1-3d.jpg) |

## Quick Start

```bash
# 1. Run full unit test suite & verify local JLCEDA Pro bridge
npm test
npm run doctor

# 2. One-click install into your AI coding host
npm run install:antigravity
node ./adapters/install-cursor-codex.js --workspace "E:/your-hardware-workspace"

# 3. Run cross-vendor live evaluations (OpenAI ChatGPT / DeepSeek) & refresh matrix
# Set OPENAI_API_KEY or DEEPSEEK_API_KEY first:
npm run eval:openai:audit
npm run eval:deepseek:audit
npm run eval:matrix
```

## Demo Video & Reproducibility

- **3-Minute Live Demo Video (Bilibili)**: https://www.bilibili.com/video/BV19g2TzrEi9/
- Multi-Vendor Evaluation Matrix: [`eval-reports/summary-matrix.md`](./eval-reports/summary-matrix.md)
- Storyboard, Synced Voiceover Script & Subtitles: [`docs/demo-video-storyboard.md`](./docs/demo-video-storyboard.md) · [`docs/demo-voiceover-script.md`](./docs/demo-voiceover-script.md) · [`docs/LCEDA-Copilot_demo_subtitles.srt`](./docs/LCEDA-Copilot_demo_subtitles.srt)

## License

Released under the [Apache-2.0 License](./LICENSE).
