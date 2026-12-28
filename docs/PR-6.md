# Đề xuất PR #6 — PWA, chơi ngoại tuyến và tối ưu bản phát hành

**Trạng thái:** Kế hoạch đã duyệt. Xem [kết quả đo và các mục chờ nghiệm thu](PR-6-RESULTS.md). Nền: `main` sau [PR #5](https://github.com/nhhaituhpy-hue/dao-vang/pull/5), commit `b1cb9317d77161df01e2313aaa2610297ed45d8b`. Nhánh đề xuất: `feat/pwa-offline-performance`. Mục tiêu thuộc M10–M11 của kế hoạch V2.0.

## 1. Kết quả người chơi cần nhận được

- Mở web và chơi ngay mà không phải tải hết 8 thế giới. Có thể cài lên màn hình chính nếu trình duyệt hỗ trợ.
- Chọn **Tải để chơi ngoại tuyến**, thấy dung lượng, tiến độ, trạng thái sẵn sàng và có thể thử lại nếu gián đoạn. Sau khi tải đủ, đóng game, tắt mạng, mở lại và chơi được 56 màn, cả 6 chế độ, cửa hàng, hồ sơ và 9 ngoại hình.
- Không mất lượt, tiền, đồ, vé ngày, kỷ lục hay bộ sưu tập khi mạng chập chờn hoặc có bản cập nhật. Không tự tải lại giữa ván.
- Đo độ mượt, độ trễ và bộ nhớ trên bản production. Phân biệt số đo trình duyệt mô phỏng với trải nghiệm trên thiết bị vật lý.

## 2. Mốc xuất phát đã xác minh

| Hạng mục | Mốc hiện tại |
|---|---|
| Kiểm tra sau merge | `npm run check`: TypeScript, 659/659 Vitest, Vite build đạt. 63 ca Chrome đã đạt trong PR #5; chưa chạy lại Chrome sau merge. |
| Bản production | 378 tệp, 30.166.856 byte trên đĩa. Đây **không phải** lượng dữ liệu truyền khi mở lần đầu. |
| Tài nguyên | 353 tài nguyên và `assets/manifest.json`, tổng 29.063.179 byte, khớp byte với nguồn. WAV + MP3 chiếm 24.422.096 byte, khoảng 81% toàn bản build. |
| Cấu hình | Vite dùng `base: './'`, đầu ra `/static` tách khỏi `assets`. Có biểu tượng 192, 512, maskable 512 và Apple 180. Chưa có Web App Manifest hay Service Worker. |
| Lưu | Dữ liệu tại trình duyệt, Web Locks, bản sao dự phòng, nhập/xuất JSON. Cần localhost hoặc HTTPS. Không có máy chủ đồng bộ. |

**Quyết định đề xuất:** không tải trước toàn bộ game trong bước cài Service Worker. Tải trước phần khởi động, lưu theo nhu cầu khi chơi; tải trọn bộ khi người chơi chủ động chọn. Không đổi hoặc tái xuất `public/assets/`.

## 3. Trình tự triển khai

### A. Đo trước khi tối ưu

1. Đo từ điều hướng tới menu nhận thao tác, rồi từ bấm Chơi tới lúc 1-1 nhận lệnh thả. Tách thời gian tải khỏi 132 bước giới thiệu chủ đích. Đo thêm khi mở lại và khi chuyển giữa hai thế giới đã có dữ liệu.
2. Ghi số yêu cầu, byte truyền sau nén, thời gian khởi tạo Pixi, đọc font, giải mã âm thanh, raster SVG, số texture và thời gian khung hình. Dùng máy chủ thử nghiệm có cấu hình nén giống nơi dự kiến phát hành; ghi rõ thiết bị, trình duyệt, mạng, độ phân giải và mức đồ họa.
3. Chạy lại cùng kịch bản trên bản mới. Chỉ đo ở máy, không gửi dữ liệu người chơi. Không mở thêm công cụ debug ở lượt truy cập thường.

### B. Cài đặt PWA và khởi động an toàn

- Thêm `manifest.webmanifest` riêng, không sửa manifest tài nguyên. Dùng biểu tượng hiện có, tên ngắn, màu giao diện, `display: standalone`, ưu tiên ngang; giữ hướng dẫn xoay vì không phải máy nào cũng cho khóa hướng.
- Đăng ký Service Worker cho production qua HTTPS hoặc localhost. `start_url`, `scope`, đường dẫn worker và tài nguyên phải đúng cả tại `/` và `/dao-vang/`. Không chiếm đường dẫn ứng dụng khác cùng tên miền. Không để cache production can thiệp Vite dev.
- Thêm mục **Cài đặt & ngoại tuyến** trong Cài đặt, có tiếng Việt/Anh. Hiện nút cài khi có sự kiện hỗ trợ; nếu cần hướng dẫn thao tác thủ công trên iOS. Phân biệt rõ **đã cài ứng dụng** và **đã tải đủ để chơi ngoại tuyến**.
- Khi thiếu Service Worker hoặc Cache Storage, game online vẫn chơi được. Khi không thể lưu an toàn, giữ nguyên nguyên tắc từ chối giao dịch, không báo mua thành công giả.

### C. Tải trọn bộ và phục hồi khi mất mạng

- Sinh danh sách tải từ đầu ra build và manifest: HTML, JS/CSS kể cả các phần nạp muộn, font, biểu tượng, nền, nhân vật, vật thể, hiệu ứng, nhạc và âm thanh. Không liệt kê bằng tay từng URL. Không lưu yêu cầu ngoài phạm vi game, tệp người chơi nhập/xuất, dữ liệu cá nhân hoặc phản hồi lỗi.
- Bản khởi động nhỏ gồm phần chạy ứng dụng và **đủ để vẽ menu**, kể cả khi đã chọn trang phục. Chỉ báo đã sẵn sàng chơi toàn bộ sau khi xác minh đủ tệp của đúng phiên bản. Phân biệt lưu tệp trên đĩa với tạo texture/giải mã âm thanh trong RAM.
- Kiểm tra dung lượng khả dụng nếu trình duyệt cho phép. Tải có giới hạn đồng thời, báo số tệp và dung lượng, cho dừng và tiếp tục phần thiếu. Không coi HTTP 404 hoặc HTML thay cho ảnh/nhạc là thành công. Kiểm tra đường phát âm thanh có yêu cầu `Range` nếu cần.
- Khi mất mạng mà thiếu gói, báo phần chưa có và cho quay về hoặc thử lại. **Kiểm tra trước khi bắt đầu lượt**: không tiêu vật phẩm thụ động, trừ vé ngày hoặc tạo lượt treo nếu không thể vào màn. Có kiểm thử mất mạng đúng khoảng sau khi giữ lượt và trước khi tải xong. Không mở đường hoàn vé bằng tải lại sau khi đã chơi.
- Nếu hệ điều hành dọn cache, phát hiện thiếu tệp, hạ trạng thái và đề nghị tải lại. Nút **Gỡ dữ liệu ngoại tuyến** chỉ xóa cache do game sở hữu, không xóa bản lưu. Khuyến nghị xuất JSON trước khi đổi thiết bị, gỡ ứng dụng hoặc xóa dữ liệu trang.

### D. Cập nhật không phá ván chơi

- Mỗi build có mã riêng bao phủ cả tài nguyên giữ nguyên tên tệp. Không chỉ dựa vào `package.json` hay tên file. Không trộn JS của bản A với tài nguyên của bản B.
- Tải bản mới vào vùng đệm riêng và kiểm tra đủ trước khi chuyển. Nếu người chơi đã tải trọn bộ A, không bỏ khả năng chơi ngoại tuyến của A khi B chưa sẵn sàng. Khi thiếu dung lượng hoặc tải lỗi, giữ bản đang dùng.
- Báo **Có bản mới** ở menu. Chỉ cập nhật sau khi người chơi xác nhận, không có ván đang chơi, giao dịch chưa ghi hay hộp thoại nhập đang mở. Phối hợp các tab trước khi đổi phiên bản; không ép `skipWaiting` hoặc tải lại mọi tab khi một tab vẫn đang chơi. Chỉ dọn cache cũ khi không còn tab dùng phiên bản đó.
- Thử nâng cấp A → B, cập nhật gián đoạn và quay về bản trước. Xác minh ví, mạng, kho, sao, mã nhận thưởng, vé ngày, hồ sơ, trang phục và JSON vẫn đúng. Không xóa dữ liệu để xử lý lỗi cập nhật.

### E. Hiệu năng và trải nghiệm

- Ưu tiên điểm nghẽn đo được. Trì hoãn tải âm thanh không cần thiết ở menu, tránh giải mã lặp, chỉ nạp lớp nền và trang phục cần vẽ. Giới hạn bộ nhớ texture khi đổi thế giới, DPR, trang phục và thiết bị xoay dọc/ngang.
- Giữ chuyển động vật lý 1/60 giây, đúng 132 bước mở đầu, phản hồi hai điểm chạm trong Đấu Đôi. Giảm hiệu ứng trang trí trước khi ảnh hưởng gameplay. Không chỉnh giá, mục tiêu màn, góc ngắm, seed hoặc xác suất phần thưởng trong PR này.
- Kiểm tra Chơi, Chế độ, Hồ sơ, cửa hàng và các nút thoát trên màn ngang nhỏ; chỉnh vùng chạm nếu bị sát hoặc chồng. Thông báo tải thiếu phải có hành động tiếp theo, không để màn che đứng vĩnh viễn.

## 4. Điều kiện nghiệm thu

Các mốc tốc độ lấy từ V2.0 mục 18–19. Cách lấy mẫu và ngưỡng bổ sung bên dưới là **đề xuất**, chưa phải số đo đạt được.

| Mục | Điều kiện |
|---|---|
| Tải lần đầu | Dưới 10 MB truyền sau nén tới menu tương tác được, cache trống, kể cả tải nền do PWA tự khởi động. Báo riêng tổng đến lượt thả đầu tiên và gói offline tự chọn. |
| Độ trễ | p95 dưới 100 ms từ sự kiện chạm/phím đến khung đầu tiên phản hồi; tối thiểu 50 thao tác mỗi cấu hình. Không tính thời gian người chơi chờ góc ngắm. |
| Chuyển cảnh | p95 dưới 1 giây cho cảnh đã tải, ít nhất 20 lần; tính từ lệnh điều hướng tới khung hiển thị sẵn sàng, tách thời lượng giới thiệu cố ý. |
| Độ mượt | Mục tiêu 60 FPS ở desktop 1080p, điện thoại ổn định từ 30 FPS, ưu tiên 60; 4K hướng tới 60 trên GPU phù hợp. Ghi FPS, p95 thời gian khung và số khung chậm. Ảnh 3840×2160 không chứng minh 60 FPS. |
| Chơi lâu | Chạy 30 phút bắt buộc, 60 phút mở rộng. Đổi đủ 8 thế giới, mua đồ, tạm dừng, đổi ngoại hình, đấu hai người. So sánh cùng cảnh sau khởi động nóng và cuối bài: không tăng liên tục số texture, nguồn âm hay bộ nhớ qua các chu kỳ; không mất WebGL. |
| Offline | Tải đủ → đóng tab → ngắt mạng → mở lại từ URL và lối tắt đã cài. Kiểm tra đủ sáu chế độ, tài nguyên 56 màn, cửa hàng, 9 trang phục, thanh toán, thử thách ngày UTC+7 và chuyển JSON. Dùng hồ sơ thử đã mở khóa, không tự mở màn cho người thật. |
| Lỗi, cập nhật | Mất mạng giữa tải, thiếu tệp, hết dung lượng, cache bị dọn, hai tab khác phiên bản, cập nhật hỏng và hạ phiên bản. Không mất tiến trình, không cộng thưởng trùng, không trừ lượt oan. |
| Hồi quy | `npm run check`, toàn bộ Chrome production, thêm ca offline/update; giữ 659 Vitest và 63 ca Chrome của PR #5 trừ thay đổi đã giải thích. `npm run balance`, `npm run journeys`, `npm run daily` không làm lệch kết quả gốc. Xác minh 353 tài nguyên + manifest không đổi. |

**Ma trận đề xuất:** Chrome desktop 1080p và màn 4K có GPU phù hợp; Chrome Android tầm trung; Safari iPhone/iPad ở trình duyệt và lối tắt; giả lập thêm 844×390, cửa sổ vuông và siêu rộng. Ghi kết quả theo từng nền tảng. Nếu thiếu thiết bị thật, để mục đó chờ nghiệm thu thay vì công bố đạt.

## 5. Bàn giao và giới hạn

1. Mã nguồn, kiểm thử tự động và hướng dẫn cài đặt, gỡ gói offline, sửa lỗi cache, cập nhật và quay lui.
2. Báo cáo số đo trước/sau, ma trận thiết bị đã thử, ảnh và danh sách hạn chế. Đề xuất cấu hình hosting HTTPS, MIME và cache: kiểm tra lại HTML/worker, cache dài hạn chỉ cho URL có phiên bản.
3. Chạy thử tại đường dẫn gốc và thư mục con. Mở PR #6 để duyệt, chưa tự merge hoặc phát hành công khai.

**Ngoài phạm vi:** đổi bộ tài nguyên gốc, chế độ mới, thay đổi kinh tế, tài khoản, bảng xếp hạng online, đồng bộ đám mây, xóa tiến trình, mua tên miền hoặc triển khai lên dịch vụ bên ngoài. Việc phát hành thật cần phê duyệt riêng.
