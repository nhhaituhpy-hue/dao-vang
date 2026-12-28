# Cân bằng Rừng Sâu — 7.000 lượt mô phỏng

Không mua đồ, tỷ lệ thắng giảm đều từ 4-1 đến 4-7: **30,4% xuống 7,6%** khi bấm ngẫu nhiên, **99,6% xuống 85,2%** khi có ngắm. Bot có ngắm đạt ba sao ở cả bảy màn mà không cần đồ. Màn khó lấy ba sao nhất là 4-6 (3/250 lượt không đồ), còn màn khó qua nhất là 4-7 (213/250 lượt thắng). Đây là kết quả mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- jungle
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts
```

Lệnh đầu chỉ đo `jungle-1` đến `jungle-7`. Thay `jungle` bằng `meadow`, `desert` hoặc `ice` để đối chiếu. `npm run balance` đo tất cả màn chính thức, không tính demo. Những lượt trong unit test không cộng vào 7.000 lượt trên.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `emerald` | gem | 1200 | 1 | 100 | 0,38 |
| `mushroom` | plant | 0 | 1 | 108 | 0,39 |
| `lotus` | plant | 0 | 1 | 108 | 0,40 |

Ngọc lục bảo chỉ cần một lần kéo. Nấm và sen có hiệu lực khi về đến tời, không trả tiền và ngắt chuỗi combo. Nấm làm móc đung đưa chậm trong 6 giây (cộng dồn tối đa 12 giây), không làm chậm đồng hồ. Mỗi hoa sen cộng 4 giây. Nếu đã kẹp được sen trước khi hết giờ, kéo về vẫn được cộng giờ.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Ngọc lục bảo / nấm / sen | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 4-1 | 30102974 | 22 | 2,20 | 3800 / 5800 / 7200 | 22 | 4 / 1 / 1 | 2 | Thả ngay sau mở đầu sẽ trúng sen. Có thể ngắm thẳng nấm và ba viên ngọc lục bảo. Không có chuột hay TNT. |
| 4-2 | 30201286 | 21 | 2,15 | 4000 / 5900 / 7400 | 25 | 5 / 2 / 1 | 1 | Một cây nấm có dải ngắm 25,5°, cạnh viên ngọc ở mé trái. |
| 4-3 | 30300718 | 21 | 2,12 | 4200 / 6000 / 7600 | 27 | 6 / 1 / 1 | 3 | Ba đá lớn và năm đá nhỏ. Ba ngọc lục bảo và một kim cương ngắm thẳng vừa đủ $4200. |
| 4-4 | 30400013 | 19 | 2,10 | 4400 / 6100 / 7800 | 26 | 7 / 1 / 1 | 2 | Hai chuột chũi chạy ngang. Viên ngọc gần giữa hố có dải ngắm 26,5° sau mở đầu. |
| 4-5 | 30503150 | 20 | 2,05 | 4600 / 6200 / 8000 | 26 | 8 / 1 / 1 | 2 | Thêm một giây vì có bốn thùng TNT. Nổ dây chuyền có thể phá cả sen lẫn ngọc. Giá trị ngắm thẳng chỉ dư $100. |
| 4-6 | 30600012 | 17 | 2,02 | 4800 / 6300 / 8200 | 27 | 9 / 1 / 1 | 1 | Có ba chuột ngọc, nhưng bốn viên ngọc lục bảo ngắm thẳng đã đủ qua màn. |
| 4-7 | 30702816 | 17 | 2,00 | 5000 / 6400 / 8400 | 27 | 10 / 1 / 1 | 2 | Ba TNT, một chuột thường và một chuột ngọc. Sen có dải ngắm 25° giữa hai viên ngọc. |

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` tạo lại `LevelSim` với seed bố cục cố định và seed túi = seed bố cục + 101 (Rừng Sâu không có túi bí ẩn). Seed hành vi **1–250** chỉ thay đổi thời điểm bấm. Mỗi nhóm có đủ 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc và chuột vẫn chuyển động nhưng đồng hồ chưa chạy. Nếu hết giờ khi đã kẹp vật, lượt kéo đó vẫn được tính. Không mô phỏng hình ảnh hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá và TNT, trễ thêm 1–10 bước mới bấm. Bot không biết vị trí tương lai của chuột và không có chiến thuật riêng để lấy sen hay nấm.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ, bom khai mỏ hay hồi sinh. Điểm chỉ tính tiền thu trong màn. Trung vị là trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” tính vàng và ngọc tĩnh có dải góc trống ít nhất 3,5° lúc sinh. Không tính chuột ngọc, sen hay nấm. Cả bảy seed đều hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu. Sau mở đầu, giá trị ngắm thẳng không đổi và mỗi màn có ít nhất một viên ngọc lục bảo ngắm được ngay.
- Ở 4-1, thả tại 90° sau 132 bước mở đầu sẽ trúng sen gần tọa độ (948, 451), dải ngắm theo `aimSpan` rộng 35,5°. Test kiểm tra sen được thu, tiền vẫn là $0 và đồng hồ tăng 4 giây sau khi trừ thời gian kéo. Viên ngọc gần (1116, 453) có dải ngắm 27°.
- Bot nền phải thắng ít nhất 27/30 lượt và điểm ở chỉ số 15 sau khi sắp xếp phải lớn hơn 1,3 lần mục tiêu. Bài cũ thử seed gốc `i × 7919` (`i` từ 0 đến 29); các lượt có thể trùng bố cục khi trình sinh thử seed tiếp theo. Bài bổ sung bắt đầu từ 0 rồi lấy seed thực tế vừa sinh cộng 1 làm mốc tiếp theo, bảo đảm **30 bố cục khác nhau** mỗi màn. Cả hai bài đều đạt 30/30 trên từng màn, không tăng giới hạn 60 lần thử.
- Trên seed công bố, bot nền phải thắng và thả hơn 5 lần. Các seed hành vi đầu tiên đạt ba sao có ngắm, không đồ từ 4-1 đến 4-7 là **14, 2, 3, 33, 2, 15, 29**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 4-1 | 30102974 | 3800 | 4250 | Ngẫu nhiên | Không | 250 | 250 | 30.4% | 174 / 72 / 4 / 0 | 3190 |
| 4-1 | 30102974 | 3800 | 4250 | Ngẫu nhiên | Có | 250 | 250 | 75.6% | 61 / 150 / 38 / 1 | 4640 |
| 4-1 | 30102974 | 3800 | 4250 | Có ngắm | Không | 250 | 250 | 99.6% | 1 / 51 / 157 / 41 | 6580 |
| 4-1 | 30102974 | 3800 | 4250 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 5 / 63 / 182 | 7700 |
| 4-2 | 30201286 | 4000 | 4250 | Ngẫu nhiên | Không | 250 | 250 | 24.8% | 188 / 61 / 1 / 0 | 3240 |
| 4-2 | 30201286 | 4000 | 4250 | Ngẫu nhiên | Có | 250 | 250 | 70.8% | 73 / 146 / 30 / 1 | 4630 |
| 4-2 | 30201286 | 4000 | 4250 | Có ngắm | Không | 250 | 250 | 98.4% | 4 / 118 / 106 / 22 | 5940 |
| 4-2 | 30201286 | 4000 | 4250 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 14 / 100 / 136 | 7665 |
| 4-3 | 30300718 | 4200 | 5100 | Ngẫu nhiên | Không | 250 | 250 | 23.2% | 192 / 55 / 3 / 0 | 3555 |
| 4-3 | 30300718 | 4200 | 5100 | Ngẫu nhiên | Có | 250 | 250 | 66.0% | 85 / 132 / 32 / 1 | 4675 |
| 4-3 | 30300718 | 4200 | 5100 | Có ngắm | Không | 250 | 250 | 95.6% | 11 / 128 / 100 / 11 | 5890 |
| 4-3 | 30300718 | 4200 | 5100 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 14 / 82 / 154 | 7670 |
| 4-4 | 30400013 | 4400 | 5200 | Ngẫu nhiên | Không | 250 | 250 | 20.0% | 200 / 50 / 0 / 0 | 3460 |
| 4-4 | 30400013 | 4400 | 5200 | Ngẫu nhiên | Có | 250 | 250 | 70.0% | 75 / 135 / 39 / 1 | 4955 |
| 4-4 | 30400013 | 4400 | 5200 | Có ngắm | Không | 250 | 250 | 94.0% | 15 / 105 / 112 / 18 | 6165 |
| 4-4 | 30400013 | 4400 | 5200 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 10 / 60 / 180 | 8250 |
| 4-5 | 30503150 | 4600 | 4700 | Ngẫu nhiên | Không | 250 | 250 | 11.6% | 221 / 24 / 5 / 0 | 3060 |
| 4-5 | 30503150 | 4600 | 4700 | Ngẫu nhiên | Có | 250 | 250 | 46.0% | 135 / 97 / 17 / 1 | 4430 |
| 4-5 | 30503150 | 4600 | 4700 | Có ngắm | Không | 250 | 250 | 90.4% | 24 / 121 / 94 / 11 | 5945 |
| 4-5 | 30503150 | 4600 | 4700 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 25 / 115 / 109 | 7710 |
| 4-6 | 30600012 | 4800 | 5300 | Ngẫu nhiên | Không | 250 | 250 | 10.4% | 224 / 23 / 3 / 0 | 3240 |
| 4-6 | 30600012 | 4800 | 5300 | Ngẫu nhiên | Có | 250 | 250 | 56.4% | 109 / 104 / 35 / 2 | 4940 |
| 4-6 | 30600012 | 4800 | 5300 | Có ngắm | Không | 250 | 250 | 86.4% | 34 / 120 / 93 / 3 | 6105 |
| 4-6 | 30600012 | 4800 | 5300 | Có ngắm | Có | 250 | 250 | 99.6% | 1 / 10 / 67 / 172 | 8690 |
| 4-7 | 30702816 | 5000 | 5250 | Ngẫu nhiên | Không | 250 | 250 | 7.6% | 231 / 17 / 2 / 0 | 3380 |
| 4-7 | 30702816 | 5000 | 5250 | Ngẫu nhiên | Có | 250 | 250 | 51.6% | 121 / 95 / 30 / 4 | 5000 |
| 4-7 | 30702816 | 5000 | 5250 | Có ngắm | Không | 250 | 250 | 85.2% | 37 / 123 / 81 / 9 | 6150 |
| 4-7 | 30702816 | 5000 | 5250 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 13 / 82 / 153 | 8785 |
