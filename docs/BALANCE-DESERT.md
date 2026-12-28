# Cân bằng Sa Mạc — 7.000 lượt mô phỏng

Không đồ, tỷ lệ thắng khi bấm ngẫu nhiên giảm đều từ **37,2%** ở 2-1 xuống **13,6%** ở 2-7. Bot có ngắm thắng **88–99,2%** và đạt ba sao ở cả bảy màn mà không cần mua hay dùng vật phẩm. Riêng 2-7, bot có ngắm đạt ba sao 7/250 lượt không đồ và 151/250 lượt có đồ. Đây là kết quả mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- desert
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts
```

Lệnh đầu chỉ đo `desert-1` đến `desert-7`. Dùng `npm run balance -- meadow` để đối chiếu Đồng Xanh hoặc `npm run balance` để đo toàn bộ màn chính thức. Không tính demo. Lệnh thứ hai kiểm tra cả hai thế giới và demo, không cộng vào 7.000 lượt.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `ancient-gold` | gold | 750 | 5 | 184 | 0,40 |
| `sun-crystal` | gem | 850 | 1 | 96 | 0,37 |
| `dino-skull` | junk | 20 | 3 | 124 | 0,36 |
| `fossil` | rock | 40 | 5 | 144 | 0,42 |

Vàng cổ dễ kẹp hơn pha lê nhưng kéo lâu hơn. Hóa thạch nặng ngang vàng cổ, còn sọ khủng long nhẹ hơn nhưng chỉ đáng $20. Các vật dùng quy tắc kéo, âm thanh và hiệu ứng cửa hàng theo nhóm sẵn có.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Vàng cổ / pha lê / sọ / hóa thạch | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 2-1 | 28100014 | 30 | 2,20 | 2200 / 3350 / 4250 | 24 | 4 / 0 / 3 / 2 | 2 | Hai món vàng cổ ngắm được ngay, chưa có chuột hay TNT. |
| 2-2 | 28200141 | 27 | 2,20 | 2400 / 3500 / 4500 | 26 | 2 / 4 / 3 / 2 | 1 | Hai trong bốn viên pha lê có đường ngắm thẳng. |
| 2-3 | 28300027 | 29 | 2,15 | 2500 / 3300 / 4200 | 27 | 3 / 3 / 4 / 5 | 3 | Thêm hai giây và hạ mốc sao cao vì có 14 vật cản, gồm năm hóa thạch. |
| 2-4 | 28400438 | 28 | 2,12 | 2600 / 3700 / 4600 | 28 | 3 / 3 / 3 / 3 | 2 | Ba chuột chũi cắt ngang đường ngắm. |
| 2-5 | 28500141 | 27 | 2,10 | 2700 / 3850 / 4750 | 27 | 4 / 3 / 3 / 3 | 2 | Bốn thùng TNT, có thể ngắm trúng cụm nổ lan. Vàng/ngọc lộ thiên vừa đủ qua màn. |
| 2-6 | 28600047 | 24 | 2,05 | 2900 / 3900 / 4800 | 29 | 2 / 4 / 3 / 3 | 1 | Ba chuột ngọc cho điểm cao nhưng không bắt buộc. Đồng hồ +10 giây đặc biệt hữu ích ở màn này. |
| 2-7 | 28700176 | 22 | 2,05 | 3000 / 4000 / 4850 | 29 | 4 / 4 / 2 / 3 | 2 | Ba TNT, hai chuột thường, một chuột ngọc. Vàng/ngọc ngắm thẳng chỉ dư $100. |

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` khởi tạo lại `LevelSim` với seed bố cục cố định, RNG túi = seed + 101 (Sa Mạc không có túi bí ẩn). Seed hành vi **1–250** lặp lại cho từng nhóm. Chỉ thay thời điểm bấm, không thay bố cục. Mỗi nhóm phải có đủ 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc và chuột vẫn chuyển động nhưng đồng hồ chưa chạy. Tính cả lượt kéo đã bắt đầu khi hết giờ. Không mô phỏng khả năng quan sát của người chơi, hiệu ứng gió cát trên màn hình hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá, sọ và TNT, trễ thêm 1–10 bước mới bấm. Bot không biết vị trí tương lai của chuột.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ hay hồi sinh. Tiền là số thu trong màn, không cộng ví hay trừ giá mua. Trung vị lấy trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” chỉ tính vàng và ngọc tĩnh có dải góc trống ít nhất 3,5° lúc sinh. Kiểm tra lại sau mở đầu cho cùng số tiền ở cả bảy seed. Không tính chuột ngọc, kể cả khi chưa có vật cản. Các seed đều hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu.
- Unit test bot nền vẫn yêu cầu thắng ít nhất 27/30 lượt với seed gốc `i × 7919` (`i` từ 0 đến 29), điểm ở chỉ số 15 sau sắp xếp lớn hơn 1,3 lần mục tiêu. Trình sinh có thể thử seed kế tiếp nên đây không nhất thiết là 30 bố cục khác nhau. Test còn kiểm tra thắng và thả hơn 5 lần trên seed công bố, cũng như có ít nhất một lượt ngắm đạt ba sao không đồ trong 250 seed hành vi. Ví dụ seed hành vi đạt ba sao theo thứ tự 2-1 đến 2-7: **14, 1, 2, 2, 25, 7, 8**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 2-1 | 28100014 | 2200 | 2200 | Ngẫu nhiên | Không | 250 | 250 | 37.2% | 157 / 87 / 6 / 0 | 2035 |
| 2-1 | 28100014 | 2200 | 2200 | Ngẫu nhiên | Có | 250 | 250 | 80.0% | 50 / 135 / 54 / 11 | 2870 |
| 2-1 | 28100014 | 2200 | 2200 | Có ngắm | Không | 250 | 250 | 99.2% | 2 / 94 / 116 / 38 | 3565 |
| 2-1 | 28100014 | 2200 | 2200 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 19 / 57 / 174 | 4515 |
| 2-2 | 28200141 | 2400 | 2700 | Ngẫu nhiên | Không | 250 | 250 | 33.6% | 166 / 79 / 5 / 0 | 1995 |
| 2-2 | 28200141 | 2400 | 2700 | Ngẫu nhiên | Có | 250 | 250 | 69.2% | 77 / 137 / 34 / 2 | 2740 |
| 2-2 | 28200141 | 2400 | 2700 | Có ngắm | Không | 250 | 250 | 98.4% | 4 / 65 / 147 / 34 | 3815 |
| 2-2 | 28200141 | 2400 | 2700 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 7 / 71 / 171 | 5115 |
| 2-3 | 28300027 | 2500 | 2600 | Ngẫu nhiên | Không | 250 | 250 | 29.6% | 176 / 72 / 2 / 0 | 1950 |
| 2-3 | 28300027 | 2500 | 2600 | Ngẫu nhiên | Có | 250 | 250 | 66.8% | 83 / 119 / 48 / 0 | 2720 |
| 2-3 | 28300027 | 2500 | 2600 | Có ngắm | Không | 250 | 250 | 93.2% | 17 / 88 / 122 / 23 | 3335 |
| 2-3 | 28300027 | 2500 | 2600 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 22 / 69 / 158 | 4300 |
| 2-4 | 28400438 | 2600 | 2750 | Ngẫu nhiên | Không | 250 | 250 | 28.0% | 180 / 68 / 2 / 0 | 2115 |
| 2-4 | 28400438 | 2600 | 2750 | Ngẫu nhiên | Có | 250 | 250 | 64.0% | 90 / 115 / 45 / 0 | 2920 |
| 2-4 | 28400438 | 2600 | 2750 | Có ngắm | Không | 250 | 250 | 93.6% | 16 / 89 / 118 / 27 | 3840 |
| 2-4 | 28400438 | 2600 | 2750 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 14 / 65 / 170 | 4940 |
| 2-5 | 28500141 | 2700 | 2700 | Ngẫu nhiên | Không | 250 | 250 | 25.2% | 187 / 60 / 3 / 0 | 2245 |
| 2-5 | 28500141 | 2700 | 2700 | Ngẫu nhiên | Có | 250 | 250 | 55.2% | 112 / 110 / 26 / 2 | 2950 |
| 2-5 | 28500141 | 2700 | 2700 | Có ngắm | Không | 250 | 250 | 90.8% | 23 / 104 / 108 / 15 | 3840 |
| 2-5 | 28500141 | 2700 | 2700 | Có ngắm | Có | 250 | 250 | 98.8% | 3 / 47 / 85 / 115 | 4650 |
| 2-6 | 28600047 | 2900 | 2950 | Ngẫu nhiên | Không | 250 | 250 | 22.8% | 193 / 57 / 0 / 0 | 2245 |
| 2-6 | 28600047 | 2900 | 2950 | Ngẫu nhiên | Có | 250 | 250 | 71.2% | 72 / 118 / 57 / 3 | 3280 |
| 2-6 | 28600047 | 2900 | 2950 | Có ngắm | Không | 250 | 250 | 90.4% | 24 / 122 / 91 / 13 | 3755 |
| 2-6 | 28600047 | 2900 | 2950 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 10 / 64 / 176 | 5210 |
| 2-7 | 28700176 | 3000 | 3100 | Ngẫu nhiên | Không | 250 | 250 | 13.6% | 216 / 34 / 0 / 0 | 2155 |
| 2-7 | 28700176 | 3000 | 3100 | Ngẫu nhiên | Có | 250 | 250 | 53.2% | 117 / 102 / 29 / 2 | 3035 |
| 2-7 | 28700176 | 3000 | 3100 | Có ngắm | Không | 250 | 250 | 88.0% | 30 / 117 / 96 / 7 | 3885 |
| 2-7 | 28700176 | 3000 | 3100 | Có ngắm | Có | 250 | 250 | 97.6% | 6 / 19 / 74 / 151 | 4950 |
