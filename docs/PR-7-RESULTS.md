# PR #7 · Nghiệm thu Đào Vàng 1.0.0-rc.1

**GO để merge PR #7 vào `main`. NO-GO phát hành công khai.** Bản public trong báo cáo là một cấu hình build không có công cụ QA, không phải một website đã triển khai. Khuyến nghị thử trên Chrome Windows 1080p có WebGL phần cứng. Chưa cam kết 4K60, GPU rời hay điện thoại. Không thay đổi vật lý, seed, giá, số mạng, luật thưởng hay schema lưu v2.

[Phạm vi và lệnh chạy tuần tự](PR-7.md) · [Hướng dẫn người chơi, hosting và quay lui](RELEASE-1.0.0-rc.1.md) · [Ghi công](PR-7-LICENSES.md)

## 1. Định danh và tái lập

| Bản | Commit nguồn | Mã PWA | Mục đích |
|---|---|---|---|
| Nền `0.1.0` | `c0058643f66f59a13764d7ebfa18df16fb9fa703` | `14191286d646b7ca6dddea63` | Đối chứng nội bộ; có debug |
| RC trước rà soát | `02e90dbca39da15684f89a1970a5d3ab4ca2c31d` | `70c01551c7326211d3b93f29` public | Đã thay thế; **không** bàn giao ZIP này |
| QA cuối | `afed19bd0a08f79eff6ed33ffb7897f0dc636f0b` | `2bfffd11cc10a638f5de4421` | Chrome, hiệu năng; chỉ dùng nội bộ |
| Public cuối | `afed19bd0a08f79eff6ed33ffb7897f0dc636f0b` | `a0de074f7d721d2c4ce6c38d` | Đúng bản chơi thử, so byte và đóng ZIP |

Môi trường: Windows x64, Node 24.18.0, npm 11.16.0, TypeScript 5.9.3, Vite 8.4.6, PixiJS 8.24.0, Vitest 5.1.2, Playwright 1.66.1, Chrome 159.0.8154.113. Nhánh `release/v1.0.0-prep`. Commit tài liệu sau mã nguồn không phải commit tạo ZIP. SHA-256 lockfile RC: `d62549c2618359d8fa87affb27f7377cb77da84110ce261290f067abf1caf2e4`.

Hai checkout độc lập dựng cùng bản public. Bản sạch dùng `npm ci --offline --no-audit --no-fund`, `npm run build`, `npm run verify:public` và `npm run package:public`. So với bản chơi thử: **381/381 tệp trùng SHA-256**, ZIP trùng từng byte, kiểm độc lập bằng `zipfile.testzip()`, tên, thứ tự, kích thước và hash từng thành viên. 353 tài nguyên + manifest trùng nguồn và nền; không tái xuất. Mỗi lần đóng có `createdAt` riêng ngoài ZIP. Không đưa ZIP, dấu nguồn, trace, bản lưu, JSON máy hay heap snapshot vào Git.

| Tệp ngoài Git | Kích thước / SHA-256 |
|---|---|
| `test-results/releases/1.0.0-rc.1-78a03387aa43/dao-vang-1.0.0-rc.1-78a03387aa43.zip` | 30.329.654 byte, `bd22a16fee15676101da9857b3c979bf70cfbebe5f1d7a405f7d28f98be998a6` |
| `SHA256SUMS` cùng thư mục | `78a03387aa4302fd7ec0e569818711a656f9a414ceba93b9cb18b44f8bef0fd9` |
| `release.json` cùng thư mục | `2026-12-28T16:16:05.053Z`, 381 tệp, 30.277.242 byte chưa nén; ghi nguồn, Node, PWA, hash ZIP và bảng hash |
| Nền `test-results/releases/0.1.0-ba28a1b43a7f/` | 380 tệp, 30.254.324 byte chưa nén; ZIP `42fc1bc9776f3da6743e4a4db1a7988597acb6b54fa97d6fc08cded396b834e7`, chỉ diễn tập nội bộ |

## 2. Chức năng và dữ liệu

Chạy từng nhóm, dừng ở lỗi đầu, một worker, không chồng lệnh; Playwright lấy khóa trước cả bước dựng QA. `npm run check` ở mã cuối: TypeScript (gồm scripts TS), **683/683 Vitest, 27 tệp**, build public đạt. Log từ các ca chủ động gây `quota` và `Save was not persisted` là nhánh kiểm tra rollback, không phải ghi thất bại ngoài kịch bản.

| Chrome QA cuối | Đạt | Bằng chứng trong [tests/e2e](../tests/e2e/) |
|---|---:|---|
| `pwa` | 8/8 | Cài worker, tải đủ, mở lạnh offline 56 màn với hồ sơ thử, đổi bản và lỗi giữa chừng |
| `campaign`, `desert`, `displays`, `game`, `regressions` | 25/25 | Mua, dùng đồ, tải lại, thắng lại nhận chênh lệch, mạng cuối, hồi sinh, hai tab, xoay, điều khiển |
| `ice`, `jungle`, `ocean`, `space` | 16/16 | Phá băng hai lần, sen, xu, quỹ đạo, 132 bước intro, thắng 8-7, đại kết thúc và chơi lại |
| `modes`, `temple`, `volcano` | 15/15 | Sáu chế độ, hai chạm mô phỏng, hòa, vé ngày, bảng điểm, tượng/gai và dung nham |
| `profile`, `rc` | 15/15 | 38 loại, 9 ngoại hình, giải mã 160 tư thế, JSON, phiên mồ côi, 4K, GC, hai ngôn ngữ, trình duyệt thiếu API |
| **Tổng** | **79/79** | 5 lượt tuần tự, không cộng các lần chạy lại riêng lẻ |

Dùng hồ sơ tạo tại chỗ, không dùng dữ liệu cá nhân. [Unit](../tests/unit/) gồm `save-v2`, `settings`, `transfer`, `offline-guard` (v1/v2, chính hoặc dự phòng hỏng, dữ liệu thiếu/sai, tệp quá lớn, ví gần trần, hết dung lượng, tab cũ, không trừ vé/đồ nếu tải lỗi); `campaign`, `shop-items`, `level` và các thế giới (16 món, nam châm, móc đôi, nổ dây chuyền, quá giờ); `records`, `solo`, `versus`, `collection`, `costume` (20 thành tựu, 5 câu đố, 3 vé/ngày UTC+7, vật không tính đôi, biểu cảm). Hồ sơ đủ 168 sao dùng để kiểm giao diện và lưu; **không** tương đương người chơi đạt 168 sao. Ca thắng 8-7 nạp sẵn tiến độ 55 màn. Bot có đường thắng cả 56; mở được màn offline không có nghĩa đã thắng.

Mô phỏng trên nhánh RC trước lần sửa công cụ và giá trị trả về khi tải nền; diff sau đó không đổi mô phỏng, preset hay kinh tế. `balance`: 224/224 nhóm × 250 lượt khớp 8 bảng `BALANCE*.md` (56.000 lượt). `journeys`: không mua 108/250 hoàn tất, trung vị 53 màn/89 sao; mua tăng lực và đồng hồ 250/250, trung vị 56 màn/144 sao. `daily`: 3.652 ngày 2026–2035, thắng theo lần thử 3.642 / 10 / 0, chuỗi tốt nhất 3.652. Không suy từ bot ra độ khó với người thật.

## 3. Public, tải mạng và quay lui

[Smoke](../scripts/smoke-public.mjs) trên `dist/` cuối, Chrome 1280×720, loopback, `/` rồi `/dao-vang/`, mỗi lượt một hồ sơ mới. Truy cập `?debug=1&level=meadow-demo` chỉ mở menu, không có `window.__game`; `__dao` chỉ có `ready`, `scene`. Worker đúng scope, MIME, gzip, kiểm lại HTML/worker/asset không hash, cache dài cho static có hash, chuyển hướng 308, lỗi 404 thật. Không dùng URL hosting thật.

- `/`: từ save trống, phím thật do Playwright gửi, không can thiệp đồng hồ hay điểm. Thắng 1-1 **4.080$**, ví 4.180$, mua thuốc nổ 60$ còn **4.120$**, sang 1-2. Thả rồi bỏ lượt: trừ đúng một mạng, không còn vé ván mở.
- `/dao-vang/`: mở file chooser và xác nhận nhập v1 có kết quả demo cũ. Giữ `rewarded=900`, ví 100$, lưu lịch sử demo 1.500$ nhưng không cung cấp màn demo. Cả hai tải đủ **380/380** tệp, ngắt mạng, mở lại menu, giữ save, vào chọn chế độ. Tệp thứ 381 của ZIP là chính `sw.js`.
- Byte phản hồi gồm yêu cầu worker, gzip văn bản và nhị phân nguyên dạng, không tính header: public **2.138.142** mỗi menu; **11.433.573** từ đầu đến sau khi vào 1-1 và chờ 2,7 giây trước lần thả. Chỉ menu đạt <10 MB. Cache đủ 30.209.740 byte chưa nén. Mốc QA theo hết intro 132 bước: nền 2.138.184 → 11.433.615; RC 2.138.782 → 11.434.213. Đây không phải băng thông thực tế qua CDN.
- [PWA](../tests/e2e/pwa.spec.ts) và [worker](../tests/unit/worker.test.ts): băng thông chậm mô phỏng, ngắt và tiếp tục tải, Range, cache bị dọn, quota, sai MIME/hash, tệp thiếu, từ chối cập nhật không đầy đủ. Bản A đang kéo vật nặng được tạm dừng, B chờ, không cưỡng bức reload; kiểm ví, kho, hồ sơ, sao và vé Daily sau khi đổi và quay lui. Tab khác mua thuốc nổ từ 500$ còn 440$ trong lúc xem trước nhập JSON: từ chối bản nhập cũ, không mất giao dịch. Các lỗi được thử ở nhiều ca, không phải mọi tổ hợp. A/B trong fixture QA đổi HTML và định danh, không đổi toàn bộ JS.
- Diễn tập riêng với hai bản dựng khác JS: `c005864` → `02e90db` → `c005864` tại `/dao-vang/`, mở lại offline với 379 → 380 → 379 tệp, giữ nguyên bản lưu thử còn 4 mạng. Không chạy lại kịch bản đổi hai bản dựng này với ZIP `afed19b`. Trên `afed19b` đã chạy 8 ca QA PWA và smoke public hai đường dẫn. Không dùng `c005864` có debug để quay lui công khai.

## 4. Hiệu năng

Windows, Chrome headless WebGL2 qua ANGLE Intel UHD D3D11. Màn hệ điều hành báo 1920×1080. QA 1080p/4K DPR 1 mức cao với canvas 1920×1080/3840×2160; giả lập 844×390 DPR 2 mức vừa, canvas 1266×585. Không phải màn 4K vật lý hoặc điện thoại. Mỗi hàng 50 lượt thả, 20 chuyển cảnh nóng, một lượt đo cấu hình. Mốc Pixi `postrender` là gửi khung để dựng, không phải thời gian hiển thị trên tấm nền. p95 theo thứ hạng gần nhất. Đơn vị thời gian ms.

| Cấu hình | Menu lạnh / nóng | Chơi → sẵn sàng | FPS | Khung p95 | Input p95 | Đổi cảnh p95 | >33 ms / tổng |
|---|---:|---:|---:|---:|---:|---:|---:|
| Nền 1080p | 1715,2 / 1198,0 | 2645,1 | 143,86 | 7,6 | 19,3 | 407,4 | 0/10680 |
| RC 1080p | 1863,8 / 1242,2 | 2730,2 | 144,01 | 7,5 | 20,0 | 406,7 | 0/10683 |
| Nền 4K | 2468,5 / 2952,0 | 3175,5 | 40,11 | 34,7 | 29,1 | 595,1 | 282/3846 |
| RC 4K | 2560,5 / 2616,2 | 2939,9 | 43,72 | 31,0 | 26,4 | 517,6 | 92/3731 |
| Nền giả lập | 1546,4 / 1085,7 | 2703,7 | 144,00 | 7,3 | 33,6 | 362,6 | 0/12475 |
| RC giả lập | 1740,9 / 1016,9 | 2709,2 | 144,00 | 7,3 | 33,5 | 381,3 | 0/13080 |

**Đạt** 1080p ≥60 FPS, p95 phản hồi <100 ms và đổi cảnh nóng <1.000 ms. Không phải mọi thao tác đều <100 ms: tối đa 108,5 ms ở 1080p và 129,2 ms giả lập. **Không đạt** 4K60 trên Intel. Mẫu RC trước rà soát chỉ 41,28 FPS ở 4K. Menu lạnh cuối chậm hơn nền ở cả ba cấu hình. Không kết luận tốc độ cải thiện ổn định từ một lượt. Không hạ độ phân giải để đạt chỉ tiêu.

RGBA8 ước tính của AssetStore khi vào mỏ đầu: 1080p 58.987.012 → 52.720.132 byte; 4K 219.505.196 → 194.437.676 (giảm 25.067.520); giả lập 24.093.668 → 20.533.988. Không tính VRAM trình điều khiển hay toàn bộ bộ nhớ tiến trình.

## 5. Bộ nhớ sau làm nóng

[Quy trình](../scripts/perf-soak.mjs): cùng tab 1080p mức cao. Mỗi chu kỳ đổi Cowboy, 8 mỏ Thư Giãn × 2 lần thả, pause/resume, hai người Đấu Đôi, trở về bộ mặc định và menu, chờ 2,5 giây, GC qua CDP. Ghi sau cả chu kỳ nên mốc thực có thể trễ. Chụp heap riêng với FPS. Lượt đứng yên 15 phút sau lần sửa đầu dùng để so xu hướng, không phải đối chứng dài 60 phút. Ba lượt 60 phút đã hoàn tất trên các bản trung gian: mức tăng JS heap sau GC giảm từ 7.466.260 xuống 1.748.292 byte (76,6%). Lượt bổ sung trên `afed19b` với bộ đếm đã loại trùng đã dừng trước khi hoàn tất, không tính vào kết quả. Chưa có số đo đủ 60 phút cho commit cuối.

| Phiên, giây/mốc | 0 phút | 15 | 30 | 45 | 60 | Đỉnh (byte) | Tăng (byte) | Dốc nửa cuối (byte/phút) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Đã ghép đất, chưa sửa GC, 3633/85 | 8395204 | 11216296 | 12692076 | 14826852 | 15861464 | 15861464 | 7466260 | 86035 |
| Menu đứng yên, 900/24 | 8395264 | 8727076 | — | — | — | 8727076 | 331812 | 1296 |
| Dọn bảng chữ, 3623/84 | 8403496 | 9834832 | 10333484 | 10698356 | 11116740 | 11119712 | 2713244 | 25281 |
| Thêm dọn batch, 3613/85 | 8400384 | 9618036 | 9851396 | 10056192 | 10148676 | 10151160 | 1748292 | 9746 |

Các ảnh heap trung gian cho thấy mảng tăng 622.888 → 3.558.100 và chuỗi tăng 925.436 → 3.695.568 byte trước dọn; sau hai sửa đổi mảng chỉ +3.364, chuỗi −18.972, object +8.644, code +1.549.460. Native +3.131.806 byte gồm `NetworkResourcesData::ResourceData` và `PlainTextNode`; có thể có chi phí Chrome/CDP, không đủ căn cứ quy hết cho công cụ. Đường tham chiếu trực tiếp không phải cây dominator hay dung lượng giữ gián tiếp. Lượt trung gian cuối: 765 lần vào cảnh, 47 listener, 1/30 WeakRef còn sống trong mẫu; 30 là số tham chiếu có thể trùng chứ không phải 30 đối tượng khác nhau. Không dùng con số đó để kết luận không rò rỉ.

## 6. Sửa lỗi và kiểm tra độc lập

Rà độc lập bằng một tác nhân khác, chỉ đọc mã `c005864` → `02e90db`, sau đó rà lại `02e90db` → `afed19b`. Tác nhân không chạy Chrome, không xác nhận hộ phép đo, không thay người duyệt phát hành. Lần đầu phát hiện P1 nguồn gói và ba P2 mã cùng hướng dẫn cũ. Rà lại xác nhận đã xử lý bốn vấn đề mã, không phát hiện P0/P1 mới trong diff đã rà. Hướng dẫn đo được sửa riêng trong tài liệu. Các bước chạy và kết quả trong báo cáo là kiểm chứng của bên triển khai.

| Tái hiện / trước sửa | Thay đổi | Kiểm chứng sau sửa |
|---|---|---|
| Bản nền nhận `?debug=1`; bỏ demo khỏi public làm nhập v1 có demo bị từ chối | [Vite](../vite.config.ts), `Game`, `router`, `levels`, [transfer](../src/profile/transfer.ts): tách cờ biên dịch, chỉ chấp nhận bản ghi cũ | Smoke hai mount, quét gói, kiểm save sau xác nhận và reload offline |
| 6 sprite, 6 texture ở 4K; strata và geology cùng crop 3840×1632 | [assets](../src/core/assets.ts) và [WorldBackground](../src/presentation/WorldBackground.ts): ghép đúng hai lớp tĩnh khi trùng vị trí, kích cỡ, scale | [rc.spec](../tests/e2e/rc.spec.ts): 8 thế giới vẫn 6 khóa, 5 sprite/texture, giữ scale 2 |
| Sau 65 giây còn 120/47/4 khóa rỗng ở `_activeTextures`, `_managedTexts.items`, `_managedSprites.items` | [rendererGc](../src/core/rendererGc.ts): đăng ký các bảng với chu kỳ GC Pixi | Sau lượt GC còn 0/0/0 khóa rỗng và vẫn có chữ sống |
| Đổi mỏ 50 lần, `BatchTextureArray.ids` có bảng tới 262 khóa rỗng | Dọn giá trị null khi bỏ cảnh, không xóa chỉ số 0 | Kiểm riêng từng bảng ≤64 khóa rỗng và vẫn có slot 0. Phải chạy lại khi nâng Pixi vì dùng trường nội bộ 8.24 |
| 3 nút dưới menu chỉ cao 46,09 CSS px ở 844×390 | [MenuScene](../src/scenes/MenuScene.ts): mở rộng vùng chạm, không đổi ảnh hay vị trí | 4 nút chính ≥48 CSS px, Việt/Anh, xoay và mở chế độ; không suy rộng cho mọi nút |
| P1: giữ `dist` bản A rồi chuyển sang HEAD B sạch cùng phiên bản, có thể ghi nhầm nguồn | [offline-build](../scripts/offline-build.ts) lưu commit sạch trước/sau build + SHA worker ngoài gói; [release](../scripts/release.mjs) kiểm lúc đóng ZIP | Checkout phụ tại B: từ chối khi thiếu dấu nguồn, khi hash worker khác và khi commit dấu nguồn là A dù hash đúng. Hai checkout đúng cho ZIP giống nhau. Không phải chữ ký số |
| P2: tải geology trước có thể nhận texture tạm bị hủy sau khi ghép | `getLayer()` chỉ preload; lấy kết quả bằng `layer()` sau tải | Ca mới đảo thứ tự, kiểm cả cache hit, texture chung còn sống |
| P2: cùng scene được quan sát lúc pause và khi đổi mỏ | [perf-memory](../scripts/perf-memory.mjs): `WeakSet` theo từng kỳ | Không cộng trùng đối tượng cùng kỳ, không giữ tham chiếu mạnh qua GC |
| P2: benchmark thường có thể lưu lỗi nhưng vẫn trả thành công | [perf](../scripts/perf.mjs) kiểm lỗi console, WebGL ở từng mốc; dừng trước cấu hình khác | Ba phép đo mới không có lỗi. Từ chối `PERF_DIR=dist` trước khi mở Chrome; chưa chủ động gây mất WebGL trên GPU thật |
| P2: hướng dẫn dùng `dist` để đo | [PR-7 §6](PR-7.md#6-kiểm-thử-tuần-tự-có-thể-tái-lập) đổi sang `test-results/qa-dist` | Đã dùng thư mục QA cho cả ba cấu hình |

Ảnh Playwright tại máy, cùng cảnh menu, không đồng bộ từng khung hoạt hình: `test-results/pr7-touch-before/*/rc-menu-vi.jpg` so với `test-results/pr7-audit-profile/*/rc-menu-vi.jpg` (viewport 844×390, DPR 2); `test-results/rc-4k-before-2/*/rc-menu-4k.png` so với `test-results/pr7-audit-profile/*/rc-menu-4k.png` (3840×2160). Ảnh không cho thấy kích thước vùng chạm ẩn; dùng phép đo hitArea. Không có người ký duyệt hình, chưa đánh giá bằng mắt hoặc nghe trực tiếp.

## 7. Ma trận và quyết định

| Nền tảng | Trạng thái | Phạm vi / điều kiện tiếp theo |
|---|---|---|
| Windows Chrome headless, Intel UHD | Đạt | 1080p, điều khiển tự động, save, hồi quy và PWA loopback trong phạm vi §2–4 |
| Canvas 4K Intel UHD | Không đạt | 43,72/60 FPS. Đề xuất 1080p cho cấu hình này; không tự giảm mức đồ họa |
| RTX 2050, màn 4K vật lý | Bị chặn | WebGL `high-performance` vẫn chọn Intel. Không chỉnh cài đặt Windows; cần xác nhận renderer khi thử lại |
| Android Chrome, iPhone/iPad Safari | Bị chặn | Thiếu máy kết nối. Cần ≥30 FPS thật trên điện thoại, đa chạm, rung nếu hỗ trợ, vùng khuyết, xoay, cài PWA và mở từ biểu tượng khi offline |
| Duyệt hình, loa, tai nghe | Chưa thử | Người kiểm phải xem hai ngôn ngữ, nghe các mỏ, tời thường/nặng, nổ, cảnh báo, tắt/mở tiếng, chuyển nền, ghi thiết bị và kết quả |
| Máy chủ HTTPS | Bị chặn | Chưa chọn chủ tài khoản, ngân sách, hạn mức, origin và nhà cung cấp. Phải kiểm MIME, cache, cài đặt, nâng cấp, khôi phục ở đích |

**28 ô theo đúng thứ tự [PR-7](PR-7.md)**. Đạt một phép đo không đồng nghĩa đạt mục tiêu hiệu năng hay được phép phát hành. 7.3 không có ô riêng; đối chiếu chức năng tại §2–3.

| # | Tiêu chí | Trạng thái | Căn cứ / phần còn thiếu |
|---:|---|---|---|
| 1 | HEAD, Node, lock, checkout | Đạt | §1 |
| 2 | Cài sạch, inventory, hash, tài nguyên | Đạt | §1 |
| 3 | Hồ sơ thử riêng | Đạt | §2–3, dữ liệu tổng hợp |
| 4 | Đối chứng trước tối ưu | Đạt | §4–6 |
| 5 | 30 phút mặc định, chụp 60 phút | Đạt | §5 |
| 6 | JS, đường giữ, listener, âm thanh và đối chứng đứng yên | Đạt | §5–6, đối chứng 15 phút |
| 7 | Giải thích và xử lý tăng dài hạn | Không đạt | Hai bảng đã sửa; chưa chứng minh phần tăng còn lại dừng hẳn |
| 8 | Đo ba kích thước, 50/20 | Đạt | §4; RTX riêng bị chặn, Intel không đạt 4K60 |
| 9 | Tối ưu giữ mô phỏng và kích thước | Đạt | §2, §4, §6 |
| 10 | Đọc toàn bộ giao diện Việt/Anh | Chưa thử | Kiểm chuỗi và layout tự động không thay duyệt mắt |
| 11 | Hình dạng, xoay, vùng an toàn | Bị chặn | Qua 720p, 1080p, vuông, siêu rộng, 4K, xoay mô phỏng; thiếu vùng khuyết thật |
| 12 | Phím, chuột, hai ngón, rung | Bị chặn | Qua mô phỏng và giảm chuyển động, chưa thử phần cứng cảm ứng/rung |
| 13 | Nghe trực tiếp | Chưa thử | Có kiểm Web Audio tự động |
| 14 | Ảnh trước/sau | Đạt | §6; ảnh tự động, không phải duyệt mỹ thuật |
| 15 | Tải, ngắt mạng, quota, dọn cache | Đạt | §3; mô phỏng lỗi/quota và xóa cache có kiểm soát |
| 16 | Cài thật, mở từ biểu tượng | Bị chặn | Chỉ có Chrome trong tab |
| 17 | A → B → A và hai tab | Đạt | §3; cục bộ, tách ca giao dịch và chuyển bản |
| 18 | Thiếu PWA / Web Locks | Đạt | `rc.spec`: vẫn vào 1-1 online / báo “Không thể lưu”, giữ nguyên save |
| 19 | QA/public, smoke riêng | Đạt | §1–3, cổng preview 4173 và 4174 |
| 20 | Phiên bản ứng dụng, PWA, schema | Đạt | §1, `APP_VERSION` từ package, lưu v2 |
| 21 | Quyền phân phối và quét gói | Bị chặn | Có notices 14 gói, kiểm chuỗi nhạy cảm, tệp lạ và source map; cần chủ dự án xác nhận quyền hình/âm thanh |
| 22 | Đề xuất hosting | Đạt | Ghi chú vận hành so ba lựa chọn, chưa quyết định nhà cung cấp |
| 23 | Máy chủ tĩnh cục bộ | Đạt | §3, gzip, không thử CDN/Brotli |
| 24 | ZIP và bảng hash ngoài Git | Đạt | §1, §6 |
| 25 | Hết P0/P1 và duyệt ngoại lệ | Không đạt | Chưa chốt bộ nhớ, phạm vi 4K và thiết bị |
| 26 | Báo cáo và rà độc lập mã nguồn | Đạt | §6, rà tĩnh đúng commit; không thay phê duyệt của chủ dự án |
| 27 | Hướng dẫn và gói quay lui công khai | Không đạt | Có hướng dẫn và bản nền thử, chưa có bản public dự phòng được duyệt |
| 28 | Quyết định GO/NO-GO | Đạt | Đã duyệt merge; hoãn phát hành |

**Trước khi phát hành:** phụ trách kỹ thuật cần kiểm chứng xu hướng bộ nhớ qua phiên dài hơn và xác nhận cấu hình hỗ trợ với chủ dự án. QA cần ký nhận trên thiết bị thật. Chủ dự án cần xác nhận quyền tài nguyên, địa chỉ, chi phí, người vận hành và bản dự phòng public đã thử. Nếu đổi bất cứ byte nào, kể cả số phiên bản, dựng lại, đối chiếu hash và kiểm thử lại. Phê duyệt merge không bao gồm tạo tag, phát hành hoặc triển khai.
