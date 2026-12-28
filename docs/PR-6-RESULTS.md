# PR #6 — Kết quả thử PWA và hiệu năng

## Phạm vi và cách đọc

Đối chứng: `main` tại `b1cb931`. Bản thử: `feat/pwa-offline-performance`. Các lượt hợp lệ chạy **tuần tự**, cùng Chrome 159.0.8154.113 headless, WebGL 2, ANGLE Intel UHD Graphics D3D11 trên Windows, máy chủ loopback nén gzip mức 6 cho văn bản/JS/JSON/SVG, không giới hạn băng thông. Mỗi lượt đóng trình duyệt trước khi bắt đầu lượt kế tiếp. Loại toàn bộ số liệu SwiftShader chạy chồng tải. Không dùng kết quả này để khẳng định hiệu năng RTX 2050, điện thoại hay màn hình vật lý.

Các số dưới đây là một lần đo trên mỗi bản và cấu hình, không phải cam kết cho mọi máy. Đo trên 1-1 với `?debug=1`, ẩn HUD chẩn đoán, kéo dài đồng hồ để lấy 50 lần thả. Thời gian nhập tính từ dấu thời gian sự kiện thật tới lần Pixi nộp khung có độ dài dây thay đổi đầu tiên (gồm cả cú kẹp sát hàm và thu ngay). Không đo quãng trễ từ GPU đến tấm nền. p95 lấy theo thứ hạng gần nhất. Chuyển cảnh là 20 lần đổi qua lại Đồng Xanh/Sa Mạc ở Thư Giãn sau khởi động nóng, tính cả chuyển mờ, không tính thời gian còn lại của 132 bước giới thiệu. Điện thoại là viewport 844×390 DPR 2 và sự kiện chạm mô phỏng trên máy tính.

## Kết quả tuần tự

| Cấu hình | Bản | FPS trung bình | Khung p95 (ms) | Khung > 33,33 ms / tổng | Phản hồi p95 (ms) | Chuyển cảnh p95 (ms) |
|---|---|---:|---:|---:|---:|---:|
| 1920×1080 | main | 139,11 | 8,3 | 7 / 10.321 | 19,3 | 746,7 |
| 1920×1080 | PR #6 | 142,19 | 7,8 | 0 / 10.712 | 18,7 | 444,9 |
| 3840×2160 | main | 39,80 | 38,4 | 547 / 3.947 | 31,1 | 786,4 |
| 3840×2160 | PR #6 | 39,34 | 36,3 | 378 / 3.513 | 36,6 | 564,1 |
| Điện thoại mô phỏng | main | 143,93 | 7,5 | 1 / 12.944 | 33,4 | 598,9 |
| Điện thoại mô phỏng | PR #6 | 143,98 | 7,5 | 0 / 13.004 | 33,1 | 391,4 |

**Chưa đạt 60 FPS ở 4K trên Intel UHD.** Không có bằng chứng tăng FPS 4K; độ trễ p95 tại 4K tăng 5,5 ms, vẫn dưới 100 ms. Thời gian chuyển cảnh p95 dưới 1 giây trên cả ba cấu hình. Không ghi nhận lỗi WebGL hay mất context ở sáu phép đo GPU này. Lỗi GL 1282 ở phép đo phần mềm ban đầu không tái hiện trên GPU ở cả hai bản; không quy kết việc hết lỗi chỉ nhờ thay đổi mã.

| Cấu hình | Bản | Menu lần đầu (ms) | Menu mở lại (ms) | Chơi → lộ cảnh (ms) | Chơi → nhận lệnh thả (ms) |
|---|---|---:|---:|---:|---:|
| 1080p | main | 2.501 | 1.868 | 835 | 2.757 |
| 1080p | PR #6 | 2.638 | 2.009 | 722 | 2.759 |
| 4K | main | 3.259 | 2.821 | 1.154 | 3.055 |
| 4K | PR #6 | 2.969 | 2.532 | 859 | 2.927 |
| Điện thoại mô phỏng | main | 2.420 | 1.520 | 933 | 2.852 |
| Điện thoại mô phỏng | PR #6 | 2.066 | 1.338 | 698 | 2.740 |

Thời gian lộ cảnh không phải thời điểm có thể thả: một phần intro chạy trong lúc chuyển mờ. Menu 1080p không nhanh hơn ở mẫu này. Với game đã cài worker, lần mở lại dùng cache thay cho mạng nhưng vẫn phải dựng Pixi và giải mã hình/âm thanh.

### Lượng tải đo tại máy chủ

| Nội dung truyền, chưa tính header | main | PR #6 |
|---|---:|---:|
| Lần đầu, tới menu và hết tải nền tự động | 1.868.266 byte | 2.138.184 byte |
| Lần đầu, cộng dồn tới sẵn sàng thả ở 1-1 | 12.675.109 byte | 11.433.615 byte |
| Mở lại menu | 922 byte | 0 byte |

Ngưỡng 10 MB trong kế hoạch áp dụng cho **menu**, không áp dụng cho gói đầy đủ. Menu tăng khoảng 270 kB vì tải nền để có thể mở lại, vẫn dưới 10 MB; tổng tới 1-1 giảm khoảng 1,24 MB nhưng vẫn trên 10 MB. Số byte lấy sau khi máy chủ yên ít nhất 1 giây, gồm cả yêu cầu Service Worker. Không tính nút tải trọn bộ. Tại 1080p, âm thanh PCM ước tính trong bộ đệm khi sẵn sàng chơi là 44.303.880 byte ở bản thử so với 47.235.720 byte ở đối chứng. Các bộ đệm nhạc được giới hạn còn 3 bản, không thay đổi tệp âm thanh nguồn.

## Độ bền và tài nguyên

Một phiên Chrome thử riêng, 1080p, Intel UHD qua D3D11. Tổng thời lượng 31 phút 23 giây, trong đó 30 phút 33 giây sau chu kỳ khởi động nóng. Mua thuốc nổ 60$ từ ví 100$; qua 43 mốc, mỗi mốc đổi trang phục, đi qua 8 thế giới trong Thư Giãn, tạm dừng/tiếp tục, Đấu Đôi, quay lại trang phục mặc định và về menu. Sau thời gian chuyển nhạc, thu gom rác rồi lấy mẫu ở cùng cảnh. Không ghi lỗi WebGL, mất context hay lỗi console.

| Chỉ số ở menu | Sau làm nóng | Mốc cuối |
|---|---:|---:|
| Texture | 222 | 222 |
| RGBA ước tính | 93.770.228 byte | 93.770.228 byte |
| Bộ đệm âm thanh | 58 | 58 |
| PCM ước tính | 65.568.320 byte | 65.568.320 byte |
| Nguồn âm đang phát | 1 | 1 |
| JS heap sau GC | 8.434.384 byte | 12.649.712 byte |

**Chưa chốt tiêu chí bộ nhớ dài hạn.** JS heap tăng 4.215.328 byte, tăng tại 41 trong 42 khoảng đo. Một bài Chrome độc lập dùng `WeakRef` và GC kiểm tra 16 cảnh cũ, 16 mô phỏng, 16 lớp vật, 16 thợ mỏ và 4 hộp thoại ngoại tuyến: cả 68 đối tượng đã được thu hồi. Không đủ bằng chứng để quy phần tăng cho một loại đối tượng cụ thể hay khẳng định không còn rò rỉ. Nên so sánh heap snapshot ở bài 60 phút riêng trước khi phát hành. Trong 12 khoảng lấy mẫu 30 giây cuối, nhóm tiến trình Chrome thử dùng khoảng 5,42–7,94% CPU toàn máy và 1.149–1.374 MiB tổng working set; không phải giới hạn CPU cứng.

## Kiểm thử chức năng

- `npm run check`: 683/683 bài đơn vị trên 27 tệp; build production đạt. Kiểm tra lỗi nạp trước khi trừ vé ngày hoặc nhận trang bị, tranh chấp tab, sai định dạng và lỗi ghi cache.
- 70 ca Playwright khác nhau đạt theo các nhóm **tuần tự**: 25 + 16 + 15 + 7 hồi quy cũ, 5 ca PWA, 1 ca theo dõi vòng đời đối tượng, 1 ca ngoại tuyến tiếng Anh trên màn hình cảm ứng mô phỏng. Một ca cũ chủ động vô hiệu Cache Storage để thử đường dự phòng tải trực tiếp khi huy hiệu không sẵn sàng. Không mở các phiên đo hiệu năng cùng lúc.
- Gói kiểm tra có 379 mục (khoảng 30,19 MB sau giải nén); 219 mục khởi động khoảng 3,85 MB. Không tính chính `sw.js` vào danh sách của nó. Khi tắt mạng trong browser context: xác minh hash tất cả tệp, thử Range nhạc, mở lại từ tab mới, xuất và nhập JSON, **vào được** cả 56 màn bằng hồ sơ đã mở khóa (không phải chơi thắng 56 màn ngoại tuyến), mua ở shop, sáu chế độ, xem 9 trang phục. Gỡ gói không đụng ví hay cache ứng dụng khác.
- Thử tại `/` và `/dao-vang/`: tải, tạm dừng, tiếp tục, HTML giả ảnh, thiếu tệp sau khi dọn, cập nhật hỏng giữ A, phiên bản đầu tiên không kiểm soát nhầm trang cũ, hai tab đang có ván tạm dừng, cập nhật A → B rồi quay lui B → A khi đóng các tab. Sự kiện đóng tab cuối cho phép trình duyệt tự kích hoạt bản mới; **không có nút buộc kích hoạt giữa ván** hoặc lời hứa trình duyệt đợi thêm xác nhận sau khi mọi cửa sổ đã đóng.
- `npm run balance`: 224 nhóm / 56.000 lượt khớp đối chứng. `npm run journeys`: không mua đồ 108/250, mua cặp hỗ trợ 250/250. `npm run daily`: 3.652 ngày khác nhau, 3.642 ngày qua lượt đầu và 10 ngày qua lượt hai.

## Cách đo lại

Dùng Node 24 và Chrome có WebGL 2 phần cứng. Lệnh dưới đây dành cho Git Bash. Chạy từng dòng một, đợi lệnh trước thoát thành công. Không chạy Vitest, Vite build, Playwright hoặc các phiên đo song song. Không chạy `npm run build` lên thư mục đang phục vụ thử nghiệm.

```sh
npm run check
PERF_DIR=dist PERF_LABEL=review-1080 PERF_CONFIG=1080p node scripts/perf.mjs
PERF_DIR=dist PERF_LABEL=review-4k PERF_CONFIG=4K node scripts/perf.mjs
PERF_DIR=dist PERF_LABEL=review-mobile PERF_CONFIG=mobile node scripts/perf.mjs
PERF_DIR=dist PERF_LABEL=review-soak PERF_SOAK=1 node scripts/perf.mjs
```

Để so sánh, dùng cùng công cụ trên thư mục chứa bản production của commit đối chứng, đổi `PERF_DIR` và `PERF_LABEL` cho từng lần. Dữ liệu chi tiết xuất ra `test-results/perf-<nhãn>.json`, có thể chứa đường dẫn máy và thông số phần cứng, không đưa vào Git. Công cụ dừng nếu trình duyệt không xác nhận được GPU phần cứng. Mặc định chỉ chạy 1080p. Phép đo dài phải bật riêng và kéo dài ít nhất 30 phút thực sau khởi động nóng. Số liệu texture chỉ là ước tính RGBA8, không bao gồm trình điều khiển, mipmap hay toàn bộ bộ nhớ GPU. JS heap được lấy sau thu gom rác, không phải toàn bộ RAM của Chrome.

## Phát hành website tĩnh và quay lui

1. Cài đúng lockfile bằng `npm ci`. Dùng `npm run check` và `npm run e2e` lần lượt trên bản production, không chạy công cụ khác dùng `dist` song song. Kiểm thử PWA đọc `dist/sw.js`; khi chạy riêng `npm run e2e -- pwa.spec.ts` từ bản checkout mới, build trước. Chỉ phục vụ **nội dung** `dist/`, không phục vụ kho mã nguồn, dữ liệu cục bộ hay báo cáo thử.
2. Giữ `index.html`, `manifest.webmanifest`, `sw.js`, `static/` và `assets/` cùng gốc phát hành. Dùng đường dẫn thư mục kết thúc bằng `/` (ví dụ `/dao-vang/`), chuyển `/dao-vang` sang `/dao-vang/` trước khi trả HTML. Không tự đổi `scope` ra ngoài thư mục đó. Nên dùng origin riêng nếu có ứng dụng khác cùng máy chủ: bản lưu dùng localStorage theo origin, không theo đường dẫn.
3. HTTPS hợp lệ. Phục vụ JS bằng `text/javascript` hoặc `application/javascript`, CSS `text/css`, manifest `application/manifest+json`, SVG `image/svg+xml`, font `font/woff2`, WebP `image/webp`, PNG `image/png`, WAV `audio/wav`, MP3 `audio/mpeg`, JSON `application/json`. Không trả HTML thay cho URL tệp thiếu. Không chỉnh sửa nội dung sau build; digest tính trên byte sau giải nén. Bật Brotli/gzip cho HTML, JS, CSS, JSON và SVG, thêm `Vary: Accept-Encoding`.
4. Cho phép kiểm tra lại HTML, `sw.js`, manifest và tệp không có hash (`Cache-Control: no-cache`, ETag). `static/` có hash có thể dùng `public, max-age=31536000, immutable`. Nếu có CSP, kiểm tra `worker-src 'self'`, `connect-src 'self'`, hình `blob:` cho SVG raster, font và chính sách âm thanh. Không để CDN chèn script vào HTML. Không cache file JSON của người chơi.
5. Phát hành đồng bộ cả thư mục, ưu tiên đổi phiên bản nguyên khối. Giữ bản trước để quay lui. Worker mới chỉ nhận dữ liệu đã đối chiếu kích thước và SHA-256, tự chờ tab cũ đóng. Nếu tệp mang tên cũ đã đổi mà bản đang chạy chưa có trong cache, ứng dụng không dùng nhầm dữ liệu mới: người chơi cần về menu và mở lại sau cập nhật. Không buộc `skipWaiting`, không xóa localStorage hoặc mọi cache của origin.
6. Nếu cần quay lui, phục vụ lại **trọn bản đã chạy tốt**, gồm chính `sw.js` tương ứng. Kiểm tra `/` và `/dao-vang/`, mở hai tab, thử chế độ máy bay và một hồ sơ mẫu. Kiểm tra giỏ đồ, số dư, sao, trang phục và lượt ngày trước/sau. Đóng hết tab bản đang chạy rồi mở lại. Nếu đích quay lui chưa có worker, cần một bản chuyển tiếp tương thích tại URL `sw.js`; chỉ xóa tệp worker khỏi máy chủ không gỡ worker đã cài. Không triển khai công khai từ quy trình kiểm thử này.

## Phần cần xác nhận trên máy thật

- Cài và mở từ biểu tượng Android/iOS, quyền lưu ngoại tuyến, hành vi sau khi hệ điều hành dọn dữ liệu, câu chữ và thao tác khi xoay thiết bị.
- FPS, độ trễ màn hình thực tế, độ nhạy cảm ứng, rung và âm thanh với GPU rời, điện thoại và màn 4K vật lý. Không thay đánh giá này bằng ảnh hoặc số FPS của Chrome headless.
- Chưa triển khai lên hosting công khai. Cần xác nhận chính sách nén, MIME, cache và quy trình quay lui trên máy chủ đích trước phát hành.
