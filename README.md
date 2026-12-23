# kiem-tra-may-tinh

**`kiem-tra` — công cụ kiểm tra máy tính bằng tiếng Việt, chạy ngay trong terminal.**

Cài một lần, gõ `kiem-tra` là mở menu tương tác: kiểm tra bàn phím (tự nhận diện bàn phím gaming), virus & bảo mật, log sự kiện, phần cứng/ổ đĩa/pin, mạng và xuất báo cáo tổng hợp.

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/Gi%E1%BA%A5y%20ph%C3%A9p-MIT-blue.svg)](LICENSE)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#phát-triển)
[![GitHub](https://img.shields.io/badge/GitHub-kiem--tra--may--tinh-181717?logo=github&logoColor=white)](https://github.com/lamgameproz-sketch/kiem-tra-may-tinh)

- Không cần cài thêm thư viện (0 dependency), chỉ cần Node.js >= 18.
- Giao diện tiếng Việt, có màu, menu điều hướng bằng phím mũi tên, trình xem có cuộn.
- Dữ liệu được xử lý **cục bộ trên máy**, không gửi lên Internet.

---

## Cài đặt

> Yêu cầu: **Node.js >= 18** (khuyến nghị bản LTS mới). Trên Windows nên dùng **Windows Terminal** hoặc PowerShell để có giao diện đẹp nhất.

### Cài từ GitHub (toàn cục để gõ được `kiem-tra` ở mọi nơi)

**Cách 1 — cài trực tiếp từ kho GitHub (không cần tải mã nguồn về trước):**

```powershell
npm install -g https://github.com/lamgameproz-sketch/kiem-tra-may-tinh/archive/refs/heads/main.tar.gz
```

Hoặc nếu máy có `git`:

```powershell
npm install -g git+https://github.com/lamgameproz-sketch/kiem-tra-may-tinh.git
```

**Cách 2 — tải mã nguồn rồi cài:**

```powershell
git clone https://github.com/lamgameproz-sketch/kiem-tra-may-tinh.git
cd kiem-tra-may-tinh
npm install -g .
```

**Cách 3 — một dòng PowerShell (Windows):**

```powershell
irm https://raw.githubusercontent.com/lamgameproz-sketch/kiem-tra-may-tinh/main/install.ps1 | iex
```

Sau khi cài, mở terminal mới (nếu cần) và kiểm tra:

```powershell
kiem-tra --version
kiem-tra
```

Nếu dùng `npm` trên Windows và gặp lỗi không tìm thấy `kiem-tra`, hãy mở terminal mới để `PATH` được nạp lại, hoặc chạy `npm config get prefix` để xem thư mục cài đặt toàn cục.

> Gói cũng có thể được đăng lên npm để cài bằng `npm install -g kiem-tra-may-tinh` sau khi tác giả chạy `npm publish`. Hiện tại cách cài từ GitHub ở trên là cách được hỗ trợ sẵn.

---

## Dùng nhanh

```powershell
kiem-tra
```

Menu chính sẽ hiện ra:

```text
  ╭──────────────────────────────────────────────────────────────────────╮
  │                     KIỂM TRA MÁY TÍNH  ·  kiem-tra v1.0.0            │
  │             Chẩn đoán nhanh  ·  An toàn  ·  Hoạt động cục bộ         │
  ╰──────────────────────────────────────────────────────────────────────╯
   Máy: DESKTOP-ULGA5NC  ·  Người dùng: ban  ·  Windows

  ❯ 1. Tổng quan hệ thống
    2. Kiểm tra bàn phím
    3. Kiểm tra virus & bảo mật
    4. Kiểm tra log máy tính
    5. Phần cứng, ổ đĩa & pin
    6. Mạng & kết nối Internet
    7. Xuất báo cáo tổng hợp
    8. Hướng dẫn & thông tin

   ▸ CPU, RAM, bo mạch chủ, hệ điều hành, ổ đĩa và thời gian bật máy.

   ↑↓ hoặc J/K: di chuyển  ·  Enter: chọn  ·  1-8: chọn nhanh  ·  Q: thoát
```

Chọn một mục bằng **Enter** hoặc bấm **phím số** tương ứng. Sau khi xem xong, nhấn **Esc/Enter** để quay lại menu; chọn **Q** để thoát.

---

## Các mục kiểm tra

| # | Mục | Nội dung |
|---|-----|----------|
| 1 | **Tổng quan hệ thống** | Tên máy, hệ điều hành, CPU (nhân/luồng/xung nhịp/tải), RAM đã dùng/trống, bo mạch chủ, BIOS, GPU, ổ đĩa logic, thời gian bật máy. |
| 2 | **Kiểm tra bàn phím** | Sơ đồ bàn phím tương tác: nhấn phím nào, phím đó sáng xanh lá; hiện phím vừa bấm và tiến độ. Bàn phím gaming được nhận diện sẽ hiện thêm phím riêng của hãng và hàng phím media. |
| 3 | **Kiểm tra virus & bảo mật** | Trạng thái Windows Defender (bảo vệ thời gian thực, chữ ký virus, chống can thiệp), mối đe dọa đang hoạt động, lịch sử phát hiện, sản phẩm diệt virus đã đăng ký, tường lửa Windows, mục khởi động (Registry Run/RunOnce + Startup), file hosts. Có thể quét nhanh bằng Defender. |
| 4 | **Kiểm tra log máy tính** | Đọc Windows Event Log (System + Application), các sự kiện mức Nghiêm trọng / Lỗi / Cảnh báo trong 7 ngày gần nhất (đổi bằng `--days`), tô màu theo mức độ, hiển thị thời gian, nguồn, ID sự kiện và nội dung. |
| 5 | **Phần cứng, ổ đĩa & pin** | Sức khỏe ổ đĩa vật lý (SMART: nhiệt độ, độ mòn, giờ hoạt động, lỗi đọc/ghi), dung lượng còn trống từng ổ (cảnh báo dưới 10%), thanh RAM (khe, dung lượng, tốc độ, loại), pin, tải CPU. |
| 6 | **Mạng & kết nối Internet** | Bộ điều hợp, IPv4/IPv6, MAC, gateway, DNS, DHCP, tốc độ kết nối; ping gateway/1.1.1.1, TCP 1.1.1.1:443, phân giải DNS; kết luận Đang online / Kết nối hạn chế / Mất kết nối kèm gợi ý. |
| 7 | **Xuất báo cáo tổng hợp** | Chạy tất cả nhóm kiểm tra, lưu báo cáo văn bản thuần `.txt` (UTF-8 có BOM để Notepad hiển thị đúng tiếng Việt) vào thư mục hiện tại (hoặc Documents), đồng thời xem được ngay trên màn hình. |
| 8 | **Hướng dẫn & thông tin** | Cách dùng, phím tắt, lưu ý quan trọng và giới hạn của công cụ. |

---

## Kiểm tra bàn phím

- **Bố cục tiêu chuẩn** hiển thị mặc định: Esc, F1–F12, các hàng phím chính, phím điều hướng và numpad — **102 phím** có thể kiểm tra.
- **Chỉ khi phát hiện bàn phím gaming**, sơ đồ mới hiện thêm:
  - Hàng phím riêng của hãng (màu vàng, **không tính vào tiến độ** vì firmware có thể không gửi mã phím chuẩn): `G1`–`G6`, `Game`, `WinLk`, `Prof`, `RGB`, `Power`.
  - Hàng phím media (kiểm tra được): `Prev`, `Play`, `Next`, `Stop`, `Mute`, `Vol-`, `Vol+`, `Calc`, `Mail`, `Web` — nâng tổng số phím kiểm tra lên **112**.
- Trên Windows, công cụ dùng **low-level keyboard hook** (`WH_KEYBOARD_LL`) để bắt đủ phím numpad, mũi tên, media… và tạm chặn phím không cho gõ lan ra ứng dụng khác trong lúc test. Nếu hook không khởi động được, công cụ tự chuyển sang chế độ đọc phím của terminal (hoặc dùng `kiem-tra keyboard --compat` để chủ động dùng chế độ này).
- Nhấn **Esc** để thoát khỏi màn hình test.
- Lưu ý: phím `Fn`, phím nguồn/`Power`/`Shutdown`, phím riêng của hãng thường do firmware hoặc phần mềm hãng xử lý nên có thể không tạo ra sự kiện bàn phím chuẩn; `Ctrl+Alt+Del` do Windows xử lý nên hook không chặn được. Hãy giữ cửa sổ terminal ở trước khi test.

### Cách nhận diện bàn phím gaming

Đây là **suy đoán theo kinh nghiệm** (không phải phép đo phần cứng tuyệt đối): dựa trên danh sách thiết bị bàn phím PnP đang kết nối, tên hãng/model gaming (Razer, Corsair, SteelSeries, HyperX, Logitech dòng G/Pro X, A4Tech Bloody, Keychron, Wooting, Redragon, Akko, Aula, ASUS ROG/TUF, MSI, Alienware, v.v.) và USB vendor ID của các hãng chuyên gaming. Bàn phím văn phòng phổ thông (ví dụ Logitech K120/K380, bàn phím theo máy) được giữ ở bố cục tiêu chuẩn.

---

## Kiểm tra virus & bảo mật

Đây là **kiểm tra nhanh, chỉ đọc** dựa trên dữ liệu thật của hệ thống:

- Windows Defender: bảo vệ thời gian thực, chống virus/gián điệp, giám sát hành vi, chữ ký virus (phiên bản + thời điểm cập nhật), lần quét nhanh/toàn bộ gần nhất, chống can thiệp (Tamper Protection).
- Mối đe dọa đang hoạt động và lịch sử phát hiện gần đây (tên mối đe dọa, thời gian, đường dẫn tệp, đã xử lý thành công hay chưa). Lịch sử đã xử lý thành công **không** bị báo nhầm là đang nhiễm.
- Sản phẩm diệt virus đã đăng ký với Windows Security Center và trạng thái tường lửa Windows (Domain/Private/Public).
- Mục khởi động: `HKLM/HKCU ...\Run`, `RunOnce`, thư mục Startup — so với mẫu hành vi đáng ngờ (PowerShell ẩn/mã hóa, `mshta`, `certutil -urlcache`, `cmd /c`, tệp thực thi trong thư mục tạm…), có loại trừ updater hợp lệ phổ biến.
- File hosts: ánh xạ tùy chỉnh, cảnh báo tên miền cập nhật/bảo mật bị chặn hoặc bị trỏ tới IP không phải localhost.
- **Quét nhanh bằng Windows Defender**: trong màn hình bảo mật nhấn **S**, hoặc chạy `kiem-tra virus --scan` (cần quyền Administrator để chắc chắn chạy được; có thể mất vài phút). Sau khi quét, kết quả được đọc lại.

> Công cụ không thay thế phần mềm diệt virus chuyên dụng. Kết quả "ỔN ĐỊNH" nghĩa là chưa phát hiện dấu hiệu bất thường theo các tiêu chí trên.

---

## Log máy tính

- Nguồn: **Windows Event Log** — log `System` và `Application`, mức `Nghiêm trọng` (1), `Lỗi` (2), `Cảnh báo` (3).
- Mặc định lấy **7 ngày** gần nhất, tối đa 80 sự kiện mỗi log (mới nhất ở trên). Đổi số ngày bằng `--days <1-90>`.
- Log `Security` không được đọc vì cần quyền Administrator.
- Trên macOS/Linux lệnh này chỉ thông báo không hỗ trợ đầy đủ.

---

## Phần cứng, ổ đĩa & pin

- Ổ đĩa vật lý: tên, loại (SSD/HDD), bus (SATA/NVMe…), dung lượng, tình trạng sức khỏe (`Healthy`/`Warning`/`Unhealthy`), trạng thái hoạt động, và chỉ số SMART nếu ổ và Windows cung cấp (nhiệt độ, độ mòn %, giờ hoạt động, lỗi đọc/ghi). Có cảnh báo khi nhiệt độ >= 70°C hoặc độ mòn >= 80%.
- Dung lượng các ổ logic: trống/đã dùng, phần trăm đã dùng, hệ thống tệp; cảnh báo khi còn dưới 10% trống.
- Thanh RAM: khe, dung lượng, tốc độ, loại (DDR3/DDR4/DDR5…), hãng, mã linh kiện.
- Pin (nếu có): phần trăm, đang sạc / dùng pin, cảnh báo pin yếu.
- Tải CPU hiện tại.

---

## Mạng & kết nối Internet

- Liệt kê bộ điều hợp đang bật: tên, mô tả, IPv4/IPv6, MAC, gateway, DNS, DHCP, tốc độ liên kết, tên mạng Wi-Fi và loại mạng (Riêng tư/Công cộng).
- Kiểm tra nhanh: ping gateway, ping `1.1.1.1`, kết nối TCP `1.1.1.1:443`, phân giải DNS `www.microsoft.com` (kèm thời gian phản hồi).
- Kết luận: **ĐANG ONLINE**, **KẾT NỐI HẠN CHẾ** (chỉ có mạng nội bộ/DNS) hoặc **MẤT KẾT NỐI** kèm gợi ý xử lý.

---

## Dòng lệnh

```text
kiem-tra                         Mở menu tương tác (mặc định)
kiem-tra menu                    Mở menu tương tác
kiem-tra info | system           Tổng quan hệ thống
kiem-tra keyboard [--compat]     Kiểm tra bàn phím (cần terminal tương tác)
kiem-tra virus | security [--scan]
                                 Kiểm tra virus & bảo mật
kiem-tra logs [--days <1-90>]    Xem log System + Application
kiem-tra hardware                Phần cứng, ổ đĩa & pin
kiem-tra network                 Mạng & kết nối Internet
kiem-tra report [--output <file> | --stdout]
                                 Tạo báo cáo tổng hợp và lưu file .txt
kiem-tra about                   Hướng dẫn & thông tin
kiem-tra --help | -h             Trợ giúp
kiem-tra --version | -v          Phiên bản
```

### Tuỳ chọn chung

| Tuỳ chọn | Ý nghĩa |
|----------|---------|
| `--json` | Xuất dữ liệu JSON cho `info`, `virus`, `logs`, `hardware`, `network`, `report`. |
| `--no-color` / `--color` | Tắt/bật màu (mặc định tự phát hiện terminal; tôn trọng `NO_COLOR`). |
| `--no-pager` | In trực tiếp ra stdout thay vì mở trình xem cuộn toàn màn hình. |
| `--compat` | (chỉ `keyboard`) Dùng chế độ đọc phím của terminal thay cho hook Windows. |
| `--scan` | (chỉ `virus`) Quét nhanh bằng Windows Defender trước khi đọc kết quả. |
| `--days <1-90>` | (chỉ `logs`) Số ngày lấy log, mặc định 7. |
| `--output <file>`, `-o` | (chỉ `report`) Lưu báo cáo vào đường dẫn chỉ định. |
| `--stdout` | (chỉ `report`) In toàn bộ báo cáo ra màn hình, không lưu file. |

Khi không có terminal tương tác (ví dụ trong pipeline/CI), `kiem-tra` tự in trợ giúp; các lệnh dữ liệu (`info`, `virus`, `logs`, `hardware`, `network`, `report`, `about`) in trực tiếp văn bản, không mở trình xem.

### Ví dụ

```powershell
# Xem nhanh toàn bộ thông tin hệ thống dạng văn bản
kiem-tra info --no-color

# Xuất JSON để xử lý tiếp
kiem-tra info --json > thong-tin.json
kiem-tra virus --json > bao-mat.json
kiem-tra network --json > mang.json

# Log 3 ngày gần nhất, không màu
kiem-tra logs --days 3 --no-color

# Quét nhanh Defender rồi xuất báo cáo JSON
kiem-tra virus --scan --json > ket-qua-quet.json

# Tạo báo cáo tổng hợp, lưu vào Desktop
kiem-tra report --output "C:\Users\me\Desktop\bao-cao.txt"
kiem-tra report --stdout | Out-File -Encoding utf8 bao-cao.txt
```

### Mã thoát

| Mã | Ý nghĩa |
|----|---------|
| `0` | Thành công |
| `1` | Lỗi khi thực thi (không đọc được dữ liệu, thiếu TTY, quét thất bại…) |
| `2` | Tham số/lệnh không hợp lệ |

---

## Phím tắt

| Màn hình | Phím |
|----------|------|
| Menu chính | `↑`/`↓` hoặc `J`/`K`: di chuyển · `Enter`: chọn · `1`–`8`: chọn nhanh · `PageUp`/`PageDown`: cuộn trang · `Home`/`End`: đầu/cuối · `Q` hoặc `Esc`: thoát |
| Trình xem nội dung | `↑`/`↓` hoặc `J`/`K`: cuộn từng dòng · `PageUp`/`PageDown`/`Space`/`F`/`B`: cuộn trang · `Home`/`End` hoặc `G`/`Shift+G`: đầu/cuối · `Enter`/`Esc`/`Q`: quay lại · `Ctrl+C`: thoát ngay |
| Kiểm tra bàn phím | `Esc`: thoát · màu xanh lá = phím đã test · nền xanh = phím đang giữ |
| Bảo mật | `S`: quét nhanh bằng Windows Defender · `R`: đọc lại trạng thái · `Esc`: quay lại |

---

## Quyền riêng tư & an toàn

- Công cụ **chỉ đọc** thông tin hệ thống, không tự sửa registry, không cài đặt gì, không gửi dữ liệu đi đâu.
- Kiểm tra mạng có thực hiện ping/TCP/DNS ra Internet tới `1.1.1.1` và `www.microsoft.com` (đúng bản chất của việc kiểm tra kết nối).
- Quét Defender chỉ chạy khi bạn chủ động chọn (`S` hoặc `--scan`).
- Báo cáo chỉ được ghi ra file khi bạn chọn mục **Xuất báo cáo tổng hợp** hoặc dùng lệnh `report`.
- Phím `Power`/`Shutdown` trên sơ đồ bàn phím gaming chỉ để hiển thị — công cụ **không bao giờ** kích hoạt chúng.

## Giới hạn đã biết

- Phần lớn tính năng nâng cao (Defender, Event Log, SMART, pin, bộ điều hợp) chỉ đầy đủ trên **Windows 10/11** với Windows PowerShell 5.1 có sẵn. Trên macOS/Linux, `info`, `keyboard` (chế độ terminal), `network`, `report` và nhận diện bàn phím Linux cơ bản vẫn chạy; các mục khác sẽ báo không hỗ trợ.
- Cần quyền Administrator để quét nhanh Defender hoặc đọc một số log/ổ đĩa; thiếu quyền sẽ hiện thông báo thay vì báo sai.
- Hook bàn phím toàn cục tạm chặn phím trong lúc test; không chặn được `Ctrl+Alt+Del` và không thấy phím `Fn`/nguồn nếu firmware không gửi mã chuẩn.
- Nhận diện bàn phím gaming là heuristic theo tên/USB vendor ID, có thể sai với thiết bị lạ hoặc bàn phím tự lắp (custom).
- WMI/CIM có thể trả về thiếu chỉ số SMART tùy ổ đĩa/bo mạch chủ.
- Chưa hỗ trợ đầy đủ log/mạng/phần cứng trên macOS/Linux.

---

## Phát triển

```powershell
git clone https://github.com/lamgameproz-sketch/kiem-tra-may-tinh.git
cd kiem-tra-may-tinh
npm test            # chạy toàn bộ bài kiểm thử (node:test), không cần dependency
npm run check       # kiểm tra cú pháp entry point
node bin/kiem-tra.js --help
```

Cấu trúc thư mục:

```text
bin/kiem-tra.js              Điểm thực thi lệnh `kiem-tra`
src/cli.js                   Phân tích tham số, điều hướng CLI/menu
src/menu.js                  Menu tương tác
src/pager.js                 Trình xem có cuộn + màn hình chờ
src/actions.js               Điều phối các màn hình chức năng
src/ui.js, src/util.js       Màu ANSI, định dạng, gọi lệnh/PowerShell
src/version.js               Đọc metadata từ package.json
src/checks/system.js         Tổng quan hệ thống
src/checks/security.js       Virus & bảo mật
src/checks/logs.js           Event Log
src/checks/hardware.js       Phần cứng, ổ đĩa, pin
src/checks/network.js        Mạng & Internet
src/checks/report.js         Báo cáo tổng hợp
src/keyboard/layout.js       Bố cục phím, ánh xạ phím, vẽ sơ đồ
src/keyboard/detect.js       Nhận diện bàn phím gaming
src/keyboard/hook.js         Engine kiểm tra bàn phím tương tác
src/keyboard/win-key-hook.ps1 Hook bàn phím Windows (PowerShell + C#)
test/                        Kiểm thử đơn vị & tích hợp CLI
```

Đóng góp: mở issue hoặc pull request tại [GitHub Issues](https://github.com/lamgameproz-sketch/kiem-tra-may-tinh/issues).

## Giấy phép

[MIT](LICENSE) © 2026 lamgameproz-sketch
