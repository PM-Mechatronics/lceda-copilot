# LCEDA-Copilot 3 分钟参赛演示视频分镜脚本

> **正式成片链接（Bilibili）**：https://www.bilibili.com/video/BV19g2TzrEi9/
> **配套材料**：[逐秒卡点配音逐字稿](./demo-voiceover-script.md) · [SRT 时间轴字幕](./LCEDA-Copilot_demo_subtitles.srt)
> **合规要求**：全程仅展示 **100% 原创基准工程**（`L1_USB_UART_DBG` / `L2` / `L3`）、代码仓库与嘉立创EDA专业版实时画面，不出现任何第三方商业硬件品牌照片或标识。
> **推荐分辨率**：`1920 × 1080` @ `30/60fps`，录屏软件推荐 OBS Studio，左半屏终端/IDE、右半屏嘉立创EDA专业版实时联动。

---

## 分镜时间轴（总计 3 分 00 秒）

| 时间段 | 画面内容 | 实操命令 / 操作动作 | 旁白核心要点 |
| :--- | :--- | :--- | :--- |
| **0:00 – 0:25**<br/>开场痛点与定位 | 展示仓库 `assets/logo.svg` 与架构图，快速切出常见 AI 画板痛点（盲猜 API、跨脚短路、原理图上百警告、4 层板布线残余飞线）。 | 打开 GitHub 仓库主页 `PM-Mechatronics/lceda-copilot` 并展示目录结构。 | 「大家好，这是面向嘉立创EDA专业版的跨模型 AI 硬件自动化工程套件 **LCEDA-Copilot**。它把渐进式 Skill、MCP 协议护栏与确定性几何/图论算法结合，打通从需求文档到双 0 DRC 与生产文件落盘的完整闭环。」 |
| **0:25 – 0:55**<br/>底座桥接与一键部署 | 终端运行环境自检、单元测试（Phase 1–6 全绿）与多宿主一键安装预览。 | `npm test`<br/>`npm run doctor`<br/>`node ./adapters/install-antigravity.js --dry-run` | 「`bridge/` 层自动解决 Windows Electron 子系统日志干扰与工具名正则兼容问题，并内置 `SessionGuard` 防止 AI 误关用户窗口。一条命令即可部署到 Antigravity、Cursor 与 Codex。」 |
| **0:55 – 1:45**<br/>L1 端到端实测与双 0 DRC | 右屏展示嘉立创EDA专业版中的原创 `L1_USB_UART_DBG` 原理图与 PCB；依次点击「原理图 DRC」展示 **0 错误 0 警告**，切到 PCB 展示 **36×20 mm 圆角板框、J1 Type-C 朝外、双面 GND 覆铜、0 违规 / 0 飞线** 与 3D 视图。 | 展示 `engine/sch/ortho-wirer.js`、`erc-autofix.js` 与 `engine/pcb/grid-dijkstra-patcher.js` 关键代码片段。 | 「针对自动画板最容易失败的环节，我们沉淀了确定性算法引擎：原理图端严格词边界引脚匹配与垂直防跨脚引线、批量 `No-Connect` 消警；PCB 端支持板边接插件朝外几何校验、V4.1.140 四层 `L2↔L16` 层映射自动校准与 8 方向局部 Dijkstra 避障补线。」 |
| **1:45 – 2:20**<br/>零 DRC 门禁一键导出 DFM | 终端演示或展示 `engine/export/dfm-exporter.js` 的落盘校验结果，打开 `benchmarks/L1-usb-uart-debugger/outputs/` 展示 Gerber ZIP、BOM CSV/XLSX、CPL 坐标文件，并在嘉立创下单助手/Gerber 查看器中预览。 | 展示 `L1_USB_UART_DBG_Gerber.zip`（77 KB）、UTF-16LE BOM（11 种物料）与 CPL（19 颗器件）校验通过输出。 | 「通过 0 DRC 门禁后，系统调用 `eda.pcb_ManufactureData` 静默导出 Gerber、BOM 与贴片坐标，并自动解析嘉立创默认的 UTF-16LE 制表符格式与 ZIP 文件头，确保交付物可直接打样贴片。」 |
| **2:20 – 2:50**<br/>全球多模型兼容性与三阶基准 | 终端实时演示 `npm run eval:deepseek:audit`（或 `npm run eval:openai:audit`）跑同一标准审计任务，观察 AI 自动读手册 → 查 `doc.api` → 调用 `eda.*` → 自动落盘报告并刷新 `eval-reports/summary-matrix.md`。 | `npm run eval:deepseek:audit`<br/>`npm run eval:matrix` | 「我们提供 L1/L2/L3 三阶 100% 原创硬件基准与统一多模型评测运行器，同一套技能和桥接层已在 Google Gemini、OpenAI ChatGPT 与 DeepSeek 上无缝运行并自动记录可复现的实测轨迹。」 |
| **2:50 – 3:00**<br/>收尾与开源地址 | 切回 `README.md` 与 GitHub 仓库地址、Apache-2.0 协议徽章。 | 定格：`https://github.com/PM-Mechatronics/lceda-copilot` | 「项目已在 GitHub 以 Apache-2.0 协议完整开源，克隆即可通过 `npm test` 与评测脚本一键复现，欢迎各位评委与硬件开发者体验！」 |

---

## 录制前检查清单

- [ ] 关闭或隐藏桌面与浏览器中的个人隐私/API Key 明文；
- [ ] 在嘉立创EDA专业版中提前打开 `L1_USB_UART_DBG`（确认原理图 DRC = 0、PCB DRC = 0、飞线 = 0、3D 视图加载完毕）；
- [ ] 预先跑通一次 `npm test` 与 `npm run eval:deepseek:audit` / `npm run eval:openai:audit`，并执行 `npm run eval:matrix` 更新最终矩阵后再录制。
