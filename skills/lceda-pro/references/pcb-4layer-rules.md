# 4 层 PCB 结构、接插件朝向校验与设计规则规范

## 1. 坐标与推荐 4 层标准叠层
- **PCB 坐标单位**：`mil`（`1 mm = 39.3701 mil`），`+X` 向右，`+Y` 向上。
- **推荐 4 层铜层架构**：
  - `Layer 1`（`Top Layer`）：主控、高速信号、顶层接插件 + `GND` 覆铜
  - `Layer 15`（`Inner1`）：主 `GND` 完整参考地平面（覆铜）+ 局部逃逸走线
  - `Layer 16`（`Inner2`）：电源干线 / 信号交叉层 + `GND` 覆铜
  - `Layer 2`（`Bottom Layer`）：大电流 DC-DC / 电机驱动芯片、底层接插件 + `GND` 覆铜

## 2. JLCPCB 4 层板制造与差分规则配置
布线前必须读取 `current = await eda.pcb_Drc.getCurrentRuleConfiguration()`，将以下参数写入 `current.config` 并调用 `overwriteCurrentRuleConfiguration(current.config)`：
- **安全间距（`Safe Spacing -> copperThickness1oz`）**：
  - 导线 / 贴片焊盘 / 通孔焊盘 / 过孔：`0.1016 mm`（`4 mil`，适配 `0.5 mm` 引脚间距 LQFP 与 Type-C 扇出）
  - 钻孔（Hole）：`0.127 mm`（`5 mil`）
  - 铺铜到其它：`0.1524 mm`（`6 mil`）
  - 板框间距：`0.2032 mm`（`8 mil`）
- **差分对全层表补齐（`Physics['Differential Pair'].differentialPair.form`）**：
  默认规则往往只有 `"1"`（顶层）表项，导致内层/底层差分走线报错！必须为 `"1"`, `"2"`, `"15"`, `"16"` 全部 4 层写入 `strokeWidthTables.data[lid]` 与 `diffPairSpacingTables.data[lid]`，并根据总线速率设置合理的等长容差（如 USB 2.0 Full-Speed 12Mbps / CAN 总线可设为 `5.0 ~ 7.62 mm`）。

## 3. 板边接插件 100% 朝外几何校验
放置 `USB Type-C`、`USB-A`、`XT30`、`XH2.54`、`GH1.25` 卧式贴边插座后，切勿只看旋转角（不同库封装的 0° 开口方向不一致），必须按**信号焊盘组重心 vs 固定脚/器件中心相对板边的法向位移**做数学校验：
- 信号引脚通常位于插头尾部（靠板内侧），外壳插口朝向板边外侧；
- 同时开启 3D 预览或检查焊盘包围盒，确保插口无向内反装。

## 4. 布线前“零非连接 DRC”门禁
启动自动布线前，先运行一次 `eda.pcb_Drc.checkDetailed({ includeGroups: false })`，过滤所有 `errorType !== 'No Connection'` 的违规项：
1. **`Other Spacing: Device ↔ Device`**：微调相邻器件间距（如排针列距微增 `2~4 mil`、滤波电容旋转 `90°`），直至器件重叠为 `0`。
2. **库封装内嵌未赋网散热过孔报错（`SMD Pad ↔ Via`）**：部分系统库封装（如某些 `SOIC-8-EP`）在散热焊盘内预置了无网络的独立 Via，不仅产生永久 DRC 报错，还会在全 4 层阻挡自动布线器！应在布线前用无缺陷同规格标准 `ESOP-8` 封装（`libraryType: "4"`）原位替换并完整恢复焊盘网络与 `uniqueId`。

## 5. 器件行列对齐与丝印位号防重叠整理（投产前必做）
- **器件对齐规范**：同功能组的贴片阻容、LED 阵列与电源滤波电容必须沿统一水平/垂直基准线对齐并保持均匀间距（例如电源滤波电容共 `Y` 线、底部阻容/LED 阵列共 `Y` 线），禁止参差错位。
- **丝印整理规范**：布线与覆铜完成后，必须使用 `eda.pcb_PrimitiveAttribute.modify`（推荐复用 `engine/pcb/silkscreen-organizer.js`）整理全部器件位号丝印（`Key === "Designator"`）：
  1. **100% 位于板框以内**（距板边留足 `>= 25 mil` 边距，严禁丝印飞出板外）；
  2. **紧邻对应器件旁**，严禁压在焊盘、器件本体或安装孔上，相邻位号间互不重叠；
  3. 统一字号、线宽与可读方向（紧凑板推荐 `fontSize = 30 mil`, `lineWidth = 5 mil`, `rotation = 0°` 水平、`alignMode = 5` 居中）。
