# Hệ thống quản lý đơn hàng mua sắm

Ứng dụng tiếng Việt để theo dõi yêu cầu mua sắm, phần công việc, hợp đồng, giao hàng và báo cáo tuần của Nhà máy Hóa chất. Frontend React/TypeScript/Vite và CSS dùng chung. API Cloudflare Workers, dữ liệu D1, kho tệp riêng tư R2 tùy chọn. Mã nguồn đi kèm cấu hình, migration, mẫu Excel và tài liệu.

## Bắt đầu

Yêu cầu Node.js 22.13 trở lên. Thực hiện tại thư mục chứa `package.json`.

```bash
npm ci
npm run check
npm test
```

Xem [hướng dẫn cài đặt và triển khai](docs/INSTALLATION_GUIDE_VI.md) để kích hoạt website bằng mã trong file Excel tài khoản được bàn giao riêng. Tài khoản `hien` và `user01` đến `user10` đều phải đổi mật khẩu ở lần đăng nhập đầu.

## Cập nhật bản đang triển khai trên GitHub

Giải nén gói và đưa nội dung vào thư mục gốc của repo đang kết nối Worker `baocaodonhang`. Dùng `npm run build` làm Build command và `npx wrangler deploy` làm Deploy command. Kiểm tra lượt build của commit mới.

Wrangler tra D1 theo tên `procurement-db`. Cấu hình mặc định dùng D1, Static Assets và kho khóa xác thực SQLite của Worker. Triển khai mặc định phù hợp với tài khoản chưa có bucket R2. Đính kèm hồ sơ, tải ảnh logo và sao lưu nghiệp vụ qua giao diện cần cấu hình R2. Xem cách bật kho tệp trong hướng dẫn cài đặt. Với D1 mới, mở URL Worker và nhập mã ở ô C5 của file Excel. Website áp dụng migration và tạo tài khoản trong bước kích hoạt. Giữ file Excel riêng vì có mật khẩu tạm và mã kích hoạt.

## Dữ liệu và mẫu nhập

Mẫu Excel nhập đơn hàng, nhập thành viên và báo cáo tuần nằm trong [database/import](database/import). Dùng các workbook tuần 35 và tài liệu PDF đã nhận riêng để đối soát và nhập vào ứng dụng. Giữ các workbook có dữ liệu thực và PDF có ảnh chụp dữ liệu ở nơi lưu trữ của đơn vị.

## Tài liệu

| Tệp | Nội dung |
|---|---|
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
- `scripts/` có bootstrap, công cụ tạo bộ kích hoạt, chạy thử tại máy và chuyển bảng PDF tuần 35 sang Excel.
- `tests/` có kiểm thử API và Chromium.

Trước khi nạp vào D1 đang sử dụng, kiểm tra tương thích với lược đồ hiện có. Gói này có migration khởi tạo cho D1 mới. Để chuyển dữ liệu từ bản quản lý trước, hãy xuất Excel, đối soát và nhập qua quy trình xem trước.
