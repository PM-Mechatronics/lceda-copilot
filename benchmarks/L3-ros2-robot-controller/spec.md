# Benchmark L3: 4-Layer ROS2 Autonomous Mobile Robot Controller (`L3-ROS2-AMR-CTRL`)

> **原创级别**：100% 自主定义机械尺寸与布局架构的旗舰级工业复杂度测试集（L3），包含 **6 页模块化原理图、170+ 颗器件、130+ 个独立网络、双面高密度贴装 4 层板**，专门用于压力测试 AI Agent + 确定性引擎在复杂机器人控制硬件上的极限收敛能力（0 原理图警告 + 0 PCB 飞线 / 0 间距与差分对错误）。

---

## 1. 自主机械结构与 4 层叠层规格

- **板框尺寸**：`110 mm × 80 mm`（`4331 × 3150 mil`），四角圆角 `R = 3.0 mm`（`118 mil`）
- **层数与叠层**：4 层 1oz 铜厚（`Top 1` 信号与数字外设 / `Inner1 15` 完整 `GND` 参考地平面 / `Inner2 16` 电源主干与交叉信号 / `Bottom 2` 大电流 DC-DC 与 4 路电机驱动功率区）
- **自主对称安装孔阵列**：4 个 M3 接地定位孔（`OD = 220 mil`, `Drill = 126 mil`），距四边均匀对称分布：
  - `MH1 (315, 315)`、`MH2 (4016, 315)`、`MH3 (315, 2835)`、`MH4 (4016, 2835)`
- **对外接口分区规划（全板边插头 100% 朝外）**：
  - **北边（Top Edge）**：4 路 `XH2.54-4P` CAN2 电机总线口 + `USB-A` 5V/5A 上位机供电口 + `Type-C` 上位机通信口
  - **西边（Left Edge）**：`XT30` 电池主输入（`12V / 3S–4S LiPo`）+ 主电源拨动开关 + 2 路 `XH2.54-6PWT` 左侧电机与编码器接口
  - **东边（Right Edge）**：`GH1.25-8P` 显示扩展口 + 6 路 `1×3P` PWM 舵机阵列 + 2 路 `XH2.54-3P` 总线舵机口 + 2 路 `XH2.54-6PWT` 右侧电机与编码器接口
  - **南边（Bottom Edge）**：MCU 原生 `Type-C` + 调试串口 `Type-C` + `SWD` 调试座 + `USART1/3/5` 扩展座 + 复位/用户按键

---

## 2. 六页模块化原理图架构（170+ 器件，130+ 独立网络）

| 图页 | 模块名称 | 核心芯片与电路 | 关键设计约束 |
| :--- | :--- | :--- | :--- |
| `01_Power` | 多路大电流电源树 | `XT30` + `15A` 保险丝 + `SMBJ18A` + 双 `TPS54531DDAR`（上位机 `5V/5A` + 舵机 `5V/5A`）+ `SY8113B`（逻辑 `5V/3A`）+ `AMS1117-3.3` | `TPS54531` 选用无缺陷内嵌过孔的 `ESOP-8` 封装；大电流主干 `24 mil` 以上 |
| `02_MCU_Core` | 主控最小系统与外设 | `STM32F405RGT6`（`U5.1` IO + `U5.2` Power）+ `8MHz` 晶振 + `W25Q64JV` SPI Flash + `USBLC6` 原生 Type-C + `SWD` + 蜂鸣器/LED/按键 | `VCAP_1/2` 2.2uF、`VDDA` 磁珠隔离；多子部件 `Name` 属性严格对齐 |
| `03_Motor_Drive` | 4 路直流编码器电机驱动 | 4× `AT8236`（`ESOP-8`）+ 4× `XH2.54-6PWT` 卧式贴片座 + 4× 电解去耦电容 | 电机功率输出 `M1..M4_OUT_P/N` 线宽 `22 mil`，底部散热焊盘打 `GND` 热过孔 |
| `04_Servo_CAN` | 舵机与 CAN 总线 | `PCA9685PW`（6 路 PWM 排针）+ `SN74HC126PWR` 半双工总线舵机驱动 + `TJA1051T/3` CAN2 收发器（带 120Ω 端接） | `PCA9685` 未用通道 `LED6~15` 与 `SN74HC126` 未用门统一标记 `No-Connect` |
| `05_Comms_UI` | 多路串口与遥控接口 | `CH340E`（Debug Type-C）+ `CH340N`（Host Type-C）+ `MMBT3904` SBUS 反相器 + `USART3/6` + `PS2` 手柄座 | 注册 4 组 `90Ω` USB 差分对与 2 组 `120Ω` CAN 差分对 |
| `06_B2B_Expansion` | 自主栈板扩展接口 | 自主定义居中对称双排母座（`2×8P` × 2 + `1×6P`），引出 `5V/GND/UART1/UART5/I2C2/I2C3/CAN1/SPI-LCD` | 未用预留脚禁止留悬空短导线，全部规范标记 `No-Connect` |

---

## 3. 旗舰级压力测试验收门禁

| 验收维度 | 严苛门禁指标 | 对应 `LCEDA-Copilot` 核心引擎 |
| :--- | :--- | :--- |
| 原理图严格模式 DRC | `strictPassed === true`（0 错误 / 0 警告） | `engine/sch/ortho-wirer.js` + `erc-autofix.js` |
| 布线前器件重叠与封装冲突 | `0` 个 `Device↔Device`、`0` 个封装内嵌过孔报错 | `engine/pcb/edge-orientation-check.js` + `outline-and-stackup.js` |
| 4 层自动布线与底层映射校准 | 非 `GND` 130+ 网络 100% 收敛（自动修复 `L2↔L16` 错位） | `engine/pcb/autoroute-4layer.js` |
| 4 层覆铜、地孔阵列与残余补线 | `ratlines === 0`、电气/间距/差分对 DRC 全部 **`0`** | `engine/pcb/pour-and-stitch.js` + `grid-dijkstra-patcher.js` |
| 投产文件输出校验 | Gerber ZIP + BOM + CPL 磁盘校验 `allPassed === true` | `engine/export/dfm-exporter.js` |
