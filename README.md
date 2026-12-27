# Đào Vàng · Kho Báu Đại Địa

Game đào vàng cổ điển chơi trên trình duyệt: **TypeScript · PixiJS v8 · Vite**. Màn hình ngang 16:9, chạm hoặc bàn phím, đồ họa vector cartoon raster theo độ phân giải thật của màn hình (sắc nét ở 4K), âm thanh gốc.

Trạng thái: **màn chơi mẫu hoàn chỉnh** (vertical slice) theo kế hoạch V2.0 — đủ vòng lặp *thả càng → kéo → thu tiền → kết quả*, kèm menu, tạm dừng, cài đặt, lưu tiến trình. Phần còn lại của chiến dịch (56 màn, 6 chế độ, cửa hàng, thành tựu) chưa làm, xem [Phạm vi](#phạm-vi).

| | |
|---|---|
| Menu | Cài đặt |
| ![Menu](docs/media/menu.jpg) | ![Cài đặt](docs/media/settings.jpg) |
| Kéo vàng lớn | Thu hoạch |
| ![Kéo vàng lớn](docs/media/pull-heavy.jpg) | ![Thu hoạch](docs/media/collect.jpg) |
| Dùng thuốc nổ | Kết quả màn |
| ![Thuốc nổ](docs/media/dynamite.jpg) | ![Kết quả](docs/media/result.jpg) |
| Bẫy TNT ở màn demo | Màn hình dọc |
| ![TNT](docs/media/tnt.jpg) | ![Xoay ngang](docs/media/rotate.jpg) |

## Chạy và chơi

```bash
npm install
npm run dev        # http://localhost:5173
```

Điều khiển:

| Thao tác | Cảm ứng / chuột | Bàn phím |
|---|---|---|
| Thả càng | chạm bất kỳ đâu trên màn chơi | `Space` hoặc `↓` |
| Dùng thuốc nổ (khi đang kéo) | nút thuốc nổ góc trái dưới | `D` hoặc `A` |
| Tạm dừng / trở lại | nút tạm dừng góc phải trên | `Esc` hoặc `P` |
| Xác nhận (chơi, chơi lại) | nút tương ứng | `Enter` |

Ở menu, `Esc` mở cài đặt. Màn hình dọc chỉ hiện hướng dẫn xoay ngang. Quay lại ngang sẽ khôi phục hộp thoại đang mở (kể cả kết quả); nếu đang chơi thì game chờ người chơi bấm Tiếp tục.

Các lệnh khác:

```bash
npm test           # bài kiểm tra đơn vị (Vitest)
npm run e2e        # kiểm thử đầu-cuối trên bản build (Playwright + Chrome)
npm run check      # typecheck + unit + build
npm run build      # typecheck rồi đóng gói vào dist/
npm run preview    # xem bản build ở http://localhost:4173
```

`npm run e2e` tự build và mở `vite preview`; cần Chrome cài sẵn (kênh `chrome` của Playwright).

**Công cụ chẩn đoán** chỉ bật khi thêm `?debug=1` vào địa chỉ (`http://localhost:5173/?debug=1`): lớp FPS ở góc dưới và `window.__game` với các hàm `start(levelId)`, `press()`, `dynamite()`, `setTime(s)`, `state()`, `setQuality(q)`. Lượt chơi bình thường không có các hàm này. `window.__dao` (luôn có, chỉ đọc) cho biết game đã tải và đang ở scene nào, dùng cho smoke test.

## Màn chơi mẫu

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
- Buff cửa hàng (cỏ may mắn, nước rửa kim cương, sách vàng, sách đá, nước tăng lực) đã có trong mô phỏng và được kiểm thử, nhưng **chưa có giao diện mua**.

Mỗi màn sinh bố cục **xác định theo seed** (cùng seed → cùng bố cục; seed ghi trong cấu hình chính là seed dùng) và được kiểm định: mọi vật nằm trong tầm với, không chồng nhau, tổng giá trị ≥ 1,8× chỉ tiêu, và **vàng/ngọc ngắm thẳng được phải ≥ chỉ tiêu** — không cần thuốc nổ vẫn qua được màn. Vật bị che là một phần của bố cục: dùng thuốc nổ hoặc chuỗi TNT để mở đường.

## Kiến trúc

```
src/
  config/        tuning.ts (hằng số cảm giác) · items.ts (13 loại vật) · levels.ts (màn)
  gameplay/      thuần TypeScript, không PixiJS, không DOM
                 rng.ts · geometry.ts · generate.ts (sinh + kiểm định màn) · level.ts (LevelSim)
  core/          Game.ts (vòng lặp, scene, overlay, màn che) · Scene · Overlay · router
                 assets.ts (manifest, raster SVG theo DPR) · audio.ts · input.ts · settings.ts
                 i18n.ts · quality.ts · tasks.ts · events.ts · debug.ts
  presentation/  GameScene · WorldBackground (6 lớp) · RigView (tời/càng) · MinerView (cảm xúc)
                 ItemLayer · Effects · Hud
  scenes/        MenuScene · PauseOverlay · ResultOverlay · SettingsOverlay · RotateHint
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
- **Lưu có phiên bản** trong `localStorage` kèm bản dự phòng. Khi nhiều tab cùng mở, game gộp phần tăng của các bộ đếm và giữ kỷ lục cao nhất. Trình duyệt hỗ trợ Web Locks sẽ xếp hàng các lần ghi; ở trình duyệt không có Web Locks, hai lần ghi đúng cùng lúc vẫn có thể xung đột. Nếu cùng sửa một tùy chọn, lần ghi cuối được giữ.
- **Âm thanh** Web Audio: biến thể theo sự kiện không lặp lại ngay, vòng tời ghép mẫu chính xác, mở khoá sau thao tác đầu tiên, nhạc nhỏ lại khi tạm dừng.
- **Chỉ đối tượng opt-in mới nhận sự kiện pointer** (lớp bắt chạm, nút, thanh kéo). Stage không bật tương tác: Pixi v8 kế thừa chế độ từ cha, để stage static sẽ khiến cả nền và vật phẩm nuốt mất cú chạm.
- **Ngoại lệ trong khung hình không được giết vòng lặp**: Pixi chỉ đặt lịch khung kế tiếp sau khi callback trả về, nên `Game.frame` bắt lỗi, báo một lần và chạy tiếp.

Thêm màn chơi: thêm một `LevelPreset` vào `src/config/levels.ts` (thời gian, chỉ tiêu, seed, số lượng từng loại) — bố cục được sinh và kiểm định tự động; hình và nhạc lấy theo thế giới trong manifest.

## Kiểm thử

- `npm test` — mô phỏng vật lý, điểm và combo, tách thuốc nổ khỏi TNT, thưởng thời gian sau còi, kiểm định đường ngắm chỉ tính vàng/ngọc, kiểm thử lưu và phục hồi, âm thanh, từ điển, hợp đồng với manifest.
- `npm run e2e` — kiểm thử bản build trên Chrome: canvas 3840×2160, đổi đồ họa qua giao diện, chuột, phím, cảm ứng mô phỏng, tiếng tời thường/nặng, mở dọc và xoay ở bảng thắng/thua, bảo toàn lượt kéo khi đổi đồ họa, lưu giữa hai tab, chế độ debug, màn demo ẩn.

**Đo độ khó:** `npx vitest run tests/unit/bot.test.ts` mô phỏng 1.000 lượt không ngắm trên bố cục `meadow-1`, không dùng thuốc nổ. Mỗi nhóm 500 lượt chờ ngẫu nhiên 0,3–2 giây hoặc 1–4 giây khi càng sẵn sàng. Với ngưỡng mới: 180 lượt 1 sao, 674 lượt 2 sao, 146 lượt 3 sao (14,6%, trước đây 99,3%). Mọi lượt đều qua màn hướng dẫn; bot có ngắm vẫn đạt 3 sao. Đây là mô phỏng, không phải kết quả khảo sát người chơi.

Giới hạn đã biết: co giãn cửa sổ giữa chừng không tự raster lại toàn bộ texture đang sử dụng. Hộp kết quả dùng chữ tĩnh, không đổi ngôn ngữ khi đang mở.

Chưa kiểm được bằng máy, cần người thử: nghe thật âm thanh (không nghe được trong trình duyệt đầu-cuối), rung trên máy Android, máy thật 4K.

## Phạm vi

Đã có: vòng lặp chơi hoàn chỉnh với cảm giác (hitstop, slow-motion với món ≥ 800$, rung màn theo lực, chữ nổi, xu bay về HUD, confetti); thợ mỏ 20 tư thế phản ứng theo sự kiện và thời gian còn lại; nền 6 lớp có parallax; HUD (tiền, chỉ tiêu, đồng hồ, tim, thuốc nổ); menu, tạm dừng, kết quả (sao, thống kê, kỷ lục mới), cài đặt (âm lượng, rung, giảm chuyển động, chất lượng, ngôn ngữ); lưu tiến trình; gợi ý lần đầu.

Chưa có (theo thứ tự kế hoạch V2.0): cửa hàng và dòng mua (buff chỉ có trong mô phỏng); ví và tính mạng chiến dịch (HUD đang hiện cố định 3 tim); 55 màn còn lại và 7 thế giới còn lại (nền và nhạc đã có sẵn trong gói tài nguyên); 6 chế độ chơi; thành tựu; leaderboard; bản dịch tiếng Anh có sẵn trong từ điển nhưng chưa rà soát.

## Gói tài nguyên

`public/assets/` (353 tài nguyên và manifest) và `previews/`, `tools/` do khâu sản xuất tài nguyên tạo ra, mô tả trong [ASSETS.md](ASSETS.md). Quy ước: **giữ nguyên cây thư mục**, nạp qua `assets/manifest.json` (đường dẫn tương đối với thư mục chứa manifest), không thay bằng emoji hay hình khối tạm, không ghi đè khi khởi tạo. `tools/` và `previews/` không được đóng gói vào game.

## English summary

Gold-miner arcade game for the browser built with TypeScript, PixiJS v8 and Vite (landscape 16:9, vector art rasterised per device, 4K-ready). This branch delivers one complete sample level with menu, pause, results, settings, versioned saves, Vietnamese/English UI, unit tests and Playwright end-to-end tests against the production build. Run `npm install && npm run dev`; add `?debug=1` for diagnostics. Art and audio come from the hand-off pack in `public/assets/` (see `ASSETS.md`) and must not be modified or replaced.
