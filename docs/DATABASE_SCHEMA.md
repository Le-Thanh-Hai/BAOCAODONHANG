# Lược đồ Cloudflare D1

Nguồn đầy đủ trong `migrations/`. Chạy migration theo thứ tự bằng Wrangler. D1 sử dụng khóa ngoại cho quan hệ nghiệp vụ. Các bảng có thời gian tạo, cập nhật và người thực hiện theo tính chất nghiệp vụ; lịch sử được ghi nối tiếp.

| Bảng | Định danh và quan hệ |
|---|---|
| roles, departments, users | Vai trò ADMIN/USER; phòng ban; username duy nhất; trạng thái khóa, mật khẩu băm, lần đăng nhập |
| user_sessions, login_limits | Băm ID phiên, hạn hiệu lực; bộ đếm xác thực theo cửa sổ |
| procurement_stages, catalog_entries | Mã giai đoạn nghiệp vụ cố định; mã danh mục duy nhất trong nhóm |
| order_headers | Khóa nhóm theo số ĐH, YCMS hoặc bản nháp |
| order_parts | Chi tiết mua sắm, chủ sở hữu, giai đoạn, mã nguồn duy nhất, revision, xóa mềm |
| stage_history | Nhiều lần ghi giai đoạn trên một dòng/phần |
| weekly_reports | Khóa duy nhất năm/tuần ISO |
| weekly_report_items | Khóa tuần/dòng/phiên bản, nội dung và ảnh chụp thông tin nghiệp vụ lúc lưu |
| suppliers | Mã NCC duy nhất, thông tin liên hệ |
| contracts | Nhiều hợp đồng trên một dòng/phần, số hợp đồng duy nhất trong từng dòng |
| deliveries | Nhiều đợt theo hợp đồng, số đợt không trùng trong hợp đồng |
| attachments | Đối tượng R2, loại tệp, tệp gắn với đơn hoặc bản ghi tuần/giai đoạn |
| audit_logs | Người thao tác, sự kiện, trước/sau, thời gian |
| email_logs | Lần gửi theo mã yêu cầu, trạng thái, mã yêu cầu Graph |
| outlook_connections, oauth_states | Token mã hóa theo người, dữ liệu xác nhận OAuth ngắn hạn |
| system_settings | Cấu hình nhận diện, tuần và ngưỡng cảnh báo |
| import_jobs | Bản xem trước hữu hạn, chủ sở hữu phiên, vị trí đã nhập |
| write_guards | Kiểm tra điều kiện ghi trong batch D1 (khóa phiên bản và nhập theo bước) |
| backup_records | Danh sách bản sao nghiệp vụ riêng tư trên R2 |

```mermaid
erDiagram
  USERS ||--o{ ORDER_PARTS : "phụ trách"
  ORDER_HEADERS ||--o{ ORDER_PARTS : "gom dòng"
  ORDER_PARTS ||--o{ STAGE_HISTORY : "ghi nhận"
  ORDER_PARTS ||--o{ WEEKLY_REPORT_ITEMS : "cập nhật"
  WEEKLY_REPORTS ||--o{ WEEKLY_REPORT_ITEMS : "gồm"
  ORDER_PARTS ||--o{ CONTRACTS : "ký"
  CONTRACTS ||--o{ DELIVERIES : "giao"
  ORDER_PARTS ||--o{ ATTACHMENTS : "đính kèm"
```

## Nhập PDF tuần 35

Tệp có 11 trang A3, cột người thực hiện, KH/PS, ĐH, phần công việc, giai đoạn, nội dung tuần và hợp đồng. Mã nguồn trang/dòng giữ thứ tự và hỗ trợ nhập lại. Các mã ĐH trùng có thể thuộc một nhóm với nhiều phần. Sheet nguồn giữ nguyên trạng thái ngoài danh mục và dòng cần xác minh. Tệp đã chuẩn hóa không tự suy diễn giai đoạn 11, KH/PS trống hoặc ghép ngày ký cho các số hợp đồng chưa rõ.

| Giai đoạn PDF | Dòng |
|---|---:|
| 1. Chưa LCNCC | 13 |
| 2. KH LCNCC | 8 |
| 3. Chấm thầu, LCNCC | 17 |
| 4. Đã LCNCC | 20 |
| 5. Thực hiện HĐ | 98 |
| 6. Thanh/Quyết toán và thanh lý HĐ | 32 |
| 7. Hủy thực hiện | 13 |
| 10. Đơn vị khác triển khai | 4 |
| 11. Đổi số đơn hàng thực hiện | 1 |
| Tổng | 206 |

Các thao tác nhiều bảng sử dụng batch D1. Xung đột cập nhật revision trả 409. Tạo tệp ghi R2 trước, sau đó ghi metadata trên D1 và dọn đối tượng khi lưu metadata thất bại.
