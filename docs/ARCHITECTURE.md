# Kiến trúc và yêu cầu

## Mục tiêu nghiệp vụ

Chuyển bảng tính mua sắm và báo cáo tuần sang quy trình tập trung. Admin kiểm soát 10 tài khoản làm việc, danh mục và nhật ký. Nhân viên cập nhật phần mua sắm được giao. Luồng nghiệp vụ đi từ YCMS, lựa chọn nhà cung cấp, hợp đồng, nhiều đợt giao, nghiệm thu và thanh quyết toán.

## Thành phần

| Thành phần | Lựa chọn | Phạm vi |
|---|---|---|
| Giao diện | React, TypeScript, Vite, CSS, Lucide, Recharts | Dashboard, 14 mục điều hướng, màn hình chi tiết, responsive |
| API | Cloudflare Workers, Hono | Kiểm tra dữ liệu và quyền trên mỗi yêu cầu |
| Dữ liệu | Cloudflare D1 | Dữ liệu, ngành mua sắm, quan hệ, phiên, lịch sử, quản lý import |
| Xác thực khi khởi tạo qua web | Durable Object dùng SQLite | Lưu khóa riêng khỏi D1 và xác minh mật khẩu |
| Tệp | R2 riêng tư | Đính kèm đơn, giai đoạn, báo cáo, logo, sao lưu nghiệp vụ |
| Báo cáo | ExcelJS ở trình duyệt; XLSX OpenXML, pdf-lib ở Worker | Nhập có xem trước, xuất Excel và PDF Unicode |
| Outlook | Microsoft Entra ID OAuth 2.0 PKCE và Graph | Ủy quyền hộp thư cá nhân, kiểm tra kết nối, gửi và nhật ký |
| Triển khai | Workers Static Assets và Wrangler | Nguyên khối nhỏ cho nhóm vận hành, cùng origin |

## Chức năng và quyền

| Tác vụ | ADMIN | USER |
|---|---|---|
| Đơn hàng, giai đoạn, hợp đồng, giao hàng, tệp | Tất cả | Chỉ đơn hàng mình phụ trách |
| Nhập và xuất Excel | Toàn hệ thống | Trong phạm vi đơn được giao; tự xác nhận đợt nhập |
| Báo cáo tuần | Toàn hệ thống | Trong phạm vi đơn được giao |
| Xem nhà cung cấp | Toàn bộ | Nhà cung cấp đang hoạt động, hợp đồng trong phạm vi |
| Outlook | Hộp thư đã kết nối | Khi Admin cấp quyền và đã kết nối hộp thư |
| Thành viên, danh mục, cấu hình, backup, audit | Có | Theo dõi các lựa chọn trong scope |
| Hồ sơ phiên đăng nhập | Phiên cá nhân | Phiên cá nhân |

## Quy tắc nghiệp vụ

- Một số ĐH có thể có nhiều dòng/phần và giai đoạn khác nhau. Tổng đơn hàng đếm nhóm số ĐH; các thẻ giai đoạn và biểu đồ phân bố đếm dòng/phần.
- Mã giai đoạn cố định là 1–7 và 10. Admin có thể khóa lựa chọn, lịch sử vẫn đọc được. Giai đoạn thay đổi qua hành động xác nhận riêng.
- Tuần dùng chuẩn ISO, từ thứ Hai đến Chủ nhật. PDF ghi Tuần 35/2026, ứng dụng lưu đúng nhãn đó. Tuần ISO tương ứng 24/08–30/08/2026. Khi đơn đã xóa mềm, phiên bản báo cáo tuần vẫn được lưu.
- Báo cáo tuần tạo bản mới mỗi lần lưu. Bản mới nhất hiển thị mặc định trong báo cáo tuần đã chọn. Chi tiết đơn hiển thị các bản trước.
- Ngày giao cảnh báo dựa trên ngày cụ thể mà người dùng nhập. Điều khoản tương đối như “30 ngày theo yêu cầu” giữ dạng văn bản. Giao nhiều đợt dùng hạn từng đợt khi các đợt đã được khai báo.
- Số hợp đồng có thể xuất hiện trên nhiều dòng. Giá trị theo từng dòng/phần tính vào tổng khi có ngày ký. Khi dùng chung hợp đồng, nhập giá trị được phân bổ cho từng phần để tránh cộng lặp.
- Giá trị năm/tháng/quý dựa trên ngày ký, tính VND. PDF nguồn thiếu một số giá trị, NCC chuẩn, nghiệm thu và ngày giao, nên để trống.
- Xóa mềm giữ dữ liệu kiểm toán. Tệp R2 giữ lại khi xóa mềm để có thể đối soát hoặc phục hồi.
- Hồ sơ khóa được giữ để tham chiếu dữ liệu lịch sử. Không tự thêm các tên chưa được Admin xác nhận.

## Bảo mật và vận hành

Mật khẩu dùng Argon2id qua thư viện đã có, salt riêng và secret pepper ngoài mã nguồn. Cookie Secure, HttpOnly, SameSite=Lax, 8 giờ. Phiên chỉ lưu băm token, thu hồi khi đổi mật khẩu hoặc quyền. API kiểm tra origin của lệnh ghi và giới hạn lần xác thực. Admin cuối cùng đang hoạt động được bảo vệ bằng trigger D1. Token Graph được mã hóa AES-GCM trên D1, chỉ kết nối qua quyền ủy quyền của hộp thư. Tệp xác minh kích thước, chữ ký và loại tệp trước khi ghi R2. Kiểm tra quyền lúc tải.

Quy mô thiết kế 01 quản trị viên, khoảng 10 người dùng thường xuyên. Hạ tầng Worker Paid phù hợp với tải CPU khi xuất PDF. Durable Object phụ trách Argon2id cho tài khoản khởi tạo qua web. Để mở rộng, xem xét luồng báo cáo nền, tìm kiếm toàn văn và tích hợp SAP qua giao diện trung gian dựa trên phạm vi được duyệt.

## Tiêu chí nghiệm thu

Đăng nhập và đổi mật khẩu lần đầu thành công. User không đọc hồ sơ người khác. Đơn hàng có thể lưu qua khởi động lại. Giai đoạn chỉ đổi sau xác nhận. Hai bản cập nhật cùng tuần vẫn còn lịch sử. Excel có xem trước, xuất theo quyền với dấu tiếng Việt và ô mã văn bản. Báo cáo PDF đọc được. Hợp đồng có ít nhất hai đợt giao và cảnh báo từ ngày thực tế. Đính kèm và nhật ký truy vết được. Worker trên Cloudflare đích và luồng gửi Outlook phải thử với tenant thật trước nghiệm thu vận hành.
