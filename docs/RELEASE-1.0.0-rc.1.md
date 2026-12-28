# Đào Vàng · Kho Báu Đại Địa — 1.0.0-rc.1

**Bản ứng viên để nghiệm thu, không phải thông báo đã phát hành.** Chưa có địa chỉ website chính thức, chưa gắn tag hoặc tạo GitHub Release. Xem [phạm vi PR #7](PR-7.md), [bằng chứng QA](PR-7-RESULTS.md) và [giấy phép](PR-7-LICENSES.md).

## Dành cho người chơi thử

- Menu: `Enter` chơi nhanh, `C` chiến dịch, `M` chế độ, `F` hồ sơ. Trong mỏ, chạm hoặc nhấn `Space` để thả càng, `Esc` để tạm dừng. Đấu Đôi dùng hai nửa màn hình hoặc `A` và `↓`. [Xem luật 6 chế độ và hướng dẫn](../README.md).
- 56 màn, 8 thế giới, 16 món, 168 sao, 20 thành tựu, 38 loại sưu tập và 9 ngoại hình. Không đổi giá, số mạng, vật lý hay điều kiện mở khóa trong đợt RC này.
- Tối ưu lớp đất tĩnh bằng cách ghép hai hình có cùng kích thước và vị trí trước khi gửi lên GPU. Các lớp trời vẫn chuyển động riêng. Nút luật chơi, chiến dịch và chế độ ở menu có vùng chạm cao hơn trên thiết bị cảm ứng.
- Bản public không nhận lệnh thử nghiệm qua URL. Phiên bản ứng dụng không phải phiên bản bản lưu. Dữ liệu vẫn là v2 và vẫn đọc bản v1 tương thích. Không yêu cầu tài khoản. Không đồng bộ dữ liệu qua máy chủ.

### Lưu và chuyển thiết bị

1. Trước khi đổi địa chỉ website, trình duyệt hoặc cài ứng dụng trên máy khác, kết thúc lượt đang chơi và chọn **Hồ sơ → Xuất bản lưu → Tải tệp JSON**. Để tệp ngoài kho mã và không đăng tệp lên issue công khai.
2. Ở nơi đích, sao lưu trước khi nhập, so sánh hai hồ sơ rồi mới xác nhận. Nhập là **thay thế**, không cộng số dư. Tải lại các tab khác sau khi nhập. Không cấp lại vé ngày đã tiêu.
3. Nếu được báo lượt đang mở, tìm tab đang chơi trước. Không bỏ lượt khi tab đó còn chạy. Nếu đã mất hẳn phiên, lựa chọn bỏ lượt phải được xác nhận và có thể mất một mạng cùng đồ đã mang.
4. Nếu bị chặn ghi, kiểm tra HTTPS/localhost, dung lượng, quyền lưu và Web Locks. Không xóa dữ liệu trang để khắc phục. Nếu không thể xuất JSON, giữ nguyên hồ sơ, ghi lại phiên bản và lỗi trước khi làm gì thêm.

### Cài đặt, mất mạng và cập nhật

- **Cài ứng dụng** và **tải đủ nội dung** là hai thao tác độc lập. Qua HTTPS, cài từ trình duyệt hỗ trợ hoặc Safari → Chia sẻ → Thêm vào Màn hình chính. Mở ứng dụng đã cài, vào **Cài đặt → Ngoại tuyến** và tải đủ. Đợi trạng thái sẵn sàng rồi mới tắt mạng.
- Nếu gói bị dọn hoặc đứt mạng, kết nối lại, chọn tải tiếp. Nếu có bản mới, kết thúc ván, đóng hết tab/cửa sổ game rồi mở lại. Gỡ dữ liệu ngoại tuyến không phải xóa hồ sơ. Gỡ hẳn ứng dụng hoặc xóa dữ liệu trình duyệt có thể làm mất hồ sơ.
- Khi gửi phản hồi, ghi phiên bản, trình duyệt và thiết bị, chế độ, màn, thao tác trước lỗi, kết quả mong đợi và thực tế. Chỉ đính kèm ảnh đã che thông tin riêng. Không gửi tệp lưu, trace, snapshot hay danh sách đường dẫn cá nhân.

## Dành cho người vận hành

### Tách hai bản build

Cần Node 24, Chrome có WebGL phần cứng và Git Bash. Chạy **từng lệnh**, đợi thoát, dừng nếu lỗi. Không mở IDE task khác chạy cùng bộ kiểm thử. Các phép đo không cần tài khoản hay Internet sau khi đã có dependency.

| Lệnh | Đầu ra và mục đích |
|---|---|
| `npm ci` | Cài từ lockfile ở checkout sạch. |
| `npm run check` | TypeScript, Vitest và build public. |
| `npm run build` / `npm run preview` | `dist/` — public, xem riêng tại `http://127.0.0.1:4174/`. Dừng preview trước khi chạy kiểm thử. |
| `npm run build:qa` / `npm run preview:qa` | `test-results/qa-dist/` — chẩn đoán tại `http://127.0.0.1:4173/?debug=1`. Không triển khai công khai. |
| `npm run e2e` | Playwright tự dựng bản QA. Các trường hợp `?debug=1` phải chạy trên QA, không được bỏ để làm xanh bản public. |
| `npm run verify:public` | Kiểm tra nội dung thư mục `dist`, phiên bản, danh sách file, hash, nguồn gốc tài nguyên, thông báo và mẫu chuỗi không được có. Không tạo gói. |
| `npm run smoke:public` | Mở đúng `dist/` qua hai đường dẫn cục bộ, thử URL debug, chơi, thoát, hồ sơ, tải PWA, mở lại không mạng; không dùng lệnh debug. |
| `npm run package:public` | Khi commit sạch và kiểm tra đạt, tạo ZIP, `SHA256SUMS` và `release.json` trong `test-results/releases/`, từ chối ghi đè. Không tự gửi lên dịch vụ bên ngoài. |

Để tái tạo đúng ZIP được kiểm, checkout sạch `afed19bd0a08f79eff6ed33ffb7897f0dc636f0b` với Node 24.18.0. Build public ghi dấu nguồn `test-results/public-build.json` ngoài gói. Công cụ đóng gói kiểm HEAD, trạng thái sạch và hash worker bao phủ mọi tệp. Không sửa dấu nguồn, không chép `dist` cũ qua commit khác. Chỉ `verify:public` không xác nhận nguồn Git. Nếu cần so sánh, dựng ở hai checkout riêng. [SHA-256 và phạm vi đã kiểm](PR-7-RESULTS.md).

Dùng bản QA cho `scripts/perf.mjs`, không dùng `dist`. Đặt `PERF_DIR=test-results/qa-dist`, thêm `PERF_CONFIG=1080p`, `4K` hoặc `mobile` và `PERF_LABEL` riêng. Để yêu cầu chính xác GPU rời, thêm `PERF_REQUIRE_GPU=RTX`; nếu Chrome không cung cấp đúng renderer, ghi bị chặn. Không chỉnh thiết lập hệ điều hành để ép chạy. Độ bền: `PERF_SOAK=1`, mặc định 30 phút; `PERF_MINUTES=60 PERF_HEAP=1` để đo 60 phút và chụp snapshot, thêm `PERF_IDLE=1` để đối chứng menu sau làm nóng trong lượt riêng. Tệp thô nằm ngoài Git. Dùng `node scripts/heap-summary.mjs <nhãn>` sau khi phiên thử đã thoát.

### Hosting đề xuất — chưa đăng ký hoặc triển khai

Ưu tiên **một origin HTTPS riêng, ổn định** cho website tĩnh. QA dùng một origin khác (không chỉ đổi thư mục), vì `localStorage` theo origin. Không thu thập thông tin người chơi. Cần duyệt chủ tài khoản, địa chỉ, ngân sách và giới hạn nhà cung cấp ngay trước khi ký hoặc đăng tải. Không coi giá/băng thông chưa xác minh là miễn phí.

| Phương án | Ưu điểm | Điều cần kiểm tra trước khi chọn |
|---|---|---|
| Hosting tĩnh có phiên bản và tùy chỉnh header, ví dụ Cloudflare Pages | Khuyến nghị nếu có HTTPS, đổi phiên bản nguyên khối và phục hồi deployment cũ | Xác minh hạn mức tệp, build, băng thông, chi phí vượt mức, quyền chủ dự án, quyền truy cập preview và tắt mọi biến đổi nội dung. |
| GitHub Pages ở thư mục con | Tái sử dụng repo, phù hợp bản xem thử đơn giản | Không có toàn quyền đặt header; kiểm MIME, scope, tần suất cập nhật worker và chính sách sử dụng trước khi cân nhắc phát hành. |
| Máy chủ tĩnh do chủ dự án quản lý | Kiểm soát HTTPS, MIME, nén, đổi thư mục nguyên khối và lưu bản quay lui | Chủ dự án chịu chi phí máy, băng thông, chứng chỉ, cập nhật, giám sát và vận hành. |

Ước tính dung lượng cần lưu theo kích thước hai gói cộng phần dự phòng. Ước tính băng thông theo số lần tải menu mới, số gói ngoại tuyến tải đủ và các đợt cập nhật; **không** lấy dung lượng menu làm chi phí của mọi lượt. Ví dụ 1.000 lượt tải gói 30 MB không dùng lại cache tương ứng khoảng 30 GB trước nén, không phải báo giá dịch vụ.

### Kiểm tra trước khi chuyển traffic

- Chỉ phục vụ nội dung gói public đã duyệt. So SHA-256 ZIP và từng tệp với metadata trước giải nén và sau triển khai. Giữ `THIRD-PARTY-NOTICES.txt`. Không xuất `test-results`, `.git`, snapshot, file save hay QA ra website.
- Kiểm `Content-Type`, `Content-Encoding`, mã 404 thật, chuyển hướng dấu `/` cuối, đăng ký worker ở đúng gốc. Không nén hai lần hoặc để CDN chèn nội dung. HTML/worker/manifest/đường dẫn không có hash phải kiểm tra lại; `immutable` chỉ dành cho tệp có hash trong URL. [Chi tiết cấu hình và phục hồi](PR-6-RESULTS.md).
- Giữ bản public đã biết tốt và mã build tương ứng. Bản nền `c005864` có chẩn đoán, chỉ dùng đối chứng và diễn tập nội bộ; **không dùng để quay lui trên Internet**. Nếu đây là lần phát hành đầu, phải có gói public dự phòng đã kiểm hoặc quyết định hoãn. Việc đổi số phiên bản cần build, hash và kiểm lại toàn bộ gói.
- Nếu có lỗi mất dữ liệu, không khởi động hoặc cập nhật sai, dừng chuyển traffic. Phục hồi nguyên thư mục gồm HTML, `sw.js`, `static/`, `assets/` và manifest của bản an toàn. Không xóa localStorage, không yêu cầu xóa dữ liệu trang. Chờ người chơi ra menu và đóng hết tab để worker kích hoạt. Xác minh mã bản, mở mới, mở lại, chơi 1-1, giao dịch, xuất JSON và offline trên hồ sơ thử trước khi mở tiếp.
- Chưa có phê duyệt phát hành: không tạo tag, GitHub Release, DNS, tài khoản dịch vụ hay deploy ra ngoài.
