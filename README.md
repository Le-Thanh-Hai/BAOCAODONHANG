# Hệ thống quản lý đơn hàng mua sắm

Ứng dụng tiếng Việt để theo dõi yêu cầu mua sắm, phần công việc, hợp đồng, giao hàng và báo cáo tuần của Nhà máy Hóa chất. Frontend React/TypeScript/Vite và CSS dùng chung. API Cloudflare Workers, dữ liệu D1, tệp riêng tư trên R2. Mã nguồn đi kèm cấu hình, migration, mẫu Excel và tài liệu.

## Bắt đầu

Yêu cầu Node.js 22.13 trở lên. Thực hiện tại thư mục chứa `package.json`.

```bash
npm ci
npm run check
npm test
```

Xem [hướng dẫn cài đặt và triển khai](docs/INSTALLATION_GUIDE_VI.md) để khởi tạo Admin `hien`, chạy tại máy hoặc triển khai lên workers.dev. Ở môi trường từ xa, script cấp mật khẩu khởi tạo mạnh riêng và yêu cầu đổi ở lần đăng nhập đầu.

## Dữ liệu đầu kỳ 35

Trong [database/import](database/import):

- `Danh_sach_doi_soat_thanh_vien_T35.xlsx` có 15 tên ứng viên đã loại tên trùng. Admin xác nhận 10 người được mở quyền. Có thể tạo hồ sơ khóa cho các chủ dữ liệu còn lại để giữ lịch sử.
- `Du_lieu_Tuan_35_2026.xlsx` lưu 206 dòng PDF trong sheet nguồn, có 205 dòng sẵn sàng xem trước để nhập. Một dòng giai đoạn 11 nằm trong sheet Đối soát.
- Có mẫu Excel nhập đơn hàng, nhập thành viên và báo cáo tuần.

## Tài liệu

| Tệp | Nội dung |
|---|---|
| [USER_MANUAL_VI.pdf](docs/USER_MANUAL_VI.pdf) | Đăng nhập, đơn hàng, tiến độ, báo cáo, Outlook |
| [ADMIN_MANUAL_VI.pdf](docs/ADMIN_MANUAL_VI.pdf) | Thành viên, dữ liệu gốc, phân quyền, nhật ký, sao lưu |
| [INSTALLATION_GUIDE_VI.md](docs/INSTALLATION_GUIDE_VI.md) | Cài đặt tại máy, Workers, D1, R2, Microsoft Entra ID |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Phạm vi, lựa chọn thiết kế và điều kiện vận hành |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Mô hình dữ liệu và toàn vẹn |
| [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Endpoint, phạm vi quyền, ví dụ |
| [TEST_RESULTS.md](docs/TEST_RESULTS.md) | Bằng chứng thử nghiệm và phần cần xác nhận |

## Cấu trúc

- `frontend/` chứa giao diện, điều hướng và thao tác người dùng.
- `backend/` chứa API, quyền, nhập xuất, xác thực, Outlook và R2.
- `shared/` chứa giai đoạn, tuần ISO, cột Excel và hàm băm mật khẩu dùng trong Worker và bootstrap.
- `migrations/` là nguồn phiên bản lược đồ D1.
- `scripts/` có bootstrap, chạy thử tại máy và chuyển bảng PDF tuần 35 sang Excel.
- `tests/` có kiểm thử API và Chromium.

Trước khi nạp vào D1 đang sử dụng, kiểm tra tương thích với lược đồ hiện có. Gói này có migration khởi tạo cho D1 mới. Để chuyển dữ liệu từ bản quản lý trước, hãy xuất Excel, đối soát và nhập qua quy trình xem trước.
