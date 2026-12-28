# Đào Vàng · Kho Báu Đại Địa

Game đào vàng cổ điển chơi trên trình duyệt: **TypeScript · PixiJS v8 · Vite**. Màn hình ngang 16:9, chạm hoặc bàn phím, đồ họa vector cartoon raster theo độ phân giải thật của màn hình (sắc nét ở 4K), âm thanh gốc.

**6 chế độ · 56 màn chiến dịch · 8 thế giới · 168 sao · 16 món cửa hàng · 20 thành tựu**. Mở **Chế độ chơi** (`M`) để chơi một mình, đấu cùng thiết bị hoặc xem bảng xếp hạng cục bộ. Chọn **Chiến dịch → Đồng Xanh → màn → Chơi**, hoặc ghé cửa hàng trước khi xuống mỏ. Thắng đủ 7 màn của mỗi thế giới để mở thế giới kế tiếp. Nút **Chơi** trên menu vẫn vào nhanh 1-1.

Báo cáo 56.000 lượt mô phỏng: [Đồng Xanh](docs/BALANCE.md) · [Sa Mạc](docs/BALANCE-DESERT.md) · [Hang Băng](docs/BALANCE-ICE.md) · [Rừng Sâu](docs/BALANCE-JUNGLE.md) · [Đáy Biển](docs/BALANCE-OCEAN.md) · [Núi Lửa](docs/BALANCE-VOLCANO.md) · [Đền Cổ](docs/BALANCE-TEMPLE.md) · [Không Gian](docs/BALANCE-SPACE.md).

| Menu | Chọn thế giới |
|---|---|
| ![Menu chiến dịch](docs/media/campaign-menu.jpg) | ![Tám thế giới](docs/media/campaign-worlds.jpg) |
| Chọn màn | Kết quả và tiền về ví |
| ![Đồng Xanh](docs/media/levels.jpg) | ![Kết quả](docs/media/campaign-result.jpg) |
| Cửa hàng | Tồn kho sau mua |
| ![Trang 1](docs/media/shop.jpg) | ![Trang 2](docs/media/shop-bag.jpg) |
| Hết mạng | Tổng kết thế giới |
| ![Hồi sinh](docs/media/gameover.jpg) | ![Tổng kết Đồng Xanh](docs/media/meadow-unlocked.jpg) |

| Chọn màn Sa Mạc | Mỏ dưới đồi cát |
|---|---|
| ![Chọn màn thế giới 2](docs/media/desert-levels.jpg) | ![Cảnh Sa Mạc](docs/media/desert.jpg) |

| Chọn màn Hang Băng | Kho báu sau lớp băng |
|---|---|
| ![Chọn màn thế giới 3](docs/media/ice-levels.jpg) | ![Hang Băng](docs/media/ice-cave.jpg) |

| Chọn màn Rừng Sâu | Đầm sen đầu rừng |
|---|---|
| ![Chọn màn thế giới 4](docs/media/jungle-levels.jpg) | ![Rừng Sâu](docs/media/jungle.jpg) |

| Chọn màn Đáy Biển | Kho báu dưới biển |
|---|---|
| ![Chọn màn thế giới 5](docs/media/ocean-levels.jpg) | ![Đáy Biển](docs/media/ocean.jpg) |

| Chọn màn Núi Lửa | Dung nham dâng |
|---|---|
| ![Chọn màn thế giới 6](docs/media/volcano-levels.jpg) | ![Núi Lửa](docs/media/volcano.jpg) |

| Chọn màn Đền Cổ | Bẫy gai và tượng thần |
|---|---|
| ![Chọn màn thế giới 7](docs/media/temple-levels.jpg) | ![Đền Cổ](docs/media/temple.jpg) |

| Chọn màn Không Gian | Mảnh sao và thiên thạch |
|---|---|
| ![Chọn màn thế giới 8](docs/media/space-levels.jpg) | ![Không Gian](docs/media/space.jpg) |
| Tổng kết 8-7 | Đại kết thúc |
| ![Tổng kết Không Gian](docs/media/space-complete.jpg) | ![Kết quả 56 màn](docs/media/finale.jpg) |

## Chạy và chơi

```bash
npm ci
npm run dev        # http://localhost:5173
```

Dùng Node.js 24 và trình duyệt hiện đại. Mở qua **localhost hoặc HTTPS**: chiến dịch cần Web Locks, localStorage và sessionStorage. HTTP qua địa chỉ IP mạng LAN có thể không cấp Web Locks. Khi không thể ghi an toàn, game từ chối giao dịch thay vì báo mua thành công.

Điều khiển:

| Thao tác | Cảm ứng / chuột | Bàn phím |
|---|---|---|
| Hồ sơ, sưu tập, trang phục, bản lưu | Biểu tượng người ở phía trên menu | `F` từ menu, `←` / `→`, `Enter`, `Esc`; `PgUp` / `PgDn` lật trang |
| Chiến dịch | Nút Chiến dịch ở menu | `C` |
| Chọn chế độ, xem thành tựu và bảng điểm | Chế độ chơi → chọn thẻ hoặc nút phía dưới | `M` từ menu, `←` / `→`, `Enter`, `Esc` |
| Đấu Đôi | Chạm nửa trái / phải; hai người có thể thả cùng lúc | `A` / `↓` |
| Vật phẩm Đấu Đôi | Năm nút của mỗi người | P1: `1`–`5`; P2: `6`–`0` |
| Thế giới, màn | Chọn thẻ / số màn, rồi Chơi | `←` / `→`, `Enter` |
| Cửa hàng | Chọn món, Mua, mũi tên trang, Bỏ qua | `O` vào / chơi tiếp, `←` / `→` chọn, `PgUp` / `PgDn` đổi trang, `Enter` mua |
| Hết mạng | Tiếp tục, Cửa hàng, Hành trình mới | `Enter`, `O`, `J` |
| Thả càng | chạm bất kỳ đâu trên màn chơi | `Space` hoặc `↓` |
| Dùng thuốc nổ (khi đang kéo) | nút thuốc nổ góc trái dưới | `D` hoặc `A` |
| Vật phẩm chủ động | Bấm biểu tượng phía dưới | `B` bom, `M` nam châm, `H` thêm giờ, `S` chậm |
| Tạm dừng / trở lại | nút tạm dừng góc phải trên | `Esc` hoặc `P` |
| Xác nhận (chơi, chơi lại) | nút tương ứng | `Enter` |

Ở menu, `Esc` mở cài đặt. Màn hình dọc chỉ hiện hướng dẫn xoay ngang. Quay lại ngang sẽ khôi phục hộp thoại đang mở (kể cả kết quả); nếu đang chơi thì game chờ người chơi bấm Tiếp tục.

Các lệnh khác:

```bash
npm test           # bài kiểm tra đơn vị (Vitest)
npm run e2e        # kiểm thử đầu-cuối trên bản build (Playwright + Chrome)
npm run balance    # 56 màn × 4 nhóm × 250 lượt
npm run balance -- space # chỉ Không Gian; thay space bằng meadow, desert, ice, jungle, ocean, volcano hoặc temple
npm run journeys   # 2 nhóm × 250 hành trình liên tiếp từ ví ban đầu
npm run daily      # kiểm chứng Thử Thách Ngày từ 01/01/2026 đến hết 31/12/2035
npm run check      # typecheck + unit + build
npm run build      # typecheck rồi đóng gói vào dist/
npm run preview    # bản public tại http://127.0.0.1:4174/
npm run build:qa   # bản chẩn đoán riêng trong test-results/qa-dist/
npm run preview:qa # QA tại http://127.0.0.1:4173/
npm run verify:public # xác minh tệp, hash worker, tài nguyên, ghi công và cờ QA
npm run smoke:public  # kiểm tra đúng dist/ trên cả / và /dao-vang/, không dùng lệnh debug
```

`npm run e2e` tự build QA và mở `vite preview` ở cổng 4173; cần Chrome cài sẵn (kênh `chrome` của Playwright). Đo hiệu năng bằng `PERF_DIR=test-results/qa-dist`, không dùng `dist/`. Đo độ bền mặc định 30 phút; xem [lệnh đo 60 phút](docs/PR-7.md#6-kiểm-thử-tuần-tự-có-thể-tái-lập).

**Bản ứng viên 1.0.0-rc.1:** [ghi chú, sao lưu và quay lui](docs/RELEASE-1.0.0-rc.1.md) · [báo cáo PR #7](docs/PR-7-RESULTS.md) · [ghi công](docs/PR-7-LICENSES.md). Chưa phát hành chính thức. Bản public không chứa API điều khiển QA hay màn demo, kể cả với `?debug=1`. Không đưa QA lên cùng origin với public. Dừng mọi preview trước khi chạy mỗi lệnh kiểm tra. Không chạy song song.

**Công cụ chẩn đoán** chỉ bật ở dev hoặc QA khi thêm `?debug=1` vào địa chỉ (`http://127.0.0.1:5173/?debug=1`): lớp FPS ở góc dưới và `window.__game` với các hàm `start(levelId)`, `press()`, `dynamite()`, `setTime(s)`, `state()`, `setQuality(q)`. Lượt chơi bình thường không có các hàm này. `window.__dao` (luôn có, chỉ đọc) cho biết game đã tải và đang ở scene nào, dùng cho smoke test.

## Cài đặt và chơi ngoại tuyến

Bản production chạy qua HTTPS hoặc localhost. Thử bằng `npm run build`, sau đó `npm run preview`. Dev server không đăng ký Service Worker. Dùng cổng riêng cho dev và preview để tránh worker cũ kiểm soát bản đang phát triển.

1. Tại menu chọn **Cài đặt → Ngoại tuyến** (hoặc `Esc` rồi `O`). Chrome có thể cho phép cài ngay từ hộp thoại. Trên iPhone/iPad, mở Safari → Chia sẻ → Thêm vào Màn hình chính. Nếu dùng ứng dụng đã cài, hãy mở ứng dụng đó rồi tải gói ngay trong ứng dụng.
2. **Cài ứng dụng không đồng nghĩa đã tải đủ game.** Chọn **Tải để chơi ngoại tuyến** khi mạng ổn định. Gói đầy đủ khoảng 30 MB trước nén, chưa tính chi phí lưu của trình duyệt. Có thể tạm dừng, tiếp tục hoặc thử lại. Đợi thông báo **Sẵn sàng chơi ngoại tuyến** trước khi tắt mạng.
3. Muốn kiểm tra lại, đóng tất cả cửa sổ game, tắt mạng và mở game từ cùng trình duyệt, địa chỉ và hồ sơ đã tải. Nếu cache bị dọn hoặc tải thiếu, kết nối lại và tải phần còn thiếu trong Cài đặt. Không xóa dữ liệu trang để sửa cache: thao tác đó có thể xóa cả tiến trình.
4. **Gỡ gói ngoại tuyến** có bước xác nhận và giữ phần khởi động, không xóa bản lưu hoặc dữ liệu ứng dụng khác. Có thể xuất JSON ở Hồ sơ (`F`) trước khi gỡ ứng dụng, chuyển thiết bị hay dọn dữ liệu trình duyệt.

| Trước khi tải đủ | Gói đầy đủ |
|---|---|
| ![Cài đặt ngoại tuyến](docs/media/offline-start.jpg) | ![Gói đã tải](docs/media/offline-ready.jpg) |

**Cập nhật:** quay lại menu rồi kiểm tra phiên bản. Khi có bản mới, hoàn tất ván và đóng **tất cả** tab/cửa sổ ứng dụng game để trình duyệt kích hoạt bản đang chờ. Không ép làm mới giữa ván. Nếu trước đó đã tải đủ, worker chuẩn bị gói mới đầy đủ ngay khi cài bản cập nhật, tái sử dụng các tệp không đổi. Cần chỗ trống tạm thời cho cả hai bản. Nếu không đủ dung lượng hoặc mạng lỗi, bản đang hoạt động được giữ lại. Sau khi cập nhật, kiểm tra trạng thái trước khi tắt mạng.

**Dành cho người triển khai:** xem [hướng dẫn phát hành và quay lui](docs/PR-6-RESULTS.md) và [kế hoạch PR #6](docs/PR-6.md). Không chạy chồng các bộ kiểm thử. Vitest và Playwright mặc định dùng một worker và dừng ở lỗi đầu. Đo riêng từng độ phân giải trên GPU phần cứng, không dùng SwiftShader thay thế.

## Hồ sơ thợ mỏ

Bấm **F** hoặc chọn biểu tượng người bên trái nút cài đặt trên menu. Hồ sơ hiển thị kỹ năng, chiến lợi phẩm, tiến trình chiến dịch và số trận thắng Đấu Đôi. Có thể mở 20 thành tựu tại đây mà không cần qua màn chọn chế độ.

- **Độ chính xác** tính theo số lượt thả không trượt, không nhân đôi khi một càng kéo hai món. **Vàng lớn nhất** xếp theo trọng lượng, sau đó kích thước và giá gốc, không phụ thuộc sách tăng giá. **Doanh thu** là tổng tiền đào trong các lượt chiến dịch đã kết thúc, không phải số dư ví hay tổng kỷ lục.
- **Bộ sưu tập** có 38 loại trên 5 trang. Chọn từng món để xem giá gốc, trọng lượng, nơi xuất hiện và số lần đã gặp. Vật thường phải về đến tời; túi tính khi mở, gai tính khi mắc vào càng, TNT và thủy lôi tính khi nổ. Mỗi vật chỉ tính một lần trong một màn. Màn thử, lượt bỏ dở và các chế độ ngoài chiến dịch không tăng bộ sưu tập.
- **Dữ liệu cũ:** giữ nguyên thành tích và chỉ dùng số liệu đã có. Bản trước chỉ đếm doanh thu đến 1.000.000$ và kim cương đến 100 viên. Bộ đếm mới đi tiếp từ mức đã ghi; không thể dựng lại những vật từng thu trước khi có bộ sưu tập.

| [Menu có nút Hồ sơ](docs/media/profile-menu.jpg) | [Hồ sơ thợ mỏ](docs/media/profile.jpg) |
|---|---|
| ![Bộ sưu tập](docs/media/collection.jpg) | ![Phòng thay đồ](docs/media/wardrobe.jpg) |

Các ảnh tại đây dùng dữ liệu thiết lập sẵn để minh họa trạng thái đã mở và chưa mở.

### Mở khóa trang phục

Xem thử miễn phí trong **Phòng thay đồ**. Chọn **Mặc** để lưu. Trang phục chỉ thay ngoại hình, không cộng sức kéo, tiền, sao hay lượt thử. Khi Đấu Đôi, P1 dùng trang phục của hồ sơ, P2 dùng thợ mỏ mặc định.

| Trang phục | Điều kiện |
|---|---|
| Thợ mỏ truyền thống | Có sẵn |
| Cao bồi | Thắng 1-1 |
| Nhà thám hiểm | Mở Sa Mạc |
| Thợ mỏ Bắc Cực | Mở Hang Băng |
| Thợ lặn | Mở Đáy Biển |
| Phi hành gia | Mở Không Gian |
| Thợ mỏ hoàng kim | Đạt thành tựu 100.000$ doanh thu |
| Ngọc bích | Giải cả 5 câu đố |
| Hoàng gia | Đạt đủ 168 sao |

Các trang phục sử dụng SVG đứng nghỉ của kho gốc, ghép tay và biểu cảm từ 20 tư thế khi nạp cảnh, không ghi lại tài nguyên. Nếu không ghép được một khung, game dùng hình tĩnh của trang phục; nếu không tải được trang phục, thợ mỏ mặc định vẫn chơi được. [Ảnh chơi với bộ Bắc Cực](docs/media/outfit-play.jpg).

### Chuyển bản lưu giữa thiết bị

1. Kết thúc các lượt chiến dịch đang mở ở mọi tab. Từ **Hồ sơ → Xuất bản lưu**, kiểm tra tóm tắt rồi chọn **Tải tệp JSON**. Giữ tệp ở nơi an toàn; xóa dữ liệu trang có thể làm mất tiến trình trên trình duyệt.
2. Trên thiết bị đích, xuất một bản dự phòng nếu muốn giữ tiến trình hiện có. Chọn **Nhập bản lưu** và mở tệp JSON (tối đa 256 KiB). Tệp được đọc tại máy, không gửi lên máy chủ.
3. So sánh hai hồ sơ rồi chọn **Thay thế bản lưu**. Khi dùng bàn phím, mặc định là **Hủy**; nhấn `→` rồi `Enter` để xác nhận thay thế. Game tự tải lại sau khi nhập thành công. Tải lại các tab khác trước khi chơi tiếp.

Nhập là **thay thế**, không cộng dồn ví, đồ, điểm hay sao. Không hoàn lượt ngày đã dùng hoặc chuyển vé đang chơi sang thiết bị khác. Nếu một tab thay đổi dữ liệu sau khi mở phần xem trước, phải chọn lại tệp. Không có đồng bộ đám mây. [Ảnh so sánh hai bản lưu trước khi nhập](docs/media/save-transfer.jpg).

Nếu game bị đóng cưỡng bức, hãy mở lại tab cũ trước để khôi phục kết quả. Khi mất hẳn phiên, vào **Hồ sơ → Xuất bản lưu**. Nếu trình duyệt xác nhận không còn khóa của lượt chơi, game có thể đề nghị **Bỏ lượt này**. Chỉ chọn sau khi kiểm tra và đóng các tab khác: thao tác này trừ một mạng, không trả lại đồ mang theo vì không thể xác minh món nào đã dùng. Không tự hủy lượt chỉ vì mở hồ sơ. Khi chuyển phiên bản, hãy đóng các tab bản cũ trước khi nhập.

## Sáu chế độ chơi

![Chọn chế độ](docs/media/modes.jpg)

**Kinh Điển** mở bản đồ chiến dịch bên dưới. Nút đổi luật bên trái **Chiến dịch** ở menu chuyển giữa luật hiện đại mặc định và luật cổ điển (tắt combo, tắt quay chậm khi bắt món lớn). Tùy chọn này không thay đổi tiền, tốc độ kéo, mốc sao hay điểm Đua Thời Gian. Chiến dịch giữ 5 mạng như bản đã phát hành để tương thích tiến trình cũ.

**Năm chế độ còn lại** không vay tiền, dùng mạng, nhận đồ hay mở khóa màn của chiến dịch. Có thể chơi kể cả khi chiến dịch đã hết mạng. Chọn tạm dừng để trở về màn chọn chế độ. Các con số ngoài luật V2.0 như thời lượng hiệp thường, điểm thưởng chuỗi và thời gian hồi là thông số thiết kế có thể cân chỉnh sau khi chơi thử.

| Chế độ | Cách chơi |
|---|---|
| [Đấu Đôi](docs/media/versus.jpg) | Hai người chung thiết bị, chung mỏ. Chọn thắng 1 hiệp, thắng 2/3 hoặc 3/5. Mỗi hiệp 60 giây, hòa thì thêm 15 giây cho tới khi phân thắng bại. Hai càng có thể đi xuyên nhau; chạm vật trước được giữ, chạm chính xác cùng lúc thì luân phiên ưu tiên sau lần đầu chọn ngẫu nhiên. Chỉ tính điểm khi đã kéo về. |
| [Đua Thời Gian](docs/media/time-attack.jpg) | 180 giây, lấy sen cộng 4 giây. Đủ 2.000 điểm ở mỏ đầu sẽ đổi bố cục, hạn mức tăng 250 mỗi mỏ đến 3.500. Giữ tổng điểm, combo và thời gian còn lại. Combo 2/3/4/5/7/10 tăng hệ số điểm tương ứng ×1,1 / 1,2 / 1,3 / 1,5 / 1,75 / 2. |
| [Giải Đố](docs/media/puzzle.jpg) | Năm bố cục cố định không tính giờ. Kiếm 1.500$ trong 3 lượt; lấy 4 kim cương trong 5 lượt; kiếm 1.500$ không chạm đá trong 4 lượt; kích TNT rồi lấy kim cương trong 2 lượt; hoặc lấy vương miện trong 1 lượt. [Kết quả](docs/media/puzzle-result.jpg) lưu số lượt ít nhất khi qua câu đố. |
| [Thử Thách Ngày](docs/media/daily.jpg) | 60 giây, chỉ tiêu 2.400$, cùng ngày cùng bố cục và quà. Tối đa 3 lần bắt đầu theo giờ Việt Nam (UTC+7). Thoát hoặc tải lại không hoàn lượt, chơi lại dùng vé mới. Qua nửa đêm, điểm lượt cũ không được ghi. Thắng ngày thứ hai liên tiếp cộng 100 điểm, ngày thứ ba cộng 200… Giữ điểm tốt nhất từng ngày, không cộng dồn thưởng khi chơi lại. |
| [Thư Giãn](docs/media/zen.jpg) | Chọn một trong tám môi trường, bật/tắt TNT hoặc thủy lôi. Không đếm giờ, không thua, không dâng dung nham, nhạc nền nhỏ hơn. Hết kho báu thì mỏ tự bổ sung. Không ghi vào bảng điểm hay thành tựu. |

**Đấu Đôi có gây nhiễu**: theo thứ tự phím, sương mù che vùng ngắm 4 giây, dầu trơn tăng tốc đung đưa ×1,65 trong 5 giây, đá nặng giảm một nửa sức kéo trong 5 giây, lò xo đổi nhịp trong 5 giây và khiên chặn một lần. Mỗi người chờ 8 giây giữa hai lần dùng; không cộng dồn hiệu ứng xấu hay tích nhiều khiên. Chọn đấu công bằng để tắt toàn bộ vật phẩm đối kháng.

### Thành tựu và bảng xếp hạng

| 20 thành tựu | Bảng điểm cục bộ |
|---|---|
| ![Thành tựu](docs/media/achievements.jpg) | ![Bảng điểm](docs/media/scores.jpg) |

- Từ **Chế độ chơi**, chọn **Thành tựu** hoặc **Bảng xếp hạng**, dùng hai mũi tên để lật trang. Bảng điểm gồm Top 10 Đua Thời Gian, điểm cao nhất trong 10 ngày có kết quả gần nhất, số lượt ít nhất mỗi câu đố và số trận thắng của từng bên Đấu Đôi. Ảnh trên dùng dữ liệu kiểm thử.
- Thành tựu theo dõi những mốc như thu đủ 168 sao, chuỗi 7 ngày, thắng bằng lần kéo quá giờ hoặc vượt một thế giới không mất mạng. Hai mốc không mua đồ / không mất mạng yêu cầu theo dõi từ màn 1 đến màn 7 của một thế giới theo thứ tự. Có thể chơi lại để đạt. Doanh thu thành tựu tính tiền đào của các lượt chiến dịch đã kết thúc, kể cả thua hoặc chơi lại; khác với số tiền được cộng vào ví.
- Bản lưu cũ được giữ. Chỉ trao hồi tố những mốc có bằng chứng từ màn đã thắng và sao; không tự suy diễn các lần dùng thuốc nổ hay số kim cương đã nhặt. Dữ liệu mới ở `arcade` trong bản lưu v2, có bản sao riêng `dao-vang.arcade.v1` phòng tab phiên bản cũ ghi đè. Bảng điểm chỉ có trên trình duyệt hiện tại, không có tài khoản, đồng bộ trực tuyến hay chống chỉnh đồng hồ.

## Chiến dịch, ví và mạng

Các thông số kinh tế và màn mới là **lựa chọn thiết kế để thử nghiệm**, đặt tại `src/config/shop.ts`, `src/config/levels.ts` và `src/config/tuning.ts`. [Báo cáo từng màn](docs/BALANCE.md) ghi seed, thời gian và các mốc sao. Màn 1-2 giới thiệu đồ nghề, 1-3 nhiều đá, 1-4 có chuột, 1-5 có cụm TNT, 1-6 có ngọc và túi, 1-7 tổng hợp. Hoàn thành 1-7 để xem tổng kết; có thể mở lại từ màn chọn. Thẻ cuối mở khi đã thắng đủ 49 màn trước, kể cả khi dùng bản lưu cũ.

- Ví ban đầu **100$**, mỗi lượt bắt đầu với tiền đào bằng 0. Đạt chỉ tiêu lần đầu nhận toàn bộ tiền đào; lần sau chỉ nhận phần vượt số đã thưởng của màn. Ví dụ 1.000 → 800 → 1.300 trả lần lượt 1.000, 0 và 300. Thua không thưởng, vẫn lưu kỷ lục. Mỗi lần qua màn mở khóa màn kế tiếp vĩnh viễn.
- **5 mạng**. Thua mất một mạng. Bỏ lượt, tải lại hoặc chơi lại giữa chừng sau khi thả càng mất một mạng; trước lần thả đầu thì không mất mạng. Rời màn kết quả không trừ lần nữa. Chuyển tab chỉ tạm dừng. Xoay dọc che hộp thoại chứ không đóng nó.
- Game Over: một bùa trả **3 mạng**, không cấp lại tiền, không khôi phục vật đã tiêu. Có thể mua bùa nếu ví đủ. **Hành trình mới** đặt lại 5 mạng, 100$ và túi trống, giữ màn đã mở, sao, kỷ lục, số đã thưởng, hướng dẫn, thống kê và cài đặt. Không thể dùng reset để nhận lại thưởng của màn cũ.

### Thế giới 2 — Sa Mạc

- Bản lưu cũ đã thắng 1-1 đến 1-7 tự mở 2-1, không phát lại tiền. Ở tổng kết Đồng Xanh chọn **Sa Mạc**, hoặc chọn thẻ thứ hai trên bản đồ. Tiếp tục mở tuần tự đến 2-7. Mỗi thế giới có bảng tổng kết riêng với tối đa 21 sao; ví, kho và mạng dùng chung.
- **Vàng cổ** (750$, nặng 5) được tăng giá bởi sách vàng. **Pha lê mặt trời** (850$, nặng 1) nhận hiệu lực nước rửa kim cương. **Hóa thạch** (40$, nặng 5) tính như đá và **sọ khủng long** (20$, nặng 3) tính như xương. Bom khai mỏ dọn hóa thạch và sọ, không trực tiếp phá vàng cổ hoặc pha lê.
- Gió cát là hiệu ứng trên mặt đất, không đổi hướng móc, đường ngắm hay tốc độ đồng hồ. Giảm chuyển động ẩn gió; âm lượng gió thuộc kênh hiệu ứng, độc lập với tiếng tời. Game giải phóng lớp nền của thế giới cũ trước khi tải bộ mới.
- [Thông số và 7.000 lượt mô phỏng Sa Mạc](docs/BALANCE-DESERT.md) · [Ảnh tổng kết 2-7](docs/media/desert-complete.jpg).

### Thế giới 3 — Hang Băng

Bản lưu đã thắng đủ 14 màn trước tự mở 3-1. Nhấn **Hang Băng** trên bảng tổng kết 2-7 hoặc chọn thẻ thứ ba trên bản đồ. Mỗi màn có bộ đếm giờ và ba mốc sao riêng. Khi hết mạng, có thể mua bùa và tiếp tục ở đúng thế giới.

| Vật | Giá | Trọng lượng | Cách lấy |
|---|---:|---:|---|
| Pha lê băng | 1.100$ | 2 | Nhắm cùng một viên hai lần: phá lớp băng, sau đó kéo ngọc. |
| Kim cương hồng | 950$ | 1 | Kéo một lần. |
| Opal | 700$ | 1 | Kéo một lần. |

- Cú phá băng trúng đích nhưng không trả tiền, ngắt combo nếu càng về rỗng. Nếu hàm thứ hai của móc đôi chạm băng, hàm đầu vẫn giữ món đã kẹp. Chơi lại sẽ tạo vỏ băng mới.
- Nam châm chỉ hút viên đã phá vỏ. Bom khai mỏ phá mọi vỏ trong vùng, không tự thu ngọc. TNT có thể phá hủy cả ngọc và vỏ, trừ khi được khiên bảo vệ. Nước rửa kim cương nhân giá cả ba loại ngọc khi kéo về.
- Vật còn vỏ cản đường ngắm, nhưng không được tính vào tiền ngắm thẳng khi kiểm định màn. [Chi tiết 7.000 lượt mô phỏng Hang Băng](docs/BALANCE-ICE.md) · [Ảnh tổng kết 3-7](docs/media/ice-complete.jpg).

### Thế giới 4 — Rừng Sâu

Bản lưu có chiến thắng ở **tất cả 21 màn trước** tự mở 4-1. Chọn **Rừng Sâu** ở tổng kết 3-7 hoặc bấm thẻ thứ tư trên bản đồ. Không cần khởi tạo lại ví, kho hay hành trình. Thế giới dùng nền sáu lớp `jungle`, nhạc `music/jungle` và tiếng chim `jungle.birds` ở kênh hiệu ứng. Đom đóm chỉ xuất hiện phía trên mỏ; bật Giảm chuyển động hoặc chọn đồ họa thấp để ẩn.

| Vật | Hiệu lực khi kéo về tời |
|---|---|
| Ngọc lục bảo | 1.200$, nặng 1. Nước rửa kim cương tăng giá lên 1.800$. |
| Hoa sen | Thêm 4 giây. Nếu càng đã kẹp sen khi hết giờ, kéo về xong có thể thả tiếp. |
| Nấm | Giảm một nửa nhịp đung đưa trong 6 giây, không làm chậm đồng hồ. Cộng với thuốc làm chậm tới tối đa 12 giây. |

Ở 4-1, nhắm thẳng xuống để lấy sen. Dùng nấm khi cần ngắm chính xác, hoặc bỏ qua để giữ combo. Sen và nấm không trả tiền, ngắt combo kể cả khi đi cùng ngọc trên móc đôi, không trừ đồ đã mua và không cất vào kho. Nam châm không hút cây. Cây bị nổ hoặc bỏ đi không có hiệu lực. Không tính cây hay chuột ngọc vào giá trị ngắm thẳng khi kiểm định màn.

[Thông số 4-1 đến 4-7 và kết quả 7.000 lượt mô phỏng](docs/BALANCE-JUNGLE.md) · [Ảnh tổng kết Rừng Sâu](docs/media/jungle-complete.jpg).

### Thế giới 5 — Đáy Biển

Bản lưu đã thắng **đủ 28 màn trước** tự mở 5-1. Bấm **Đáy Biển** ở tổng kết 4-7 hoặc chọn thẻ đầu tiên hàng dưới trên bản đồ. Chỉ cần một sao mỗi màn. Mỗi lần ghé lại vẫn giữ ví, kho và kỷ lục các thế giới trước.

| Vật | Giá | Trọng lượng | Luật |
|---|---:|---:|---|
| Ngọc trai | 1.500$ | 1 | Đứng yên, nhẹ. Nước rửa kim cương nâng giá lên 2.250$. |
| Xu cổ | 450$ | 1 | Trôi theo dòng nước. Sách vàng nâng giá lên 563$ sau làm tròn. |
| Rương kho báu | 1.800$ | 5 | Mở khi về tới tời. Sức kéo có tác dụng, nhưng sách vàng, nước rửa và nam châm không tác động lên rương. |
| Thủy lôi | 0$ | — | Nổ khi chạm hoặc bị bom kích nổ, lan theo luật TNT. Một khiên chặn một chuỗi nổ. |

- Ở 5-1, thả khi càng hướng thẳng xuống để lấy rương. Dùng góc ngắm rộng để đón xu. Máy dò chỉ vị trí hiện tại; xu có thể trôi trước khi càng chạm. Kính thấu thị hiển thị giá sau khi áp dụng đồ đã mua.
- Xu trôi ngang theo chu kỳ 4,4 giây, lệch tối đa 48 đơn vị thiết kế mỗi bên. Gần thành mỏ và vật cản, quãng trôi tự thu hẹp. Khi bị nam châm hút hoặc bị kẹp, xu rời quỹ đạo. Hệ thống không tính xu và rương vào số tiền vàng/ngọc tĩnh có thể ngắm thẳng để qua màn.
- Nút Giảm chuyển động ẩn bong bóng trang trí, không đổi quỹ đạo xu. Nhạc `music/ocean`, tiếng bong bóng `ocean.bubbles` và tiếng tời phát độc lập. Tạm dừng sẽ dừng hai vòng âm hiệu ứng.

[Thông số và 7.000 lượt mô phỏng Đáy Biển](docs/BALANCE-OCEAN.md) · [Ảnh tổng kết 5-7](docs/media/ocean-complete.jpg).

### Thế giới 6 — Núi Lửa

Thắng đủ 35 màn trước để mở 6-1. Vào **Núi Lửa** từ tổng kết Đáy Biển hoặc chọn thẻ thứ hai hàng dưới trên bản đồ. Ví và trang bị dùng chung, không cần tạo lại hành trình. Màn đầu có vàng nóng ngay dưới tời; các màn sau cần ưu tiên ngọc nằm sâu trước khi bị ngập.

| Vật | Giá | Nặng | Hiệu lực của đồ mua |
|---|---:|---:|---|
| Vàng nóng | 1.900$ | 5 | Sách vàng nâng giá lên 2.375$. |
| Hồng ngọc | 1.700$ | 1 | Nước rửa nâng giá lên 2.550$. |
| Kim cương đen | 2.200$ | 2 | Nước rửa nâng giá lên 3.300$. |
| Hắc diện thạch | 60$ | 5 | Sách đá nâng giá lên 180$, đủ giữ combo. |

- **Ba giây đầu** tính từ lúc đồng hồ chạy là thời gian an toàn. Sau đó mặt dung nham dâng từ đáy lên theo thời gian mô phỏng. Vật chưa kẹp đổi màu khi tâm nằm cách mặt dung nham không quá 60 đơn vị. Tâm bị ngập thì vật biến mất, không trả tiền, không ngắt combo và không kích nổ TNT.
- Càng dừng ở mặt dung nham. Đã kẹp thì vẫn kéo được, kể cả hai món trên móc đôi và lượt kéo nốt khi hết giờ. Khiên chỉ chặn nổ. Tăng giờ không hạ dung nham; hết thời lượng gốc, dung nham giữ mực cuối trong thời gian cộng thêm. Thuốc làm chậm chỉ thay đổi nhịp ngắm.
- **Giảm chuyển động** ẩn tàn lửa và thay nhấp nháy bằng màu cảnh báo tĩnh, không ẩn ranh giới nguy hiểm. Tiếng dung nham phát độc lập với nhạc và tời, dừng khi tạm dừng hoặc thoát. Chơi lại khôi phục vật và đặt lại dung nham.

[Thông số, mốc ngập và 7.000 lượt mô phỏng Núi Lửa](docs/BALANCE-VOLCANO.md) · [Tổng kết 6-7](docs/media/volcano-complete.jpg).

### Thế giới 7 — Đền Cổ

Thắng đủ 42 màn trước để mở **Đền Cổ**. Bấm nút trên bảng tổng kết 6-7 hoặc chọn thẻ thứ ba ở hàng dưới. Không cần chơi lại các màn đã thắng. Ở 7-1, nhắm thẳng xuống để lấy tượng trước khi săn vương miện.

| Vật | Giá | Trọng lượng | Tác dụng |
|---|---:|---:|---|
| Tượng thần | 1.500$ | 4 | Hạ tất cả bẫy gai còn hoạt động khi về tới tời. Không vô hiệu hóa TNT. |
| Vương miện | 2.400$ | 2 | Tính như ngọc, nước rửa kim cương tăng giá lên 3.600$. |
| Vàng thỏi | 2.100$ | 3 | Sách vàng tăng giá lên 2.625$. |
| Rương cổ | 1.800$ | 5 | Không có hiệu lực hạ bẫy; dùng lại rương từ Đáy Biển. |
| Bẫy gai | 0$ | — | Chặn đường thả, ngắt combo và làm tời chờ thêm 1 giây. Không nổ lan hay trừ mạng. |

- **Hạ bẫy:** bẫy không tự biến mất khi chạm. Đưa tượng về tới tời để hạ toàn bộ gai còn lại, kể cả khi kéo quá giờ. Nếu tượng bị phá, gai ngoài vùng nổ vẫn hoạt động. Bom khai mỏ phá được gai trong vùng. Thuốc nổ cầm tay chỉ bỏ món kẹp; khiên chống nổ không ngăn kẹt tời.
- **Móc đôi:** nếu hàm thứ hai chạm gai, món đầu vẫn được kéo về và tính tiền, nhưng không tăng combo. Dầu giúp tăng tốc tời rỗng chứ không rút ngắn hình phạt. Máy dò đánh dấu gai màu đỏ, tượng màu xanh lá. Kính thấu thị ghi rõ thời gian chờ và giá sau khi dùng đồ. Bộ đếm trên HUD luôn hiển thị số bẫy còn hoạt động.
- Mỗi lượt chơi lại khôi phục bẫy và tượng. Tiền ngắm thẳng để kiểm định chỉ tính vàng và ngọc thấy được **trước khi** hạ gai, không tính giá trị tượng hoặc rương.

[Thông số và 7.000 lượt mô phỏng Đền Cổ](docs/BALANCE-TEMPLE.md) · [Ảnh tổng kết 7-7](docs/media/temple-complete.jpg).

### Thế giới 8 — Không Gian

Chọn **Không Gian** ở tổng kết 7-7 hoặc thẻ cuối hàng dưới trên bản đồ. Ở 8-1, thả thẳng xuống để lấy thạch anh tím. Đến 8-7, càng hướng vào thiên thạch ngay khi màn bắt đầu. Hãy đợi càng quét qua rồi nhắm ngọc: bốn viên tím vừa đủ chỉ tiêu 10.400$ trong 17 giây.

| Vật | Giá | Trọng lượng | Cách lấy và hiệu lực trang bị |
|---|---:|---:|---|
| Thạch anh tím | 2.600$ | 1 | Đứng yên, nước rửa kim cương tăng lên 3.900$. |
| Kim cương đen | 2.200$ | 2 | Đứng yên, nước rửa tăng lên 3.300$. |
| Mảnh sao | 3.000$ | 2 | Ngắm đón đầu. Nam châm không hút, sách và nước rửa không đổi giá. |
| Thiên thạch | 80$ | 5 | Trôi và cản đường ngắm. Sách đá tăng lên 240$, đủ giữ combo. |

Mảnh sao và thiên thạch trôi theo hình số 8, chu kỳ 4,4 giây. Quỹ đạo nằm trong bán kính tối đa 62 đơn vị thiết kế và thu nhỏ khi gần thành mỏ hoặc vật khác. Vật đã kẹp đi theo càng. Thuốc làm chậm chỉ đổi nhịp càng; Giảm chuyển động tắt hiệu ứng xoay trang trí, không dừng quỹ đạo. Không cần thu vật trôi để qua màn.

[Thông số và 7.000 lượt mô phỏng Không Gian](docs/BALANCE-SPACE.md) · [Ảnh tổng kết 8-7](docs/media/space-complete.jpg).

### Đại kết thúc

Thắng đủ **56 màn**, chọn **Đại kết thúc** ở kết quả 8-7 để xem số sao từng thế giới, số sao còn thiếu và tổng kỷ lục. Mỗi thế giới tối đa 21 sao, cả chiến dịch **168 sao**. Không cần đủ ba sao để xem kết thúc. Màn thử không được tính.

**Tổng kỷ lục** là tổng điểm cao nhất của từng màn đã thắng, không phải số dư ví. Xem lại từ **Không Gian → Tổng kết → Đại kết thúc** không phát thưởng. Chọn **Tổng kết 8** (`Esc`) để xem từng màn, **Bản đồ** (`C`) để chơi lại hoặc **Về menu** để thoát. Chơi lại vẫn chỉ thưởng phần vượt số tiền đã nhận. Nếu tải ảnh huy hiệu thất bại, bảng tổng kết thế giới vẫn dùng được; khi có mạng trở lại, bấm **Đại kết thúc** để tải lại ảnh mà không cần chơi lại 8-7.

### Cửa hàng

![Trang bị trên HUD, đường ngắm và kính thấu thị](docs/media/gear.jpg)

Mỗi giá tính cho **một đơn vị**. Giới hạn là sức chứa theo món, gồm cả phần đang mang ở lượt khác. Các món ghi “cả màn” tự kích hoạt và tiêu ngay khi bắt đầu màn tiếp theo, không nhân chồng cùng loại. Món chủ động tiêu từng lần; phần chưa dùng trả lại khi kết thúc hoặc bỏ lượt. Ưu tiên dùng thuốc nổ miễn phí trước, không chuyển quà nhặt trong mỏ sang kho.

| Món | Giá / tối đa | Hiệu lực |
|---|---:|---|
| Thuốc nổ | 60$ / 5 | D khi kẹp hoặc kéo: bỏ đúng món đầu, giữ món thứ hai nếu có, không nổ lan. |
| Cỏ may mắn | 180$ / 1 | Cả màn, chuyển sang bảng túi may mắn. |
| Nước rửa kim cương | 220$ / 1 | Cả màn, mọi loại ngọc ×1,5. |
| Nước tăng lực | 200$ / 1 | Cả màn, sức kéo ×1,5 trong giới hạn tốc độ. |
| Sách vàng | 260$ / 1 | Cả màn, vàng ×1,25; làm tròn từng món. |
| Sách đá | 150$ / 1 | Cả màn, giá đá ×3. |
| Bom khai mỏ | 280$ / 3 | B khi thả/kẹp/kéo, nổ sau 0,6 giây tại chỗ thả. Phá đá, xương, gai, vỏ băng và kích TNT trong vùng 240 px cộng 60% bán kính vật. TNT vẫn có thể phá vàng. |
| Nam châm | 240$ / 3 | M lúc đung đưa; lượt thả kế tiếp hút vàng/ngọc không còn vỏ băng trong 150 px với tốc độ 520 px/s. |
| Đồng hồ cát | 200$ / 2 | H cộng 10 giây/lần, kể cả lúc kéo quá giờ. |
| Kính thấu thị | 160$ / 1 | Cả màn, hiện giá vàng/ngọc/rương, công dụng của nấm và sen, cùng phần thưởng đã bốc cố định cho từng túi. |
| Móc đôi | 650$ / 1 | Cả màn, đi tiếp tối đa 145 px sau cú kẹp đầu; gặp TNT vẫn nổ. Cộng trọng lượng và tiền, chỉ tính combo một lần; túi không tiền ngắt combo. |
| Dầu bôi trơn | 180$ / 1 | Cả màn, thả, thu rỗng và chuẩn bị lại nhanh ×1,35; không đổi lực kéo có tải. |
| Khiên chống nổ | 230$ / 1 | Bảo vệ vật xung quanh khỏi một chuỗi TNT hoặc thủy lôi trong màn, không cứu món đang kẹp. |
| Thuốc làm chậm | 140$ / 3 | S giảm một nửa nhịp đung đưa trong 8 giây, cộng dồn tối đa 12 giây, không làm chậm đồng hồ. |
| Máy dò | 120$ / 1 | Cả màn, chỉ đường ngắm và vật đầu tiên theo vị trí hiện tại (vòng xanh nhạt khi còn băng); chuột, xu cổ, thiên thạch, mảnh sao và vật bị hút có thể di chuyển. |
| Bùa hồi sinh | 500$ / 2 | Giữ trong túi tới khi chọn tiếp tục ở Game Over, mỗi lần tiêu một bùa. |

Giá 60$ cho phép thử thuốc nổ ngay. Cặp tăng lực + đồng hồ giá 400$ mua được sau lần qua 1-1 tối thiểu; móc đôi 650$ là lựa chọn thay vì mua nhiều món rẻ. Không bắt buộc mua vật phẩm để qua màn.

## Màn đầu và màn thử

| | `meadow-1` (chơi được từ menu) | `meadow-demo` (chỉ dev/QA với `?debug=1`) |
|---|---|---|
| Thời gian / chỉ tiêu | 60 giây / 650$ | 60 giây / 1200$ |
| Vật thể | 23 vật: 6 vàng nhỏ, 4 vàng vừa, 2 vàng lớn, 1 vàng khổng lồ, 5 đá nhỏ, 1 đá lớn, 2 kim cương, 1 xương, 1 túi bí ẩn | 28 vật: vàng, đá, kim cương, xương, túi vàng, 2 túi bí ẩn, 3 TNT, 2 chuột chũi, 1 chuột ngọc |
| Thuốc nổ | 2 | 5 |
| Mục đích | màn đầu, có gợi ý chạm và gợi ý thuốc nổ | kiểm tra đủ TNT, chuỗi nổ, động vật di chuyển |

Luật chơi (kế hoạch V2.0 mục 4, 8, 9):

- Càng đung đưa 25°–155° với chu kỳ 2,2 s; thả với tốc độ 1100 px/s. Va chạm dùng tia quét nên không xuyên vật nhỏ.
- Kéo về với tốc độ `1100 / (1 + 0,45 × trọng lượng)` (kẹp 90–900 px/s): vàng nhỏ nhẹ kéo nhanh, vàng khổng lồ (trọng lượng 6) kéo chậm hơn khoảng 2,55 lần so với vàng nhỏ. Nước tăng lực nhân 1,5.
- `meadow-1`: 1 sao khi đạt 650$, 2 sao từ 2.200$, 3 sao từ 3.500$. Màn không đặt `starTargets` dùng các hệ số 1 / 1,3 / 1,6 so với chỉ tiêu. Hết giờ khi đã kẹp vật thì được kéo nốt; túi thưởng +4 giây sẽ cho phép chơi tiếp.
- Thu liên tiếp từ 100$ mỗi lượt sẽ tăng combo, kể cả tiền trong túi bí ẩn. Trượt, nổ, nhận dưới 100$ hoặc nhận thưởng không phải tiền đều ngắt chuỗi. Có cảnh báo ở 10 giây cuối.
- Thuốc nổ cầm tay chỉ phá món đang kéo, không làm mất vật bên cạnh hay kích nổ TNT. TNT nổ khi chạm, lan 190 px, kéo theo chuỗi TNT khác, không ra tiền.
- Túi bí ẩn theo bảng 8.1: tiền 75%, thuốc nổ 10%, nước tăng lực 8%, +4 giây 5%, kho báu 2% (cỏ may mắn đổi thành 70/10/10/7/3).

`meadow-demo` chỉ dùng để thử cơ chế, không ghi thống kê, không tiêu đồ và không thay đổi tiến trình chiến dịch.

Mỗi màn sinh bố cục **xác định theo seed** (cùng seed → cùng bố cục; seed ghi trong cấu hình chính là seed dùng) và được kiểm định: mọi vật nằm trong tầm với, không chồng nhau, tổng giá trị ≥ 1,8× chỉ tiêu, và **vàng/ngọc ngắm thẳng được phải ≥ chỉ tiêu** — không cần thuốc nổ vẫn qua được màn. Vật bị che là một phần của bố cục: dùng thuốc nổ hoặc chuỗi TNT để mở đường.

## Kiến trúc

```
src/
  campaign/      rules.ts (luật thuần) · Campaign.ts (giao dịch và phục hồi lượt)
  config/        shop.ts (giá, giới hạn) · tuning.ts (hằng số cảm giác) · items.ts (38 loại vật) · levels.ts (màn)
  modes/         solo.ts (bốn chế độ đơn) · versus.ts (hai càng) · records.ts (lượt ngày, điểm và thành tựu)
  profile/       catalog.ts (thống kê, mở khóa) · discovery.ts (ghi nhận từng vật) · transfer.ts (xuất, xem trước, nhập)
  gameplay/      thuần TypeScript, không PixiJS, không DOM
                 rng.ts · geometry.ts · generate.ts (sinh + kiểm định màn) · level.ts (LevelSim)
  core/          Game.ts (vòng lặp, scene, overlay, màn che) · Scene · Overlay · router
                 assets.ts (manifest, raster SVG theo DPR) · audio.ts · input.ts · settings.ts
                 i18n.ts · quality.ts · tasks.ts · events.ts · debug.ts
  presentation/  GameScene · WorldBackground (6 lớp) · RigView (tời/càng) · MinerView (cảm xúc)
                 ItemLayer · Effects · Hud
  scenes/        MenuScene · WorldSelect · LevelSelect · ShopScene · hộp thoại và tổng kết
  ui/            Button · ProgressBar/Slider · text · sprites
  locales/       vi.ts · en.ts (khóa kiểu an toàn, Anh phải đủ khóa Việt)
tests/unit/      Vitest: hình học, RNG, LevelSim, sinh màn, bot người chơi, lưu, i18n, hợp đồng manifest
tests/e2e/       Playwright: truy cập thường, 4K, letterbox, phím, chuột, cảm ứng, xoay
scripts/         snap.mjs (tuần tra ảnh) · shots.mjs (ảnh cho README)
public/assets/   GÓI BÀN GIAO hình + âm thanh (xem ASSETS.md) — không sửa, không ghi đè
```

Nguyên tắc chính:

- **Mô phỏng bước cố định 1/60 s**, tách khỏi render; render nội suy giữa hai bước. Cả game và bot đều chạy đúng 132 bước mở đầu trước khi tính giờ, kể cả khi một khung hình gộp nhiều bước. Bài Chrome 8-7 phát lại chuỗi thả 3, 64, 234, 313 trên cảnh thật với một hoặc năm bước mỗi khung hình.
- **Không gian thiết kế 1920×1080**, đặt vừa (letterbox) vào mọi cửa sổ. Canvas có backing store theo thiết bị: 3840×2160 trên màn 4K.
- **SVG raster đúng kích thước cần dùng** theo `pixelRatio = độ phân giải render × tỉ lệ phóng` (giới hạn theo tầng chất lượng), rồi cắt theo biên hình. Không phóng texture 1× lên 4K.
- **Ba tầng chất lượng** cao/vừa/thấp: giới hạn pixel 3/1,5/1, tỉ lệ hạt, parallax, glow, rung màn. Tự chọn: điện thoại → vừa, máy ít RAM → thấp. Đổi chất lượng ở menu sẽ nạp lại hình ảnh. Trong màn chơi, độ phân giải canvas và hiệu ứng đổi ngay khi bấm, còn tài nguyên hình ảnh được raster lại ở lần chuyển màn kế tiếp để giữ nguyên lượt kéo.
- **Lưu v2** vẫn dùng `dao-vang.save.v1` và `.backup`. Đọc v1 giữ lại thành tích, hướng dẫn, cài đặt và thống kê, coi kỷ lục màn đã thắng là đã trả, không cộng tiền hồi tố. Gộp bộ đếm theo chênh lệch và giữ kỷ lục cao nhất, không gộp số dư bằng phép cộng. Web Locks tuần tự hóa ghi; giao dịch đọc lại dữ liệu trước khi kiểm tra. Mã thao tác theo phiên bản giao dịch và mã lượt đang mở ngăn ghi trùng. `sessionStorage` giữ tình trạng lượt riêng mỗi tab để phục hồi sau tải lại, không phải tính năng tiếp tục giữa màn.
- **Âm thanh** Web Audio: biến thể theo sự kiện không lặp lại ngay, vòng tời ghép mẫu chính xác, mở khoá sau thao tác đầu tiên, nhạc nhỏ lại khi tạm dừng.
- **Chỉ đối tượng opt-in mới nhận sự kiện pointer** (lớp bắt chạm, nút, thanh kéo). Stage không bật tương tác: Pixi v8 kế thừa chế độ từ cha, để stage static sẽ khiến cả nền và vật phẩm nuốt mất cú chạm.
- **Ngoại lệ trong khung hình không được giết vòng lặp**: Pixi chỉ đặt lịch khung kế tiếp sau khi callback trả về, nên `Game.frame` bắt lỗi, báo một lần và chạy tiếp.

Thêm màn chơi: thêm một `LevelPreset` vào `src/config/levels.ts` (thời gian, chỉ tiêu, seed, số lượng từng loại) — bố cục được sinh và kiểm định tự động; hình và nhạc lấy theo thế giới trong manifest.

## Kiểm thử và giới hạn

- `npm run check`: kiểu TypeScript, Vitest và build production. `npm run e2e`: kiểm thử Chrome trên QA, gồm các tình huống nền và các luồng chiến dịch. `npm run smoke:public`: kiểm riêng bản public. `npm run e2e -- campaign.spec.ts desert.spec.ts ice.spec.ts jungle.spec.ts ocean.spec.ts volcano.spec.ts temple.spec.ts space.spec.ts` chạy riêng các luồng mới. Chụp lại ảnh README từ bản build bằng `CAMPAIGN_SHOTS=1 npm run e2e -- campaign.spec.ts desert.spec.ts ice.spec.ts jungle.spec.ts ocean.spec.ts volcano.spec.ts temple.spec.ts space.spec.ts` (Git Bash). Ảnh không dùng làm nền game.
- `npm test -- tests/unit/save-v2.test.ts -t "campaign progress across reloads"` kiểm tra lưu tiến trình. Từ bản lưu trống đến 4-7, bot dùng seed hành vi 1, không mua đồ, ghi kết quả vào bộ lưu thử và tạo lại dịch vụ sau từng màn. Ba bài tiếp theo chơi liên tiếp 35, 42 và 49 màn, tăng seed sau mỗi lần thua và kiểm tra số dư, số mạng qua từng lượt. Hai bài chơi đủ 56 màn từ đầu: seed hành vi 1 mua một bùa và hồi sinh khi hết mạng, seed 2 không cần mua đồ. Các bài riêng khởi tạo bản lưu đủ 28, 35, 42 hoặc 49 chiến thắng, kiểm tra thế giới kế tiếp và chơi lại màn cuối để xác minh ví không nhận tiền trùng. Bài kiểm tra 168 sao chọn một chuỗi bấm đạt ba sao cho mỗi màn, sau đó phát lại cả 56 chuỗi trên cùng bản lưu. Ví không tăng lần hai dù nhật ký chỉ giữ 48 mã giao dịch gần nhất. Đây là các bài thử mô phỏng và lưu dữ liệu, không phải một lượt chơi qua giao diện.
- Các bài chiến dịch trên Chrome dùng nút trên canvas, chuột, chạm và phím. Một số bài tự ngắm và rút ngắn phần chờ hết giờ bằng `?debug=1`, hoặc nạp trước bản lưu để vào mạng cuối hay màn cuối. Bài 8-7 nạp sẵn 55 chiến thắng, tự ngắm và gửi phím thả, không sửa điểm hay đồng hồ. Bài 168 sao dùng bản lưu đã đạt đủ sao để kiểm tra giao diện tiếng Anh. Kiểm tra nguồn âm Web Audio đang phát, lỗi console/HTTP, vùng bấm và canvas ở 720p, 1080p, 3840×2160, điện thoại ngang mô phỏng. Đây không phải thử nghe trực tiếp hay thử rung trên thiết bị thật.
- `npm run balance`: mỗi màn có 4 nhóm × 250 chuỗi bấm khác nhau trong từng nhóm. Tám báo cáo ở đầu trang có đủ 224 nhóm. Bot có ngắm, không mua đồ đạt ba sao ít nhất một lần ở từng màn. Đây là kết quả mô phỏng, không phải khảo sát người chơi.
- Lưu cục bộ theo trình duyệt, không có máy chủ đồng bộ. Bản dự phòng là lần ghi tốt trước đó nên có thể thiếu giao dịch cuối nếu bản chính hỏng. Nếu trình duyệt bị đóng cưỡng bức và mất cả dữ liệu phiên, không bảo đảm phục hồi đồ đang mang. Co giãn giữa chừng không raster lại toàn bộ hình đến khi chuyển màn. Cần người chơi rà mỹ thuật, bản dịch, nghe âm thanh, thử rung Android và máy 4K thật.

### Kiểm tra hồ sơ và chuyển thiết bị

- `npm test -- tests/unit/collection.test.ts tests/unit/transfer.test.ts tests/unit/catalog.test.ts tests/unit/costume.test.ts`: kiểm tra ghi nhận, giới hạn ví, bộ đếm cũ, tệp sai, quyền ghi và trang phục. Bài `transfers all 38 discoveries` phát lại thao tác bot được chọn trước để lấy ba sao từng màn, xuất sau mỗi thế giới rồi nhập vào bộ nhớ trống. Sau 8 lần chuyển vẫn có 56 màn, 168 sao và đủ 38 loại. Đây không phải chơi trên 8 máy thật.
- `npm run e2e -- profile.spec.ts`: kiểm tra các ô sưu tập, mặc trang phục ở 4K, cảm ứng mô phỏng, xuất/nhập qua bộ chọn tệp, chặn dữ liệu lỗi hoặc thay đổi từ tab khác, xử lý phiên bị gián đoạn. Tiền tố `CAMPAIGN_SHOTS=1` trong Git Bash để chụp lại ảnh.
- Dữ liệu chính vẫn dùng phiên bản 2. `dao-vang.profile.v1` bảo vệ phần hồ sơ khi tab phiên bản cũ bỏ mất trường mới. Sau nhập, `dao-vang.save.v1.imported` giữ bản đang sử dụng và `.before-import` giữ bản ngay trước lần nhập gần nhất. Các khóa cùng nằm trong trình duyệt, không thay thế sao lưu ra tệp. Nếu bộ nhớ hết chỗ, hãy giữ nguyên dữ liệu trang và giải phóng dung lượng trước khi thử lại.

### Kiểm tra Thử Thách Ngày

`npm run daily` chạy từ đầu 2026 đến hết 2035 theo ngày Việt Nam. Bot chỉ nhắm vàng và ngọc, kiểm tra hướng càng mỗi 4 bước, thử lại với chu kỳ 2 rồi 1 bước nếu cần. Không thay đổi điểm, đồng hồ hay vị trí vật. Cả 3.652 ngày có seed khác nhau, 3.642 ngày thắng ở lượt đầu, 10 ngày ở lượt thứ hai. Đây là kiểm tra khả năng vượt màn bằng mô phỏng chính xác, không phải ước tính tỷ lệ người chơi thật.

### Kết quả mô phỏng toàn chiến dịch

| Cách chơi | Số lượt | Thắng | Đạt 3 sao |
|---|---:|---:|---:|
| Ngẫu nhiên, không đồ | 14.000 | 4.209 | 48 |
| Ngẫu nhiên, tăng lực + đồng hồ | 14.000 | 9.098 | 448 |
| Có ngắm, không đồ | 14.000 | 12.703 | 1.866 |
| Có ngắm, tăng lực + đồng hồ | 14.000 | 13.905 | 8.759 |

Đây là các lượt chơi riêng lẻ. Lệnh `npm run journeys` đo riêng 500 hành trình, mỗi hành trình bắt đầu với 100$ và 5 mạng, không hồi sinh. Bot có ngắm dùng seed ban đầu 1–250, giữ seed khi thắng, tăng một sau mỗi lần thua. Khi không mua đồ, **108/250** hành trình hoàn thành, trung vị 53 màn và 89 sao. Khi mua tăng lực + đồng hồ trước mỗi lượt đủ tiền, **250/250** hoàn thành, trung vị 144 sao. Phép đo dùng luật mua và quyết toán của game, không chạy qua giao diện hay mô phỏng sai sót mua hàng. Cần chơi thử để đánh giá liệu cặp hỗ trợ 400$ có lấn át các món khác hay không.

### Tỷ lệ thắng ở màn cuối mỗi thế giới

| Màn | Ngẫu nhiên, không đồ | Có ngắm, không đồ | Có ngắm, tăng lực + đồng hồ |
|---|---:|---:|---:|
| 1-7 | 31,6% | 94,0% | 96,8% |
| 2-7 | 13,6% | 88,0% | 97,6% |
| 3-7 | 8,0% | 88,4% | 99,2% |
| 4-7 | 7,6% | 85,2% | 99,2% |
| 5-7 | 9,6% | 69,2% | 99,2% |
| 6-7 | 3,2% | 68,4% | 89,2% |
| 7-7 | 6,0% | 62,4% | 99,2% |
| 8-7 | 4,4% | 72,4% | 98,0% |

## Phạm vi

Có **56/56 màn chính thức**, đại kết thúc, sáu chế độ tính cả Kinh Điển, 20 thành tựu và bảng xếp hạng cục bộ. Hồ sơ gồm bộ sưu tập 38 loại vật, 9 ngoại hình và xuất/nhập tệp JSON. Không có chế độ đấu trực tuyến. Bản production hỗ trợ cài PWA và tải trọn bộ ngoại tuyến trên trình duyệt tương thích; xem [hướng dẫn PWA](#cài-đặt-và-chơi-ngoại-tuyến).

`npm run e2e -- modes.spec.ts` kiểm tra riêng các chế độ, bao gồm hai tiếp xúc đồng thời trên thiết bị mô phỏng, thử thách ngày giữa hai tab và bản lưu đã hết mạng. Bài kiểm tra dùng dữ liệu thiết lập sẵn, tự ngắm hoặc rút ngắn thời gian chờ ở một số bước; không thay thế thử nghiệm trên máy thật. `CAMPAIGN_SHOTS=1 npm run e2e -- modes.spec.ts` chụp ảnh minh họa (Git Bash).

## Gói tài nguyên

`public/assets/` (353 tài nguyên và manifest) và `previews/`, `tools/` do khâu sản xuất tài nguyên tạo ra, mô tả trong [ASSETS.md](ASSETS.md). Quy ước: **giữ nguyên cây thư mục**, nạp qua `assets/manifest.json` (đường dẫn tương đối với thư mục chứa manifest), không thay bằng emoji hay hình khối tạm, không ghi đè khi khởi tạo. `tools/` và `previews/` không được đóng gói vào game.

## English summary

Gold-miner arcade game for the browser built with TypeScript, PixiJS v8 and Vite (landscape 16:9, vector art rasterised per device, 4K-ready). Press M for six modes: Classic, local two-player Versus, Time Attack, Puzzle, Daily Challenge (three attempts per Vietnam day) and Zen. Includes 20 achievements and on-device records. Press F for the miner profile, 38 collectible types, nine cosmetic outfits and local JSON save transfer. Import replaces current progress after confirmation; it does not add balances or refund Daily attempts. The campaign spans 56 levels across Meadow, Desert, Ice Cave, Deep Jungle, Ocean Floor, Volcano, Ancient Temple and Outer Space. The grand finale tracks up to 168 stars and the sum of level records separately from the wallet. Includes sixteen shop items, lives, versioned local saves, Vietnamese/English UI, unit tests, Playwright checks on a dedicated QA build and a separate smoke test on the public build. Use HTTPS or localhost with Web Locks. Run `npm ci && npm run dev`; `?debug=1` enables diagnostics in dev and QA only. Art and audio come from the hand-off pack in `public/assets/` (see `ASSETS.md`) and must not be modified or replaced.
