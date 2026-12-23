# Tài liệu API

Base path `/api`. Các API nghiệp vụ yêu cầu cookie phiên đang hiệu lực và mật khẩu đã đổi. Yêu cầu ghi kèm `Origin` cùng trang. JSON dùng UTF-8. Lỗi có dạng `{"error":"Thông báo tiếng Việt"}`.

| Phương thức | Đường dẫn | Chức năng |
|---|---|---|
| GET | /auth/setup | Kiểm tra D1 có thể khởi tạo tài khoản lần đầu hay không |
| POST | /auth/setup | Nhận `code` từ bộ kích hoạt. Tạo tài khoản một lần trên D1 chưa có người dùng |
| POST | /auth/login | username, password. Trả cookie phiên |
| GET | /auth/me | Hồ sơ phiên hiện tại |
| POST | /auth/password | current, password. Đổi mật khẩu và thu hồi phiên cũ |
| POST | /auth/logout | Đóng phiên hiện tại |
| GET, POST | /auth/sessions, /auth/sessions/revoke | Liệt kê và thu hồi phiên khác |
| GET | /options, /dashboard | Danh mục theo quyền và các chỉ số |
| GET, POST | /orders | Danh sách lọc, phân trang hoặc tạo đơn |
| GET, PUT, DELETE | /orders/:id | Chi tiết, cập nhật hoặc xóa mềm theo revision |
| POST | /orders/:id/copy | Tạo bản sao nháp trong phạm vi tài khoản |
| POST | /orders/:id/stage | stage_id, revision, confirm, start_on, finish_on, description, note |
| GET | /weekly | year, week, compare_year, compare_week, q, stage, owner |
| POST | /orders/:id/weekly | year, week, progress, obstacles, delay_reason, action_plan, expected_on |
| GET | /contracts | Danh sách cấp hợp đồng trong phạm vi lọc |
| POST, PUT, DELETE | /orders/:id/contracts[/:contract] | Thêm, sửa, xóa hợp đồng |
| POST, PUT, DELETE | /orders/:id/contracts/:contract/deliveries[/:delivery] | Thêm, sửa, xóa đợt giao |
| POST | /orders/:id/attachments | Gửi body nhị phân, X-File-Name percent-encoded, thêm query weekly hoặc stage khi cần |
| GET, DELETE | /orders/:id/attachments/:attachment | Tải hoặc xóa mềm tệp |
| GET | /suppliers, /suppliers/:id/contracts | Nhà cung cấp và lịch sử hợp đồng |
| POST, PUT | /directory/:kind[/:id] | Admin ghi suppliers, departments, catalog hoặc stages |
| GET, POST, PUT, DELETE | /members[/:id] | Admin quản lý thành viên |
| POST | /members/:id/reset | Cấp mật khẩu tạm thời, thu hồi phiên |
| POST | /import/preview | kind orders/members, mode add/skip/update, rows tối đa 250 |
| POST | /import/:id/commit | cursor; trả cursor tiếp theo, số dòng, done và mật khẩu mới cấp nếu có |
| GET | /export/:kind/:format | orders, weekly, overdue, contracts, members, suppliers, order-template, member-template |
| GET | /outlook | Kết nối và lịch sử gửi của tài khoản |
| POST | /outlook/connect, /outlook/test | Lấy URL ủy quyền hoặc kiểm tra hộp thư |
| GET | /outlook/callback | Entra trả code/state, đối chiếu phiên và PKCE |
| DELETE | /outlook/connection | Ngắt kết nối |
| POST | /outlook/send | request_id, confirm, kind, filters, format, to, cc, bcc, subject, message |
| GET | /audit | Nhật ký Admin, page và event |
| PUT | /settings | Thiết lập hệ thống |
| GET, PUT, DELETE | /settings/logo | Tải ảnh logo hoặc, với Admin, cập nhật và gỡ ảnh |
| GET, POST, GET | /backup, /backup, /backup/:id | Liệt kê, tạo và tải bản sao nghiệp vụ của Admin |

## Bộ lọc chung

`q`, `stage`, `owner`, `tech`, `plan`, `supplier`, `contract`, `delivery`, `order_type`, `material`, `overdue`. `from` và `to` lọc ngày tạo dòng đơn hàng. `page`, `limit`, `sort`, `direction` áp dụng cho danh sách đơn hàng. Ngày nghiệp vụ dạng YYYY-MM-DD. PDF hỗ trợ đơn hàng, tuần, hợp đồng và quá hạn.

## Ví dụ lưu bản báo cáo mới

```http
POST /api/orders/ID_DONG/weekly
Content-Type: application/json
Origin: https://procurement-management.example
```

```json
{
  "year": 2026,
  "week": 35,
  "progress": "Đã giao đợt 1",
  "obstacles": "Đang chờ hồ sơ kiểm định",
  "action_plan": "Liên hệ nhà cung cấp",
  "expected_on": "2026-09-04"
}
```

HTTP 201 trả `id` của phiên bản. Có thể đưa id này vào tham số `weekly` khi tải tệp. HTTP 401 yêu cầu đăng nhập, 403 thiếu quyền hoặc phải đổi mật khẩu, 404 không tìm thấy đối tượng trong scope, 409 trùng hoặc đang chỉnh trên bản cũ, 413 quá kích thước, 415 sai định dạng, 429 quá số lần xác thực. Nguyên nhân Graph và các lỗi từ xa có thể trả 502/503.
