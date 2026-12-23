# kiem-tra-may-tinh

**`kiem-tra` — công cụ kiểm tra máy tính bằng tiếng Việt, chạy ngay trong terminal.**

Cài một lần, gõ `kiem-tra` là mở menu tương tác: kiểm tra bàn phím (tự nhận diện bàn phím gaming), màn hình cảm ứng (chỉ hiện khi máy có cảm ứng), virus & bảo mật, log sự kiện, phần cứng/ổ đĩa/pin, mạng, xuất báo cáo tổng hợp và chạy nền ẩn tự khởi động cùng Windows.

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/Gi%E1%BA%A5y%20ph%C3%A9p-MIT-blue.svg)](LICENSE)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#phát-triển)
[![GitHub](https://img.shields.io/badge/GitHub-kiem--tra--may--tinh-181717?logo=github&logoColor=white)](https://github.com/lamgameproz-sketch/kiem-tra-may-tinh)

- Không cần cài thêm thư viện (0 dependency), chỉ cần Node.js >= 18.
- Giao diện tiếng Việt, có màu, menu điều hướng bằng phím mũi tên, trình xem có cuộn (Backspace quay lại menu).
- Mục **kiểm tra màn hình cảm ứng** chỉ xuất hiện trong menu khi hệ thống nhận diện được màn hình cảm ứng; trang kiểm tra chỉ phản ứng với ngón tay, bỏ qua chuột/bàn phím.
- **Chạy nền ẩn & tự khởi động cùng Windows**: tiến trình riêng không mở cửa sổ, chỉ bật khi bạn chủ động cài đặt.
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

> Script cài đặt để dạng thuần ASCII, không BOM để lệnh `irm ... | iex` chạy ổn định trên cả Windows PowerShell 5.1 và PowerShell 7. Nếu trước đó bạn gặp lỗi `The assignment expression is not valid`, hãy chạy lại lệnh trên.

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
  │                     KIỂM TRA MÁY TÍNH  ·  kiem-tra v1.1.0            │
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
    8. Chạy nền & tự khởi động
    9. Hướng dẫn & thông tin

   ▸ CPU, RAM, bo mạch chủ, hệ điều hành, ổ đĩa và thời gian bật máy.

   ↑↓ hoặc J/K: di chuyển  ·  Enter: chọn  ·  1-9: chọn nhanh  ·  Q: thoát
```

> Nếu máy có màn hình cảm ứng, mục **Kiểm tra màn hình cảm ứng** được chèn vào vị trí thứ 3 (sau *Kiểm tra bàn phím*), menu có 10 mục và phím `1`–`9`, `0` dùng để chọn nhanh. Máy không có cảm ứng sẽ không thấy mục này.

Chọn một mục bằng **Enter** hoặc bấm **phím số** tương ứng. Sau khi xem xong, nhấn **Enter**, **Esc** hoặc **Backspace** để quay lại menu; chọn **Q** để thoát.

---

## Các mục kiểm tra

| # | Mục | Nội dung |
|---|-----|----------|
| 1 | **Tổng quan hệ thống** | Tên máy, hệ điều hành, CPU (nhân/luồng/xung nhịp/tải), RAM đã dùng/trống, bo mạch chủ, BIOS, GPU, ổ đĩa logic, thời gian bật máy. |
| 2 | **Kiểm tra bàn phím** | Sơ đồ bàn phím tương tác: nhấn phím nào, phím đó sáng xanh lá; hiện phím vừa bấm và tiến độ. Bàn phím gaming được nhận diện sẽ hiện thêm phím riêng của hãng và hàng phím media. |
| 3* | **Kiểm tra màn hình cảm ứng** | *Chỉ hiện khi máy được nhận diện có màn hình cảm ứng.* Mở trang kiểm tra cục bộ trong trình duyệt với 9 điểm chạm; chỉ tính thao tác cảm ứng (ngón tay), bỏ qua chuột, bàn di chuột, bút và bàn phím. |
| 4 | **Kiểm tra virus & bảo mật** | Trạng thái Windows Defender (bảo vệ thời gian thực, chữ ký virus, chống can thiệp), mối đe dọa đang hoạt động, lịch sử phát hiện, sản phẩm diệt virus đã đăng ký, tường lửa Windows, mục khởi động (Registry Run/RunOnce + Startup), file hosts. Có thể quét nhanh bằng Defender. |
| 5 | **Kiểm tra log máy tính** | Đọc Windows Event Log (System + Application), các sự kiện mức Nghiêm trọng / Lỗi / Cảnh báo trong 7 ngày gần nhất (đổi bằng `--days`), tô màu theo mức độ, hiển thị thời gian, nguồn, ID sự kiện và nội dung. |
| 6 | **Phần cứng, ổ đĩa & pin** | Sức khỏe ổ đĩa vật lý (SMART: nhiệt độ, độ mòn, giờ hoạt động, lỗi đọc/ghi), dung lượng còn trống từng ổ (cảnh báo dưới 10%), thanh RAM (khe, dung lượng, tốc độ, loại), pin, tải CPU. |
| 7 | **Mạng & kết nối Internet** | Bộ điều hợp, IPv4/IPv6, MAC, gateway, DNS, DHCP, tốc độ kết nối; ping gateway/1.1.1.1, TCP 1.1.1.1:443, phân giải DNS; kết luận Đang online / Kết nối hạn chế / Mất kết nối kèm gợi ý. |
| 8 | **Xuất báo cáo tổng hợp** | Chạy tất cả nhóm kiểm tra, lưu báo cáo văn bản thuần `.txt` (UTF-8 có BOM để Notepad hiển thị đúng tiếng Việt) vào thư mục hiện tại (hoặc Documents), đồng thời xem được ngay trên màn hình. |
| 9 | **Chạy nền & tự khởi động** | Xem trạng thái tiến trình nền ẩn (Defender, dung lượng ổ đĩa, pin, tải CPU), bật/tắt tự khởi động cùng Windows, chạy nền ngay, dừng nền hoặc kiểm tra nền một lần. |
| 10 | **Hướng dẫn & thông tin** | Cách dùng, phím tắt, lưu ý quan trọng và giới hạn của công cụ. |

\* Mục cảm ứng được chèn vào vị trí thứ 3 khi máy có cảm ứng, các mục sau tự động dồn số (tổng cộng 10 mục).

---

## Kiểm tra bàn phím

- **Bố cục tiêu chuẩn** hiển thị mặc định: Esc, F1–F12, các hàng phím chính, phím điều hướng và numpad — **102 phím** có thể kiểm tra.
- **Chỉ khi phát hiện bàn phím gaming**, sơ đồ mới hiện thêm:
  - Hàng phím riêng của hãng (màu vàng, **không tính vào tiến độ** vì firmware có thể không gửi mã phím chuẩn): `G1`–`G6`, `Game`, `WinLk`, `Prof`, `RGB`, `Power`.
  - Hàng phím media (kiểm tra được): `Prev`, `Play`, `Next`, `Stop`, `Mute`, `Vol-`, `Vol+`, `Calc`, `Mail`, `Web` — nâng tổng số phím kiểm tra lên **112**.
- Trên Windows, công cụ dùng **low-level keyboard hook** (`WH_KEYBOARD_LL`) để bắt đủ phím numpad, mũi tên, media… và tạm chặn phím không cho gõ lan ra ứng dụng khác trong lúc test. Nếu hook không khởi động được, công cụ tự chuyển sang chế độ đọc phím của terminal (hoặc dùng `kiem-tra keyboard --compat` để chủ động dùng chế độ này).
- Lưu ý: phím `Fn`, phím nguồn/`Power`/`Shutdown`, phím riêng của hãng thường do firmware hoặc phần mềm hãng xử lý nên có thể không tạo ra sự kiện bàn phím chuẩn; `Ctrl+Alt+Del` do Windows xử lý nên hook không chặn được. Hãy giữ cửa sổ terminal ở trước khi test.
- Nhấn **Esc** để thoát khỏi màn hình test.

### Cách nhận diện bàn phím gaming

Đây là **suy đoán theo kinh nghiệm** (không phải phép đo phần cứng tuyệt đối): dựa trên danh sách thiết bị bàn phím PnP đang kết nối, tên hãng/model gaming (Razer, Corsair, SteelSeries, HyperX, Logitech dòng G/Pro X, A4Tech Bloody, Keychron, Wooting, Redragon, Akko, Aula, ASUS ROG/TUF, MSI, Alienware, v.v.) và USB vendor ID của các hãng chuyên gaming. Bàn phím văn phòng phổ thông (ví dụ Logitech K120/K380, bàn phím theo máy) được giữ ở bố cục tiêu chuẩn.

---

## Kiểm tra màn hình cảm ứng

- **Chỉ xuất hiện khi máy có màn hình cảm ứng.** Khi khởi động menu, công cụ dò thiết bị cảm ứng:
  - Windows: `GetSystemMetrics(94/95)` (SM_DIGITIZER/SM_MAXIMUMTOUCHES) kết hợp danh sách thiết bị PnP (`Win32_PnPEntity`), loại trừ touchpad/trackpad, chuột, bàn phím và bút cảm ứng.
  - Linux: đọc `/proc/bus/input/devices`, tìm thiết bị có cờ digitizer hoặc số điểm chạm.
  - macOS: chưa hỗ trợ nhận diện (mục cảm ứng ẩn).
- Nếu không phát hiện cảm ứng, mục **Kiểm tra màn hình cảm ứng** bị ẩn khỏi menu; lệnh `kiem-tra touch` vẫn báo rõ trạng thái và không mở trang test.
- Khi phát hiện cảm ứng, mục này nằm ở vị trí thứ 3 trong menu. Chọn mục (hoặc chạy `kiem-tra touch`) sẽ mở một máy chủ HTTP cục bộ trên `127.0.0.1` với cổng ngẫu nhiên và mở trang kiểm tra trong trình duyệt mặc định.
- Trang kiểm tra có **9 vùng chạm**; chạm lần lượt bằng ngón tay đủ 9 vùng để đạt. Trang **chỉ tính sự kiện cảm ứng** (`pointerType === 'touch'`), mọi thao tác chuột, bàn di chuột, bút hoặc bàn phím đều bị bỏ qua và không làm sáng vùng chạm.
- Kết quả được gửi lại cục bộ (`POST /api/result`), hiển thị trong terminal (đạt/chưa hoàn tất/đóng tab/timeout kèm số thao tác không phải cảm ứng đã bỏ qua) rồi máy chủ tự đóng. Không có dữ liệu nào ra ngoài máy.
- Có thể xuất thông tin nhận diện dưới dạng JSON mà không mở trình duyệt: `kiem-tra touch --json`.

---

## Chạy nền & tự khởi động cùng Windows

- **Tiến trình nền riêng, ẩn hoàn toàn**: một tiến trình Node tách biệt (`kiem-tra background --run`) chạy không cửa sổ, không chiếm terminal, kiểm tra định kỳ mỗi **15 phút** (đổi bằng `--interval <1-1440>` phút).
- Mỗi chu kỳ chỉ đọc: trạng thái Windows Defender (bảo vệ thời gian thực, giám sát hành vi, mối đe dọa, tuổi chữ ký), dung lượng trống các ổ đĩa (cảnh báo dưới 10%), pin (cảnh báo ≤ 20% khi không sạc) và tải CPU.
- Kết quả ghi vào thư mục dữ liệu người dùng: `%LOCALAPPDATA%\kiem-tra-may-tinh\` (Windows), `~/.local/state/kiem-tra-may-tinh/` (Linux), `~/Library/Application Support/kiem-tra-may-tinh/` (macOS), hoặc thư mục chỉ định trong biến môi trường `KIEM_TRA_HOME`:
  - `daemon.json` — khoá đơn phiên (pid, chu kỳ, thời điểm bắt đầu)
  - `status.json` — trạng thái và kết quả kiểm tra gần nhất
  - `background.log` — nhật ký các lần phát hiện cảnh báo
  - `launcher.vbs` — tệp khởi chạy ẩn dùng cho tự khởi động (chỉ Windows)
- **Tự khởi động cùng Windows**: dùng khoá `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, tên `kiem-tra-may-tinh`, trỏ tới `wscript.exe //B //NoLogo "<launcher.vbs>"`. Không cần quyền Administrator, không sửa khoá hệ thống dùng chung.
- Công cụ cũng nhận diện đúng mục tự khởi động do chính nó tạo để **không tự báo nhầm** trong phần kiểm tra virus & bảo mật (mục giả mạo cùng tên nhưng trỏ tệp khác vẫn bị cảnh báo).

### Lệnh và phím tắt chạy nền

```powershell
kiem-tra background --status            # xem trạng thái nền + tự khởi động bằng tiến trình nền ẩn
kiem-tra background --once              # kiểm tra nền một lần rồi in kết quả
kiem-tra background --start --interval 30   # khởi động tiến trình nền ẩn, kiểm tra mỗi 30 phút
kiem-tra background --stop              # dừng tiến trình nền
kiem-tra autostart install --interval 15    # bật tự khởi động cùng Windows và chạy nền ngay
kiem-tra autostart status               # xem trạng thái tự khởi động
kiem-tra autostart uninstall            # tắt tự khởi động và dừng tiến trình nền
```

Trong màn hình **Chạy nền & tự khởi động** của menu: `B` bật tự khởi động · `T` tắt · `C` chạy nền ngay · `D` dừng nền · `K` kiểm tra ngay · `R` tải lại. Nhấn **Enter/Esc/Backspace** để quay lại menu.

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
kiem-tra touch                    Kiểm tra màn hình cảm ứng (menu chỉ hiện khi máy có cảm ứng)
kiem-tra virus | security [--scan]
                                 Kiểm tra virus & bảo mật
kiem-tra logs [--days <1-90>]    Xem log System + Application
kiem-tra hardware                Phần cứng, ổ đĩa & pin
kiem-tra network                 Mạng & kết nối Internet
kiem-tra report [--output <file> | --stdout]
                                 Tạo báo cáo tổng hợp và lưu file .txt
kiem-tra background [--status | --once | --start | --stop | --run] [--interval <1-1440>]
                                 Tiến trình nền ẩn & kiểm tra nền
kiem-tra autostart <install | uninstall | status> [--interval <1-1440>]
                                 Tự khởi động cùng Windows (HKCU Run)
kiem-tra about                   Hướng dẫn & thông tin
kiem-tra --help | -h             Trợ giúp
kiem-tra --version | -v          Phiên bản
```

### Tuỳ chọn chung

| Tuỳ chọn | Ý nghĩa |
|----------|---------|
| `--json` | Xuất dữ liệu JSON cho `info`, `touch`, `virus`, `logs`, `hardware`, `network`, `report`, `background`, `autostart`. |
| `--no-color` / `--color` | Tắt/bật màu (mặc định tự phát hiện terminal; tôn trọng `NO_COLOR`). |
| `--no-pager` | In trực tiếp ra stdout thay vì mở trình xem cuộn toàn màn hình. |
| `--compat` | (chỉ `keyboard`) Dùng chế độ đọc phím của terminal thay cho hook Windows. |
| `--scan` | (chỉ `virus`) Quét nhanh bằng Windows Defender trước khi đọc kết quả. |
| `--days <1-90>` | (chỉ `logs`) Số ngày lấy log, mặc định 7. |
| `--output <file>`, `-o` | (chỉ `report`) Lưu báo cáo vào đường dẫn chỉ định. |
| `--stdout` | (chỉ `report`) In toàn bộ báo cáo ra màn hình, không lưu file. |
| `--status`, `--once`, `--start`, `--stop`, `--run` | (chỉ `background`) Hành động cho tiến trình nền (mặc định `--status`). `--run` là vòng lặp nền ẩn dùng nội bộ. |
| `--interval <1-1440>` | (chỉ `background --start/--run` hoặc `autostart install`) Chu kỳ kiểm tra nền tính bằng phút, mặc định 15. |

Khi không có terminal tương tác (ví dụ trong pipeline/CI), `kiem-tra` tự in trợ giúp; các lệnh dữ liệu (`info`, `touch`, `virus`, `logs`, `hardware`, `network`, `report`, `background`, `autostart`, `about`) in trực tiếp văn bản, không mở trình xem.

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

# Kiểm tra màn hình cảm ứng (nếu máy có cảm ứng)
kiem-tra touch
kiem-tra touch --json

# Chạy nền ẩn và tự khởi động cùng Windows
kiem-tra background --status
kiem-tra background --once --no-color
kiem-tra autostart install --interval 15
kiem-tra autostart uninstall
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
| Menu chính | `↑`/`↓` hoặc `J`/`K`: di chuyển · `Enter`: chọn · `1`–`9` (và `0` cho mục 10 nếu có cảm ứng): chọn nhanh · `PageUp`/`PageDown`: cuộn trang · `Home`/`End`: đầu/cuối · `Q` hoặc `Esc`: thoát |
| Trình xem nội dung | `↑`/`↓` hoặc `J`/`K`: cuộn từng dòng · `PageUp`/`PageDown`/`Space`/`F`/`B`: cuộn trang · `Home`/`End` hoặc `G`/`Shift+G`: đầu/cuối · `Enter`/`Esc`/`Backspace`/`Q`: quay lại menu · `Ctrl+C`: thoát ngay |
| Kiểm tra bàn phím | `Esc`: thoát (Backspace là phím cần test) · màu xanh lá = phím đã test · nền xanh = phím đang giữ |
| Bảo mật | `S`: quét nhanh bằng Windows Defender · `R`: đọc lại trạng thái · `Enter`/`Esc`/`Backspace`: quay lại |
| Chạy nền | `B`: bật tự khởi động · `T`: tắt · `C`: chạy nền ngay · `D`: dừng nền · `K`: kiểm tra ngay · `R`: tải lại · `Enter`/`Esc`/`Backspace`: quay lại |

---

## Quyền riêng tư & an toàn

- Công cụ **chỉ đọc** thông tin hệ thống, không tự sửa registry hay cài đặt gì, không gửi dữ liệu đi đâu.
- Hai thao tác ghi duy nhất đều do bạn chủ động thực hiện: **bật tự khởi động cùng Windows** (`autostart install` hoặc phím `B`, ghi khoá `HKCU\...\Run` và tệp `launcher.vbs`) và **xuất báo cáo** ra file. `autostart uninstall` xoá đúng khoá và tệp do công cụ tạo.
- Tiến trình nền ẩn chỉ đọc Defender, dung lượng ổ đĩa, pin, tải CPU và ghi trạng thái/nhật ký vào thư mục dữ liệu người dùng; không mở cửa sổ, không gửi dữ liệu ra ngoài.
- Trang kiểm tra cảm ứng chạy trên máy chủ cục bộ `127.0.0.1` và tự đóng sau khi có kết quả hoặc hết thời gian chờ; chỉ xử lý thao tác cảm ứng thật.
- Kiểm tra mạng có thực hiện ping/TCP/DNS ra Internet tới `1.1.1.1` và `www.microsoft.com` (đúng bản chất của việc kiểm tra kết nối).
- Quét Defender chỉ chạy khi bạn chủ động chọn (`S` hoặc `--scan`).
- Phím `Power`/`Shutdown` trên sơ đồ bàn phím gaming chỉ để hiển thị — công cụ **không bao giờ** kích hoạt chúng.

## Giới hạn đã biết

- Phần lớn tính năng nâng cao (Defender, Event Log, SMART, pin, bộ điều hợp) chỉ đầy đủ trên **Windows 10/11** với Windows PowerShell 5.1 có sẵn. Trên macOS/Linux, `info`, `keyboard` (chế độ terminal), `network`, `report`, `touch` (nhận diện trên Linux) và nhận diện bàn phím Linux cơ bản vẫn chạy; các mục khác sẽ báo không hỗ trợ.
- Tự khởi động cùng Windows và ghi registry chỉ hoạt động trên Windows. Trên macOS chưa nhận diện được màn hình cảm ứng; tiến trình nền trên Linux dùng đường dẫn XDG.
- Nhận diện màn hình cảm ứng dựa trên dữ liệu hệ thống/PnP nên có thể sai với thiết bị ngoại lai hoặc trình điều khiển đặc biệt; trang kiểm tra cần một trình duyệt hiện đại hỗ trợ Pointer Events.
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
src/background.js            Tiến trình nền ẩn, trạng thái, tự khởi động HKCU Run
src/touch/detect.js          Nhận diện màn hình cảm ứng (Windows/Linux)
src/touch/test.js            Máy chủ cục bộ & điều phối bài kiểm tra cảm ứng
src/touch/touch-test.html    Trang kiểm tra cảm ứng (chỉ nhận ngón tay)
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
