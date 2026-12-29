<p align="center">
  <img src="./assets/logo.svg" alt="LCEDA-Copilot Logo" width="560" />
</p>

<p align="center">
  <strong>中文文档</strong> ·
  <a href="./README_EN.md">English</a> ·
  <a href="https://www.bilibili.com/video/BV19g2TzrEi9/">3 分钟实测演示视频 (Bilibili)</a> ·
  <a href="./eval-reports/summary-matrix.md">多模型实测矩阵</a> ·
  <a href="./docs/demo-video-storyboard.md">演示分镜与逐字稿</a>
</p>

# LCEDA-Copilot

> **面向嘉立创EDA专业版（JLCEDA Pro V4.1.140+）的跨模型 AI Agent 技能包、MCP 协议桥接与闭环 ERC/DRC 清零自动化工作流**

## 项目定位

`LCEDA-Copilot` 旨在打通从**自然语言 / Markdown 硬件需求规格书**到**多页模块化原理图（0 ERC/DRC 警告）**、**多层 PCB 约束布局与自动布线（0 飞线 / 0 间距 DRC 错误）**以及**制造文件（Gerber / BOM / 贴片坐标）一键导出**的端到端工程闭环。

同时支持主流 AI Agent 宿主与全球多模型厂商接入实测：
- **Google (Gemini)**（通过 Antigravity 原生 MCP + 渐进式 Skill 接入）
- **OpenAI (ChatGPT / GPT)**（通过内置 OpenAI Function-Calling 评测运行器及 Codex / Cursor MCP 接入）
- **DeepSeek (DeepSeek-V3 / R1)**（通过内置 DeepSeek Agent 运行器及兼容 MCP 客户端接入）

## 核心架构

- `bridge/` *(已完成)*：跨平台嘉立创EDA专业版 `stdio` MCP 协议桥接器与 Node.js CLI 调用器
  - 自动清洗 Windows Electron 子系统前置非 JSON 输出流；
  - 将带点号的工具名规范化为符合 OpenAI / DeepSeek / Gemini 严格正则校验的 `help`、`discover`、`call`；
  - 内置 `SessionGuard` 会话护栏：自动拦截对用户已打开窗口（`origin: "user"`）的误关闭操作，并自动统一 Windows 正斜杠工程路径。
- `skills/lceda-pro/` *(已完成)*：渐进式上下文披露技能体系
  - `SKILL.md`：四条核心工程铁律与五步端到端硬件交付闭环；
  - `references/api-discovery.md`：`eda.*` 命名映射规律与 V4.1.140 六大实战避坑清单；
  - `references/schematic-rules.md`：多页防短路正交引线与原理图 DRC 四类警告（`ONENETNAME` / `INCONPARTATTR` / `SHOWDANDLING` / `CHECKFLOATPIN`）自动清零规范；
  - `references/pcb-4layer-rules.md`：4 层叠层、JLCPCB 4mil/全层差分规则、接插件 100% 朝外几何校验与缺陷封装替换；
  - `references/drc-closure-guide.md`：4 层极速布线底层/内层（`L2↔L16`）映射校准、4 层圆角 `GND` 覆铜缝合与局部网格 Dijkstra 避障补线方法论；
  - `rules/AGENTS.md`：硬件工作区数据安全护栏。
- `adapters/` *(已完成)*：多宿主一键安装与多模型统一评测引擎
  - `install-antigravity.js`：一键部署插件、MCP 配置与渐进式 Skill 到 Google Antigravity；
  - `install-cursor-codex.js`：一键在硬件工程工作区生成 Cursor（`.cursor/mcp.json` + `.mdc`）与 Codex / Claude Code（`.mcp.json` + `AGENTS.md`）配置；
  - `openai-compatible-agent.js`：零第三方依赖的 **OpenAI (ChatGPT) / DeepSeek** 多轮工具调用 Agent 运行器，自动输出 JSON + Markdown 实测轨迹报告至 `eval-reports/<provider>/`。
- `engine/sch/` *(已完成)*：原理图自动化与严格 ERC/DRC 清零引擎
  - `part-search.js`：立创系统库器件检索排序与 `sysLibUuid` 自动补齐生成器；
  - `ortho-wirer.js`：严格词边界引脚名匹配（防 `PA1` 误撞 `PA10`）+ 单列排针/IC 法线防跨脚短路正交引线规划器；
  - `erc-autofix.js`：全图页 `ONENETNAME` 重复标签无损去重、`INCONPARTATTR` 多子部件属性同步、`SHOWDANDLING` 清理与 `CHECKFLOATPIN` 批量 `setNoConnect` 清零闭环。
- `engine/pcb/` *(已完成)*：多层 PCB 布局校验、自动布线校准与 DRC 闭环清零引擎
  - `outline-and-stackup.js`：左上角 `+Y` 向上同心圆角多边形生成器、JLCPCB 2/4 层 4mil/5mil 与全层差分表规则注入器；
  - `edge-orientation-check.js`：基于焊盘重心的板边接插件 100% 朝外几何审计与自动 180° 纠偏器；
  - `autoroute-4layer.js`：`ULTRA_FAST` 跳地布线驱动 + V4.1.140 四层板底层/内层（`L2↔L16`）走线映射缺陷自动检测与一键校准；
  - `grid-dijkstra-patcher.js`：2/4 层 8 方向（含 45° 斜线）桶式局部网格 Dijkstra 避障补线器与共线简化器；
  - `pour-and-stitch.js`：多铜层同心圆角实心 `GND` 覆铜构建 + 无冲突网格缝合/散热过孔与孤立贴片地焊盘螺旋引出引擎。
- `engine/export/` *(已完成)*：生产文件（DFM）一键导出与落盘自动化校验引擎
  - `dfm-exporter.js`：前置 `0 DRC / 0 飞线` 门禁校验，调用 `eda.pcb_ManufactureData` 静默导出 **Gerber（`.zip`）+ BOM（`.csv`/`.xlsx`）+ 贴片坐标 CPL（`.csv`/`.xlsx`）**，并内置 UTF-16LE（`FF FE` BOM）制表符解析与 ZIP `PK` 文件头落盘完整性自检。
- `benchmarks/` *(L1/L2/L3 三阶原创基准已全部就绪，L1 已完成双 0 DRC + DFM 实测)*：100% 原创、零第三方商业 IP 的三阶硬件设计基准测试集
  - `L1-usb-uart-debugger/`：入门级 2 层板（`36 mm × 20 mm`，CH340N USB-C 转 UART 调试器，含 `0 / 0 DRC` 实测报告与完整落盘 Gerber/BOM/CPL 产物）；
  - `L2-esp32s3-iot-node/`：中级 4 层高速混合信号板（`52 mm × 36 mm`，ESP32-S3-WROOM-1 + TJA1051T/3 CAN + ICM-42688-P IMU，含 USB 90Ω / CAN 120Ω 差分与天线净空约束）；
  - `L3-ros2-robot-controller/`：复杂级 4 层 ROS2 移动机器人主控板（`110 mm × 80 mm` 独立原创拓扑，STM32F405RGT6 + 双路高电流同步降压 + 4 路双 H 桥编码器电机驱动 + 双 CAN + 6 路舵机与 4 层 0 DRC/0 飞线闭环指标）。

## 实测交付示例（L1_USB_UART_DBG 端到端闭环）

| 验收维度 | 实测结果 | 产出物 / 证据路径 |
| :--- | :--- | :--- |
| 原理图严格 ERC / DRC | **`strictPassed: true`**（0 致命 / 0 错误 / 0 警告） | [L1 实测报告](./eval-reports/google-gemini/L1-usb-uart-debugger-verification.md) |
| PCB DRC 与飞线清零 | **0 条违规 / 0 条未连飞线**（19 器件 / 15 网络 / 2 层） | [L1 规格书](./benchmarks/L1-usb-uart-debugger/spec.md) |
| Gerber 制板文件 | `77,361 B`，ZIP `PK` 头校验通过 | [L1_USB_UART_DBG_Gerber.zip](./benchmarks/L1-usb-uart-debugger/outputs/L1_USB_UART_DBG_Gerber.zip) |
| BOM 物料清单 | `1,970 B`（UTF-16LE TSV，10 列 11 种物料）+ `.xlsx` | [L1_USB_UART_DBG_BOM.csv](./benchmarks/L1-usb-uart-debugger/outputs/L1_USB_UART_DBG_BOM.csv) |
| SMT 贴片坐标（CPL） | `7,970 B`（UTF-16LE TSV，18 列 19 颗器件）+ `.xlsx` | [L1_USB_UART_DBG_CPL.csv](./benchmarks/L1-usb-uart-debugger/outputs/L1_USB_UART_DBG_CPL.csv) |

### 三大全球模型厂商 L1 同题实测视觉对比（均实现双 0 DRC + 3D 渲染验证）

> 以下 9 张截图均为嘉立创EDA专业版 `V4.1.140` 真实运行画面（100% 原创 `36 mm × 20 mm` L1 基准板），三家厂商均在 `LCEDA-Copilot` 技能与工具链驱动下独立完成 **原理图 0 错误 / 0 警告** + **PCB 126 项全检 0 违规 / 0 飞线** + **J1 Type-C 100% 朝外**：

| 模型厂商 / 实测工程 | 原理图（`致命 0 / 错误 0 / 警告 0`） | 2D PCB（`DRC 126项 0 违规 / 0 飞线`） | 3D 渲染预览 |
| :--- | :---: | :---: | :---: |
| **Google (Gemini)**<br/>`L1_USB_UART_DBG`<br/>[查看实测报告](./eval-reports/google-gemini/L1-usb-uart-debugger-verification.md) | ![Gemini Schematic 0 DRC](./assets/demo-screenshots/google-gemini-l1-sch-0drc.jpg) | ![Gemini PCB 0 DRC](./assets/demo-screenshots/google-gemini-l1-pcb-0drc.jpg) | ![Gemini 3D](./assets/demo-screenshots/google-gemini-l1-3d.jpg) |
| **OpenAI (Codex)**<br/>`GPT-6.3 Astra (High)`<br/>`L1_CROSS_MODEL_DBG`<br/>[查看实测报告](./eval-reports/openai/L1-codex-verification.md) | ![OpenAI Codex Schematic 0 DRC](./assets/demo-screenshots/openai-codex-l1-sch-0drc.jpg) | ![OpenAI Codex PCB 0 DRC](./assets/demo-screenshots/openai-codex-l1-pcb-0drc.jpg) | ![OpenAI Codex 3D](./assets/demo-screenshots/openai-codex-l1-3d.jpg) |
| **DeepSeek (DSH)**<br/>`DeepSeek-V4.1-Flash 1214`<br/>`L1_DEEPSEEK_DBG`<br/>[查看实测报告](./eval-reports/deepseek/L1-deepseek-harness-verification.md) | ![DeepSeek Schematic 0 DRC](./assets/demo-screenshots/deepseek-l1-sch-0drc.jpg) | ![DeepSeek PCB 0 DRC](./assets/demo-screenshots/deepseek-l1-pcb-0drc.jpg) | ![DeepSeek 3D](./assets/demo-screenshots/deepseek-l1-3d.jpg) |

## 快速上手

### 1. 环境自检与单元测试
确保本机已安装 Node.js (`>= 18`) 与嘉立创EDA专业版（`V4.1.140+`）：
```bash
npm test
npm run doctor
```

### 2. 一键安装到 AI 编码宿主
```bash
# 部署到 Google Antigravity 插件目录（可加 --dry-run 预览）
npm run install:antigravity

# 部署到指定硬件工程工作区（适配 Cursor / OpenAI Codex / Claude Code）
node ./adapters/install-cursor-codex.js --workspace "E:/your-hardware-workspace"
```

### 3. 使用 OpenAI (ChatGPT) 或 DeepSeek 执行标准实测并自动汇总矩阵
仓库内置三阶统一跨厂商评测提示词（[`benchmarks/eval-prompts/`](./benchmarks/eval-prompts/)），一条命令即可完成实测并刷新 [`eval-reports/summary-matrix.md`](./eval-reports/summary-matrix.md)：
```powershell
# 1) DeepSeek (deepseek-chat / deepseek-reasoner) 实测
$env:DEEPSEEK_API_KEY = "sk-..."
npm run eval:deepseek:audit

# 2) OpenAI (ChatGPT / gpt-4o) 实测
$env:OPENAI_API_KEY = "sk-..."
npm run eval:openai:audit

# 3) 自动汇总全厂商实测对比矩阵
npm run eval:matrix
```
每次实测完成后，系统会自动在 `eval-reports/<provider>/` 下生成包含耗时、Token 消耗、`doc.api` 查询次数、`先查后调` 合规判定与完整工具调用链的 JSON + Markdown 报告。

## 参赛演示与复现材料

- **3 分钟实测演示视频（Bilibili）**：https://www.bilibili.com/video/BV19g2TzrEi9/
- 多模型兼容性汇总矩阵：[eval-reports/summary-matrix.md](./eval-reports/summary-matrix.md)
- 演示分镜、卡点逐字稿与字幕：[docs/demo-video-storyboard.md](./docs/demo-video-storyboard.md) · [docs/demo-voiceover-script.md](./docs/demo-voiceover-script.md) · [docs/LCEDA-Copilot_demo_subtitles.srt](./docs/LCEDA-Copilot_demo_subtitles.srt)

## 开源许可

本项目基于 [Apache-2.0 License](./LICENSE) 开源。

**参赛话题**：#嘉立创EDA AI生态热身赛
