# PATCH NOTES - WEBverilog.FPGA (Vivado 2025.2 Web IDE + Virtual Digilent Basys 3)

Nhật ký cập nhật đầy đủ các tính năng, sửa lỗi và kết quả kiểm chứng thực tế của hệ thống.

---

## v2025.14.0 - 2026-12-29 (Vivado Schematic: Bo Giai Ma $paramod, Header Khong Tran Chu & Mo Rong Phan Cap Tai Cho [+] / [-] De Quy)

### Tinh nang & Sua loi quan trong
- **Bo giai ma ten module tham so hoa Yosys `$paramod` (`parseYosysModuleType` trong `public/js/ui/schematic-viewer.js`):**
  - Chuyen doi sach se cac ten noi bo Yosys dang `$paramod\debounce\COUNT_MAX=s32'00000000000011110100001001000000` hoac `$paramod$deadbeef1234\audio_player` thanh ten module goc gon gang (`debounce`, `audio_player`) cung chuoi tham so thap phan doc duoc (`COUNT_MAX=1000000`).
  - Loai bo hoan toan hien tuong in chuoi nhi phan `$paramod` / `s32'000...` tran ra ngoai khoi module tren so do Elaborated RTL.
- **Chong tran chu header & nhan khoi chuan Vivado (`Zero-Overflow Headers`, `public/js/ui/schematic-viewer.js`):**
  - Ap dung `<clipPath>` theo tung khoi va cat gon chuoi thong minh (`ellipsis`) cho thanh tieu de, ten thuc the va huy hieu tham so de chu khong bao gio tran vien khoi du ten dai hay tham so nhieu bit.
- **Mo rong / thu gon module con tai cho de quy nhieu tang (`[+] / [-] In-Place Hierarchical Expansion`, `public/js/ui/schematic-viewer.js`):**
  - Bo sung nut bam truc tiep `[+]` / `[-]` (`.vsch-hier-toggle`) ngay tren thanh tieu de khoi phan cap (`meta.family === 'hier'`, `isExpandableSubmodule`) de mo rong truc tiep mach noi bo cua submodule trong khung chua `.vsch-hier-container` (`data-expanded="true"`) ngay tren cung so do ELK ma khong mat ngu canh mach ben ngoai.
  - Ho tro mo rong de quy nhieu tang (vi du `u_player` -> `u_player/u_rx`) voi bo cuc ELK phan cap tu dong tinh lai kich thuoc khung chua va dinh tuyen day noi chinh xac, dong thoi giu nguyen kha nang thu gon lai ve khoi don bat ky luc nao.
- **Mo rong bo kiem thu tu dong (`tests/verify-all.mjs`):**
  - Bo sung **Test #26** tai su dung ket qua tong hop Demo #15 (`ducduy_voicebridge_v1` / `voicebridge_top`) de kiem chung `parseYosysModuleType`, nhan module `u_db_btnU` (`meta.family === 'hier'`, `meta.badge === 'debounce'`, khong tran `$paramod` ra `<text>`), SVG `<clipPath>` + `vsch-hier-toggle`, mo rong tai cho 1 tang (`u_db_btnU`, `u_player`) va mo rong de quy nhieu tang (`u_player`, `u_player/u_rx`).

---

## v2025.13.0 - 2026-12-24 (Du An Mau #15 ducduyhsme VoiceBridge V1: 12 Module RTL, So Do Breadboard 21 Day 0-Overlap & Tong Hop Yosys)

### Tinh nang moi
- **Bo sung Example Project #15 `ducduy_voicebridge_v1` (`public/js/examples/demo-projects.js`):**
  - Tich hop tron bo du an phan cung **ducduyhsme VoiceBridge V1** cho bo **Digilent Basys 3** gom **14 tep nguon** (`12` module Verilog RTL tong hop duoc voi top-level `voicebridge_top`, `1` tep rang buoc chan vat ly `XDC`, va `1` testbench tu kiem tra `tb_voicebridge_top`).
  - Lien ket tu dong voi preset dau day Breadboard **`ducduy_voicebridge_v1`** de mo du an la co san ca ma RTL lan phan cung ao dong bo.
- **Bo sung Preset Breadboard 21 day `ducduy_voicebridge_v1` chuan phan cung (`public/js/hardware/breadboard-engine.js`, `public/js/hardware/virtual-breadboard-ui.js`):**
  - Cam san **`INMP441`** tai cot `14` va **`MAX98357A`** tai cot `36` tren Breadboard cung loa 8 Ohm, nguon 5V ngoai + Common GND, va man hinh **LCD1602 I2C**.
  - Dat **0 loi ERC**, **0 ngan mach**, tat ca ngoai vi (`INMP441`, `MAX98357A`, `Loa 8 Ohm`, `LCD1602 I2C`) san sang hoat dong, va **0 doan day trung nhau** qua bo dinh tuyen vuong goc `routeAllWiresOrthogonal`.
- **Mo rong bo kiem thu tu dong (`tests/verify-all.mjs`):**
  - Cap nhat kiem tra tong so du an mau `DEMO_PROJECTS.length === 15` trong Test #18 va tu dong chay mo phong hanh vi `tb_voicebridge_top` trong Test #3.
  - Bo sung **Test #25** kiem chung day du cau truc 14 tep cua Demo #15, preset Breadboard 21 day (`INMP441 @ col 14`, `MAX98357A @ col 36`, ERC sach), bo dinh tuyen 0-overlap, va tong hop Yosys Artix-7 tao `simJson` chua module `voicebridge_top`.

---

## v2025.12.0 - 2026-12-22 (VoiceBridge Live Translator EN <-> VI Truc Tiep Tren Web + Driver Verilog I2C LCD1602 Cho Example #14)

### Tinh nang moi
- **Bo dich ngon ngu thoi gian thuc `VoiceBridge AI` (`EN -> VI` & `VI -> EN`) ngay trong Breadboard Lab (`public/js/hardware/voicebridge-translator.js`, `public/js/hardware/virtual-breadboard-ui.js`):**
  - Ho tro **Voice Translate** truc tiep qua trinh duyet (`Web Speech API` `en-US` / `vi-VN`) dong bo tu dong voi `Live Browser Mic` de den VU `LD0–LD6` nhay theo giong noi, kem o nhap cau van ban va menu **`Quick Phrases...`** thu nhanh 1 click.
  - Bo dich 2 tang: dich online truc tiep (`MyMemory` CORS) va du phong tu dien ngoai tuyen **0 ms** (`EN <-> VI`) bao dam luon dich chinh xac ke ca khi mat mang.
  - Bo chuyen tieng Viet co dau sang chuan ASCII HD44780 (`stripVietnameseAccents`) va tu dong xuong dong thong minh 2x16 ky tu cho man hinh **LCD1602 I2C**.
  - Khoa chat theo phan cung thuc tren Breadboard: chi hien chu len **LCD1602** khi mach LCD da noi du `3.3V`, `GND`, `JB1/SCL`, `JB2/SDA` (truyen qua xung bit-banged I2C `0x27` thuc su trong `BreadboardDeviceRuntime.writeHostLcdText` + Web Worker), va chi phat giong doc **TTS (`vi-VN` / `en-US`)** + xung VU/oscilloscope khi `MAX98357A`, `5V PSU` va `Loa 8 Ohm` da noi dung.
- **Nang cap Example #14 (`14. VoiceBridge Full-Wired Audio + LCD + Live EN-VI Translator`) voi module Verilog `src/lcd1602_i2c_driver.v` (`public/js/examples/demo-projects.js`):**
  - Bo sung driver I2C PCF8574 (`0x27`, 4-bit HD44780) bang Verilog thuan noi ra chan vat ly **`JB1` (`A14` = `jb_scl`)** va **`JB2` (`A16` = `jb_sda`)** trong `basys3_mic_top.v` va `constraints/basys3_mic.xdc`.
  - Ngay sau khi nap `.bit` va chay FPGA ao, chinh chip Basys 3 tu xuat xung I2C hien banner `"VoiceBridge 2026"` / `"EN<->VI Ready!"` len LCD1602 tren Breadboard.

---

## v2025.11.2 - 2026-12-22 (Luu Du An Mau #14 Full 21 Day + Code Basys 3 San Chay & Nut Save as Example)

### Tinh nang moi
- **Bo sung Example Project #14 `basys3_voicebridge_full_wired` (`public/js/examples/demo-projects.js`, `public/js/ui/app-main.js`):**
  - Ten hien thi: **`14. VoiceBridge Full-Wired Audio + LCD Lab (21 Wires + Code Ready)`** — gom tron ven ma Verilog/XDC/Testbench thu am song cong (`basys3_mic_top`, `i2s_master`, `vu_meter`, `audio_uart_bridge`, `basys3_mic.xdc`) dang nap tren Basys 3 cung so do **21 day Breadboard day du** (`INMP441 @ c14e`, `MAX98357A @ c36f`, Loa 8 Ohm, Nguon 5V, LCD1602 I2C + Bo den PCF8574).
  - Tu dong nap luon ca code lan 21 day Breadboard ngay khi chon tu menu `Basys 3 Demo` hoac hop thoai `Open Example Project`.
- **Bo sung nut `Save as Example` (`#vbb-btn-save-example`) & `exportLayoutSnapshot` / `importLayoutSnapshot` (`public/js/hardware/virtual-breadboard-ui.js`, `public/js/ui/app-main.js`):**
  - Cho phep luu truc tiep ma Verilog/XDC hien tai ket hop toan bo day noi va vi tri linh kien tren Breadboard thanh mot Example Project moi ngay trong danh sach demo va `ProjectStore`.

---

## v2025.11.1 - 2026-12-22 (Stream Loa Lien Tuc Khong Ngat Quang, Nghe Truoc WAV/MP3 Ngay Khi Tai Len & Sua Dut Diem Thu Giong Noi Truc Tiep Live Browser Mic)

### Sua loi & Nang cap am thanh Breadboard Lab
- **Sua dut diem che do thu giong noi truc tiep `Live Browser Mic` (`public/js/hardware/breadboard-engine.js`, `public/js/hardware/virtual-breadboard-ui.js`, `public/js/core/fpga-sim-worker.js`, `public/js/core/fpga-worker-client.js`):**
  - Bo sung `await ctx.resume()` ngay sau khi khoi tao `AudioContext` (khac phuc loi Chrome/Edge treo o trang thai `suspended` khien `onaudioprocess` khong bao gio chay), bat loc tieng on/vong (`echoCancellation`, `noiseSuppression`, `autoGainControl`) va tach duong capture qua `Gain(0)`.
  - Bo sung bo dem truc tiep do tre thap `_liveMicChunk` + tien khuech dai mem `tanh(s * 2.4)` trong `BreadboardDeviceRuntime` de giong noi tu micro laptop hien ngay len thanh VU INMP441, den `LED0–6`, `LED8–14` va oscilloscope `MAX98357A` khong bi tre 1.36 giay.
  - Bo sung cong monitor giong noi thoi gian thuc duoc khoa chat theo trang thai phan cung that (chi mo am khi `Stream Speaker: ON` + du `INMP441 OK` + `MAX98357A OK` + `Loa 8 Ohm OK` + `5V PSU ON` + FPGA dang xuat khung I2S; dut day hoac tat nguon 5V la ngat tieng tuc thi) va huy hieu trang thai `#vbb-mic-status-pill` (`MIC LIVE` / `Mic Denied`).
- **Stream loa lien tuc (`Stream Speaker: ON/OFF`) khong bi dung sau 1 doan ngan (`public/js/hardware/virtual-breadboard-ui.js`, `public/js/core/fpga-worker-client.js`):**
  - Mo rong ring buffer PCM tu Worker len `32768` mau + su kien `onSpeakerPcm` ket hop bo phat `ScriptProcessorNode` lien tuc (`#vbb-btn-stream-spk`) co noi suy chong dut quang va crossfade 32 mau chong tieng tach/no (van giu nut `Play Burst` ben canh).
- **Nghe truoc WAV/MP3 ngay khi tai len (`#vbb-btn-preview-audio`):**
  - Khi tai file `.wav`/`.mp3`, tu dong hien ten file + thoi luong trong danh sach nguon Mic (`Clip: <ten> (<giay>s)`), bao toan clip qua `Reset (GSR)`, kich hoat nut **`Preview Clip` / `Stop Preview`** va phat nghe truoc ngay lap tuc.

---

## v2025.11.0 - 2026-12-22 (Sua Dung Chieu Vat Ly Cong Pmod JA Basys 3, Bam Chan Xuyen Day Khong Bi Chan, Tu Dong Chia Mau Day Auto-Color & Keo Sap Xep / Cam Lai Dau Moi Day)

### Tinh nang & Sua loi quan trong
- **Sua dung chieu vat ly 180 do cua cong Pmod `JA` tren Digilent Basys 3 (`public/js/hardware/breadboard-components-svg.js`, `public/js/hardware/breadboard-engine.js`):**
  - Xep dung thu tu thuc te tren bo Basys 3: hang tren cung la `3V3` (`JA6` trong / `JA12` ngoai), tiep theo la `GND` (`JA5` / `JA11`), va 4 hang I/O di tu duoi len tren voi **`JA1` o goc duoi cung ben phai (cot trong)** va **`JA7` o goc duoi cung ben trai (cot ngoai)** kem dau tam giac ky hieu chan so `1` va den LED bao tin hieu khop dung tung hang.
  - Tinh chinh vung tranh cham chan trong `routeAllWiresOrthogonal` de toan bo 21 day preset `Full VoiceBridge` voi chieu `JA` moi dat **0 doan day trung nhau**.
- **Bam chan noi day xuyen qua cac day cu — khong bao gio bi day khac chan chuot (`public/js/hardware/virtual-breadboard-ui.js`):**
  - Bo sung hit-test toan hoc O(1) `_hitTestComponentPin` (ban kinh `9px` quanh moi chan Pmod/module va lo Breadboard) duoc uu tien cao nhat truoc moi lop day.
  - Khi dang bat dau keo day moi (`is-wiring`) hoac keo cam lai dau day, toan bo lop day cu tu dong xuyen chuot (`pointer-events: none`) de ban bam thang vao bat ky chan/lo nao khong bi vuong.
- **Che do tu dong chia mau day thong minh (`Auto Color: ON` mac dinh + Phim so `1–8`):**
  - Bo sung `pickSmartWireColor`: tu dong chon **Den (`#1f2937`)** cho chan `GND`/thanh `-`, **Do (`#ef4444`)** cho `5V`/`3V3`/`VDD`/`VCC`/`VIN`/thanh `+`, **Trang** cho `SPK-`, va tu dong xoay vong 8 mau tin hieu noi bat cho tung day tin hieu moi (khong bao gio bi toan mau do 1 mau).
  - Bo sung nut **`Auto Color: ON/OFF`** (`#vbb-btn-auto-color`) tren thanh cong cu va phim so **`1–8`** doi mau nhanh giong Tinkercad.
- **Keo di chuyen, uon va cam lai dau MOI soi day (`public/js/hardware/breadboard-engine.js`, `public/js/hardware/virtual-breadboard-ui.js`):**
  - Cho phep keo moi doan cua **moi soi day** (ke ca day thang 2 diem hay day chu L 3 diem — tu dong tach thanh gap khuc 90 do `Z-jog` muot ma).
  - Khi bam chon bat ky day nao, hien thi **2 cham tron dau day** (keo tha sang lo Breadboard hoac chan Pmod khac de cam lai day qua `updateWireEndpoints` khong can xoa ve lai) va **cac cham tron khop goc** (keo di chuyen goc uon; **nhap dup len than day** de them khop uon moi; **nhap dup len khop goc** de xoa khop cho thang lai). Tat ca deu luu `Ctrl+Z` / `Ctrl+Y`.

---

## v2025.10.1 - 2026-12-22 (Va Nhanh: Hoan Tac Ctrl+Z / Ctrl+Y Day Du Ca Vi Tri & Day Noi, Day Luon Di Theo Cong Khi Keo Mach)

### Sua loi & Cai tien
- **Va dut diem phim tat `Ctrl+Z` (Undo) & bo sung `Ctrl+Y` / `Ctrl+Shift+Z` (Redo) (`public/js/hardware/virtual-breadboard-ui.js`):**
  - Sua loi khong nhan `Ctrl+Z` khi bam/keo tren `<svg>` (bo dieu kien doi `document.activeElement` nam ben trong SVG, them `tabindex="0"` va bat su kien o pha capture khi bang Breadboard dang hien thi).
  - Nang cap ngan xep Undo/Redo luu dong thoi ca **trang thai day/cam mach** lan **toa do vi tri tat ca module, Basys 3 va Breadboard** (ho tro hoan tac ca thao tac keo tha linh kien, keo doan day, doi mau, xoa day, ap preset va Reset Layout) kem nut `Redo` ngay canh `Undo`.
- **Va loi day khong di theo cong khi keo mach (`public/js/hardware/virtual-breadboard-ui.js`):**
  - Gan `window` `pointermove` ket hop `setPointerCapture` trong luc keo tha de khong bao gio rot cap nhat toa do day khi keo nhanh hoac keo ra sat vien khung SVG.
  - Tu dong dich chuyen cung toa do `waypoints` cho cac day noi 2 dau tren cung bo dang keo (nhu day noi bo tren Breadboard) va tu dong dinh tuyen lai sach se cac day noi 1 dau vao cong dang di chuyen de day luon bam sat chan linh kien.
  - Khi truot module dang cam tren Breadboard (`INMP441`, `MAX98357A`) sang cot moi tren Breadboard, tu dong doi cac dau day jumper tren cot cu sang dung cot moi de khong bi dut mach.

---

## v2025.10.0 - 2026-12-22 (Mo Phong FPGA & Breadboard Da Nhan Tren Web Worker Muot 60 FPS Ke Ca Khi Mach Dang Chay, Bo Dinh Tuyen Chong De Day Chuan EDA, Cau Nhay Ban Nguyet Arc Bridge, Keo Nan Doan Day 90 Do, Net Focus & Che Do Eco Mode Cho May Yeu)

### Tinh nang & Nang cap lon
- **Chuyen toan bo mo phong FPGA + Breadboard I2S/I2C sang ES Module Web Worker da nhan (`public/js/core/fpga-sim-worker.js`, `public/js/core/fpga-worker-client.js`, `public/js/hardware/basys3-board-ui.js`, `public/js/ui/app-main.js`):**
  - Tach han `Basys3JitSimulator` va `BreadboardDeviceRuntime` (INMP441, MAX98357A, LCD1602 I2C, UART, VGA) sang luong nen rieng biet (`Worker Multi-Core`), giup luong giao dien chinh (Main UI Thread) giam tu ~10–30 ms/khung hinh xuong **< 1 ms/khung hinh** -> keo tha Breadboard, noi day va gat cong tac muot cung **60 FPS** ngay ca khi mach FPGA + am thanh dang chay lien tuc.
  - Truyen am thanh PCM loa/micro qua co che **Zero-Copy Transferable `ArrayBuffer`**, tich luy khong mat mau UART/VGA/ILA giua cac nhip snapshot, va tu dong co che do du phong (fallback ngan sach <= 4.5 ms/frame) tren moi truong khong ho tro Worker.
  - Bo sung huy hieu **`Worker Multi-Core`** va cong tac **`Eco Mode`** (`#vb3-eco-mode-check`) ngay tren thanh Hardware Manager danh cho may tinh cau hinh yeu (giam nhip ve ILA/telemetry xuong 10–12 FPS, giu nguyen 100% do chinh xac phan cung), dong thoi tam dung ve ILA Canvas khi nguoi dung dang keo tha (`setInteractionBusy`).
- **Giai quyet triet de tinh trang 2 day de len nhau bi hoa lam mot (`public/js/hardware/breadboard-engine.js`, `public/js/hardware/virtual-breadboard-ui.js`):**
  - **Bo dinh tuyen cap lan thong minh chuan PCB (`routeAllWiresOrthogonal`)**: Duy tri bang lan ngang/doc da chiem (`occupiedH` / `occupiedV`, buoc luoi 8 px), tu dong tach song song moi day di chung hanh lang va tao nhanh thoat cho cac chan xep chong (`JA1..JA12`, `JB`, `c14..c42`) -> dat **0 doan day trung nhau** tren toan bo 21 day cua preset `Full VoiceBridge`.
  - **Cau nhay ban nguyet (`Arc Bridge Jump`) & Cham noi cung mach (`Junction Dot`)**: `computeWireCrossings` phat hien moi giao cat vuong goc; neu khac mach se tu dong ve vong cung nhay kem vien tach nen de phan biet ro day tren/duoi; neu cung mach se ve cham tron noi net.
  - **Keo nan truc tiep doan giua day 90 do (Segment Dragging)**: Nhan giu va keo doan ngang/doc bat ky cua day de tu dich chuyen lan theo y muon (luu vao `updateWireWaypoints`, ho tro Undo & `localStorage`).
  - **Re chuot / Bam chon day soi sang ca duong mach (`Net Focus`)**: Re chuot len bat ky day nao se lam sang ruc toan bo cac day chung net (`wireNetIds` / `netWires`), lam mo cac day khac (`opacity: 0.24`) va hien thong tin 2 dau chan.
- **Toi uu luong keo tha 60 FPS khong gay Layout Reflow (`public/js/hardware/virtual-breadboard-ui.js`):**
  - Loai bo hoan toan `getScreenCTM()` va `getBoundingClientRect()` trong `pointermove` (dung `_clientToSvgFast` tu kich thuoc cache `ResizeObserver`), gom cap nhat keo/pan vao 1 nhip `requestAnimationFrame` duy nhat, va tai su dung the tooltip khong tao/xoa DOM.

---

## v2025.9.0 - 2026-12-22 (Bo Digilent Basys 3 Day Du Trong Ban Breadboard, Cam Thang Module Len Breadboard, Day Vuong Goc 90 Do, LCD1602 Kem Bo Den PCF8574 I2C, MAX98357A Chuan Mach That, Breadboard Keo Tha Tu Do, Reset HW Layout & Toi Uu Chay Muot 60 FPS)

### Tinh nang & Nang cap lon
- **Gop nguyen bo Digilent Basys 3 that vao ban thi nghiem Breadboard (`public/js/hardware/breadboard-components-svg.js`, `public/js/hardware/virtual-breadboard-ui.js`, `public/js/hardware/basys3-board-ui.js`, `public/js/ui/app-main.js`):**
  - Thay the 3 khoi Pmod roi bang **nguyen bo mach Digilent Basys 3 day du** nam truc tiep tren ban thi nghiem: 16 cong tac gat `SW15..SW0`, 16 den `LD15..LD0`, 5 nut nhan `BTNC/U/D/L/R`, LED 7 doan 4 so, cap Micro-USB `J4` (khong co nut nguon), chip Artix-7 BGA, va 3 hang chan Pmod `JA`/`JB`/`JC` nam dung vi tri thuc te hai ben mep bo de cam day thang ra Breadboard.
  - Dong bo 2 chieu tuc thi giua bo Basys 3 tren Breadboard, thanh dieu khien tren cung va mo phong JIT; tu dong an khung bo Basys 3 trung lap o che do mac dinh (`Unified Basys 3 + Breadboard Lab`) de loai bo hoan toan tinh trang render song song 2 bo gay lag.
- **Cam thang module len Breadboard & Breadboard keo tha tu do (`public/js/hardware/breadboard-engine.js`, `public/js/hardware/virtual-breadboard-ui.js`):**
  - **Snap-to-Breadboard that su**: Keo `MAX98357A` (7 chan `LRC | BCLK | DIN | GAIN | SD | GND | Vin` buoc chuan `2.54 mm`) hoac `INMP441` (2 hang 3 chan bac ngang ranh giua `e/f`) tha len Breadboard se tu dong hit vao dung lo va noi dien truc tiep vao cac thanh dong tuong ung; nhac ra se ngat ket noi va chay lai ERC ngay lap tuc.
  - **Mo khoa keo tha Breadboard**: Nguoi dung co the keo di chuyen toan bo Breadboard 830 lo den bat ky vi tri nao tren ban mach; tat ca linh kien dang cam tren Breadboard va day noi di theo muot ma.
  - **Bo sung nut `Reset HW Layout` rieng cho Hardware Manager (`#vb3-reset-hw-layout`) va `Reset Layout` tren Breadboard (`#vbb-btn-reset-layout`)**: Khoi phuc vi tri bo Basys 3, Breadboard, 5 module, muc zoom/pan va xoa trang thai keo bi ket ma khong anh huong den code hay bo cuc IDE ben ngoai.
- **Be goc day vuong 90 do (Orthogonal Routing) & Hinh dang phan cung chuan mach that (`breadboard-engine.js`, `breadboard-components-svg.js`):**
  - Chuyen che do di day mac dinh sang **vuong goc 90 do (`Wire: 90° Vuong`)** thong qua `buildOrthogonalWirePoints` (co nut chuyen doi nhanh sang `Tu do` neu can); tat ca preset (`Audio Song Cong (JA)`, `Full VoiceBridge (JA + JB LCD)`) cam san `INMP441` + `MAX98357A` tren Breadboard va di day vuong goc 90 do gon gang.
  - **LCD1602 + Bo chuyen doi I2C mau den PCF8574**: Bo sung day du bo mach den han tren 16 chan `VSS..K`, 4 chan header ngang ben trai (`GND, VCC, SDA, SCL`), **bien tro xanh duong bam xoay chinh do tuong phan**, IC `PCF8574T`, va **Jumper den nen bam rut de tat/bat den nen xanh LCD**.
  - **MAX98357A chuan bo tim 18mm x 19mm**: Dung thu tu 7 chan duoi `LRC, BCLK, DIN, GAIN, SD, GND, Vin`, coc dau loa 2 chan (`-` trai, `+` phai) phia tren, chip QFN `MAX98357 / AKK BBH` va linh kien SMD.
- **Toi uu hieu nang chong lag 60 FPS:**
  - Loai bo hoan toan bo loc `<feDropShadow>` / Gaussian Blur gay ngheo CPU trong SVG.
  - Gop 830 lo Breadboard thanh 2 `<path>` tong hop ket hop hit-test toan hoc O(1) va pool vong highlight xanh tai su dung (giam >850 node DOM SVG).
  - Cap nhat toa do day tai cho (khong xoa-tao lai `innerHTML` khi keo tha) va khoa nhip cap nhat telemetry UI 30 FPS kem dirty-check.

---

## v2025.8.0 - 2026-12-22 (Tinkercad-Style Virtual Breadboard & Pin Wiring Lab, ERC Kiem Tra Dau Day Thoi Gian Thuc, Mo Phong INMP441 / MAX98357A / Loa 8 Ohm / Nguon 5V / LCD1602 Chinh Xac Tung Chu Ky & Demo #13 Basys 3 Full-Duplex Audio)

### Tinh nang & Nang cap lon
- **Engine Netlist Breadboard 830 lo, Kiem tra quy tac dien (ERC) & Mo phong thiet bi I2S/I2C theo chu ky that (`public/js/hardware/breadboard-engine.js`):**
  - Mo hinh hoa cau truc thanh dong noi bo chuan Breadboard MB-102 830 lo (thanh nguon `+/-` tren/duoi 50 lo lien tuc, 63 cot chia 2 nua `a-e` va `f-j` cach nhau qua ranh giua) cung thuat toan giai mach Union-Find va truy vet day loi theo BFS.
  - **7 quy tac kiem tra dau day thoi gian thuc (ERC):**
    - `ERR_SHORT_CIRCUIT`: Ngan mach truc tiep `5V <-> GND`, `3.3V <-> GND`, hoac `5V <-> 3.3V`.
    - `ERR_AMP_ON_PMOD_3V3`: Canh bao nguy hiem khi cap nguon `MAX98357A VIN` tu chan `3.3V` cua Pmod Basys 3 (dong dinh 640 mA lam sap nguon USB / reset FPGA) — bat buoc dung nguon `5V` ngoai.
    - `ERR_NO_COMMON_GND`: Phat hien thieu day **Mass chung (Common GND)** giua `Basys 3 GND` va `5V PSU GND`.
    - `ERR_SPEAKER_TO_GND`: Phat hien chan `Loa+` hoac `Loa-` (mach cau Class-D BTL cua MAX98357A) bi noi xuong GND gay chay IC.
    - `WARN_I2S_SWAP`: Phat hien cam lon chan xung `SCK` va `WS` tren INMP441.
    - `WARN_AMP_SHUTDOWN` & `WARN_UNPOWERED`: Canh bao chan `SD` dang tat am hoac module chua du nguon.
  - **Mo phong thiet bi ngoai vi theo canh xung that (`BreadboardDeviceRuntime`):**
    - **INMP441 MEMS I2S Microphone**: Giai ma dung giao thuc Philips I2S 24-bit trong khung 32-bit (tre 1 xung SCK sau canh WS), chon kenh trai/phai theo chan `L/R` (`JA4`), ho tro nguon am `Voice Burst`, `Sine 440 Hz / 1 kHz`, **Micro that trinh duyet (Web Audio)**, va **tai file `.wav`/`.mp3`**.
    - **MAX98357A Class-D Amplifier + Loa 8 Ohm 3W + Nguon 5V Lab PSU**: Giai ma I2S 24-bit theo dung canh len `BCLK`, tinh dong tieu thu thuc te (mA) theo cong suat loa, va phat am thanh truc tiep ra loa may tinh qua Web Audio API.
    - **LCD1602 I2C (PCF8574 @ 0x27)**: Giai ma I2C tung bit tu cac chan `SDA`/`SCL` cam tren Breadboard va hien thi noi dung 16x2 ky tu truc tiep tren module ao.
- **Phong thi nghiem Cam Day Breadboard phong cach Tinkercad (`public/js/hardware/virtual-breadboard-ui.js`):**
  - Khoi dong mac dinh o trang thai **Breadboard trong** de nguoi dung tu bam tung chan cam day tu Pmod `JA`/`JB`/`JC` qua Breadboard toi `INMP441`, `MAX98357A`, `Loa 8 Ohm`, `Nguon 5V` va `LCD1602 I2C`.
  - Ho tro re chuot sang xanh la toan bo thanh dong noi nhau (giong het Tinkercad), tao diem uon day (waypoints) tren nen, 8 mau day jumper, keo tha sap xep vi tri module, `Undo (Ctrl+Z)`, `Delete / Chuot phai` xoa day, phong to/thu nho bang con lan chuot, va tu dong luu so do day vao `localStorage`.
  - Tich hop san 2 bo **Auto-Wire Preset** 1 bam: `Audio Song Cong (JA)` (17 day dung chuan so do Basys 3 + nguon 5V ngoai + Common GND) va `Full VoiceBridge (JA + JB LCD)` (21 day them LCD1602 I2C tren `JB`).
- **Hook Pmod Cycle-Exact trong JIT Simulator & Demo #13 Full-Duplex Audio (`public/js/core/jit-sim-engine.js`, `public/js/examples/demo-projects.js`, `public/js/hardware/basys3-board-ui.js`, `public/js/ui/app-main.js`):**
  - Bo sung `setPmodCycleCallback(cb)` trong `Basys3JitSimulator.stepCycles` kich hoat ngay khi bat ky chan `JA`/`JB`/`JC`/`JXADC` nao doi trang thai, dat do chinh xac tung chu ky 100 MHz cho I2S 3.125 MHz va I2C 100 kHz ma giu nguyen 0 overhead khi chua bat (toc do ALU JIT van dat > 1.0 MHz).
  - Tich hop tab chuyen doi **`Breadboard Wiring Lab (Tinkercad)` / `Quick Pmod Tray` / `Split View`** ngay trong **Hardware Manager**.
  - Bo sung **Demo #13 `basys3_audio_duplex`** (`basys3_mic_top`, `i2s_master`, `vu_meter`, `audio_uart_bridge`, `basys3_mic.xdc`, `tb_audio_duplex.v`): du an thu am thanh INMP441 song cong phat ra MAX98357A + cot den VU Meter 7-LED cho Micro (`LED0-6`) va Loa (`LED8-14`) + cau noi UART 2 Mbaud chuan theo tai lieu huong dan Basys 3 Audio.

---

## v2025.7.0 - 2026-12-21 (Dot 4 Grand Finale: Bo Thong Dich Tcl Day Du, Cay Sources Phan Cap Instance Da Tang That, Mau Vivado wave_gen & VoiceBridge 2026 Starter, Bo Chon 5 Board Artix-7)

### Tinh nang & Nang cap lon
- **Bo thong dich Tcl Vivado day du (`public/js/core/tcl-interpreter.js`, `public/js/ui/pin-planner-tcl.js`, `public/index.html`, `public/js/ui/app-main.js`):**
  - Xay dung trinh thong dich Tcl thuan JS an toan (khong dung `eval()`/`new Function()`), ho tro kich ban nhieu dong, bien `set`/`unset`/`incr`, bieu thuc `expr`, re nhanh `if/elseif/else`, vong lap `for`/`foreach`/`while` (co watchdog chong treo 5000 vong), ham `proc`/`return`, danh sach `list`/`llength`/`lindex`/`lappend`, chuoi `string`/`format`, thay the lenh long nhau `[get_ports *]` va nap script `source <file.tcl>`.
  - Ho tro hon **50 lenh Vivado EDA** (`synth_design`, `opt_design`, `place_design`, `phys_opt_design`, `route_design`, `open_run`, `report_methodology`, `report_clock_interaction`, `get_pins`, `get_clocks`, `all_inputs`, `all_outputs`, `all_registers`, `create_clock`, `set_false_path`, `set_input_delay`, `set_output_delay`, `run_hw_ila`, `refresh_hw_device`, `current_design`, `current_project`, `get_files`...).
  - Bo sung nut **`Run .tcl`** ngay tren thanh Tcl Console va muc **`Tools -> Run Tcl Script...`** de chay file `.tcl` truc tiep tu may.
- **Cay Sources phan cap da tang theo ten Instance that (`public/js/ui/app-main.js`, `public/styles/vivado-theme.css`):**
  - Nang cap tab `Hierarchy` trong `Sources` thanh cay de quy nhieu tang dung ten instance (`u_uart_rx : uart_rx_wg (uart_rx_wg.v)` -> `u_baud_rx : uart_baud_gen_wg (uart_baud_gen_wg.v)`), co nut dong/mo tung nhanh, tu dong nhay toi dong khai bao module khi click, va giu danh sach file doc lap ben duoi.
- **Bo sung 2 du an mau da tang dinh cao — tong 12 du an mau (`public/js/examples/demo-projects.js`):**
  - **#11 `vivado_wave_gen_basys3`**: Ban port sach Verilog-2001 chuan Basys 3 tu mau kinh dien `nonIPI/wave_gen` cua Vivado goc (phan cap 3 tang that: `wave_gen` -> `u_uart_rx` -> `u_baud_rx` + `cmd_parse` + `samp_gen` + `dac_spi` + `uart_tx`), 0 loi DRC, PASS ca Icarus WASM lan Built-in JS.
  - **#12 `voicebridge_v1_starter`**: Bo khung khoi dong hoan chinh cho Vong 1 **VoiceBridge Chip Challenge 2026** (5 module con: `vb_i2s_rx` INMP441 + `vb_vad_filter` loc DC & VAD + `vb_uart_tx`/`rx` + `vb_lcd1602_i2c` xuat I2C truc tiep ra man hinh **Pmod LCD1602 ao** tren `JB1/JB2`), 0 loi DRC, PASS ca mo phong lan chay truc tiep tren Virtual Basys 3.
- **Bo chon 5 Board / Chip Artix-7 trong New Project Wizard (`public/js/core/project-store.js`, `public/js/ui/start-page.js`):**
  - Ho tro chon **5 nen tang AMD Artix-7 that** (`Digilent Basys 3 xc7a35tcpg236-1`, `Arty A7-35T`, `Arty A7-100T`, `Nexys A7-100T`, `AMD/Xilinx AC701 xc7a200tfbg676-2`) cung loai du an (`RTL`, `I/O Planning`, `Post-Synthesis`), luu chuan `Part`/`BoardPart` vao `.xpr` va dong bo hien thi tren toan bo IDE.

---

## v2025.6.0 - 2026-12-21 (Dot 3 Hardware Manager Pro, VoiceBridge Virtual Pmods, Cau Noi Python/PuTTY Serial Bridge & Vivado CLI Sinh Bitstream That)

### Tinh nang & Nang cap lon
- **Hardware Manager Pro: Hardware Device Tree, ILA Trigger That, VIO, XADC, QSPI Flash & PS/2 (`public/js/hardware/hardware-debug-studio.js`, `public/js/hardware/basys3-board-ui.js`, `public/js/core/jit-sim-engine.js`):**
  - Bo sung cay thiet bi phan cung chuan Vivado (`localhost:3121 -> Digilent Basys 3 -> xc7a35t_0 -> hw_ila_1 / hw_vio_1 / XADC / s25fl032p QSPI / USB-HID PS2`).
  - **ILA Trigger that (`hw_ila_1`)**: ho tro bo so sanh (`==`, `!=`, `>`, `<`, `R` canh len, `F` canh xuong, `B` moi thay doi), vi tri trigger `10%–90%`, `Run Trigger (Arm)`, `Trigger Immediate`, luu 256 mau pre/post-trigger, xuat **`.vcd` / `.csv`** va mo truc tiep tren **Surfer WASM** (`Open in Surfer`).
  - **VIO (`hw_vio_1`)**: bang probe song cho phep doc va ep gia tri thanh ghi/tin hieu noi bo (Hex/Bin/UDec/ASCII) khong ton cong tac vat ly.
  - **XADC System Monitor**: theo doi nhiet do die, `VCCINT`/`VCCAUX`/`VCCBRAM` kem do thi sparkline va 4 thanh truot dien ap analog `0.000–1.000 V` cho `JXADC` (`VAUX6/14/7/15`).
  - **QSPI Flash (`S25FL032P`) & USB-HID PS/2 (`C17`/`B17`)**: luu cau hinh `.mcs` tu dong khoi dong lai khi rut/cam cap Micro-USB `J4`, va ban phim ao gui khung 11-bit PS/2 Set-2 scancode that.
- **Khay Pmod Ao Cho Cuoc Thi VoiceBridge (`public/js/hardware/pmod-peripherals.js`):**
  - **Pmod LCD1602 3.3V I2C (`PCF8574 @ 0x27`, mac dinh `JB`: `JB1=SCL`, `JB2=SDA`)**: bo giai ma I2C tung bit + HD44780 4-bit that, man hinh 16x2 ky tu co nut `Self-Test` va dem khung I2C.
  - **VoiceBridge I2S Audio Kit (INMP441 Mic + MAX98357 Loa — Web Audio API)**: ho tro ca **Micro that cua trinh duyet** lan **Bo phat tin hieu Test 440 Hz / Voice Burst** de test VAD/I2S RX, do muc VU dB, va giai ma I2S phat ra loa kem oscilloscope mini.
  - Bo sung **Pmod KYPD (ban phim ma tran 4x4)** va **Pmod OLEDrgb (man hinh SPI 96x64)** cam nong vao `JA`/`JB`/`JC`.
- **Cau noi WebSerial (COM), Python/PuTTY Local TCP Bridge & Vivado CLI Sinh `.bit` That (`public/js/hardware/basys3-vga-uart.js`, `server/toolchains.js`, `server/index.js`, `public/index.html`, `public/js/ui/app-main.js`):**
  - Bo sung nut **`WebSerial (COM)`**, **`Python / PuTTY Bridge` (`127.0.0.1:7777` <-> WebSocket `/ws`)** va doan code Python mau ngay tren thanh cong cu UART Terminal, cho phep script Python hoac PuTTY Raw TCP giao tiep 2 chieu voi Basys 3 ao.
  - Bo sung route `/api/vivado/bitstream`, `/api/vivado/program` va 2 lenh moi trong Flow Navigator (`Build Physical .bit (Vivado CLI)`, `Flash Physical Basys 3 (JTAG)`) de goi truc tiep AMD Vivado tren may chu sinh file `.bit` that va nap xuong mach Basys 3 vat ly.

---

## v2025.5.0 - 2026-12-21 (Dot 2 Engine EDA Perfection: Ho Tro .coe/.mem/.hex, Mo Phong Da Che Do Post-Synth/Post-Impl Timing + xsim Force + .wcfg, XDC STA Multi-Corner + phys_opt_design + Pblocks + VCD Power & 18 IP Artix-7/VoiceBridge)

### Tinh nang & Nang cap lon
- **Ho tro toan dien file bo nho `.mem` / `.hex` / `.coe` / `.mif` va Netlist Emitter (`yosys-compile.js`, `project-store.js`, `server/toolchains.js`):**
  - Va dut diem loi bo sot file `.mem`/`.hex` khi chay Yosys WASM va loi truyen nham thanh file Verilog tren Native Yosys / Native `iverilog`.
  - Bo sung bo phan tich `.coe` (`parseCoeFile`, ho tro radix 2/10/16) tu dong sinh file `.hex` cho `$readmemh`/`$readmemb` va bo sung muc tao `Memory Init (.mem / .hex / .coe)` trong `Add Sources`.
  - Ho tro **Top Generics (`chparam`)**, chien luoc tong hop (`flattenHierarchy`, `Flow_AlternateRoutability`), giu thuoc tinh `dont_touch`/`mark_debug`, mo rong stub & thong ke `MMCME2`, `PLLE2`, `XADC`, `IDDR`, `ISERDESE2`, `OSERDESE2`, `IDELAYE2`.
  - Xuat **Structural / Timing Verilog Netlist** (`generateVerilogNetlistFromYosysJson`) dung primitive Xilinx 7-Series kem chu thich tre `#(delay)` tu ket qua Place & Route.
- **Ràng buoc XDC Timing that, Multi-Corner STA, `phys_opt_design`, Pblocks & Cong suat theo VCD (`basys3-db.js`, `artix7-placer-router.js`):**
  - Thuc thi day du trong STA: `set_input_delay`, `set_output_delay`, `set_false_path`, `set_clock_groups`, `set_multicycle_path`, `set_max_delay` / `set_min_delay`, `set_clock_uncertainty`, sua loi nhan cung chu ky 10 ns o `create_generated_clock`.
  - Nang cap phan tich **Multi-Corner (Slow Max / Fast Min PVT)** co kha nang phat hien loi Hold that su; bo sung buoc toi uu vat ly **`phys_opt_design`** (`[Physopt 32-xxx]`), vung san **Pblock** (`create_pblock`/`resize_pblock`/`add_cells_to_pblock`), tinh cong suat dong tu **Switching Activity cua VCD mo phong**, va mien tru **`create_waiver`** cho DRC / Methodology.
- **Mo phong 4 che do (Behavioral / Post-Synth / Post-Impl Functional & Timing), Dieu khien `xsim` & `.wcfg` (`iverilog-sim.js`, `behavioral-sim.js`, `waveform-viewer.js`):**
  - Mo rong hon **30 mo hinh UNISIM 7-Series** (`LUT1`..`LUT6` tinh dung `INIT`, `FDRE/CE/PE/SE`, `CARRY4`, `MUXF7/8`, `RAMB18E1/36E1`, `DSP48E1`, `SRL16E/C32E`, `RAM32/64X1S`, `MMCME2`/`PLLE2`, `XADC`, `T_PD` delay) cho phep chay Post-Synthesis va Post-Implementation Timing Simulation ngay tren Icarus Verilog WASM.
  - Bo sung thanh cong cu `xsim` ngay tren tab Waveform: **`Restart`**, **`Run For <N> ns`**, **`Force Signal...`** (ep hang so hoac xung clock bang lenh `force` chuan IEEE-1364), **`Save .wcfg`** va **`Load .wcfg`** chuan XML Vivado.
- **Mo rong IP Catalog len 18 IP Artix-7 / VoiceBridge & 12 Primitive trong JIT (`manage-ip-studio.js`, `jit-sim-engine.js`, `index.html`, `vivado-theme.css`, `app-main.js`):**
  - Them 9 IP moi tong hop duoc: `i2s_receiver` (INMP441), `i2s_transmitter` (MAX98357), `axi_iic` (I2C LCD1602), `axi_quad_spi`, `xadc_wiz`, `cordic`, `dds_compiler`, `fir_compiler` (loc nhieu), va `ila` + ho tro `COE Init File` trong `blk_mem_gen`.
  - Bo sung danh gia truc tiep `MMCME2/PLLE2`, `ODDR/IDDR`, `SRL16E/C32E`, `RAM32/64X1S`, `DSP48E1`, `RAMB18E1/36E1` trong `Basys3JitSimulator` (0 canh bao unsupported cell).

---

## v2025.4.0 - 2026-12-21 (Nhom 1 IDE Perfection: HDL Code Editor Chuyen Nghiep, Netlist Tree + 5-Tab Properties + Schematic Cross-Probe, IP Integrator Block Design Tuong Tac & Settings 8+33 Strategies)

### Tinh nang & Nang cap lon
- **Trinh soan thao ma nguon HDL chuyen nghiep (`public/js/ui/code-editor.js`):**
  - Thay the `<textarea>` don gian bang `VivadoCodeEditor` khong phu thuoc CDN, dong bo 60fps voi che do **Light & Dark Mode**.
  - **To mau cu phap (Syntax Highlighting)** cho Verilog, SystemVerilog, XDC va Tcl (tu khoa, directive, system task `$display`/`$dumpvars`, Xilinx 7-Series primitives, hang so kich thuoc `26'd50_000_000`/`8'hFF`, chuoi, comment).
  - **Thanh tim kiem & thay the (`Ctrl+F` / `Ctrl+H`)**: dem ket qua truc tiep, to sang tat ca khop tim kiem, `Case Sensitive`, `Whole Word`, `Regex`, `Replace` va `Replace All`.
  - **Bao loi Lint truc tiep tren dong code**: gach chan song do/vang tren doan code loi, huy hieu gutter co tooltip `[CODE] message`.
  - **Autocomplete (`Ctrl+Space`)**, **khop ngoac & cap `begin`/`end`**, **Code Folding khong mat du lieu**, **`Go to Definition` (`F12` / `Ctrl+Click` nhay xuyen file)**, auto-indent thong minh va Undo/Redo 200 buoc.
- **Cua so Netlist Tree, Properties 5 tab & Schematic Cross-Probing 2 chieu (`public/js/ui/netlist-properties.js`, `public/js/ui/schematic-viewer.js`):**
  - Bo sung tab **Netlist** ben canh **Sources** hien thi day du cay `Ports`, `Nets`, `Leaf Cells` (phan nhom `LUT`, `FF`, `IOB`, `BUFG`, `CARRY4`, `RTL Operators`...) va `Submodules` co o tim kiem & menu chuot phai.
  - Nang cap khung **Properties** thanh 5 tab chuan Vivado (`General`, `Properties`, `Cell Pins`, `Truth Table`, `Statistics`) kem lich su dieu huong `Back`/`Forward` (`<-`/`->`) va nut tuy chon (`Options`) hoat dong that.
  - Nang cap **Schematic Viewer**: ho tro **Expand Submodule** kem thanh breadcrumb (`top > u_sub`), **Cross-Probing 2 chieu** (`Go to Source` nhay dung file & dong code tu thuoc tinh `src` cua Yosys, `Highlight in Device`), **Trace Fanin / Fanout Cone**, va **Mark mau** (`Yellow/Cyan/Magenta/Green`) qua menu chuot phai.
- **IP Integrator / Block Design Studio tuong tac that (`public/js/ui/block-design-studio.js`):**
  - Thay so do SVG tinh bang canvas tuong tac cho phep keo-tha IP, pan/zoom, noi day/AXI bus tung chan va tu dong dinh tuyen Manhattan.
  - Ho tro **12 IP Artix-7 / Basys 3 / VoiceBridge** (`clk_wiz`, `proc_sys_reset`, `microblaze_riscv`, `axi_interconnect`, `axi_gpio`, `axi_uartlite`, `axi_iic`, `axi_timer`, `blk_mem_gen`, `fifo_generator`, `i2s_receiver`, `i2s_transmitter`) + tha truc tiep **module RTL tu Project Sources**.
  - Day du **`Run Block Automation`**, **`Run Connection Automation`**, tab **`Address Editor`** (chinh dia chi offset/range + phat hien trung lap `[BD 41-1356]`), **`Validate Design`** (BD DRC `[BD 41-xxx]`), va **`Generate HDL Wrapper`** sinh file `<bdName>_wrapper.v` tong hop/mo phong duoc that tren Icarus Verilog & Yosys.
- **Hop thoai Settings da danh muc (8+33 Strategies), Quick Access Fuzzy & Phim tat chuan (`public/js/ui/settings-dialog.js`, `public/index.html`, `public/styles/vivado-theme.css`, `public/js/ui/app-main.js`):**
  - Xay dung cua so **Settings** chia 2 khung (`Project Settings`: `General`, `Simulation`, `Elaboration`, `Synthesis`, `Implementation`, `Bitstream`; `Tool Settings`: `Text Editor`, `Display & Theme`) voi du **8 Synthesis Strategies (`VDS2025`)**, **33 Implementation Strategies (`VDI2025`)**, **Report Strategies (`VRS2025`/`VRI2025`)** va bang **Top Generics**; dong bo thang vao `Project Summary` va `Design Runs`.
  - Nang cap thanh **Quick Access (`Ctrl+K`)** thanh dropdown goi y mo (fuzzy search) tuc thi cho lenh, file, cai dat va demo; kich hoat day du phim tat (`Ctrl+F/H/N/E/Shift+T`, `F7`, `F9`, `F11`, `F12`).

---

## v2025.3.1 - 2026-12-19 (Chuan Hoa 100% So Endpoint STA Setup/Hold/Pulse Width & TNS Giong AMD Vivado Desktop)

### Sua loi & Chuan hoa STA Timing
- **Dem chinh xac theo tung diem dich FF duy nhat (`unique destination FF endpoints`) va tinh TNS dung chuan Vivado (`public/js/core/artix7-placer-router.js`):**
  - Sua loi bo dem STA tang theo tung duong truyen (path) thay vi tung chan dich FF duy nhat trong `computePostRouteTiming(...)` (truoc day dem chong cheo nhieu path cung di toi 1 FF lam `Total Number of Endpoints` bi phong dai len hang tram thay vi dung so FF dich).
  - Tinh **Total Negative Slack (TNS)** va **Number of Failing Endpoints** theo muc slack xau nhat tai moi FF dich duy nhat, loai bo hoan toan hien tuong nhan doi sai so endpoint va sai so TNS.
- **Loai bo loi dem trung BUFG + Clock trong Pulse Width & Dong bo giai doan Synthesis (`public/js/ui/design-analysis-tools.js`):**
  - Sua cong thuc `pulseWidthTotalEndpoints` tu `ff + bufg + xdcClocks.length` (dem trung BUFG va clock root, vi du 33 thay vi 32) sang cong thuc chuan Vivado: `ff + bram + dsp + (bufg > 0 ? bufg : Math.max(1, xdcClocks.length))`.
  - Bo sung ham `estimateSynthIntraClockEndpoints(xc7Json, topModule)` phan tich truc tiep netlist `xc7Json` ngay tu giai doan **Synthesis** de dem chinh xac so FF dich co nguon FF trong non fanin to hop (loai tru cac FF ngo vao chi nhan truc tiep tu `IBUF`), giup **Design Timing Summary** va **Intra-Clock Paths** khop 100% o ca `synth_1` lan `impl_1`.
  - Tren bai mau Lab 2 (`voicebridge_led_multi_freq`, 31 FF + 1 BUFG): Setup = `29` endpoints, Hold = `29` endpoints, Pulse Width = `32` endpoints, `WPWS = 4.500 ns` — khop tuyet doi voi AMD Vivado 2025.2 Desktop o ca Synthesis va Implementation.
- **Bo sung rao chan kiem thu hoi quy vinh vien (`tests/verify-all.mjs`):**
  - Bo sung kiem dinh bat buoc trong Test #11 (`voicebridge_uart_rx`) va Test #13 (`voicebridge_led_multi_freq`) cho `setupTotalEndpoints`, `holdTotalEndpoints`, `pulseWidthTotalEndpoints`, `WPWS` va tinh nhat quan giua `synth` va `impl` de loi dem trung endpoint khong bao gio tai phat.

---

## v2025.3.0 - 2026-12-19 (Tich Hop Engine Mo Phong Icarus Verilog WASM/Native & Trinh Xem Song Surfer WASM Tu Host)

### Tinh nang & Nang cap lon
- **Engine mo phong Icarus Verilog (Native + WebAssembly) (`public/vendor/iverilog/`, `public/js/core/iverilog-sim.js`, `public/js/core/iverilog-worker.js`, `public/js/core/behavioral-sim.js`, `server/toolchains.js`):**
  - Dong goi tron bo 3 module WebAssembly cua **Icarus Verilog** (`ivlpp.wasm`, `ivl.wasm`, `vvp.wasm` — tong 3.0 MB) chay trong **Web Worker rieng** de khong lam do giao dien, hoat dong 100% ca tren **GitHub Pages** lan **Localhost**.
  - Thu tu uu tien 3 tang tu dong (hien thi ro tren thanh trang thai va tab Waveform):
    1. **Native `iverilog -g2012` + `vvp`** (khi server local / Codespace co cai san Icarus Verilog).
    2. **Icarus Verilog WASM (`iverilog-wasm`)** (mac dinh tren trinh duyet va server khong cai native `iverilog`).
    3. **Built-in JS Simulator (`builtin-behavioral-js`)** (du phong khi nguoi dung chon thu cong hoac moi truong chan tai WASM; loi cu phap Verilog that tu Icarus duoc bao thang ra Messages, khong bi an).
  - Ho tro day du chuan mo phong phan cung: da file & thu muc con, `` `include `` qua `-F`, `$readmemh` / `$readmemb`, thu vien stub Xilinx 7-Series co ban (`BUFG`, `IBUF`, `OBUF`, `FDRE`, `LUT1`..`LUT6`, `MMCME2_BASE`...), tu dong tiem `$dumpfile` / `$dumpvars` neu testbench quen viet, va co che **watchdog timeout** chong treo vong lap vo han.
- **Trinh xem song Surfer WASM tu host (`public/vendor/surfer/`, `public/js/ui/surfer-waveform-viewer.js`):**
  - Dong goi ban build tinh **Surfer WASM** (`surfer.js`, `surfer_bg.wasm`, `index.html`, `integration.js`) cung origin (khong CORS, khong analytics ngoai, khong service worker cu, tai luoi khi mo Waveform).
  - Tu dong nap file `.vcd` tu Icarus Verilog qua same-origin Blob URL / `postMessage`, tu dong mo tat ca tin hieu trong module testbench (`scope_add_recursive`), tu dong `Zoom Fit`, va dong bo giao dien **Dark / Light Mode** (`dark+` / `light+`) voi IDE.
- **Thanh cong cu Waveform kep & Bo chon Engine (`public/index.html`, `public/styles/vivado-theme.css`, `public/js/ui/app-main.js`):**
  - Bo sung nut chuyen nhanh **`Surfer WASM`** (mac dinh, tu dong chuyen ve Classic neu khong co WebGL2) <-> **`Vivado Classic`**.
  - Bo sung menu chon Simulator (`Auto (Icarus Verilog)`, `Icarus Verilog (WASM)`, `Built-in JS`), huy hieu hien thi engine & so tin hieu, nut **`Zoom Fit`**, **`Download .vcd`**, va **`Re-run Sim`**.
- **Sua 2 loi khoi tao RTL theo chuan IEEE-1364 trong bo bai mau (`public/js/examples/demo-projects.js`):**
  - Khoi tao gia tri `t = 0` cho cac khoi to hop `always @(*)` (`lights`, `char3_seg`, `char2_seg`, `ones_seg` trong `basys3_traffic_fsm` va `rom_data` trong `microblaze_v_basys3_soc`) do Icarus Verilog phat hien, giup 10/10 bai mau (bao gom ca SoC RISC-V MicroBlaze-V) chay **PASS 100%** tren Icarus Verilog.

---

## v2025.2.9 - 2026-12-18 (Cua So Timing Bottom Dock Chuan Vivado 11 Muc + Pulse Width, Luu Ket Qua Synth/Impl Khi Close Project, Sua Post-Route Schematic & Context Menu Start Page)

### Tinh nang & Sua loi lon
- **Cua so Timing Bottom Dock chuan AMD Vivado 2025.2 (`index.html`, `vivado-theme.css`, `artix7-placer-router.js`, `design-analysis-tools.js`, `app-main.js`):**
  - Bo sung cac tab bao cao co nut dong (`x`) ngay tren Bottom Dock (`DRC`, `Methodology`, `Power`, `Timing`) nam canh `Design Runs`.
  - Xay dung day du cua so **Timing** voi thanh cong cu loc/Collapse/Expand/Rerun/Save `.rpt`, thanh **sub-tabs** phia duoi (`Timing Summary - impl_1 (saved)`, `Timing Summary - timing_1`), va **cay dieu huong 11 muc ben trai** (`General Information`, `Timer Settings`, `Design Timing Summary`, `Clock Summary`, `Methodology Summary`, `Check Timing` gom 12 nhom kiem tra, `Intra-Clock Paths`, `Inter-Clock Paths`, `Other Path Groups`, `User Ignored Paths`, `Unconstrained Paths`).
  - Bo sung tinh toan va hien thi day du **3 cot Setup | Hold | Pulse Width** (`WPWS`, `TPWS`, `Number of Failing Endpoints`, `Total Number of Endpoints`):
    - Mach co xung clock (`create_clock`): hien thi day du `WNS`, `WHS`, `WPWS` (`4.500 ns` o 100 MHz) va dong `"All user specified timing constraints are met."`.
    - Mach to hop khong co clock (vi du Bai 1 `Divisible_by_4`): tu dong hien thi `WNS: inf`, `WHS: inf`, `Pulse Width: NA` va dong `"There are no user specified timing constraints."` dung chuan Vivado Desktop.
- **Luu giu ket qua Synthesis (`synth_1`) va Implementation (`impl_1`) khi `Close Project` (`app-main.js`):**
  - Luu snapshot ket qua `synth_1`, `impl_1`, Schematic, Device, Timing Snapshots theo `project.id` kem ma bam kiem tra ma nguon Verilog/XDC (trong bo nho va `localStorage`).
  - Khi dong project va mo lai (neu code chua sua), he thong tu dong khoi phuc ngay trang thai `Implementation Complete` / `Synthesis Complete` ma khong phai chay lai tu dau.
- **Sua loi tab `Implemented (Post-Route)` Schematic khong hien sau khi chay Implementation (`schematic-viewer.js`, `app-main.js`):**
  - Dong bo tu dong `implPlacements` sang `VivadoSchematicViewer.setImplPlacements(...)` ngay khi `runImplementationFlow()` hoan tat va bo sung co che tu dong lay du lieu `onRequestImplPlacements` khi nguoi dung bam nut `Implemented (Post-Route)`.
- **Chuan hoa menu chuot phai tai Start Page (`start-page.js`, `vivado-context-menu.js`, `app-main.js`):**
  - Chan hoan toan menu Project Manager (`Run Synthesis`, `Run Implementation`, `Add Sources`...) khi chua mo project.
  - Khi bam chuot phai ra vung trong tren Start Page / Recent Projects, chi hien thi duy nhat tuy chon **`Clear List`** giong Vivado Desktop.

---

## v2025.2.8 - 2026-12-18 (Elaborated RTL Schematic >90% Giong Vivado Desktop, Bo Ao Cam Micro-USB Chay Ngay Khong Can Nut Power & Chuan Hoa 10 Du An Mau)

### Tinh nang & Sua loi lon
- **Nang cap Elaborated RTL Schematic giong >90% Vivado Desktop (`public/js/ui/schematic-viewer.js`):**
  - **Gop `$pmux` + bo giai ma `$eq` / `$logic_not` thanh 1 khoi `RTL_MUX` nhieu ngo vao (`I0..I3`, `S[1:0]`):** Tu dong tach chuoi hang gop `104'h...` cua Yosys thanh tung nhanh rieng biet kem nhan `V=X"2FAF07F", S=2'b00` chuan Vivado.
  - **Gop `$dff` / `$adff` / `$sdff` + `$mux` Reset/Enable thanh `RTL_REG_ASYNC` va `RTL_REG_SYNC`:** Co day du chan `C` (tam giac xung clock), `CLR` / `SR` phia tren, `CE`, `D`, `Q`, hieu ung xep lop cho thanh ghi nhieu bit va ten chuan (`count_reg[25:0]`, `Out_reg`, `In_buffer_reg[0][1:0]`).
  - **Chuan hoa toan tu RTL:** `$add` -> `RTL_ADD` (`+`), `$sub` -> `RTL_SUB` (`-`), `$eq` -> `RTL_EQ` (`=`), `$ne` -> `RTL_NEQ`, `$logic_not`/`$not` -> `RTL_INV` (tam giac dao), `$and`/`$or`/`$xor` -> `RTL_AND`/`RTL_OR`/`RTL_XOR`.
- **Virtual Basys 3 chuan bo that — xoa bo hoan toan nut Power & cong tac `SW16` (`basys3-board-ui.js`, `basys3-board.css`, `app-main.js`):**
  - Xoa nut `1. Plug Micro-USB` / `2. Turn POWER ON` thua tren thanh cong cu Hardware Manager va xoa cong tac `POWER SW16` tren mat bo PCB.
  - Cam cap **Micro-USB (`J4 PROG / UART`)** la cap nguon ngay lap tuc (`LD20 POWER` sang do, nhan `xc7a35t_0`), bam **Program Device** de nap `.bit` (`LD19 DONE` sang xanh), rut cap la tat nguon va xoa SRAM ngay tuc thi.
  - Dong bo ky hieu silkscreen theo anh bo Basys 3 that (`J4 PROG / UART`, `RX / TX`, `LD20 POWER`, `LD19 DONE`, `PROG`, `CLK100MHz (W5)`).
- **Sua mau #8 (`voicebridge_led_multi_freq`) dung 100% code PDF & toi uu 10 du an mau (`demo-projects.js`):**
  - Chuyen mau #8 ve Async Reset `always @(posedge clk or posedge reset)`, tru `- 1` ngay trong `count_limit` va so sanh `count == count_limit` (loai bo bo tru 26-bit thua).
  - Chuan hoa kich thuoc hang so o Bai 1 (`4'd4`, `1'b1 : 1'b0`) va Bai 3 (`HALF_LIMIT`).

---

## v2025.2.7 - 2026-12-18 (Khớp 100% Số Cell & Tên Instance Của Vivado 2025.2 Trong Implemented / Synthesized Schematic)

### Sửa lỗi & Cải tiến
- **Tự động cắt bỏ `IBUF` thừa không có tải trong `opt_design` & Schematic (`artix7-placer-router.js`, `schematic-viewer.js`):**
  - Với các cổng đầu vào khai báo nhưng không sử dụng (ví dụ `In[2]`, `In[3]` trong `Divisible_by_4`), bản Web tự cắt bỏ 2 bộ đệm `IBUF` lơ lửng và phát đúng cảnh báo `[Synth 8-7129] Port In[2]/In[3] in module Divisible_by_4 is either unconnected or has no load` giống hệt AMD Vivado 2025.2 Desktop.
  - Sơ đồ **Synthesized / Implemented Schematic** cho `Divisible_by_4` nay cho ra chính xác **4 Cells** (`In_IBUF[0]_inst`, `In_IBUF[1]_inst`, `Out_OBUF_inst_i_1 (LUT2)`, `Out_OBUF_inst`) thay vì 6 Cells thừa như trước.
- **Chuẩn hóa tên khối chuẩn Vivado & sửa hiển thị tọa độ `LOC` trên Implemented Schematic (`schematic-viewer.js`):**
  - Tự đổi tên nội bộ Yosys (`$iopadmap$...`, `$auto$simplemap...`) sang chuẩn Vivado (`<port>_IBUF[k]_inst`, `<port>_OBUF_inst`, `<port>_OBUF_inst_i_1`) và gắn đúng tọa độ `LOC=SLICE_XmYn` / `IOB_XmYn` khi xem chế độ `Implemented (Post-Route)`.

---

## v2025.2.6 - 2026-12-18 (Vivado 2025.2 Implementation Toàn Diện, Cửa Sổ Device Die Artix-7, 11 Công Cụ Phân Tích, Sửa Dark Mode, Chống Tự Đóng Hộp Thoại & Cô Lập Ctrl+A)

### Tính năng & Sửa lỗi lớn
- **`Run Implementation` giống 100% Vivado Desktop (`public/js/core/artix7-placer-router.js`, `public/js/ui/app-main.js`):**
  - Chạy chuỗi 3 giai đoạn thật (`opt_design -> place_design -> route_design`) trên mô hình die Artix-7 `xc7a35tcpg236-1`.
  - Các cổng chưa gán chân `.xdc` được tự động đặt tạm (`Auto-Placed Temporary IOB`) với mức `WARNING` và **KHÔNG còn chặn `Run Implementation`** (chỉ chặn lỗi đỏ `DRC NSTD-1 / UCIO-1` ở đúng bước `Generate Bitstream` giống hệt AMD Vivado 2025.2 Desktop).
- **Cửa sổ `Device` View (Bản đồ die chip Artix-7 `xc7a35tcpg236-1`, `public/js/ui/device-floorplan-viewer.js`):**
  - Nền đen chuẩn Vivado với 6 Clock Regions (`X0Y0..X1Y2`), cột IOB Bank cam (`Bank 14, 16, 34, 35`), trục Clock Spine (`BUFGCTRL` / `MMCM`), lưới `SLICE_XmYn`, cột `RAMB36` và `DSP48E1`.
  - Hiển thị các ô `SLICE`/`IOB`/`BUFG`/`BRAM`/`DSP` đã đặt và các tuyến dây định tuyến Manhattan (dây dữ liệu xanh lá, dây clock xanh dương, **Highlight Critical Path** màu đỏ).
  - Hỗ trợ zoom con lăn chuột cực sâu (`0.6x` đến `24x` soi tận từng BEL `A6LUT/AFF`), kéo di chuyển, Zoom Area, lịch sử Back/Forward, click soi `Properties` và nháy đúp **Cross-Probe** sang **Implemented Post-Route Schematic** (hiển thị luôn tọa độ `LOC=SLICE_XmYn` trên từng phần tử).
- **Đầy đủ 11 công cụ hoạt động thật dưới cả `Open Synthesized Design` và `Open Implemented Design` (`public/js/ui/design-analysis-tools.js`, `public/styles/device-analysis.css`):**
  - `Constraints Wizard` (3 bước tự phát hiện clock, derived clock và chân I/O Basys 3).
  - `Open Dataflow Design` (sơ đồ khối luồng dữ liệu bậc cao dùng ELK.js).
  - `Edit Timing Constraints` (trình sửa ràng buộc `create_clock`, `create_generated_clock`, `set_input_delay`, `set_output_delay`, `set_false_path`, `set_multicycle_path` đồng bộ 2 chiều với `.xdc`).
  - `Report Timing Summary` (kèm nút `Highlight Path in Device`), `Report Clock Networks`, `Report Clock Interaction` (ma trận CDC màu xanh/đỏ/cam/lam), `Report Methodology`, `Report DRC`, `Report Utilization`, `Report Power`, và `Schematic` (hỗ trợ 3 chế độ: `Elaborated RTL`, `Synthesized Artix-7`, `Implemented Post-Route`).
- **Sửa triệt để 3 lỗi UX quan trọng:**
  - **Dark Mode tương phản cao toàn cục:** Thêm `color-scheme: dark` và đồng bộ biến màu cho toàn bộ `Source Editor`, `Testbench`, `Dropdown <select>/<option>`, `Modals`, `Language Templates`, `Pin Planner`, `Tcl Console`, `Reports` và `Waveform Viewer` (không còn chữ trùng màu nền).
  - **Chống tự đóng / biến mất cửa sổ khi lướt hoặc nhả chuột ra ngoài:** Gỡ bỏ cơ chế tự đóng theo backdrop click trên tất cả hộp thoại (`app-main.js`, `start-page.js`, `manage-ip-studio.js`, `pin-planner-tcl.js`, `design-analysis-tools.js`) — hộp thoại chỉ đóng khi bấm nút `x`, `Cancel`, `Close`, `OK` hoặc `Esc`.
  - **Cô lập phím tắt `Ctrl + A` đúng trong cửa sổ đang sử dụng:** Theo dõi pane đang chọn để `Ctrl + A` chỉ bôi đen nội dung trong Editor, Log, Messages, Reports hoặc Hộp thoại đang mở, tuyệt đối không chọn tràn ra toàn bộ giao diện IDE.

---

## v2025.2.5 - 2026-12-18 (Sơ Đồ RTL Chuẩn Vivado, Cáp Micro-USB Thực Tế, Zoom/Pan Hardware Manager, Sạch Lỗi DRC & Quản Lý Cửa Sổ)

### Tính năng & Sửa lỗi lớn
- **Sơ đồ Elaborated RTL chuẩn AMD Vivado 2025.2 (`public/js/ui/schematic-viewer.js`):**
  - Tự rút gọn hằng số nguyên 32-bit thừa trong Verilog (ví dụ `? 1 : 0` không còn hiện `32'h00000001` / `32'h00000000` khi đầu ra chỉ dùng 1-bit).
  - Chuyển hằng `1'b1` / `1'b0` thành ký hiệu nguồn **VCC** (thanh ngang trên đỉnh) và đất **GND** (3 gạch ngang) giống Vivado Desktop.
  - Gộp mẫu so sánh + bộ chọn (`$logic_not` / `$eq` / `$ne` + `$mux`) thành khối **`RTL_MUX`** hình thang màu vàng nhạt chuẩn Vivado có chân chọn `S[...]` ở cạnh dưới, chân `I0` / `I1` / `O` rõ ràng và nhãn điều kiện trên dây (`S=2'b00`, `S=default`), dây RTL màu xanh lá đậm/nhạt theo độ rộng bus.
  - Sửa triệt để lỗi chữ **`MUX` bị đè lên nhãn chân `B[31:0]`** trên cả chế độ Elaborated RTL và Synthesized Artix-7.
- **Tương tác cáp Micro-USB (`J1`) thực tế 3 trạng thái trên Virtual Digilent Basys 3 (`public/js/hardware/basys3-board-ui.js`, `public/styles/basys3-board.css`):**
  - Bổ sung đầu cắm và dây cáp **Micro-USB PROG/UART (`J1`)** tương tác trực tiếp trên bo ảo (mặc định **đã rút** giống bo thật ngoài đời, có nút **Plug / Unplug Micro-USB** trên thanh Hardware Manager).
  - Mô phỏng đúng 3 trạng thái phần cứng: **Chưa cắm cáp** (mất nguồn hoàn toàn, JTAG ngắt kết nối) -> **Cắm cáp, công tắc `POWER (SW16)` tắt** -> **Cắm cáp + `POWER ON`** (sáng đèn đỏ `PWR`, nhận chip `xc7a35t_0`, cho phép **Program Device** bật đèn xanh `DONE`).
  - Rút cáp Micro-USB hoặc tắt công tắc `POWER` giữa chừng sẽ ngắt nguồn và tự xóa cấu hình SRAM trên FPGA (`DONE` tắt) đúng vật lý mạch thật.
- **Phóng to / thu nhỏ bằng con lăn chuột & Kéo di chuyển (Pan) trong Hardware Manager (`public/js/hardware/basys3-board-ui.js`, `public/styles/basys3-board.css`):**
  - Lăn chuột (`wheel`) phóng to/thu nhỏ mượt từ **40% đến 280%** bám đúng vị trí con trỏ chuột.
  - Kéo di chuyển tự do bằng kéo chuột trái vùng nền trống, kéo chuột giữa ở bất kỳ đâu, hoặc giữ `Space` + kéo chuột trái (không ảnh hưởng thao tác gạt Switch hay bấm Button), kèm thanh công cụ mini `- / % / + / Fit / 1:1` và double-click vùng nền để tự `Fit`.
- **Khử trùng lặp Messages, chuẩn hóa DRC & tự đồng bộ Top Module (`public/js/ui/app-main.js`):**
  - Sửa lỗi nhân đôi tin nhắn DRC trong bảng `Messages` và bổ sung bộ khử trùng lặp tự động.
  - Chuẩn hóa DRC đúng hành vi Vivado Desktop: ở bước **Lint / Elaborate / Synthesis**, thiếu chân `.xdc` (`DRC NSTD-1`, `DRC UCIO-1`) chỉ hiển thị `INFO` nhắc nhẹ (0 lỗi đỏ khi đang viết code mà chưa cắm bo); chỉ khóa lỗi `ERROR` khi chạy **Implementation / Generate Bitstream / Program Device**.
  - Tự động cập nhật `Top Module` và `Sim Top` khi người dùng đổi/dán tên `module` mới trong Editor, và sửa tiêu đề xanh `PROJECT MANAGER - <tên project>` luôn hiển thị đúng tên dự án đang mở.
- **Quản lý cửa sổ linh hoạt & nâng cấp `Default Layout` (`public/index.html`, `public/styles/vivado-theme.css`, `public/js/ui/app-main.js`):**
  - Kích hoạt thật các nút thu gọn / đóng (`-`, `x`) và phóng to (`Maximize` / `Esc` để khôi phục) trên các pane (`Flow Navigator`, `Sources`, `Properties`, `Workspace`, `Bottom Dock`), thêm tùy chọn hoán đổi cột trái/phải và khôi phục pane ẩn ngay từ thanh trạng thái hoặc menu `View` / `Layout`.
  - Tự lưu bố cục cửa sổ vào `localStorage`; chọn lại **`Default Layout`** sẵn có sẽ tự đặt lại toàn bộ kích thước chia khung, bật lại mọi pane bị ẩn, thoát phóng to và tự `Fit` bo Basys 3.

---

## v2025.2.4 - 2026-12-18 (Smart-Port 1-Click Launcher & Chống Đụng Cổng IPv4/IPv6)

### Tính năng & Sửa lỗi linh động cho file `.bat` / `.sh` / Server
- **Tự nhận diện ứng dụng lạ chiếm cổng trên cả IPv4 (`127.0.0.1`) và IPv6 (`::1`) (`server/index.js`):**
  - Bổ sung `probeLocalPort()` kiểm tra thực sự endpoint `/api/health` (`app: "webverilog-fpga"`) thay vì chỉ kiểm tra TCP mở cổng.
  - Nếu cổng mặc định `8080` đang bị ứng dụng khác chiếm (ví dụ web app khác chạy sẵn trên máy), server tự động thông báo và chuyển sang cổng trống gần nhất (`8081..8105`), không còn mở nhầm sang ứng dụng khác.
  - Nếu một phiên **WEBverilog.FPGA Vivado 2025.2** đã chạy sẵn trên bất kỳ cổng nào trong dải `8080..8105`, bấm lại file `.bat` sẽ tự mở ngay tab trình duyệt tới đúng phiên Vivado đang chạy mà không tạo trùng tiến trình.
  - Mở trình duyệt bằng địa chỉ `http://127.0.0.1:<port>` thay vì `localhost` để tránh xung đột vòng lặp IPv6 `::1` trên Windows.
- **Nâng cấp `1_CLICK_VIVADO_WEB.bat` và `1_click_vivado_web.sh`:**
  - Tự động đảm bảo thư mục lưu trữ `projects/` sẵn sàng trước khi khởi chạy.
  - Hỗ trợ truyền cổng tùy chọn qua tham số dòng lệnh (ví dụ `1_CLICK_VIVADO_WEB.bat 9000`) hoặc biến môi trường `PORT`, kèm cơ chế `--auto-port` bật mặc định.

---

## v2025.2.3 - 2026-12-18 (Vivado Start Page, Multi-Project Manager, Manage IP Studio, Thư Mục `projects/` Di Động & 4 Dự Án Mẫu Mới)

### Tính năng mới
- **Màn hình Vivado 2025.2 ML Edition Start Page (`public/js/ui/start-page.js`, `public/styles/start-page-ip.css`):**
  - Tái hiện đúng bố cục màn hình mở đầu của AMD Vivado 2025.2: logo vector AMD Vivado ML Edition, thanh menu tối giản (`File | Flow | Tools | Window | Help | Quick Access`), 3 thẻ **Quick Start** (`Create Project`, `Open Project`, `Open Example Project`), **Tasks** (`Manage IP`, `Open Hardware Manager`), **Learning Center** (`Documentation and Tutorials`, `Quick Take Videos`, `What's New in 2025.2`), cột **Recent Projects** bên phải và thanh **Tcl Console** thu gọn ở đáy.
  - Gỡ bỏ hoàn toàn mục **Vivado Store** theo yêu cầu.
  - Hỗ trợ `File -> Close Project (Start Page)` và nút **Start Page** trên thanh công cụ để đóng dự án và quay lại màn hình quản lý dự án bất kỳ lúc nào.
  - **New Project Wizard 4 bước**: Đặt tên và kiểu dự án, thêm/import file nguồn sẵn có, xem thông số board `Digilent Basys 3 (xc7a35tcpg236-1)`, tóm tắt và tạo project.
  - **Recent Projects** có menu chuột phải đầy đủ: `Open Project`, `Rename Project`, `Duplicate Project`, `Export Vivado Project (.zip)`, `Remove from Recent / Delete Project`.
- **Manage IP Studio mô phỏng sát Vivado Desktop (`public/js/ui/manage-ip-studio.js`):**
  - **IP Catalog** theo cây phân loại chuẩn Vivado có ô tìm kiếm và 9 lõi IP Artix-7 / Basys 3 tổng hợp 100% bằng Yosys (`Clocking Wizard`, `Block Memory Generator`, `FIFO Generator`, `AXI UART Lite`, `Binary Counter`, `PWM Generator`, `Multiplier`, `Button Debouncer`, `4-Digit 7-Segment Controller`).
  - **Customize IP Dialog 2 khung**: Cột trái vẽ sơ đồ chân **IP Symbol SVG** cập nhật trực tiếp theo thông số (hiển thị độ rộng bus, ký hiệu clock, mức tích cực thấp và mã VLNV); cột phải chia tab cấu hình tham số và xem trước mã HDL / `.veo`.
  - Tự động sinh bộ 3 file (`ip/<tên>/<tên>.v`, `.veo` instantiation template, `.xci` metadata JSON), hiển thị trong nhóm **IP Sources** của cây `Sources` và hỗ trợ nháy đúp file `.xci` (hoặc nút `Edit IP`) để mở lại Customize IP chỉnh sửa và sinh lại code.
- **Thư mục lưu trữ tập trung `projects/` & Khôi phục di động bằng kéo-thả (`public/js/core/project-store.js`, `server/index.js`, `projects/`):**
  - Tạo thư mục chuẩn `projects/` kèm `projects/workspace-manifest.json` và `projects/README.txt`.
  - Bổ sung bộ REST API `/api/projects` (`GET /api/projects`, `GET/PUT/DELETE /api/projects/:id`, `GET /api/projects/export-bundle`, `POST /api/projects/import-bundle`) ghi trực tiếp file `.v`, `.xdc`, `.xci`, `project.json` và file `.xpr` chuẩn Vivado xuống ổ cứng khi chạy Local / Codespaces, bảo vệ path-traversal nghiêm ngặt.
  - Tích hợp bộ nén/giải nén ZIP thuần JavaScript (không phụ thuộc thư viện ngoài, hỗ trợ cả STORE và DEFLATE), lưu bền vững IndexedDB trên GitHub Pages, hỗ trợ liên kết thư mục ổ cứng qua File System Access API, nút **Backup All Projects (.zip)** và **kéo-thả nguyên thư mục `projects/`, thư mục `.xpr` Vivado hoặc file `.zip` backup vào Start Page** để khôi phục 100% dự án trên máy mới.
- **Bổ sung 4 dự án mẫu mới (tổng cộng 10 dự án mẫu trong `public/js/examples/demo-projects.js`):**
  - `voicebridge_div4`: Bài 1 Voicebridge - Phát hiện số chia hết cho 4 (`Divisible_by_N` + `Divisible_tb` + `constraints.xdc`).
  - `voicebridge_led_multi_freq`: Bài 2 Voicebridge - LED nhấp nháy 4 tốc độ 1/2/4/8 Hz + bộ đồng bộ 2-FF chống metastability.
  - `voicebridge_uart_rx`: Bài 3 Voicebridge - UART RX 115200 8N1 & FSM (`uart_top_2` + `clk_mod` + `uart_rx_2` + `uart_2.xdc`).
  - `microblaze_v_basys3_soc`: Phương án A tái tạo `project_2` (MicroBlaze-V Preset) thành **RV32I Mini SoC** viết bằng Verilog thuần cho Basys 3 (CPU RV32I + ROM chương trình + `axi_gpio` + `axi_timer` + `axi_uartlite` 115200 + 7-seg, boot in `"MB-V OK"` qua UART và điều khiển LED/7-seg bằng Switch).
- **Viết lại toàn bộ `README.md` và `PATCH_NOTES.md` theo dạng văn bản sạch, không sử dụng bất kỳ icon hay emoji nào.**

### Kiểm chứng
- Kiểm thử tổng hợp `@yowasp/yosys` cho tất cả 9 lõi IP (17 biến thể tham số): **17 / 17 PASS, 0 lỗi cú pháp, 0 latch**.
- Kiểm thử tổng hợp và mô phỏng JIT cho cả 4 dự án mẫu mới:
  - `voicebridge_div4`: 1 LUT, 0 FF, 0 DRC error, 16/16 vector đúng.
  - `voicebridge_led_multi_freq`: 134 LUT, 31 FF, 0 DRC error, Smart Prescaler Turbo nhận diện thanh ghi 26-bit `count` và nháy đúng tỉ lệ 1/2/4/8 Hz.
  - `voicebridge_uart_rx`: 109 LUT, 33 FF, 0 DRC error, nhận đúng ký tự `'@'` (`0x40`), `'q'` (`0x71`), `'|'` (`0x7C`) ở tốc độ 115200 baud.
  - `microblaze_v_basys3_soc`: 2,555 LUT, 272 FF, 0 DRC error, boot in đúng `"MB-V OK\r\n"` qua UART 115200, phản chiếu `sw=0xCAFE` lên `led=0xCAFE` + 7-seg và echo ký tự `'Z'`.
- `npm test` (`tests/verify-all.mjs`): **18 / 18 PASS, 0 FAIL**.

---

## v2025.2.2 - 2026-12-18 (Desktop Vivado UX: Xóa file, Import file, Đóng/Mở Dropdown & Chuột phải Native)

### Tính năng & Sửa lỗi lớn
- **Quản lý file hoàn chỉnh trong `Sources` (`Design Sources`, `Constraints`, `Simulation Sources`):**
  - Thêm nút **Xóa file** trực tiếp trên từng dòng file trong `Sources` + phím tắt `Delete`, kèm hộp thoại xác nhận chuẩn Vivado, tự động đóng tab đang mở, tự chọn lại `Top Module` / `Sim Top` mới và lưu trạng thái.
  - Hỗ trợ **Đổi tên (`F2`)**, **Nhân bản file**, **Tải xuống file lẻ**, và luôn hiển thị cả file `.v` mới hoặc lỗi cú pháp trong Hierarchy.
- **Import file thật từ máy tính & Kéo-thả trực tiếp (`.v / .sv / .vh / .xdc / .mem / .hex`):**
  - Nâng cấp **Add Sources** thành hộp thoại 2 tab chuẩn Vivado (**Import Existing Files** có vùng kéo-thả + chọn nhiều file + tự nhận diện loại `src / constraints / sim` | **Create New File**).
  - Thêm nút **Import** trên thanh công cụ `Sources`, menu `File -> Import Existing Local Files (Ctrl+I)`, và kéo-thả file thẳng vào `Sources` hoặc `Code Editor`.
- **Sửa toàn bộ các hộp xổ xuống (Drop-box) & Mục đóng mở:**
  - Thanh Menu trên (`File / Edit / Flow / Tools / Reports / Window / Layout / View / Help`): Sửa selector `.menu-root`, mở chuẩn khi click, rê chuột chuyển mượt sang menu bên cạnh, đóng bằng `Esc` hoặc click ra ngoài.
  - **Flow Navigator**: Sửa class `.is-collapsed` cho toàn bộ 7 nhóm lớn, nối nút Mở/Thu gọn tất cả và mũi tên đóng/mở riêng cho từng mục con.
  - **Cây `Sources`**: Bấm trực tiếp vào từng thư mục để đóng/mở độc lập.
- **Menu chuột phải chuẩn phần mềm AMD Vivado 2025.2 desktop (`public/js/ui/vivado-context-menu.js`):**
  - Chặn menu chuột phải mặc định của trình duyệt trên toàn bộ IDE (vẫn giữ nút chuột phải giữ chốt nút Basys 3, con trỏ C2 trên Waveform và `Shift+Alt+Right-Click` cho DevTools).
  - Hiển thị bộ lệnh đúng ngữ cảnh tại: `Sources`, `Code Editor`, `Design Runs`, `Messages/Log/Tcl Console`, `Hardware Manager`, và `Flow Navigator / Project Summary`.

### Kiểm chứng
- `npm test`: **13 / 13 PASS**.
- Kiểm thử trình duyệt thực tế (`http://127.0.0.1:8080`): **5 / 5 hạng mục PASS, 0 lỗi JS Console, 0 lỗi mạng**.

---

## v2025.2.1 - 2026-12-18 (Hotfix Trình Duyệt & UX WebAssembly)

### Cải tiến & Sửa lỗi lớn từ kiểm thử trực tiếp trên GitHub Pages
- **Chống đơ trình duyệt 100% khi tổng hợp WebAssembly (`public/js/core/yosys-worker.js`):**
  - Chuyển toàn bộ `@yowasp/yosys` WASM (~79 MB) sang chạy trong **Module Web Worker** tách biệt khỏi Main Thread UI.
  - Hiển thị trực tiếp tiến độ tải `%` (`Loading WASM 0% -> 100%` + dung lượng MB) trên góc phải và thanh trạng thái.
  - Tự động kiểm tra hỗ trợ `WebAssembly.Suspending` (JSPI) của trình duyệt và thông báo rõ nếu trình duyệt cũ chưa hỗ trợ.
- **1-Click `Set Top` & Hộp thoại tự động gán chân DRC (`public/js/ui/app-main.js`):**
  - Thêm nút `Set Top` ngay cạnh từng module trong cây `Sources`.
  - Khi bấm `Open Hardware Manager` mà quên gán chân `.xdc`, tự bật hộp thoại 1-Click Auto-Assign Basys 3 Pins & Tiếp tục.
- **Sửa lỗi log & giao diện:**
  - Sửa log `[Bitgen]` in nhầm `(0 gates, 0 FFs)` sang hiển thị đúng `numCombCells` và `numFfCells`.
  - Sửa tiêu đề Hardware Manager bị lặp đuôi `.bit.bit`.
  - Lọc bỏ cảnh báo nhiễu nội bộ `Detected loop at $auto$alumacc...` của Yosys.
  - Sửa dropdown chọn dự án mẫu (`#demo-project-select`) không bị tràn chữ xuống thanh công cụ.

---

## v2025.2.0 - 2026-12-17 (Bản phát hành hoàn chỉnh - Verified End-to-End)

### Tính năng mới hoàn thiện
- **Giao diện chuẩn AMD Vivado 2025.2 Desktop (Light & Dark Mode):** `Flow Navigator`, `Sources`, `Properties`, `Project Summary`, trình soạn thảo Verilog/XDC đa tab, 4 thanh kéo giãn chia khung, `Quick Access (Ctrl+K)`, `Block Design`, `Language Templates`, `IP Catalog`, và khung đáy 5 tab (`Tcl Console`, `Messages`, `Log`, `Reports`, `Design Runs`).
- **Lõi Tổng hợp Artix-7 (`xc7a35tcpg236-1`) & Static Timing (`public/js/core/yosys-compile.js`):** Chạy `synth_xilinx -family xc7` bằng Native C++ Yosys (Codespaces) hoặc 100% WASM (`@yowasp/yosys` 0.71) với `gate2lut` + `opt_lut`, tính `Utilization`, `Timing STA`, `Power` và `DRC`.
- **Lõi Mô phỏng Verilog IEEE-1364 4 trạng thái (`0/1/X/Z`) & VCD (`public/js/core/behavioral-sim.js`):** Hỗ trợ C++ `iverilog + vvp` và trình thông dịch Pure-JS IEEE-1364 chạy offline.
- **Lõi Mô phỏng Netlist JIT Cycle-Accurate (`public/js/core/jit-sim-engine.js`) & Bo Digilent Basys 3 Ảo (`basys3-board-ui.js`, `basys3-vga-uart.js`):** Tốc độ 1.0 - 4.45 MHz chu kỳ/giây, 16 SW, 16 PWM LED, 5 nút nhấn (có nhiễu dội 2.5 ms), 4 LED 7 đoạn Active-Low (có cảnh báo Ghosting), màn hình VGA 640x480@60Hz, USB-UART 115200 8N1, PMOD Inspector, Virtual ILA và Smart Prescaler Turbo.
- **Sơ đồ mạch ELK.js (`schematic-viewer.js`), Xem sóng kiểu `xsim` (`waveform-viewer.js`) & Bản đồ chân `cpg236` (`pin-planner-tcl.js`, `basys3-db.js`).**
- **6 dự án mẫu Basys 3 ban đầu (`demo-projects.js`)** và bộ cài đặt 1-Click cho GitHub Codespaces, GitHub Pages, Windows (`1_CLICK_VIVADO_WEB.bat`) và Linux/macOS (`1_click_vivado_web.sh`).

### Sửa lỗi trong quá trình kiểm thử
- Sửa lỗi escape chuỗi `\r\n` / `\n` trong comment Verilog của `basys3_uart_echo`.
- Sửa lỗi trùng dấu trạng thái trên thanh góc phải (`app-main.js`).
- Bổ sung responsive overflow cho thanh menu ở màn hình nhỏ `<960px` (`vivado-theme.css`).
- Sửa lỗi cú pháp cắt ngang trước đó ở `pin-planner-tcl.js`.

### Kết quả kiểm chứng
- `npm test`: **13 / 13 PASS, 0 FAIL**.
- Kiểm tra trực tiếp trên trình duyệt (`http://127.0.0.1:8080`): **0 lỗi JS Console, 0 lỗi mạng (16/16 HTTP 200)**.

---

## v2025.2.0-alpha.1 - 2026-12-17 20:12
- Khởi tạo kiến trúc hợp đồng module (`docs/ARCHITECTURE_CONTRACTS.md`), kiểm chứng `@yowasp/yosys` 0.71 chạy `synth_xilinx -family xc7` trong WASM, xây dựng lớp nền Basys 3 DB, UI Vivado, Schematic, Waveform, Backend và bộ cài đặt 1-click.
