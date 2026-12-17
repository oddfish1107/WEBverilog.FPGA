# 📝 PATCH NOTES — WEBverilog.FPGA (Vivado 2025.2 Web IDE + Virtual Digilent Basys 3)

Nhật ký cập nhật đầy đủ các tính năng, sửa lỗi và kết quả kiểm chứng thực tế của hệ thống.

---

## v2025.2.2 — 2026-12-18 (Desktop Vivado UX: Xóa file, Import file, Đóng/Mở Dropdown & Chuột phải Native)

### ✨ Tính năng & Sửa lỗi lớn
- **Quản lý file hoàn chỉnh trong `Sources` (`Design Sources`, `Constraints`, `Simulation Sources`):**
  - Thêm nút **Xóa file (`🗑`)** trực tiếp trên từng dòng file trong `Sources` + phím tắt **`Delete`**, kèm hộp thoại xác nhận chuẩn Vivado, tự đóng tab đang mở, tự chọn lại `Top Module` / `Sim Top` mới và lưu `localStorage`.
  - Hỗ trợ thêm **Đổi tên (`F2`)**, **Nhân bản file**, **Tải xuống file lẻ**, và luôn hiển thị cả file `.v` mới/lỗi cú pháp trong Hierarchy để không bao giờ bị mất dấu file.
- **Import file thật từ máy tính & Kéo-thả trực tiếp (`.v / .sv / .vh / .xdc / .mem / .hex`):**
  - Nâng cấp **Add Sources** thành hộp thoại 2 tab chuẩn Vivado (**Import Existing Files** có vùng kéo-thả + chọn nhiều file + tự nhận diện loại `src / constraints / sim` + tùy chọn tự đặt làm Top Module | **Create New File**).
  - Thêm nút **`📂` Import** ngay trên thanh công cụ `Sources`, menu `File → Import Existing Local Files (Ctrl+I)`, và hỗ trợ **kéo-thả file từ máy tính thẳng vào khung `Sources` hoặc `Code Editor`**.
- **Sửa toàn bộ các hộp xổ xuống (Drop-box) & Mục đóng mở:**
  - **Thanh Menu trên (`File / Edit / Flow / Tools / Reports / Window / Layout / View / Help`)**: Sửa selector `.menu-root`, mở chuẩn khi click, rê chuột chuyển mượt sang menu bên cạnh khi đang mở, đóng bằng `Esc` hoặc click ra ngoài.
  - **Flow Navigator**: Sửa class `.is-collapsed` cho toàn bộ 7 nhóm lớn, nối nút `⇕` trên thanh tiêu đề để Mở tất cả / Thu gọn tất cả, và thêm mũi tên đóng/mở riêng cho từng mục con (`Open Elaborated/Synthesized/Implemented/Hardware`).
  - **Cây `Sources`**: Bấm trực tiếp vào từng thư mục (`Design Sources`, `Constraints`, `Simulation Sources`) để đóng/mở độc lập từng mục.
- **Menu chuột phải chuẩn phần mềm AMD Vivado 2025.2 desktop (`public/js/ui/vivado-context-menu.js`):**
  - Chặn hoàn toàn menu chuột phải mặc định của trình duyệt trên toàn bộ IDE (vẫn giữ nút chuột phải giữ chốt nút Basys 3, con trỏ C2 trên Waveform và `Shift+Alt+Right-Click` cho DevTools).
  - Tự động hiển thị bộ lệnh đúng ngữ cảnh tại: **Sources file/module**, **Sources folder**, **Code Editor** (`Cut/Copy/Paste/Select All/Toggle Comment Ctrl+//Insert Template/Lint/Synth/Sim`), **Design Runs** (`Launch Synth/Impl/Bitgen/Reset Runs`), **Messages/Log/Tcl Console**, **Hardware Manager**, và **Flow Navigator / Project Summary**.

### ✅ Kiểm chứng
- `npm test`: **13 / 13 PASS**.
- Kiểm thử trình duyệt thực tế (`http://127.0.0.1:8080`): **5 / 5 hạng mục PASS, 0 lỗi JS Console, 0 lỗi mạng** (đóng/mở mọi dropdown, upload `led_blink.v` thật, chuột phải trên Sources/Editor/Design Runs, và xóa file sạch khỏi dự án).

---

## v2025.2.1 — 2026-12-18 (Hotfix Trình Duyệt & UX WebAssembly)

### 🚀 Cải tiến & Sửa lỗi lớn từ kiểm thử trực tiếp trên GitHub Pages
- **Chống đơ trình duyệt 100% khi tổng hợp WebAssembly (`public/js/core/yosys-worker.js`):**
  - Chuyển toàn bộ `@yowasp/yosys` WASM (~79 MB) sang chạy trong **Module Web Worker** tách biệt khỏi Main Thread UI — trình duyệt không còn bị treo/đứng hình 45–60s ở lần bấm *Run Synthesis* đầu tiên.
  - Hiển thị trực tiếp tiến độ tải `%` (`Loading WASM 0% → 100%` + dung lượng MB) ngay trên góc phải & thanh trạng thái dưới cùng.
  - Tự động kiểm tra hỗ trợ `WebAssembly.Suspending` (JSPI) của trình duyệt và thông báo rõ nếu trình duyệt cũ/Firefox/Safari chưa hỗ trợ (gợi ý dùng Chrome/Edge ≥ 137 hoặc bản Codespaces).
- **1-Click `Set Top` & Hộp thoại tự động gán chân DRC (`public/js/ui/app-main.js`):**
  - Thêm nút **`Set Top`** ngay cạnh từng module trong cây `Sources` (không cần mở Settings tìm chỗ đổi Top Module).
  - Khi bấm *Open Hardware Manager* mà quên gán chân `.xdc`, tự bật hộp thoại **1-Click ✨ Auto-Assign Basys 3 Pins & Tiếp tục** thay vì dừng im lặng ở bảng Messages.
- **Sửa lỗi log & giao diện gây hiểu nhầm:**
  - Sửa log `[Bitgen]` in nhầm `(0 gates, 0 FFs)` → hiển thị đúng `numCombCells` & `numFfCells`.
  - Sửa tiêu đề Hardware Manager bị lặp đuôi `.bit.bit`.
  - Lọc bỏ cảnh báo nhiễu nội bộ `Detected loop at $auto$alumacc...` của Yosys khi tổng hợp bộ đếm cộng.
  - Sửa dropdown chọn dự án mẫu (`#demo-project-select`) không bị tràn chữ xuống thanh công cụ.

---

## v2025.2.0 — 2026-12-17 (Bản phát hành hoàn chỉnh — Verified End-to-End)

### ✨ Tính năng mới hoàn thiện
- **Giao diện chuẩn AMD Vivado 2025.2 Desktop (Light & Dark Mode)** — Reverse-engineered trực tiếp từ bố cục Vivado 2025.2 (`layouts/project.layout`, `ioplanning.layout`, `simulation.layout`, `hardwaremanager.layout`, `dashboard/gadgets.json`):
  - `Flow Navigator` thu gọn/mở rộng đầy đủ 7 nhóm (`Project Manager`, `IP Integrator`, `Simulation`, `RTL Analysis`, `Synthesis`, `Implementation`, `Program and Debug`).
  - Cây `Sources` (`Hierarchy | Libraries | Compile Order`), khung `Properties`, `Project Summary` (`Overview | Dashboard` với biểu đồ LUT/FF/BRAM/DSP/IOB), trình soạn thảo Verilog/XDC đa tab có số dòng (`app-main.js`), 4 thanh kéo giãn chia khung (split-pane resizer), `Quick Access (Ctrl+K)`, `IP Integrator Block Design`, `Language Templates`, và `IP Catalog` sinh code IP tổng hợp được (`clk_wiz_0`, `blk_mem_gen_0`, `dist_mem_gen_0`, `axi_uartlite_simple`, `seg7_mux_ip`).
  - Khung đáy 5 tab chuẩn Vivado: `Tcl Console` (hỗ trợ gõ lệnh trực tiếp `synth_design`, `launch_runs`, `launch_simulation`, `report_utilization`, `report_timing_summary`, `report_drc`, `set_property PACKAGE_PIN ...`), `Messages` (bấm vào lỗi nhảy đúng dòng code), `Log`, `Reports`, và `Design Runs` (`synth_1` / `impl_1`).
- **Lõi Tổng hợp Artix-7 (`xc7a35tcpg236-1`) & Static Timing (`public/js/core/yosys-compile.js`)**:
  - Chạy `synth_xilinx -family xc7` cả ở chế độ **Native C++ Yosys** (trên GitHub Codespaces) lẫn **100% WebAssembly trong trình duyệt (`@yowasp/yosys` 0.71)** với techmap `gate2lut` + `opt_lut` nội bộ (không cần binary `abc` rời).
  - Tự động tính `Utilization` (`LUT1..6`, `FDRE/FDCE/FDSE/FDPE`, `CARRY4`, `MUXF7/8`, `RAMB`, `DSP48E1`, `IOB`, `BUFG`), `Timing STA` (`WNS`, `TNS`, `WHS`, `THS`, `Fmax`, `Logic Depth`, `Critical Path`), công suất `Power`, và `DRC` chuẩn Vivado (`DRC NSTD-1`, `DRC UCIO-1`, `DRC B3IO-1`, `Synth 8-327`, `TIMING-17`).
- **Lõi Mô phỏng Verilog IEEE-1364 4 trạng thái (`0/1/X/Z`) & VCD (`public/js/core/behavioral-sim.js`)**:
  - Tự động dùng `iverilog + vvp` bản C++ khi chạy trong Codespaces và tự chuyển mượt sang trình thông dịch **Pure-JS IEEE-1364 Event-Driven 4-state** (đúng hàng đợi Non-Blocking `<=`, truyền `X`/`Z`, `#delay`, `generate`, `$readmemh`, `$display/$monitor`, xuất/đọc `.vcd`) khi chạy offline / GitHub Pages.
- **Lõi Mô phỏng Netlist JIT Cycle-Accurate (`public/js/core/jit-sim-engine.js`)**:
  - Biên dịch netlist Yosys sang hàm JIT JavaScript chạy **1.0 – 4.45 MHz chu kỳ/giây** trên trình duyệt.
  - Hỗ trợ đồng hồ chia tần nội bộ (`always @(posedge slow_clk)`), tích hợp độ sáng PWM 16 LED, mô phỏng quét đa hợp 4 LED 7 đoạn **Active-Low** kèm cảnh báo chập bóng (`Ghosting Warning`), mô phỏng độ dội cơ học nút nhấn **2.5 ms (`Button Bounce`)**, chế độ **Smart Prescaler Turbo**, luồng pixel VGA 25 MHz, UART 8N1 chính xác từng bit, và **Virtual ILA Logic Analyzer**.
- **Bo Digilent Basys 3 Ảo & Ngoại vi đầy đủ (`basys3-board-ui.js`, `basys3-vga-uart.js`)**:
  - 16 Switch (`SW0..15`), 16 SMD LED PWM (`LD0..15`), 5 nút nhấn (`BTNU/L/C/R/D` hỗ trợ giữ/chốt & phím mũi tên), 4 LED 7 đoạn Active-Low, màn hình **VGA 640×480 @ 60Hz** khóa xung `Hsync`/`Vsync`, **USB-UART Terminal (`115200 baud 8N1`)**, và **PMOD Inspector (`JA/JB/JC/JXADC`)**.
- **Sơ đồ mạch ELK.js & Xem sóng kiểu `xsim` & Bản đồ chân `cpg236`**:
  - `schematic-viewer.js`: Sơ đồ trực giao cho cả **Elaborated RTL** và **Synthesized Artix-7 (`LUT` + `INIT`, `FDRE`, `CARRY4`)**, highlight dây, xuất `.SVG` / `.PNG`.
  - `waveform-viewer.js`: Sóng đa tầng, bung từng bit bus, 2 con trỏ đo `Δt` + tần số `MHz`, đổi hệ cơ số (`Hex/Bin/Unsigned/Signed/ASCII`), tải `.vcd`.
  - `pin-planner-tcl.js` + `basys3-db.js`: Toàn bộ 105 chân Basys 3, lưới BGA `19×19` (`A1..W19`), 1-click *Auto-Assign Basys 3 Pins* tự sinh `constraints/basys3.xdc`.
- **6 Dự án mẫu Basys 3 chuẩn phần cứng (`public/js/examples/demo-projects.js`)**:
  1. `basys3_alu_7seg` — ALU 16-Switch + 4-Digit 7-Seg + 16 LED
  2. `basys3_stopwatch_debounce` — Đồng hồ bấm giờ + Chống dội phím phần cứng
  3. `basys3_pwm_knight_rider` — Quét 16 LED PWM mờ dần mượt mà
  4. `basys3_vga_bars_pong` — Bộ điều khiển VGA 640×480@60Hz (Color Bars + Pong)
  5. `basys3_uart_echo` — UART 115200-Baud 8N1 phát `"BASYS3 READY!\r\n"` & Echo phần cứng
  6. `basys3_traffic_fsm` — Máy trạng thái Moore điều khiển đèn giao thông 4 hướng
- **Triển khai 1 Lần Bấm Duy Nhất (True 1-Click)**:
  - **GitHub Codespaces** (`.devcontainer/devcontainer.json`): Tự cài `yosys + iverilog + verilator + npm`, tự bật server cổng `8080`, tự mở trình duyệt ngay khi mở Codespace.
  - **GitHub Pages** (`.github/workflows/deploy-pages.yml`): Tự đóng gói `public/` + `@yowasp/yosys` WASM để mở trực tiếp trên web không cần cài gì.
  - **Desktop Local**: Double-click `1_CLICK_VIVADO_WEB.bat` (Windows) hoặc `./1_click_vivado_web.sh` (Linux/macOS).

### 🐛 Sửa lỗi đã xử lý trong quá trình kiểm thử
- Sửa lỗi escape chuỗi `\r\n` / `\n` trong comment Verilog của dự án mẫu `basys3_uart_echo` (`public/js/examples/demo-projects.js`).
- Sửa lỗi trùng dấu tích `✓ ✓` trên thanh trạng thái góc phải (`public/js/ui/app-main.js`).
- Bổ sung responsive overflow cho thanh menu ở màn hình nhỏ `<960px` (`public/styles/vivado-theme.css`).
- Sửa lỗi cú pháp cắt ngang trước đó ở `public/js/ui/pin-planner-tcl.js`.

### ✅ Kết quả kiểm chứng tự động & Trình duyệt thực tế
- **`npm test` (`tests/verify-all.mjs`)**: **13 / 13 PASS, 0 FAIL** (tất cả 6/6 testbench demo, tổng hợp Artix-7 XC7 + 0 DRC, vẽ Schematic RTL & XC7, mô phỏng JIT ALU 7-Seg & UART 115200 `"BASYS3 READY!\r\n"` + Echo `'X'`, kiểm thử toàn bộ HTTP API server).
- **Kiểm tra trực tiếp trên trình duyệt (`http://127.0.0.1:8080`)**: **0 lỗi JS Console, 0 lỗi mạng (16/16 HTTP 200)**; gạt `SW0` & `SW4` trên Basys 3 ảo tính `1 + 1 = 2` sáng đúng LED `LD15/LD12/LD1` (`0x9002`) và LED 7 đoạn `1 1 . 0 2`, Virtual ILA bắt sóng realtime mượt mà.

---

## v2025.2.0-alpha.1 — 2026-12-17 20:12
- Khởi tạo kiến trúc hợp đồng module (`docs/ARCHITECTURE_CONTRACTS.md`), kiểm chứng `@yowasp/yosys` 0.71 chạy `synth_xilinx -family xc7` hoàn toàn trong WASM, xây dựng lớp nền Basys 3 DB, UI Vivado, Schematic, Waveform, Backend và bộ cài đặt 1-click.
