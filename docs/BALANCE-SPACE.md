# Cân bằng Không Gian — 7.000 lượt mô phỏng

Không mua đồ, tỷ lệ thắng giảm ở từng màn từ 8-1 đến 8-7: **50,4% xuống 4,4%** khi bấm ngẫu nhiên và **96,4% xuống 72,4%** khi có ngắm. Bot có ngắm đạt ba sao ở cả bảy màn mà không cần đồ. Ở **Chân trời sự kiện** (8-7), bot này thắng 181/250 lượt, trong đó 5 lượt đạt ba sao. Với nước tăng lực và đồng hồ cát, bot thắng 245/250 lượt, trong đó 149 lượt đạt ba sao. Đây là kết quả mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- space
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts
```

Lệnh đầu chỉ đo `space-1` đến `space-7`. Thay `space` bằng `temple` để đối chiếu với Đền Cổ. `npm run balance` đo tất cả màn chính thức, không tính demo. Các phép kiểm tra bố cục, bot nền và lượt thả riêng không cộng vào 7.000 lượt.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `amethyst` | gem | 2600 | 1 | 100 | 0,38 |
| `diamond-black` | gem | 2200 | 2 | 112 | 0,38 |
| `star-shard` | treasure | 3000 | 2 | 114 | 0,38 |
| `meteor` | rock | 80 | 5 | 132 | 0,40 |

Thạch anh tím nhẹ nhất và trả hơn kim cương đen $400. Mảnh sao trả thêm $400 so với thạch anh tím, nhưng phải ngắm đón đầu. Thiên thạch cũng trôi, kéo lâu mà chỉ trả $80. **Không cần lấy vật trôi để qua màn**: ở cả bảy bố cục, riêng số ngọc đứng yên ngắm được sau mở đầu đã đủ chỉ tiêu.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Thạch anh tím / kim cương đen / mảnh sao / thiên thạch / TNT | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 8-1 | 34101635 | 22 | 2,20 | 9200 / 12700 / 15700 | 20 | 5 / 4 / 2 / 2 / 0 | 2 | Thả thẳng xuống lấy thạch anh tím. Ba viên tím và một kim cương đen được $10000. |
| 8-2 | 34200106 | 21 | 2,15 | 9400 / 12900 / 15900 | 23 | 6 / 4 / 3 / 3 / 0 | 2 | Thả ngay khi hết mở đầu lấy mảnh sao sát tời, gần (899, 505). |
| 8-3 | 34300428 | 20 | 2,12 | 9600 / 13100 / 16100 | 25 | 6 / 5 / 2 / 3 / 2 | 2 | Cùng góc 133,4° có thể trúng TNT hoặc lấy mảnh sao, tùy thời điểm thả. |
| 8-4 | 34400687 | 19 | 2,10 | 9800 / 13300 / 16300 | 27 | 7 / 5 / 2 / 4 / 2 | 2 | Ba viên tím và ba kim cương đen đều ngắm được. Viên đen gần (1185, 458) có dải ngắm rộng 24,5°. |
| 8-5 | 34520725 | 19 | 2,05 | 10000 / 13500 / 16500 | 28 | 8 / 5 / 2 / 3 / 4 | 2 | Hai thùng bên trái nổ dây chuyền nếu thả ngay. Chờ thêm một bước thì lấy được thạch anh tím. |
| 8-6 | 34600092 | 18 | 2,02 | 10200 / 13700 / 16700 | 30 | 8 / 5 / 3 / 5 / 3 | 3 | Viên tím gần (883, 488) có dải ngắm 27°. Mảnh sao sát đáy mất 95 bước để thu về. |
| 8-7 | 34700025 | 17 | 2,00 | 10400 / 13900 / 16900 | 32 | 9 / 5 / 3 / 5 / 4 | 2 | Thả ngay trúng thiên thạch. Chờ 3 bước lấy thạch anh tím hoặc 18 bước lấy mảnh sao. Bốn viên tím vừa đủ $10400. |

## Vật trôi và TNT

Thiên thạch và mảnh sao trôi theo hình số 8 trong chu kỳ **4,4 giây**, biên độ giới hạn 62 đơn vị thiết kế và thu hẹp theo khoảng trống xung quanh. Sau 132 bước mở đầu ở 60 Hz, hai loại vật trở lại vị trí gốc. Góc trống lúc bấm không bảo đảm vật còn ở đó lúc càng đến.

- **8-1:** thả ngay ở 90° trúng thạch anh tím gần (975, 464), dải `aimSpan` rộng 31°. Nhận $2600 sau 11 bước và thả lại được sau 21 bước. Nếu đợi 9 bước rồi thả ở 117°, móc thu mảnh sao. Nếu đợi 84 bước rồi thả ở 40,88°, móc kéo thiên thạch mất 70 bước mới nhận $80.
- **8-3:** đợi 10 bước rồi thả ở 133,40° làm nổ TNT gần (725, 502), phá cả mảnh sao và hai đá nhỏ. Đợi 44 bước rồi thả ở đúng góc ấy khi móc quét ngược lại thì thu được mảnh sao sau 22 bước.
- **8-5:** hai thùng gần (764, 696) và (779, 874) đều ngắm thẳng được, dải 15,5° và 5°. Thả ngay ở 118,84° làm nổ cả hai, phá một kim cương đen, một thiên thạch và một đá nhỏ. Đợi 1 bước rồi thả ở 121,78° thu được viên tím gần (730, 484) sau 31 bước.

Bảng dưới đo riêng bằng `LevelSim`, mỗi lượt bắt đầu với mỏ nguyên vẹn, không dùng đồ. Hai cột tiền đo khi hết mở đầu. Cột “Ngọc” chỉ cộng thạch anh tím và kim cương đen; `exposedValue` cộng thêm vàng, **không tính giá trị mảnh sao hay thiên thạch** nhưng vẫn xét chúng khi kiểm tra đường ngắm. Ba cột cuối là một cách lấy mảnh sao $3000 ngay lượt đầu: số bước đợi sau mở đầu, góc thả và số bước từ khi thả đến lúc nhận tiền.

| Màn | Thạch anh tím / kim cương đen ngắm thẳng | Ngọc ($) | `exposedValue` ($) | Đợi (bước) | Góc thả | Thu sau (bước) |
|---|---|---:|---:|---:|---:|---:|
| 8-1 | 3 / 1 | 10000 | 10000 | 9 | 117,00° | 28 |
| 8-2 | 3 / 2 | 12200 | 12350 | 0 | 99,46° | 19 |
| 8-3 | 2 / 2 | 9600 | 9650 | 0 | 105,27° | 21 |
| 8-4 | 3 / 3 | 14400 | 14400 | 52 | 106,04° | 37 |
| 8-5 | 3 / 1 | 10000 | 10150 | 55 | 81,72° | 51 |
| 8-6 | 2 / 3 | 11800 | 11850 | 51 | 85,96° | 95 |
| 8-7 | 4 / 1 | 12600 | 12650 | 18 | 155,00° | 71 |

## Khi vật trôi che đường ngắm

Mức “ngắm thẳng” trong báo cáo là ảnh chụp bố cục lúc bắt đầu, không phải giá trị bảo đảm ở mọi thời điểm. Đo riêng một chu kỳ 264 bước sau mở đầu, không thả càng: ở 8-1, 8-2, 8-4 và 8-7, giá trị vàng/ngọc tĩnh đang lộ có lúc thấp hơn chỉ tiêu. Đây là lúc nên đợi vật cản đi qua hoặc kéo một viên ngọc khác để mở đường.

| Màn | Số bước dưới chỉ tiêu / 264 | Đợt liên tục dài nhất (bước) | Các bước thả chỉ lấy ngọc | Tiền thu ($) |
|---|---:|---:|---|---:|
| 8-1 | 87 | 82 | 0, 41, 134, 245 | 10400 |
| 8-2 | 51 | 51 | 12, 160, 208, 291 | 9600 |
| 8-3 | 0 | 0 | 14, 156, 242, 290 | 9600 |
| 8-4 | 28 | 28 | 2, 118, 182, 246 | 10000 |
| 8-5 | 0 | 0 | 1, 42, 135, 261, 384 | 11800 |
| 8-6 | 0 | 0 | 0, 52, 202, 236, 342 | 11800 |
| 8-7 | 68 | 68 | 3, 64, 234, 313 | 10400 |

Hai cột cuối là phép thử độc lập: sau 132 bước mở đầu, tính bước thả đầu tiên có thể là 0. `tests/unit/space.test.ts` phát lại từng chuỗi trên đồng hồ bình thường, không trang bị, không chỉnh điểm. Mỗi cú đều thu thạch anh tím hoặc kim cương đen. Riêng 8-7, bốn viên tím trả đúng 10.400$. Đây là bằng chứng có đường thắng, không phải ước lượng phản xạ người chơi.

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` tạo lại `LevelSim` với seed bố cục cố định và seed túi = seed bố cục + 101 (Không Gian không có túi bí ẩn). Seed hành vi **1–250** chỉ đổi thời điểm bấm. Mỗi nhóm có 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc đung đưa và vật trôi nhưng đồng hồ chưa chạy. Hết giờ khi đã kẹp vật thì lượt kéo đó vẫn được tính. Không mô phỏng hình ảnh hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá và TNT, trễ thêm 1–10 bước mới bấm. Bot không dự báo vị trí tương lai của vật trôi.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ, bom khai mỏ hay hồi sinh. Điểm chỉ tính tiền thu trong màn. Trung vị là trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” yêu cầu dải góc trống ít nhất 3,5°. Cả bảy seed hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu. Sau mở đầu, cả bốn loại vật đặc trưng đều có ít nhất một vật ngắm thẳng được ở mỗi màn. Từ 8-3 có TNT ngắm được ngay. Ở 8-5 kiểm tra `tntChain` trên các thùng ngắm thẳng và mô phỏng vụ nổ.
- Bot nền phải thắng ít nhất 27/30 lượt và điểm ở chỉ số 15 sau khi sắp xếp phải lớn hơn 1,3 lần mục tiêu. Bài gốc dùng seed `i × 7919` (`i` từ 0 đến 29), có thể trùng bố cục khi trình sinh thử seed tiếp theo. Bài bổ sung bắt đầu từ 0 rồi lấy seed thực tế vừa sinh cộng 1 làm mốc tiếp theo, bảo đảm **30 bố cục khác nhau** mỗi màn. Cả hai bài đều đạt 30/30 ở từng màn. Số lần thử tối đa để sinh một bố cục là 42 ở 8-4, không tăng giới hạn 60.
- Trên seed công bố, bot nền phải thắng và thả hơn 5 lần. Các seed hành vi đầu tiên đạt ba sao có ngắm, không đồ từ 8-1 đến 8-7 là **1, 5, 5, 14, 18, 4, 47**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 8-1 | 34101635 | 9200 | 10000 | Ngẫu nhiên | Không | 250 | 250 | 50.4% | 124 / 89 / 36 / 1 | 9840 |
| 8-1 | 34101635 | 9200 | 10000 | Ngẫu nhiên | Có | 250 | 250 | 86.4% | 34 / 69 / 96 / 51 | 13180 |
| 8-1 | 34101635 | 9200 | 10000 | Có ngắm | Không | 250 | 250 | 96.4% | 9 / 33 / 98 / 110 | 14270 |
| 8-1 | 34101635 | 9200 | 10000 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 2 / 21 / 226 | 18910 |
| 8-2 | 34200106 | 9400 | 12350 | Ngẫu nhiên | Không | 250 | 250 | 35.6% | 161 / 65 / 19 / 5 | 8680 |
| 8-2 | 34200106 | 9400 | 12350 | Ngẫu nhiên | Có | 250 | 250 | 83.6% | 41 / 70 / 84 / 55 | 13460 |
| 8-2 | 34200106 | 9400 | 12350 | Có ngắm | Không | 250 | 250 | 93.2% | 17 / 60 / 84 / 89 | 13890 |
| 8-2 | 34200106 | 9400 | 12350 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 3 / 22 / 225 | 20425 |
| 8-3 | 34300428 | 9600 | 9650 | Ngẫu nhiên | Không | 250 | 250 | 32.0% | 170 / 72 / 8 / 0 | 7880 |
| 8-3 | 34300428 | 9600 | 9650 | Ngẫu nhiên | Có | 250 | 250 | 68.0% | 80 / 121 / 41 / 8 | 10445 |
| 8-3 | 34300428 | 9600 | 9650 | Có ngắm | Không | 250 | 250 | 92.4% | 19 / 106 / 102 / 23 | 13095 |
| 8-3 | 34300428 | 9600 | 9650 | Có ngắm | Có | 250 | 250 | 98.8% | 3 / 22 / 85 / 140 | 16380 |
| 8-4 | 34400687 | 9800 | 14400 | Ngẫu nhiên | Không | 250 | 250 | 25.6% | 186 / 60 / 4 / 0 | 7490 |
| 8-4 | 34400687 | 9800 | 14400 | Ngẫu nhiên | Có | 250 | 250 | 72.4% | 69 / 125 / 44 / 12 | 10740 |
| 8-4 | 34400687 | 9800 | 14400 | Có ngắm | Không | 250 | 250 | 87.2% | 32 / 121 / 73 / 24 | 13045 |
| 8-4 | 34400687 | 9800 | 14400 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 8 / 64 / 177 | 18265 |
| 8-5 | 34520725 | 10000 | 10150 | Ngẫu nhiên | Không | 250 | 250 | 17.2% | 207 / 39 / 4 / 0 | 7400 |
| 8-5 | 34520725 | 10000 | 10150 | Ngẫu nhiên | Có | 250 | 250 | 52.8% | 118 / 104 / 24 / 4 | 10195 |
| 8-5 | 34520725 | 10000 | 10150 | Có ngắm | Không | 250 | 250 | 84.0% | 40 / 107 / 75 / 28 | 13100 |
| 8-5 | 34520725 | 10000 | 10150 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 29 / 60 / 160 | 18175 |
| 8-6 | 34600092 | 10200 | 11850 | Ngẫu nhiên | Không | 250 | 250 | 10.4% | 224 / 24 / 2 / 0 | 6685 |
| 8-6 | 34600092 | 10200 | 11850 | Ngẫu nhiên | Có | 250 | 250 | 48.0% | 130 / 93 / 22 / 5 | 10145 |
| 8-6 | 34600092 | 10200 | 11850 | Có ngắm | Không | 250 | 250 | 82.0% | 45 / 121 / 60 / 24 | 12680 |
| 8-6 | 34600092 | 10200 | 11850 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 19 / 44 / 186 | 18365 |
| 8-7 | 34700025 | 10400 | 12650 | Ngẫu nhiên | Không | 250 | 250 | 4.4% | 239 / 11 / 0 / 0 | 5735 |
| 8-7 | 34700025 | 10400 | 12650 | Ngẫu nhiên | Có | 250 | 250 | 41.6% | 146 / 91 / 12 / 1 | 8560 |
| 8-7 | 34700025 | 10400 | 12650 | Có ngắm | Không | 250 | 250 | 72.4% | 69 / 141 / 35 / 5 | 11235 |
| 8-7 | 34700025 | 10400 | 12650 | Có ngắm | Có | 250 | 250 | 98.0% | 5 / 33 / 63 / 149 | 18310 |
