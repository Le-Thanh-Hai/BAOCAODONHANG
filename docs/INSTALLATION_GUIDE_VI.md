# Hướng dẫn cài đặt và triển khai

## I. Chạy tại máy

1. Cài Node.js 22.13 trở lên. Mở terminal tại thư mục có `package.json`, chạy `npm ci`, rồi chạy `npm run dev`.
2. Mở `http://localhost:8787` và làm theo mục **Kích hoạt lần đầu trên website** với dữ liệu D1 cục bộ.
3. `npm test` kiểm tra tương thích xác thực của bản cũ bằng secret riêng cho môi trường kiểm thử. `TEST_R2=1` áp dụng sau khi đã thêm cấu hình R2 cục bộ. `TEST_BROWSER=1` là tùy chọn khi máy có Playwright, Chromium và hai workbook tuần 35.

## II. Cloudflare Workers

### Cập nhật mã nguồn trên GitHub

1. Giải nén và chép nội dung gói vào thư mục gốc của repo được Worker `baocaodonhang` theo dõi. Giữ `wrangler.jsonc` và `package.json` cùng cấp trong repo.
2. Trong Workers Builds, dùng `npm run build` làm Build command và `npx wrangler deploy` làm Deploy command. Commit lên nhánh đang được theo dõi và kiểm tra đúng commit trong log của lượt build mới.
3. Wrangler tra D1 tên `procurement-db`. Gói đã bỏ `database_id` mẫu, cho phép Wrangler tạo D1 khi tài nguyên chưa có và token có quyền. Cấu hình mặc định khai báo `DB`, `ASSETS` và Durable Object `AUTH_VAULT` dùng SQLite. Wrangler tạo namespace xác thực khi triển khai bản mới. R2 vẫn là tùy chọn. Cấu hình cũng giữ các biến runtime đã đặt trên Dashboard.
4. Kiểm tra log deploy thành công và binding `DB` trỏ vào đúng D1. Với D1 chưa có tài khoản, thực hiện phần kích hoạt bên dưới trước khi đăng nhập.

Nếu token Workers Builds thiếu quyền tìm D1, tạo hoặc chọn D1 trong Cloudflare Dashboard, thêm UUID thật vào mục `d1_databases` và commit lại. Nếu muốn nối vào một D1 đang dùng với tên khác, đặt cả `database_name` và `database_id` theo tài nguyên đó. Giữ `binding` là `DB` và đối chiếu lược đồ của D1 đang dùng trước khi chạy migration.

Xem tài liệu chính thức của Cloudflare. [Cloudflare Wrangler tự cấp tài nguyên](https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/) và [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).

### Bật R2 khi cần kho tệp

Đăng nhập, quản lý đơn hàng, cập nhật tiến độ và nhập/xuất Excel/PDF dùng D1 và tài nguyên tĩnh. Tệp đính kèm, tải ảnh logo và mục Tạo bản sao nghiệp vụ cần kho R2. Khi tính năng kho tệp chưa được bật, ứng dụng hiện thông báo yêu cầu cấu hình R2.

Tạo bucket riêng tư `procurement-files` trong cùng tài khoản Cloudflare với Worker. Sau đó thêm trường sau ở cấp gốc của cấu hình và commit để triển khai lại.

```jsonc
"r2_buckets": [
  { "binding": "FILES", "bucket_name": "procurement-files" }
],
```

Nếu dùng lại các tệp đã tải trước đó, trỏ `FILES` đến đúng bucket chứa các tệp đó. [Hướng dẫn tạo bucket R2](https://developers.cloudflare.com/r2/buckets/create-buckets/).

### Kích hoạt lần đầu trên website

1. Sau khi deploy thành công, mở địa chỉ chính thức của Worker `baocaodonhang`.
2. Mở file Excel danh mục tài khoản đã nhận riêng. Sao chép mã trong ô `C5` vào màn hình **Kích hoạt lần đầu**, rồi bấm **Kích hoạt**.
3. Website áp dụng các migration D1 cần cho bản này và tạo 1 Admin `hien` cùng 10 tài khoản `user01` đến `user10`. Bước kích hoạt dành cho D1 trống hoặc D1 đã chạy đủ migration của bản này và chưa có tài khoản.
4. Đăng nhập bằng `hien` và mật khẩu tạm của dòng Admin. Đổi mật khẩu lần đầu theo yêu cầu. Đổi tên hiển thị của các User theo người được duyệt và cấp riêng mật khẩu tạm của từng người.
5. Giữ file Excel trong phạm vi quản trị. Gói GitHub chỉ chứa dữ liệu khởi tạo đã mã hóa. Việc nhập mã, lưu khóa xác thực và tạo tài khoản diễn ra trên website.

Các tài khoản đã tồn tại giữ quy trình đăng nhập hiện tại. Tài khoản được tạo bằng bản cũ dùng đúng giá trị `AUTH_PEPPER` đã cấu hình khi khởi tạo chúng. Các tài khoản được kích hoạt từ bản mới dùng khóa do `AUTH_VAULT` lưu. Duy trì cùng namespace `AUTH_VAULT` khi nâng cấp Worker hoặc phục hồi D1 chứa tài khoản mới.

Khi cấu hình Outlook, đặt biến runtime `APP_ORIGIN` thành URL chính thức của website, ví dụ `https://baocaodonhang.<subdomain>.workers.dev`, bỏ dấu gạch chéo cuối. Nếu đã đặt biến này cho một URL khác, cập nhật theo URL đang truy cập.

### Nhập dữ liệu thật

1. Vào Quản lý thành viên hoặc mở tệp danh sách đối soát đã nhận riêng. Chọn 10 người được duyệt, đặt `Hoạt động = 1`. Nếu cần giữ tên các chủ hồ sơ lịch sử, giữ các bản ghi còn lại ở trạng thái khóa.
2. Nếu một tên ứng viên chính là Admin, cập nhật hồ sơ Admin cho khớp tên PDF và bỏ dòng ứng viên đó trước khi import.
3. Nhập bảng thành viên trước. Sao chép mật khẩu tạm của đúng người, chuyển riêng cho người đó. Tài khoản khóa vẫn dùng làm tham chiếu chủ dữ liệu lịch sử đã mã nguồn.
4. Mở workbook Tuần 35, kiểm tra sheet Đối soát. Nhập sheet đầu ở chế độ thêm mới, bỏ qua dòng trùng. Kiểm tra kết quả trên Báo cáo tuần 35 năm 2026. Mở đơn bất kỳ để đối chiếu giai đoạn, báo cáo và hợp đồng.
5. Mở dữ liệu dưới một tài khoản User thử nghiệm. Xác nhận người dùng chỉ truy cập dữ liệu được giao. Chỉ mở quyền Outlook cho người có trách nhiệm gửi.

## III. Kết nối Microsoft Outlook

1. Trong Microsoft Entra ID, mở App registrations, đăng ký ứng dụng một tenant với nền tảng **Web**.
2. Thêm redirect URI `https://<origin>/api/outlook/callback` đúng tuyệt đối với `APP_ORIGIN`.
3. Thêm quyền Microsoft Graph loại **Delegated** gồm `User.Read` và `Mail.Send`. Ứng dụng yêu cầu `offline_access` để gia hạn kết nối. Xin phê duyệt của quản trị Microsoft theo chính sách tenant.
4. Tạo client secret. Tại `vars` thêm `MS_TENANT_ID` và `MS_CLIENT_ID` theo dạng GUID.
5. Tạo secret riêng để mã hóa token và khai báo hai bí mật Worker.

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   npx wrangler secret put MS_CLIENT_SECRET
   npx wrangler secret put GRAPH_TOKEN_KEY
   npm run deploy
   ```

6. Từ ứng dụng, chọn Gửi email Outlook → Kết nối Microsoft. Chọn hộp thư thử nghiệm được phép và dùng nút Kiểm tra kết nối. Gửi một báo cáo mẫu đến một địa chỉ nội bộ đã đồng ý.
7. Trạng thái Graph `202 Accepted` nghĩa là đã tiếp nhận yêu cầu. Kiểm tra Sent Items và hộp thư thử nghiệm để xác nhận kết quả giao nhận. Nếu trạng thái chưa xác định, kiểm tra trước khi tạo yêu cầu lần nữa.

## IV. Vận hành và khôi phục

- Lịch sao lưu cần bao gồm D1, đối tượng R2 theo tiền tố `orders/`, `branding/` và `backups/`, cùng phiên bản ứng dụng, namespace `AUTH_VAULT` đang dùng và các secret được quản riêng. Sao lưu D1 có dữ liệu nhạy cảm, cần lưu kiểm soát quyền.
- Khi đã bật R2, Cấu hình hệ thống → Tạo bản sao tạo JSON nén nghiệp vụ trong R2. Bản này chứa hồ sơ và metadata tệp, nên dùng cho lưu trữ/đối soát.
- Xuất SQL D1 vào thư mục riêng. Lệnh dưới đây chạy trước khi thay đổi lược đồ hoặc phục hồi dự án.

  ```bash
  mkdir -p backups
  npx wrangler d1 export DB --remote --output=backups/procurement.sql
  npx wrangler d1 time-travel info DB
  ```

- Khi khôi phục, lấy bản sao hiện tại, xác định mốc phục hồi và tập đối tượng R2 tương ứng. Thử phục hồi ở môi trường riêng, kiểm tra đăng nhập và đối chiếu số dòng, báo cáo tuần và một số tệp. Chỉ chạy thao tác ghi đè khi có phê duyệt vận hành. Với Time Travel, dùng `npx wrangler d1 time-travel restore DB --bookmark BOOKMARK_DA_XAC_NHAN`.
- Sau khi phục hồi D1, thu hồi các phiên đã phục hồi bằng quyền quản trị D1 trước khi mở truy cập. Kiểm tra khóa/pepper đúng môi trường và yêu cầu người dùng kết nối lại Outlook nếu khóa token thay đổi.
- Kiểm tra CPU đăng nhập, upload, xuất báo cáo và thời gian phản hồi trên Worker thật trước nghiệm thu. Giới hạn ứng dụng là 250 dòng Excel mỗi lần, 10 MB mỗi tệp, 2.000 dòng Excel tổng hợp và 600 dòng PDF. Báo cáo gửi Outlook dùng tối đa 30 người nhận và 2,9 MB tổng nội dung tệp mã hóa.

## Tài liệu chính thức

- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Cloudflare D1 CLI](https://developers.cloudflare.com/d1/cli-commands/)
- [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
- [Microsoft OAuth 2.0 Authorization Code](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow)
- [Microsoft Graph sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail?view=graph-rest-1.0)
