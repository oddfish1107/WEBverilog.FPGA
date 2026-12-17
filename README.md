<div align="center">

# WEBverilog.FPGA — Vivado 2025.2 Web IDE & Virtual Digilent Basys 3

**AMD Artix-7 `xc7a35tcpg236-1` (`cpg236`, `-1`, 100 MHz `W5`) • Cycle-Accurate Virtual Hardware • Zero-Setup 1-Click FPGA Studio**

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/oddfish1107/WEBverilog.FPGA?quickstart=1)

[![Live Web IDE (GitHub Pages)](https://img.shields.io/badge/%E2%96%B6%20OPEN%20LIVE%20WEB%20IDE-GitHub%20Pages%20(100%25%20Browser%20WASM)-0078D4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://oddfish1107.github.io/WEBverilog.FPGA/)
[![CI Verification](https://github.com/oddfish1107/WEBverilog.FPGA/actions/workflows/ci-verify.yml/badge.svg)](https://github.com/oddfish1107/WEBverilog.FPGA/actions/workflows/ci-verify.yml)
[![Deploy GitHub Pages](https://github.com/oddfish1107/WEBverilog.FPGA/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/oddfish1107/WEBverilog.FPGA/actions/workflows/deploy-pages.yml)

</div>

---

## Cài Đặt & Khởi Chạy Đúng **1 Lần Bấm Duy Nhất** (True 1-Click Launch)

> **Triết lý thiết kế / Core Philosophy:** Không cài Vivado 80 GB, không gõ lệnh cấu hình phức tạp. **Chỉ đúng 1 lần bấm chuột duy nhất** từ lúc mở dự án đến khi nạp mạch lên kit **Virtual Digilent Basys 3**!  
> *No 80 GB desktop installer, zero manual CLI steps — literally **1 single click** from zero to a live synthesized Artix-7 FPGA running on a cycle-accurate Virtual Basys 3 board.*

| Cách chạy / Launch Mode | Thao tác duy nhất (1-Click Action) | Tốc độ & Công nghệ / Engine |
| :--- | :--- | :--- |
| **1. GitHub Codespaces** *(Khuyên dùng / Recommended)* | Bấm nút **Open in GitHub Codespaces** ở trên: Codespace tự cài sẵn C++ `yosys` + `iverilog` + `verilator`, tự bật server cổng `8080` và **tự bung tab trình duyệt Vivado 2025.2 Web IDE** mà không cần gõ bất kỳ lệnh nào! | **Native C++ (`< 0.1s` Synthesis & Sim)** + Auto-Forwarded Browser IDE |
| **2. GitHub Pages Web App** *(Không cần cài đặt / Zero-Install)* | Mở trực tiếp **[https://oddfish1107.github.io/WEBverilog.FPGA/](https://oddfish1107.github.io/WEBverilog.FPGA/)** trên trình duyệt. | **100% In-Browser WebAssembly** (`@yowasp/yosys` + Pure-JS JIT Sim) |
| **3. Máy tính cá nhân (Windows / Linux / macOS)** | **Windows:** Nháy đúp **`1_CLICK_VIVADO_WEB.bat`** *(tự cài Node.js LTS qua `winget` nếu máy chưa có, tự cài thư viện và tự mở trình duyệt `http://127.0.0.1:8080`)*.<br>**Linux / macOS / Codespaces:** Chạy **`./1_click_vivado_web.sh`**. | **Local Hybrid Server** (Native C++ EDA nếu có, tự động fallback sang WASM) |

---

## Tổng Quan Tính Năng / Flagship Feature Matrix

| Phân hệ / Subsystem | Vivado 2025.2 Desktop | **WEBverilog.FPGA (Vivado 2025.2 Web Studio)** |
| :--- | :--- | :--- |
| **Dung lượng & Cài đặt / Footprint** | ~80–110 GB, cài đặt 1–2 giờ | **0 GB trên trình duyệt / 1-Click Codespaces (< 60 giây)** |
| **Giao diện / IDE Shell** | Vivado 2025.2 GUI | **Vivado 2025.2 Web UI**: `Flow Navigator`, `Project Summary`, `Sources Hierarchy`, `Design Runs`, `Tcl Console`, `Messages / DRC / Reports` (Light & Dark Themes) |
| **Tổng hợp mạch Artix-7 (`xc7a35tcpg236-1`)** | `synth_design -part xc7a35tcpg236-1` | **Real Xilinx 7-Series Synthesis** (`synth_xilinx -family xc7`): `LUT1..LUT6` (`INIT` hex), `FDRE/FDCE/FDSE/FDPE`, `CARRY4`, `MUXF7/MUXF8`, `IBUF/OBUF/BUFG` + STA Logic Depth & WNS estimation |
| **Sơ đồ nguyên lý / Schematic Viewer** | Elaborated & Synthesized Schematic | **ELK.js Orthogonal RTL & Artix-7 Gate Schematic**: Chân cố định (`FIXED_POS`), dây vuông góc có nút giao (`T-junction`), hiển thị mã `LUT INIT`, tam giác xung `CLK`, tô sáng đường dây (net highlight), xuất SVG/PNG |
| **Mô phỏng dạng sóng / Behavioral Sim** | Vivado `xsim` | **Dual Engine**: C++ `iverilog`/`vvp` (Codespaces) + **100% Built-in IEEE-1364 Behavioral Testbench Simulator** (chạy mọi testbench `#delay`, `always @(posedge clk)`, `$display`, `$dumpvars` ngay trên trình duyệt) + High-DPI Multi-Radix Waveform Viewer (`ΔT`, `MHz`, tải `.vcd`) |
| **Gán chân BGA & Kiểm tra DRC / I/O Planning** | Package Pin View + `.xdc` | **Bản đồ chân BGA `cpg236` (`19×19`, `A1..W19`) tương tác trực tiếp** + Bảng I/O Ports đồng bộ 2 chiều với file `.xdc` + **Auto-Assign Basys 3 Pins** + Kiểm tra chuẩn Vivado DRC (`NSTD-1`, `UCIO-1`, `B3IO-1`, `Synth 8-327`, `TIMING-17`) |
| **Phần cứng thực tế ảo / Virtual Basys 3 PCB** | Cần bo mạch vật lý & cáp JTAG | **Cycle-Accurate JIT-Compiled Virtual Digilent Basys 3** chạy trực tiếp trong tab `Hardware Manager`! |
| **Xuất dự án sang Vivado thật / Desktop Export** | Native `.xpr` | **1-Click Export Vivado 2025.2 Tcl Bundle** — tái tạo toàn bộ project chuẩn `xc7a35tcpg236-1` trên Vivado Desktop để nạp bitstream `.bit` ra mạch thật |

---

## Bo Mạch Ảo Digilent Basys 3 Chuẩn Chu Kỳ Xung Nhịp (Cycle-Accurate Virtual Hardware)

Bo mạch ảo **Digilent Basys 3 (`xc7a35tcpg236-1`)** biên dịch trực tiếp netlist cổng logic sau tổng hợp thành hàm JavaScript JIT tốc độ cao (`Basys3JitSimulator`), mô phỏng chính xác từng sườn lên/xuống của xung nhịp **100 MHz (`W5`, `LVCMOS33`)**:

- **16 Công tắc gạt (`SW0..SW15` — `V17..R2`)**: Gạt từng công tắc trực tiếp bằng chuột hoặc nhập nhanh giá trị `16-bit Hex` (ví dụ `0xA5F0`).
- **16 Đèn LED đơn (`LD0..LD15` — `U16..L1`)**: Tích phân độ sáng **PWM duty-cycle** theo thời gian thực — mạch băm xung PWM làm LED sáng mờ/thở mượt như phần cứng thật!
- **LED7 thanh 4 số quét Anode chung (`AN[3:0]` `U2..W4` & `SEG[6:0]/DP` `W7..U7, V7` — Active-Low)**: Mô phỏng vật lý lưu ảnh võng mạc **16 ms EMA persistence**, đo tần số quét `Hz` và tự động cảnh báo hiện tượng **lem sáng (Ghosting Warning)** nếu quên tắt `AN` khi đổi mã đoạn!
- **5 Nút nhấn cơ học (`BTNC U18`, `BTNU T18`, `BTNL W19`, `BTNR T17`, `BTND U17`)**: Có chế độ **Mechanical Bounce Injection** tạo chuỗi nhiễu dội tiếp điểm ~2.5 ms như nút bấm thật để kiểm thử mạch chống dội (`debouncer`)!
- **Màn hình VGA `640×480 @ 60Hz` (`vgaRed/Green/Blue[3:0]`, `Hsync P19`, `Vsync R19`)**: Bộ giải mã tín hiệu pixel 25 MHz (`800×525` khung quét chuẩn) vẽ trực tiếp hình ảnh RGB444 12-bit lên màn hình CRT/LCD ảo ở 60 FPS!
- **Cổng nối tiếp USB-UART `115200 8N1` (`RsTx A18` / `RsRx B18`)**: Giải mã và truyền nhận từng bit nối tiếp bất đồng bộ chuẩn chu kỳ clock 100 MHz với giao diện Serial Terminal hai chiều.
- **4 Cổng mở rộng PMOD (`JA`, `JB`, `JC`, `JXADC`) + Virtual ILA Logic Analyzer + Turbo Prescaler**: Cho phép quan sát dạng sóng tín hiệu nội bộ ngay khi gạt công tắc và tăng tốc bộ đếm chia tần lớn (`24..32-bit`) theo thời gian thực.

---

## 6 Dự Án Mẫu Basys 3 Tích Hợp Sẵn (Built-in Verified Hardware Demos)

Chọn ngay từ thanh công cụ trên cùng (`Demo Projects`) và bấm **Generate Bitstream & Program Virtual Basys 3**:

1. **`basys3_alu_7seg`** *(Mặc định / Default)* — ALU 16-bit điều khiển bằng `SW[15:0]`, hiển thị kết quả lên 16 LED & LED 7 thanh Hex kèm cờ báo trạng thái.
2. **`basys3_stopwatch_debounce`** — Đồng hồ bấm giờ 4 chữ số quét LED 7 thanh Active-Low + mạch lọc nhiễu nút bấm cơ học (`BTNC`/`BTNU`/`BTNR`).
3. **`basys3_pwm_knight_rider`** — Hiệu ứng dải sáng đuổi 16 LED tích hợp điều chế độ rộng xung PWM đa mức sáng mượt.
4. **`basys3_vga_bars_pong`** — Bộ tạo tín hiệu VGA `640×480 @ 60Hz` (25 MHz pixel clock) hiển thị dải màu chuẩn & khối đồ họa điều khiển bằng nút nhấn trên Basys 3.
5. **`basys3_uart_echo`** — Bộ thu phát phần cứng UART `115200 8N1` tự động gửi chuỗi chào mừng và phản hồi (echo) ký tự gõ từ Serial Terminal.
6. **`basys3_traffic_fsm`** — Máy trạng thái hữu hạn (FSM) điều khiển đèn giao thông ngã tư kết hợp đếm ngược trên LED 7 thanh và cảm biến ưu tiên qua Switch.

---

## Kiến Trúc Hệ Thống / System Architecture

```mermaid
flowchart LR
    subgraph UI["Vivado 2025.2 Web IDE (Browser ES Modules)"]
        Editor["Verilog / SystemVerilog & .XDC Editor"]
        Flow["Flow Navigator & Design Runs"]
        Schem["ELK.js RTL & XC7 Schematic"]
        Wave["High-DPI Multi-Radix Waveform"]
        Pins["cpg236 BGA Pin Planner & DRC"]
        Tcl["Vivado Tcl Console"]
    end

    subgraph Synthesis["Hybrid FPGA Toolchain"]
        Native["Codespaces / Local C++ Engine\n(yosys + iverilog + vvp < 0.1s)"]
        Wasm["In-Browser Fallback Engine\n(@yowasp/yosys WASM + Pure-JS IEEE-1364 Sim)"]
    end

    subgraph Hardware["Cycle-Accurate Virtual Digilent Basys 3"]
        JIT["JIT Netlist Compiler\n(100 MHz W5 Clock Engine)"]
        IO["16 SW • 16 PWM LEDs • 4-Digit 7-Seg • 5 Debounce Buttons"]
        Peripherals["640x480@60Hz VGA Monitor • 115200 8N1 UART • PMOD & Virtual ILA"]
    end

    Editor --> Flow
    Flow --> Native
    Flow -. "Zero-Server / GitHub Pages" .-> Wasm
    Native --> Schem
    Wasm --> Schem
    Native --> Wave
    Wasm --> Wave
    Native --> JIT
    Wasm --> JIT
    Pins --> JIT
    Tcl --> Flow
    JIT --> IO
    JIT --> Peripherals
```

---

## Phím Tắt Nhanh / Keyboard Shortcuts

| Phím tắt / Shortcut | Chức năng / Vivado Action |
| :--- | :--- |
| `Ctrl + S` | Lưu file nguồn hiện tại vào bộ nhớ dự án (`Save Project`) |
| `Ctrl + Shift + L` / `F7` | Kiểm tra cú pháp RTL & DRC nhanh (`Run Linter`) |
| `Ctrl + Shift + B` / `F5` | Chạy mô phỏng Behavioral Testbench & mở Waveform (`Run Simulation`) |
| `Ctrl + Enter` / `F9` | Tổng hợp mạch Artix-7 `xc7a35tcpg236-1` (`Run Synthesis`) |
| `Ctrl + Shift + G` / `F11` | Tạo Bitstream & nạp thẳng lên **Virtual Basys 3** (`Generate Bitstream & Program Board`) |
| `Ctrl + K` / `/` | Đưa con trỏ vào ô tìm kiếm lệnh nhanh (`Vivado Quick Access`) |
| `Up / Down` *(trong Tcl Console)* | Duyệt lịch sử câu lệnh Tcl đã chạy |

---

## Tham Chiếu Lệnh Vivado Tcl Console / Supported Tcl Commands

Gõ trực tiếp trong khung **Tcl Console** ở dock dưới cùng:

| Câu lệnh Tcl / Command | Mô tả / Description |
| :--- | :--- |
| `help` | Liệt kê toàn bộ các lệnh Vivado Tcl được hỗ trợ |
| `synth_design -top <module> -part xc7a35tcpg236-1` | Chạy tổng hợp mạch RTL sang phần tử nguyên thủy AMD Artix-7 (`LUT6`, `FDRE`, `CARRY4`) |
| `launch_runs synth_1` / `launch_runs impl_1` | Khởi chạy tiến trình `synth_1` hoặc `impl_1` và cập nhật bảng `Design Runs` |
| `write_bitstream` / `program_hw_devices` | Đóng gói cấu hình mạch và nạp lên kit **Virtual Digilent Basys 3** (bật đèn xanh `DONE`) |
| `launch_simulation` | Chạy mô phỏng testbench và mở cửa sổ dạng sóng `.vcd` |
| `report_utilization` | In bảng thống kê tài nguyên `Slice LUTs`, `Registers (FF)`, `CARRY4`, `MUXF7/F8`, `IOB` |
| `report_timing_summary` | In báo cáo độ sâu logic (`Logic Levels`), tần số cực đại ước lượng (`Fmax`) và `WNS` |
| `report_drc` | Kiểm tra lỗi ràng buộc chân vật lý `.xdc` (`NSTD-1`, `UCIO-1`, `B3IO-1`, `TIMING-17`) |
| `get_ports` / `get_cells` / `get_nets` | Truy vấn danh sách cổng I/O, phần tử logic hoặc đường dây của module đỉnh |
| `auto_assign_pins` | Tự động ánh xạ tên cổng (`clk`, `sw`, `led`, `seg`, `an`, `btn*`, `vga*`, `RsTx/RsRx`) vào chân chuẩn Basys 3 `.xdc` |
| `clear` | Xóa màn hình Tcl Console |

---

## Cấu Trúc Thư Mục / Repository Structure

```text
WEBverilog.FPGA/
├── .devcontainer/
│   └── devcontainer.json          # 1-Click GitHub Codespaces (Node 22 + C++ yosys/iverilog/verilator + Auto-Browser)
├── .github/workflows/
│   ├── ci-verify.yml              # Automated CI verification on push & pull_request
│   └── deploy-pages.yml           # Automated 100% client-side WASM deployment to GitHub Pages
├── 1_CLICK_VIVADO_WEB.bat         # Windows 1-Click Auto-Installer (winget Node LTS + npm + Browser Launch)
├── 1_click_vivado_web.sh          # Linux / macOS / Codespaces 1-Click Auto-Installer & Launcher
├── public/                        # Static Web IDE & WebAssembly Client (GitHub Pages ready)
│   ├── index.html                 # Vivado 2025.2 Desktop-Grade Workspace Layout
│   ├── styles/                    # Vivado 2025.2 Light/Dark Themes & Photorealistic Basys 3 PCB CSS
│   └── js/
│       ├── core/                  # Basys 3 cpg236 DB, XDC/DRC, Yosys Compiler, JIT Sim & Behavioral Sim
│       ├── hardware/              # Virtual Basys 3 PCB UI, 640x480 VGA Monitor, 115200 UART & PMODs
│       ├── ui/                    # ELK.js Schematic, Canvas Waveform, Pin Planner, Tcl Console & App Controller
│       └── examples/              # 6 Complete Verified Basys 3 Verilog + XDC + Testbench Projects
├── server/                        # Hybrid Node.js HTTP/WebSocket Accelerator Server (port 8080)
│   ├── index.js                   # Static + WASM MIME server & /api/synthesize, /api/simulate, /api/export-vivado
│   └── toolchains.js              # Native C++ Yosys / Icarus Verilog / Vivado xsim detector & runner
└── tests/
    └── verify-all.mjs             # End-to-end automated verification suite
```

---

## Kiểm Thử Tự Động / Verification

```bash
npm test
```

Chạy toàn bộ bộ kiểm thử tự động `tests/verify-all.mjs` xác minh cơ sở dữ liệu chân BGA `cpg236`, trình biên dịch `.xdc` & DRC, tổng hợp mạch Artix-7, bộ mô phỏng JIT chu kỳ xung nhịp, bộ mô phỏng Behavioral `.vcd` và các API của server.
