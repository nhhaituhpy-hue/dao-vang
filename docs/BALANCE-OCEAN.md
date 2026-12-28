# Cân bằng Đáy Biển — 7.000 lượt mô phỏng

Không mua đồ, tỷ lệ thắng giảm đều từ 5-1 đến 5-7: **53,6% xuống 9,6%** khi bấm ngẫu nhiên, **100% xuống 69,2%** khi có ngắm. Bước giảm lớn nhất khi bấm ngẫu nhiên là từ 5-2 sang 5-3, lúc xuất hiện thủy lôi. Bot có ngắm đạt ba sao ở cả bảy màn mà không cần đồ. Màn khó nhất là 5-7: 173/250 lượt thắng, trong đó 4 lượt đạt ba sao. Đây là số liệu mô phỏng, không phải tỷ lệ thắng của người chơi thật.

## Chạy lại

Từ thư mục dự án, sau khi cài phụ thuộc:

```sh
npm run balance -- ocean
npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts
```

Lệnh đầu chỉ đo `ocean-1` đến `ocean-7`. Thay `ocean` bằng `jungle` để đối chiếu với Rừng Sâu. `npm run balance` đo tất cả màn chính thức, không tính demo. Các lượt trong unit test không cộng vào 7.000 lượt trên.

## Thông số

| ID vật | Nhóm | Giá ($) | Trọng lượng | Kích thước | Tỷ lệ bán kính |
|---|---|---:|---:|---:|---:|
| `pearl` | gem | 1500 | 1 | 100 | 0,38 |
| `sea-coin` | gold | 450 | 1 | 144 | 0,28 |
| `chest` | treasure | 1800 | 5 | 166 | 0,40 |
| `sea-mine` | tnt | 0 | 0 | 112 | 0,36 |

Rương trả nhiều hơn ngọc trai $300 nhưng nặng hơn, nên kéo rương ở xa tốn thời gian. Xu cổ dao động ngang theo chu kỳ 4,4 giây, biên độ tối đa 48 px tùy khoảng trống. Thủy lôi dùng chung luật nổ dây chuyền với TNT.

| Màn | Seed | Giây | Chu kỳ móc (s) | 1 / 2 / 3 sao ($) | Tổng vật | Ngọc trai / xu / rương / thủy lôi | Thuốc nổ miễn phí | Điểm cần chú ý |
|---|---:|---:|---:|---|---:|---|---:|---|
| 5-1 | 31105903 | 21 | 2,20 | 5100 / 7600 / 9300 | 21 | 6 / 3 / 1 / 0 | 2 | Thả thẳng xuống ngay sau mở đầu để lấy rương. Ba ngọc trai cũng ngắm được ngay. |
| 5-2 | 31200836 | 20 | 2,15 | 5300 / 7800 / 9500 | 24 | 7 / 5 / 1 / 0 | 1 | Xu gần (910, 510) có dải ngắm 26,5° sau mở đầu. Có thể bỏ qua xu và nhắm bốn viên ngọc. |
| 5-3 | 31300471 | 20 | 2,12 | 5500 / 8000 / 9700 | 24 | 8 / 3 / 1 / 2 | 2 | Thủy lôi bên phải có dải ngắm 18°. Bốn ngọc trai ngắm thẳng trị giá $6000. |
| 5-4 | 31400467 | 19 | 2,10 | 5700 / 8200 / 9900 | 30 | 10 / 3 / 1 / 3 | 3 | Năm đá nhỏ, ba đá lớn. Viên ngọc gần (974, 461) có dải ngắm 31,5°. |
| 5-5 | 31500105 | 19 | 2,05 | 5900 / 8400 / 10100 | 27 | 10 / 3 / 1 / 4 | 2 | Có thể nhắm riêng từng quả trong cặp thủy lôi bên phải. Chạm một quả sẽ kích nổ quả kia. |
| 5-6 | 31600118 | 17 | 2,02 | 6100 / 8600 / 10300 | 27 | 10 / 4 / 2 / 2 | 1 | Bớt hai giây. Năm viên ngọc ngắm thẳng đã đủ qua màn, không cần kéo rương. |
| 5-7 | 31700167 | 16 | 2,00 | 6300 / 8800 / 10500 | 30 | 11 / 4 / 2 / 4 | 2 | Bốn ngọc trai và túi vàng đủ $6350; thêm vàng vừa $150 thì tổng ngắm thẳng là $6500. |

## Giả định và kiểm tra

- Mỗi màn có 2 cách chơi × 2 bộ đồ × 250 lượt. `tests/bots.ts` tạo lại `LevelSim` với seed bố cục cố định và seed túi = seed bố cục + 101 (Đáy Biển không có túi bí ẩn). Seed hành vi **1–250** chỉ đổi thời điểm bấm. Mỗi nhóm có 250 chuỗi bấm khác nhau.
- Mỗi bước dài 1/60 giây. Trong 132 bước mở đầu, móc và xu vẫn chuyển động nhưng đồng hồ chưa chạy. Nếu hết giờ khi đã kẹp vật, lượt kéo đó vẫn được tính. Không mô phỏng hình ảnh hay thao tác UI.
- Ngẫu nhiên: đợi 18–180 bước khi móc đung đưa rồi bấm. Có ngắm: định hướng 12–36 bước, xét vật đầu tiên theo giá trị và thời gian kéo, tránh đá và thủy lôi, trễ thêm 1–10 bước mới bấm. Bot không dự đoán vị trí tương lai của xu.
- Không đồ: không mua gì. Có đồ: nước tăng lực (sức kéo ×1,5 có giới hạn) và một đồng hồ cát (+10 giây khi còn dưới 3 giây), tổng $400. Cả hai không dùng thuốc nổ, bom khai mỏ hay hồi sinh. Điểm chỉ tính tiền thu trong màn. Trung vị là trung bình hai điểm giữa, tính cả lượt thua. Phân bố sao ghi số lượt.
- “Ngắm thẳng” chỉ tính vàng và ngọc tĩnh có dải góc trống ít nhất 3,5° lúc sinh, **không tính xu trôi hay rương**. Cả bảy seed hợp lệ ngay lần sinh đầu, tổng giá trị ít nhất 1,8 lần chỉ tiêu. Hết 2,2 giây mở đầu, xu trở về vị trí gốc, giá trị ngắm thẳng không đổi và mỗi màn có ít nhất ba viên ngọc trai ngắm được ngay.
- Kiểm tra riêng trọn chu kỳ khi chưa thả càng: 264 bước ở 60 Hz, bắt đầu sau 132 bước mở đầu. Xu không chạm chồng lên vật khác. Ở 5-4, xu tạm che một viên ngọc trong hai khoảng dài 3 bước mỗi khoảng: giá trị ngắm thẳng còn 5.400$ thay vì 6.900$ (chỉ tiêu 5.700$). Đây là cửa sổ ngắm thay đổi theo dòng nước, không phải ngọc biến mất. Sáu màn khác luôn đủ tiền ngắm thẳng trong phép đo này. Các con số trong bảng dưới dùng thời điểm sinh, không phải giá trị nhỏ nhất trong chu kỳ.
- Ở 5-1, thả tại 90° sau mở đầu sẽ trúng rương gần (964, 468), dải ngắm theo `aimSpan` rộng 43°. Sau 26 bước, móc đung đưa lại và người chơi có $1800. Ở 5-5, cả hai thủy lôi gần (1396, 645) và (1466, 556) đều có dải ngắm 12° và nằm trong tầm nổ của nhau. Test kiểm tra `tntChain` trên chính các thủy lôi ngắm thẳng sau mở đầu.
- Bot nền phải thắng ít nhất 27/30 lượt và điểm ở chỉ số 15 sau khi sắp xếp phải lớn hơn 1,3 lần mục tiêu. Bài cũ thử seed gốc `i × 7919` (`i` từ 0 đến 29); các lượt có thể trùng bố cục khi trình sinh thử seed tiếp theo. Bài bổ sung bắt đầu từ 0 rồi lấy seed thực tế vừa sinh cộng 1 làm mốc tiếp theo, bảo đảm **30 bố cục khác nhau** mỗi màn. Cả hai bài đều đạt 30/30 trên từng màn. Số lần thử tối đa để sinh một bố cục là 58 ở 5-5, không tăng giới hạn 60.
- Đã kiểm tra thêm 30 bố cục khác nhau của từng màn trong trọn 264 bước dòng nước (210 bố cục, 55.440 bước, chưa thả càng). Không có xu vượt khỏi góc ngắm hay chồng vật khác. Ba seed phụ `372207`, `395966` (5-1) và `1401678` (5-3) kiểm tra hồi quy làm tròn ở hai mép góc trong `tests/unit/ocean.test.ts`. Chạy `npm test -- tests/unit/ocean.test.ts` để kiểm tra các mép góc, trọn chu kỳ trên 210 bố cục phụ và bảy màn chính thức, khoảng che ngọc 5-4 và tương tác trang bị.
- Trên seed công bố, bot nền phải thắng và thả hơn 5 lần. Các seed hành vi đầu tiên đạt ba sao có ngắm, không đồ từ 5-1 đến 5-7 là **1, 1, 6, 7, 4, 1, 13**.

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 5-1 | 31105903 | 5100 | 5400 | Ngẫu nhiên | Không | 250 | 250 | 53.6% | 116 / 127 / 7 / 0 | 5195 |
| 5-1 | 31105903 | 5100 | 5400 | Ngẫu nhiên | Có | 250 | 250 | 87.2% | 32 / 176 / 34 / 8 | 6470 |
| 5-1 | 31105903 | 5100 | 5400 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 64 / 132 / 54 | 8510 |
| 5-1 | 31105903 | 5100 | 5400 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 2 / 53 / 195 | 9940 |
| 5-2 | 31200836 | 5300 | 6550 | Ngẫu nhiên | Không | 250 | 250 | 44.4% | 139 / 106 / 5 / 0 | 4930 |
| 5-2 | 31200836 | 5300 | 6550 | Ngẫu nhiên | Có | 250 | 250 | 86.4% | 34 / 151 / 54 / 11 | 6800 |
| 5-2 | 31200836 | 5300 | 6550 | Có ngắm | Không | 250 | 250 | 98.4% | 4 / 88 / 108 / 50 | 8150 |
| 5-2 | 31200836 | 5300 | 6550 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 6 / 40 / 204 | 10950 |
| 5-3 | 31300471 | 5500 | 6000 | Ngẫu nhiên | Không | 250 | 250 | 22.8% | 193 / 57 / 0 / 0 | 4510 |
| 5-3 | 31300471 | 5500 | 6000 | Ngẫu nhiên | Có | 250 | 250 | 57.2% | 107 / 116 / 27 / 0 | 6080 |
| 5-3 | 31300471 | 5500 | 6000 | Có ngắm | Không | 250 | 250 | 97.2% | 7 / 85 / 132 / 26 | 8370 |
| 5-3 | 31300471 | 5500 | 6000 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 9 / 58 / 183 | 10130 |
| 5-4 | 31400467 | 5700 | 6900 | Ngẫu nhiên | Không | 250 | 250 | 21.6% | 196 / 52 / 2 / 0 | 4355 |
| 5-4 | 31400467 | 5700 | 6900 | Ngẫu nhiên | Có | 250 | 250 | 72.8% | 68 / 134 / 37 / 11 | 6950 |
| 5-4 | 31400467 | 5700 | 6900 | Có ngắm | Không | 250 | 250 | 92.4% | 19 / 130 / 75 / 26 | 7800 |
| 5-4 | 31400467 | 5700 | 6900 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 21 / 64 / 165 | 10840 |
| 5-5 | 31500105 | 5900 | 7500 | Ngẫu nhiên | Không | 250 | 250 | 18.8% | 203 / 42 / 5 / 0 | 4530 |
| 5-5 | 31500105 | 5900 | 7500 | Ngẫu nhiên | Có | 250 | 250 | 55.6% | 111 / 107 / 25 / 7 | 6330 |
| 5-5 | 31500105 | 5900 | 7500 | Có ngắm | Không | 250 | 250 | 85.2% | 37 / 121 / 61 / 31 | 7610 |
| 5-5 | 31500105 | 5900 | 7500 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 27 / 68 / 153 | 10740 |
| 5-6 | 31600118 | 6100 | 7650 | Ngẫu nhiên | Không | 250 | 250 | 14.4% | 214 / 34 / 2 / 0 | 3905 |
| 5-6 | 31600118 | 6100 | 7650 | Ngẫu nhiên | Có | 250 | 250 | 46.4% | 134 / 92 / 17 / 7 | 5960 |
| 5-6 | 31600118 | 6100 | 7650 | Có ngắm | Không | 250 | 250 | 81.6% | 46 / 136 / 59 / 9 | 7730 |
| 5-6 | 31600118 | 6100 | 7650 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 18 / 51 / 179 | 10985 |
| 5-7 | 31700167 | 6300 | 6500 | Ngẫu nhiên | Không | 250 | 250 | 9.6% | 226 / 24 / 0 / 0 | 3900 |
| 5-7 | 31700167 | 6300 | 6500 | Ngẫu nhiên | Có | 250 | 250 | 48.0% | 130 / 103 / 13 / 4 | 6200 |
| 5-7 | 31700167 | 6300 | 6500 | Có ngắm | Không | 250 | 250 | 69.2% | 77 / 128 / 41 / 4 | 7250 |
| 5-7 | 31700167 | 6300 | 6500 | Có ngắm | Có | 250 | 250 | 99.2% | 2 / 54 / 75 / 119 | 10325 |
