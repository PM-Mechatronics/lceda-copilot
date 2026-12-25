---
name: lceda-pro
description: >-
  驱动本地嘉立创EDA专业版（JLCEDA Pro / EasyEDA Pro V4.1.140+）完成会话安全管理、器件选型、多页模块化原理图绘制、
  严格模式原理图 ERC/DRC 清零、4 层 PCB 约束布局与自动布线、残余飞线与间距 DRC 闭环清零，以及 Gerber/BOM/CPL 制造文件导出。
---

# 嘉立创EDA专业版 (`lceda-pro`) AI 全流程设计技能规范

本技能通过 `LCEDA-Copilot` 标准 MCP 桥接器（`help` / `discover` / `call`）或 `LcedaCliRunner` 操控本地嘉立创EDA专业版（`V4.1.140+`）。执行任何硬件设计或检查任务时，必须遵守以下核心协议。

---

## 一、 四条核心工程铁律

1. **先查 `doc.api`，严禁盲猜 API**：
   编写任何 `invoke` 脚本前，必须通过 `call`（`path: "doc.api"`）按 `search` → `className` → `methodName` 渐进查询当前客户端真实方法签名与参数类型（注意 `--search` 与 `--class-name` 互斥）。
2. **双重校验返回值**：
   顶层 `"ok": true` 仅代表 JS 未抛异常，不代表图元创建或规则修改生效！必须在脚本内校验业务返回值并回读状态（如 `checkDetailed`、`getRatlines`、`sch_Drc.check`）。
3. **保护用户窗口与二进制工程**：
   操作前先执行 `session.list` 优先复用已打开的目标工程会话；**严禁关闭 `origin: "user"` 的用户窗口**；严禁绕过客户端直接读写 `.eprj` / `.eprj2` SQLite 二进制文件；所有传入路径统一使用正斜杠 `/`。
4. **按阶段按需读取专项参考手册（渐进式上下文加载）**：
   不要一次性凭记忆硬写复杂脚本，进入对应阶段前先阅读同目录下的专项手册：
   - API 命名规律与 V4.1.140 避坑清单：`references/api-discovery.md`
   - 多页原理图防短路连线与 ERC/DRC 零警告规范：`references/schematic-rules.md`
   - 4 层 PCB 叠层、接插件朝外校验与电源/差分规则：`references/pcb-4layer-rules.md`
   - 自动布线后底层映射校准、局部网格寻路与双 0 DRC 收敛：`references/drc-closure-guide.md`

---

## 二、 标准 MCP 工具速查

- **检查桥接状态**：`call` → `{"path": "doctor"}`
- **列出活跃工程会话**：`call` → `{"path": "session.list"}`
- **打开工程（可见窗口）**：`call` → `{"path": "open", "input": {"path": "E:/projects/demo.eprj2", "headless": false}}`
- **检索扩展 API**：
  - 按关键词：`{"path": "doc.api", "input": {"search": "PrimitiveWire"}}`
  - 查类方法：`{"path": "doc.api", "input": {"className": "PCB_Drc"}}`
  - 查方法详情：`{"path": "doc.api", "input": {"className": "PCB_Drc", "methodName": "checkDetailed"}}`
- **执行扩展 JS 代码**：`call` → `{"path": "invoke", "input": {"session": "<SESSION_ID>", "code": "return await eda.dmt_Project.getCurrentProjectInfo();"}}`

---

## 三、 五步端到端硬件交付闭环

1. **规格确认与会话绑定**：确认板框尺寸、层数、主控与电源树、对外接口朝向；复用已有会话或新建工程。
2. **模块化原理图与严格 ERC 清零**：按功能分页 → 检索立创商城器件（显式补齐系统库 UUID）→ 正交防跨脚引线 → 消除重复网络属性、对齐多子部件属性、未用脚标记 `No-Connect`，直至 `eda.sch_Drc.check(true, false, false)` 返回 `true`（0 错误 / 0 警告）。
3. **PCB 结构、分区布局与间距预检**：绘制圆角板框与定位孔 → 启用 4 层铜层并写入 JLCPCB 4mil / 差分规则 → 正反面分区布局并数学校验板边插头 100% 朝外 → 运行 `checkDetailed()` 确保布线前 **0 器件重叠、0 封装内嵌未赋网过孔冲突**。
4. **4 层自动布线与残余 DRC 闭环清零**：跳过 `GND` 启动 `ULTRA_FAST` 布线 → 执行 4 层板 `Layer 2 ↔ Layer 16` 底层走线映射校准 → 建立 4 层同心圆角 `GND` 实心覆铜与散热/缝合地孔阵列 → 使用局部网格 A*/Dijkstra 补通最后孤立引脚，实现 **0 飞线（`ratlines: 0`）、0 连接性错误、0 间距与差分对错误**。
5. **DFM 生产文件导出与落盘核验**：导出 Gerber、BOM、贴片坐标（CPL），在磁盘核验文件生成且非空，保存全部文档。
