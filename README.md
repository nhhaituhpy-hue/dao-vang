# Đào Vàng · Kho Báu Đại Địa

Game đào vàng cổ điển chơi trên trình duyệt: **TypeScript · PixiJS v8 · Vite**. Màn hình ngang 16:9, chạm hoặc bàn phím, đồ họa vector cartoon raster theo độ phân giải thật của màn hình (sắc nét ở 4K), âm thanh gốc.

**Giai đoạn 2 — Đồng Xanh**: 7 màn chính thức, 16 món cửa hàng, ví, kho, mạng sống và lưu chiến dịch. Chọn **Chiến dịch → Đồng Xanh → màn → Chơi** hoặc ghé cửa hàng. Sau khi thắng, chọn màn tiếp theo để chơi ngay, hoặc mua đồ trước. Nút **Chơi** trên menu vẫn vào nhanh 1-1. Xem [yêu cầu PR #2](docs/PR-2.md) và [báo cáo 7.000 lượt mô phỏng](docs/BALANCE.md).

| Menu | Chọn thế giới |
|---|---|
| ![Menu chiến dịch](docs/media/campaign-menu.jpg) | ![Tám thế giới](docs/media/worlds.jpg) |
| Chọn màn | Kết quả và tiền về ví |
| ![Đồng Xanh](docs/media/levels.jpg) | ![Kết quả](docs/media/campaign-result.jpg) |
| Cửa hàng | Tồn kho sau mua |
| ![Trang 1](docs/media/shop.jpg) | ![Trang 2](docs/media/shop-bag.jpg) |
| Hết mạng | Tổng kết thế giới |
| ![Hồi sinh](docs/media/gameover.jpg) | ![Tổng kết](docs/media/complete.jpg) |

## Chạy và chơi

```bash
npm ci
npm run dev        # http://localhost:5173
```

Dùng Node.js 24 và trình duyệt hiện đại. Mở qua **localhost hoặc HTTPS**: chiến dịch cần Web Locks, localStorage và sessionStorage. HTTP qua địa chỉ IP mạng LAN có thể không cấp Web Locks. Khi không thể ghi an toàn, game từ chối giao dịch thay vì báo mua thành công.

Điều khiển:

| Thao tác | Cảm ứng / chuột | Bàn phím |
|---|---|---|
| Chiến dịch | Nút Chiến dịch ở menu | `C` |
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
npm run balance    # 7 màn × 4 nhóm × 250 lượt
npm run check      # typecheck + unit + build
npm run build      # typecheck rồi đóng gói vào dist/
npm run preview    # xem bản build ở http://localhost:4173
```

`npm run e2e` tự build và mở `vite preview`; cần Chrome cài sẵn (kênh `chrome` của Playwright).

**Công cụ chẩn đoán** chỉ bật khi thêm `?debug=1` vào địa chỉ (`http://localhost:5173/?debug=1`): lớp FPS ở góc dưới và `window.__game` với các hàm `start(levelId)`, `press()`, `dynamite()`, `setTime(s)`, `state()`, `setQuality(q)`. Lượt chơi bình thường không có các hàm này. `window.__dao` (luôn có, chỉ đọc) cho biết game đã tải và đang ở scene nào, dùng cho smoke test.

## Chiến dịch, ví và mạng

Các con số mới là **lựa chọn thiết kế của PR #2**, đặt tại `src/config/shop.ts`, `src/config/levels.ts` và `src/config/tuning.ts`. [Báo cáo từng màn](docs/BALANCE.md) ghi seed, thời gian và các mốc sao. Màn 1-2 giới thiệu đồ nghề, 1-3 nhiều đá, 1-4 có chuột, 1-5 có cụm TNT, 1-6 có ngọc và túi, 1-7 tổng hợp. Hoàn thành 1-7 để xem tổng kết; có thể mở lại từ màn chọn. Bảy thế giới còn lại chỉ hiện thẻ khóa.

- Ví ban đầu **100$**, mỗi lượt bắt đầu với tiền đào bằng 0. Đạt chỉ tiêu lần đầu nhận toàn bộ tiền đào; lần sau chỉ nhận phần vượt số đã thưởng của màn. Ví dụ 1.000 → 800 → 1.300 trả lần lượt 1.000, 0 và 300. Thua không thưởng, vẫn lưu kỷ lục. Mỗi lần qua màn mở khóa màn kế tiếp vĩnh viễn.
- **5 mạng**. Thua mất một mạng. Bỏ lượt, tải lại hoặc chơi lại giữa chừng sau khi thả càng mất một mạng; trước lần thả đầu thì không mất mạng. Rời màn kết quả không trừ lần nữa. Chuyển tab chỉ tạm dừng. Xoay dọc che hộp thoại chứ không đóng nó.
- Game Over: một bùa trả **3 mạng**, không cấp lại tiền, không khôi phục vật đã tiêu. Có thể mua bùa nếu ví đủ. **Hành trình mới** đặt lại 5 mạng, 100$ và túi trống, giữ màn đã mở, sao, kỷ lục, số đã thưởng, hướng dẫn, thống kê và cài đặt. Không thể dùng reset để nhận lại thưởng của màn cũ.

### Cửa hàng

![Trang bị trên HUD, đường ngắm và kính thấu thị](docs/media/gear.jpg)

Mỗi giá tính cho **một đơn vị**. Giới hạn là sức chứa theo món, gồm cả phần đang mang ở lượt khác. Các món ghi “cả màn” tự kích hoạt và tiêu ngay khi bắt đầu màn tiếp theo, không nhân chồng cùng loại. Món chủ động tiêu từng lần; phần chưa dùng trả lại khi kết thúc hoặc bỏ lượt. Ưu tiên dùng thuốc nổ miễn phí trước, không chuyển quà nhặt trong mỏ sang kho.

| Món | Giá / tối đa | Hiệu lực |
|---|---:|---|
| Thuốc nổ | 60$ / 5 | D khi kẹp hoặc kéo: bỏ đúng món đầu, giữ món thứ hai nếu có, không nổ lan. |
| Cỏ may mắn | 180$ / 1 | Cả màn, chuyển sang bảng túi may mắn. |
| Nước rửa kim cương | 220$ / 1 | Cả màn, kim cương ×1,5. |
| Nước tăng lực | 200$ / 1 | Cả màn, sức kéo ×1,5 trong giới hạn tốc độ. |
| Sách vàng | 260$ / 1 | Cả màn, vàng ×1,25; làm tròn từng món. |
| Sách đá | 150$ / 1 | Cả màn, giá đá ×3. |
| Bom khai mỏ | 280$ / 3 | B khi thả/kẹp/kéo, nổ sau 0,6 giây tại chỗ thả. Phá đá, xương, kích TNT trong vùng 240 px cộng 60% bán kính vật. TNT vẫn có thể phá vàng. |
| Nam châm | 240$ / 3 | M lúc đung đưa; lượt thả kế tiếp hút vàng/ngọc trong 150 px với tốc độ 520 px/s. |
| Đồng hồ cát | 200$ / 2 | H cộng 10 giây/lần, kể cả lúc kéo quá giờ. |
| Kính thấu thị | 160$ / 1 | Cả màn, hiện giá vàng/ngọc và phần thưởng đã bốc cố định cho từng túi. |
| Móc đôi | 650$ / 1 | Cả màn, đi tiếp tối đa 145 px sau cú kẹp đầu; gặp TNT vẫn nổ. Cộng trọng lượng và tiền, chỉ tính combo một lần; túi không tiền ngắt combo. |
| Dầu bôi trơn | 180$ / 1 | Cả màn, thả, thu rỗng và chuẩn bị lại nhanh ×1,35; không đổi lực kéo có tải. |
| Khiên chống nổ | 230$ / 1 | Bảo vệ vật xung quanh khỏi một chuỗi TNT trong màn, không cứu món đang kẹp. |
| Thuốc làm chậm | 140$ / 3 | S giảm một nửa nhịp đung đưa trong 8 giây, cộng dồn tối đa 12 giây, không làm chậm đồng hồ. |
| Máy dò | 120$ / 1 | Cả màn, chỉ đường ngắm và vật đầu tiên theo vị trí hiện tại; chuột và vật bị hút có thể di chuyển. |
| Bùa hồi sinh | 500$ / 2 | Giữ trong túi tới khi chọn tiếp tục ở Game Over, mỗi lần tiêu một bùa. |

Giá 60$ cho phép thử thuốc nổ ngay. Cặp tăng lực + đồng hồ giá 400$ mua được sau lần qua 1-1 tối thiểu; móc đôi 650$ là lựa chọn thay vì mua nhiều món rẻ. Không bắt buộc mua vật phẩm để qua màn.

## Màn đầu và màn thử

| | `meadow-1` (chơi được từ menu) | `meadow-demo` (ẩn, chỉ qua `?debug=1`) |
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
  config/        shop.ts (giá, giới hạn) · tuning.ts (hằng số cảm giác) · items.ts (13 loại vật) · levels.ts (màn)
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

- **Mô phỏng bước cố định 1/60 s**, tách khỏi render; render nội suy giữa hai bước. Tốc độ game không phụ thuộc FPS, và toàn bộ luật chơi chạy được trong bài kiểm tra đơn vị.
- **Không gian thiết kế 1920×1080**, đặt vừa (letterbox) vào mọi cửa sổ. Canvas có backing store theo thiết bị: 3840×2160 trên màn 4K.
- **SVG raster đúng kích thước cần dùng** theo `pixelRatio = độ phân giải render × tỉ lệ phóng` (giới hạn theo tầng chất lượng), rồi cắt theo biên hình. Không phóng texture 1× lên 4K.
- **Ba tầng chất lượng** cao/vừa/thấp: giới hạn pixel 3/1,5/1, tỉ lệ hạt, parallax, glow, rung màn. Tự chọn: điện thoại → vừa, máy ít RAM → thấp. Đổi chất lượng ở menu sẽ nạp lại hình ảnh. Trong màn chơi, độ phân giải canvas và hiệu ứng đổi ngay khi bấm, còn tài nguyên hình ảnh được raster lại ở lần chuyển màn kế tiếp để giữ nguyên lượt kéo.
- **Lưu v2** vẫn dùng `dao-vang.save.v1` và `.backup`. Đọc v1 giữ lại thành tích, hướng dẫn, cài đặt và thống kê, coi kỷ lục màn đã thắng là đã trả, không cộng tiền hồi tố. Gộp bộ đếm theo chênh lệch và giữ kỷ lục cao nhất, không gộp số dư bằng phép cộng. Web Locks tuần tự hóa ghi; giao dịch đọc lại dữ liệu trước khi kiểm tra. Mã thao tác theo phiên bản giao dịch và mã lượt đang mở ngăn ghi trùng. `sessionStorage` giữ tình trạng lượt riêng mỗi tab để phục hồi sau tải lại, không phải tính năng tiếp tục giữa màn.
- **Âm thanh** Web Audio: biến thể theo sự kiện không lặp lại ngay, vòng tời ghép mẫu chính xác, mở khoá sau thao tác đầu tiên, nhạc nhỏ lại khi tạm dừng.
- **Chỉ đối tượng opt-in mới nhận sự kiện pointer** (lớp bắt chạm, nút, thanh kéo). Stage không bật tương tác: Pixi v8 kế thừa chế độ từ cha, để stage static sẽ khiến cả nền và vật phẩm nuốt mất cú chạm.
- **Ngoại lệ trong khung hình không được giết vòng lặp**: Pixi chỉ đặt lịch khung kế tiếp sau khi callback trả về, nên `Game.frame` bắt lỗi, báo một lần và chạy tiếp.

Thêm màn chơi: thêm một `LevelPreset` vào `src/config/levels.ts` (thời gian, chỉ tiêu, seed, số lượng từng loại) — bố cục được sinh và kiểm định tự động; hình và nhạc lấy theo thế giới trong manifest.

## Kiểm thử và giới hạn

- `npm run check`: kiểu TypeScript, Vitest và build production. `npm run e2e`: toàn bộ kiểm thử Chrome, gồm 15 tình huống nền và các luồng chiến dịch. `npm run e2e -- campaign.spec.ts` chạy riêng các luồng mới. Chụp lại ảnh README từ bản build bằng `CAMPAIGN_SHOTS=1 npm run e2e -- campaign.spec.ts` (Git Bash). Ảnh không dùng làm nền game.
- Các bài chiến dịch dùng nút trên canvas, chuột, chạm và phím. Test tự ngắm và rút ngắn phần chờ hết giờ bằng `?debug=1`; một số bài nạp dữ liệu thiết lập trước để vào mạng cuối hoặc 1-7. Kiểm tra nguồn âm Web Audio đang phát, lỗi console/HTTP, vùng bấm và canvas ở 720p, 1080p, 3840×2160, điện thoại ngang mô phỏng. Đây không phải thử nghe trực tiếp hay thử rung trên thiết bị thật.
- `npm run balance`: trong 250 lượt 1-7 mỗi nhóm, không đồ bấm ngẫu nhiên thắng 31,6%, có ngắm thắng 94%; có ngắm và mua cặp hỗ trợ thắng 96,8%. Xem [đủ 28 nhóm và phương pháp](docs/BALANCE.md). Đây là mô phỏng, không phải khảo sát người chơi.
- Lưu cục bộ theo trình duyệt, không có máy chủ đồng bộ. Bản dự phòng là lần ghi tốt trước đó nên có thể thiếu giao dịch cuối nếu bản chính hỏng. Nếu trình duyệt bị đóng cưỡng bức và mất cả dữ liệu phiên, không bảo đảm phục hồi đồ đang mang. Co giãn giữa chừng không raster lại toàn bộ hình đến khi chuyển màn. Cần người chơi rà mỹ thuật, bản dịch, nghe âm thanh, thử rung Android và máy 4K thật.

## Phạm vi

Đã triển khai 7/56 màn chính thức. Chưa triển khai 49 màn ở 7 thế giới còn lại, 6 chế độ bổ sung, thành tựu hoặc bảng xếp hạng. Kho hình và âm thanh dành cho các phần đó vẫn giữ nguyên.

## Gói tài nguyên

`public/assets/` (353 tài nguyên và manifest) và `previews/`, `tools/` do khâu sản xuất tài nguyên tạo ra, mô tả trong [ASSETS.md](ASSETS.md). Quy ước: **giữ nguyên cây thư mục**, nạp qua `assets/manifest.json` (đường dẫn tương đối với thư mục chứa manifest), không thay bằng emoji hay hình khối tạm, không ghi đè khi khởi tạo. `tools/` và `previews/` không được đóng gói vào game.

## English summary

Gold-miner arcade game for the browser built with TypeScript, PixiJS v8 and Vite (landscape 16:9, vector art rasterised per device, 4K-ready). This branch delivers the seven-level Meadow campaign, sixteen shop items, lives, versioned local saves, Vietnamese/English UI, unit tests and Playwright checks against the production build. Use HTTPS or localhost with Web Locks. Run `npm ci && npm run dev`; add `?debug=1` for diagnostics. Art and audio come from the hand-off pack in `public/assets/` (see `ASSETS.md`) and must not be modified or replaced.
