# LCEDA-Copilot

> **面向嘉立创EDA专业版（JLCEDA Pro V4.1.140+）的跨模型 AI Agent 技能包、MCP 协议桥接与闭环 ERC/DRC 清零自动化工作流**

## 项目定位

`LCEDA-Copilot` 旨在打通从**自然语言 / Markdown 硬件需求规格书**到**多页模块化原理图（0 ERC/DRC 警告）**、**多层 PCB 约束布局与自动布线（0 飞线 / 0 间距 DRC 错误）**以及**制造文件（Gerber / BOM / 贴片坐标）一键导出**的端到端工程闭环。

同时支持主流 AI Agent 宿主与全球多模型厂商接入实测：
- **Google (Gemini)**（Antigravity 原生 MCP + Skill）
- **OpenAI (ChatGPT / GPT)**（OpenAI Function-Calling / MCP 兼容运行器）
- **DeepSeek (DeepSeek-V3 / R1)**（OpenAI 兼容 Agent 运行器与 MCP 客户端）

## 核心架构

- `bridge/`：跨平台嘉立创EDA专业版 `stdio` MCP 协议桥接器与 Node.js CLI 调用器
  - 自动清洗 Windows Electron 子系统前置非 JSON 输出流；
  - 将带点号的工具名规范化为符合 OpenAI / DeepSeek / Gemini 严格校验的 `help`、`discover`、`call`；
  - 内置 `SessionGuard` 会话护栏：自动拦截对用户已打开窗口（`origin: "user"`）的误关闭操作，并自动统一 Windows 正斜杠工程路径。
- `skills/` *(Phase 2)*：渐进式 `doc.api` 签名发现机制、双重校验规范与工程数据安全准则。
- `engine/` *(Phase 3–4)*：确定性几何与图论辅助引擎（原理图防跨脚短路引线、ERC 无损去重与 No-Connect 批处理、4 层板布线层映射校准、局部网格 Dijkstra 避障补线、4 层圆角覆铜与散热地孔阵列）。
- `adapters/` *(Phase 2 & 6)*：多宿主一键安装脚本及 OpenAI (ChatGPT) / DeepSeek 统一评测驱动器。
- `benchmarks/` *(Phase 5)*：`L1` → `L2` → `L3` 三级复杂度 100% 原创硬件基准测试集。

## 快速自检（Phase 1）

1. 确保本机已安装 Node.js (`>= 18`) 与嘉立创EDA专业版（`V4.1.140+`），并已启动桌面客户端。
2. 运行协议与安全护栏单元测试：
   ```bash
   npm test
   ```
3. 检查本地嘉立创EDA桥接连通状态：
   ```bash
   npm run doctor
   ```

## 开源许可

本项目基于 [Apache-2.0 License](./LICENSE) 开源。
