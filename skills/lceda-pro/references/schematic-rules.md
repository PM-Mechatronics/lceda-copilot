# 多页模块化原理图构建与严格 ERC/DRC 清零规范

## 1. 坐标单位与模块化分页准则
- **原理图坐标单位**：`10 mil`（`0.01 inch`），引脚间距通常为 `10`（即 `100 mil` 栅格），所有器件与导线端点必须严格对齐栅格。
- **分页架构**：超过 40 颗器件的工程应按功能拆分为独立图页（例如 `01_Power`、`02_MCU_Core`、`03_Actuator_Drive`、`04_Bus_Comms`、`05_Expansion`），跨页信号使用清晰一致的网络名连接。

## 2. 防短路正交引线铁律
1. **引脚名精确词边界匹配**：匹配 MCU 引脚功能名时必须使用词边界正则（如 `/(?:^|\/|\s)PA1(?:$|\/|\s)/`），严禁用 `includes('PA1')` 导致误匹配 `PA10`～`PA15`！
2. **禁止顺排针列方向跨脚拉线**：单列/双列排针或 IC 引脚引出短线（Stub）时，必须**沿远离器件本体的法线方向水平或垂直引出 `15~30` 单位**，严禁沿引脚排列轴向穿过相邻引脚坐标，否则会把整列引脚短接为同一网络。
3. **网表独立性核验**：同步到 PCB 前后，统计唯一网络总数并核验核心电源网（`GND`、`3V3`、`5V`、`VBAT`）互不合并。

## 3. 原理图 DRC 四类高频警告自动清零方案

目标：`await eda.sch_Drc.check(true, false, false)` 返回 **`true`**（0 致命错误 / 0 错误 / 0 警告）。

### (1) `ONENETNAME`（`导线 $xxx 有多个网络名: NET、NET`）
- **根因**：同一条导线上挂载了 2 个及以上 `key === 'Name'` 的 `SCH_PrimitiveAttribute` 属性图元，或导线自身存在折返重叠段。注意 `SCH_PrimitiveAttribute.delete()` 为空操作，不支持直接删属性。
- **标准修法**：读取 `sch_PrimitiveAttribute.getAll()` 统计每条导线的 `Name` 属性个数；对 `count > 1` 的导线，记录其端点与 `net`，调用 `sch_PrimitiveWire.delete(id)` 后用干净的二点/正交坐标重新 `sch_PrimitiveWire.create(cleanLine, net)`。

### (2) `INCONPARTATTR`（多子部件器件属性不一致）
- **根因**：如 `STM32` 分为 `U5.1`（IO）与 `U5.2`（电源），其中一个子部件的 `name` 仍为占位符 `={Manufacturer Part}`。
- **标准修法**：读取主子部件 `U5.1` 的 `name` / `manufacturer` / `supplierId`，通过 `sch_PrimitiveComponent.modify(subPartId, { name: mainPart.name })` 对齐全部子部件。

### (3) `SHOWDANDLING`（单网络仅连接一个引脚）
- **根因**：预留引脚画了一段悬空短导线但全图无第二个连接点。
- **标准修法**：删除该单端悬空短导线，并将该预留引脚标记为 `No-Connect`。

### (4) `CHECKFLOATPIN`（有意未使用的悬空引脚）
- **标准修法**：核实引脚确属设计中有意悬空（如 Type-C 的 `SBU1/SBU2`、仅供电 USB 口的 `D+/D-`、芯片未用通道/流控脚、排针 `NC` 脚、拨动开关空脚）后，批量调用 Source API 写入非连接标记：
  ```javascript
  await eda.sch_SourcePin.setNoConnect({
    projectId,
    schematicName,
    pageName,
    primitiveId: pinId.split('-')[0],
    pinId,
    noConnect: true,
  });
  ```
  全部写完后调用 `await eda.sch_Document.waitForAllDocsConsistent({ timeoutMs: 60000 })` 并逐页 `eda.sch_Document.save()`。

## 4. 模块分区方框与文字标注规范（“田地式”网格对齐）
- 原理图完成连线与严格 ERC 清零后，必须按**“田地式”行列齐平网格**（各行统一外左右边界、同行统一顶底 `Y` 坐标、框间统一等距通道，推荐调用 `engine/sch/module-framer.js` 的 `planTiledGridFrames`）绘制虚线方框（`SCH_PrimitiveRectangle`，`lineType: 1, fillColor: "none"`），并在框内左上角使用 `SCH_PrimitiveText`（加粗、`alignMode: 1`）标注中文/英文模块说明，严禁方框参差错位。
- 添加完方框与标注后须再执行一次 `eda.sch_Drc.check(true, false, false)` 确保仍为 `true` 并保存图页。
