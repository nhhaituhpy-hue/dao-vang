# Cân bằng Meadow — 7.000 lượt mô phỏng

Chạy `npm run balance -- meadow` từ thư mục dự án để in lại bảng dưới đây. Chạy `npm test -- tests/unit/bot.test.ts tests/unit/level.test.ts` để kiểm tra seed, vật cản, mốc sao và bot nền. Các mốc mới là lựa chọn thiết kế, không phải số liệu đã duyệt hay tỷ lệ thắng của người thật.

**Kết quả chính:** Không mua đồ, tỷ lệ thắng khi bấm ngẫu nhiên giảm từ 100% ở 1-1 xuống 31,6% ở 1-7. Cũng ở 1-7, bot có ngắm thắng 235/250 lượt không đồ và 242/250 lượt có đồ. Vật phẩm giúp lấy thêm sao nhưng không bắt buộc để qua màn.

## Cách đo

- Mỗi màn chính thức có 4 nhóm × 250 lượt, không tính `meadow-demo`. Mỗi lượt khởi tạo lại `LevelSim` với đúng bố cục công bố; RNG túi = seed bố cục + 101. Mô phỏng 132 bước 1/60 giây trước khi chạy đồng hồ (intro 2,2 giây); móc và động vật vẫn chuyển động. Không bỏ qua lần kéo cuối. Lượt không kết thúc sẽ báo lỗi, không được tính là thua.
- Dùng `Rng` riêng với seed hành vi **1–250 trong từng nhóm**, ghép cùng seed giữa hai điều kiện có/không đồ. Ngẫu nhiên: đợi 18–180 nhịp móc đung đưa giữa các lần thả. Có ngắm: đợi 12–36 nhịp để định hướng, xét vật đầu tiên trên đường móc, ưu tiên giá trị và tiền/giây, tránh đá, xương và TNT. Sau khi chọn, trễ thêm 1–10 nhịp rồi bấm dù góc đã lệch; không biết trước phần thưởng túi hay vị trí tương lai của chuột. Mỗi nhóm có 250 chuỗi thời điểm thả khác nhau; lệnh báo lỗi nếu có chuỗi trùng trong nhóm.
- **Không đồ:** không mang hàng cửa tiệm. **Có đồ:** 1 nước tăng lực ($200, sức kéo ×1,5 có giới hạn) và 1 đồng hồ cát ($200, dùng khi còn dưới 3 giây, +10 giây). Cả hai giữ nguyên số thuốc nổ của màn nhưng không dùng; thưởng túi vẫn có hiệu lực. Gói $400 mua được sau khi qua 1-1 lần đầu, kể cả chỉ đạt $650; nhóm có đồ ở 1-1 mô phỏng chơi lại. Không giả định cả cửa hàng cùng kích hoạt hoặc có hồi sinh.
- Phân bố sao là **số lượt**, trung vị tính trên cả lượt thua, lấy trung bình hai vị trí giữa theo tiền thực thu của lượt, không trừ giá mua và không cộng ví. “Ngắm thẳng” là tổng giá trị vàng/ngọc tĩnh có dải góc trống ≥3,5° lúc sinh; không tính túi bí ẩn, đá, xương hay động vật. Test còn kiểm tra đủ tiền ngắm thẳng sau intro (1-4 còn $1.600 do chuột di chuyển).

## Kết quả theo nhóm

| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|
| 1-1 | 27019945 | 650 | 1250 | Ngẫu nhiên | Không | 250 | 250 | 100.0% | 0 / 28 / 192 / 30 | 2800 |
| 1-1 | 27019945 | 650 | 1250 | Ngẫu nhiên | Có | 250 | 250 | 100.0% | 0 / 14 / 177 / 59 | 3241.5 |
| 1-1 | 27019945 | 650 | 1250 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 0 / 17 / 233 | 4195.5 |
| 1-1 | 27019945 | 650 | 1250 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 0 / 2 / 248 | 4255.5 |
| 1-2 | 27200000 | 1350 | 2700 | Ngẫu nhiên | Không | 250 | 250 | 99.2% | 2 / 84 / 156 / 8 | 2873 |
| 1-2 | 27200000 | 1350 | 2700 | Ngẫu nhiên | Có | 250 | 250 | 100.0% | 0 / 38 / 187 / 25 | 3100 |
| 1-2 | 27200000 | 1350 | 2700 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 0 / 117 / 133 | 4095.5 |
| 1-2 | 27200000 | 1350 | 2700 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 0 / 57 / 193 | 4370 |
| 1-3 | 27300022 | 1450 | 1650 | Ngẫu nhiên | Không | 250 | 250 | 96.4% | 9 / 189 / 52 / 0 | 2385 |
| 1-3 | 27300022 | 1450 | 1650 | Ngẫu nhiên | Có | 250 | 250 | 99.2% | 2 / 124 / 114 / 10 | 2637.5 |
| 1-3 | 27300022 | 1450 | 1650 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 28 / 111 / 111 | 3455 |
| 1-3 | 27300022 | 1450 | 1650 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 7 / 67 / 176 | 3665 |
| 1-4 | 27400001 | 1600 | 1750 | Ngẫu nhiên | Không | 250 | 250 | 82.8% | 43 / 165 / 40 / 2 | 2150 |
| 1-4 | 27400001 | 1600 | 1750 | Ngẫu nhiên | Có | 250 | 250 | 96.4% | 9 / 107 / 98 / 36 | 2665 |
| 1-4 | 27400001 | 1600 | 1750 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 91 / 115 / 44 | 2790 |
| 1-4 | 27400001 | 1600 | 1750 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 29 / 76 / 145 | 3480 |
| 1-5 | 27500347 | 1700 | 2250 | Ngẫu nhiên | Không | 250 | 250 | 71.2% | 72 / 143 / 35 / 0 | 2187.5 |
| 1-5 | 27500347 | 1700 | 2250 | Ngẫu nhiên | Có | 250 | 250 | 80.4% | 49 / 139 / 62 / 0 | 2505 |
| 1-5 | 27500347 | 1700 | 2250 | Có ngắm | Không | 250 | 250 | 100.0% | 0 / 29 / 199 / 22 | 3300 |
| 1-5 | 27500347 | 1700 | 2250 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 13 / 203 / 34 | 3347.5 |
| 1-6 | 27600011 | 2050 | 2200 | Ngẫu nhiên | Không | 250 | 250 | 66.4% | 84 / 153 / 13 / 0 | 2280 |
| 1-6 | 27600011 | 2050 | 2200 | Ngẫu nhiên | Có | 250 | 250 | 90.4% | 24 / 140 / 80 / 6 | 3010 |
| 1-6 | 27600011 | 2050 | 2200 | Có ngắm | Không | 250 | 250 | 99.6% | 1 / 64 / 156 / 29 | 3658.5 |
| 1-6 | 27600011 | 2050 | 2200 | Có ngắm | Có | 250 | 250 | 100.0% | 0 / 8 / 60 / 182 | 4727 |
| 1-7 | 27700368 | 2100 | 2150 | Ngẫu nhiên | Không | 250 | 250 | 31.6% | 171 / 66 / 13 / 0 | 1727.5 |
| 1-7 | 27700368 | 2100 | 2150 | Ngẫu nhiên | Có | 250 | 250 | 57.2% | 107 / 114 / 28 / 1 | 2269.5 |
| 1-7 | 27700368 | 2100 | 2150 | Có ngắm | Không | 250 | 250 | 94.0% | 15 / 87 / 131 / 17 | 3335 |
| 1-7 | 27700368 | 2100 | 2150 | Có ngắm | Có | 250 | 250 | 96.8% | 8 / 40 / 139 / 63 | 3977.5 |

## Lý do hiệu chỉnh

Trước khi chỉnh, cùng 250 seed bấm ngẫu nhiên không đồ, tỷ lệ thắng từ 1-1 đến 1-7 là **100 / 100 / 100 / 100 / 90,8 / 100 / 98,8%**. Các màn cuối có nhiều vật giá trị cao nhưng lại cho nhiều thời gian hơn. Tăng riêng chỉ tiêu sẽ sớm vượt số vàng/ngọc ngắm thẳng. Vì vậy giữ số lượng và loại vật, điều chỉnh thời gian, mốc sao và chọn lại một số seed. Không đổi giá hàng.

| Màn | Giây | 1 / 2 / 3 sao ($) | Lý do |
|---|---:|---:|---|
| 1-1 | 60 | 650 / 2200 / 3500 | Giữ nguyên màn mẫu, 23 vật và 2 thuốc nổ. Demo không đổi. |
| 1-2 | 48 | 1350 / 2550 / 3900 | Trước đây 138/250 lượt bấm ngẫu nhiên không đồ đã đạt 3 sao. Giữ dễ qua nhưng tăng giá trị của ngắm và đồ hỗ trợ: bot ngắm đạt 3 sao 133 → 193 lượt khi mang đồ. |
| 1-3 | 45 | 1450 / 2650 / 3500 | Chọn lại seed để 14 viên đá gây cản trở thật, vẫn có $1.650 ngắm thẳng. Kéo nhầm làm giảm cơ hội lấy sao cao. |
| 1-4 | 43 | 1600 / 2650 / 3300 | Giữ seed và đặt đích bằng lượng vàng/ngọc còn thoáng khi hết intro. Hạ mốc 3 sao vì chuột chặn đường móc. |
| 1-5 | 42 | 1700 / 2900 / 3750 | Đổi seed để có thùng TNT ngắm trực tiếp được trong cụm nổ dây chuyền, đủ khoảng trống để tránh bẫy. Thêm thời gian không phục hồi kho báu đã nổ. |
| 1-6 | 28 | 2050 / 3250 / 4300 | Với 70 giây, ngẫu nhiên không đồ thu trung vị $4.957,5 nhờ kim cương, túi và chuột ngọc. Rút thời gian để phải chọn mục tiêu; đồng hồ +10 giây có tác động rõ hơn ở màn ngắn. |
| 1-7 | 26 | 2100 / 3200 / 4450 | Chọn seed chỉ dư $50 vàng/ngọc ngắm thẳng so với đích, có TNT và chuột di chuyển. Cần ngắm để thắng ổn định; 17 lượt có ngắm vẫn đạt 3 sao không cần đồ. |
