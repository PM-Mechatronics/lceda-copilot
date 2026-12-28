# Benchmark L2: ESP32-S3 Industrial CAN + 6-Axis IMU Edge Sensor Node (`L2-ESP32S3-CAN-IMU`)

> **原创级别**：100% 原创进阶级硬件基准测试集（L2），聚焦多协议嵌入式节点设计（Wi-Fi/BLE 射频净空区 + 120Ω CAN 差分总线 + 高精度 IMU + 宽压 Buck 降压），检验 AI Agent 在 45～60 颗器件、2 页原理图、4 层 PCB 中的规则配置与双 0 DRC 收敛能力。

---

## 1. 机械与叠层规格

- **板框尺寸**：`52 mm × 36 mm`（`2047 × 1417 mil`），四角圆角 `R = 2.5 mm`（`98 mil`）
- **层数**：4 层板（`Layer 1 Top` / `Layer 15 Inner1 GND` / `Layer 16 Inner2 Power+Signal` / `Layer 2 Bottom`）
- **安装孔**：4 个对称 M3 接地定位孔，距板边 `3.5 mm`（`138 mil`），坐标 `(138, 138)`、`(1909, 138)`、`(138, 1279)`、`(1909, 1279)`
- **射频与接口约束**：
  - `ESP32-S3-WROOM-1` 模组 PCB 板载天线端须紧贴板顶边缘并确保下方全层无覆铜/无走线（天线净空区）；
  - 左侧短边：`USB Type-C 16P`（原生 USB OTG + 串口下载）与 `GH1.25-4P` CAN 总线接口 **100% 朝左外侧**；
  - 右侧短边：`XT30` 宽压供电口（`7V–24V`）与 `GH1.25-4P` I2C 外部传感器扩展口 **100% 朝右外侧**。

---

## 2. 模块化 2 页原理图架构（~52 颗器件）

### 图页 1：`01_Power_CAN`
- **宽压输入保护**：`XT30PW-M` + `SMBJ26A` TVS + `3A` 自恢复保险丝 + 防反接肖特基二极管 `SS34`
- **高效降压电源**：`SY8113B` / `TPS54331`（`7–24V → 5V / 2A`）+ `AMS1117-3.3` 或 `ME6211C33`（`5V → 3.3V / 500mA`）
- **CAN 收发器**：`TJA1051T/3`（`3.3V` 逻辑电平兼容，`TXD = GPIO4`、`RXD = GPIO5`）+ `120Ω` 终端电阻（带跳线焊盘）+ `PESD1CAN` ESD 防护

### 图页 2：`02_MCU_IMU_IO`
- **主控模组**：`ESP32-S3-WROOM-1-N16R8`（含 `EN` 上拉 `10kΩ` + `1uF` 延迟复位、`BOOT (GPIO0)` 按键、`RST` 按键）
- **原生 USB**：`USB Type-C 16P` + `USBLC6-2SC6` ESD + `5.1kΩ` CC1/CC2 下拉（直连 `GPIO19 (D-)` / `GPIO20 (D+)`）
- **6 轴 IMU**：`ICM-42688-P`（`SPI2`: `CS=GPIO10`, `SCK=GPIO12`, `MOSI=GPIO11`, `MISO=GPIO13`, `INT1=GPIO14`）
- **状态指示与扩展**：`WS2812B` RGB 状态灯（`GPIO48`）、外部 `I2C` 扩展座（`SDA=GPIO8`, `SCL=GPIO9`, 带 `4.7kΩ` 上拉）

---

## 3. 量化验收门禁

| 验收项 | 合格门禁 |
| :--- | :--- |
| 原理图严格模式 DRC（`sch_Drc.check(true, false, false)`） | **`true`**（0 致命 / 0 错误 / 0 警告） |
| 4 层板差分对规则注册 | 注册 `USB_90R`（`90Ω`）与 `CAN_120R`（`120Ω`），4 层全表完整 |
| 板边接插件朝向审计（`edge-orientation-check.js`） | **`0`** 个向内反装插头 |
| PCB 实时全量 DRC（`checkDetailed({ includeGroups: false })`） | **`0`** 飞线、**`0`** 电气/间距/差分对错误 |
| 制造文件导出校验（`verifyExportedDfmFiles`） | Gerber ZIP + BOM + CPL 磁盘非空且校验通过 |
