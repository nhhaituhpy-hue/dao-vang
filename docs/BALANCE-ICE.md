# Cân bằng Hang Băng — 7.000 lượt mô phỏng

Không mua đồ, tỷ lệ thắng giảm đều từ 3-1 đến 3-7: **30% xuống 8%** khi bấm ngẫu nhiên, **100% xuống 88,4%** khi có ngắm. Bot có ngắm đạt ba sao ở cả bảy màn mà không dùng vật phẩm. Riêng 3-7, bot này đạt ba sao 7/250 lượt không đồ và 160/250 lượt có đồ. Đây là kết quả mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- ice
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts tests/unit/ice.test.ts
```

Lệnh đầu chỉ đo `ice-1` đến `ice-7`. Dùng `npm run balance -- desert` hoặc `npm run balance -- meadow` để đối chiếu từng thế giới trước. `npm run balance` đo tất cả màn chính thức, không tính demo. Các lượt trong unit test không cộng vào 7.000 lượt trên.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `ice-crystal` | gem | 1100 | 2 | 130 | 0,40 |
| `diamond-pink` | gem | 950 | 1 | 96 | 0,37 |
| `opal` | gem | 700 | 1 | 100 | 0,38 |

Chỉ `ice-crystal` có vỏ băng. Với móc thường, lần chạm đầu phá vỏ, càng thu về rỗng và không được tiền. Thả trúng lại mới lấy được $1100. Kim cương hồng và opal chỉ cần một lần kéo, thích hợp khi sắp hết giờ.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Ngọc băng / kim cương hồng / opal | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 3-1 | 29102756 | 25 | 2,20 | 3100 / 4500 / 5500 | 25 | 3 / 0 / 6 | 2 | Viên băng ngay dưới móc có dải ngắm 25,5°. Không có chuột hay TNT. |
| 3-2 | 29200151 | 22 | 2,15 | 3200 / 4600 / 5650 | 25 | 4 / 3 / 3 | 1 | Có thể nhắm thẳng hai kim cương hồng và một opal để lấy $2600. |
| 3-3 | 29302518 | 23 | 2,12 | 3300 / 4700 / 5800 | 30 | 3 / 4 / 3 | 3 | Thêm một giây vì có bốn đá lớn, sáu đá nhỏ và hai khúc xương. Vàng/ngọc ngắm thẳng chỉ dư $50. |
| 3-4 | 29400708 | 21 | 2,10 | 3400 / 4750 / 5900 | 27 | 4 / 4 / 3 | 2 | Ba chuột chũi chạy ngang. Một viên băng có dải ngắm 35,5° sau mở đầu. |
| 3-5 | 29500446 | 21 | 2,05 | 3500 / 4800 / 6000 | 27 | 4 / 4 / 3 | 2 | Bốn thùng TNT, trong đó có thể ngắm trực tiếp một thùng gây nổ lan. |
| 3-6 | 29602011 | 18 | 2,02 | 3600 / 4850 / 6100 | 30 | 4 / 4 / 4 | 1 | Ba chuột ngọc. Ba kim cương hồng, một vàng lớn và một túi vàng lộ thiên đã đủ qua màn. |
| 3-7 | 29702311 | 18 | 2,00 | 3700 / 4900 / 6300 | 27 | 3 / 4 / 3 | 2 | Ba TNT, hai chuột thường và một chuột ngọc. Có thể nhắm hai viên băng, nhưng vàng/ngọc không đóng băng đã dư $100. |

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` tạo lại `LevelSim` với bố cục cố định và RNG túi = seed bố cục + 101 (Hang Băng không có túi bí ẩn). Seed hành vi **1–250** chỉ thay đổi thời điểm bấm. Mỗi nhóm có đủ 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc và chuột vẫn chuyển động nhưng đồng hồ chưa chạy. Nếu hết giờ khi đã kẹp vật, lượt kéo đó vẫn được tính. Không mô phỏng hình ảnh hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá, xương và TNT, trễ thêm 1–10 bước mới bấm. Bot không biết vị trí tương lai của chuột và không có chiến thuật riêng để nhắm lại viên vừa phá băng.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ, bom khai mỏ hay hồi sinh. Tiền chỉ tính số thu trong màn. Trung vị lấy trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” tính vàng và ngọc tĩnh không đóng băng có dải góc trống ít nhất 3,5° lúc sinh. `exposedValue` không cộng ngọc băng hay chuột ngọc. Cả bảy seed đều hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu. Sau mở đầu, giá trị ngắm thẳng không đổi và mỗi màn có ít nhất một viên băng ngắm được ngay.
- Ở 3-1, sau 132 bước mở đầu, thả tại 90° sẽ trúng viên băng gần tọa độ (994, 581). Test thả lần nữa ngay khi móc trở về trạng thái đung đưa, kiểm tra đúng viên đó còn tại chỗ sau lần đầu và tiền tăng từ $0 lên $1100 sau lần thứ hai.
- Bot nền vẫn phải thắng ít nhất 27/30 lượt với seed gốc `i × 7919` (`i` từ 0 đến 29), điểm ở chỉ số 15 sau sắp xếp lớn hơn 1,3 lần mục tiêu. Trình sinh có thể thử seed kế tiếp nên không nhất thiết có 30 bố cục khác nhau. Test còn kiểm tra thắng và thả hơn 5 lần trên seed công bố. Các seed hành vi đầu tiên đạt ba sao có ngắm, không đồ từ 3-1 đến 3-7 là **1, 2, 3, 14, 19, 106, 14**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 3-1 | 29102756 | 3100 | 3300 | Ngẫu nhiên | Không | 250 | 250 | 30.0% | 175 / 74 / 1 / 0 | 2660 |
| 3-1 | 29102756 | 3100 | 3300 | Ngẫu nhiên | Có | 250 | 250 | 76.4% | 59 / 151 / 32 / 8 | 3760 |
| 3-1 | 29102756 | 3100 | 3300 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 108 / 111 / 31 | 4557.5 |
| 3-1 | 29102756 | 3100 | 3300 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 8 / 77 / 165 | 5935 |
| 3-2 | 29200151 | 3200 | 3600 | Ngẫu nhiên | Không | 250 | 250 | 28.4% | 179 / 70 / 1 / 0 | 2710 |
| 3-2 | 29200151 | 3200 | 3600 | Ngẫu nhiên | Có | 250 | 250 | 74.8% | 63 / 146 / 33 / 8 | 3765 |
| 3-2 | 29200151 | 3200 | 3600 | Có ngắm | Không | 250 | 250 | 98.0% | 5 / 124 / 84 / 37 | 4577.5 |
| 3-2 | 29200151 | 3200 | 3600 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 8 / 35 / 207 | 6620 |
| 3-3 | 29302518 | 3300 | 3350 | Ngẫu nhiên | Không | 250 | 250 | 22.8% | 193 / 56 / 1 / 0 | 2640 |
| 3-3 | 29302518 | 3300 | 3350 | Ngẫu nhiên | Có | 250 | 250 | 64.8% | 88 / 145 / 17 / 0 | 3555 |
| 3-3 | 29302518 | 3300 | 3350 | Có ngắm | Không | 250 | 250 | 96.4% | 9 / 104 / 101 / 36 | 4815 |
| 3-3 | 29302518 | 3300 | 3350 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 9 / 41 / 200 | 6512.5 |
| 3-4 | 29400708 | 3400 | 3500 | Ngẫu nhiên | Không | 250 | 250 | 20.8% | 198 / 51 / 1 / 0 | 2590 |
| 3-4 | 29400708 | 3400 | 3500 | Ngẫu nhiên | Có | 250 | 250 | 59.6% | 101 / 105 / 41 / 3 | 3680 |
| 3-4 | 29400708 | 3400 | 3500 | Có ngắm | Không | 250 | 250 | 93.6% | 16 / 118 / 102 / 14 | 4700 |
| 3-4 | 29400708 | 3400 | 3500 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 8 / 70 / 172 | 6490 |
| 3-5 | 29500446 | 3500 | 3750 | Ngẫu nhiên | Không | 250 | 250 | 18.8% | 203 / 44 / 3 / 0 | 2750 |
| 3-5 | 29500446 | 3500 | 3750 | Ngẫu nhiên | Có | 250 | 250 | 55.2% | 112 / 109 / 28 / 1 | 3660 |
| 3-5 | 29500446 | 3500 | 3750 | Có ngắm | Không | 250 | 250 | 89.2% | 27 / 68 / 143 / 12 | 4855 |
| 3-5 | 29500446 | 3500 | 3750 | Có ngắm | Có | 250 | 250 | 98.0% | 5 / 27 / 107 / 111 | 5940 |
| 3-6 | 29602011 | 3600 | 3700 | Ngẫu nhiên | Không | 250 | 250 | 12.8% | 218 / 31 / 1 / 0 | 2740 |
| 3-6 | 29602011 | 3600 | 3700 | Ngẫu nhiên | Có | 250 | 250 | 69.2% | 77 / 124 / 47 / 2 | 4080 |
| 3-6 | 29602011 | 3600 | 3700 | Có ngắm | Không | 250 | 250 | 88.8% | 28 / 117 / 99 / 6 | 4740 |
| 3-6 | 29602011 | 3600 | 3700 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 2 / 26 / 222 | 7150 |
| 3-7 | 29702311 | 3700 | 3800 | Ngẫu nhiên | Không | 250 | 250 | 8.0% | 230 / 20 / 0 / 0 | 2265 |
| 3-7 | 29702311 | 3700 | 3800 | Ngẫu nhiên | Có | 250 | 250 | 35.6% | 161 / 74 / 15 / 0 | 3350 |
| 3-7 | 29702311 | 3700 | 3800 | Có ngắm | Không | 250 | 250 | 88.4% | 29 / 102 / 112 / 7 | 4785 |
| 3-7 | 29702311 | 3700 | 3800 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 11 / 77 / 160 | 6655 |
