# Cân bằng Đền Cổ — 7.000 lượt mô phỏng

Không mua đồ, tỷ lệ thắng giảm qua từng màn từ 7-1 đến 7-7: **47,6% xuống 6,0%** khi bấm ngẫu nhiên và **97,6% xuống 62,4%** khi có ngắm. Bot có ngắm đạt ba sao ở cả bảy màn mà không cần đồ. Ở 7-7, bot này thắng 156/250 lượt, trong đó 10 lượt đạt ba sao. Với nước tăng lực và đồng hồ cát, số lượt thắng tăng lên 248/250, trong đó 149 lượt đạt ba sao. Đây là kết quả mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- temple
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts tests/unit/temple.test.ts
```

Lệnh đầu chỉ đo `temple-1` đến `temple-7`. Thay `temple` bằng `volcano` để đối chiếu với Núi Lửa. `npm run balance` đo tất cả màn chính thức, không tính demo. Kiểm tra bố cục và các lượt thả riêng để đo bẫy không cộng vào 7.000 lượt.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `crown` | gem | 2400 | 2 | 112 | 0,39 |
| `bullion` | gold | 2100 | 3 | 134 | 0,38 |
| `idol` | treasure | 1500 | 4 | 148 | 0,40 |
| `chest` | treasure | 1800 | 5 | 166 | 0,40 |
| `spikes` | trap | 0 | 0 | 105 | 0,37 |

Vương miện nhẹ hơn vàng thỏi và trả thêm $300. Tượng thần không phải vật đắt nhất, nhưng đưa được tượng về tời sẽ hạ mọi bẫy gai còn lại. Mỗi màn có đúng một tượng, không có chuột.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Vương miện / vàng thỏi / rương / gai / TNT | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 7-1 | 33159893 | 22 | 2,20 | 7800 / 11000 / 13600 | 20 | 5 / 3 / 1 / 2 / 0 | 2 | Thả thẳng xuống lấy tượng. Thêm hai vương miện và một thỏi vàng là đủ $8400. |
| 7-2 | 33204745 | 21 | 2,15 | 8000 / 11200 / 13800 | 23 | 5 / 4 / 1 / 3 / 0 | 1 | Gai ngay dưới tời chắn thỏi vàng gần (911, 809). Tượng nằm chếch bên trái. |
| 7-3 | 33314113 | 20 | 2,12 | 8200 / 11400 / 14000 | 26 | 6 / 4 / 1 / 3 / 2 | 2 | Gỡ gai mở lối đến rương bên phải nhưng không vô hiệu hóa TNT gần (1007, 635). |
| 7-4 | 33415819 | 19 | 2,10 | 8400 / 11600 / 14200 | 28 | 7 / 4 / 1 / 4 / 2 | 3 | Ba vương miện ngắm thẳng trả $7200. Thu cả tượng là vượt chỉ tiêu. |
| 7-5 | 33574553 | 19 | 2,05 | 8600 / 11800 / 14400 | 28 | 8 / 4 / 1 / 3 / 4 | 2 | Đừng thả ngay khi hết mở đầu: cặp TNT bên trái nổ dây chuyền phá cả tượng. |
| 7-6 | 33605934 | 18 | 2,02 | 8800 / 12000 / 14600 | 30 | 7 / 5 / 2 / 4 / 3 | 1 | Vương miện gần (860, 487) có dải ngắm 29°, rộng hơn rương gần (1018, 866) chỉ có 6°. |
| 7-7 | 33781348 | 17 | 2,00 | 9000 / 12200 / 14800 | 32 | 8 / 5 / 2 / 5 / 4 | 2 | Lấy tượng bên phải để mở đường tới vương miện ở giữa. Tượng, hai vương miện và một thỏi mới được $8400, cần thêm ít nhất $600. |

## Tượng thần và bẫy gai

- Với móc thường, chạm gai phát sự kiện `snag`, ngắt combo và bật càng về rỗng. Tời chờ **thêm 1 giây** trước lượt thả mới. Gai không biến mất, nên thả lại cùng góc vẫn mắc. Dầu bôi trơn không rút ngắn giây phạt. Nếu dùng móc đôi và hàm thứ hai chạm gai, hàm thứ nhất vẫn giữ vật đã kẹp.
- Chỉ khi thu tượng về tời mới nhận $1500 và hạ toàn bộ gai còn lại (`disarm`). Nổ mất tượng không kích hoạt hiệu ứng này. Bom khai mỏ hoặc TNT có thể phá gai trong bán kính nổ.
- Ở 7-1, thả ngay sau mở đầu tại 90° trúng tượng gần (945, 460), dải `aimSpan` rộng 41°. Sau 15 bước, tượng về tời và cả hai bẫy hạ; sau 25 bước, móc đung đưa lại. Nếu thay vào đó đợi 12 bước rồi thả ở 125,14°, móc gặp gai gần (667, 643), dải ngắm 15°. Từ khi thả đến lúc thả lại được là 103 bước, trong đó có 60 bước phạt.
- Ở 7-5, hai thùng gần (737, 475) và (712, 591) đều ngắm thẳng được, dải 23° và 5°. Thả ở 118,84° ngay sau mở đầu làm nổ cả hai, phá tượng và một bẫy. Hai bẫy còn lại vẫn hoạt động. Nếu có khiên, hai thùng vẫn nổ nhưng tượng và cả ba bẫy được giữ nguyên.

Kiểm tra riêng ở 60 Hz trên bảy seed, mỗi lần thả bắt đầu với mỏ nguyên vẹn: 880 thời điểm thả trong một chu kỳ mỗi màn, không nam châm. Dự báo vật cản đầu tiên khớp kết quả thật ở cả 880 lần, trong đó 113 lần chạm gai và 145 lần thu tượng. Có thể chạy lại bằng `npm test -- tests/unit/temple.test.ts`.

Đo riêng bằng `LevelSim`, không dùng đồ: chạy 132 bước mở đầu với đồng hồ dừng, sau đó thả tại bước đầu tiên mà `firstHit` chỉ vào tượng. Cột thời gian tính từ lúc thả đến khi nhận tiền và hạ gai. Hai cột tiền chỉ tính vàng và ngọc ngắm thẳng, **không** cộng $1500 của tượng hay giá trị rương. Từ 7-2, cột cuối ghi một vật có `aimSpan` bằng 0 trước khi lấy tượng; khi thử bỏ riêng gai và giữ nguyên mọi vật khác, kể cả tượng, đường ngắm mới xuất hiện.

| Màn | Đợi (bước) | Góc thả | Dải ngắm tượng | Thu sau (bước) | Trước ($) | Sau ($) | Vật bị gai che và dải ngắm khi bỏ gai |
|---|---:|---:|---:|---:|---:|---:|---|
| 7-1 | 0 | 90,00° | 41° | 15 | 9150 | 11250 | Màn giới thiệu; chính tượng che một thỏi vàng. |
| 7-2 | 8 | 123,18° | 29,5° | 40 | 9000 | 11250 | Vàng thỏi (911, 809), 14°. |
| 7-3 | 1 | 108,37° | 30° | 36 | 9650 | 10000 | Rương (1362, 921), 8,5°. |
| 7-4 | 14 | 144,60° | 12° | 86 | 9450 | 11850 | Vương miện (1153, 830), 7°. |
| 7-5 | 45 | 114,30° | 8,5° | 82 | 9300 | 11700 | Vương miện (926, 720), 16,5°. |
| 7-6 | 51 | 85,96° | 9° | 63 | 9350 | 13850 | Vàng thỏi (538, 739), 8° và vương miện (1402, 606), 7,5°. |
| 7-7 | 65 | 39,49° | 16° | 71 | 11450 | 13850 | Vương miện (925, 790), 14°. |

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` tạo lại `LevelSim` với seed bố cục cố định và seed túi = seed bố cục + 101 (Đền Cổ không có túi bí ẩn). Seed hành vi **1–250** chỉ đổi thời điểm bấm. Mỗi nhóm có 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc đung đưa nhưng đồng hồ chưa chạy. Hết giờ khi đã kẹp vật thì lượt kéo đó vẫn được tính. Không mô phỏng hình ảnh hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá, TNT và bẫy gai, trễ thêm 1–10 bước mới bấm. Móc vẫn có thể trượt sang gai hoặc TNT trong khoảng trễ này. Bot không được lập trình để lấy tượng trước.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ, bom khai mỏ hay hồi sinh. Điểm chỉ tính tiền thu trong màn. Trung vị là trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” chỉ tính vàng và ngọc có dải góc trống ít nhất 3,5° lúc sinh. Cả bảy seed hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu. Hết 2,2 giây mở đầu, giá trị vàng và ngọc ngắm thẳng vẫn đủ qua màn. Mỗi màn có tượng, vương miện và gai ngắm được ngay. Từ 7-3 có ít nhất một TNT ngắm được ngay; ở 7-5 kiểm tra `tntChain` trên chính các thùng ngắm thẳng và mô phỏng vụ nổ.
- Bot nền phải thắng ít nhất 27/30 lượt và điểm ở chỉ số 15 sau khi sắp xếp phải lớn hơn 1,3 lần mục tiêu. Bài cũ thử seed gốc `i × 7919` (`i` từ 0 đến 29), có thể trùng bố cục khi trình sinh thử seed tiếp theo. Bài bổ sung bắt đầu từ 0 rồi lấy seed thực tế vừa sinh cộng 1 làm mốc tiếp theo, bảo đảm **30 bố cục khác nhau** mỗi màn. Cả hai bài đều đạt 30/30 trên từng màn. Số lần thử tối đa để sinh một bố cục là 41 ở 7-6, không tăng giới hạn 60.
- Trên seed công bố, bot nền phải thắng và thả hơn 5 lần. Các seed hành vi đầu tiên đạt ba sao có ngắm, không đồ từ 7-1 đến 7-7 là **1, 5, 13, 3, 7, 10, 21**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 7-1 | 33159893 | 7800 | 9150 | Ngẫu nhiên | Không | 250 | 250 | 47.6% | 131 / 111 / 7 / 1 | 6900 |
| 7-1 | 33159893 | 7800 | 9150 | Ngẫu nhiên | Có | 250 | 250 | 83.2% | 42 / 139 / 55 / 14 | 8945 |
| 7-1 | 33159893 | 7800 | 9150 | Có ngắm | Không | 250 | 250 | 97.6% | 6 / 101 / 91 / 52 | 12435 |
| 7-1 | 33159893 | 7800 | 9150 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 14 / 51 / 185 | 15600 |
| 7-2 | 33204745 | 8000 | 9000 | Ngẫu nhiên | Không | 250 | 250 | 38.0% | 155 / 85 / 9 / 1 | 7810 |
| 7-2 | 33204745 | 8000 | 9000 | Ngẫu nhiên | Có | 250 | 250 | 80.4% | 49 / 119 / 57 / 25 | 10280 |
| 7-2 | 33204745 | 8000 | 9000 | Có ngắm | Không | 250 | 250 | 96.0% | 10 / 78 / 100 / 62 | 12480 |
| 7-2 | 33204745 | 8000 | 9000 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 6 / 25 / 219 | 17010 |
| 7-3 | 33314113 | 8200 | 9650 | Ngẫu nhiên | Không | 250 | 250 | 33.2% | 167 / 81 / 2 / 0 | 6510 |
| 7-3 | 33314113 | 8200 | 9650 | Ngẫu nhiên | Có | 250 | 250 | 71.2% | 72 / 138 / 36 / 4 | 9045 |
| 7-3 | 33314113 | 8200 | 9650 | Có ngắm | Không | 250 | 250 | 92.0% | 20 / 122 / 91 / 17 | 11150 |
| 7-3 | 33314113 | 8200 | 9650 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 26 / 62 / 162 | 15400 |
| 7-4 | 33415819 | 8400 | 9450 | Ngẫu nhiên | Không | 250 | 250 | 25.6% | 186 / 62 / 2 / 0 | 6335 |
| 7-4 | 33415819 | 8400 | 9450 | Ngẫu nhiên | Có | 250 | 250 | 64.8% | 88 / 116 / 38 / 8 | 8710 |
| 7-4 | 33415819 | 8400 | 9450 | Có ngắm | Không | 250 | 250 | 90.0% | 25 / 105 / 83 / 37 | 11360 |
| 7-4 | 33415819 | 8400 | 9450 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 20 / 56 / 172 | 15650 |
| 7-5 | 33574553 | 8600 | 9300 | Ngẫu nhiên | Không | 250 | 250 | 19.2% | 202 / 46 / 2 / 0 | 6330 |
| 7-5 | 33574553 | 8600 | 9300 | Ngẫu nhiên | Có | 250 | 250 | 56.0% | 110 / 111 / 23 / 6 | 8730 |
| 7-5 | 33574553 | 8600 | 9300 | Có ngắm | Không | 250 | 250 | 83.6% | 41 / 136 / 52 / 21 | 11120 |
| 7-5 | 33574553 | 8600 | 9300 | Có ngắm | Có | 250 | 250 | 98.4% | 4 / 46 / 59 / 141 | 15245 |
| 7-6 | 33605934 | 8800 | 9350 | Ngẫu nhiên | Không | 250 | 250 | 8.0% | 230 / 20 / 0 / 0 | 4850 |
| 7-6 | 33605934 | 8800 | 9350 | Ngẫu nhiên | Có | 250 | 250 | 40.4% | 149 / 74 / 20 / 7 | 7830 |
| 7-6 | 33605934 | 8800 | 9350 | Có ngắm | Không | 250 | 250 | 72.8% | 68 / 114 / 49 / 19 | 10850 |
| 7-6 | 33605934 | 8800 | 9350 | Có ngắm | Có | 250 | 250 | 98.0% | 5 / 46 / 60 / 139 | 15400 |
| 7-7 | 33781348 | 9000 | 11450 | Ngẫu nhiên | Không | 250 | 250 | 6.0% | 235 / 14 / 1 / 0 | 6010 |
| 7-7 | 33781348 | 9000 | 11450 | Ngẫu nhiên | Có | 250 | 250 | 40.0% | 150 / 72 / 25 / 3 | 8550 |
| 7-7 | 33781348 | 9000 | 11450 | Có ngắm | Không | 250 | 250 | 62.4% | 94 / 104 / 42 / 10 | 10400 |
| 7-7 | 33781348 | 9000 | 11450 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 27 / 72 / 149 | 15090 |
