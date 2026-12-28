# PR7 · Phạm vi giấy phép

Đối chiếu tĩnh `package-lock.json` v3 và bản cài: 14 gói có toàn văn giấy phép. Phát hành `THIRD-PARTY-NOTICES.txt` cùng game, cho phép đọc cả khi ngoại tuyến. Sinh tệp trước khi lập danh sách tệp cho worker. Đây là đồ thị phụ thuộc sản xuất, **không** phải kết quả kiểm tra từng phần mã còn lại sau khi đóng gói.

- **MIT (9)**: `pixi.js`, `@types/earcut`, `@xmldom/xmldom`, `colord`, `eventemitter3`, `gifuct-js`, `ismobilejs`, `js-binary-schema-parser`, `parse-svg-path`. **ISC (1)**: `earcut`. Được dùng và phân phối kèm thông báo bản quyền và giấy phép. Pixi 8.24.0 khai báo `@xmldom/xmldom` và nhập trong `WebWorkerAdapter`; không loại chỉ vì gốc cũng dùng để phát triển.
- **BSD-3-Clause (2)**: `@webgpu/types`, `tiny-lru`. Giữ bản quyền, điều kiện và miễn trừ; không dùng tên tác giả hoặc bên đóng góp để chứng thực sản phẩm khi chưa được phép.
- **SIL OFL 1.1 (2)**: Baloo 2 và Be Vietnam Pro (`@fontsource`, cùng phiên bản 6.0.1). Có thể nhúng và phân phối cùng game, giữ thông báo riêng của từng bộ và nguyên giấy phép OFL cho font. Không bán font riêng; rà lại tên dành riêng và điều kiện quảng bá nếu sửa font.

**Chờ chủ dự án xác nhận trước phát hành:** `ASSETS.md` mô tả công cụ tạo hình và âm thanh tổng hợp cục bộ, không phải chứng từ quyền sở hữu hay cho phép phân phối hình, biểu trưng, nhạc và SFX. Segoe UI chỉ được nêu cho ảnh mẫu; không suy ra quyền đóng gói font này. Cần xác nhận nguồn và quyền phát hành các tài nguyên, kể cả ảnh quảng bá nếu dùng. Không cấp giấy phép cho mã hay tài nguyên của dự án tại đây.
