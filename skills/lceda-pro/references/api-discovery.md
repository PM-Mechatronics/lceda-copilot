# `eda.*` API 渐进发现与 V4.1.140+ 实战避坑手册

## 1. 运行时实例命名规律

`doc.api` 查询到的类名挂载于全局 `eda` 对象下，统一采用 **“首个下划线前的前缀全部小写，其余保持驼峰”** 的规则：

| `doc.api` 类名 | 运行时调用路径 | 典型用途 |
| :--- | :--- | :--- |
| `DMT_Project` / `DMT_Schematic` | `eda.dmt_Project` / `eda.dmt_Schematic` | 读取当前工程 UUID、原理图图页列表 |
| `DMT_EditorControl` | `eda.dmt_EditorControl` | `openDocument(uuid)`、`waitForDocumentReady(tabId)` |
| `LIB_LibrariesList` / `LIB_Device` | `eda.lib_LibrariesList` / `eda.lib_Device` | 获取系统库 UUID、按型号/立创编号检索器件 |
| `SCH_PrimitiveComponent` / `SCH_PrimitiveWire` | `eda.sch_PrimitiveComponent` / `eda.sch_PrimitiveWire` | 原理图放置器件、网络标识、绘制/重建导线 |
| `SCH_SourcePin` / `SCH_Document` | `eda.sch_SourcePin` / `eda.sch_Document` | `setNoConnect` 标记悬空脚、`waitForAllDocsConsistent` |
| `SCH_Drc` | `eda.sch_Drc` | `check(true, false, true)` 读取原理图严格 DRC 列表 |
| `PCB_Document` / `PCB_Layer` | `eda.pcb_Document` / `eda.pcb_Layer` | `startAutoRouting`、`getRatlines`、`save`、图层切换 |
| `PCB_PrimitiveComponent` / `PCB_PrimitivePad` | `eda.pcb_PrimitiveComponent` / `eda.pcb_PrimitivePad` | 器件坐标/角度/层修改、封装替换、焊盘赋网 |
| `PCB_PrimitiveLine` / `PCB_PrimitiveVia` / `PCB_PrimitivePour` | `eda.pcb_PrimitiveLine` / `Via` / `Pour` | 铜皮走线、通孔创建、多边形覆铜与 `rebuildCopperRegion()` |
| `PCB_Drc` | `eda.pcb_Drc` | `checkDetailed({ includeGroups: false })`、`overwriteCurrentRuleConfiguration` |

---

## 2. 六大高频实战陷阱与标准解法

### 陷阱 1：未提交的 `beginCommandGroup()` 锁死保存与 DRC 索引
- **现象**：调用 `eda.pcb_Document.beginCommandGroup()` 后若中途抛错未传回 `groupId` 执行 `commitCommandGroup(groupId)`，后续 `save()` 会静默失效，DRC 空间索引也会冻结在旧状态。
- **解法**：批量 `modify` / `create` 直接逐条 `await` 执行，**避免包裹 `beginCommandGroup()`**。

### 陷阱 2：`eda.pcb_Drc.check()` 返回旧缓存树
- **解法**：PCB 阶段一律使用 **`await eda.pcb_Drc.checkDetailed({ includeGroups: false })`** 获取实时展平的 `violations` 数组；子焊盘/子图元 ID 的前 16 位（`String(v.obj1).slice(0, 16)`）可直接反查所属器件 `primitiveId`。

### 陷阱 3：系统库检索结果缺少 `libraryUuid`
- **解法**：`eda.lib_Device.search` 或 `searchByProperties` 返回项不含 `libraryUuid`，传入 `create()` 前必须先调 `const sysLibUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();` 并构造 `{ libraryUuid: sysLibUuid, uuid: item.uuid }`。
- 若按纯封装身份在 PCB 创建器件（`IPCB_PrimitiveComponentFootprintLibraryItem`），必须显式携带 `libraryType: "4"`。

### 陷阱 4：`PCB_MathPolygon.createPolygon(['R', x, y, w, h, rot, r])` 的 Y 轴方向
- **现象**：PCB 坐标系 `+Y` 向上，但矩形命令 `'R'` 的 `(x, y)` 定义为**板上左上角**，实际覆盖范围为 `X: [x, x + w]`、`Y: [y - h, y]`！若误传左下角 `y = 20`，整块覆铜会画到板框下方的负坐标区（`Y: [-3011, 20]`），导致全板 `GND` 无法连通。
- **解法**：对于宽 `W`、高 `H`、内缩 `inset`、板框圆角 `R_board` 的整板覆铜，必须写成：
  ```javascript
  const poly = eda.pcb_MathPolygon.createPolygon([
    'R', inset, H - inset, W - 2 * inset, H - 2 * inset, 0, Math.max(0, R_board - inset)
  ]);
  ```

### 陷阱 5：`overwriteCurrentRuleConfiguration` 入参层级
- **现象**：`const current = await eda.pcb_Drc.getCurrentRuleConfiguration()` 返回 `{ name, config }`；若把 `current` 整体传回 `overwriteCurrentRuleConfiguration(current)` 会静默返回 `false`。
- **解法**：修改 `current.config` 后，必须传入 **`current.config`**：
  ```javascript
  const ok = await eda.pcb_Drc.overwriteCurrentRuleConfiguration(current.config);
  ```

### 陷阱 6：原理图 Source API 写入后立即查 DRC 读到旧结果
- **解法**：调用 `eda.sch_SourcePin.setNoConnect` 或重建原理图导线后，必须先执行：
  ```javascript
  await eda.sch_Document.waitForAllDocsConsistent({ timeoutMs: 60000 });
  ```
  等画布一致性屏障落稳后再调用 `eda.sch_Drc.check(true, false, true)`。
