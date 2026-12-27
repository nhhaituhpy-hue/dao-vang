# Đào Vàng V2.0 · Bàn giao hình và âm thanh

**Bắt đầu:** mở `previews/index.html` bằng trình duyệt để xem hình và nghe từng bản tại máy. Không cần web server, không dùng CDN. Ảnh có HUD và giá là mẫu ghép tĩnh; đừng dùng ảnh chụp làm nền game.

Phần dùng trong game là **`public/assets/`**. Giữ nguyên cây thư mục. `tools/` chỉ để sản xuất và kiểm tra tài nguyên; không chạy Python ở trình duyệt, không đóng gói `tools/`, `.zcode/` hay `previews/` vào game. Không có engine, gameplay, lưu game hay dự án Vite trong gói này.

## Giao kèo với bộ nạp tài nguyên

- Nạp `assets/manifest.json` theo base URL của trang (kể cả khi triển khai trong thư mục con). Mỗi `path` tương đối **với thư mục chứa manifest**, không phải thư mục gốc website. Ví dụ ID `items/diamond` → `svg/items/diamond.svg`, `music/ice` → `audio/music/ice.mp3`. Không thêm `public/` vào URL.
- `images` và `audio` là hai bảng tra cứu theo ID. `width`/`height` tính bằng đơn vị SVG hoặc pixel ảnh raster. `anchor` là cặp tỷ lệ 0–1 tính từ góc trên trái. `inkBoxPx` của vật phẩm là biên hình có alpha `[trái,trên,phải,dưới]` trong hệ tọa độ SVG, **không phải hitbox**. Tránh tính tia lấp lánh là va chạm.
- `worlds[]` chứa thứ tự các thế giới, ID thẻ xem trước, nhạc và các lớp. `sets` là nhóm lựa chọn hình. `clips` liệt kê frame theo thứ tự, FPS đề xuất và cờ lặp. `rig` chứa điểm quay và hướng đóng càng. `bytes` là dung lượng tệp gốc.
- SVG tự chứa, không cần font hay ảnh ngoài. Raster riêng từng tệp bằng bộ giải mã SVG của trình duyệt, không chèn cả kho vào một DOM vì ID gradient chỉ duy nhất trong từng tệp. Dùng kích thước đầu ra thực cần, không phóng texture đã raster ở 1× để tạo 4K.
- Khung ngang **1920×1080**, 4K là **3840×2160**. `world-cards/*.webp` 640×360 chỉ dùng cho chọn màn. Ở 4K một lớp RGBA toàn khung chiếm khoảng 31,6 MiB trước mipmap: gộp/thu gọn các lớp tĩnh khi có thể, giải phóng thế giới cũ. Không nạp toàn bộ kho ngay khi mở trang.

## Ghép cảnh và điều khiển hình

1. Đặt sáu SVG trong `worlds[].layers` ở `(0,0)` theo thứ tự **sky → horizon → landmarks → strata → geology → surface**. Mặt đất y=270, chi tiết trang trí mép có thể vượt qua đường này. Nếu làm parallax, chừa độ phủ hai cạnh.
2. Thợ mỏ trong `miner/`: 320×384, neo giữa hai chân. Ghép thử `miner/miner-aim` ở `(815,271)` rộng 216 và `rig/winch` ở `(960,275)` rộng 181. Mẫu tĩnh xem `previews/meadow-4k.png`. Với chuyển động, thay `winch` bằng `winch-base`, đặt `wheel` và `crank` đồng tâm tại `(160,96)` trong khung gốc 320×192. Không dùng bản tĩnh đồng thời với hai bánh rời.
3. `rig/rope` là lát 24×96, lặp theo trục Y trước khi xoay. Đầu càng `claw-open`, `claw-half`, `claw-closed` cùng khung 160×160, neo giữa trên. Để nội suy liên tục: trong khung này đặt neo của `claw-left` tại `(52,51)`, `claw-right` tại `(108,51)`, từ 0° tới −34° và +34° theo thứ tự, phủ `claw-cap` cuối. Đổi sang radian nếu API yêu cầu.
4. `sets.idleSkins` gồm mặc định và 8 trang phục đứng nghỉ. **Chỉ nhân vật mặc định có đủ 22 tư thế/biểu cảm.** Đây là keyframe rời, không phải rig xương hay phim hoàn chỉnh. Dùng `miner-blink`, `miner-throw`, `miner-pull`, `miner-strain`, `miner-happy`, `miner-angry`, `miner-nervous`, `miner-victory`, `miner-sad` theo sự kiện. `miner/shopkeeper` ghép trên `interiors/shop`.
5. `sets.gold` và `sets.rock` là biến thể hình dáng, không phải hạng giá. Scale riêng theo trọng lượng. `items/tnt` là bẫy dưới mỏ, `shop/dynamite` là món người chơi dùng. `clips.mole` và `clips.mole-gem` chạy sang phải; lật ngang khi đổi chiều. `fx/frost-shell` chồng trên vật bị đóng băng. `fx/lava-rise` căn trái trên và di chuyển theo Y. `fx/glow`, `sparkle`, `smoke`, `confetti` cho phép nhuộm màu. `clips.blast` phát một lần.
6. `ui/wordmark-vi` là chữ ĐÀO VÀNG vẽ bằng path. Nút, panel và bảng gỗ không chứa nhãn: đặt chữ Việt/Anh bằng font của game. `ui/progress-fill` nằm ở `(11,12)` trong `ui/progress-track` 400×56, dùng mask tiến trình. `badges/01` đến `14` theo thứ tự thành tựu trong V2; `15` đến `20` là hình dự phòng. Tên thật có hậu tố, tra manifest.

### Vật thể theo thế giới (ID trong `items/`)

| Thế giới | Bộ hình gợi ý |
|---|---|
| meadow | gold-01…05, rock-01…05, diamond, mystery-bag, bone, tnt, mole |
| desert | ancient-gold, dino-skull, fossil, sun-crystal |
| ice | ice-crystal, diamond, diamond-pink, opal |
| jungle | emerald, mushroom, lotus, mole-gem |
| ocean | pearl, sea-coin, sea-mine, chest |
| volcano | hot-gold, obsidian, ruby, diamond-black |
| temple | crown, idol, chest, spikes, bullion |
| space | star-shard, meteor, amethyst, diamond-black |

### Cửa hàng

`sets.shop` theo đúng thứ tự 16 món V2: thuốc nổ, cỏ may mắn, nước rửa kim cương, nước tăng lực, sách vàng, sách đá, bom khai mỏ, nam châm, đồng hồ cát, kính thấu thị, móc đôi, dầu bôi trơn, khiên chống nổ, thuốc làm chậm, máy dò, bùa hồi sinh. `sets.versus`: sương mù, dầu trơn, đá nặng, lò xo, khiên. Ảnh 128×128 là vector nên có thể raster lớn hơn. Giá, giới hạn mua và hiệu lực thuộc config game, không nằm trong tài nguyên.

## Âm thanh

- 11 MP3 nền stereo 48 kHz, 192 kbps: `menu`, `shop`, `versus` và tám ID thế giới. 65 WAV PCM16 stereo 48 kHz, 56 sự kiện SFX. Nhạc và hiệu ứng được tổng hợp riêng bằng công cụ cục bộ, không có bản ghi tải ngoài.
- `audio[*].event` nhóm các biến thể; chọn **một** hiệu ứng mỗi lần, luân phiên để tránh lặp. Ví dụ `claw.launch`, `claw.close`, `rock.hit`, `economy.coin`, `tnt.explode`. `winch.pull` và `winch.heavy` là hai lựa chọn thay nhau; tắt khi thu xong, nổ hoặc chuyển scene. Dùng `timer.tenSeconds` một lần khi đi qua ngưỡng.
- `loopStartSample` bao gồm mẫu đầu, `loopEndSample` không bao gồm mẫu cuối, đơn vị là frame PCM trên mỗi kênh ở 48 kHz. Đổi sang giây bằng cách chia cho `sampleRate`. MP3 có metadata bỏ phần trễ/mẫu đệm. Kiểm tra bộ giải mã trình duyệt trước khi lặp; tránh dùng sự kiện `ended` để khởi động lại vòng. Mở khóa âm thanh sau thao tác người dùng; tách âm lượng nhạc/SFX và chừa khoảng an toàn khi phát nhiều tiếng cùng lúc.
- `tools/audio/cues.json` có ánh xạ `events`, BPM, nhạc cụ, LUFS, true peak và timeline bản nghe thử. Các đường dẫn trong **tệp công cụ này** tương đối với thư mục dự án. Bản thử `previews/audio-sampler.mp3` không phải nhạc game.

## Tái xuất nếu sửa tài nguyên

Không cần cài đặt để dùng các tệp đã xuất. Khi cần **tạo lại**, sao lưu thay đổi thủ công trước: công cụ sẽ ghi đè tệp cùng tên. Chạy tại thư mục dự án trên Windows với Python và font Segoe UI cho chữ trên ảnh mẫu. Thư viện đã dùng: `python -I -m pip install --target .zcode/asset-env numpy==2.5.5 pillow==13.0.0 imageio-ffmpeg==0.8.2 resvg-py==0.6.0`.

1. SVG: `python -I tools/art/treasure.py` → `python -I tools/art/interface.py` → `python -I tools/art/specials.py` theo thứ tự. Các bộ `miner.py`, `shop.py`, `worlds.py` độc lập trong cùng thư mục.
2. Nhạc và SFX nếu cần: `python -I tools/audio/build.py`.
3. PNG/WebP và bản xem: `python -I tools/art/proof.py`, `python -I tools/art/sheet.py`.
4. Kiểm tra và cập nhật danh mục: `python -I tools/catalog.py`. Phải có đủ các tệp ở bước trước. Kiểm tra lại đường dẫn và nghe thử sau khi tích hợp. Đánh giá gameplay, giao diện động, độ trễ và FPS 4K là công việc của giai đoạn nghiệm thu game.
