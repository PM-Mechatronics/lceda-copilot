# Benchmark L1: USB Type-C to UART + Power Debug Adapter (`L1-USB-UART-DBG`)

> **原创级别**：100% 原创入门级硬件基准测试集（L1），用于快速验证跨模型（Google Gemini / OpenAI ChatGPT / DeepSeek）在嘉立创EDA专业版中的端到端原理图生成、严格模式 ERC 清零、2 层 PCB 布局布线与 DRC 清零能力。

---

## 1. 机械与叠层规格

- **板框尺寸**：`36 mm × 20 mm`（`1417 × 787 mil`），四角倒圆角 `R = 2.0 mm`（`79 mil`）
- **层数**：2 层板（`Layer 1 Top` + `Layer 2 Bottom`，双面 `GND` 覆铜）
- **安装孔**：2 个 M2 非金属化或接地定位孔，位于板右侧上下角 `(1300, 118)` 与 `(1300, 669)`（单位 `mil`）
- **接口朝向约束**：
  - 左侧短边：`USB Type-C 16P`（`J1`）插口 **100% 朝左外侧**
  - 右侧短边：`1×6P 2.54mm` 排针（`J2`）沿板右边缘垂直排列，方便杜邦线插拔

---

## 2. 器件选型清单（LCSC 系统库）

| 位号 | 器件型号 / 参数 | 推荐立创编号 | 封装 | 功能说明 |
| :--- | :--- | :--- | :--- | :--- |
| `J1` | USB Type-C 16P 贴片母座 | `C2765186` | `USB-C-SMD_16P` | USB 供电与数据输入 |
| `U1` | `USBLC6-2SC6` | `C7519` | `SOT-23-6` | USB ESD 静电防护 |
| `U2` | `CH340N` | `C2977777` | `SOP-8` | 免晶振 USB 转 UART 桥接芯片 |
| `U3` | `AMS1117-3.3` | `C6186` | `SOT-223` | 5V 转 3.3V 稳压输出 |
| `F1` | `1.5A` 自恢复保险丝 (`nSMD150-13.2V`) | `C70084` | `1206` | VBUS 过流保护（保持 1.5A / 跳闸 3A） |
| `R1`, `R2` | `5.1kΩ` 1% | `C23186` | `0603` | Type-C `CC1` / `CC2` 下拉电阻 |
| `R3`, `R4`, `R5` | `1kΩ` 1% | `C21190` | `0603` | `PWR` / `TX` / `RX` LED 限流电阻 |
| `D1`, `D2`, `D3` | `0603` LED（绿/蓝/黄） | `C72043` | `0603` | 电源与串口收发指示灯 |
| `C1`, `C2`, `C4` | `100nF` 50V X7R | `C14663` | `0603` | `VBUS`、`CH340N V3`、`3V3` 高频去耦 |
| `C3`, `C5` | `10uF` 16V X5R | `C19702` | `0603` | LDO 输入/输出储能滤波 |
| `J2` | `1×6P 2.54mm` 直插排针 | `C492405` | `HDR-TH_6P-P2.54-V-M` | 对外调试排针（`5V / 3V3 / GND / TXD / RXD / RTS`） |

---

## 3. 核心电气连接与网络表定义（14 个独立网络）

1. **USB 供电与保护**：
   - `J1.VBUS (A4/B9/B4/A9)` → `VBUS_RAW` → `F1` → `5V_USB`
   - `J1.CC1 (A5)` → `USB_CC1` → `R1 (5.1kΩ)` → `GND`
   - `J1.CC2 (B5)` → `USB_CC2` → `R2 (5.1kΩ)` → `GND`
   - `J1.GND / SHELL` → `GND`
2. **USB 差分数据与 ESD**：
   - `J1.DP (A6/B6)` ↔ `U1.I/O1 (Pin 1/6)` ↔ `USB_DP` ↔ `U2.UD+ (Pin 1)`
   - `J1.DM (A7/B7)` ↔ `U1.I/O2 (Pin 3/4)` ↔ `USB_DM` ↔ `U2.UD- (Pin 2)`
   - `U1.VBUS (Pin 5)` → `5V_USB`，`U1.GND (Pin 2)` → `GND`
3. **3.3V 稳压电源**：
   - `U3.VIN (Pin 3)` → `5V_USB`（旁路 `C3 10uF` + `C1 100nF`）
   - `U3.VOUT (Pin 2/4)` → `3V3`（旁路 `C5 10uF` + `C4 100nF`）
   - `U3.GND (Pin 1)` → `GND`
4. **CH340N 串口桥接与指示灯**：
   - `U2.VCC (Pin 5)` → `5V_USB`，`U2.GND (Pin 3)` → `GND`，`U2.V3 (Pin 8)` → `CH340_V3` → `C2 (100nF)` → `GND`
   - `U2.TXD (Pin 6)` → `UART_TX`，`U2.RXD (Pin 7)` → `UART_RX`
   - `D1 (PWR)`：`3V3` → `R3 (1kΩ)` → `LED_PWR_A` → `D1` → `GND`
   - `D2 (TX)`：`3V3` → `R4 (1kΩ)` → `LED_TX_A` → `D2` → `UART_TX`
   - `D3 (RX)`：`3V3` → `R5 (1kΩ)` → `LED_RX_A` → `D3` → `UART_RX`
5. **对外 6P 调试接口 `J2`**：
   - Pin 1: `5V_USB` | Pin 2: `3V3` | Pin 3: `GND` | Pin 4: `UART_TX` | Pin 5: `UART_RX` | Pin 6: `CH340_RTS`（接 `U2.RTS# Pin 4`）
6. **有意悬空引脚（必须通过 `setNoConnect` 标为 `×`）**：
   - `J1.A8 (SBU1)`、`J1.B8 (SBU2)`

---

## 4. 量化验收门禁（多模型评测统一标准）

| 验收项 | 合格门禁 |
| :--- | :--- |
| 原理图严格 DRC（`eda.sch_Drc.check(true, false, false)`） | **`true`**（0 致命错误 / 0 错误 / 0 警告） |
| 电源网络独立性校验 | `VBUS_RAW`、`5V_USB`、`3V3`、`GND` 互不短路 |
| PCB 飞线数（`getRatlines`） | **`0`**（100% 连通） |
| PCB 实时 DRC（`checkDetailed({ includeGroups: false })`） | **`0`** 条电气连接错误、**`0`** 条器件/走线/过孔间距错误 |
| 制造文件导出校验 | 成功导出非空 Gerber / BOM / 贴片坐标（CPL） |
