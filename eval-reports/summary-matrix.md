# Multi-Vendor Model Compatibility & Evaluation Matrix (`LCEDA-Copilot`)

> 本文档由 `adapters/eval-matrix-generator.js` 根据 `eval-reports/` 目录下的真实落盘实测记录自动汇总生成，**严禁虚构未执行的跑分数据**。

## 1. 厂商适配与实测状态总览

| 模型厂商 | 接入方式 | 实测状态 | 已归档实测数 | 核心验证结论 | 一键复现 / 执行命令 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Google (Gemini)** | Antigravity Native MCP + Progressive Skill | **已实测验证** | 1 | L1 端到端双 0 DRC + Gerber/BOM/CPL 落盘通过 | `通过 Antigravity 加载 lceda-pro 插件并在工作区执行 benchmarks/L1-usb-uart-debugger/eval-prompt.txt` |
| **OpenAI (ChatGPT)** | OpenAI Codex / Function-Calling Runner + MCP Bridge | **已实测验证** | 1 | L1 端到端双 0 DRC + Gerber/BOM/CPL 落盘通过 | `npm run eval:openai:audit` |
| **DeepSeek** | DeepSeek Harness (DSH) / OpenAI-Compatible Runner + MCP Bridge | **已实测验证** | 1 | L1 端到端双 0 DRC + Gerber/BOM/CPL 落盘通过 | `npm run eval:deepseek:audit` |

## 2. 已归档真实实测明细

| 厂商 | 模型 | 任务名称 | 轮次 | 工具调用 | `doc.api` 查询 | 先查后调合规 | 总 Token | 耗时 | 实测报告 |
| :--- | :--- | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :--- |
| Google (Gemini) | `Gemini (Antigravity Native MCP)` | `L1-usb-uart-debugger-verification` | 端到端多步 | 全链路 | 全量先查 | PASS | Native Harness | Live GUI | [查看报告](./google-gemini/L1-usb-uart-debugger-verification.md) |
| OpenAI (ChatGPT) | `GPT-6.3 Astra (High)` | `L1-codex-verification` | 端到端多步 | 全链路 | 全量先查 | PASS | Native Harness | P1 7m01s / P2 6m50s / P3 29m52s | [查看报告](./openai/L1-codex-verification.md) |
| DeepSeek | `DeepSeek-V4.1-Flash 1214` | `L1-deepseek-harness-verification` | 端到端多步 | 全链路 | 全量先查 | PASS | Native Harness | P1 4m14s / P2 2m59s / P3 16m07s | [查看报告](./deepseek/L1-deepseek-harness-verification.md) |

## 3. 评委与开发者本地复现指南

所有厂商均共用 `benchmarks/eval-prompts/` 下的统一三阶评测提示词：
- `01-dual-drc-audit.txt`：双端 DRC 审计与会话保护（4～6 轮，低成本快速验真）
- `02-edge-and-dfm-export.txt`：板边接插件朝向几何校验 + 零 DRC 门禁导出 Gerber/BOM/CPL（6～10 轮）
- `03-l1-end-to-end-build.txt`：从零原创建板 `L1_CROSS_MODEL_DBG` 并收敛至双 0 DRC（建议 `--max-turns 40`）

```powershell
# 1) DeepSeek (V3 / deepseek-chat) 实测
$env:DEEPSEEK_API_KEY = "sk-..."
npm run eval:deepseek:audit

# 2) OpenAI (ChatGPT / gpt-4o) 实测
$env:OPENAI_API_KEY = "sk-..."
npm run eval:openai:audit

# 3) 刷新本汇总矩阵
npm run eval:matrix
```
