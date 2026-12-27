# Đào Vàng V2.0 · Giai đoạn 2 — Chiến dịch Meadow và cửa hàng

**Đây là yêu cầu triển khai, không phải báo cáo đã hoàn thành.** GLM-5.4 tiếp tục trên nhánh `feat/campaign-shop` của PR #2, đã tạo từ `main` tại `a564700`. Đẩy các commit vào chính nhánh này; không tạo lại nhánh, không mở PR khác, không tự merge. GPT-6.3-Astra sẽ nghiệm thu độc lập.

## Bắt đầu

1. Kiểm tra `git status -sb`, đọc mô tả và các cập nhật của PR #2 (`gh pr view 2 --comments`), `README.md`, `ASSETS.md`, `public/assets/manifest.json`. Xem `previews/` và ảnh gameplay trong `docs/media/`. Nếu không có GitHub CLI, dùng tài liệu này trong repo. Không bỏ thay đổi chưa lưu của người khác.
2. Đọc `src/config`, `src/gameplay`, `src/core/settings.ts`, `src/core/Game.ts`, `src/scenes`, `src/presentation` và các test hiện có. Mốc ban đầu: 94 unit test, 15 E2E trên bản production. Nếu thiếu thư viện, dùng `npm ci` với lockfile hiện có.
3. Lập kế hoạch triển khai theo từng phần. Nếu chủ dự án giao tự triển khai, ghi rõ giả định và thực hiện ngay, không chờ duyệt lại từng bước. Nếu có thông số V2.0 đã được duyệt, ưu tiên thông số đó. Các giá bán, giới hạn, thời lượng hoặc luật chưa được quy định ở đây là lựa chọn thiết kế cần đề xuất, đặt trong cấu hình, kiểm thử và ghi lại; không coi là số liệu đã duyệt.

**Phạm vi:** hoàn thiện một thế giới với 7 màn chính thức, ví, cửa hàng 16 món, tồn kho, mạng sống và lưu chiến dịch. Chưa triển khai 49 màn còn lại, 6 chế độ khác, thành tựu hay bảng xếp hạng.

## Những gì phải giữ

- Giữ TypeScript strict, PixiJS v8, Vite, mô phỏng thuần bước cố định 1/60 giây. Không khởi tạo lại dự án, không viết lại engine. Tách luật chiến dịch, kinh tế, vật phẩm khỏi giao diện để kiểm thử không cần Pixi.
- Giữ nguyên cả 353 tài nguyên và manifest trong `public/assets/`. Không chạy công cụ tái xuất, thay ảnh bằng emoji, hình khối đơn giản, placeholder hay dùng ảnh chụp làm nền. Tra ID từ manifest, không hardcode đường dẫn tệp. Không đưa `.zcode/`, `dist/`, `node_modules/` hoặc kết quả chạy test vào Git.
- Giao diện Việt/Anh, ngang 16:9, hỗ trợ 4K, cảm ứng, chuột và phím. Giữ tiếng tời hai mức, rung theo cài đặt, phản ứng thợ mỏ, giảm chuyển động, tạm dừng khi mất tiêu điểm. Xoay dọc không được mất hộp thoại hay giao dịch. Đổi chất lượng khi kéo không khởi động lại lượt chơi.
- Chỉ `?debug=1` bật công cụ chẩn đoán. `meadow-demo` vẫn là màn thử ẩn, không tính vào 7 màn, không cấp thưởng, mở khóa hoặc ảnh hưởng ví chiến dịch.

## 1. Vòng chơi chiến dịch

Menu → Chọn thế giới → Chọn màn → Chơi → Kết quả → Ghi thưởng một lần → Cửa hàng hoặc bỏ qua → Màn tiếp theo → Hoàn thành thế giới.

Dùng ID `meadow` và tên theo từ điển hiện có. Hiển thị thẻ 8 thế giới từ manifest, 7 thế giới chưa làm phải khóa rõ ràng, không mở trang trống. Mở màn tuần tự, lưu sao và kỷ lục từng màn, cho phép chơi lại. Giữ lối chơi nhanh từ menu vào màn 1-1 để không phá luồng cũ. Có thông báo mở khóa và màn tổng kết sau 1-7.

| Màn | Mục tiêu thiết kế |
|---|---|
| `meadow-1` | Giữ nguyên gameplay mẫu: seed `27019945`, 60 giây, 23 vật, 2 thuốc nổ ban đầu, các mốc 650 / 2.200 / 3.500 đô. Không nhân đôi thuốc nổ khi kết hợp tồn kho. |
| `meadow-2` | Giới thiệu cửa hàng và hiệu quả của vật phẩm hỗ trợ. |
| `meadow-3` | Tăng số đá, khuyến khích quyết định kéo tiếp hay bỏ vật. |
| `meadow-4` | Giới thiệu chuột chũi di chuyển. |
| `meadow-5` | TNT và nổ dây chuyền, có ít nhất một thùng ngắm trực tiếp được. |
| `meadow-6` | Kim cương, túi bí ẩn, chuột ngọc. |
| `meadow-7` | Thử thách tổng hợp, có thể thắng bằng kỹ năng và có kết thúc thế giới. |

Mỗi màn có cấu hình riêng, seed tái lập, nhịp và độ khó tăng hợp lý. Kiểm tra va chạm, góc ngắm, tổng giá trị và vàng/ngọc ngắm thẳng. Không dùng giá trị kỳ vọng của túi, đá, xương hay động vật để chứng minh đủ tiền ngắm thẳng. Không bắt buộc mua đồ để qua màn.

## 2. Kinh tế, lưu và mạng sống

- Tách tiền trong lượt, chỉ tiêu, tiền được thưởng, số dư ví, hàng đã mua và hiệu lực đang dùng. Trình bày rõ số tiền trước/sau ở kết quả và cửa hàng. Ưu tiên thưởng lần đầu và chỉ thưởng phần cải thiện khi chơi lại, không cho cày vô hạn bằng cách lặp màn dễ.
- Thiết kế khóa định danh lượt và giao dịch để không ghi thưởng, trừ tiền, tiêu vật phẩm hay trừ mạng trùng khi nhấn nhanh, thử lại, tải lại hoặc mở nhiều tab. Không dùng phép cộng dồn bộ đếm thành tích cho số dư có thể giảm. Kiểm tra số dư và giới hạn mua trên dữ liệu mới nhất trước khi ghi. Nếu không thể ghi an toàn, không báo mua thành công giả.
- Dữ liệu lưu có phiên bản, đọc và chuyển đổi được `dao-vang.save.v1` cùng bản dự phòng; không xóa kỷ lục, cài đặt, hướng dẫn và thống kê cũ, không tự cấp lại tiền khi chuyển đổi. Kiểm thử cả dữ liệu thiếu, hỏng, ghi thất bại và hai tab cùng mua/nhận thưởng.
- Thay 3 tim cố định bằng mạng thật. Quy định rõ hành vi thua, chơi lại, thoát, hồi sinh, hết mạng và bắt đầu hành trình mới. Khi hết mạng có Game Over với lựa chọn tiếp tục hợp lệ hoặc bắt đầu lại. Không xóa tiến trình mở khóa và thành tích vĩnh viễn khi bắt đầu hành trình mới.

## 3. Cửa hàng và 16 vật phẩm

Dùng `interiors/shop`, `miner/shopkeeper`, `music/shop`, `sets.shop` và âm thanh sự kiện trong manifest. Có lời thoại, phản hồi khi chạm, phản ứng mua thành công/thất bại, ví, tồn kho, thông tin màn sắp tới và nút bỏ qua. Trên điện thoại ngang phải đọc được tên, giá, hiệu lực và bấm dễ dàng; phân trang nếu cần.

Mỗi món có tên và mô tả Việt/Anh, hình chính thức, giá, giới hạn mua, điều kiện kích hoạt, thời hạn, quy tắc cộng dồn/hết hiệu lực, phản hồi hình và âm thanh. Vô hiệu hóa mua khi không đủ tiền, đã đạt giới hạn hoặc không hợp lệ, nêu rõ lý do. **Tất cả phải có tác dụng thật trong gameplay**, không chỉ đổi biểu tượng, mô tả hoặc số lượng.

| ID manifest | Món | Hành vi cần kiểm chứng |
|---|---|---|
| `shop/dynamite` | Thuốc nổ | Bỏ đúng vật đang kéo; không phá vật bên cạnh hoặc kích nổ TNT. |
| `shop/clover` | Cỏ may mắn | Dùng bảng xác suất túi may mắn đã có. |
| `shop/diamond-polish` | Nước rửa kim cương | Nhân giá ngọc 1,5 theo mô phỏng hiện có. |
| `shop/strength` | Nước tăng lực | Tăng sức kéo 1,5, vẫn áp dụng giới hạn tốc độ. |
| `shop/gold-book` | Sách vàng | Nhân giá vàng 1,25. |
| `shop/stone-book` | Sách đá | Nhân giá đá 3. |
| `shop/mining-bomb` | Bom khai mỏ | Phá theo vùng, phân biệt với thuốc nổ cầm tay. |
| `shop/magnet` | Nam châm | Hút mục tiêu hợp lệ trong phạm vi được quy định. |
| `shop/hourglass` | Đồng hồ cát | Cộng thời gian đúng một lần cho mỗi lần dùng. |
| `shop/xray-glasses` | Kính thấu thị | Hiện thông tin ẩn hữu ích; thông tin đã tiết lộ phải khớp kết quả thật. |
| `shop/double-hook` | Móc đôi | Xử lý hai vật, trọng lượng, điểm, va chạm và trường hợp chỉ trúng một vật. |
| `shop/oil` | Dầu bôi trơn | Thay đổi tốc độ cơ cấu tời, nêu rõ khác biệt với tăng lực. |
| `shop/blast-shield` | Khiên chống nổ | Bảo vệ theo giới hạn, có tiêu hao và phản hồi khi chặn nổ. |
| `shop/slowdown` | Thuốc làm chậm | Hỗ trợ ngắm, không vô tình làm chậm cả đồng hồ màn chơi. |
| `shop/detector` | Máy dò | Hỗ trợ phát hiện mục tiêu, khác công dụng kính thấu thị. |
| `shop/revival` | Bùa hồi sinh | Cho cơ hội tiếp tục đúng một lần mỗi bùa; không nhân đôi tiền hay mất thêm mạng. |

Giữ các luật đã sửa ở PR #1: combo theo tiền thực nhận từ 100 đô, trượt/nổ/thưởng không tiền ngắt chuỗi; kéo nốt vật đã kẹp khi hết giờ, túi +4 giây mở lại lượt; chỉ TNT hoặc bom vùng mới được gây nổ lan theo luật riêng.

## 4. Điều kiện nghiệm thu và bàn giao

- [ ] `npm run check` và `npm run e2e` đều qua. Giữ 109 kiểm thử nền và ý nghĩa các khẳng định cũ; chỉ điều chỉnh đường thao tác nếu giao diện đổi, không bỏ qua hoặc nới điều kiện để che lỗi.
- [ ] Unit test cho từng món và tương tác giữa chúng, số dư, đánh dấu lượt thưởng, giới hạn, tiêu hao, mở khóa, mạng, hồi sinh, Game Over, chuyển đổi bản lưu, phục hồi và tranh chấp nhiều tab.
- [ ] E2E production đi qua các nút thật: chọn màn, thắng/thua, mua, thiếu tiền, bỏ qua, tiếp tục, chơi lại, hồi sinh, kết thúc thế giới. Kiểm tra xoay dọc/ngang trên giao diện mới, đổi chất lượng, tải lại và hai tab. Không chỉ gọi hàm debug thay cho thao tác người dùng.
- [ ] Mô phỏng tối thiểu 1.000 lượt **mỗi màn**, gồm chơi không ngắm và có ngắm. Báo cáo theo nhóm: seed, số lượt, tỷ lệ thắng, phân bố 0–3 sao, tiền trung vị, có/không dùng đồ. Kèm lệnh chạy lại và lý do chỉnh chỉ tiêu hoặc giá.
- [ ] Kiểm tra 720p, 1080p, canvas 3840×2160 và điện thoại ngang mô phỏng. Kiểm tra lỗi console, tài nguyên thiếu, nút ngoài màn hình và nguồn âm thực sự phát. Không xác nhận thử thiết bị thật nếu chỉ mô phỏng.
- [ ] `git diff --exit-code a564700 HEAD -- public/assets` không có khác biệt; kiểm tra cả tệp chưa theo dõi. Cập nhật README, ảnh chụp thật, hướng dẫn chạy và giới hạn còn lại.
- [ ] Commit và push lên `feat/campaign-shop`, cập nhật **chính PR #2** với kết quả, bằng chứng và phần chưa hoàn thiện. Để PR chờ nghiệm thu độc lập, không merge vào `main`.
