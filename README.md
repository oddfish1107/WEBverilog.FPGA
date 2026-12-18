# WEBverilog.FPGA - Vivado 2025.2 Web IDE & Virtual Digilent Basys 3

AMD Artix-7 `xc7a35tcpg236-1` (`cpg236`, `-1`, 100 MHz `W5`) | Cycle-Accurate Virtual Hardware | Zero-Setup 1-Click FPGA Studio

- Live Web IDE (GitHub Pages, 100% Browser WebAssembly): https://oddfish1107.github.io/WEBverilog.FPGA/
- Open in GitHub Codespaces (1-Click Native C++ Engine): https://codespaces.new/oddfish1107/WEBverilog.FPGA?quickstart=1

---

## Cài Đặt & Khởi Chạy Đúng 1 Lần Bấm Duy Nhất (True 1-Click Launch)

Triết lý thiết kế: Không cài Vivado 80 GB, không gõ lệnh cấu hình phức tạp. Chỉ cần 1 thao tác duy nhất từ lúc mở dự án đến khi nạp mạch lên bo **Virtual Digilent Basys 3**.

| Cách chạy (Launch Mode) | Thao tác duy nhất (1-Click Action) | Tốc độ & Công nghệ (Engine) |
| :--- | :--- | :--- |
| **1. GitHub Codespaces** (Khuyên dùng) | Mở link GitHub Codespaces ở trên: Codespace tự cài sẵn C++ `yosys`, `iverilog`, `verilator`, tự bật server cổng `8080` và tự mở trình duyệt Vivado 2025.2 Web IDE. | Native C++ (< 0.1s Synthesis & Simulation) + Auto-Forwarded Browser IDE |
| **2. GitHub Pages Web App** (Không cần cài đặt) | Mở trực tiếp https://oddfish1107.github.io/WEBverilog.FPGA/ trên trình duyệt (khuyến nghị Chrome / Edge mới nhất). | 100% In-Browser WebAssembly (`@yowasp/yosys` trong Web Worker + Pure-JS JIT Sim) |
| **3. Máy tính cá nhân (Windows / Linux / macOS)** | **Windows:** Nháy đúp `1_CLICK_VIVADO_WEB.bat` (tự cài Node.js LTS qua `winget` nếu máy chưa có, tự cài thư viện và mở `http://127.0.0.1:8080`). **Linux / macOS:** Chạy `./1_click_vivado_web.sh`. | Local Hybrid Server (ưu tiên C++ EDA nếu có, tự động fallback sang WASM) |

---

## Lưu Trữ Dự Án & Chuyển Sang Máy Mới (Thư Mục `projects/`)

Toàn bộ các dự án do bạn tạo hoặc chỉnh sửa được lưu tập trung tại thư mục:

```text
WEBverilog.FPGA/projects/
├── workspace-manifest.json      # Danh sách toàn bộ project và thời gian cập nhật
├── README.txt                   # Ghi chú nhanh về thư mục lưu trữ
└── <tên_project>/
    ├── project.json             # Cấu hình project (topModule, simTop, part)
    ├── <tên_project>.xpr        # File project tương thích AMD Vivado Desktop
    ├── src/                     # Các file Verilog / SystemVerilog (.v, .sv)
    ├── ip/                      # Các IP được tạo từ Manage IP (.v, .veo, .xci)
    ├── constrs/                 # File ràng buộc chân Basys 3 (.xdc)
    └── sim/                     # File testbench mô phỏng (.v)
```

### Lưu ý quan trọng khi chuyển sang máy mới hoặc cài lại Windows

Bạn sẽ không bị mất bất kỳ dự án nào khi đổi máy hoặc xóa máy:

1. **Khi chạy Local (`1_CLICK_VIVADO_WEB.bat`) hoặc GitHub Codespaces:**
   - Mọi project bạn tạo, sửa, đổi tên hoặc xóa đều được đồng bộ trực tiếp vào thư mục `WEBverilog.FPGA/projects/` trên ổ cứng.
   - Khi chuyển máy, chỉ cần copy nguyên thư mục `projects/` (hoặc commit lên repo Git của bạn) đặt lại vào đúng vị trí `WEBverilog.FPGA/projects/`, hoặc **kéo thả nguyên thư mục `projects/` trực tiếp vào màn hình Start Page** để khôi phục toàn bộ.
2. **Khi chạy thuần trình duyệt trên GitHub Pages:**
   - Các project được tự động lưu bền vững trong **IndexedDB** của trình duyệt (đóng tab hoặc tắt máy không bị mất).
   - Bấm nút **Backup All Projects (.zip)** trên Start Page (hoặc `File -> Backup All Projects (.zip)`) để tải xuống 1 file nén duy nhất `WEBverilog-projects-backup.zip` chứa toàn bộ thư mục `projects/`.
   - Ngoài ra trên Chrome / Edge, bạn có thể bấm **Link Local projects/ Folder** để liên kết và đồng bộ trực tiếp xuống thư mục `projects/` trên ổ cứng.
3. **Khôi phục 100% trên máy mới chỉ bằng 1 thao tác kéo-thả:**
   - Mở Vivado 2025.2 Web IDE trên máy mới (Start Page).
   - **Kéo thả nguyên thư mục `projects/`** (hoặc file **`WEBverilog-projects-backup.zip`**, hoặc bất kỳ thư mục project Vivado `.xpr` nào) thả thẳng vào vùng **Recent Projects** trên Start Page.
   - Hệ thống sẽ tự động khôi phục toàn bộ danh sách project, mã nguồn Verilog, file `.xdc`, cấu hình IP `.xci` và danh sách **Recent Projects** y nguyên như trước khi xóa máy.

---

## Tổng Quan Tính Năng (Feature Matrix)

| Phân hệ (Subsystem) | Vivado 2025.2 Desktop | WEBverilog.FPGA (Vivado 2025.2 Web Studio) |
| :--- | :--- | :--- |
| **Start Page & Quản lý đa Project** | Quick Start, Tasks, Learning Center, Recent Projects | **AMD Vivado 2025.2 ML Edition Start Page**: `Create Project` Wizard 4 bước, `Open Project` (IndexedDB / thư mục `.xpr` / `.zip`), `Open Example Project` (10 dự án mẫu), `Recent Projects` (chuột phải Open / Rename / Duplicate / Export `.zip` / Delete), `File -> Close Project`, kéo-thả khôi phục toàn bộ workspace. |
| **Manage IP Studio** | IP Catalog + Customize IP | **IP Catalog 9 lõi IP Artix-7 / Basys 3** (`Clocking Wizard`, `Block Memory Generator`, `FIFO Generator`, `AXI UART Lite`, `Binary Counter`, `PWM Generator`, `Multiplier`, `Button Debouncer`, `4-Digit 7-Seg Controller`), cửa sổ **Customize IP** 2 khung có sơ đồ chân SVG cập nhật trực tiếp, tự sinh `.v` tổng hợp thật bằng Yosys + `.veo` template + `.xci` (nháy đúp để chỉnh lại thông số). |
| **Giao diện IDE** | Vivado 2025.2 GUI | `Flow Navigator`, `Project Summary`, `Sources` (Design / IP / Constraints / Sim + Xóa / Đổi tên / Import file local / Kéo-thả), `Design Runs`, `Tcl Console`, `Messages / DRC / Reports`, menu chuột phải desktop, Light & Dark Themes. |
| **Tổng hợp mạch Artix-7 (`xc7a35tcpg236-1`)** | `synth_design -part xc7a35tcpg236-1` | **Real Xilinx 7-Series Synthesis** (`synth_xilinx -family xc7`): `LUT1..LUT6` (`INIT` hex), `FDRE/FDCE/FDSE/FDPE`, `CARRY4`, `MUXF7/MUXF8`, `IBUF/OBUF/BUFG` + STA Logic Depth, Fmax, WNS/WHS. Chạy trong Web Worker riêng để không bao giờ treo trình duyệt. |
| **Sơ đồ nguyên lý (Schematic Viewer)** | Elaborated & Synthesized Schematic | **ELK.js Orthogonal RTL & Artix-7 Gate Schematic**: Chân cố định (`FIXED_POS`), dây vuông góc có nút giao, hiển thị mã `LUT INIT`, highlight dây, xuất SVG/PNG. |
| **Mô phỏng dạng sóng (Behavioral Sim)** | Vivado `xsim` | **Dual Engine**: C++ `iverilog`/`vvp` (Codespaces) + **Built-in IEEE-1364 4-State Simulator** (hỗ trợ `#delay`, `always @(posedge clk)`, `$display`, `$dumpvars`) + Waveform Viewer đa hệ cơ số, đo delta-T/MHz, xuất `.vcd`. |
| **Gán chân BGA & DRC (I/O Planning)** | Package Pin View + `.xdc` | **Bản đồ chân BGA `cpg236` (19x19, `A1..W19`)** tương tác trực tiếp + Bảng I/O Ports đồng bộ 2 chiều với `.xdc` + **Auto-Assign Basys 3 Pins** + Vivado DRC (`NSTD-1`, `UCIO-1`, `B3IO-1`, `Synth 8-327`, `TIMING-17`, `CDC-1`). |
| **Bo mạch ảo Virtual Basys 3** | Cần bo mạch vật lý & cáp JTAG | **Cycle-Accurate JIT-Compiled Virtual Digilent Basys 3**: 16 Switch, 16 LED PWM, 4 LED 7 đoạn Active-Low (có cảnh báo lem sáng Ghosting), 5 nút nhấn có nhiễu dội 2.5 ms, màn hình VGA 640x480@60Hz, cổng USB-UART 115200 8N1 hai chiều, 4 PMOD, Virtual ILA và Smart Prescaler Turbo. |
| **Xuất dự án sang Vivado Desktop** | Native `.xpr` | **Export Vivado Project (.xpr + .zip)** và **Export Vivado 2025.2 Tcl Bundle** để mở lại trên Vivado Desktop và nạp bitstream `.bit` ra mạch thật. |

---

## 10 Dự Án Mẫu Tích Hợp Sẵn (Built-in Verified Example Projects)

Chọn từ màn hình Start Page (`Open Example Project`) hoặc thanh chọn nhanh `Basys 3 Demo`:

### Nhóm A: 6 Dự Án Tham Chiếu Digilent Basys 3
1. **`basys3_alu_7seg`** (Mặc định) - ALU 16-Switch + 4 LED 7 đoạn Hex quét đa hợp Active-Low + 16 LED trạng thái và cờ báo.
2. **`basys3_stopwatch_debounce`** - Đồng hồ bấm giờ 4 chữ số + mạch chống dội nút nhấn cơ học (`BTNC`/`BTNU`/`BTNR`).
3. **`basys3_pwm_knight_rider`** - Hiệu ứng dải sáng đuổi 16 LED điều chế độ rộng xung PWM mượt.
4. **`basys3_vga_bars_pong`** - Bộ tạo tín hiệu VGA 640x480@60Hz (25 MHz pixel clock) hiển thị dải màu và khối đồ họa điều khiển bằng nút nhấn.
5. **`basys3_uart_echo`** - Bộ thu phát UART phần cứng 115200 8N1 tự động gửi chuỗi chào mừng và phản hồi (echo) ký tự từ Serial Terminal.
6. **`basys3_traffic_fsm`** - Máy trạng thái Moore điều khiển đèn giao thông 4 hướng kết hợp đếm ngược 7 đoạn và cảm biến ưu tiên.

### Nhóm B: 3 Bài Tập Huấn Luyện Cuộc Thi Voicebridge
7. **`voicebridge_div4`** - **Bài 1: Phát hiện số chia hết cho 4** (`Divisible_by_N`, `Divisible_tb`, `constraints.xdc`, `SW0..SW3 -> LD0`).
8. **`voicebridge_led_multi_freq`** - **Bài 2: LED nhấp nháy 4 tốc độ 1 / 2 / 4 / 8 Hz** (`led_blink_multi_freq` với bộ đồng bộ 2-FF chống metastability, bộ chia 50M tương thích Smart Prescaler Turbo, `SW4` reset, `SW1..SW0` chọn tốc độ).
9. **`voicebridge_uart_rx`** - **Bài 3: UART RX 115200 8N1 & FSM** (`uart_top_2` gọi `clk_mod` + `uart_rx_2`, test trực tiếp trên UART Terminal tích hợp với các ký tự `@` -> `0x40`, `q` -> `0x71`, `|` -> `0x7C` lên 8 LED `LD7..LD0`).

### Nhóm C: Hệ Thống Vi Xử Lý Nhúng RISC-V (Port Từ `project_2`)
10. **`microblaze_v_basys3_soc`** - **MicroBlaze-V Preset: RV32I Mini SoC cho Basys 3** (`microblaze_v_preset_wrapper`, `microblaze_rv32i_core`, `axi_periph_bus`): Tái tạo kiến trúc hệ thống MicroBlaze-V (`project_2`) bằng Verilog thuần tổng hợp 100% trên Yosys (CPU RV32I + ROM chương trình + `axi_gpio` + `axi_timer` + `axi_uartlite` 115200 + 7-seg). Khi khởi động trên Basys 3 ảo sẽ in chuỗi `"MB-V OK"` ra UART Terminal, phản chiếu `SW[15:0]` lên LED/7-seg và echo ký tự UART.

---

## Phím Tắt Nhanh (Keyboard Shortcuts)

| Phím tắt | Chức năng |
| :--- | :--- |
| `Ctrl + S` | Lưu dự án hiện tại vào `projects/` và bộ nhớ trình duyệt |
| `Ctrl + N` | Thêm / tạo file nguồn mới |
| `Ctrl + I` | Import file từ máy tính (`.v`, `.sv`, `.xdc`, `.xci`) |
| `Ctrl + /` | Bật / tắt comment dòng code trong Editor |
| `Ctrl + K` | Đưa con trỏ vào ô tìm kiếm lệnh nhanh (`Quick Access`) |
| `Delete` / `F2` (trong `Sources`) | Xóa hoặc đổi tên file đang chọn |
| `Shift + F11` | Chạy tổng hợp mạch Artix-7 (`Run Synthesis`) |

---

## Tham Chiếu Lệnh Tcl Console

| Câu lệnh Tcl | Mô tả |
| :--- | :--- |
| `help` | Liệt kê toàn bộ lệnh Tcl được hỗ trợ |
| `create_project <name>` / `open_project <name>` / `list_projects` | Tạo, mở và liệt kê các project ngay từ Tcl Console |
| `synth_design -top <module> -part xc7a35tcpg236-1` | Tổng hợp mạch RTL sang phần tử nguyên thủy AMD Artix-7 |
| `launch_runs synth_1` / `launch_runs impl_1` | Chạy `synth_1` hoặc `impl_1` và cập nhật bảng `Design Runs` |
| `write_bitstream` / `program_hw_devices` | Tạo bitstream ảo và nạp lên bo **Virtual Digilent Basys 3** |
| `launch_simulation` | Chạy mô phỏng testbench và mở cửa sổ dạng sóng `.vcd` |
| `report_utilization` / `report_timing_summary` / `report_drc` | In báo cáo tài nguyên, STA timing và kiểm tra DRC |
| `auto_assign_pins` | Tự động gán chân chuẩn Basys 3 cho các cổng module đỉnh |
| `clear` | Xóa màn hình Tcl Console |

---

## Cấu Trúc Thư Mục (Repository Structure)

```text
WEBverilog.FPGA/
├── .devcontainer/
│   └── devcontainer.json          # 1-Click GitHub Codespaces (Node 22 + C++ yosys/iverilog/verilator)
├── .github/workflows/
│   ├── ci-verify.yml              # Kiểm thử tự động khi push & pull_request
│   └── deploy-pages.yml           # Triển khai tự động bản WASM lên GitHub Pages
├── 1_CLICK_VIVADO_WEB.bat         # Windows 1-Click Auto-Installer & Launcher
├── 1_click_vivado_web.sh          # Linux / macOS / Codespaces 1-Click Launcher
├── projects/                      # THƯ MỤC LƯU TRỮ TOÀN BỘ DỰ ÁN NGƯỜI DÙNG (kéo-thả để khôi phục)
│   ├── workspace-manifest.json
│   └── README.txt
├── public/                        # Static Web IDE & WebAssembly Client (GitHub Pages ready)
│   ├── index.html                 # Khung giao diện Vivado 2025.2 Web Studio + Start Page
│   ├── styles/                    # vivado-theme.css, basys3-board.css, start-page-ip.css
│   └── js/
│       ├── core/                  # basys3-db, yosys-compile, yosys-worker, jit-sim-engine, behavioral-sim, project-store
│       ├── hardware/              # Virtual Basys 3 PCB UI, VGA 640x480, UART 115200, PMOD Inspector
│       ├── ui/                    # start-page, manage-ip-studio, vivado-context-menu, schematic, waveform, pin-planner, app-main
│       └── examples/              # 10 dự án mẫu Basys 3 (6 demo + 3 Voicebridge + MicroBlaze-V RV32I SoC)
├── server/                        # Hybrid Node.js HTTP/WebSocket Server (port 8080)
│   ├── index.js                   # Static + WASM MIME + /api/projects CRUD + /api/synthesize + /api/simulate
│   └── toolchains.js              # Phát hiện & gọi Native C++ Yosys / Icarus Verilog / Vivado CLI
└── tests/
    └── verify-all.mjs             # Bộ kiểm thử tự động toàn diện
```

---

## Kiểm Thử Tự Động (Verification)

```bash
npm test
```

Chạy toàn bộ `tests/verify-all.mjs` để xác minh cơ sở dữ liệu chân BGA `cpg236`, DRC, cả 10 dự án mẫu Behavioral Sim, tổng hợp Artix-7 XC7, ELK.js Schematic, mô phỏng JIT chu kỳ xung nhịp, UART 115200, API `/api/projects`, ZIP backup/restore, Start Page và Manage IP Catalog 9 lõi IP.
