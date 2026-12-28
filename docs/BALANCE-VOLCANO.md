# Cân bằng Núi Lửa — 7.000 lượt mô phỏng

Không mua đồ, tỷ lệ thắng giảm qua từng màn từ 6-1 đến 6-7: **48,0% xuống 3,2%** khi bấm ngẫu nhiên và **98,0% xuống 68,4%** khi có ngắm. Bot có ngắm đạt ba sao ở cả bảy màn mà không cần đồ. Ở 6-7, bot này thắng 171/250 lượt, trong đó 4 lượt đạt ba sao. Với nước tăng lực và đồng hồ cát, số lượt thắng tăng lên 223/250. Đây là số liệu mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- volcano
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts tests/unit/volcano.test.ts
```

Lệnh đầu chỉ đo `volcano-1` đến `volcano-7`. Thay `volcano` bằng `ocean` để đối chiếu với Đáy Biển. `npm run balance` đo tất cả màn chính thức, không tính demo. Các lượt kiểm tra bố cục và dung nham dưới đây không cộng vào 7.000 lượt.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `ruby` | gem | 1700 | 1 | 100 | 0,38 |
| `diamond-black` | gem | 2200 | 2 | 112 | 0,38 |
| `hot-gold` | gold | 1900 | 5 | 185 | 0,40 |
| `obsidian` | rock | 60 | 5 | 142 | 0,40 |

Vàng nóng có dải ngắm rộng nhưng nặng bằng hắc diện thạch. Hồng ngọc nhẹ hơn và chỉ kém vàng nóng $200. Kim cương đen có giá cao nhất, nhưng ở 6-2 cả hai viên đều nằm dưới mực dung nham cuối màn.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Hồng ngọc / kim cương đen / vàng nóng / hắc diện thạch / TNT | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 6-1 | 32112871 | 23 | 2,20 | 6400 / 9100 / 11100 | 20 | 7 / 0 / 1 / 2 / 0 | 2 | Thả thẳng xuống lấy vàng nóng. Thêm ba trong bốn hồng ngọc ngắm thẳng là đủ $7000. |
| 6-2 | 32200173 | 20 | 2,15 | 6600 / 9300 / 11300 | 22 | 6 / 2 / 1 / 3 / 0 | 1 | Kim cương đen gần (1438, 923) có dải ngắm 9,5°. Nếu chưa kẹp, viên này chìm ở giây 12,53. |
| 6-3 | 32302190 | 20 | 2,12 | 6800 / 9500 / 11500 | 24 | 7 / 2 / 1 / 3 / 2 | 2 | Né TNT gần (486, 504). Thùng bên phải gần (1606, 937) chìm ở giây 11,13 mà không phát nổ. |
| 6-4 | 32400546 | 19 | 2,10 | 7000 / 9700 / 11700 | 27 | 7 / 3 / 1 / 5 / 2 | 3 | Có năm hắc diện thạch nhưng cũng có năm hồng ngọc ngắm thẳng, trị giá $8500. |
| 6-5 | 32505127 | 19 | 2,05 | 7200 / 9900 / 11900 | 27 | 8 / 3 / 1 / 3 / 4 | 2 | Cặp TNT bên trái nằm trong tầm nổ của nhau. Hai thùng bên phải sẽ chìm nếu không chạm vào. |
| 6-6 | 32600893 | 18 | 2,02 | 7400 / 10100 / 12100 | 27 | 7 / 4 / 2 / 3 / 3 | 1 | Hồng ngọc gần (1004, 904) có dải ngắm 7,5°. Phải kẹp trước giây 10,35, không cần kéo về trước lúc đó. |
| 6-7 | 32702544 | 17 | 2,00 | 7600 / 10300 / 12300 | 29 | 8 / 4 / 2 / 3 / 4 | 2 | Ba hồng ngọc và vàng nóng ngắm thẳng chỉ được $7000. Kim cương đen gần (1152, 786) chìm ở giây 13,83. |

## Dung nham

Mặt dung nham ở `y = 1080` trong ba giây đầu tính từ lúc đồng hồ chạy, rồi dâng đều đến `y = 840 − 20 × chỉ số màn` khi hết thời lượng gốc. Thêm giờ không hạ mặt dung nham hoặc làm chậm tốc độ dâng. Móc không thả xuyên mặt dung nham. Khi tâm vật bị ngập, vật chưa kẹp biến mất, không trả tiền và không kích nổ TNT. Vật đã kẹp vẫn được kéo về.

Đo riêng bằng `LevelSim` trên từng seed công bố: cho chạy 132 bước mở đầu với đồng hồ dừng, sau đó chạy đến hết giờ ở 60 Hz, không bấm và không dùng đồ. Bảng ghi thời điểm sự kiện `submerge` đầu tiên kể từ lúc đồng hồ chạy và tổng số vật chìm. Cả bảy lượt đều kết thúc với $0.

| Màn | y cuối | Vật chìm đầu tiên | Giây | Tổng vật chìm |
|---|---:|---|---:|---:|
| 6-1 | 820 | Hồng ngọc | 10,48 | 10 / 20 |
| 6-2 | 800 | Vàng nhỏ | 9,25 | 8 / 22 |
| 6-3 | 780 | Đá nhỏ | 8,60 | 11 / 24 |
| 6-4 | 760 | Hắc diện thạch | 8,52 | 12 / 27 |
| 6-5 | 740 | Đá nhỏ | 7,48 | 14 / 27 |
| 6-6 | 720 | Hồng ngọc | 7,75 | 15 / 27 |
| 6-7 | 700 | TNT | 7,42 | 18 / 29 |

Ở 6-7, nếu chưa thu gì thì sau khi kim cương đen gần (1152, 786) chìm ở giây 13,83, số tiền ngắm thẳng chỉ còn 7.000$, thấp hơn chỉ tiêu 7.600$. Đây là áp lực chọn mục tiêu sớm: giờ cộng thêm không phục hồi kho báu đã chìm. Giá trị ngắm thẳng trong bảng mô phỏng được đo ở bố cục ban đầu, không phải số tiền còn lại sau khi chờ đến cuối màn.

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` tạo lại `LevelSim` với seed bố cục cố định và seed túi = seed bố cục + 101 (Núi Lửa không có túi bí ẩn). Seed hành vi **1–250** chỉ đổi thời điểm bấm. Mỗi nhóm có 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc vẫn đung đưa nhưng đồng hồ chưa chạy và dung nham chưa dâng. Nếu hết giờ khi đã kẹp vật, lượt kéo đó vẫn được tính. Không mô phỏng hình ảnh hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá và TNT, trễ thêm 1–10 bước mới bấm. Bot không dự đoán lúc vật sẽ chìm.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ, bom khai mỏ hay hồi sinh. Điểm chỉ tính tiền thu trong màn. Trung vị là trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” chỉ tính vàng và ngọc có dải góc trống ít nhất 3,5° lúc sinh. Cả bảy seed hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu. Hết 2,2 giây mở đầu, giá trị ngắm thẳng vẫn đủ qua màn. Mỗi màn có hồng ngọc ngắm được ngay, từ 6-2 có thêm kim cương đen ngắm được ngay. Không có chuột.
- Ở 6-1, thả tại 90° sau mở đầu sẽ trúng vàng nóng gần (962, 478), dải `aimSpan` rộng 44,5°. Sau 26 bước, móc đung đưa lại và người chơi có $1900. Từ 6-3, mỗi màn có ít nhất một TNT ngắm thẳng. Ở 6-5, hai thùng gần (501, 580) và (569, 692) có dải ngắm 13,5° và 12,5°. Test kiểm tra `tntChain` trên chính các thùng ngắm thẳng sau mở đầu.
- Bot nền phải thắng ít nhất 27/30 lượt và điểm ở chỉ số 15 sau khi sắp xếp phải lớn hơn 1,3 lần mục tiêu. Bài cũ thử seed gốc `i × 7919` (`i` từ 0 đến 29), có thể trùng bố cục khi trình sinh thử seed tiếp theo. Bài bổ sung bắt đầu từ 0 rồi lấy seed thực tế vừa sinh cộng 1 làm mốc tiếp theo, bảo đảm **30 bố cục khác nhau** mỗi màn. Cả hai bài đều đạt 30/30 trên từng màn. Số lần thử tối đa để sinh một bố cục là 42 ở 6-5, không tăng giới hạn 60.
- Trên seed công bố, bot nền phải thắng và thả hơn 5 lần. Các seed hành vi đầu tiên đạt ba sao có ngắm, không đồ từ 6-1 đến 6-7 là **11, 2, 1, 6, 1, 30, 43**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 6-1 | 32112871 | 6400 | 9250 | Ngẫu nhiên | Không | 250 | 250 | 48.0% | 130 / 108 / 12 / 0 | 6205 |
| 6-1 | 32112871 | 6400 | 9250 | Ngẫu nhiên | Có | 250 | 250 | 76.4% | 59 / 139 / 51 / 1 | 7570 |
| 6-1 | 32112871 | 6400 | 9250 | Có ngắm | Không | 250 | 250 | 98.0% | 5 / 67 / 162 / 16 | 9400 |
| 6-1 | 32112871 | 6400 | 9250 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 6 / 188 / 56 | 9785 |
| 6-2 | 32200173 | 6600 | 9500 | Ngẫu nhiên | Không | 250 | 250 | 30.4% | 174 / 73 / 3 / 0 | 5600 |
| 6-2 | 32200173 | 6600 | 9500 | Ngẫu nhiên | Có | 250 | 250 | 64.4% | 89 / 129 / 29 / 3 | 7310 |
| 6-2 | 32200173 | 6600 | 9500 | Có ngắm | Không | 250 | 250 | 97.6% | 6 / 101 / 107 / 36 | 9505 |
| 6-2 | 32200173 | 6600 | 9500 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 13 / 123 / 114 | 10230 |
| 6-3 | 32302190 | 6800 | 9200 | Ngẫu nhiên | Không | 250 | 250 | 22.0% | 195 / 52 / 3 / 0 | 5300 |
| 6-3 | 32302190 | 6800 | 9200 | Ngẫu nhiên | Có | 250 | 250 | 56.8% | 108 / 119 / 22 / 1 | 7070 |
| 6-3 | 32302190 | 6800 | 9200 | Có ngắm | Không | 250 | 250 | 92.8% | 18 / 117 / 71 / 44 | 9460 |
| 6-3 | 32302190 | 6800 | 9200 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 18 / 30 / 201 | 13220 |
| 6-4 | 32400546 | 7000 | 11250 | Ngẫu nhiên | Không | 250 | 250 | 15.2% | 212 / 38 / 0 / 0 | 4080 |
| 6-4 | 32400546 | 7000 | 11250 | Ngẫu nhiên | Có | 250 | 250 | 46.0% | 135 / 104 / 9 / 2 | 6280 |
| 6-4 | 32400546 | 7000 | 11250 | Có ngắm | Không | 250 | 250 | 90.0% | 25 / 124 / 76 / 25 | 9355 |
| 6-4 | 32400546 | 7000 | 11250 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 28 / 79 / 141 | 12030 |
| 6-5 | 32505127 | 7200 | 9200 | Ngẫu nhiên | Không | 250 | 250 | 10.0% | 225 / 25 / 0 / 0 | 4050 |
| 6-5 | 32505127 | 7200 | 9200 | Ngẫu nhiên | Có | 250 | 250 | 31.6% | 171 / 73 / 6 / 0 | 5720 |
| 6-5 | 32505127 | 7200 | 9200 | Có ngắm | Không | 250 | 250 | 81.6% | 46 / 129 / 63 / 12 | 9210 |
| 6-5 | 32505127 | 7200 | 9200 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 79 / 91 / 80 | 11310 |
| 6-6 | 32600893 | 7400 | 9750 | Ngẫu nhiên | Không | 250 | 250 | 9.2% | 227 / 23 / 0 / 0 | 4160 |
| 6-6 | 32600893 | 7400 | 9750 | Ngẫu nhiên | Có | 250 | 250 | 40.0% | 150 / 96 / 4 / 0 | 6160 |
| 6-6 | 32600893 | 7400 | 9750 | Có ngắm | Không | 250 | 250 | 75.6% | 61 / 154 / 31 / 4 | 8260 |
| 6-6 | 32600893 | 7400 | 9750 | Có ngắm | Có | 250 | 250 | 98.8% | 3 / 73 / 124 / 50 | 11300 |
| 6-7 | 32702544 | 7600 | 9200 | Ngẫu nhiên | Không | 250 | 250 | 3.2% | 242 / 8 / 0 / 0 | 5330 |
| 6-7 | 32702544 | 7600 | 9200 | Ngẫu nhiên | Có | 250 | 250 | 26.4% | 184 / 63 / 3 / 0 | 6155 |
| 6-7 | 32702544 | 7600 | 9200 | Có ngắm | Không | 250 | 250 | 68.4% | 79 / 140 / 27 / 4 | 8110 |
| 6-7 | 32702544 | 7600 | 9200 | Có ngắm | Có | 250 | 250 | 89.2% | 27 / 154 / 59 / 10 | 9410 |
