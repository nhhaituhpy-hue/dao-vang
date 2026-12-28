# PR #7 — Nghiệm thu tổng thể và chuẩn bị phát hành Đào Vàng 1.0.0

**Trạng thái: đã triển khai ứng viên nội bộ 1.0.0-rc.1 — NO-GO phát hành công khai.** Xem [báo cáo đối chiếu 28 tiêu chí](PR-7-RESULTS.md), [ghi chú vận hành](RELEASE-1.0.0-rc.1.md) và [ghi công](PR-7-LICENSES.md). Ô chưa đánh dấu cần thêm bằng chứng hoặc quyết định của chủ dự án. Không có tag, bản phát hành hoặc website công khai từ PR này.

| Thông tin | Nội dung |
|---|---|
| Dự án | Đào Vàng · Kho Báu Đại Địa — TypeScript, PixiJS v8, Vite, web ngang 16:9 |
| Nền đối chứng | `main` sau [PR #6](https://github.com/nhhaituhpy-hue/dao-vang/pull/6), commit `c0058643f66f59a13764d7ebfa18df16fb9fa703` |
| Nhánh làm việc | `release/v1.0.0-prep` → `main` |
| Phiên bản hiện tại | `1.0.0-rc.1` trong `package.json` (nền `0.1.0`); `1.0.0` là mục tiêu, không phải phiên bản đã phát hành |
| Tài liệu phải đọc | [Hướng dẫn game](../README.md) · [Tài nguyên](../ASSETS.md) · [Phạm vi PR #6](PR-6.md) · [Số đo và giới hạn PR #6](PR-6-RESULTS.md) |
| Kết quả cần bàn giao | Bản ứng viên phát hành có thể tái lập, báo cáo nghiệm thu độc lập, danh sách lỗi còn mở, gói triển khai và quy trình quay lui đã diễn tập |

## 1. Quyết định cần có trước khi phát hành

**Đề xuất giữ nguyên nội dung game, tập trung vào độ ổn định và trải nghiệm chơi thật.** Sáu chế độ tính cả Kinh Điển. Không dùng PR #7 để thêm thế giới, vật phẩm, tài khoản hoặc thay đổi kinh tế. Không gọi bản game là “đạt 4K 60 FPS” nếu chỉ có ảnh 4K hoặc số đo 1080p.

Ba quyết định tách biệt:

1. **Duyệt phạm vi PR #7** để bắt đầu triển khai theo các bước dưới đây.
2. **Duyệt bản ứng viên và merge** sau khi kiểm tra đúng mã commit. Có thể nhận một sửa lỗi vào `main` mà chưa phát hành.
3. **Duyệt phát hành** sau khi chốt nơi lưu trữ, địa chỉ, người vận hành, gói chính xác và cách quay lui. Không tự tạo bản phát hành GitHub, tag, tên miền, tài khoản dịch vụ hoặc website công khai chỉ vì PR đã merge.

## 2. Mốc đối chứng và vấn đề còn mở

Các con số sau lấy từ báo cáo PR #6. Chúng không thay thế việc kiểm tra bản ứng viên mới.

| Mục | Bằng chứng hiện có | PR #7 cần làm |
|---|---|---|
| Chức năng | 683 bài Vitest, 70 ca Chrome; 56 màn, 8 thế giới, 16 món, 6 chế độ, 20 thành tựu, 38 loại vật và 9 ngoại hình | Giữ phạm vi kiểm thử; thêm bài tái hiện cho từng lỗi mới. |
| 1080p | 142,19 FPS; p95 phản hồi 18,7 ms, đổi cảnh 444,9 ms | Đo lại trên cùng môi trường và kiểm tra bằng mắt trên màn thật. |
| 4K | Intel UHD D3D11: 39,34 FPS; p95 khung 36,3 ms, phản hồi 36,6 ms, đổi cảnh 564,1 ms | Chưa đạt mục tiêu 60 FPS. Đo GPU rời riêng, xem xét mức tự động và mức cao thực sự. |
| Độ bền | 30 phút 33 giây sau làm nóng; 222 texture, 58 bộ đệm âm thanh, 1 nguồn phát tại menu; JS heap sau GC 8,43 → 12,65 MB, tăng ở 41/42 khoảng đo | Phân biệt bộ đệm có giới hạn với đối tượng bị giữ. Không kết luận hết rò rỉ chỉ vì 68 đối tượng mẫu đã được thu hồi. |
| Mạng | Menu 2,14 MB sau nén kể cả cài nền; đến lượt thả đầu 11,43 MB; gói đủ khoảng 30,19 MB chưa nén | Đo trên cấu hình phục vụ dự kiến. Không dùng số menu thay cho số đến lượt chơi đầu. |
| PWA | Đã mở 56/56 màn với hồ sơ thử khi ngắt mạng trình duyệt, kiểm tra A → B → A tại đường dẫn con | Cài thật, mở lại từ biểu tượng sau khi đóng hẳn ứng dụng, nâng cấp và quay lui trên thiết bị. |
| Phát hành | Bản nền PR #6 cho phép chẩn đoán bằng `?debug=1`. Chưa xác nhận hosting thật, GPU rời, Android, iOS, nghe âm thanh và rung | Tách gói kiểm thử khỏi gói phát hành; chỉ đánh dấu đạt khi có bằng chứng. |

## 3. Kỷ luật chạy thử – bắt buộc

- **Một tác vụ tại một thời điểm trên máy kiểm thử.** Không chạy nền đồng thời build, Vitest, Playwright, mô phỏng, đo FPS, chụp ảnh hoặc đo độ bền. Không giao nhiều tác nhân chạy kiểm thử cùng lúc. Không dùng `Promise.all` để khởi động nhiều bộ thử.
- Giữ `workers: 1`, `maxFailures: 1` của Playwright, `fileParallelism: false`, `maxWorkers: 1`, `maxConcurrency: 1`, `bail: 1` của Vitest. Giữ khóa dùng chung trong `scripts/browser-budget.ts`. Kiểm tra khóa **trước cả build tự động** nếu bổ sung trình chạy chung. Không giả định khóa hiện tại chặn mọi lệnh npm độc lập.
- Chỉ một phiên Chrome thử, mặc định một tab. Chỉ mở tab thứ hai **trong chính ca cần thử giao dịch/cập nhật hai tab**; đóng cả hai khi ca kết thúc. Không đóng hoặc thay đổi cài đặt trình duyệt cá nhân.
- Trước khi đo, xác nhận tên renderer WebGL thực. Không ép SwiftShader, không bỏ chặn GPU, không tự đổi cài đặt Windows. Không nhận diện được GPU phần cứng → ghi “bị chặn”, không chuyển sang dựng 4K bằng CPU. Intel UHD và RTX 2050 là hai kết quả khác nhau.
- Theo dõi tài nguyên của nhóm tiến trình thử, không quy toàn bộ CPU Windows cho game. Đề xuất dừng và chẩn đoán nếu CPU toàn máy vượt 85% liên tục 60 giây, RAM khả dụng dưới 2 GiB, mất WebGL, treo giao diện hoặc người dùng yêu cầu dừng. Đây là ngưỡng vận hành đề xuất, không phải giới hạn cứng của hệ điều hành.
- **Dừng ở lỗi đầu.** Giữ trace tại máy, ghi bước tái hiện, kiểm tra riêng ca lỗi, sửa, xác minh lại rồi mới sang nhóm tiếp. Không tăng timeout, bỏ assertion hoặc hạ độ phân giải để biến lỗi thành đạt. Nếu công cụ chuyển tác vụ lâu sang nền, chờ thông báo kết thúc và xác nhận tiến trình đã thoát. Không tính lượt chạy chồng tải hoặc bị ngắt vào kết quả.

## 4. Các gói công việc theo thứ tự

### 7.1 — Chốt phạm vi và dựng bản đối chứng (P0)

- [x] Xác nhận HEAD, nhánh, Node 24, lockfile và cây làm việc sạch. Nếu `main` thay đổi sau khi mở PR, ghi lại commit đối chứng mới.
- [x] Cài từ bản checkout sạch, lập danh sách nội dung `dist/`, kích thước, mã build PWA, hash và phiên bản hiển thị. Đối chiếu đủ 353 tài nguyên và `public/assets/manifest.json` với nền. Không chạy lại công cụ sản xuất tài nguyên, không ghi đè `public/assets/`.
- [x] Tạo hồ sơ kiểm thử riêng: mới hoàn toàn; hết mạng; có trang bị chủ động/thụ động; đủ 168 sao, 38 loại và 9 bộ; có lượt Daily; bản cũ v1/v2; bản lỗi có dự phòng. Không dùng dữ liệu cá nhân làm mẫu.
- [x] Ghi số đo đối chứng trước khi tối ưu. Mỗi sửa đổi phải nêu vấn đề, bằng chứng, tệp ảnh hưởng và bài kiểm tra đi kèm.

### 7.2 — Bộ nhớ, tải tài nguyên và 4K (P0)

**Điểm vào:** `scripts/perf.mjs`, `scripts/perf-soak.mjs`, `scripts/perf-probe.mjs`, `src/core/Game.ts`, `src/core/assets.ts`, `src/core/audio.ts`, `src/presentation/`.

- [x] Thêm lựa chọn đo 60 phút thực, vẫn mặc định 30 phút. Ghi mốc sau làm nóng và phút 15/30/45/60 tại cùng cảnh, cùng trang phục, cùng mức đồ họa, sau khi chuyển nhạc hoàn tất. Chỉ lưu snapshot thô trên máy. Nếu chụp snapshot nặng, tách lượt chẩn đoán khỏi lượt đo FPS và độ trễ.
- [x] So sánh heap sau GC, số đối tượng còn được giữ, đường tham chiếu tới scene/overlay cũ, listener, bộ đếm thời gian, Web Audio, cache chữ Pixi, canvas và object URL. So với lượt để yên ở menu. Kiểm tra cả công cụ đo có tự tích dữ liệu hay không.
- [ ] Nếu tăng đều, rút gọn vòng gây lỗi, viết kiểm thử trước khi sửa, đo lại đúng kịch bản. Nếu chỉ là cache, chứng minh có giới hạn và đi vào trạng thái ổn định. Ghi cả số đầu/cuối/đỉnh, độ dốc nửa cuối và giới hạn phương pháp; không coi JS heap là toàn bộ RAM/VRAM.
- [x] Đo lần lượt 1080p → 4K → kích thước điện thoại. Đo 4K trên Intel UHD và GPU rời nếu máy thực sự cấp GPU đó. Ghi kích thước canvas thực, DPR, mức đồ họa, FPS, p95 thời gian khung, khung chậm, độ trễ và thời gian đổi cảnh. Mỗi cấu hình ít nhất 50 lệnh thả và 20 lần chuyển cảnh đã làm nóng.
- [x] Chỉ tối ưu điểm nghẽn đo được: giảm vẽ lại nền tĩnh, hạt không nhìn thấy, tạo lại chữ hoặc giải mã dư. Mức tự động có thể giảm hiệu ứng trang trí; không tự hạ mức người chơi đã chọn, không gọi render thấp hơn là 4K. Giữ mô phỏng 1/60 giây, 132 bước intro, va chạm và thời gian kéo.

**Điều kiện:** mục tiêu 60 FPS desktop 1080p; điện thoại thật ổn định tối thiểu 30 FPS, ưu tiên 60; phản hồi p95 <100 ms; chuyển cảnh nóng p95 <1.000 ms. Mục tiêu 4K 60 FPS chỉ xác nhận trên cấu hình đo được. Nếu chưa đạt, công bố giới hạn và đề xuất cấu hình hỗ trợ để chủ dự án duyệt, không tự hạ tiêu chí. Bộ nhớ chưa rõ nguyên nhân tăng dài hạn thì chưa đề nghị phát hành rộng rãi.

### 7.3 — Nghiệm thu gameplay và dữ liệu (P0)

| Luồng | Cần chứng minh |
|---|---|
| Chiến dịch | Từ save trống chơi thật 1-1 → mua đồ → 1-2. Kiểm tra từng cửa chuyển thế giới, 8-7 → đại kết thúc, tải lại, chơi lại chỉ nhận chênh lệch. Bot có đường thắng 56 màn; phân biệt “vào màn” và “thắng màn”. |
| Cơ chế riêng | Phá băng hai lần, sen cộng giờ quá hạn, xu trôi, dung nham, tượng hạ gai, mảnh sao, nam châm và móc đôi; không ghi nhận trùng vật hoặc tiền khi nổ dây chuyền. |
| Shop & mạng | Cả 16 món đúng giá, hạn mức, hiệu lực; hai tab mua món cuối; hết mạng, hồi sinh, bỏ lượt, reload, mất phiên; không mất đồ khi tải màn lỗi. |
| Sáu chế độ | Kinh Điển hiện đại/cổ điển; Đấu Đôi chung mỏ, hai chạm, hòa, vật phẩm; Đua Thời Gian giữ đồng hồ qua mỏ; 5 câu đố có thắng/thua; Daily 3 lượt UTC+7 và qua nửa đêm; Thư Giãn đủ 8 môi trường. Không tiêu ví, mạng, kho khi chơi chế độ phụ. |
| Hồ sơ | 20 thành tựu, 38 loại, 9 trang phục; 160 khung ghép giữ biểu cảm. Xếp hạng chỉ cục bộ. Không cấp vật chưa thu cho save cũ. |
| Bản lưu | Xuất → hủy nhập → xác nhận nhập → khởi động lại. Kiểm tệp hỏng, quá cỡ, sai schema, thiếu dung lượng, tab cũ ghi sau nhập, ví gần trần, vé ngày đã dùng. Không xóa hoặc nhân dữ liệu. |

Giữ đối chứng 224 nhóm/56.000 lượt, 500 hành trình và 3.652 ngày. Mọi chênh lệch phải có nguyên nhân và được duyệt. Chỉ điều chỉnh cân bằng sau khi có kết quả chơi thử riêng, nhất là cặp tăng lực + đồng hồ 400$.

### 7.4 — Mỹ thuật, âm thanh, cảm ứng và thiết bị thật (P1)

- [ ] Hai ngôn ngữ: menu, HUD, chọn màn, shop, hồ sơ, bảng điểm, dialog, lỗi offline và đại kết thúc không chồng chữ, mất dấu, che nút hoặc lộ placeholder.
- [ ] Kiểm cửa sổ 16:9, 844×390, 720p, 1080p, 4K, vuông, siêu rộng, vùng khuyết màn hình, ngang → dọc → ngang và đổi tab. Giữ trạng thái ván, hộp thoại và vị trí càng; không tự thả khi quay lại. Kiểm vùng bấm theo CSS pixel; ưu tiên tối thiểu 48 px cho điều khiển chính trên điện thoại.
- [ ] Thử phím, chuột, cảm ứng, hai ngón cùng lúc, rung khi được hỗ trợ và chế độ giảm chuyển động. Không bắt buộc thiết bị không hỗ trợ rung phải rung.
- [ ] **Nghe trực tiếp** nhạc từng thế giới, tời thường/nặng, nổ, âm báo, âm môi trường; thử tắt tiếng, mở khóa sau cử chỉ, tạm dừng, tai nghe và quay lại từ nền. Kiểm không lặp nguồn, không chồng nhạc, không bật tiếng ngoài ý muốn. Test Web Audio không thay cho người nghe.
- [x] Lưu ảnh ở cùng trạng thái trước/sau cho thay đổi giao diện. Ghi thiết bị và người kiểm, phân biệt ảnh tự động với đã duyệt mỹ thuật.

### 7.5 — PWA và an toàn cập nhật (P0)

- [x] Từ cache trống, xác minh tải menu sau nén <10 MB kể cả tải nền; báo riêng đến lần thả đầu và gói đầy đủ. Kiểm gói thiếu, mạng chậm, thay đổi mạng, hết dung lượng, cache bị hệ điều hành dọn, gỡ gói không xóa save.
- [ ] Cài thật và mở từ biểu tượng sau khi tắt mạng, không chỉ giả lập `offline` trong tab. Kiểm từ `/` và `/dao-vang/`, âm thanh Range, font tiếng Việt và đủ tài nguyên. Phân biệt cài PWA với tải gói ngoại tuyến.
- [x] Diễn tập A → B → A với hai tab: đang kéo, mua, nhập JSON, đang tải gói, bản B sai MIME/hash hoặc thiếu tệp. Không ép reload giữa ván, không trộn JS và tài nguyên hai phiên bản. Sau khi đóng các tab kiểm tra ví, đồ, sao, vé, hồ sơ và phiên bản mới.
- [x] Nếu trình duyệt không hỗ trợ PWA, online vẫn vào game. Nếu thiếu cơ chế lưu có khóa, giao dịch phải báo từ chối rõ ràng. Không giả nhận đã lưu.

### 7.6 — Gói ứng viên 1.0.0 và môi trường phát hành (P0)

- [x] Tách **bản QA** phục vụ test nội bộ khỏi **bản public**. Bản QA mới cho phép `?debug=1`; bản public không cung cấp `window.__game`, đổi giờ, chuyển màn tùy ý hoặc demo ẩn, kể cả gắn query. Không vô hiệu các kiểm thử cũ; thêm smoke test riêng trên đúng gói public không dùng API debug. Dùng origin riêng cho QA để không nhiễm cache/save người chơi.
- [x] Khi được duyệt triển khai, đồng bộ phiên bản ứng viên `1.0.0-rc.N` giữa `package.json`, lockfile, menu và ghi chú phát hành. Tách phiên bản ứng dụng, mã gói PWA và phiên bản schema dữ liệu. Không tăng schema chỉ để đổi số phiên bản game.
- [ ] Rà quyền sử dụng, ghi công font, phụ thuộc và tài nguyên; kiểm tra không có đường dẫn cá nhân, token, tệp save, báo cáo nội bộ, source map ngoài ý muốn hoặc công cụ debug trong gói public. Không tự chọn giấy phép cho kho của chủ dự án.
- [x] **Đề xuất hosting:** website tĩnh HTTPS trên origin riêng, hỗ trợ header theo tệp và quay lui nguyên bản. Trước khi chọn nhà cung cấp, đối chiếu chi phí, dung lượng, giới hạn băng thông, quyền quản lý và khả năng giữ địa chỉ ổn định. Không tạo tài khoản, mua dịch vụ, gắn DNS hay đăng tải khi chưa được phép. Đổi origin có thể làm người chơi không nhìn thấy save cũ; hướng dẫn xuất JSON trước.
- [x] Thử máy chủ tĩnh cục bộ theo [hướng dẫn PR #6](PR-6-RESULTS.md): MIME đúng, gzip/Brotli, HTML/worker/asset không hash kiểm tra lại, cache dài hạn chỉ cho URL có hash. Không chuyển mọi lỗi 404 thành HTML. Không sửa byte sau build.
- [x] Bàn giao gói bất biến từ `dist/` và danh sách hash riêng ngoài Git, kèm commit, Node, mã build, ngày, kết quả kiểm và phương án quay lui. Nếu đổi bất kỳ byte nào, bao gồm đổi RC thành `1.0.0`, build lại, tính lại hash và chạy lại kiểm thử cần thiết trên đúng gói sẽ phát hành.

## 5. Ma trận nghiệm thu

Mỗi dòng điền **Đạt / Không đạt / Bị chặn / Chưa thử**, thiết bị thật hoặc mô phỏng, trình duyệt, GPU, DPR, độ phân giải, commit, mã build và liên kết bằng chứng đã loại dữ liệu cá nhân. Không đánh dấu đạt khi thiếu thiết bị.

| Nền tảng | Việc phải thử | Kết quả RC (chi tiết trong [báo cáo](PR-7-RESULTS.md)) |
|---|---|---|
| Chrome Windows, GPU Intel UHD | Đối chứng 1080p, 4K, giữ save, 60 phút | Đạt 1080p; không đạt 4K60; bộ nhớ chưa chốt |
| GPU rời RTX 2050 hoặc tương đương | Xác nhận đúng renderer, 4K mức cao, khung chậm, nhiệt và độ trễ | Bị chặn: Chrome chọn Intel |
| Android Chrome máy tầm trung | 30 FPS trở lên, cảm ứng đôi, rung, loa, cài và mở khi mất mạng | Bị chặn: thiếu máy thật |
| Safari iPhone/iPad | Thêm vào Màn hình chính, vùng an toàn, âm thanh, quay ngang, save và cache độc lập | Bị chặn: thiếu máy thật |
| Chrome headless GPU | Tự động hồi quy, viewport nhỏ/4K, offline, update, rollback | Đạt trong phạm vi tự động: 79 ca QA và smoke public hai đường dẫn |
| Máy chủ đích | HTTPS, header, MIME, đường dẫn, cài đặt, bản cũ → mới → cũ | Bị chặn: chưa chọn, không tự triển khai |

## 6. Kiểm thử tuần tự có thể tái lập

Từng dòng dưới đây là **một bước riêng** trong Git Bash. Chỉ bắt đầu bước kế tiếp sau khi bước trước thành công, đã giải phóng Chrome/Node thử và máy đủ tài nguyên. Không dùng đồng thời các cửa sổ lệnh để rút ngắn thời gian. `npm run check` đã gồm typecheck, unit và build. Hiện Playwright tự build trước khi chạy; không build thủ công song song.

```bash
npm ci
npm run check
npm run e2e
npm run balance
npm run journeys
npm run daily
npm run verify:public
npm run smoke:public
PERF_DIR=test-results/qa-dist PERF_LABEL=rc-1080 PERF_CONFIG=1080p node scripts/perf.mjs
PERF_DIR=test-results/qa-dist PERF_LABEL=rc-4k PERF_CONFIG=4K node scripts/perf.mjs
PERF_DIR=test-results/qa-dist PERF_LABEL=rc-mobile PERF_CONFIG=mobile node scripts/perf.mjs
PERF_DIR=test-results/qa-dist PERF_LABEL=rc-idle15 PERF_SOAK=1 PERF_IDLE=1 PERF_MINUTES=15 node scripts/perf.mjs
PERF_DIR=test-results/qa-dist PERF_LABEL=rc-soak60 PERF_SOAK=1 PERF_MINUTES=60 PERF_HEAP=1 node scripts/perf.mjs
node scripts/heap-summary.mjs rc-soak60
npm run package:public
```

Đo hiệu năng bằng bản QA do `npm run e2e` hoặc `npm run build:qa` tạo. Chọn nhãn mới mỗi lượt. `PERF_SOAK=1` mặc định 30 phút nếu bỏ `PERF_MINUTES`; đối chứng đứng yên dùng `PERF_IDLE=1`. Build public từ checkout sạch ngay tại commit cần đóng gói. `test-results/public-build.json` phải khớp HEAD và SHA-256 của worker; không đưa tệp này lên hosting. Khi đổi commit, dựng và kiểm lại thay vì tái sử dụng `dist/`. Dùng checkout độc lập nếu cần so ZIP vì công cụ không ghi đè. Nếu một ca lỗi, ghi lại `commit / môi trường / thao tác / mong đợi / thực tế / tần suất / bằng chứng / trạng thái sau sửa`. Không công khai trace, heap snapshot, tệp lưu hoặc JSON thô của máy.

## 7. Điều kiện đóng PR và quyết định phát hành

| Mức | Ví dụ | Quyết định |
|---|---|---|
| P0 | Mất/nhân tiền hoặc save, ứng dụng không khởi động, cập nhật phá gói cũ, lỗi chặn tiến trình, công cụ gian lận còn trên gói public | Dừng phát hành, sửa và chạy lại |
| P1 | Rò rỉ có thể tái hiện, mất WebGL, điều khiển sai, không thể cài/chơi offline trên nền tảng cam kết, hiệu năng dưới ngưỡng bắt buộc | Không phát hành trên cấu hình ảnh hưởng khi chưa sửa hoặc chưa có quyết định giới hạn hỗ trợ rõ ràng |
| P2 | Tiểu tiết chữ, khoảng cách, hiệu ứng hoặc khuyến nghị không ảnh hưởng chơi | Ghi người phụ trách, phương án và mốc xử lý |

- [ ] Không còn P0/P1 chưa xử lý trong phạm vi công bố; mọi ngoại lệ có xác nhận của chủ dự án. Thiếu phép đo 4K hoặc bộ nhớ chưa rõ nguyên nhân phải được ghi **chưa chốt**, không tự bỏ qua.
- [x] Có báo cáo QA theo ma trận, so sánh trước/sau, bảng lỗi và kiểm chứng từng bản sửa. Người nghiệm thu độc lập kiểm lại commit cuối; không lấy số liệu của bản cũ thay bản mới.
- [ ] Có hướng dẫn người chơi, ghi chú phiên bản, danh sách giới hạn, kịch bản hỗ trợ và dự phòng dữ liệu. Có gói cần phát hành và gói quay lui tương ứng, không cần xóa dữ liệu người chơi.
- [x] **GO / NO-GO:** ghi rõ cấu hình đạt, cấu hình chưa đạt, phạm vi đề nghị phát hành và từng bằng chứng. Chỉ chuyển khỏi Draft khi đã có thay đổi thật và báo cáo để review. Không merge tài liệu này như một bản phát hành hoàn chỉnh.

## 8. Sau khi có phê duyệt phát hành riêng

Chỉ triển khai đúng gói đã kiểm. Thử truy cập mới, nâng cấp từ bản đã cài, vào 1-1, mua hàng trên hồ sơ thử, xuất/nhập JSON, mở lại offline và xác nhận mã build. Nếu có lỗi P0 hoặc tỷ lệ lỗi thực tế không chấp nhận được, dừng phát hành và phục hồi **toàn bộ** gói đã biết tốt, gồm `sw.js`, HTML, static và assets; không ghi đè dữ liệu người chơi. Xác nhận lại sau khi đóng các tab và mở lại. Không kích hoạt đo từ xa, thu thập thông tin hay gửi bản lưu nếu chưa có quyết định riêng.
