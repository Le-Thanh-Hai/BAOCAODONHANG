# Kết quả kiểm thử

Môi trường kiểm thử 23/12/2026: Node.js 24.24, Wrangler 4.177, D1/R2 cục bộ cách ly, Chromium headless. Gói được kiểm tra kiểu TypeScript, build Vite, chạy Worker qua Wrangler và đóng gói bằng Wrangler deploy dry-run.

| Kiểm thử thực tế | Kết quả |
|---|---|
| 1. Đăng nhập, buộc đổi mật khẩu tạm, thu hồi cookie cũ, Origin sai, bảo vệ Admin cuối | Đạt |
| 2. Thành viên riêng, kiểm tra quyền API, tạo/sửa đơn, tìm kiếm và xử lý revision cũ | Đạt |
| 3. Chuyển giai đoạn có xác nhận, lưu nhiều bản báo cáo cùng tuần, so sánh và tải PDF | Đạt |
| 4. Nhà cung cấp, một hợp đồng có hai đợt giao, lọc, cảnh báo quá hạn và giá trị ký | Đạt |
| 5. R2 kiểm tra chữ ký tệp, liên kết báo cáo tuần, tải đúng quyền và xóa mềm | Đạt |
| 6. Tải mẫu Excel, kiểm tra freeze/filter, báo lỗi và dòng trùng, nhập theo bước, xuất đúng phạm vi | Đạt |
| 7. Outlook chưa cấu hình, Audit Log, bản sao R2, xóa mềm và lưu báo cáo tuần | Đạt |
| Dừng rồi chạy lại Worker cùng D1. Đăng nhập và tải báo cáo tuần | Đạt |
| Chromium đăng nhập, nhập 15 hồ sơ khóa và 205 dòng từ workbook tuần 35 | Đạt |
| Chromium mở báo cáo tuần, tải Excel, kiểm tra sidebar trên màn hình 390 px | Đạt |
| Kiểm tra trích chữ tiếng Việt từ PDF A3 xuất ra | Đạt |
| Wrangler deploy --dry-run | Đạt, nén Worker khoảng 701 KiB |

## Hạng mục nghiệm thu môi trường thật

- Cloudflare đích cần tạo D1/R2, cấu hình APP_ORIGIN và secret, triển khai Worker và đo thời gian phục vụ bằng dữ liệu vận hành. Dry-run xác nhận khâu đóng gói.
- Microsoft Entra ID cần tenant, quyền ứng dụng và hộp thư thử nghiệm. Luồng OAuth/gửi Graph trực tiếp đang chờ cấu hình và xác nhận thực tế.
- Admin cần duyệt 10 người được mở tài khoản từ 15 tên. Dòng giai đoạn ngoài quy trình và các ô hợp đồng gộp cần xác minh nghiệp vụ.
- Diễn tập khôi phục đồng bộ D1/R2 tại môi trường triển khai.

## Bản sửa Cloudflare 10181

- `npm run check` và build Vite chạy thành công. Bộ kiểm thử cục bộ đạt 7/7 nhóm API và xác minh dữ liệu D1 qua khởi động lại Worker.
- Wrangler 4.177 đóng gói thành công với `deploy --dry-run`.
- Chạy Wrangler ở chế độ CI với API Cloudflare mô phỏng trên máy. Khi D1/R2 đã có, Wrangler tìm theo tên và dùng đúng tài nguyên. Khi chưa có, Wrangler yêu cầu tạo tài nguyên rồi gửi cấu hình binding `DB` và `FILES` vào phiên bản Worker `baocaodonhang`.
- Deploy thật phụ thuộc vào tài khoản Cloudflare, quyền token và tài nguyên đang dùng. Khi tạo D1 mới, áp dụng migration và khởi tạo Admin theo hướng dẫn triển khai.

## Bản sửa Cloudflare 10085

- Bỏ binding R2 khỏi cấu hình triển khai mặc định. D1 `procurement-db` và Static Assets vẫn được liên kết.
- Kiểm tra kiểu TypeScript, build Vite và Wrangler deploy dry-run thành công.
- Hai bộ kiểm thử Wrangler cục bộ đạt 7/7 nhóm mỗi bộ. Cấu hình mặc định kiểm tra quản lý đơn hàng, báo cáo, Excel/PDF và thông báo rõ khi sử dụng tính năng kho tệp. Cấu hình có R2 kiểm tra cả thao tác đính kèm và sao lưu. Dữ liệu D1 được xác minh sau khi khởi động lại Worker.
- Chạy Wrangler CI với Cloudflare API mô phỏng cho cả D1 đã có và D1 tạo mới. Cả hai lần đã gửi phiên bản Worker với D1 và không truy cập API R2. Lượt deploy trên tài khoản Cloudflare thực tế chạy sau khi cập nhật repo.

## Bản kích hoạt trên website

- Kiểm tra kiểu TypeScript, build Vite và Wrangler deploy dry-run đều đạt.
- Kiểm thử trên Wrangler với D1 mới cho thấy mã sai bị từ chối. Khi gửi đồng thời hai yêu cầu hợp lệ, chỉ một yêu cầu tạo được tài khoản.
- Đăng nhập được với 1 Admin và 10 User. Lần đăng nhập đầu yêu cầu đổi mật khẩu. Mật khẩu cũ và phiên cũ bị thu hồi sau khi đổi. Kiểm tra giới hạn quyền User và thao tác tạo tài khoản đều đạt.
- Sau khi khởi động lại cùng D1 và Durable Object, tài khoản vẫn hoạt động và mã kích hoạt không dùng lại được. Wrangler nhận đủ các migration.
- Chromium kiểm tra luồng kích hoạt, đăng nhập và yêu cầu đổi mật khẩu trên D1 đã áp dụng migration và chưa có tài khoản.
- Bộ kiểm thử hồi quy đạt 7/7 nhóm chức năng. Wrangler CI chạy với API Cloudflare mô phỏng và gửi đúng D1, Durable Object SQLite và Static Assets. Tài khoản Cloudflare thật chưa được triển khai trong lượt kiểm thử này.

Khi thay đổi các tệp SQL trong `migrations/`, chạy `python3 scripts/generate-setup-schema.py` để cập nhật lược đồ cho lần cài mới.
